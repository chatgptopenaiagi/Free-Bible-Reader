package com.freebiblereader.android;

import android.database.Cursor;
import android.net.Uri;
import com.freebiblereader.speech.SpeechBridge;
import org.json.*;
import java.io.*;
import java.net.URL;
import java.net.URLConnection;
import java.nio.charset.StandardCharsets;
import java.util.*;

public final class ReaderSpeech {
    private final Narration narration;
    private static volatile String currentRequest = "";
    private static final Set<String> tested = java.util.concurrent.ConcurrentHashMap.newKeySet();

    public ReaderSpeech(MainActivity activity) throws Exception {
        narration = Narration.get(activity);
    }

    public String voices() throws Exception {
        JSONArray voices = new JSONArray();
        for (Iterator<String> it = narration.records.keys(); it.hasNext();) {
            String id = it.next();
            JSONObject model = narration.records.getJSONObject(id);
            boolean installed = narration.installed(id);
            boolean bundled = narration.bundled.contains(id);
            voices.put(new JSONObject().put("id", id).put("name", id).put("provider", "piper")
                .put("language", model.getJSONObject("language").getString("family"))
                .put("installed", installed).put("bundled", bundled).put("managed", true)
                .put("removable", installed && !bundled).put("runtime_available", true)
                .put("runtime_tested", tested.contains(id)).put("network_required", false));
        }
        JSONObject provider = new JSONObject().put("id","piper").put("available",true).put("name","Piper");
        return new JSONObject().put("voices", voices).put("providers",new JSONArray().put(provider)).toString();
    }

    public String synthesize(String provider, String id, String text, double speed, String output,
                             String request, String language) throws Exception {
        if (!"piper".equals(provider)) throw new IOException("UNSUPPORTED_SPEECH_PROVIDER");
        if (narration.busy) throw new IOException("AUDIO_BUSY");
        currentRequest = request;
        try {
            narration.prepare(id);
            String result = SpeechBridge.nativeSynthesize(provider,id,narration.voiceFile(id,"model").getPath(),
                narration.voiceFile(id,"config").getPath(),new File(narration.root,"espeak-ng-data").getPath(),
                text.getBytes(StandardCharsets.UTF_8),speed,output,SpeechBridge.nativeBegin());
            tested.add(id);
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

    private void download(String id) throws Exception {
        synchronized(narration) {
            JSONObject record = narration.records.getJSONObject(id);
            for (String kind : new String[]{"config","model"}) {
                JSONObject file = record.getJSONObject(kind);
                File target = narration.voiceFile(id,kind);
                if (target.isFile() && Narration.sha(target).equals(file.getString("sha256"))) continue;
                if (narration.root.getUsableSpace() < file.getLong("bytes")+16L*1024*1024)
                    throw new IOException("Insufficient storage for this voice");
                URLConnection connection = new URL(file.getString("url")).openConnection();
                connection.setConnectTimeout(20000);
                connection.setReadTimeout(60000);
                narration.verified(connection.getInputStream(),target,file);
            }
            new File(narration.voiceDir(id),"disabled").delete();
        }
    }

    public JSONObject command(JSONObject payload) throws Exception {
        String action = payload.getString("action");
        String voice = payload.optString("voice");
        long id = payload.optLong("id");
        JSONObject result = new JSONObject();
        switch(action) {
            case "install": download(voice); break;
            case "import":
                Uri uri=PlatformAdapter.pickVoicePack();
                if (uri==null) return result.put("cancelled",true);
                synchronized(narration) {narration.importPack(voice,uri);}
                break;
            case "remove":
                if(narration.bundled.contains(voice) || narration.busy) throw new IOException("Voice in use or bundled");
                narration.remove(voice); break;
            case "create":
                if (!narration.installed(voice)) throw new IOException("Install the selected voice first");
                double speed = payload.getDouble("speed");
                if (!Double.isFinite(speed) || speed<0.5 || speed>2) throw new IOException("Invalid speed");
                id=narration.submit(new FileInputStream(payload.getString("source")),voice,speed);
                if(!narration.busy) narration.resume(id);
                break;
            case "resume": narration.resume(id); break;
            case "pause": narration.pause(id,false); break;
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
