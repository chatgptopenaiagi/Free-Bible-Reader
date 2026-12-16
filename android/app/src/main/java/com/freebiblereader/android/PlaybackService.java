package com.freebiblereader.android;

import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.*;
import java.util.Locale;
import org.json.JSONObject;

/** A user-started media session. Only an active listening plan owns the service. */
public final class PlaybackService extends Service {
    private static final String CHANNEL = "fbr-reading";
    private static final int NOTICE = 43;
    private static PlaybackService live;
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final long ACTIONS = PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE
        | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_STOP
        | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS;
    private MediaSession session;
    private PowerManager.WakeLock wake;
    private boolean playing;
    private String reference = "";
    private String language = "en";
    private final Runnable expire = () -> command("stop");
    private final BroadcastReceiver unplugged = new BroadcastReceiver() {
        public void onReceive(Context c, Intent i) {
            if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(i.getAction()) && playing) command("pause");
        }
    };

    static void begin(Context owner, JSONObject config) {
        Intent intent = new Intent(owner, PlaybackService.class);
        intent.putExtra("language", config.optString("language", "en"));
        owner.startForegroundService(intent);
    }
    static void end(Context context) {
        context.stopService(new Intent(context, PlaybackService.class));
    }
    static void update(boolean playing, String label) {
        MAIN.post(() -> {
            if (live != null) {
                if (label != null) live.reference = label;
                live.publish(playing);
            }
        });
    }
    static void lostRoute() {
        MAIN.post(() -> { if (live != null && live.playing) live.command("pause"); });
    }

    @Override public void onCreate() {
        super.onCreate();
        live=this;
        session = new MediaSession(this, "Free Bible Reader");
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { command("play"); }
            @Override public void onPause() { command("pause"); }
            @Override public void onStop() { command("stop"); }
            @Override public void onSkipToPrevious() { command("previous"); }
            @Override public void onSkipToNext() { command("next"); }
        }, MAIN);
        session.setActive(true);
        wake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "FreeBibleReader:Listening");
        wake.setReferenceCounted(false);
        getSystemService(NotificationManager.class).createNotificationChannel(
            new NotificationChannel(CHANNEL,"Free Bible Reader",NotificationManager.IMPORTANCE_LOW));
        IntentFilter filter = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(unplugged, filter, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(unplugged, filter);
    }

    private String local(String en, String ro, String de) {
        return switch(language) {case "ro" -> ro; case "de" -> de; default -> en;};
    }

    private Notification.Action control(int icon, String name, String event, int key) {
        Intent intent=new Intent(this, PlaybackService.class).setAction(event);
        return new Notification.Action.Builder(icon,name,PendingIntent.getService(this,key,intent,
            PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT)).build();
    }

    private void publish(boolean active) {
        playing=active;
        MAIN.removeCallbacks(expire);
        // Renew on each clip. A paused or abandoned session has no unbounded lock.
        if (active) wake.acquire(12 * 60 * 1000L);
        else if (wake.isHeld()) wake.release();
        MAIN.postDelayed(expire, active ? 12 * 60 * 1000L : 30 * 60 * 1000L);
        session.setMetadata(new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, reference.isEmpty() ? "Free Bible Reader" : reference)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, "Free Bible Reader").build());
        session.setPlaybackState(new PlaybackState.Builder().setActions(ACTIONS)
            .setState(active ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                PlaybackState.PLAYBACK_POSITION_UNKNOWN,active ? 1f : 0f).build());
        Intent reader=new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP|Intent.FLAG_ACTIVITY_CLEAR_TOP);
        Notification notice = new Notification.Builder(this, CHANNEL)
            .setContentTitle("Free Bible Reader").setContentText(reference)
            .setContentIntent(PendingIntent.getActivity(this,0,reader,PendingIntent.FLAG_IMMUTABLE))
            .setSmallIcon(android.R.drawable.ic_media_play).setVisibility(Notification.VISIBILITY_PUBLIC)
            .setCategory(Notification.CATEGORY_TRANSPORT).setOnlyAlertOnce(true).setOngoing(active)
            .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0,1,2))
            .addAction(control(android.R.drawable.ic_media_previous,local("Previous","Anterior","Zurück"),"previous",1))
            .addAction(active ? control(android.R.drawable.ic_media_pause,local("Pause","Pauză","Pause"),"pause",2)
                : control(android.R.drawable.ic_media_play,local("Resume","Continuă","Fortsetzen"),"play",3))
            .addAction(control(android.R.drawable.ic_media_next,local("Next","Următor","Weiter"),"next",4))
            .addAction(control(android.R.drawable.ic_delete,local("Stop","Oprește","Stopp"),"stop",5)).build();
        if (Build.VERSION.SDK_INT >= 29) startForeground(NOTICE,notice,ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        else startForeground(NOTICE,notice);
    }

    private void command(String action) {
        try {
            if (action.equals("pause") || action.equals("stop"))
                NativeAudioPlayer.invoke("playback."+action,new JSONObject());
        } catch(Exception ignored) { }
        PlatformAdapter.transport(action);
        if(action.equals("stop"))stopSelf();
        else publish(!action.equals("pause"));
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if(intent == null){stopSelf();return START_NOT_STICKY;}
        if(intent.getAction()==null){
            language=intent.getStringExtra("language");
            publish(true);
        } else command(intent.getAction());
        return START_NOT_STICKY;
    }
    @Override public void onTaskRemoved(Intent intent) { command("stop"); }
    @Override public IBinder onBind(Intent intent) { return null; }
    @Override public void onDestroy() {
        live=null;
        MAIN.removeCallbacks(expire);
        unregisterReceiver(unplugged);
        if(wake.isHeld())wake.release();
        session.setActive(false);
        session.release();
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }
}
