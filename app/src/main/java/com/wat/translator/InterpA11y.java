package com.wat.translator;

import android.accessibilityservice.AccessibilityService;
import android.annotation.SuppressLint;
import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.DisplayMetrics;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.CheckBox;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 无障碍服务：
 *  1. 安卓只允许无障碍服务在别人通话时同时用麦克风（普通 App 只能录到静音）
 *  2. 发现官方 WhatsApp 正在通话，就显示「译」小圆钮；点开是同传面板
 *  3. 从通话界面读出对方号码 → 判断客户的语言
 *  4. 按住「说中文」时帮你点 WhatsApp 的静音，客户听不到中文原声
 * 只看 WhatsApp 的界面（见 res/xml/interp_a11y.xml 里的 packageNames）。
 */
public class InterpA11y extends AccessibilityService implements InterpService.Ui {
    static volatile InterpA11y instance;
    /** 这通电话对方的号码（纯数字）和名字，给通话记录用 */
    static volatile String callerDigits, callerName;
    private static final int GREEN = 0xFF1B66F5, INK = 0xFF111B21, SUB = 0xFF667781;
    private static final String[][] LANGS = {
        { "en", "英语" }, { "ar", "阿拉伯语" }, { "fr", "法语" }, { "hi", "印地语" }, { "ms", "马来语" },
        { "id", "印尼语" }, { "es", "西班牙语" }, { "pt", "葡萄牙语" }, { "ru", "俄语" }, { "tr", "土耳其语" },
        { "ur", "乌尔都语" }, { "bn", "孟加拉语" }, { "fa", "波斯语" }, { "th", "泰语" }, { "vi", "越南语" },
        { "de", "德语" }, { "it", "意大利语" }, { "ja", "日语" }, { "ko", "韩语" }
    };
    private static final Pattern PHONE = Pattern.compile("\\+\\s?\\d[\\d\\s\\-()]{6,}\\d");

    private final Handler h = new Handler(Looper.getMainLooper());
    private WindowManager wm;
    private TextView bubble;
    private LinearLayout panel, list;
    private ScrollView scroll;
    private TextView status, warn, langChip, talk;
    private WindowManager.LayoutParams bp, pp;
    private boolean manual;          // 从设置里「试一下」打开的：不跟着通话自动关
    private long notInCallSince;
    private String lang;
    private boolean langFromPhone;
    private long lastScan;
    private boolean mutedByUs;

