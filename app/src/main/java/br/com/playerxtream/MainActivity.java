package br.com.playerxtream;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ComponentName;
import android.content.SharedPreferences;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.text.InputType;
import android.view.KeyEvent;
import androidx.media3.session.MediaController;
import androidx.media3.session.SessionToken;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.Tracks;
import androidx.media3.common.TrackSelectionParameters;
import androidx.media3.common.TrackSelectionOverride;
import androidx.media3.common.Format;
import com.google.common.util.concurrent.ListenableFuture;
import java.io.File;
import java.io.FileOutputStream;
import java.security.MessageDigest;
import java.security.SecureRandom;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.WindowManager;
import android.webkit.*;
import android.widget.FrameLayout;
import android.widget.Toast;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.Player;
import androidx.media3.common.PlaybackException;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.ui.AspectRatioFrameLayout;
import androidx.media3.ui.PlayerView;
import org.json.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@androidx.media3.common.util.UnstableApi
public class MainActivity extends Activity {
    private static final String ORIGIN = "http://player.nossaloja.sbs";
    private static final String PORTAL = ORIGIN + "/molly3.0/android.php";
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final ExecutorService network = Executors.newFixedThreadPool(4);
    private CatalogStore catalogs;
    private static final Set<String> PORTAL_ORIGINS = new HashSet<>(Arrays.asList(ORIGIN, "https://player.nossaloja.sbs"));
    private final Map<String, Slot> slots = new LinkedHashMap<>();
    private FrameLayout root;
    private WebView web;
    private LinearLayout portalError;
    private boolean dead, foreground = true, pageReady;
    private int pageEpoch;
    private boolean full = true;
    private SharedPreferences prefs;
    private boolean lowSpec;
    private long totalRamBytes;
    private String performanceMode(){return prefs.getString("performance","auto");}
    private boolean lightMode(){String mode=performanceMode();return "light".equals(mode)||("auto".equals(mode)&&lowSpec);}
    private void detectPerformance(){
        android.app.ActivityManager am=(android.app.ActivityManager)getSystemService(ACTIVITY_SERVICE);
        if(am!=null){android.app.ActivityManager.MemoryInfo info=new android.app.ActivityManager.MemoryInfo();am.getMemoryInfo(info);totalRamBytes=info.totalMem;lowSpec=am.isLowRamDevice()||(totalRamBytes>0&&totalRamBytes<=2200L*1024*1024);}
    }
    private void performanceSettings(){
        choices(tr("Desempenho do aplicativo","App performance","Rendimiento de la aplicación"),"performance",new String[]{
            tr("Automático (padrão) — adapta ao aparelho","Automatic (default) — adapts to device","Automático (predeterminado) — adapta al equipo"),
            tr("Modo leve — prioriza a fluidez","Light mode — prioritizes smoothness","Modo ligero — prioriza la fluidez"),
            tr("Modo completo — efeitos gráficos originais","Full mode — original graphics effects","Modo completo — efectos gráficos originales")},new String[]{"auto","light","full"},"auto",null);
    }
    private void sampleVideo(Slot s,ExoPlayer p){
        androidx.media3.exoplayer.DecoderCounters c=p.getVideoDecoderCounters();
        if(c==null||!p.isPlaying()){s.sampleAt=0;s.measuredFps=-1;return;}
        c.ensureUpdated();long now=android.os.SystemClock.elapsedRealtime();int rendered=c.renderedOutputBufferCount;
        if(s.sampleAt==0||rendered<s.sampleRendered){s.sampleAt=now;s.sampleRendered=rendered;s.measuredFps=-1;}
        else if(now-s.sampleAt>=2000){s.measuredFps=(rendered-s.sampleRendered)*1000.0/(now-s.sampleAt);s.sampleAt=now;s.sampleRendered=rendered;}
    }
    private AlertDialog activeDialog;
    private static boolean dnsProcessStarted;
    private boolean dnsFirstConfig;
    private String themeColor="purple";
    private MediaController radio;
    private ListenableFuture<MediaController> radioFuture;
    private JSONArray radioStations=new JSONArray();
    private int stationIndex;
    private boolean usingLocalPage;
    private String radioUrl="",radioTitle="";
    private long radioToken;
    private boolean radioRequested;
    private boolean introDone, introReleased;
    private final Runnable introGateTimeout=this::releaseIntroGate;
    private android.media.MediaPlayer timerTone;
    private void quietTimer(){if(timerTone!=null){timerTone.release();timerTone=null;}}
    private void releaseIntroGate(){
        if(introReleased || dead || web==null)return;
        introReleased=true;if(splashLogo!=null)root.removeView(splashLogo);handler.removeCallbacks(introGateTimeout);web.setVisibility(View.VISIBLE);
        web.evaluateJavascript("window.m15IntroReady=true;window.dispatchEvent(new Event('m15intro'))",null);
    }
    private ExoPlayer introPlayer;
    private PlayerView introView;
    private final Runnable introTimeout=()->finishIntro();
    private JSONObject lastLayout;
    private JSONObject pendingLiveLayout;
    private long liveLayoutGeneration;
    private void cancelLiveLayout(){liveLayoutGeneration++;pendingLiveLayout=null;}
    private void receiveLayout(JSONObject o){
        if(o.optBoolean("fullVideo")){cancelLiveLayout();layout(o);return;}
        if(pendingLiveLayout!=null){pendingLiveLayout=o;return;}
        if(!o.optBoolean("liveReturn")){layout(o);return;}
        pendingLiveLayout=o;
        final long generation=++liveLayoutGeneration;
        final int epoch=pageEpoch;
        final Runnable commit=()->{
            if(dead||epoch!=pageEpoch||generation!=liveLayoutGeneration||pendingLiveLayout==null)return;
            JSONObject ready=pendingLiveLayout;cancelLiveLayout();layout(ready);
        };
        // Android API 23+ (minSdk 23). No snapshot, second WebView or copied catalog.
        try{web.postVisualStateCallback(generation,new WebView.VisualStateCallback(){
            @Override public void onComplete(long requestId){commit.run();}
        });}catch(RuntimeException ignored){commit.run();}
        // Some old WebViews may not deliver a callback promptly; never block navigation.
        handler.postDelayed(commit,180);
    }
    private FullscreenControls fullControls;
    private JSONObject playerUi = new JSONObject();
    private long epgRequest;
    private AlertDialog epgDialog;
    private android.widget.ListView epgList;
    private TextView epgMessage;

