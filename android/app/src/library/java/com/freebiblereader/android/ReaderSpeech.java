package com.freebiblereader.android;

import android.database.Cursor;
import android.net.Uri;
import com.freebiblereader.speech.SpeechBridge;
import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

public final class ReaderSpeech {
    private final Narration narration;
    private static volatile String currentRequest = "";
    private final Map<String,String> compact = new TreeMap<>();
    private boolean compactProbed;
    private final android.content.SharedPreferences verification;

    public ReaderSpeech(MainActivity activity) throws Exception {
        narration = Narration.get(activity);
        verification = activity.getSharedPreferences("reader-verified-voices-"+BuildConfig.VERSION_CODE,0);
    }

    private String dataPath() {
        return new File(narration.root,"espeak-ng-data").getPath();
    }

    private synchronized void discoverCompact() throws Exception {
        if(compactProbed)return;
        narration.preparePhonemes();
        for(String code:new String[]{"ro","de","en-gb","en-us","es","it","fr","ru","uk","cs","grc","la","he","el"}){
            if(SpeechBridge.nativeCanVoice(dataPath(),code))compact.put(code,code);
        }
        compactProbed=true;
    }

    private void probe(String id, File dir) throws Exception {
        JSONObject record=narration.records.getJSONObject(id);
        for(String kind:new String[]{"model","config"}){
            JSONObject file=record.getJSONObject(kind);
            if(!Narration.matches(new File(dir,file.getString("path")),file))throw new IOException("VOICE_IMPORT_INTEGRITY");
        }
        narration.preparePhonemes();
        String language=record.getJSONObject("language").getString("family");
        String test=switch(language){
            case "ro" -> "Înțelepciunea este mai de preț decât argintul.";
            case "de" -> "Am Anfang war das Wort.";
            case "fr" -> "Au commencement était la Parole.";
            case "it" -> "Nel principio era la Parola.";
            case "cs" -> "Na počátku bylo Slovo.";
            case "ru" -> "В начале было Слово.";
            case "uk" -> "На початку було Слово.";
            case "es" -> "En el principio era el Verbo.";
            default -> "In the beginning was the Word.";
        };
        File output=File.createTempFile("voice-check-", ".wav", narration.root);
        try{
            String raw=SpeechBridge.nativeSynthesize("piper", id, new File(dir,id+".onnx").getPath(),
                new File(dir,id+".onnx.json").getPath(), dataPath(), test.getBytes(StandardCharsets.UTF_8),
                1.0, output.getPath(), SpeechBridge.nativeBegin());
            JSONObject info=new JSONObject(raw);
            if(info.getInt("peak")<=0 || info.getInt("sample_rate")!=record.getInt("sample_rate"))
                throw new IOException("VOICE_CONFIG_MISMATCH");
        }finally{output.delete();}
    }

    public String voices() throws Exception {
        JSONArray voices = new JSONArray();
        for (Iterator<String> it = narration.records.keys(); it.hasNext();) {
            String id = it.next();
            JSONObject model = narration.records.getJSONObject(id);
            boolean installed = narration.installed(id);
            boolean bundled = narration.bundled.contains(id);
            long bytes = model.getJSONObject("model").getLong("bytes") + model.getJSONObject("config").getLong("bytes");
            long partial = 0, storage = 0;
            for (String kind : new String[]{"config", "model"}) {
                File file=narration.voiceFile(id, kind);
                partial += new File(file + ".part").length();
                storage += file.length();
            }
            String checked=verification.getString(id,"");
            if(installed && checked.isEmpty()){
                try {
                    synchronized(narration){
                        narration.prepare(id);
                        probe(id,narration.voiceDir(id));
                        checked=java.time.Instant.now().toString();
                        verification.edit().putString(id,checked).apply();
                    }
                }catch(Exception e){installed=false;}
            }
            JSONObject item=new JSONObject().put("id", id).put("name", model.optString("name",id)).put("provider", "piper")
                .put("language", model.getJSONObject("language").getString("code").replace('_','-'))
                .put("bytes", bytes).put("download_bytes",bytes).put("partial_bytes", partial)
                .put("storage_bytes",storage).put("needs_repair",!installed && storage>0)
                .put("checksum",model.getJSONObject("model").getString("sha256"))
                .put("license_url", model.optString("model_card")).put("last_verified",checked)
                .put("installed", installed).put("bundled", bundled).put("managed", true)
                .put("removable", (storage>0 || partial>0) && !bundled).put("runtime_available", true)
                .put("runtime_tested", installed && !checked.isEmpty()).put("network_required", false);
            for(String key:new String[]{"quality","sample_rate","license","gender","speaker","commit","repository",
                    "piper_version","architecture","attribution","terms_url","noncommercial"}){
                if(model.has(key))item.put(key,model.get(key));
            }
            voices.put(item);
        }
        JSONArray providers = new JSONArray().put(new JSONObject().put("id","piper").put("available",true).put("name","Piper"));
        try {
            discoverCompact();
            for(String code:compact.keySet()){
                voices.put(new JSONObject().put("id",code).put("language",code).put("name","eSpeak NG · "+code)
                    .put("provider","espeak-ng").put("installed",true).put("network_required",false)
                    .put("bundled",true).put("runtime_available",true).put("runtime_tested",true)
                    .put("managed",false).put("removable",false));
            }
            providers.put(new JSONObject().put("id","espeak-ng").put("available",!compact.isEmpty()));
        }catch(Exception | LinkageError error){
            providers.put(new JSONObject().put("id","espeak-ng").put("available",false).put("error","ESPEAK_RUNTIME_UNAVAILABLE"));
        }
        return new JSONObject().put("voices", voices).put("providers",providers).toString();
    }

