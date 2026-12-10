package br.com.playerxtream;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.StateListDrawable;
import android.os.Handler;
import android.text.TextUtils;
import android.view.FocusFinder;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.SeekBar;
import android.widget.TextView;
import org.json.JSONObject;
import androidx.media3.common.Player;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Controles nativos do player em tela cheia (estilo IPTV profissional):
 * barra superior com voltar/título/AO VIVO/qualidade/relógio, botões circulares com ícones,
 * barra de progresso, ferramentas em "pílulas" e indicador de buffering.
 * O Media3 continua ligado à view original; aqui ficam apenas views Android acima do WebView.
 */
final class FullscreenControls extends FrameLayout {
    interface Host {
        void command(String command);
        void seek(long position);
        Player player();
        boolean dialogOpen();
        String text(String pt, String en, String es);
    }

    /** Botão focável (D-pad/toque) composto por ícone e rótulo opcional. */
    private final class Btn extends LinearLayout {
        final ImageView icon;
        final TextView label;
        final TextView badge;
        final boolean round;
        final int size;
        Btn(Context c, int iconRes, String text, int sizeDp, boolean round, final String command) {
            super(c);
            this.round = round; this.size = dp(sizeDp);
            setOrientation(HORIZONTAL); setGravity(Gravity.CENTER);
            setFocusable(true); setFocusableInTouchMode(false); setClickable(true);
            icon = new ImageView(c); icon.setScaleType(ImageView.ScaleType.FIT_CENTER);
            icon.setImageResource(iconRes);
            int pad = round ? dp(sizeDp * 0.27f) : 0;
            if (round) {
                FrameLayout box = new FrameLayout(c);
                box.addView(icon, new FrameLayout.LayoutParams(-1, -1));
                box.setPadding(pad, pad, pad, pad);
                addView(box, new LinearLayout.LayoutParams(size, size));
                badge = new TextView(c); badge.setTextColor(Color.WHITE); badge.setTextSize(9); badge.setTypeface(null, Typeface.BOLD);
                badge.setGravity(Gravity.CENTER); badge.setVisibility(GONE);
                label = null;
            } else {
                setPadding(dp(14), 0, dp(16), 0);
                addView(icon, new LinearLayout.LayoutParams(dp(20), dp(20)));
                label = new TextView(c); label.setTextColor(Color.WHITE); label.setTextSize(13); label.setTypeface(null, Typeface.BOLD);
                label.setSingleLine(true); label.setEllipsize(TextUtils.TruncateAt.END); label.setText(text); label.setPadding(dp(8), 0, 0, 0);
                addView(label);
                badge = null;
            }
            setOnClickListener(v -> { arm(); host.command(command); });
            setOnFocusChangeListener((v, f) -> {
                if (f) { lastFocus = v; arm(); }
                v.animate().scaleX(f ? 1.12f : 1f).scaleY(f ? 1.12f : 1f).setDuration(110).start();
                refreshBg();
            });
            refreshBg();
        }
        /** Rótulo "10" sobre os ícones de retroceder/avançar. */
        void overlay(String s) {
            FrameLayout box = (FrameLayout) getChildAt(0);
            TextView t = new TextView(getContext()); t.setText(s); t.setTextColor(Color.WHITE); t.setTextSize(9); t.setTypeface(null, Typeface.BOLD);
            t.setGravity(Gravity.CENTER); t.setPadding(0, dp(2), 0, 0);
            box.addView(t, new FrameLayout.LayoutParams(-1, -1));
        }
        void refreshBg() { setBackground(bg(this)); }
        void setIcon(int res) { icon.setImageResource(res); }
        void setLabel(String s) { if (label != null) label.setText(s); }
        void tint(int color) { icon.setColorFilter(color); }
        @Override public void setEnabled(boolean e) { super.setEnabled(e); setAlpha(e ? 1f : 0.35f); setFocusable(e); setFocusableInTouchMode(false); setClickable(e); }
    }