    private final class Slot {
        final String name;
        PlayerView view;
        Player player;
        int retries;
        long sampleAt; int sampleRendered; double measuredFps=-1; String decoderName="";
        long token;
        boolean active, resume, live, autoFallback;
        long watchAt, watchPosition=-1; int watchFrames=-1, stalled;
        Slot(String n) { name = n; }
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        prefs=getSharedPreferences("molly_native_v11",MODE_PRIVATE);
        detectPerformance();
        dnsFirstConfig = !dnsProcessStarted || state==null;
        dnsProcessStarted = true;
        PlayerNetwork.select(prefs.getString("dns","auto"));
        catalogs = new CatalogStore(getCacheDir(), network);
        initRadio();
        applyFull();
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        root = new FrameLayout(this); root.setBackgroundColor(Color.BLACK);
        for (String n : new String[]{"main","pip","epg","radio"}) {
            Slot s = new Slot(n); slots.put(n,s);
            if (!n.equals("radio")) {
                s.view = (PlayerView)getLayoutInflater().inflate(n.equals("main") ? R.layout.native_video_surface : R.layout.native_video,root,false);
                s.view.setUseController(false); s.view.setFocusable(false); s.view.setClickable(false);
                s.view.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
                s.view.setResizeMode(n.equals("main") ? AspectRatioFrameLayout.RESIZE_MODE_FIT : AspectRatioFrameLayout.RESIZE_MODE_ZOOM);
                s.view.setVisibility(View.INVISIBLE); root.addView(s.view,new FrameLayout.LayoutParams(1,1));
            }
        }
        web = new WebView(this); web.setBackgroundColor(Color.TRANSPARENT);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.getViewTreeObserver().addOnGlobalLayoutListener(new android.view.ViewTreeObserver.OnGlobalLayoutListener(){
            private boolean wasIme;
            @Override public void onGlobalLayout(){
                if(dead||web==null)return;
                boolean shown;
                if(android.os.Build.VERSION.SDK_INT>=30 && web.getRootWindowInsets()!=null)shown=web.getRootWindowInsets().isVisible(android.view.WindowInsets.Type.ime());
                else {android.graphics.Rect frame=new android.graphics.Rect();web.getWindowVisibleDisplayFrame(frame);shown=web.getRootView().getHeight()-frame.bottom>dp(120);}
                if(wasIme&&!shown&&pageReady)web.evaluateJavascript("window.m22KeyboardClosed?.()",null);
                wasIme=shown;
            }
        });
        WebSettings settings=web.getSettings(); settings.setJavaScriptEnabled(true); settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false); settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        settings.setMediaPlaybackRequiresUserGesture(true); settings.setSupportMultipleWindows(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        // Bundle only the Android UI adapter; PHP/config/catalog still come from V13 hosting.
        if(prefs.getInt("local_ui_version",0)!=250){web.clearCache(true);prefs.edit().putInt("local_ui_version",250).apply();}
        web.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req){
                Uri u=req.getUrl();
                if(req.isForMainFrame() && portal(u) && "1".equals(u.getQueryParameter("local"))){
                    try{return new WebResourceResponse("text/html","UTF-8",getAssets().open("offline.html"));}catch(java.io.IOException ignored){}
                }
                if ("GET".equals(req.getMethod()) && portalOrigin(u) && u.getPath()!=null && u.getPath().startsWith(CatalogStore.PREFIX))
                    return catalogs.serve(u.getPath().substring(CatalogStore.PREFIX.length()));
                if("GET".equals(req.getMethod())&&portalOrigin(u)&&"/molly3.0/assets/municipios-ibge.json".equals(u.getPath())){
                    try{return new WebResourceResponse("application/json","UTF-8",200,"OK",Collections.singletonMap("Cache-Control","no-store"),getAssets().open("municipios-ibge.json"));}
                    catch(java.io.IOException e){return new WebResourceResponse("application/json","UTF-8",404,"Not Found",Collections.emptyMap(),new java.io.ByteArrayInputStream("[]".getBytes(java.nio.charset.StandardCharsets.UTF_8)));}
                }
                if("GET".equals(req.getMethod())&&portalOrigin(u)&&Arrays.asList("/molly3.0/assets/android-app.js","/molly3.0/assets/player-tools.js","/molly3.0/assets/player-tools.css","/molly3.0/assets/android-bridge.js","/molly3.0/assets/layout.js","/molly3.0/assets/app.css","/molly3.0/assets/v11.css","/molly3.0/assets/v12.css","/molly3.0/assets/shapes.css").contains(u.getPath())){
                    String asset=u.getLastPathSegment();
                    if("android-app.js".equals(asset))asset="android-app-v15.js";
                    try {return new WebResourceResponse(asset.endsWith(".css")?"text/css":"application/javascript","UTF-8",200,"OK",Collections.singletonMap("Cache-Control","no-store"),getAssets().open(asset));}
                    catch(Exception e){android.util.Log.e("MollyTV","Local Android UI unavailable",e);}
                }
                return super.shouldInterceptRequest(v,req);
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v,String raw) {
                Uri url=Uri.parse(raw);
                if(portal(url))return false;
                WebView.HitTestResult hit=v.getHitTestResult();
                if(pageReady && hit!=null && hit.getType()==WebView.HitTestResult.SRC_ANCHOR_TYPE)openExternal(url);
                else showPortalError("Verifique sua conexão e tente novamente.");
                return true;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                if (!req.isForMainFrame()) return false;
                Uri url=req.getUrl(); if (portal(url)) return false; if(pageReady && req.hasGesture() && (android.os.Build.VERSION.SDK_INT<24 || !req.isRedirect()))openExternal(url);else showPortalError("Verifique sua conexão e tente novamente.");return true;
            }
            @Override public void onPageStarted(WebView v,String url,android.graphics.Bitmap favicon){if(portalError!=null){root.removeView(portalError);portalError=null;}channelFocused=false;channelKeyHeld=false;textFieldWaiting=false;textFieldKeyHeld=false;catalogs.cancelAll();pageReady=false;pageEpoch++;cancelLiveLayout();lastLayout=null;playerUi=new JSONObject();if(fullControls!=null)fullControls.reset();if(activeDialog!=null)activeDialog.dismiss();releaseAll();}
            @Override public void onPageFinished(WebView v,String url){pageReady=portalError==null && portal(Uri.parse(url)) && (!usingLocalPage || url.endsWith("?local=1"));if(pageReady){sendPrefs();web.evaluateJavascript("typeof window.XTAndroid",type->{if(!dead && !"\"object\"".equals(type))showPortalError("Verifique sua conexão e tente novamente.");});if(introReleased)web.evaluateJavascript("window.m15IntroReady=true;window.dispatchEvent(new Event('m15intro'))",null);if(fullControls==null||!fullControls.active())web.requestFocus();playerCommand("sync");}}
            @Override public void onReceivedError(WebView v, WebResourceRequest req, WebResourceError error){if(req.isForMainFrame())showPortalError("Sem acesso ao portal. Confira sua conexão com a internet.");}
            @Override public void onReceivedHttpError(WebView v,WebResourceRequest req,WebResourceResponse res){
                if(req.isForMainFrame())showPortalError("Verifique sua conexão e tente novamente.");
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onCreateWindow(WebView view,boolean dialog,boolean gesture,android.os.Message result){
                if(!gesture)return false;
                WebView child=new WebView(MainActivity.this);
                child.setWebViewClient(new WebViewClient(){@Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest req){if(req.isForMainFrame()){openExternal(req.getUrl());v.post(v::destroy);return true;}return false;}});
                WebView.WebViewTransport transport=(WebView.WebViewTransport)result.obj;transport.setWebView(child);result.sendToTarget();return true;
            }
        });
        root.addView(web,new FrameLayout.LayoutParams(-1,-1));
        fullControls=new FullscreenControls(this,handler,new FullscreenControls.Host(){
            @Override public void command(String command){playerAction(command);}
            @Override public void seek(long position){nativeSeek(position);}
            @Override public Player player(){return mainPlayer();}
            @Override public boolean dialogOpen(){return MainActivity.this.dialogOpen();}
            @Override public String text(String pt,String en,String es){return tr(pt,en,es);}
        });
        root.addView(fullControls,new FrameLayout.LayoutParams(-1,-1));applyControlsAccent();setContentView(root);
        if(!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)){
            new android.app.AlertDialog.Builder(this).setMessage("Atualize o Android System WebView ou o Chrome para usar o player nativo.").setPositiveButton("OK",(d,w)->finish()).show();return;
        }
        WebViewCompat.addWebMessageListener(web,"XtNative",PORTAL_ORIGINS,(view,message,sourceOrigin,isMainFrame,reply)->{
            if(!isMainFrame || dead || !portal(Uri.parse(view.getUrl()==null?"":view.getUrl())))return;
            if (!portalOrigin(sourceOrigin)) return;
            try { pageReady=true; String data=message.getData(); if(data!=null) handle(new JSONObject(data)); } catch(Exception ignored){}
        });
        initializeDevice();
        android.widget.ImageView splash=new android.widget.ImageView(this);
        splash.setImageResource(R.drawable.app_icon);splash.setScaleType(android.widget.ImageView.ScaleType.FIT_CENTER);
        FrameLayout.LayoutParams splashSize=new FrameLayout.LayoutParams(dp(110),dp(110),android.view.Gravity.CENTER);
        root.addView(splash,0,splashSize);splashLogo=splash;
        web.setVisibility(View.INVISIBLE);web.loadUrl(PORTAL);handler.postDelayed(()->{if(!dead && !pageReady && !usingLocalPage)showPortalError("Hospedagem indisponível");},8000);handler.postDelayed(introGateTimeout,5000);
    }
    private View splashLogo;
    private String deviceMac,deviceToken,recovery;
    private static String digest(String input) {
        try {
            byte[] bytes=MessageDigest.getInstance("SHA-256").digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder result=new StringBuilder();for(byte b:bytes)result.append(String.format(Locale.ROOT,"%02x",b & 255));return result.toString();
        } catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
    }
    private void initializeDevice(){
        String id=android.provider.Settings.Secure.getString(getContentResolver(),android.provider.Settings.Secure.ANDROID_ID);
        if(id==null || id.isEmpty() || id.equals("9774d56d682e549c")){
            id=prefs.getString("fallback_device",UUID.randomUUID().toString());prefs.edit().putString("fallback_device",id).apply();
        }
        String seed=digest("mollytv/device/15/"+id);
        StringBuilder mac=new StringBuilder("02");for(int i=0;i<10;i+=2)mac.append(":").append(seed.substring(i,i+2).toUpperCase(Locale.ROOT));
        deviceMac=prefs.getString("device_mac",mac.toString());deviceToken=prefs.getString("device_token",digest("mollytv/token/"+id));
        recovery=digest("mollytv/restore/"+id);prefs.edit().putString("device_mac",deviceMac).putString("device_token",deviceToken).apply();
    }
    private String vault(String value) throws Exception {
        java.security.KeyStore keys=java.security.KeyStore.getInstance("AndroidKeyStore");keys.load(null);
        String alias="molly_v16_accounts";
        if(!keys.containsAlias(alias)){
            javax.crypto.KeyGenerator gen=javax.crypto.KeyGenerator.getInstance("AES","AndroidKeyStore");
            gen.init(new android.security.keystore.KeyGenParameterSpec.Builder(alias,3)
                .setBlockModes("GCM").setEncryptionPaddings("NoPadding").build());gen.generateKey();
        }
        javax.crypto.Cipher cipher=javax.crypto.Cipher.getInstance("AES/GCM/NoPadding");
        java.security.Key key=keys.getKey(alias,null);
        if(value!=null){
            cipher.init(javax.crypto.Cipher.ENCRYPT_MODE,key);
            String iv=android.util.Base64.encodeToString(cipher.getIV(),2);
            String encrypted=android.util.Base64.encodeToString(cipher.doFinal(value.getBytes("UTF-8")),2);
            prefs.edit().putString(alias,iv+"."+encrypted).apply();return "";
        }
        String saved=prefs.getString(alias,"");if(saved.isEmpty())return "{}";
        int split=saved.indexOf('.');
        cipher.init(javax.crypto.Cipher.DECRYPT_MODE,key,new javax.crypto.spec.GCMParameterSpec(128,android.util.Base64.decode(saved.substring(0,split),2)));
        return new String(cipher.doFinal(android.util.Base64.decode(saved.substring(split+1),2)),"UTF-8");
    }
    private void showPortalError(String reason) {
        if (dead || portalError != null) return;
        if(!usingLocalPage){
            usingLocalPage=true;
            web.loadUrl(PORTAL+"?local=1");return;
        }
        pageReady = false;
        portalError = new LinearLayout(this);
        portalError.setOrientation(LinearLayout.VERTICAL);
        portalError.setGravity(android.view.Gravity.CENTER);
        portalError.setBackgroundColor(Color.rgb(17,20,28));
        TextView message = new TextView(this);
        message.setTextColor(Color.WHITE);
        message.setGravity(android.view.Gravity.CENTER);
        message.setText("Não foi possível abrir a Molly TV.\n" + reason);
        android.widget.Button retry = new android.widget.Button(this);
        retry.setText("Tentar novamente");
        retry.setOnClickListener(v -> {usingLocalPage=false;web.loadUrl(PORTAL);});
        android.widget.ImageView logo=new android.widget.ImageView(this);logo.setImageResource(R.drawable.app_icon);portalError.addView(logo,new LinearLayout.LayoutParams(dp(80),dp(80)));portalError.addView(message); portalError.addView(retry);
        root.addView(portalError,new FrameLayout.LayoutParams(-1,-1));
        retry.requestFocus();
    }
    private static boolean portalOrigin(Uri u) {
        if (u == null || !"player.nossaloja.sbs".equalsIgnoreCase(u.getHost()) || u.getUserInfo()!=null) return false;
        int port = u.getPort();
        return ("http".equalsIgnoreCase(u.getScheme()) && (port==-1 || port==80))
            || ("https".equalsIgnoreCase(u.getScheme()) && (port==-1 || port==443));
    }
    private static boolean portal(Uri u){return u!=null&&portalOrigin(u)&&"/molly3.0/android.php".equals(u.getPath());}
    private void openExternal(Uri u){if(u==null)return;String scheme=u.getScheme();if(!"https".equalsIgnoreCase(scheme)&&!"http".equalsIgnoreCase(scheme)&&!"whatsapp".equalsIgnoreCase(scheme))return;try{startActivity(new Intent(Intent.ACTION_VIEW,u));}catch(Exception e){Toast.makeText(this,"Não há aplicativo para abrir este link.",Toast.LENGTH_SHORT).show();}}
    private void handle(JSONObject o) throws JSONException {
        String op=o.optString("op");
        if("themeColor".equals(op)){String key=o.optString("color");if(Arrays.asList("purple","blue","cyan","green","yellow","orange","red","teal","white","black").contains(key)){themeColor=key;applyControlsAccent();}return;}
        if("playerUi".equals(op)){playerUi=o;if(fullControls!=null){fullControls.state(o);if(!fullControls.active()||fullControls.webModal())web.requestFocus();}return;}
        if("playerReveal".equals(op)){if(fullControls!=null)fullControls.reveal(false);return;}
        if("playerEpg".equals(op)){receiveEpg(o);return;}
        if("layout".equals(op)){receiveLayout(o);return;}
        if("connectionState".equals(op)){
            android.net.ConnectivityManager cm=(android.net.ConnectivityManager)getSystemService(CONNECTIVITY_SERVICE);
            android.net.NetworkCapabilities nc=cm.getNetworkCapabilities(cm.getActiveNetwork());
            boolean ok=nc!=null && nc.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED);
            web.evaluateJavascript("window.m16Network?.("+ok+")",null);return;
        }
        if("textFocus".equals(op)){textFieldWaiting=o.optBoolean("waiting");return;}
        if("keyboard".equals(op)){
            web.postDelayed(()->{if(dead||!pageReady||!web.hasFocus()||textFieldWaiting)return;android.view.inputmethod.InputMethodManager ime=(android.view.inputmethod.InputMethodManager)getSystemService(INPUT_METHOD_SERVICE);if(ime!=null)ime.showSoftInput(web,android.view.inputmethod.InputMethodManager.SHOW_IMPLICIT);},60);return;
        }
        if("saveAccounts".equals(op)){try{vault(o.getJSONObject("data").toString());}catch(Exception ex){android.util.Log.w("MollyTV","Falha ao salvar contas");}return;}
        if ("deviceIdentity".equals(op)){
            String saved="{}";try{saved=vault(null);}catch(Exception ignored){}
            web.evaluateJavascript("window.m15Identity?.("+JSONObject.quote(deviceMac)+","+JSONObject.quote(deviceToken)+","+JSONObject.quote(recovery)+","+JSONObject.quote(saved)+")",null);return;
        }
        if ("catalogOpen".equals(op)) {
            int epoch = pageEpoch;
            catalogs.start(o.optString("id"), o.optString("url"),o.optBoolean("fresh"), (id,error) -> handler.post(() -> {
                if (!dead && pageReady && epoch==pageEpoch)
                    web.evaluateJavascript("window.mollyCatalogReady?.("+JSONObject.quote(id)+","+JSONObject.quote(error)+")",null);
            }));
            return;
        }
        if ("catalogFinish".equals(op)) { catalogs.finish(o.optString("id"),o.optBoolean("valid")); return; }
        if("api".equals(op)){fetchApi(o);return;}
        if("orientation".equals(op)){int desired="landscape".equals(o.optString("value"))?ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE:ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED;if(getRequestedOrientation()!=desired)setRequestedOrientation(desired);return;}
        if("radioQueue".equals(op)){radioStations=o.optJSONArray("stations");stationIndex=o.optInt("index");return;}
        if("fullscreen".equals(op)){full=true;applyFull();return;}
        if("exit".equals(op)){confirmExit();return;}
        if("channelFocus".equals(op)){channelFocused=o.optBoolean("focused");return;}
        if("settings".equals(op)){showSettingsKey(o.optString("key"));return;}
        if("tracks".equals(op)){showTrackMenu();return;}
        if("diagnostic".equals(op)){showDiagnostic();return;}
        if("aspect".equals(op)){showAspect();return;}
        if("timerQuiet".equals(op)){quietTimer();return;}
        if("timerBell".equals(op)){quietTimer();try{timerTone=android.media.MediaPlayer.create(this,R.raw.timer_bell);if(timerTone!=null){timerTone.setOnCompletionListener(mp->quietTimer());timerTone.start();}}catch(RuntimeException ignored){}return;}
        if("configure".equals(op)){
            if(dnsFirstConfig && o.optBoolean("dnsReset",prefs.getBoolean("dnsReset",false))){
                prefs.edit().putString("dns","auto").apply();
                PlayerNetwork.select("auto");
            }
            dnsFirstConfig=false;
            if(o.has("dnsReset"))prefs.edit().putBoolean("dnsReset",o.optBoolean("dnsReset")).apply();
            sendPrefs();startIntro(o.optJSONObject("intro"));if(!introDone)releaseIntroGate();return;}
        if("resumeChoice".equals(op)){resumeChoice(o.optLong("id"),o.optDouble("position"));return;}
        if("radio".equals(o.optString("slot"))){handleRadio(o);return;}
        Slot s=slots.get(o.optString("slot"));if(s==null)return;long token=o.optLong("token");
        if("stop".equals(op)){release(s);s.token=token;return;}
        if("play".equals(op)){start(s,token,o.optString("url"),o.optString("ext"),o.optBoolean("muted"),o.optBoolean("live"),o.optBoolean("autoFallback"));return;}
        if(s.player==null||s.token!=token)return;
        switch(op){
            case "pause":s.player.pause();break;
            case "resume":if(foreground)s.player.play();break;
            case "seek":s.player.seekTo(Math.max(0,(long)(o.optDouble("position",0)*1000)));break;
            case "mute":s.player.setVolume(o.optBoolean("muted")?0f:1f);break;
        }
    }
    private boolean httpUrl(String raw){try{Uri u=Uri.parse(raw);return ("http".equalsIgnoreCase(u.getScheme())||"https".equalsIgnoreCase(u.getScheme()))&&u.getHost()!=null&&u.getUserInfo()==null;}catch(Exception e){return false;}}
    private void start(Slot s,long token,String url,String ext,boolean mute,boolean live,boolean autoFallback){
        release(s);s.token=token;s.retries=0;s.live=live;s.autoFallback=autoFallback;
        if(!httpUrl(url)){error(s);return;}
        if("pip".equals(s.name) && !playerUi.optBoolean("multiAllowed") && playerUi.optBoolean("full")){error(s);return;}
        try{
            androidx.media3.datasource.DataSource.Factory http=PlayerNetwork.media(true);
            ExoPlayer p=new ExoPlayer.Builder(this).setMediaSourceFactory(new DefaultMediaSourceFactory(this).setDataSourceFactory(http)).build();
            if("pip".equals(s.name))p.setTrackSelectionParameters(p.getTrackSelectionParameters().buildUpon().setMaxVideoSize(854,480).setTrackTypeDisabled(C.TRACK_TYPE_AUDIO,true).build());
            s.player=p;s.active=true;
            if("main".equals(s.name))p.addAnalyticsListener(new androidx.media3.exoplayer.analytics.AnalyticsListener(){
                @Override public void onVideoDecoderInitialized(EventTime eventTime,String decoderName,long initializedTimestampMs,long initializationDurationMs){if(s.player==p)s.decoderName=decoderName;}
            });if(s.view!=null)s.view.setPlayer(p);p.setVolume(mute?0f:1f);
            if("main".equals(s.name)){p.setWakeMode(C.WAKE_MODE_NETWORK);applyAspect();p.setAudioAttributes(new AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MOVIE).build(),true);p.setHandleAudioBecomingNoisy(true);}
            p.addListener(new Player.Listener(){@Override public void onPlayerError(PlaybackException e){if(s.player!=p||s.token!=token)return;if("pip".equals(s.name)){release(s);error(s);playerCommand("pipClose");Toast.makeText(MainActivity.this,"Multitela indisponível neste aparelho.",Toast.LENGTH_SHORT).show();return;}if(s.live){if(s.autoFallback&&++s.retries>=2){s.autoFallback=false;error(s);}return;}if(s.retries<2&&foreground){int wait=++s.retries;handler.postDelayed(()->{if(!dead&&s.player==p&&s.token==token&&foreground){p.prepare();p.play();}},wait*1200L);}else error(s);}});
            MediaItem.Builder item=new MediaItem.Builder().setUri(url);
            if("m3u8".equalsIgnoreCase(ext))item.setMimeType(MimeTypes.APPLICATION_M3U8);
            p.setMediaItem(item.build());p.prepare();p.setPlayWhenReady(foreground);s.resume=!foreground;if(lastLayout!=null)layout(lastLayout);
        }catch(Exception e){release(s);s.token=token;error(s);}
    }
    private void release(Slot s){if(s.view!=null){s.view.setPlayer(null);s.view.setVisibility(View.INVISIBLE);}if(s.player!=null){if(s.player instanceof ExoPlayer)((ExoPlayer)s.player).release();s.player=null;}s.active=false;s.resume=false;s.live=false;s.autoFallback=false;s.watchAt=0;s.watchPosition=-1;s.watchFrames=-1;s.stalled=0;s.sampleAt=0;s.sampleRendered=0;s.measuredFps=-1;s.decoderName="";}
    private void releaseAll(){for(Slot s:slots.values())release(s);}
    private void error(Slot s){try{JSONObject e=new JSONObject();e.put("op","error");e.put("slot",s.name);e.put("token",s.token);emit(e);}catch(JSONException ignored){}}
    private void emit(JSONObject obj){if(dead||web==null||!pageReady)return;web.evaluateJavascript("window.XTNativeEvent&&window.XTNativeEvent("+obj.toString().replace("\u2028","\\u2028").replace("\u2029","\\u2029")+")",null);}
    // Local live watchdog; no portal call. Allow ordinary buffering before retrying.
    private void watchLive(Slot s,Player p){
        if(!s.live||!foreground||!p.getPlayWhenReady()||p.getPlaybackSuppressionReason()!=Player.PLAYBACK_SUPPRESSION_REASON_NONE){s.stalled=0;s.watchPosition=-1;s.watchFrames=-1;return;}
        long now=android.os.SystemClock.elapsedRealtime();if(now-s.watchAt<3000)return;s.watchAt=now;
        long pos=p.getCurrentPosition();int state=p.getPlaybackState();int frames=-1;
        if(p instanceof ExoPlayer){androidx.media3.exoplayer.DecoderCounters dc=((ExoPlayer)p).getVideoDecoderCounters();if(dc!=null)frames=dc.renderedOutputBufferCount;}
        boolean noPosition=s.watchPosition>=0 && Math.abs(pos-s.watchPosition)<150;
        boolean noFrames=frames>=0&&s.watchFrames>=0&&frames==s.watchFrames&&s.view!=null&&s.view.getVisibility()==View.VISIBLE;
        s.watchPosition=pos;s.watchFrames=frames;
        if(state==Player.STATE_IDLE||state==Player.STATE_ENDED||p.getPlayerError()!=null || ((noPosition||noFrames)&&++s.stalled>=4)){
            s.stalled=0;s.watchPosition=-1;s.watchFrames=-1;
            MediaItem item=p.getCurrentMediaItem();if(item==null)return;
            p.setMediaItem(item);p.prepare();p.setPlayWhenReady(true);
        }else if(!noPosition&&!noFrames)s.stalled=0;
    }
    private final Runnable tick=new Runnable(){@Override public void run(){if(dead)return;for(Slot s:slots.values())if(s.player!=null){try{Player p=s.player;watchLive(s,p);if("main".equals(s.name)&&p instanceof ExoPlayer)sampleVideo(s,(ExoPlayer)p);long d=p.getDuration();JSONObject e=new JSONObject();e.put("op","state");e.put("slot",s.name);e.put("token",s.token);e.put("paused",!p.getPlayWhenReady());e.put("ready",p.getPlaybackState()==Player.STATE_READY);e.put("ended",!s.live&&p.getPlaybackState()==Player.STATE_ENDED);e.put("duration",d<0?-1:d/1000.0);e.put("position",Math.max(0,p.getCurrentPosition())/1000.0);emit(e);}catch(Exception ignored){}}emitRadioState();if(fullControls!=null&&fullControls.active())fullControls.updatePlayback();handler.postDelayed(this,lightMode()?750:500);}};
    // Single video uses the compositor-backed SurfaceView; retain TextureView for overlapping video.
    private void ensureMainSurface(boolean useTexture){
        Slot s=slots.get("main");if(s==null||s.view==null)return;
        boolean isTexture=s.view.getVideoSurfaceView() instanceof android.view.TextureView;
        if(isTexture==useTexture)return;
        PlayerView old=s.view;
        PlayerView next=(PlayerView)getLayoutInflater().inflate(useTexture?R.layout.native_video:R.layout.native_video_surface,root,false);
        next.setUseController(false);next.setFocusable(false);next.setClickable(false);
        next.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        next.setResizeMode(old.getResizeMode());next.setVisibility(old.getVisibility());next.setAlpha(old.getAlpha());
        int index=root.indexOfChild(old);FrameLayout.LayoutParams lp=new FrameLayout.LayoutParams((FrameLayout.LayoutParams)old.getLayoutParams());
        root.addView(next,index,lp);s.view=next;
        if(s.player!=null)PlayerView.switchTargetView(s.player,old,next);
        root.removeView(old);
    }
    private void layout(JSONObject o){
        lastLayout=o;
        double w=o.optDouble("width",0),h=o.optDouble("height",0);if(w<=0||h<=0||web.getWidth()<=0||web.getHeight()<=0)return;
        double sx=web.getWidth()/w,sy=web.getHeight()/h;JSONArray list=o.optJSONArray("views");Set<String> visible=new HashSet<>();
        boolean overlapping=false;if(list!=null)for(int i=0;i<list.length();i++){JSONObject r=list.optJSONObject(i);if(r!=null&&(r.optString("slot").equals("pip")||r.optString("slot").equals("epg"))){overlapping=true;break;}}
        ensureMainSurface(overlapping||prefs.getBoolean("force_texture",false));
        if(list!=null)for(int i=0;i<list.length();i++){JSONObject r=list.optJSONObject(i);if(r==null)continue;Slot s=slots.get(r.optString("slot"));if(s==null||s.view==null)continue;visible.add(s.name);int x=(int)Math.round(r.optDouble("x")*sx),y=(int)Math.round(r.optDouble("y")*sy),vw=Math.max(1,(int)Math.round(r.optDouble("w")*sx)),vh=Math.max(1,(int)Math.round(r.optDouble("h")*sy));if("main".equals(s.name)&&"16:9".equals(prefs.getString("aspect","original"))){int nw=Math.min(vw,Math.round(vh*16f/9f)),nh=Math.min(vh,Math.round(vw*9f/16f));x+=(vw-nw)/2;y+=(vh-nh)/2;vw=nw;vh=nh;}FrameLayout.LayoutParams p=(FrameLayout.LayoutParams)s.view.getLayoutParams();if(p.width!=vw||p.height!=vh||p.leftMargin!=x||p.topMargin!=y){p.width=vw;p.height=vh;p.leftMargin=x;p.topMargin=y;s.view.setLayoutParams(p);}float alpha=(float)Math.max(0,Math.min(1,r.optDouble("alpha",1)));if(s.view.getAlpha()!=alpha)s.view.setAlpha(alpha);int visibility=s.active?View.VISIBLE:View.INVISIBLE;if(s.view.getVisibility()!=visibility)s.view.setVisibility(visibility);}
        for(Slot s:slots.values())if(s.view!=null&&!visible.contains(s.name)&&s.view.getVisibility()!=View.INVISIBLE)s.view.setVisibility(View.INVISIBLE);
    }
    private void fetchApi(JSONObject o){
        final long id=o.optLong("id");final String raw=o.optString("url");final int epoch=pageEpoch;
        if(!httpUrl(raw)||Uri.parse(raw).getPath()==null||!Uri.parse(raw).getPath().endsWith("/player_api.php")){apiResult(id,epoch,false,"","Endereço de API inválido.");return;}
        network.execute(()->{try(okhttp3.Response response=CatalogStore.connect(new URL(raw))){try(InputStream in=response.body().byteStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){byte[] b=new byte[16384];int n,total=0;while((n=in.read(b))!=-1){total+=n;if(total>48*1024*1024)throw new CatalogStore.ApiError("A resposta excedeu o limite de 48 MiB.");out.write(b,0,n);}apiResult(id,epoch,true,new String(out.toByteArray(),StandardCharsets.UTF_8),"");}}catch(Exception e){apiResult(id,epoch,false,"",e instanceof CatalogStore.ApiError ? e.getMessage() : "Não foi possível conectar ao servidor IPTV.");}});
    }
    private void apiResult(long id,int epoch,boolean ok,String body,String err){handler.post(()->{if(dead||epoch!=pageEpoch)return;try{JSONObject x=new JSONObject();x.put("op","api");x.put("id",id);x.put("ok",ok);if(ok)x.put("body",body);else x.put("error",err);emit(x);}catch(Exception ignored){}});}
    private void applyFull(){getWindow().getDecorView().setSystemUiVisibility(full?(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY|View.SYSTEM_UI_FLAG_FULLSCREEN|View.SYSTEM_UI_FLAG_HIDE_NAVIGATION):0);}
    @Override public void onWindowFocusChanged(boolean focus){super.onWindowFocusChanged(focus);if(focus)applyFull();}
    private boolean channelFocused, channelKeyHeld, textFieldWaiting, textFieldKeyHeld;
    @Override public boolean dispatchKeyEvent(KeyEvent event){
        int key=event.getKeyCode();
        boolean select=key==KeyEvent.KEYCODE_DPAD_CENTER || key==KeyEvent.KEYCODE_ENTER || key==KeyEvent.KEYCODE_NUMPAD_ENTER || key==KeyEvent.KEYCODE_BUTTON_A;
        if(select && textFieldKeyHeld){
            if(event.getAction()==KeyEvent.ACTION_UP){textFieldKeyHeld=false;return true;}
            if(event.getRepeatCount()>0)return true;
            textFieldKeyHeld=false;
        }
        if(select && channelKeyHeld){
            if(event.getAction()==KeyEvent.ACTION_UP){
                channelKeyHeld=false;
                web.evaluateJavascript("window.m18ChannelKey?.(false)",null);
            }
            return true;
        }
        if(introView==null && fullControls!=null && fullControls.handleKey(event))return true;
        if(select && event.getAction()==KeyEvent.ACTION_DOWN && event.getRepeatCount()==0 && pageReady && web.hasFocus() && textFieldWaiting && introView==null && !dialogOpen()){
            textFieldKeyHeld=true;web.evaluateJavascript("window.m22OpenFocusedField?.()",null);return true;
        }
        if(select && event.getAction()==KeyEvent.ACTION_DOWN && event.getRepeatCount()==0 && pageReady && web.hasFocus() && channelFocused && introView==null){
            channelKeyHeld=true;
            web.evaluateJavascript("window.m18ChannelKey?.(true)",null);
            return true;
        }
        return super.dispatchKeyEvent(event);
    }
    @Override public void onBackPressed(){if(introView!=null){finishIntro();return;}if(pageReady)web.evaluateJavascript("if(window.XTAndroidBack){window.XTAndroidBack();}",null);else confirmExit();}
    @Override protected void onPause(){foreground=false;handler.removeCallbacks(tick);if(fullControls!=null)fullControls.suspendTimer();for(Slot s:slots.values())if(s.player!=null){s.resume=s.player.getPlayWhenReady();s.player.pause();}if(introView!=null)finishIntro();if(web!=null)web.onPause();super.onPause();}
    @Override protected void onResume(){super.onResume();foreground=true;handler.removeCallbacks(tick);handler.postDelayed(tick,500);if(fullControls!=null)fullControls.arm();if(web!=null)web.onResume();for(Slot s:slots.values())if(s.player!=null&&s.resume){s.resume=false;s.player.play();}}
    private String tr(String pt,String en,String es){String l=prefs.getString("lang","pt");return l.equals("en")?en:l.equals("es")?es:pt;}
    private int[] exitPalette(){switch(themeColor){
        case "white":return new int[]{0xffffffff,0xffaeb6c2,0xff4a525d};case "black":return new int[]{0xff7a7a7a,0xff252525,0xff050505};case "blue":return new int[]{0xff728dff,0xff2946cc,0xff0a164d};case "cyan":return new int[]{0xff37dbff,0xff027eae,0xff053040};
        case "green":return new int[]{0xff75ef4e,0xff228523,0xff10350b};case "yellow":return new int[]{0xffffd76a,0xffaf710d,0xff3b2304};
        case "orange":return new int[]{0xffffae65,0xffc74c08,0xff3d1404};case "red":return new int[]{0xffff617d,0xffb90d3e,0xff400a16};
        case "teal":return new int[]{0xff42ebcf,0xff078779,0xff05342e};default:return new int[]{0xffc84dff,0xff7212c9,0xff250535};}}
    private android.graphics.drawable.GradientDrawable exitGradient(int[] p,boolean focus,boolean panel){
        android.graphics.drawable.GradientDrawable g=new android.graphics.drawable.GradientDrawable(android.graphics.drawable.GradientDrawable.Orientation.TL_BR,panel?new int[]{p[2],0xff100c1a,p[2]}:new int[]{p[1],p[2],p[1]});g.setCornerRadius(dp(panel?20:12));g.setStroke(dp(focus?3:1),focus?Color.WHITE:p[0]);return g;}
    private android.widget.Button exitButton(String label,int[] p){android.widget.Button b=new android.widget.Button(this);b.setText(label);b.setTextColor(Color.WHITE);b.setTextSize(18);b.setAllCaps(false);b.setFocusable(true);b.setFocusableInTouchMode(true);android.graphics.drawable.StateListDrawable bg=new android.graphics.drawable.StateListDrawable();bg.addState(new int[]{android.R.attr.state_focused},exitGradient(p,true,false));bg.addState(new int[]{android.R.attr.state_pressed},exitGradient(p,true,false));bg.addState(new int[]{},exitGradient(p,false,false));b.setBackground(bg);return b;}
    private void confirmExit(){if(activeDialog!=null&&activeDialog.isShowing())return;int[] p=exitPalette();LinearLayout panel=new LinearLayout(this);panel.setOrientation(LinearLayout.VERTICAL);panel.setGravity(android.view.Gravity.CENTER);panel.setPadding(dp(22),dp(18),dp(22),dp(20));panel.setBackground(exitGradient(p,false,true));android.widget.ImageView power=new android.widget.ImageView(this);power.setImageResource(br.com.playerxtream.R.drawable.ic_power);power.setColorFilter(p[0]);power.setContentDescription("Sair");panel.addView(power,new LinearLayout.LayoutParams(dp(42),dp(42)));TextView title=new TextView(this);title.setText(tr("Deseja sair do aplicativo?","Exit the application?","¿Salir de la aplicación?"));title.setTextColor(Color.WHITE);title.setTextSize(22);title.setGravity(android.view.Gravity.CENTER);title.setPadding(0,dp(8),0,dp(18));panel.addView(title,new LinearLayout.LayoutParams(-1,-2));LinearLayout row=new LinearLayout(this);row.setOrientation(LinearLayout.HORIZONTAL);android.widget.Button yes=exitButton(tr("✓ Sim","✓ Yes","✓ Sí"),p),no=exitButton(tr("✕ Não","✕ No","✕ No"),p);yes.setId(View.generateViewId());no.setId(View.generateViewId());yes.setNextFocusRightId(no.getId());no.setNextFocusLeftId(yes.getId());LinearLayout.LayoutParams ly=new LinearLayout.LayoutParams(0,dp(52),1);ly.setMarginEnd(dp(8));row.addView(yes,ly);row.addView(no,new LinearLayout.LayoutParams(0,dp(52),1));panel.addView(row,new LinearLayout.LayoutParams(-1,-2));AlertDialog dialog=new AlertDialog.Builder(this).setView(panel).create();activeDialog=dialog;no.setOnClickListener(v->dialog.dismiss());yes.setOnClickListener(v->{dialog.dismiss();radioRequested=false;if(radio!=null){radio.stop();radio.clearMediaItems();}stopService(new Intent(this,RadioService.class));releaseAll();finish();});presentDialog(dialog);android.view.Window win=dialog.getWindow();if(win!=null){win.setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(Color.TRANSPARENT));win.setLayout(Math.min(dp(540),Math.max(dp(240),root.getWidth()-dp(32))),-2);win.setDimAmount(.68f);}no.requestFocus();}
    private void applyControlsAccent(){if(fullControls==null)return;int[] p=exitPalette();boolean white="white".equals(themeColor);fullControls.setAccent(p[0],white?p[2]:p[1]);}
    private android.graphics.drawable.Drawable dialogBackground(){int[] p=exitPalette();android.graphics.drawable.GradientDrawable g=new android.graphics.drawable.GradientDrawable();g.setColor(0xf2121420);g.setCornerRadius(dp(16));g.setStroke(dp(1.5f),p[0]&0x99ffffff);return g;}
    private boolean dialogOpen(){return activeDialog!=null&&activeDialog.isShowing();}
    private int immersiveFlags(){return View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY|View.SYSTEM_UI_FLAG_FULLSCREEN|View.SYSTEM_UI_FLAG_HIDE_NAVIGATION;}
    private void presentDialog(AlertDialog dialog){
        if(dead||isFinishing())return;
        if(fullControls!=null)fullControls.suspendTimer();
        dialog.setOnDismissListener(d->{
            if(activeDialog!=dialog)return;
            activeDialog=null;
            if(!dead)handler.post(()->{if(dead||dialogOpen())return;applyFull();if(fullControls!=null&&fullControls.active()&&!fullControls.webModal())fullControls.reveal(true);else if(web!=null)web.requestFocus();});
        });
        android.view.Window window=dialog.getWindow();
        if(window!=null){window.addFlags(WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE);window.setBackgroundDrawable(dialogBackground());window.getDecorView().setSystemUiVisibility(immersiveFlags());}
        dialog.show();
        window=dialog.getWindow();if(window!=null){window.getDecorView().setSystemUiVisibility(immersiveFlags());window.clearFlags(WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE);}
    }
    private void playerCommand(String cmd){playerCommand(cmd,JSONObject.NULL);}
    private void playerCommand(String cmd,Object arg){
        if(!pageReady||dead||web==null)return;
        String value=arg==null||arg==JSONObject.NULL?"null":arg instanceof Number?arg.toString():JSONObject.quote(String.valueOf(arg));
        web.evaluateJavascript("window.XTNativePlayerCommand&&window.XTNativePlayerCommand("+JSONObject.quote(cmd)+","+value+")",null);
    }
    private void nativeSeek(long position){Player p=mainPlayer();if(p!=null&&p.isCurrentMediaItemSeekable()&&p.getDuration()>0)p.seekTo(Math.max(0,Math.min(p.getDuration(),position)));}
    private void playerAction(String cmd){
        if(fullControls==null||!fullControls.active()||fullControls.webModal()||dialogOpen())return;
        Player p=mainPlayer();
        switch(cmd){
            case "aspect":showAspect();break;
            case "tracks":showTrackMenu();break;
            case "diagnostic":showDiagnostic();break;
            case "epg":if(fullControls.live())showNativeEpg();break;
            case "multi":if(fullControls.live() && playerUi.optBoolean("multiAllowed"))showPipMenu();break;
            case "play":if(fullControls.live())break;if(p!=null){if(p.getPlayWhenReady())p.pause();else if(foreground)p.play();}break;
            case "pause":if(p!=null&&!fullControls.live())p.pause();break;
            case "resume":if(p!=null&&foreground)p.play();break;
            case "rewind":if(p!=null)nativeSeek(p.getCurrentPosition()-10000);break;
            case "forward":if(p!=null)nativeSeek(p.getCurrentPosition()+10000);break;
            case "previous":case "next":
                if("previous".equals(cmd)?!fullControls.previousAllowed():!fullControls.nextAllowed())return;
                if(fullControls.movies()){if(p!=null)nativeSeek(p.getCurrentPosition()+("next".equals(cmd)?10000:-10000));}
                else playerCommand(cmd);break;
            case "timer":case "back":case "favorite":playerCommand(cmd);break;
        }
        fullControls.updatePlayback();fullControls.arm();
    }
    private void showPipMenu(){
        if(!playerUi.optBoolean("pip")){playerCommand("pipOpen");return;}
        String[] labels={tr("Abrir como principal","Make main","Abrir como principal"),tr("Trocar canal da miniatura","Change small channel","Cambiar canal pequeño"),tr("Posição da miniatura","Mini-player position","Posición de miniatura"),tr("Tamanho","Size","Tamaño"),tr("Transparência","Transparency","Transparencia"),tr("Fechar miniatura","Close mini-player","Cerrar miniatura")};
        activeDialog=new AlertDialog.Builder(this).setTitle(tr("Multitela","Multiscreen","Multipantalla")).setItems(labels,(d,i)->{
            switch(i){case 0:playerCommand("pipSwap");break;case 1:playerCommand("pipOpen");break;case 2:showPipPosition();break;
                case 3:choices(labels[3],"pipSize",new String[]{tr("Pequeno","Small","Pequeño"),tr("Médio","Medium","Mediano"),tr("Grande","Large","Grande")},new String[]{"small","medium","large"},"small",null);break;
                case 4:transparency();break;case 5:playerCommand("pipClose");break;}
        }).setNegativeButton(tr("Fechar","Close","Cerrar"),null).create();presentDialog(activeDialog);
    }
    private void showPipPosition(){
        String[] names={tr("Superior esquerdo","Top left","Superior izquierdo"),tr("Superior direito","Top right","Superior derecho"),tr("Inferior esquerdo","Bottom left","Inferior izquierdo"),tr("Inferior direito","Bottom right","Inferior derecho")};String[] keys={"tl","tr","bl","br"};
        activeDialog=new AlertDialog.Builder(this).setTitle(tr("Posição da miniatura","Mini-player position","Posición de miniatura")).setItems(names,(d,i)->playerCommand("pipPosition",keys[i])).setNegativeButton(tr("Cancelar","Cancel","Cancelar"),null).create();presentDialog(activeDialog);
    }
    private void showNativeEpg(){
        final long req=++epgRequest;
        LinearLayout content=new LinearLayout(this);content.setOrientation(LinearLayout.VERTICAL);content.setPadding(dp(12),0,dp(12),dp(4));
        epgMessage=new TextView(this);epgMessage.setTextColor(Color.WHITE);epgMessage.setTextSize(14);epgMessage.setPadding(dp(8),dp(8),dp(8),dp(8));epgMessage.setText(tr("Carregando programação…","Loading guide…","Cargando programación…"));content.addView(epgMessage,new LinearLayout.LayoutParams(-1,-2));
        epgList=new android.widget.ListView(this);epgList.setChoiceMode(android.widget.ListView.CHOICE_MODE_SINGLE);epgList.setDividerHeight(dp(1));epgList.setFocusable(true);epgList.setFocusableInTouchMode(true);
        int h=Math.max(dp(90),Math.min(dp(250),root.getHeight()/2));content.addView(epgList,new LinearLayout.LayoutParams(-1,h));
        activeDialog=new AlertDialog.Builder(this).setTitle("EPG — "+playerUi.optString("title",tr("Programação","Program guide","Programación"))).setView(content).setNegativeButton(tr("Fechar","Close","Cerrar"),null).create();
        epgDialog=activeDialog;presentDialog(activeDialog);
        android.view.Window w=epgDialog.getWindow();if(w!=null){w.setGravity(android.view.Gravity.BOTTOM);w.setLayout(Math.max(dp(220),root.getWidth()-dp(28)),-2);w.setDimAmount(.35f);}
        playerCommand("epg",req);
    }
    private int dp(float n){return Math.round(n*getResources().getDisplayMetrics().density);}
    private void receiveEpg(JSONObject o){
        if(o.optLong("requestId")!=epgRequest||epgDialog==null||!epgDialog.isShowing()||epgList==null||epgMessage==null)return;
        JSONArray rows=o.optJSONArray("rows");final ArrayList<String> labels=new ArrayList<>();final ArrayList<Boolean> airing=new ArrayList<>();int current=-1;
        if(rows!=null)for(int i=0;i<Math.min(rows.length(),250);i++){JSONObject r=rows.optJSONObject(i);if(r==null)continue;boolean now=r.optBoolean("now");if(now&&current<0)current=labels.size();airing.add(now);labels.add((now?"● "+tr("AGORA","NOW","AHORA")+"   ":"")+r.optString("day")+"  "+r.optString("time")+"\n"+r.optString("title"));}
        epgMessage.setText(labels.isEmpty()?o.optString("message",tr("Sem programação disponível.","No guide available.","Sin programación disponible.")):tr("Use ↑ e ↓ para consultar a programação.","Use ↑ and ↓ to browse the guide.","Usa ↑ y ↓ para consultar la guía."));
        epgList.setAdapter(new android.widget.ArrayAdapter<String>(this,android.R.layout.simple_list_item_1,labels){@Override public View getView(int position,View recycled,android.view.ViewGroup parent){TextView v=(TextView)super.getView(position,recycled,parent);v.setTextSize(14);v.setTextColor(airing.get(position)?0xffc4b5fd:Color.WHITE);v.setMinHeight(dp(46));v.setPadding(dp(8),dp(4),dp(8),dp(4));return v;}});
        epgList.setVisibility(labels.isEmpty()?View.GONE:View.VISIBLE);
        if(!labels.isEmpty()){epgList.requestFocus();epgList.setSelection(current>=0?current:0);}
    }
    private void sendPrefs(){try{JSONObject p=new JSONObject();p.put("performance",performanceMode());p.put("performanceLight",lightMode());p.put("dns",prefs.getString("dns","auto"));p.put("lang",prefs.getString("lang","pt"));p.put("format",prefs.getString("format","auto"));p.put("pipSize",prefs.getString("pipSize","small"));p.put("pipTransparency",prefs.getInt("pipTransparency",50));p.put("aspect",prefs.getString("aspect","original"));JSONObject e=new JSONObject();e.put("op","prefs");e.put("prefs",p);emit(e);}catch(Exception ignored){}}
    private void choices(String title,String key,String[] labels,String[] vals,String def,Runnable after){String current=prefs.getString(key,def);int selected=Arrays.asList(vals).indexOf(current);activeDialog=new AlertDialog.Builder(this).setTitle(title).setSingleChoiceItems(labels,selected,(d,i)->{prefs.edit().putString(key,vals[i]).apply();sendPrefs();d.dismiss();if(after!=null)after.run();}).setNegativeButton(tr("Cancelar","Cancel","Cancelar"),null).create();presentDialog(activeDialog);}
    private void showSettingsKey(String key){switch(key){case "performance":performanceSettings();break;case "dns":choices("DNS do player","dns",new String[]{"Automático","Cloudflare","Google","Quad9"},new String[]{"auto","cloudflare","google","quad9"},"auto",()->PlayerNetwork.select(prefs.getString("dns","auto")));break;case "lang":choices(tr("Idioma","Language","Idioma"),"lang",new String[]{"Português","English","Español"},new String[]{"pt","en","es"},"pt",null);break;case "format":choices(tr("Formato de transmissão","Stream format","Formato de transmisión"),"format",new String[]{tr("Automático","Automatic","Automático"),"MPEG-TS","M3U8"},new String[]{"auto","ts","m3u8"},"auto",null);break;case "categories":categoryPin();break;case "pip":activeDialog=new AlertDialog.Builder(this).setTitle(tr("Multitela","Multiscreen","Multipantalla")).setItems(new String[]{tr("Tamanho","Size","Tamaño"),tr("Transparência","Transparency","Transparencia")},(d,i)->{if(i==0)choices(tr("Tamanho","Size","Tamaño"),"pipSize",new String[]{tr("Pequeno","Small","Pequeño"),tr("Médio","Medium","Mediano"),tr("Grande","Large","Grande")},new String[]{"small","medium","large"},"small",null);else transparency();}).setNegativeButton(tr("Fechar","Close","Cerrar"),null).create();presentDialog(activeDialog);break;case "cache":activeDialog=new AlertDialog.Builder(this).setMessage(tr("Limpar cache sem apagar listas e preferências?","Clear cache without deleting playlists or preferences?","¿Limpiar caché sin borrar listas ni preferencias?")).setNegativeButton(tr("Não","No","No"),null).setPositiveButton(tr("Sim","Yes","Sí"),(d,w)->{catalogs.clear();web.evaluateJavascript("window.mollyCatalogCleared?.()",null);web.clearCache(true);Toast.makeText(this,tr("Cache limpo","Cache cleared","Caché limpia"),Toast.LENGTH_SHORT).show();}).create();presentDialog(activeDialog);break;default:showSettings();}}
    private Player mainPlayer(){Slot s=slots.get("main");return s==null?null:s.player;}
    private void showTrackMenu(){if(mainPlayer()==null){Toast.makeText(this,tr("Nenhum vídeo em reprodução","No video playing","No hay vídeo en reproducción"),Toast.LENGTH_SHORT).show();return;}activeDialog=new AlertDialog.Builder(this).setTitle(tr("Áudio / Legendas","Audio / Subtitles","Audio / Subtítulos")).setItems(new String[]{tr("Áudio","Audio","Audio"),tr("Legendas","Subtitles","Subtítulos")},(d,i)->showTracks(i==0?C.TRACK_TYPE_AUDIO:C.TRACK_TYPE_TEXT)).setNegativeButton(tr("Fechar","Close","Cerrar"),null).create();presentDialog(activeDialog);}
    private void showTracks(int type){Player p=mainPlayer();if(p==null)return;List<String> labels=new ArrayList<>();List<TrackSelectionOverride> overrides=new ArrayList<>();labels.add(tr("Automático","Automatic","Automático"));overrides.add(null);if(type==C.TRACK_TYPE_TEXT){labels.add(tr("Desativadas","Off","Desactivados"));overrides.add(null);}int selected=0;for(Tracks.Group group:p.getCurrentTracks().getGroups()){if(group.getType()!=type)continue;for(int i=0;i<group.length;i++){if(!group.isTrackSupported(i))continue;Format f=group.getTrackFormat(i);String label=f.label!=null?f.label:f.language!=null?f.language:tr("Faixa ","Track ","Pista ")+(labels.size());if(group.isTrackSelected(i))selected=labels.size();labels.add(label);overrides.add(new TrackSelectionOverride(group.getMediaTrackGroup(),i));}}if(labels.size()==(type==C.TRACK_TYPE_TEXT?2:1)){Toast.makeText(this,tr("Nenhuma faixa disponível","No tracks available","No hay pistas disponibles"),Toast.LENGTH_SHORT).show();return;}activeDialog=new AlertDialog.Builder(this).setTitle(type==C.TRACK_TYPE_AUDIO?tr("Áudio","Audio","Audio"):tr("Legendas","Subtitles","Subtítulos")).setSingleChoiceItems(labels.toArray(new String[0]),selected,(d,i)->{if(mainPlayer()!=p){d.dismiss();return;}TrackSelectionParameters.Builder b=p.getTrackSelectionParameters().buildUpon().clearOverridesOfType(type).setTrackTypeDisabled(type,type==C.TRACK_TYPE_TEXT&&i==1);if(overrides.get(i)!=null)b.addOverride(overrides.get(i));p.setTrackSelectionParameters(b.build());d.dismiss();}).setNegativeButton(tr("Cancelar","Cancel","Cancelar"),null).create();presentDialog(activeDialog);}
    private void showDiagnostic(){
        Player p=mainPlayer();StringBuilder msg=new StringBuilder();
        if(p==null)msg.append(tr("Nenhum vídeo em reprodução","No video playing","No hay vídeo en reproducción"));
        else{
            msg.append(tr("Resolução: ","Resolution: ","Resolución: ")).append(p.getVideoSize().width).append(" × ").append(p.getVideoSize().height);
            MediaItem it=p.getCurrentMediaItem();String fmt=it!=null&&it.localConfiguration!=null?it.localConfiguration.mimeType:null;
            msg.append("\n").append(tr("Formato: ","Format: ","Formato: ")).append(fmt==null?prefs.getString("format","auto"):fmt);
            for(Tracks.Group g:p.getCurrentTracks().getGroups())for(int i=0;i<g.length;i++)if(g.isTrackSelected(i)){
                Format f=g.getTrackFormat(i);int type=g.getType();
                if(type==C.TRACK_TYPE_VIDEO){msg.append("\nVídeo: ").append(f.sampleMimeType==null?"—":f.sampleMimeType);if(f.frameRate>0)msg.append(" • ").append(String.format(Locale.US,"%.1f fps",f.frameRate));if(f.averageBitrate>0)msg.append(" • ").append(f.averageBitrate/1000).append(" kbps");}
                if(type==C.TRACK_TYPE_AUDIO){msg.append("\n").append(tr("Áudio: ","Audio: ","Audio: ")).append(f.sampleMimeType==null?"—":f.sampleMimeType);if(f.channelCount>0)msg.append(" • ").append(f.channelCount).append(" ch");if(f.sampleRate>0)msg.append(" • ").append(f.sampleRate).append(" Hz");}
            }
            int state=p.getPlaybackState();String status=state==Player.STATE_BUFFERING?tr("Carregando","Buffering","Cargando"):state==Player.STATE_READY?tr("Pronto","Ready","Listo"):state==Player.STATE_ENDED?tr("Finalizado","Ended","Finalizado"):tr("Inativo","Idle","Inactivo");
            msg.append("\n").append(tr("Estado: ","State: ","Estado: ")).append(status).append("\nBuffer: ").append(Math.max(0,p.getBufferedPosition()-p.getCurrentPosition())/1000).append(" s\nMedia3 / ExoPlayer");
            Slot main=slots.get("main");if(main!=null&&main.view!=null)msg.append("\nRenderização: ").append(main.view.getVideoSurfaceView() instanceof android.view.TextureView?"TextureView":"SurfaceView");
            if(main!=null&&p instanceof ExoPlayer){
                androidx.media3.exoplayer.DecoderCounters c=((ExoPlayer)p).getVideoDecoderCounters();
                msg.append("\n").append(tr("FPS renderizados (amostra): ","Rendered FPS (sample): ","FPS renderizados (muestra): ")).append(main.measuredFps<0?"—":String.format(Locale.US,"%.1f",main.measuredFps));
                if(c!=null){c.ensureUpdated();int shown=c.renderedOutputBufferCount,dropped=c.droppedBufferCount;long sum=(long)shown+dropped;
                    msg.append("\n").append(tr("Quadros perdidos: ","Dropped frames: ","Fotogramas perdidos: ")).append(dropped).append(sum>0?String.format(Locale.US," (%.1f%%)",100.0*dropped/sum):"");
                    msg.append("\n").append(tr("Quadros renderizados: ","Rendered frames: ","Fotogramas renderizados: ")).append(shown);
                }
                if(!main.decoderName.isEmpty()){
                    msg.append("\nDecoder: ").append(main.decoderName);
                    if(android.os.Build.VERSION.SDK_INT>=29)try{for(android.media.MediaCodecInfo codec:new android.media.MediaCodecList(android.media.MediaCodecList.ALL_CODECS).getCodecInfos())if(codec.getName().equals(main.decoderName)||codec.getCanonicalName().equals(main.decoderName)){msg.append(" — ").append(codec.isHardwareAccelerated()?"Hardware":codec.isSoftwareOnly()?"Software":"—");break;}}catch(Exception ignored){}
                }
            }
            if(p.getPlayerError()!=null)msg.append("\n").append(tr("Erro: ","Error: ","Error: ")).append(p.getPlayerError().getErrorCodeName());
        }
        msg.append("\n\n").append(tr("Desempenho: ","Performance: ","Rendimiento: ")).append(performanceMode()).append(lightMode()?" → "+tr("Leve","Light","Ligero"):" → "+tr("Completo","Full","Completo"));
        if(totalRamBytes>0)msg.append("\nRAM: ").append(String.format(Locale.US,"%.2f GB",totalRamBytes/1073741824.0));
        activeDialog=new AlertDialog.Builder(this).setTitle(tr("Diagnóstico","Diagnostics","Diagnóstico")).setMessage(msg.toString()).setPositiveButton(tr("Fechar","Close","Cerrar"),null).create();presentDialog(activeDialog);
    }
    private void showSettings(){String[] l={tr("Idioma","Language","Idioma"),tr("Formato de transmissão","Stream format","Formato de transmisión"),tr("Ocultação de categorias","Hide categories","Ocultar categorías"),tr("Multitela — tamanho","Multiscreen — size","Multipantalla — tamaño"),tr("Multitela — transparência","Multiscreen — transparency","Multipantalla — transparencia"),tr("Limpar cache","Clear cache","Limpiar caché"),tr("Desempenho do aplicativo","App performance","Rendimiento de la aplicación")};activeDialog=new AlertDialog.Builder(this).setTitle(tr("Configurações","Settings","Configuración")).setItems(l,(d,i)->{switch(i){case 0:choices(l[0],"lang",new String[]{"Português","English","Español"},new String[]{"pt","en","es"},"pt",null);break;case 1:choices(l[1],"format",new String[]{tr("Automático","Automatic","Automático"),"MPEG-TS","M3U8"},new String[]{"auto","ts","m3u8"},"auto",null);break;case 2:categoryPin();break;case 3:choices(l[3],"pipSize",new String[]{tr("Pequeno","Small","Pequeño"),tr("Médio","Medium","Mediano"),tr("Grande","Large","Grande")},new String[]{"small","medium","large"},"small",null);break;case 4:transparency();break;case 6:performanceSettings();break;case 5:new AlertDialog.Builder(this).setMessage(tr("Limpar cache sem apagar as listas e preferências?","Clear cache without deleting playlists or preferences?","¿Limpiar caché sin borrar listas ni preferencias?" )).setNegativeButton(tr("Não","No","No"),null).setPositiveButton(tr("Sim","Yes","Sí"),(dd,w)->{catalogs.clear();web.evaluateJavascript("window.mollyCatalogCleared?.()",null);web.clearCache(true);Toast.makeText(this,tr("Cache limpo","Cache cleared","Caché limpia"),Toast.LENGTH_SHORT).show();}).show();break;}}).setNegativeButton(tr("Fechar","Close","Cerrar"),null).create();presentDialog(activeDialog);}
    private void categoryPin(){final EditText input=new EditText(this);input.setSingleLine(true);input.setImeOptions(android.view.inputmethod.EditorInfo.IME_ACTION_DONE);input.setInputType(InputType.TYPE_CLASS_NUMBER|InputType.TYPE_NUMBER_VARIATION_PASSWORD);input.setShowSoftInputOnFocus(false);activeDialog=new AlertDialog.Builder(this).setTitle(tr("Ocultação de categorias","Hide categories","Ocultar categorías")).setMessage(tr("Digite o PIN das categorias comuns.","Enter the PIN for ordinary categories.","Introduce el PIN de categorías normales." )).setView(input).setNegativeButton(tr("Cancelar","Cancel","Cancelar"),null).setPositiveButton("OK",(d,w)->{if("0000".equals(input.getText().toString())){try{JSONObject x=new JSONObject();x.put("op","categorySettings");emit(x);}catch(Exception ignored){}}else Toast.makeText(this,tr("PIN incorreto","Incorrect PIN","PIN incorrecto"),Toast.LENGTH_SHORT).show();}).create();presentDialog(activeDialog);
        final AlertDialog dialog=activeDialog;
        if(dialog.getWindow()!=null)dialog.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN|WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        input.setOnTouchListener((v,event)->{if(event.getAction()==android.view.MotionEvent.ACTION_DOWN)input.setShowSoftInputOnFocus(true);return false;});
        final boolean[] openingIme={false};
        input.setOnKeyListener((v,key,event)->{
            boolean ok=key==KeyEvent.KEYCODE_DPAD_CENTER||key==KeyEvent.KEYCODE_ENTER||key==KeyEvent.KEYCODE_NUMPAD_ENTER;
            if(!ok)return false;
            if(openingIme[0]){if(event.getAction()==KeyEvent.ACTION_UP){openingIme[0]=false;return true;}if(event.getRepeatCount()>0)return true;openingIme[0]=false;}
            if(!input.getShowSoftInputOnFocus()){
                if(event.getAction()==KeyEvent.ACTION_DOWN&&event.getRepeatCount()==0){openingIme[0]=true;input.setShowSoftInputOnFocus(true);android.view.inputmethod.InputMethodManager ime=(android.view.inputmethod.InputMethodManager)getSystemService(INPUT_METHOD_SERVICE);if(ime!=null)ime.showSoftInput(input,android.view.inputmethod.InputMethodManager.SHOW_IMPLICIT);}
                return true;
            }return false;
        });
        input.setOnFocusChangeListener((v,hasFocus)->{if(!hasFocus)input.setShowSoftInputOnFocus(false);});
        input.setOnEditorActionListener((view,action,event)->{
            if(event!=null && event.getKeyCode()!=KeyEvent.KEYCODE_ENTER && event.getKeyCode()!=KeyEvent.KEYCODE_NUMPAD_ENTER)return false;
            if(event!=null && event.getAction()!=KeyEvent.ACTION_UP)return true;
            android.view.inputmethod.InputMethodManager ime=(android.view.inputmethod.InputMethodManager)getSystemService(INPUT_METHOD_SERVICE);
            if(ime!=null)ime.hideSoftInputFromWindow(input.getWindowToken(),0);
            android.widget.Button confirm=dialog.getButton(AlertDialog.BUTTON_POSITIVE);
            confirm.setFocusableInTouchMode(true);confirm.requestFocus();return true;
        });}
    private void transparency(){String[] l=new String[11];for(int i=0;i<11;i++)l[i]=(i*10)+"%";activeDialog=new AlertDialog.Builder(this).setTitle(tr("Transparência","Transparency","Transparencia")).setSingleChoiceItems(l,prefs.getInt("pipTransparency",50)/10,(d,i)->{prefs.edit().putInt("pipTransparency",i*10).apply();sendPrefs();d.dismiss();}).setNegativeButton(tr("Cancelar","Cancel","Cancelar"),null).create();presentDialog(activeDialog);}
    private void showAspect(){choices(tr("Formato de tela","Aspect ratio","Formato de pantalla"),"aspect",new String[]{tr("Original","Original","Original"),tr("Esticar","Stretch","Estirar"),"Zoom","16:9"},new String[]{"original","stretch","zoom","16:9"},"original",this::applyAspect);}
    private void applyAspect(){Slot s=slots.get("main");if(s==null||s.view==null)return;String v=prefs.getString("aspect","original");s.view.setResizeMode(v.equals("stretch")||v.equals("16:9")?AspectRatioFrameLayout.RESIZE_MODE_FILL:v.equals("zoom")?AspectRatioFrameLayout.RESIZE_MODE_ZOOM:AspectRatioFrameLayout.RESIZE_MODE_FIT);if(lastLayout!=null)layout(lastLayout);}
    private void resumeChoice(long id,double pos){String t=String.format(Locale.US,"%d:%02d",(long)pos/60,(long)pos%60);activeDialog=new AlertDialog.Builder(this).setTitle(tr("Continuar assistindo?","Continue watching?","¿Continuar viendo?" )).setMessage(tr("Você parou em ","You stopped at ","Te quedaste en ")+t).setPositiveButton(tr("Continuar","Continue","Continuar"),(d,w)->sendChoice(id,"resume")).setNeutralButton(tr("Do início","From start","Desde el inicio"),(d,w)->sendChoice(id,"start")).setNegativeButton(tr("Cancelar","Cancel","Cancelar"),(d,w)->sendChoice(id,"cancel")).setOnCancelListener(d->sendChoice(id,"cancel")).create();presentDialog(activeDialog);}
    private void sendChoice(long id,String value){try{JSONObject e=new JSONObject();e.put("op","resumeChoice");e.put("id",id);e.put("choice",value);emit(e);}catch(Exception ignored){}}
    private void initRadio(){radioFuture=new MediaController.Builder(this,new SessionToken(this,new ComponentName(this,RadioService.class))).buildAsync();radioFuture.addListener(()->{try{if(dead)return;radio=radioFuture.get();if(radioRequested)playRadio();}catch(Exception ignored){}},command->handler.post(command));}
    private void handleRadio(JSONObject o){String op=o.optString("op");
        if("themeColor".equals(op)){String key=o.optString("color");if(Arrays.asList("purple","blue","cyan","green","yellow","orange","red","teal","white","black").contains(key))themeColor=key;return;}long token=o.optLong("token");if("stop".equals(op)){radioToken=token;radioRequested=false;if(radio!=null){radio.stop();radio.clearMediaItems();}return;}if("play".equals(op)){String url=o.optString("url");if(!httpUrl(url))return;radioToken=token;radioUrl=url;radioTitle=o.optString("title","Rádio");radioRequested=true;playRadio();return;}if(token!=radioToken||radio==null)return;if("pause".equals(op))radio.pause();if("resume".equals(op))radio.play();}
    private void playRadio(){if(radio==null||!radioRequested)return;
        MediaItem item=new MediaItem.Builder().setMediaId(String.valueOf(stationIndex)).setUri(radioUrl).setMediaMetadata(new MediaMetadata.Builder().setTitle(radioTitle).build()).build();
        radio.setRepeatMode(Player.REPEAT_MODE_OFF);radio.setMediaItem(item);radio.prepare();radio.play();}
    private void emitRadioState(){if(radio==null||!radioRequested)return;try{
        JSONObject e=new JSONObject();e.put("op","state");e.put("slot","radio");e.put("token",radioToken);e.put("paused",!radio.getPlayWhenReady());e.put("ready",radio.getPlaybackState()==Player.STATE_READY);e.put("ended",false);e.put("duration",-1);e.put("position",0);emit(e);}catch(Exception ignored){}}
    private void finishIntro(){releaseIntroGate();handler.removeCallbacks(introTimeout);if(introPlayer!=null){if(introView!=null)introView.setPlayer(null);introPlayer.release();introPlayer=null;}if(introView!=null&&root!=null){root.removeView(introView);introView=null;}}
    private void startIntro(JSONObject cfg){if(introDone||cfg==null||!cfg.optBoolean("enabled"))return;String version=cfg.optString("version"),path=cfg.optString("url");boolean external=httpUrl(path);
        if(!version.matches("[0-9a-f]{64}") || (!external && !path.equals("uploads/intro-"+version+".mp4")))return;introDone=true;String introBase=web.getUrl()!=null&&web.getUrl().startsWith("https://")?"https://player.nossaloja.sbs":ORIGIN;boolean audio=cfg.optBoolean("audio");File dir=new File(getFilesDir(),"intro");dir.mkdirs();File cache=new File(dir,version+".mp4");if(cache.isFile()){if(!introReleased)showIntro(cache,audio);return;}network.execute(()->{HttpURLConnection c=null;File tmp=new File(dir,version+".tmp");try{c=(HttpURLConnection)new URL(external?path:introBase+"/molly3.0/"+path).openConnection();c.setConnectTimeout(3500);c.setReadTimeout(3500);c.setInstanceFollowRedirects(false);if(c.getResponseCode()!=200)throw new Exception();MessageDigest hash=MessageDigest.getInstance("SHA-256");try(InputStream in=c.getInputStream();FileOutputStream out=new FileOutputStream(tmp)){byte[] b=new byte[8192];int n,total=0;while((n=in.read(b))!=-1){total+=n;if(total>2097152)throw new Exception();hash.update(b,0,n);out.write(b,0,n);}}StringBuilder h=new StringBuilder();for(byte b:hash.digest())h.append(String.format(Locale.US,"%02x",b&255));if((!external && !version.equals(h.toString()))||!tmp.renameTo(cache))throw new Exception();File[] old=dir.listFiles();if(old!=null)for(File f:old)if(!f.equals(cache))f.delete();handler.post(()->{if(dead||!foreground||web==null)return;if(introView==null&&!introReleased)showIntro(cache,audio);});}catch(Exception ignored){tmp.delete();handler.post(this::releaseIntroGate);}finally{if(c!=null)c.disconnect();}});}
    private void showIntro(File cache,boolean audio){handler.removeCallbacks(introGateTimeout);if(dead||!foreground||root==null){releaseIntroGate();return;}introView=new PlayerView(this);introView.setUseController(false);introView.setResizeMode(AspectRatioFrameLayout.RESIZE_MODE_FILL);introView.setBackgroundColor(Color.BLACK);root.addView(introView,new FrameLayout.LayoutParams(-1,-1));introPlayer=new ExoPlayer.Builder(this).build();introView.setPlayer(introPlayer);introPlayer.setVolume(audio?1f:0f);introPlayer.addListener(new Player.Listener(){@Override public void onPlaybackStateChanged(int state){if(state==Player.STATE_ENDED)finishIntro();}@Override public void onPlayerError(PlaybackException e){finishIntro();}});introPlayer.setMediaItem(MediaItem.fromUri(Uri.fromFile(cache)));introPlayer.prepare();introPlayer.play();handler.postDelayed(introTimeout,12000);}
    @Override protected void onDestroy(){dead=true;quietTimer();catalogs.cancelAll();if(activeDialog!=null)activeDialog.dismiss();if(fullControls!=null)fullControls.reset();finishIntro();handler.removeCallbacksAndMessages(null);releaseAll();if(radioFuture!=null)MediaController.releaseFuture(radioFuture);network.shutdownNow();if(web!=null){root.removeView(web);web.destroy();}super.onDestroy();}
}
