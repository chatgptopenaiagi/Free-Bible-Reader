package com.freebiblereader.tests;

import android.app.*;
import android.content.*;
import android.os.*;
import android.util.Base64;
import android.webkit.WebView;
import java.io.*;
import java.util.concurrent.*;
import org.json.*;

public class ReaderAcceptance extends Instrumentation {
    Bundle args;
    WebView web;
    Activity activity;
    public void onCreate(Bundle bundle) {super.onCreate(bundle);args=bundle;start();}
    String evaluate(String code) throws Exception {
        ArrayBlockingQueue<String> answer=new ArrayBlockingQueue<>(1);
        runOnMainSync(()->web.evaluateJavascript(code,v->answer.offer(v==null?"null":v)));
        String value=answer.poll(15,TimeUnit.SECONDS);
        if(value==null)throw new IOException("WebView response timeout");
        return value;
    }
    long bytes(File file) {
        if(file.isFile())return file.length();
        File[] entries=file.listFiles();long size=0;
        if(entries!=null)for(File child:entries)size+=bytes(child);
        return size;
    }
    public void onStart(){
        Bundle result=new Bundle();
        try {
            Context target=getTargetContext();
            Intent launch=target.getPackageManager().getLaunchIntentForPackage(target.getPackageName());
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            activity=startActivitySync(launch);
            for(int i=0;i<180;i++){
                runOnMainSync(()->{try{web=(WebView)activity.getClass().getMethod("getReaderWebView").invoke(activity);}catch(Exception e){throw new RuntimeException(e);}});
                if(web!=null && "true".equals(evaluate("document.body?.dataset.studioReady==='true' && !!document.querySelector('.scripture-verse')")))break;
                Thread.sleep(500);
            }
            if(web==null)throw new IOException("Reader failed to start");
            String script=new String(Base64.decode(args.getString("script"),Base64.DEFAULT),"UTF-8");
            evaluate("window.testResult=null;(async()=>{"+script+"})().then(v=>window.testResult={ok:true,value:v}).catch(e=>window.testResult={ok:false,error:String(e),stack:e.stack});void 0");
            for(int i=0;i<1800;i++){
                String raw=evaluate("window.testResult");
                if(!raw.equals("null")){
                    JSONObject value=new JSONObject(raw);result.putString("result",raw);
                    if(!value.getBoolean("ok"))throw new IOException(value.optString("error"));
                    if(args.containsKey("shot")){
                        Thread.sleep(700);
                        try(OutputStream out=new FileOutputStream(new File(target.getExternalFilesDir(null),"reader-acceptance.png"))){
                            getUiAutomation().takeScreenshot().compress(android.graphics.Bitmap.CompressFormat.PNG,100,out);
                        }
                    }
                    if(args.containsKey("inspect")) {
                        JSONObject storage=new JSONObject();
                        storage.put("nativeLibraryDir",target.getApplicationInfo().nativeLibraryDir);
                        storage.put("privateFilesBytes",bytes(target.getFilesDir()));
                        storage.put("appDatabaseBytes",bytes(target.getDatabasePath("narration").getParentFile()));
                        storage.put("bundledResourcesBytes",bytes(new File(target.getFilesDir(),"bundle")));
                        storage.put("extractedVoicesBytes",bytes(new File(target.getFilesDir(),"voices")));
                        storage.put("airplaneMode",android.provider.Settings.Global.getInt(target.getContentResolver(),"airplane_mode_on",0));
                        JSONArray checkpoints=new JSONArray();
                        File[] dirs=target.getFilesDir().listFiles((dir,name)->name.matches("book-[0-9]+"));
                        if(dirs!=null)for(File dir:dirs){
                            File clip=new File(dir,"00000001.wav");
                            if(!clip.isFile())continue;
                            byte[] digest=java.security.MessageDigest.getInstance("SHA-256").digest(java.nio.file.Files.readAllBytes(clip.toPath()));
                            StringBuilder hex=new StringBuilder();for(byte b:digest)hex.append(String.format(java.util.Locale.ROOT,"%02x",b & 255));
                            checkpoints.put(new JSONObject().put("job",dir.getName()).put("firstClipSha256",hex.toString()).put("modified",clip.lastModified()));
                        }
                        result.putString("inspection",storage.put("checkpoints",checkpoints).toString());
                    }
                    finish(Activity.RESULT_OK,result);return;
                }
                Thread.sleep(500);
            }
            throw new IOException("Scenario timed out");
        }catch(Throwable failure){result.putString("failure",failure.toString());finish(Activity.RESULT_CANCELED,result);}
    }
}