    private final Host host;
    private final Handler handler;
    private final FrameLayout layer;           // tudo que some após 7 s
    private final LinearLayout top, bottom, transport, tools, timeline;
    private final TextView title, subtitle, liveBadge, qualityBadge, clock, elapsed, duration;
    private final Btn back, previous, play, next, rewind, forward, aspect, audio, epg, favorite, multi, diagnostic, timer;
    private final View liveDot;
    private final ProgressBar spinner;
    private final SeekBar seek;
    private final SimpleDateFormat clockFormat = new SimpleDateFormat("HH:mm", Locale.getDefault());
    private boolean fullscreen, modal, busy, dragging, canPrevious, canNext, favoriteOn;
    private String mode = "live";
    private int pos = -1, total = 0;
    private int accent = 0xffa78bfa, accentDark = 0xff5b2fb0;
    private View lastFocus;
    private final Runnable hideLater;

    FullscreenControls(Context context, Handler handler, Host host) {
        super(context);
        this.host = host; this.handler = handler;
        this.hideLater = () -> { if (!dragging && !this.host.dialogOpen()) hide(); };
        setClickable(false); setFocusable(false); setClipChildren(false);
        setVisibility(GONE);
        setClipToPadding(false);layer = new FrameLayout(context); layer.setClipChildren(false);
        addView(layer, new FrameLayout.LayoutParams(-1, -1));

        // ---------- barra superior ----------
        top = new LinearLayout(context); top.setOrientation(LinearLayout.HORIZONTAL); top.setGravity(Gravity.CENTER_VERTICAL);
        top.setClipChildren(false);top.setClipToPadding(false);top.setPadding(dp(18), dp(14), dp(22), dp(34));
        top.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, new int[]{0xf2000000, 0xb3000000, 0x00000000}));
        back = new Btn(context, R.drawable.ic_ctl_back, null, 46, true, "back");
        back.setContentDescription(host.text("Voltar", "Back", "Volver"));
        top.addView(back, new LinearLayout.LayoutParams(dp(46), dp(46)));
        LinearLayout titles = new LinearLayout(context); titles.setOrientation(LinearLayout.VERTICAL); titles.setPadding(dp(14), 0, dp(10), 0);
        title = tv(19, Color.WHITE); title.setTypeface(null, Typeface.BOLD); title.setSingleLine(true); title.setEllipsize(TextUtils.TruncateAt.END);
        subtitle = tv(12, 0xffc5c9d3); subtitle.setSingleLine(true); subtitle.setEllipsize(TextUtils.TruncateAt.END);
        titles.addView(title); titles.addView(subtitle);
        top.addView(titles, new LinearLayout.LayoutParams(0, -2, 1));
        qualityBadge = pill(0x33ffffff, 0x66ffffff); qualityBadge.setVisibility(GONE);
        LinearLayout.LayoutParams ql = new LinearLayout.LayoutParams(-2, -2); ql.setMarginEnd(dp(10)); top.addView(qualityBadge, ql);
        LinearLayout liveBox = new LinearLayout(context); liveBox.setOrientation(LinearLayout.HORIZONTAL); liveBox.setGravity(Gravity.CENTER_VERTICAL);
        liveBox.setPadding(dp(10), dp(5), dp(12), dp(5));
        GradientDrawable lb = new GradientDrawable(); lb.setColor(0x33000000); lb.setCornerRadius(dp(14)); lb.setStroke(dp(1), 0x66ffffff); liveBox.setBackground(lb);
        liveDot = new View(context); GradientDrawable dot = new GradientDrawable(); dot.setShape(GradientDrawable.OVAL); dot.setColor(0xffff3b4e); liveDot.setBackground(dot);
        LinearLayout.LayoutParams dl = new LinearLayout.LayoutParams(dp(8), dp(8)); dl.setMarginEnd(dp(7)); liveBox.addView(liveDot, dl);
        liveBadge = tv(11, Color.WHITE); liveBadge.setTypeface(null, Typeface.BOLD); liveBox.addView(liveBadge);
        LinearLayout.LayoutParams ll = new LinearLayout.LayoutParams(-2, -2); ll.setMarginEnd(dp(14)); top.addView(liveBox, ll);
        clock = tv(17, Color.WHITE); clock.setTypeface(null, Typeface.BOLD); top.addView(clock);
        layer.addView(top, new FrameLayout.LayoutParams(-1, -2, Gravity.TOP));

        // ---------- barra inferior ----------
        bottom = new LinearLayout(context); bottom.setClipChildren(false);bottom.setClipToPadding(false);bottom.setOrientation(LinearLayout.VERTICAL); bottom.setPadding(dp(18), dp(40), dp(18), dp(12));
        bottom.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, new int[]{0x00000000, 0xb3000000, 0xf5000000}));
        timeline = new LinearLayout(context); timeline.setOrientation(LinearLayout.HORIZONTAL); timeline.setGravity(Gravity.CENTER_VERTICAL);
        elapsed = tv(13, Color.WHITE); duration = tv(13, 0xffc5c9d3);
        elapsed.setGravity(Gravity.CENTER); duration.setGravity(Gravity.CENTER);
        seek = new SeekBar(context); seek.setMax(1000); seek.setFocusable(true); seek.setFocusableInTouchMode(true);
        seek.setContentDescription(host.text("Posição do vídeo", "Playback position", "Posición del vídeo"));
        seek.setOnFocusChangeListener((v, f) -> { if (f) { lastFocus = v; v.setBackground(shape(0x22ffffff, accent, 8, 1.5f)); arm(); } else v.setBackgroundColor(Color.TRANSPARENT); });
        seek.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onProgressChanged(SeekBar s, int value, boolean user) {
                if (user) { Player p = host.player(); if (p != null && p.getDuration() > 0) { long ps = p.getDuration() * value / 1000; elapsed.setText(time(ps)); if (!dragging) host.seek(ps); } arm(); }
            }
            @Override public void onStartTrackingTouch(SeekBar s) { dragging = true; handler.removeCallbacks(hideLater); }
            @Override public void onStopTrackingTouch(SeekBar s) { dragging = false; Player p = host.player(); if (p != null && p.getDuration() > 0) host.seek(p.getDuration() * s.getProgress() / 1000); arm(); }
        });
        timeline.addView(elapsed, new LinearLayout.LayoutParams(dp(64), dp(40)));
        timeline.addView(seek, new LinearLayout.LayoutParams(0, dp(40), 1));
        timeline.addView(duration, new LinearLayout.LayoutParams(dp(64), dp(40)));
        bottom.addView(timeline, new LinearLayout.LayoutParams(-1, -2));

        transport = new LinearLayout(context); transport.setClipChildren(false);transport.setClipToPadding(false);transport.setOrientation(LinearLayout.HORIZONTAL); transport.setGravity(Gravity.CENTER);
        previous = new Btn(context, R.drawable.ic_ctl_prev, null, 50, true, "previous");
        rewind = new Btn(context, R.drawable.ic_ctl_replay, null, 54, true, "rewind"); rewind.overlay("10");
        play = new Btn(context, R.drawable.ic_ctl_play, null, 66, true, "play");
        forward = new Btn(context, R.drawable.ic_ctl_forward, null, 54, true, "forward"); forward.overlay("10");
        next = new Btn(context, R.drawable.ic_ctl_next, null, 50, true, "next");
        for (Btn b : new Btn[]{previous, rewind, play, forward, next}) { LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(b.size, b.size); lp.setMargins(dp(10), dp(4), dp(10), dp(8)); transport.addView(b, lp); }
        bottom.addView(transport, new LinearLayout.LayoutParams(-1, -2));

        tools = new LinearLayout(context); tools.setClipChildren(false);tools.setClipToPadding(false);tools.setOrientation(LinearLayout.HORIZONTAL); tools.setGravity(Gravity.CENTER);
        aspect = new Btn(context, R.drawable.ic_ctl_aspect, "Formato", 40, false, "aspect");
        audio = new Btn(context, R.drawable.ic_ctl_tracks, "Áudio / CC", 40, false, "tracks");
        epg = new Btn(context, R.drawable.ic_ctl_epg, "EPG", 40, false, "epg");
        favorite = new Btn(context, R.drawable.ic_ctl_star, "Favoritar", 40, false, "favorite");
        multi = new Btn(context, R.drawable.ic_ctl_multi, "Multitela", 40, false, "multi");
        timer = new Btn(context, R.drawable.ic_ctl_info, "Timer", 40, false, "timer");
        diagnostic = new Btn(context, R.drawable.ic_ctl_info, "Diagnóstico", 40, false, "diagnostic");
        for (Btn b : new Btn[]{aspect, audio, epg, favorite, multi, timer, diagnostic}) { LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, b.size, 1f); lp.setMargins(dp(2), 0, dp(2), 0); tools.addView(b, lp); }
        bottom.addView(tools, new LinearLayout.LayoutParams(-1, -2));
        layer.addView(bottom, new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM));

        // ---------- buffering (independente da visibilidade dos controles) ----------
        spinner = new ProgressBar(context); spinner.setIndeterminate(true); spinner.setVisibility(GONE);
        addView(spinner, new FrameLayout.LayoutParams(dp(56), dp(56), Gravity.CENTER));
        applyAccent();
    }

    // ---------- helpers visuais ----------
    private int dp(float n) { return Math.round(n * getResources().getDisplayMetrics().density); }
    private TextView tv(float sp, int color) { TextView v = new TextView(getContext()); v.setTextSize(sp); v.setTextColor(color); return v; }
    private TextView pill(int fill, int stroke) { TextView v = tv(11, Color.WHITE); v.setTypeface(null, Typeface.BOLD); v.setPadding(dp(10), dp(5), dp(10), dp(5)); v.setBackground(shape(fill, stroke, 14, 1)); return v; }
    private GradientDrawable shape(int fill, int stroke, int radius, float strokeDp) { GradientDrawable d = new GradientDrawable(); d.setColor(fill); d.setCornerRadius(dp(radius)); if (strokeDp > 0) d.setStroke(dp(strokeDp), stroke); return d; }
    private GradientDrawable circle(int fill, int stroke, float strokeDp) { GradientDrawable d = new GradientDrawable(); d.setShape(GradientDrawable.OVAL); d.setColor(fill); if (strokeDp > 0) d.setStroke(dp(strokeDp), stroke); return d; }
    private StateListDrawable bg(Btn b) {
        boolean main = b == play;
        StateListDrawable d = new StateListDrawable();
        if (b.round) {
            d.addState(new int[]{android.R.attr.state_focused}, circle(accentDark, 0xffffffff, 2.5f));
            d.addState(new int[]{android.R.attr.state_pressed}, circle(accentDark, accent, 2));
            d.addState(new int[]{}, main ? circle(accentDark, accent, 1.5f) : circle(0x66000000, 0x55ffffff, 1));
        } else {
            d.addState(new int[]{android.R.attr.state_focused}, shape(accentDark, 0xffffffff, 20, 2.5f));
            d.addState(new int[]{android.R.attr.state_pressed}, shape(accentDark, accent, 20, 2));
            d.addState(new int[]{}, shape(0x73000000, 0x44ffffff, 20, 1));
        }
        return d;
    }
    private void applyAccent() {
        Btn[] all = {back, previous, play, next, rewind, forward, aspect, audio, epg, favorite, multi, timer, diagnostic};
        for (Btn b : all) b.refreshBg();
        seek.setProgressTintList(ColorStateList.valueOf(accent)); seek.setThumbTintList(ColorStateList.valueOf(Color.WHITE));
        seek.setSecondaryProgressTintList(ColorStateList.valueOf(0x66ffffff));
        spinner.setIndeterminateTintList(ColorStateList.valueOf(accent));
        favorite.tint(favoriteOn ? 0xffffd54a : Color.WHITE);
    }
    /** Cor do tema escolhido no painel (usa as mesmas cores do diálogo de saída). */
    void setAccent(int light, int dark) { accent = light; accentDark = dark; applyAccent(); }

    private String t(String pt, String en, String es) { return host.text(pt, en, es); }
    boolean active() { return fullscreen; }
    boolean webModal() { return modal; }
    boolean live() { return "live".equals(mode); }
    boolean movies() { return "movies".equals(mode); }
    boolean previousAllowed() { return previous.isEnabled(); }
    boolean nextAllowed() { return next.isEnabled(); }
    boolean isShownControls() { return fullscreen && layer.getVisibility() == VISIBLE; }

    private String timerClock="";
    void state(JSONObject state) {
        timerClock=state.optString("timerClock");
        clock.setFocusable(!timerClock.isEmpty());clock.setClickable(!timerClock.isEmpty());
        clock.setOnClickListener(v->{if(!timerClock.isEmpty())host.command("timer");});
        boolean old = fullscreen, oldModal = modal;
        fullscreen = state.optBoolean("full"); modal = state.optBoolean("modal"); busy = state.optBoolean("busy");
        if (!fullscreen) { hide(); setVisibility(GONE); spinner.setVisibility(GONE); lastFocus = null; return; }
        setVisibility(VISIBLE);
        mode = state.optString("mode", "live"); canPrevious = state.optBoolean("prev"); canNext = state.optBoolean("next");
        pos = state.optInt("pos", -1); total = state.optInt("total", 0);
        title.setText(state.optString("title"));
        String srv = state.optString("server");
        String sub = srv;
        if (live() && pos > 0 && total > 0) sub = t("Canal ", "Channel ", "Canal ") + pos + " / " + total + (srv.isEmpty() ? "" : "  •  " + srv);
        subtitle.setText(sub); subtitle.setVisibility(sub.length() > 0 ? VISIBLE : GONE);
        liveBadge.setText(live() ? t("AO VIVO", "LIVE", "EN VIVO") : movies() ? t("FILME", "MOVIE", "PELÍCULA") : t("SÉRIE", "SERIES", "SERIE"));
        liveDot.setVisibility(live() ? VISIBLE : GONE);
        back.setContentDescription(t("Voltar", "Back", "Volver"));
        aspect.setLabel(t("Formato", "Aspect ratio", "Formato")); audio.setLabel(t("Áudio / CC", "Audio / CC", "Audio / CC")); diagnostic.setLabel(t("Diagnóstico", "Diagnostics", "Diagnóstico"));
        epg.setLabel("EPG");
        multi.setLabel(state.optBoolean("pip") ? t("Multitela •", "Multiscreen •", "Multipantalla •") : t("Multitela", "Multiscreen", "Multipantalla"));
        favoriteOn = state.optBoolean("fav");
        favorite.setIcon(favoriteOn ? R.drawable.ic_ctl_star_on : R.drawable.ic_ctl_star); favorite.tint(favoriteOn ? 0xffffd54a : Color.WHITE);
        favorite.setLabel(favoriteOn ? t("Favorito", "Favorite", "Favorito") : t("Favoritar", "Favorite", "Favorito"));
        // Ao vivo: canal anterior/próximo. Filme: ±10 s. Série: episódio anterior/próximo + ±10 s.
        previous.setVisibility(movies() ? GONE : VISIBLE); next.setVisibility(movies() ? GONE : VISIBLE);
        rewind.setVisibility(live() ? GONE : VISIBLE); forward.setVisibility(live() ? GONE : VISIBLE);
        play.setVisibility(live() ? GONE : VISIBLE);
        previous.setContentDescription(live() ? t("Canal anterior", "Previous channel", "Canal anterior") : t("Episódio anterior", "Previous episode", "Episodio anterior"));
        next.setContentDescription(live() ? t("Próximo canal", "Next channel", "Siguiente canal") : t("Próximo episódio", "Next episode", "Siguiente episodio"));
        rewind.setContentDescription(t("Voltar 10 segundos", "Back 10 seconds", "Retroceder 10 segundos"));
        forward.setContentDescription(t("Avançar 10 segundos", "Forward 10 seconds", "Avanzar 10 segundos"));
        epg.setVisibility(live() ? VISIBLE : GONE); multi.setVisibility(live() && state.optBoolean("multiAllowed") ? VISIBLE : GONE); timeline.setVisibility(live() ? GONE : VISIBLE);
        updatePlayback();
        if (modal) { hide(); return; }
        if (!old || oldModal) reveal(true);
    }
    void reset() { fullscreen = false; modal = false; busy = false; lastFocus = null; hide(); setVisibility(GONE); spinner.setVisibility(GONE); }

    private String quality(int h) { return h >= 2000 ? "4K" : h >= 1000 ? "FHD" : h >= 700 ? "HD" : h > 0 ? "SD" : null; }

    void updatePlayback() {
        Player p = host.player(); boolean has = p != null;
        boolean seekable = has && p.isCurrentMediaItemSeekable() && p.getDuration() > 0;
        // No filme os botões ±10 s ficam em rewind/forward; a lógica de permissão original (previous/next) é preservada.
        previous.setEnabled(!busy && (movies() ? seekable : canPrevious)); next.setEnabled(!busy && (movies() ? seekable : canNext));
        play.setEnabled(has && !busy && !live()); rewind.setEnabled(seekable && !busy); forward.setEnabled(seekable && !busy);
        boolean playing = has && p.getPlayWhenReady();
        play.setIcon(playing ? R.drawable.ic_ctl_pause : R.drawable.ic_ctl_play);
        play.setContentDescription(playing ? t("Pausar", "Pause", "Pausar") : t("Reproduzir", "Play", "Reproducir"));
        seek.setEnabled(seekable);
        if (!dragging) {
            elapsed.setText(has ? time(p.getCurrentPosition()) : "0:00"); duration.setText(has ? time(p.getDuration()) : "--:--");
            seek.setProgress(seekable ? (int) Math.max(0, Math.min(1000, p.getCurrentPosition() * 1000 / p.getDuration())) : 0);
            seek.setSecondaryProgress(seekable ? (int) Math.max(0, Math.min(1000, p.getBufferedPosition() * 1000 / p.getDuration())) : 0);
        }
        boolean buffering = fullscreen && !modal && has && p.getPlaybackState() == Player.STATE_BUFFERING;
        spinner.setVisibility(buffering ? VISIBLE : GONE);
        String q = has ? quality(p.getVideoSize().height) : null;
        qualityBadge.setText(q == null ? "" : q); qualityBadge.setVisibility(q == null ? GONE : VISIBLE);
        if (isShownControls()) {
            clock.setText(timerClock.isEmpty()?clockFormat.format(new Date()):timerClock);
            liveDot.setAlpha(0.45f + 0.55f * (System.currentTimeMillis() / 600 % 2));
            if (findFocus() == null || !findFocus().isEnabled()) { View v = play.isEnabled() && play.isShown() ? play : back; v.requestFocus(); }
        }
    }
    private String time(long ms) { if (ms < 0) return "--:--"; long sec = ms / 1000; return sec >= 3600 ? String.format(Locale.US, "%d:%02d:%02d", sec / 3600, sec / 60 % 60, sec % 60) : String.format(Locale.US, "%d:%02d", sec / 60, sec % 60); }

    void reveal(boolean focus) {
        if (!fullscreen || modal || host.dialogOpen()) return;
        if (layer.getVisibility() != VISIBLE) { layer.setAlpha(0f); layer.setVisibility(VISIBLE); layer.animate().alpha(1f).setDuration(160).start(); }
        updatePlayback();
        if (focus || findFocus() == null) { View v = lastFocus; if (v == null || !v.isEnabled() || !v.isShown()) v = play.isEnabled() && play.isShown() ? play : (next.isEnabled() && next.isShown() ? next : back); v.requestFocus(); }
        arm();
    }
    void arm() { handler.removeCallbacks(hideLater); if (isShownControls() && !dragging && !host.dialogOpen()) handler.postDelayed(hideLater, 7000); }
    void suspendTimer() { handler.removeCallbacks(hideLater); }
    void hide() { handler.removeCallbacks(hideLater); dragging = false; layer.animate().cancel(); if (layer.getVisibility() != GONE) layer.setVisibility(GONE); }

    boolean handleKey(KeyEvent e) {
        if (!fullscreen || modal || host.dialogOpen()) return false;
        int k = e.getKeyCode();
        boolean directional = k == KeyEvent.KEYCODE_DPAD_LEFT || k == KeyEvent.KEYCODE_DPAD_RIGHT || k == KeyEvent.KEYCODE_DPAD_UP || k == KeyEvent.KEYCODE_DPAD_DOWN;
        boolean ok = k == KeyEvent.KEYCODE_DPAD_CENTER || k == KeyEvent.KEYCODE_ENTER || k == KeyEvent.KEYCODE_NUMPAD_ENTER || k == KeyEvent.KEYCODE_BUTTON_A;
        if(live() && !isShownControls() && (k==KeyEvent.KEYCODE_DPAD_LEFT || k==KeyEvent.KEYCODE_DPAD_RIGHT)){
            if(e.getAction()==KeyEvent.ACTION_DOWN && e.getRepeatCount()==0)host.command(k==KeyEvent.KEYCODE_DPAD_LEFT?"previous":"next");
            return true;
        }
        String action = null;
        switch (k) {
            case KeyEvent.KEYCODE_CHANNEL_UP: case KeyEvent.KEYCODE_MEDIA_NEXT: action = "next"; break;
            case KeyEvent.KEYCODE_CHANNEL_DOWN: case KeyEvent.KEYCODE_MEDIA_PREVIOUS: action = "previous"; break;
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE: action = "play"; break;
            case KeyEvent.KEYCODE_MEDIA_PLAY: action = "resume"; break;
            case KeyEvent.KEYCODE_MEDIA_PAUSE: action = "pause"; break;
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD: action = "forward"; break;
            case KeyEvent.KEYCODE_MEDIA_REWIND: action = "rewind"; break;
        }
        if (action != null) { if (e.getAction() == KeyEvent.ACTION_DOWN && e.getRepeatCount() == 0) { reveal(true); host.command(action); } return true; }
        if (!directional && !ok) return false;
        if (e.getAction() != KeyEvent.ACTION_DOWN) return true;
        if (!isShownControls()) { reveal(true); return true; }
        arm(); View current = findFocus(); if (current == null) { reveal(true); return true; }
        if (ok) { if (e.getRepeatCount() == 0 && current != seek) current.performClick(); return true; }
        if (current == seek && (k == KeyEvent.KEYCODE_DPAD_LEFT || k == KeyEvent.KEYCODE_DPAD_RIGHT)) { Player p = host.player(); if (p != null) host.seek(p.getCurrentPosition() + (k == KeyEvent.KEYCODE_DPAD_LEFT ? -10000 : 10000)); return true; }
        int dir = k == KeyEvent.KEYCODE_DPAD_LEFT ? View.FOCUS_LEFT : k == KeyEvent.KEYCODE_DPAD_RIGHT ? View.FOCUS_RIGHT : k == KeyEvent.KEYCODE_DPAD_UP ? View.FOCUS_UP : View.FOCUS_DOWN;
        View target = FocusFinder.getInstance().findNextFocus(layer, current, dir); if (target != null && target.isEnabled()) target.requestFocus(); return true;
    }
}
