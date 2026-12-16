package com.freebiblereader.android;

import android.content.Context;
import android.content.res.AssetManager;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.util.AtomicFile;
import com.freebiblereader.speech.SpeechBridge;
import org.json.*;
import java.util.*;
import java.util.concurrent.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.zip.*;

final class Narration {
    final Context ctx;
    final File root;
    final SQLiteDatabase db;
    final JSONObject records=new JSONObject();
    final Set<String> bundled=new HashSet<>();
    final ExecutorService worker=Executors.newSingleThreadExecutor();
    volatile String message="";
    volatile boolean busy=false;
    static Narration instance;
    static synchronized Narration get(Context c) throws Exception {
        if(instance==null)instance=new Narration(c.getApplicationContext());
        return instance;
    }
    Narration(Context c)throws Exception {
        ctx=c;root=c.getFilesDir();
        JSONArray list=new JSONArray(readAsset("piper.json"));
        for(int i=0;i<list.length();i++){
            JSONObject v=list.getJSONObject(i);
            String id=v.getString("id");
            records.put(id,v);
            File target=voiceDir(id),old=new File(target+".previous");
            if(!target.exists() && old.isDirectory())old.renameTo(target);
        }
        bundled.addAll(Arrays.asList(c.getAssets().list("voices")));
        db=c.openOrCreateDatabase("narration",0,null);
        db.execSQL("create table if not exists jobs(id integer primary key,voice text,speed real,state text,pos integer default 0,n integer default 0,error text default '')");
        db.execSQL("create table if not exists job_editions(job integer primary key, edition text not null)");
        db.execSQL("create table if not exists clips(job integer,n integer,sha text,primary key(job,n))");
        db.execSQL("update jobs set state='paused' where state='running'");
    }
    String readAsset(String name)throws Exception {
        try(InputStream s=ctx.getAssets().open(name);ByteArrayOutputStream o=new ByteArrayOutputStream()){copy(s,o);return o.toString("UTF-8");}
    }
    static void copy(InputStream s,OutputStream o)throws IOException{byte[] b=new byte[65536];int n;while((n=s.read(b))!=-1)o.write(b,0,n);}
    static String sha(File file)throws Exception{
        MessageDigest md=MessageDigest.getInstance("SHA-256");
        try(InputStream s=new FileInputStream(file);DigestInputStream d=new DigestInputStream(s,md)){byte[] b=new byte[65536];while(d.read(b)!=-1){}}
        StringBuilder out=new StringBuilder();for(byte b:md.digest())out.append(String.format(Locale.ROOT,"%02x",b&255));return out.toString();
    }
    File voiceDir(String id)throws JSONException{records.getJSONObject(id);return new File(new File(root,"voices"),id);}
    File voiceFile(String id,String kind)throws Exception{return new File(voiceDir(id),records.getJSONObject(id).getJSONObject(kind).getString("path"));}
    private final Map<File, String> verifiedFiles = new HashMap<>();
    synchronized boolean validFile(String id, String kind, boolean recheck) throws Exception {
        File file = voiceFile(id, kind);
        JSONObject record = records.getJSONObject(id).getJSONObject(kind);
        String signature = file.length() + "/" + file.lastModified();
        if (!file.isFile()) return false;
        if (!recheck && signature.equals(verifiedFiles.get(file))) return true;
        boolean valid = matches(file, record);
        if (valid) verifiedFiles.put(file, signature);
        else verifiedFiles.remove(file);
        return valid;
    }
    static boolean matches(File file, JSONObject record) throws Exception {
        if (!file.isFile()) return false;
        if(file.length()==record.getLong("bytes") && sha(file).equals(record.getString("sha256")))return true;
        JSONArray alternates=record.optJSONArray("compatible");
        if(alternates!=null)for(int i=0;i<alternates.length();i++){
            JSONObject other=alternates.getJSONObject(i);
            if(file.length()==other.getLong("bytes") && sha(file).equals(other.getString("sha256")))return true;
        }
        return false;
    }
    synchronized boolean installed(String id) throws Exception {
        return !new File(voiceDir(id), "disabled").exists()
            && (bundled.contains(id) || validFile(id, "model", false) && validFile(id, "config", false));
    }
    void verified(InputStream stream,File dest,JSONObject meta)throws Exception{
        dest.getParentFile().mkdirs();File tmp=File.createTempFile("voice",".part",dest.getParentFile());
        try(InputStream in=stream;OutputStream out=new FileOutputStream(tmp)){
            byte[] b=new byte[65536];long left=meta.getLong("bytes");while(left>0){int n=in.read(b,0,(int)Math.min(b.length,left));if(n<0)throw new IOException("Incomplete voice");out.write(b,0,n);left-=n;}
            if(in.read()!=-1)throw new IOException("Unexpected model length");
        }catch(Exception e){tmp.delete();throw e;}
        try{if(!sha(tmp).equals(meta.getString("sha256")))throw new IOException("Voice fingerprint mismatch");java.nio.file.Files.move(tmp.toPath(),dest.toPath(),java.nio.file.StandardCopyOption.REPLACE_EXISTING);}finally{tmp.delete();}
    }
    synchronized void activate(String id, File stage) throws Exception {
        if(busy)throw new IOException("AUDIO_BUSY");
        File target=voiceDir(id),old=new File(target+".previous");
        target.getParentFile().mkdirs();
        Set<String> owned=new HashSet<>(Arrays.asList("disabled"));
        for(String kind:new String[]{"model","config"}){
            String name=voiceFile(id,kind).getName();
            owned.add(name);
            owned.add(name+".part");
        }
        if(target.exists()){
            File[] files=target.listFiles();
            if(files==null)throw new IOException("UNSAFE_VOICE_PATH");
            for(File f:files)if(!owned.contains(f.getName())||!f.isFile())throw new IOException("UNEXPECTED_VOICE_FILES");
            if(old.exists()||!target.renameTo(old))throw new IOException("VOICE_RECOVERY_PENDING");
        }
        if(!stage.renameTo(target)){
            if(old.isDirectory())old.renameTo(target);
            throw new IOException("VOICE_INSTALL_FAILED");
        }
        prepared.remove(id);
        verifiedFiles.clear();
        if(old.isDirectory()){
            for(String name:owned)new File(old,name).delete();
            old.delete();
        }
    }
    synchronized void remove(String id)throws Exception{prepared.remove(id);File dir=voiceDir(id);dir.mkdirs();new File(dir,"disabled").createNewFile();for(String k:new String[]{"model","config"})voiceFile(id,k).delete();}
    synchronized void prepare(String id)throws Exception{
        if(!installed(id))throw new IOException("Install the selected voice first");
        if(prepared.contains(id))return;
        for(String k:new String[]{"model","config"}){
            File dest=voiceFile(id,k);JSONObject meta=records.getJSONObject(id).getJSONObject(k);
            if(matches(dest,meta))continue;
            verified(ctx.getAssets().open("voices/"+id+"/"+dest.getName()),dest,meta);
        }
        preparePhonemes();
        prepared.add(id);
    }
    synchronized void preparePhonemes()throws Exception{
        File marker=new File(root,"phonemes-0.4.3.ready");
        if(!marker.exists()){unpackAssets("espeak-ng-data");marker.createNewFile();}
    }
    final Set<String> prepared = new HashSet<>();
    void unpackAssets(String path)throws Exception{
        String[] children=ctx.getAssets().list(path);File dest=new File(root,path);
        if(children.length>0){dest.mkdirs();for(String n:children)unpackAssets(path+"/"+n);}
        else try(InputStream in=ctx.getAssets().open(path);OutputStream out=new FileOutputStream(dest)){copy(in,out);}
    }
    File folder(long id){return new File(root,"book-"+id);}
    synchronized long submit(InputStream source,String voice,double speed,String edition)throws Exception{
        File tmp=File.createTempFile("book",".txt",root);
        try(InputStream in=source;OutputStream out=new FileOutputStream(tmp)){copy(in,out);}
        db.beginTransaction();try{
            android.content.ContentValues values=new android.content.ContentValues();values.put("voice",voice);values.put("speed",speed);values.put("state","paused");
            long id=db.insertOrThrow("jobs",null,values);folder(id).mkdirs();
            db.execSQL("insert into job_editions(job,edition) values(?,?)",new Object[]{id,edition});
            if(!tmp.renameTo(new File(folder(id),"source.txt")))throw new IOException("Could not save document");
            db.setTransactionSuccessful();return id;
        }finally{db.endTransaction();tmp.delete();}
    }
    String[] status(long id){try(Cursor c=db.rawQuery("select state,voice,pos,n,error,speed from jobs where id=?",new String[]{""+id})){if(!c.moveToFirst())return null;String[] r=new String[6];for(int i=0;i<6;i++)r[i]=c.getString(i);return r;}}
    long latest(){try(Cursor c=db.rawQuery("select coalesce(max(id),0) from jobs",null)){c.moveToFirst();return c.getLong(0);}}
    synchronized void resume(long id){String[] s=status(id);if(busy)throw new IllegalStateException("Another audiobook is active");if(s==null||s[0].equals("complete"))return;busy=true;db.execSQL("update jobs set state='running',error='' where id=?",new Object[]{id});worker.execute(()->{
        try{run(id);}catch(Throwable e){db.execSQL("update jobs set state='failed',error=? where id=? and state='running'",new Object[]{String.valueOf(e.getMessage()),id});}finally{busy=false;}
    });}
    void pause(long id,boolean cancel){db.execSQL("update jobs set state=? where id=? and state in ('paused','running','failed')",new Object[]{cancel?"cancelled":"paused",id});}
    void run(long id)throws Exception{
        String[] s=status(id);String voice=s[1];double speed=Double.parseDouble(s[5]);prepare(voice);
        File dir=folder(id),model=voiceFile(voice,"model");int n=0;long pos=0;
        try(Reader input=new BufferedReader(new InputStreamReader(new FileInputStream(new File(dir,"source.txt")),StandardCharsets.UTF_8.newDecoder()))){
            while(status(id)[0].equals("running")){
                StringBuilder segment=new StringBuilder();int ch;
                while((ch=input.read())!=-1){segment.append((char)ch);if(!Character.isHighSurrogate((char)ch)&&(segment.length()>=480||".!?\n。！？".indexOf(ch)>=0))break;}
                if(segment.length()==0){if(n==0)throw new IOException("No readable text");db.execSQL("update jobs set state='complete' where id=? and state='running'",new Object[]{id});return;}
                pos+=segment.length();if(segment.toString().trim().isEmpty())continue;
                n++;File clip=new File(dir,String.format(Locale.ROOT,"%08d.wav",n));String digest=null;
                try(Cursor c=db.rawQuery("select sha from clips where job=? and n=?",new String[]{""+id,""+n})){if(c.moveToFirst())digest=c.getString(0);}
                if(digest==null||!clip.isFile()||!sha(clip).equals(digest)){
                    if(dir.getUsableSpace()<16L*1024*1024)throw new IOException("Storage is low. Free space and resume.");
                    File tmp=new File(dir,"current.part");
                    // A closing quotation mark can follow a sentence terminator on its own.
                    // Keep the segment ordinal and the original source for checkpoint replay.
                    if (segment.codePoints().anyMatch(Character::isLetterOrDigit)) {
                        SpeechBridge.nativeSynthesize("piper",voice,model.getPath(),voiceFile(voice,"config").getPath(),new File(root,"espeak-ng-data").getPath(),segment.toString().getBytes(StandardCharsets.UTF_8),speed,tmp.getPath(),SpeechBridge.nativeBegin());
                    } else {
                        punctuationPause(tmp, records.getJSONObject(voice).getInt("sample_rate"));
                    }
                    java.nio.file.Files.move(tmp.toPath(),clip.toPath(),java.nio.file.StandardCopyOption.REPLACE_EXISTING);digest=sha(clip);
                }
                db.beginTransaction();try{db.execSQL("insert or replace into clips values(?,?,?)",new Object[]{id,n,digest});db.execSQL("update jobs set pos=?,n=? where id=?",new Object[]{pos,n,id});db.setTransactionSuccessful();}finally{db.endTransaction();}
            }
        }
    }
    private static void punctuationPause(File target, int rate) throws IOException {
        int pcmBytes = 2 * (rate / 10);
        java.nio.ByteBuffer wav = java.nio.ByteBuffer.allocate(44 + pcmBytes)
                .order(java.nio.ByteOrder.LITTLE_ENDIAN);
        wav.put("RIFF".getBytes(StandardCharsets.US_ASCII)).putInt(36 + pcmBytes);
        wav.put("WAVEfmt ".getBytes(StandardCharsets.US_ASCII)).putInt(16);
        wav.putShort((short)1).putShort((short)1).putInt(rate).putInt(rate * 2);
        wav.putShort((short)2).putShort((short)16);
        wav.put("data".getBytes(StandardCharsets.US_ASCII)).putInt(pcmBytes);
        try(OutputStream out=new FileOutputStream(target)) {out.write(wav.array());}
    }
    void export(long id,File target)throws Exception{
        String[] status=status(id);if(status==null||!status[0].equals("complete"))throw new IOException("Finish narration first");
        try(ZipOutputStream zip=new ZipOutputStream(new FileOutputStream(target));Cursor c=db.rawQuery("select n,sha from clips where job=? order by n",new String[]{""+id})){
            while(c.moveToNext()){File f=new File(folder(id),String.format(Locale.ROOT,"%08d.wav",c.getInt(0)));
                if(!sha(f).equals(c.getString(1)))throw new IOException("Audio fingerprint changed");
                zip.putNextEntry(new ZipEntry(f.getName()));try(InputStream in=new FileInputStream(f)){copy(in,zip);}zip.closeEntry();}
        }
    }
}