    static boolean enabled(Context c) {
        String s = Settings.Secure.getString(c.getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
        return s != null && s.contains(c.getPackageName() + "/");
    }

    @Override
    protected void onServiceConnected() {
        instance = this;
        wm = (WindowManager) getSystemService(WINDOW_SERVICE);
        lang = Prefs.sp(this).getString("interpLang", "en");
        h.post(tick);
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent e) {
        if (e == null || e.getPackageName() == null) return;
        String pkg = e.getPackageName().toString();
        if (!pkg.startsWith("com.whatsapp")) return;
        if (InterpService.inCall(this) && Prefs.sp(this).getBoolean("interpAuto", true)) {
            if (bubble == null) showBubble();
            scanNumber();
        }
    }

    @Override public void onInterrupt() {}

    @Override
    public boolean onUnbind(Intent i) {
        hideAll();
        instance = null;
        return super.onUnbind(i);
    }

    /** 每 2 秒看一次：电话挂了就停 */
    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (bubble != null && !manual) {
                if (InterpService.inCall(InterpA11y.this)) notInCallSince = 0;
                else if (notInCallSince == 0) notInCallSince = System.currentTimeMillis();
                else if (System.currentTimeMillis() - notInCallSince > 5000) {
                    InterpService.stop(InterpA11y.this);
                    hideAll();
                }
            }
            if (warn != null) warn.setVisibility(InterpService.running() && !InterpService.speakerOn(InterpA11y.this) ? View.VISIBLE : View.GONE);
            h.postDelayed(this, 2000);
        }
    };

    // ---------- 从通话界面读对方号码 → 客户的语言 ----------
    private void scanNumber() {
        if (langFromPhone || System.currentTimeMillis() - lastScan < 1500) return;
        lastScan = System.currentTimeMillis();
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null) return;
        StringBuilder sb = new StringBuilder();
        collect(root, sb, 0);
        if (callerName == null) callerName = guessName(sb.toString());
        Matcher m = PHONE.matcher(sb);
        if (m.find()) {
            String digits = m.group().replaceAll("\\D", "");
            callerDigits = digits;
            String l = Langs.langForPhone(digits);
            if (l != null && !l.isEmpty() && !l.startsWith("zh")) {
                langFromPhone = true;
                setLang(l);
            }
        }
    }

    /** 通话界面上第一行像名字的文字（不是「正在呼叫」「00:12」这类） */
    private static String guessName(String all) {
        for (String line : all.split("\n")) {
            String t = line.trim();
            if (t.length() < 2 || t.length() > 40) continue;
            if (t.matches(".*\\d{2}:\\d{2}.*") || t.matches("(?is).*(whatsapp|呼叫|响铃|通话|加密|calling|ringing|call|encrypted|静音|免提|扬声器|视频|摄像头|mute|speaker|video|camera|结束|挂断|end|返回|back|添加|add|更多|more|蓝牙|bluetooth).*")) continue;
            if (!t.matches(".*\\p{L}.*")) continue;
            return t;
        }
        return null;
    }

    private void collect(AccessibilityNodeInfo n, StringBuilder sb, int depth) {
        if (n == null || depth > 25 || sb.length() > 4000) return;
        if (n.getText() != null) sb.append(n.getText()).append('\n');
        if (n.getContentDescription() != null) sb.append(n.getContentDescription()).append('\n');
        for (int i = 0; i < n.getChildCount(); i++) collect(n.getChild(i), sb, depth + 1);
    }

    // ---------- 帮你点 WhatsApp 通话界面的「静音」 ----------
    private AccessibilityNodeInfo findMute(AccessibilityNodeInfo n, int depth) {
        if (n == null || depth > 25) return null;
        CharSequence d = n.getContentDescription();
        String s = (d == null ? "" : d.toString()) + "|" + (n.getText() == null ? "" : n.getText());
        if (n.isClickable() && s.matches("(?is).*(静音|麦克风|mute|microphone|micro).*")) return n;
        for (int i = 0; i < n.getChildCount(); i++) {
            AccessibilityNodeInfo r = findMute(n.getChild(i), depth + 1);
            if (r != null) return r;
        }
        return null;
    }

    /** 给同传引擎用：通话中静音 / 念译文时打开 */
    void muteWa(boolean on) {
        h.post(() -> { if (!manual || !on) mutedByUs = setWaMute(on) && on; });
    }

    /** on=true 静音；返回是否点到了 */
    private boolean setWaMute(boolean on) {
        List<android.view.accessibility.AccessibilityWindowInfo> ws = getWindows();
        for (android.view.accessibility.AccessibilityWindowInfo w : ws) {
            AccessibilityNodeInfo root = w.getRoot();
            if (root == null || root.getPackageName() == null || !root.getPackageName().toString().startsWith("com.whatsapp")) continue;
            AccessibilityNodeInfo b = findMute(root, 0);
            if (b == null) continue;
            String d = String.valueOf(b.getContentDescription());
            // 按钮写着「取消静音 / Unmute」= 现在是静音的
            boolean nowMuted = b.isChecked() || d.matches("(?is).*(取消静音|unmute|turn on mic|打开麦克风).*");
            if (nowMuted != on) b.performAction(AccessibilityNodeInfo.ACTION_CLICK);
            return true;
        }
        return false;
    }

    // ---------- 界面 ----------
    private int dp(float v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    private GradientDrawable round(int fill, float r) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(fill);
        g.setCornerRadius(dp(r));
        return g;
    }

    private WindowManager.LayoutParams lp(int w, int hgt) {
        WindowManager.LayoutParams p = new WindowManager.LayoutParams(w, hgt,
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT);
        p.gravity = Gravity.TOP | Gravity.START;
        return p;
    }

    /** 设置页「试一下」 */
    static boolean showManual() {
        InterpA11y a = instance;
        if (a == null) return false;
        a.h.post(() -> { a.manual = true; if (a.bubble == null) a.showBubble(); a.openPanel(); });
        return true;
    }

    /** 只用于截图：打开悬浮窗并放几句示例字幕，不录音、不联网 */
    static boolean showDemo() {
        InterpA11y a = instance;
        if (a == null) return false;
        a.h.postDelayed(() -> {
            a.manual = true;
            a.demo = true;
            if (a.bubble == null) a.showBubble();
            a.openPanel();
            a.onState("正在听客户说话", false);
            a.onSub("cust", "src", "Hello, how much is the 24 inch suitcase?", true);
            a.onSub("cust", "trans", "你好，24 寸的行李箱多少钱？", true);
            a.onSub("me", "src", "一百个以上，每个 18 美元。", true);
            a.onSub("me", "trans", "For 100 pieces or more, it's 18 dollars each.", true);
        }, 800);
        return true;
    }
    private boolean demo;

    @SuppressLint("ClickableViewAccessibility")
    private void showBubble() {
        if (bubble != null) return;
        DisplayMetrics dm = getResources().getDisplayMetrics();
        bubble = new TextView(this);
        bubble.setText("译");
        bubble.setTextColor(Color.WHITE);
        bubble.setTextSize(20);
        bubble.setTypeface(Typeface.DEFAULT_BOLD);
        bubble.setGravity(Gravity.CENTER);
        GradientDrawable g = new GradientDrawable();
        g.setShape(GradientDrawable.OVAL);
        g.setOrientation(GradientDrawable.Orientation.TL_BR);
        g.setColors(new int[] { Ui.JADE2, Ui.DEEP });
        g.setStroke(dp(3), Color.WHITE);
        bubble.setBackground(g);
        bubble.setElevation(dp(6));
        bp = lp(dp(54), dp(54));
        bp.x = dm.widthPixels - dp(66);
        bp.y = dm.heightPixels / 3;
        final float[] st = new float[4];
        final boolean[] moved = { false };
        bubble.setOnTouchListener((v, ev) -> {
            switch (ev.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    st[0] = ev.getRawX(); st[1] = ev.getRawY(); st[2] = bp.x; st[3] = bp.y; moved[0] = false; return true;
                case MotionEvent.ACTION_MOVE:
                    float dx = ev.getRawX() - st[0], dy = ev.getRawY() - st[1];
                    if (Math.abs(dx) + Math.abs(dy) > dp(6)) moved[0] = true;
                    bp.x = (int) (st[2] + dx); bp.y = (int) (st[3] + dy);
                    try { wm.updateViewLayout(bubble, bp); } catch (Exception ignored) {}
                    return true;
                case MotionEvent.ACTION_UP:
                    if (!moved[0]) { if (panel == null) openPanel(); else closePanel(); }
                    return true;
            }
            return false;
        });
        try { wm.addView(bubble, bp); } catch (Exception e) { bubble = null; }
    }

    @SuppressLint("ClickableViewAccessibility")
    private void openPanel() {
        if (panel != null) return;
        DisplayMetrics dm = getResources().getDisplayMetrics();
        panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setBackground(round(Color.WHITE, 24));
        panel.setClipToOutline(true);
        panel.setClipToPadding(false); // 让深色顶栏铺到两边
        panel.setElevation(dp(10));
        panel.setPadding(dp(12), 0, dp(12), dp(12));

        // 顶栏：标题（拖这里移动）、客户语言、收起、关闭
        LinearLayout bar = new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackground(Ui.corners(this, Ui.DEEP, 24, 24, 0, 0));
        bar.setPadding(dp(16), dp(10), dp(8), dp(10));
        TextView title = Ui.bold(this, "通话同传", 16, Color.WHITE);
        bar.addView(title, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
        langChip = chip("客户：" + langName(lang) + " ▾", 0xFFC9DCFF, 0xFF0B2559);
        langChip.setTypeface(Typeface.DEFAULT_BOLD);
        langChip.setOnClickListener(v -> chooseLang());
        bar.addView(langChip, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, dp(30)));
        android.widget.ImageView min = Ui.icon(this, R.drawable.ic_minus, Color.WHITE);
        min.setContentDescription("收起");
        min.setPadding(dp(5), dp(5), dp(5), dp(5));
        min.setBackground(round(0x26FFFFFF, 15));
        min.setOnClickListener(v -> closePanel());
        LinearLayout.LayoutParams ml = new LinearLayout.LayoutParams(dp(30), dp(30));
        ml.leftMargin = dp(8);
        bar.addView(min, ml);
        android.widget.ImageView x = Ui.icon(this, R.drawable.ic_close, Color.WHITE);
        x.setContentDescription("关闭同传");
        x.setPadding(dp(5), dp(5), dp(5), dp(5));
        x.setBackground(round(0x26FFFFFF, 15));
        x.setOnClickListener(v -> { InterpService.stop(this); hideAll(); });
        LinearLayout.LayoutParams xl = new LinearLayout.LayoutParams(dp(30), dp(30));
        xl.leftMargin = dp(6);
        bar.addView(x, xl);
        LinearLayout.LayoutParams barLp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        barLp.leftMargin = -dp(12);
        barLp.rightMargin = -dp(12);
        panel.addView(bar, barLp);

        status = text("", 12.5f, SUB);
        status.setPadding(dp(4), dp(8), 0, dp(2));
        status.setCompoundDrawablePadding(dp(6));
        dot(Ui.JADE);
        panel.addView(status);
        warn = text("请打开通话的「免提」，App 才能听到客户的声音", 12.5f, 0xFFE65100);
        warn.setVisibility(View.GONE);
        panel.addView(warn);

        scroll = new ScrollView(this);
        list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        scroll.addView(list);
        LinearLayout.LayoutParams sl = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1);
        sl.topMargin = dp(6);
        panel.addView(scroll, sl);
        if (InterpService.instance == null) hint();

        // 选项
        LinearLayout opts = new LinearLayout(this);
        opts.setOrientation(LinearLayout.HORIZONTAL);
        opts.setPadding(dp(4), dp(2), 0, 0);
        android.widget.Switch sc = check("客户的话念中文", Prefs.sp(this).getBoolean("interpSpeakCust", false));
        sc.setOnCheckedChangeListener((b, on) -> {
            Prefs.sp(this).edit().putBoolean("interpSpeakCust", on).apply();
        });
        LinearLayout.LayoutParams scl = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1);
        scl.rightMargin = dp(16);
        opts.addView(sc, scl);
        android.widget.Switch mu = check("客户只听翻译", Prefs.sp(this).getBoolean("interpMute", true));
        mu.setOnCheckedChangeListener((b, on) -> {
            Prefs.sp(this).edit().putBoolean("interpMute", on).apply();
            if (InterpService.running()) { if (on) muteWa(true); else { setWaMute(false); mutedByUs = false; } }
        });
        opts.addView(mu, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
        panel.addView(opts);

        // 念给客户听的时候亮起来
        talk = new TextView(this);
        talk.setText("直接说话就行");
        talk.setTextColor(Ui.JADE);
        talk.setTextSize(14);
        talk.setTypeface(Typeface.DEFAULT_BOLD);
        talk.setGravity(Gravity.CENTER);
        talk.setBackground(round(Ui.MINT, 20));
        LinearLayout.LayoutParams tl = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(40));
        tl.topMargin = dp(6);
        panel.addView(talk, tl);

        pp = lp(dm.widthPixels - dp(20), Math.min(dp(400), (int) (dm.heightPixels * 0.5)));
        pp.x = dp(10);
        pp.y = dp(70);
        final float[] st = new float[3];
        bar.setOnTouchListener((v, ev) -> {
            if (ev.getActionMasked() == MotionEvent.ACTION_DOWN) { st[0] = ev.getRawY(); st[1] = pp.y; return true; }
            if (ev.getActionMasked() == MotionEvent.ACTION_MOVE) {
                pp.y = (int) Math.max(0, st[1] + ev.getRawY() - st[0]);
                try { wm.updateViewLayout(panel, pp); } catch (Exception ignored) {}
                return true;
            }
            return false;
        });
        try { wm.addView(panel, pp); } catch (Exception e) { panel = null; return; }

        InterpService.ui = this;
        if (demo) return;
        if (!InterpService.running()) {
            status.setText("启动中…");
            startActivity(new Intent(this, InterpStart.class).putExtra("lang", lang).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_ANIMATION));
        } else status.setText("正在听客户说话");
    }

    private void hint() {
        TextView t = text("① 打开通话的免提\n② 客户说话：这里显示原文和中文\n③ 你直接说中文：App 翻成客户的语言念给客户听，客户听不到你的中文原声", 13, SUB);
        t.setLineSpacing(0, 1.25f);
        list.addView(t);
    }

    private void dot(int color) {
        if (status == null) return;
        GradientDrawable d = new GradientDrawable();
        d.setShape(GradientDrawable.OVAL);
        d.setColor(color);
        d.setSize(dp(8), dp(8));
        status.setCompoundDrawablesRelativeWithIntrinsicBounds(d, null, null, null);
    }

    private void closePanel() {
        if (panel != null) { try { wm.removeView(panel); } catch (Exception ignored) {} }
        panel = null; list = null; status = null; warn = null; talk = null; langChip = null;
        cur[0] = cur[1] = null;
    }

    private void hideAll() {
        if (mutedByUs) { setWaMute(false); mutedByUs = false; }
        closePanel();
        if (bubble != null) { try { wm.removeView(bubble); } catch (Exception ignored) {} }
        bubble = null;
        manual = false;
        demo = false;
        langFromPhone = false;
        h.postDelayed(() -> { if (bubble == null) { callerDigits = null; callerName = null; } }, 3000);
        notInCallSince = 0;
        if (InterpService.ui == this) InterpService.ui = null;
    }

    private void chooseLang() {
        String[] names = new String[LANGS.length];
        for (int i = 0; i < LANGS.length; i++) names[i] = LANGS[i][1];
        AlertDialog d = new AlertDialog.Builder(this, android.R.style.Theme_Material_Light_Dialog_Alert)
            .setTitle("客户说什么语言")
            .setItems(names, (dlg, i) -> { langFromPhone = true; setLang(LANGS[i][0]); })
            .create();
        if (d.getWindow() != null) d.getWindow().setType(WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY);
        d.show();
    }

    private void setLang(String l) {
        String base = l.contains("-") ? l.substring(0, l.indexOf('-')) : l;
        lang = base.toLowerCase();
        Prefs.sp(this).edit().putString("interpLang", lang).apply();
        if (langChip != null) langChip.setText("客户：" + langName(lang) + " ▾");
        InterpService s = InterpService.instance;
        if (s != null) s.setLang(lang);
    }

    private static String langName(String code) {
        for (String[] l : LANGS) if (l[0].equals(code)) return l[1];
        String n = Langs.label(code);
        return n.contains(" ") ? n.substring(0, n.indexOf(' ')) : n;
    }

    private TextView chip(String s, int bg, int fg) {
        TextView t = text(s, 13, fg);
        t.setGravity(Gravity.CENTER);
        t.setPadding(dp(10), dp(4), dp(10), dp(4));
        t.setBackground(round(bg, 15));
        return t;
    }

    private TextView text(String s, float size, int color) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(size);
        t.setTextColor(color);
        return t;
    }

    private android.widget.Switch check(String s, boolean on) {
        android.widget.Switch c = Ui.toggle(this, s, null);
        c.setTextSize(12.5f);
        c.setPadding(0, dp(6), 0, dp(4));
        c.setChecked(on);
        return c;
    }

    // ---------- 字幕 ----------
    private static final class Entry { TextView src, trans; boolean srcFin, transFin; }
    private final Entry[] cur = new Entry[2];

    private Entry entry(boolean isCust, boolean forSrc) {
        int i = isCust ? 0 : 1;
        Entry e = cur[i];
        if (e == null || (forSrc ? e.srcFin : e.transFin)) {
            if (list == null) return null;
            if (list.getChildCount() == 1 && list.getChildAt(0) instanceof TextView && list.getChildAt(0).getTag() == null) list.removeAllViews();
            e = new Entry();
            LinearLayout box = new LinearLayout(this);
            box.setOrientation(LinearLayout.VERTICAL);
            box.setTag("e");
            box.setPadding(dp(12), dp(8), dp(12), dp(9));
            box.setBackground(isCust ? Ui.corners(this, Ui.FIELD, 5, 18, 18, 18) : Ui.corners(this, Ui.MINT, 18, 5, 18, 18));
            TextView who = text(isCust ? "客户" : "我", 11, isCust ? Ui.CORAL : Ui.JADE);
            who.setTypeface(Typeface.DEFAULT_BOLD);
            box.addView(who);
            e.src = text("", 13, SUB);
            e.trans = text("", 16.5f, INK);
            if (!isCust) e.trans.setTextColor(0xFF10307A);
            box.addView(e.src);
            box.addView(e.trans);
            LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
            l.topMargin = dp(6);
            if (isCust) l.rightMargin = dp(24); else l.leftMargin = dp(24);
            list.addView(box, l);
            while (list.getChildCount() > 40) list.removeViewAt(0);
            cur[i] = e;
        }
        return e;
    }

    @Override
    public void onSub(String who, String part, String text, boolean fin) {
        h.post(() -> {
            boolean isCust = "cust".equals(who);
            boolean src = "src".equals(part);
            Entry e = entry(isCust, src);
            if (e == null) return;
            if (src) { e.src.setText(text); if (fin) e.srcFin = true; }
            else { e.trans.setText(text); if (fin) e.transFin = true; }
            if (e.srcFin && e.transFin) cur[isCust ? 0 : 1] = null;
            if (scroll != null) scroll.post(() -> { if (scroll != null) scroll.fullScroll(View.FOCUS_DOWN); });
        });
    }

    @Override
    public void onState(String text, boolean error) {
        h.post(() -> {
            if (status == null) return;
            status.setText(text);
            status.setTextColor(error ? Ui.BAD : SUB);
            dot(error ? Ui.BAD : Ui.JADE);
            if (!TextUtils.isEmpty(text) && error && list != null) {
                TextView t = text("⚠ " + text, 13, 0xFFD9534F);
                list.addView(t);
            }
        });
    }

    @Override
    public void onSpeaking(boolean speaking) {
        h.post(() -> {
            if (talk == null) return;
            talk.setText(speaking ? "正在念给客户听…" : "直接说话就行");
            talk.setTextColor(speaking ? Color.WHITE : Ui.JADE);
            talk.setBackground(speaking ? Ui.grad(this, Ui.JADE, Ui.JADE2, 20) : round(Ui.MINT, 20));
        });
    }
}