    public String synthesize(String provider, String id, String text, double speed, String output,
                             String request, String language) throws Exception {
        boolean simple=provider.equals("espeak-ng");
        if(simple)discoverCompact();
        if(simple && !compact.containsKey(id))throw new IOException("VOICE_NOT_AVAILABLE");
        if(!simple && !provider.equals("piper"))throw new IOException("UNSUPPORTED_SPEECH_PROVIDER");
        String actual=simple?id:narration.records.getJSONObject(id).getJSONObject("language").getString("family");
        if(!AndroidSpeechEngines.language(actual).equals(AndroidSpeechEngines.language(language)))
            throw new IOException("VOICE_LANGUAGE_MISMATCH");
        if (narration.busy) throw new IOException("AUDIO_BUSY");
        currentRequest = request;
        try {
            if(simple)return SpeechBridge.nativeSynthesize(provider,id,"","",dataPath(),text.getBytes(StandardCharsets.UTF_8),
                speed,output,SpeechBridge.nativeBegin());
            narration.prepare(id);
            String result = SpeechBridge.nativeSynthesize(provider,id,narration.voiceFile(id,"model").getPath(),
                narration.voiceFile(id,"config").getPath(),new File(narration.root,"espeak-ng-data").getPath(),
                text.getBytes(StandardCharsets.UTF_8),speed,output,SpeechBridge.nativeBegin());
            return result;
        } finally {currentRequest = "";}
    }

    public String invoke(String operation, String payload) throws Exception {
        String id = new JSONObject(payload).optString("request_id");
        if ("speech.cancel".equals(operation) && !currentRequest.isEmpty() && (id.isEmpty() || id.equals(currentRequest))) {
            SpeechBridge.nativeCancel();
        }
        return "{}";
    }
    public void shutdown() { }

    public JSONObject command(JSONObject payload) throws Exception {
        String action = payload.getString("action");
        String voice = payload.optString("voice");
        long id = payload.optLong("id");
        JSONObject result = new JSONObject();
        switch(action) {
            case "descriptor":
                return result.put("record", narration.records.getJSONObject(voice)).put("directory", narration.voiceDir(voice).toString());
            case "verify":
            case "activate":
                synchronized(narration){
                    if (narration.busy || !currentRequest.isEmpty())throw new IOException("AUDIO_BUSY");
                    if (action.equals("activate")){
                        File stage=new File(payload.getString("stage")).getCanonicalFile();
                        if(!stage.getPath().startsWith(narration.root.getCanonicalPath()+File.separator))
                            throw new IOException("UNSAFE_VOICE_PATH");
                        probe(voice,stage);
                        narration.activate(voice,stage);
                    }else{
                        if(!narration.installed(voice))throw new IOException("VOICE_NOT_INSTALLED_OR_CORRUPT");
                        narration.prepare(voice);
                        probe(voice,narration.voiceDir(voice));
                    }
                    verification.edit().putString(voice,java.time.Instant.now().toString()).apply();
                    return result.put("verified",true).put("installed",true).put("voice_id",voice);
                }
            case "remove":
                if(narration.bundled.contains(voice) || narration.busy || !currentRequest.isEmpty()) throw new IOException("Voice in use or bundled");
                for (String kind : new String[]{"config","model"}) {
                    java.nio.file.Files.deleteIfExists(new File(narration.voiceFile(voice,kind)+".part").toPath());
                }
                narration.remove(voice);
                verification.edit().remove(voice).apply();
                break;
            case "create":
                if (!narration.installed(voice)) throw new IOException("Install the selected voice first");
                double speed = payload.getDouble("speed");
                if (!Double.isFinite(speed) || speed<0.5 || speed>2) throw new IOException("Invalid speed");
                id=narration.submit(new FileInputStream(payload.getString("source")),voice,speed,payload.getString("edition"));
                if(!narration.busy) narration.resume(id);
                break;
            case "resume": narration.resume(id); break;
            case "pause": narration.pause(id,false); break;
            case "source-edition":
                try(Cursor cursor=narration.db.rawQuery("select edition from job_editions where job=?",new String[]{""+id})) {
                    if (!cursor.moveToFirst()) throw new IOException("Recreate this legacy audiobook from its edition to verify export rights");
                    return result.put("edition",cursor.getString(0));
                }
            case "jobs":
                JSONArray jobs=new JSONArray();
                try(Cursor cursor=narration.db.rawQuery("select id,voice,state,n,pos,error from jobs order by id desc",null)) {
                    while(cursor.moveToNext()) jobs.put(new JSONObject().put("id",cursor.getLong(0))
                        .put("voice",cursor.getString(1)).put("state",cursor.getString(2))
                        .put("clips",cursor.getInt(3)).put("characters",cursor.getLong(4)).put("error",cursor.getString(5)));
                }
                return result.put("jobs",jobs);
            case "export":
                File target=File.createTempFile("audiobook-",".zip",narration.root);
                try {narration.export(id,target);} catch(Exception e){target.delete();throw e;}
                return result.put("path",target.getPath());
            default: throw new IllegalArgumentException("Unknown audiobook operation");
        }
        return result.put("id",id);
    }
}
