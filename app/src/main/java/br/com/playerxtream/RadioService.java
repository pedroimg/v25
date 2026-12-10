package br.com.playerxtream;

import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy;
import androidx.media3.session.MediaSession;
import androidx.media3.session.MediaSessionService;
import androidx.media3.common.util.UnstableApi;

@UnstableApi
public final class RadioService extends MediaSessionService {
    private MediaSession session;
    private ExoPlayer radioPlayer;
    private final android.os.Handler watchdogHandler=new android.os.Handler(android.os.Looper.getMainLooper());
    private long lastPosition=-1;
    private int stagnant=0;
    private final Runnable watchdog=new Runnable(){public void run(){
        ExoPlayer p=radioPlayer;
        try{if(p!=null && p.getMediaItemCount()>0 && p.getPlayWhenReady()){
            long pos=p.getCurrentPosition(); int state=p.getPlaybackState();
            if(p.getPlaybackSuppressionReason()!=androidx.media3.common.Player.PLAYBACK_SUPPRESSION_REASON_NONE){stagnant=0;lastPosition=pos;}
            else if(state==androidx.media3.common.Player.STATE_IDLE || state==androidx.media3.common.Player.STATE_ENDED || p.getPlayerError()!=null){restart(p);}
            else if(lastPosition>=0 && Math.abs(pos-lastPosition)<150){if(++stagnant>=4)restart(p);}
            else stagnant=0;
            lastPosition=pos;
        }else{stagnant=0;lastPosition=-1;}}catch(RuntimeException ignored){}
        if(radioPlayer!=null)watchdogHandler.postDelayed(this,3000);
    }};
    private void restart(ExoPlayer p){
        stagnant=0;lastPosition=-1;
        androidx.media3.common.MediaItem item=p.getCurrentMediaItem();if(item==null)return;
        p.setMediaItem(item);p.prepare();p.setPlayWhenReady(true);
    }
    @Override public void onCreate() {
        super.onCreate();
        androidx.media3.datasource.DataSource.Factory http=PlayerNetwork.media(false);
        DefaultMediaSourceFactory sources = new DefaultMediaSourceFactory(this)
                .setDataSourceFactory(http)
                .setLoadErrorHandlingPolicy(new DefaultLoadErrorHandlingPolicy(8));
        ExoPlayer p = new ExoPlayer.Builder(this).setMediaSourceFactory(sources).build();
        radioPlayer=p;
        watchdogHandler.postDelayed(watchdog,3000);
        p.setAudioAttributes(new AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(),true);
        p.setHandleAudioBecomingNoisy(true);p.setWakeMode(C.WAKE_MODE_NETWORK);
        p.addListener(new androidx.media3.common.Player.Listener(){
            @Override public void onMediaItemTransition(androidx.media3.common.MediaItem item,int reason){lastPosition=-1;stagnant=0;}
            @Override public void onPlayWhenReadyChanged(boolean playing,int reason){
                if(!playing && reason==androidx.media3.common.Player.PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST && p.getMediaItemCount()>0){
                    p.stop();
                    p.seekToDefaultPosition();
                }
            }
        });
        session=new MediaSession.Builder(this,p).build();
    }
    @Override public MediaSession onGetSession(MediaSession.ControllerInfo controllerInfo){return session;}
    @Override public void onDestroy(){watchdogHandler.removeCallbacksAndMessages(null);radioPlayer=null;if(session!=null){session.getPlayer().release();session.release();session=null;}super.onDestroy();}
}
