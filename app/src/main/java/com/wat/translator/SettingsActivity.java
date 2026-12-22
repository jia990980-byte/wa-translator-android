package com.wat.translator;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.text.InputType;
import android.view.Gravity;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.RadioButton;
import android.widget.RadioGroup;
import android.widget.ScrollView;
import android.widget.TextView;

/** 设置页：填阿里云、通话同传选项、测试 */
public class SettingsActivity extends Activity {
    private TextView testOut, a11yState;
    private EditText key, ws;
    private RadioGroup region, model;
    private CheckBox numCheck, callVoice, callLog, bgNotify;
    private RadioGroup voice, proxyType;
    private CheckBox proxyOn;
    private EditText proxyHost, proxyPort, proxyUser, proxyPass;
    private TextView proxyOut;

    private static final int GREEN = 0xFF00A884, INK = 0xFF111B21, SUB = 0xFF667781, BG = 0xFFF2F4F5, LINE = 0xFFE3E7EA;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().setStatusBarColor(Color.WHITE);
        getWindow().getDecorView().setSystemUiVisibility(android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);

        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setBackgroundColor(BG);

        // 顶栏：返回 + 标题
        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(Color.WHITE);
        bar.setPadding(dp(4), 0, dp(16), 0);
        TextView back = new TextView(this);
        back.setText("‹");
        back.setTextSize(34);
        back.setTextColor(INK);
        back.setGravity(Gravity.CENTER);
        back.setOnClickListener(v -> { save(); finish(); });
        bar.addView(back, new LinearLayout.LayoutParams(dp(48), dp(56)));
        TextView title = new TextView(this);
        title.setText("翻译设置");
        title.setTextSize(19);
        title.setTextColor(INK);
        title.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        bar.addView(title);
        page.addView(bar, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(56)));

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(14), dp(6), dp(14), dp(24));

        // ① 阿里云
        root.addView(section("阿里云账号", "和电脑版插件用同一个账号"));
        LinearLayout c1 = card();
        c1.addView(label("站点"));
        region = new RadioGroup(this);
        region.setOrientation(RadioGroup.HORIZONTAL);
        region.addView(radio(1, "国内站（北京）"), new RadioGroup.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
        region.addView(radio(2, "国际站（新加坡）"), new RadioGroup.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
        c1.addView(region);
        c1.addView(label("API Key"));
        key = input("sk-...");
        key.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        // setSingleLine 会把密码隐藏冲掉，要在它后面重新设成隐藏
        key.setTransformationMethod(android.text.method.PasswordTransformationMethod.getInstance());
        c1.addView(key);
        c1.addView(label("业务空间 ID（Workspace ID）"));
        ws = input("例如 ws-xxxxxxxx");
        c1.addView(ws);
        c1.addView(label("文字翻译模型"));
        model = new RadioGroup(this);
        model.addView(radio(11, "qwen-mt-flash · 快、便宜（推荐）"));
        model.addView(radio(12, "qwen-mt-plus · 更准一点，约贵 3 倍"));
        c1.addView(model);
        Button test = button("保存并测试连接", false);
        test.setOnClickListener(v -> { save(); runTest(); });
        LinearLayout.LayoutParams tlp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(46));
        tlp.topMargin = dp(12);
        c1.addView(test, tlp);
        testOut = text("", 13, SUB);
        testOut.setPadding(0, dp(8), 0, 0);
        c1.addView(testOut);
        root.addView(c1);

        // ② 通话同传（官方 WhatsApp 打电话时用）
        LinearLayout c2 = card();
        root.addView(fold("通话同传", "官方 WhatsApp 打电话时用 · 约 1.5–3 元/小时", c2));
        a11yState = text("", 15, INK);
        a11yState.setPadding(0, dp(10), 0, dp(4));
        c2.addView(a11yState);
        c2.addView(step("1", "第一次用：点下面「去打开」，在「无障碍」里找到「WA翻译助手 · 通话同传」并打开。安卓规定只有无障碍服务才能在通话时同时用麦克风。"));
        c2.addView(step("!", "如果开关是灰的点不了：先点「允许受限设置」→ 右上角 ⋮ →「允许受限制的设置」，再回来打开。"));
        c2.addView(step("2", "用官方 WhatsApp 给客户打电话，打开免提，屏幕边上会出现绿色的「译」，点开就能看到字幕。"));
        c2.addView(step("3", "直接说话：客户的话显示成中文；你说中文，App 翻成客户的语言念给他听。通话中 App 会自动帮你静音，客户听不到你的中文原声。"));
        LinearLayout btns = new LinearLayout(this);
        btns.setOrientation(LinearLayout.HORIZONTAL);
        Button openA11y = button("去打开", true);
        openA11y.setOnClickListener(v -> {
            try { startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)); } catch (Exception ignored) {}
        });
        Button restricted = button("允许受限设置", false);
        restricted.setOnClickListener(v -> {
            try { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:" + getPackageName()))); } catch (Exception ignored) {}
        });
        LinearLayout.LayoutParams b1 = new LinearLayout.LayoutParams(0, dp(44), 1);
        b1.rightMargin = dp(8);
        btns.addView(openA11y, b1);
        btns.addView(restricted, new LinearLayout.LayoutParams(0, dp(44), 1));
        LinearLayout.LayoutParams bl = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        bl.topMargin = dp(10);
        c2.addView(btns, bl);
        Button tryIt = button("试一下悬浮窗", false);
        tryIt.setOnClickListener(v -> {
            if (!InterpA11y.showManual()) a11yState.setText("⚠ 请先打开无障碍服务");
            else moveTaskToBack(true);
        });
        LinearLayout.LayoutParams tl2 = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(44));
        tl2.topMargin = dp(8);
        c2.addView(tryIt, tl2);
        Button logs = button("查看通话记录（双语字幕 + AI 总结）", false);
        logs.setOnClickListener(v -> startActivity(new Intent(this, CallsActivity.class)));
        c2.addView(divider());
        c2.addView(label("念给客户听的声音"));
        voice = new RadioGroup(this);
        voice.addView(radio(22, "女声"));
        voice.addView(radio(23, "男声"));
        voice.addView(radio(21, "说话人自己的声音（仅部分语言）"));
        c2.addView(voice);
        callVoice = check("客户的话也念中文", "开免提时念出来的中文客户也会听到，默认只显示文字");
        c2.addView(callVoice);
        callLog = new CheckBox(this);
        root.addView(c2);
        // 这台手机能不能在 App 里直接打电话
        String wv = "";
        try { wv = androidx.webkit.WebViewCompat.getCurrentWebViewPackage(this).versionName; } catch (Throwable ignore) {}
        boolean calls = MainActivity.callsSupported();
        TextView callState = text(calls
            ? "✅ 这台手机支持在 App 里直接打 WhatsApp 电话。带同传按阿里云计费，约 10 元/小时；打电话前选「改为直接拨打」就不翻译、不花钱。"
            : "⚠ 这台手机暂时不能在 App 里打电话：网页组件版本 " + wv + "，需要 153 以上。可以到应用商店更新「Android System WebView」。",
            13, calls ? 0xFF008069 : 0xFFE65100);
        callState.setPadding(dp(6), dp(8), dp(6), 0);
        root.addView(callState);

        // 通话记录放在外面，不用展开就能点到
        LinearLayout.LayoutParams tl3 = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(46));
        tl3.topMargin = dp(10);
        root.addView(logs, tl3);

        // 新消息提醒
        LinearLayout cn = card();
        root.addView(fold("新消息提醒", "App 在后台时也提醒，并翻成中文", cn));
        bgNotify = check("后台接收消息提醒", "通知栏会有一条常驻的小通知，保证 App 不被系统关掉");
        cn.addView(bgNotify);
        cn.addView(step("!", "荣耀/华为手机还要允许后台运行：点下面按钮选「允许」；再到 手机设置 → 应用 → 应用启动管理 → 找到 WA翻译助手 → 关掉「自动管理」，把三个开关都打开。"));
        cn.addView(step("!", "清理后台时不要把本 App 划掉，划掉就收不到提醒了（可以在最近任务里把它锁住）。"));
        Button battery = button("允许后台运行", false);
        battery.setOnClickListener(v -> {
            // 通知本身被关掉了：先带去打开通知
            android.app.NotificationManager nm = (android.app.NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (Build.VERSION.SDK_INT >= 24 && !nm.areNotificationsEnabled()) {
                try { startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName())); return; } catch (Exception ignored) {}
            }
            try {
                startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, android.net.Uri.parse("package:" + getPackageName())));
            } catch (Exception e) {
                try { startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)); } catch (Exception ignored) {}
            }
        });
        LinearLayout.LayoutParams bt = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(44));
        bt.topMargin = dp(10);
        cn.addView(battery, bt);
        root.addView(cn);

        // 网络代理（静态 IP）
        LinearLayout cp = card();
        root.addView(fold("网络代理（静态 IP）", "只影响本 App 里的 WhatsApp · 默认关闭", cp));
        proxyOn = check("使用代理", "打开后，本 App 里的 WhatsApp 网页从代理的 IP 出去");
        cp.addView(proxyOn);
        proxyType = new RadioGroup(this);
        proxyType.addView(radio(31, "HTTP（推荐，支持账号密码）"));
        proxyType.addView(radio(32, "SOCKS5（只支持不带账号密码的）"));
        cp.addView(proxyType);
        cp.addView(label("代理地址"));
        proxyHost = input("例如 123.45.67.89");
        proxyHost.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        cp.addView(proxyHost);
        cp.addView(label("端口"));
        proxyPort = input("例如 8000");
        proxyPort.setInputType(InputType.TYPE_CLASS_NUMBER);
        cp.addView(proxyPort);
        cp.addView(label("账号（没有就不填）"));
        proxyUser = input("");
        cp.addView(proxyUser);
        cp.addView(label("密码"));
        proxyPass = input("");
        proxyPass.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        proxyPass.setTransformationMethod(android.text.method.PasswordTransformationMethod.getInstance());
        cp.addView(proxyPass);
        Button testProxy = button("保存并测试代理", false);
        testProxy.setOnClickListener(v -> { save(); runProxyTest(); });
        LinearLayout.LayoutParams pl = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(44));
        pl.topMargin = dp(10);
        cp.addView(testProxy, pl);
        proxyOut = text(NetProxy.supported() ? "" : "⚠ 这台手机的网页组件不支持代理设置", 13, SUB);
        proxyOut.setPadding(0, dp(8), 0, 0);
        cp.addView(proxyOut);
        cp.addView(step("!", "静态 IP 要向代理服务商购买。通话的声音画面一般不走代理；手机上的官方 WhatsApp 不受影响。"));
        root.addView(cp);

        // ③ 选项
        root.addView(section("选项", null));
        LinearLayout c3 = card();
        numCheck = check("检查数字和价格", "翻译后数字、价格对不上会提醒你");
        c3.addView(numCheck);
        root.addView(c3);

        // 怎么用
        LinearLayout c4 = card();
        root.addView(fold("怎么用", "第一次用时看一下", c4));
        c4.addView(step("1", "登录：在登录页输入你的手机号，App 会显示 8 位关联码。在手机 WhatsApp 里打开 设置 → 已关联的设备 → 关联新设备 → 改用电话号码关联，输入这 8 位码。也可以扫二维码。"));
        c4.addView(step("2", "收消息：客户的消息下面自动显示中文。"));
        c4.addView(step("3", "发消息：打中文点发送，会先翻成客户的语言再发出去。"));
        c4.addView(step("4", "语音消息点「转文字」。"));
        c4.addView(step("5", "电脑上的 WhatsApp 网页版和这个 App 同一时间只能用一个。"));
        root.addView(c4);

        Button done = button("完成，进入 WhatsApp", true);
        done.setOnClickListener(v -> { save(); finish(); });
        LinearLayout.LayoutParams dlp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(50));
        dlp.topMargin = dp(22);
        root.addView(done, dlp);

        ScrollView sv = new ScrollView(this);
        sv.addView(root);
        page.addView(sv, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1));
        setContentView(page);
        load();
    }

    @Override
    public void onBackPressed() { save(); super.onBackPressed(); }

    @Override
    protected void onResume() {
        super.onResume();
        if (a11yState == null) return;
        boolean on = InterpA11y.enabled(this);
        a11yState.setText(on ? "✅ 无障碍服务已打开，可以用了" : "⚪ 无障碍服务还没打开");
        a11yState.setTextColor(on ? 0xFF008069 : 0xFFE65100);
    }

    @Override
    protected void onPause() {
        super.onPause();
        save();
    }

    private void load() {
        key.setText(Prefs.aliKey(this));
        ws.setText(Prefs.aliWorkspace(this));
        region.check("ap-southeast-1".equals(Prefs.aliRegion(this)) ? 2 : 1);
        model.check("qwen-mt-plus".equals(Prefs.mtModel(this)) ? 12 : 11);
        numCheck.setChecked(Prefs.numberCheck(this));
        callVoice.setChecked(Prefs.sp(this).getBoolean("interpSpeakCust", false));
        bgNotify.setChecked(Prefs.sp(this).getBoolean("bgNotify", true));
        callLog.setChecked(Prefs.sp(this).getBoolean("callLog", true));
        String v = Prefs.sp(this).getString("aliVoice", "Tina");
        voice.check("clone".equals(v) ? 21 : ("Ethan".equals(v) ? 23 : 22));
        proxyOn.setChecked(Prefs.sp(this).getBoolean("proxyOn", false));
        proxyType.check(NetProxy.socks(this) ? 32 : 31);
        proxyHost.setText(NetProxy.host(this));
        proxyPort.setText(Prefs.sp(this).getString("proxyPort", ""));
        proxyUser.setText(NetProxy.user(this));
        proxyPass.setText(NetProxy.pass(this));
    }

    private void runProxyTest() {
        proxyOut.setText("测试中…");
        proxyOut.setTextColor(SUB);
        AliClient.POOL.execute(() -> {
            String r = NetProxy.test(getApplicationContext());
            runOnUiThread(() -> {
                proxyOut.setText(r);
                proxyOut.setTextColor(r.startsWith("✅") ? 0xFF008069 : 0xFFD9534F);
            });
        });
    }

    private void save() {
        if (bgNotify != null && !bgNotify.isChecked()) KeepAlive.stop(this);
        Prefs.sp(this).edit()
            .putString("aliKey", key.getText().toString().trim())
            .putString("aliWorkspace", ws.getText().toString().trim().toLowerCase())
            .putString("aliRegion", region.getCheckedRadioButtonId() == 2 ? "ap-southeast-1" : "cn-beijing")
            .putString("mtModel", model.getCheckedRadioButtonId() == 12 ? "qwen-mt-plus" : "qwen-mt-flash")
            .putBoolean("numberCheck", numCheck.isChecked())
            .putBoolean("interpSpeakCust", callVoice.isChecked())
            .putBoolean("bgNotify", bgNotify.isChecked())
            .putBoolean("callLog", callLog.isChecked())
            .putBoolean("proxyOn", proxyOn.isChecked())
            .putBoolean("proxySocks", proxyType.getCheckedRadioButtonId() == 32)
            .putString("proxyHost", proxyHost.getText().toString().trim())
            .putString("proxyPort", proxyPort.getText().toString().trim())
            .putString("proxyUser", proxyUser.getText().toString().trim())
            .putString("proxyPass", proxyPass.getText().toString())
            .putString("aliVoice", voice.getCheckedRadioButtonId() == 21 ? "clone" : (voice.getCheckedRadioButtonId() == 23 ? "Ethan" : "Tina"))
            .apply();
    }

    private void runTest() {
        if (!Prefs.configured(this)) {
            testOut.setText("请先填写 API Key 和业务空间 ID");
            testOut.setTextColor(0xFFD9534F);
            return;
        }
        testOut.setText("测试中…");
        testOut.setTextColor(SUB);
        AliClient.translate(this, "Good morning, how much is it? (test " + System.currentTimeMillis() % 1000 + ")", "zh-CN", (res, err) -> {
            if (res != null) {
                testOut.setText("✅ 连接成功：" + res);
                testOut.setTextColor(0xFF008069);
            } else {
                testOut.setText("❌ 失败：" + err);
                testOut.setTextColor(0xFFD9534F);
            }
        });
    }

    private android.graphics.drawable.GradientDrawable round(int fill, int radius, int stroke) {
        android.graphics.drawable.GradientDrawable g = new android.graphics.drawable.GradientDrawable();
        g.setColor(fill);
        g.setCornerRadius(dp(radius));
        if (stroke != 0) g.setStroke(dp(1), stroke);
        return g;
    }

    private TextView text(String s, int size, int color) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(size);
        t.setTextColor(color);
        t.setLineSpacing(0, 1.2f);
        return t;
    }

    private LinearLayout card() {
        LinearLayout c = new LinearLayout(this);
        c.setOrientation(LinearLayout.VERTICAL);
        c.setBackground(round(Color.WHITE, 16, 0));
        c.setPadding(dp(16), dp(8), dp(16), dp(14));
        c.setElevation(dp(1));
        return c;
    }

    private TextView section(String title, String sub) {
        TextView t = text(sub == null ? title : title + "\n" + sub, 15, INK);
        if (sub != null) {
            android.text.SpannableString sp = new android.text.SpannableString(title + "\n" + sub);
            sp.setSpan(new android.text.style.StyleSpan(android.graphics.Typeface.BOLD), 0, title.length(), 0);
            sp.setSpan(new android.text.style.AbsoluteSizeSpan(12, true), title.length() + 1, sp.length(), 0);
            sp.setSpan(new android.text.style.ForegroundColorSpan(SUB), title.length() + 1, sp.length(), 0);
            t.setText(sp);
        } else t.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        t.setPadding(dp(6), dp(20), dp(6), dp(8));
        return t;
    }

    /** 可折叠的分组：默认收起，点标题展开 */
    private TextView fold(String title, String sub, LinearLayout body) {
        TextView h = section("▸  " + title, sub);
        body.setVisibility(android.view.View.GONE);
        h.setOnClickListener(v -> {
            boolean show = body.getVisibility() != android.view.View.VISIBLE;
            body.setVisibility(show ? android.view.View.VISIBLE : android.view.View.GONE);
            TextView n = section((show ? "▾  " : "▸  ") + title, sub);
            h.setText(n.getText());
        });
        return h;
    }

    private TextView label(String s) {
        TextView t = text(s, 13, SUB);
        t.setPadding(0, dp(12), 0, dp(6));
        return t;
    }

    private EditText input(String hint) {
        EditText e = new EditText(this);
        e.setHint(hint);
        e.setSingleLine(true);
        e.setTextSize(15);
        e.setTextColor(INK);
        e.setHintTextColor(0xFFA0AAB0);
        e.setBackground(round(0xFFF5F7F8, 12, LINE));
        e.setPadding(dp(14), 0, dp(14), 0);
        e.setMinHeight(dp(46));
        return e;
    }

    private Button button(String s, boolean primary) {
        Button bt = new Button(this);
        bt.setText(s);
        bt.setAllCaps(false);
        bt.setTextSize(15.5f);
        bt.setStateListAnimator(null);
        bt.setTextColor(primary ? Color.WHITE : GREEN);
        bt.setBackground(round(primary ? GREEN : 0xFFE7F6F1, 25, 0));
        return bt;
    }

    private CheckBox check(String title, String sub) {
        CheckBox c = new CheckBox(this);
        android.text.SpannableString sp = new android.text.SpannableString(title + "\n" + sub);
        sp.setSpan(new android.text.style.AbsoluteSizeSpan(12, true), title.length() + 1, sp.length(), 0);
        sp.setSpan(new android.text.style.ForegroundColorSpan(SUB), title.length() + 1, sp.length(), 0);
        c.setText(sp);
        c.setTextSize(15);
        c.setTextColor(INK);
        c.setButtonTintList(android.content.res.ColorStateList.valueOf(GREEN));
        c.setPadding(dp(8), dp(10), 0, dp(10));
        return c;
    }

    private android.view.View divider() {
        android.view.View v = new android.view.View(this);
        v.setBackgroundColor(LINE);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, Math.max(1, dp(0.6f)));
        lp.topMargin = dp(4);
        v.setLayoutParams(lp);
        return v;
    }

    private LinearLayout step(String n, String s) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setPadding(0, dp(8), 0, dp(4));
        TextView num = text(n, 12, GREEN);
        num.setGravity(Gravity.CENTER);
        num.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        num.setBackground(round(0xFFE7F6F1, 11, 0));
        LinearLayout.LayoutParams nlp = new LinearLayout.LayoutParams(dp(22), dp(22));
        nlp.rightMargin = dp(10);
        row.addView(num, nlp);
        TextView t = text(s, 14, INK);
        row.addView(t, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
        return row;
    }

    private RadioButton radio(int id, String label) {
        RadioButton r = new RadioButton(this);
        r.setId(id);
        r.setText(label);
        r.setTextSize(14.5f);
        r.setTextColor(INK);
        r.setButtonTintList(android.content.res.ColorStateList.valueOf(GREEN));
        r.setGravity(Gravity.CENTER_VERTICAL);
        r.setPadding(dp(4), dp(8), 0, dp(8));
        return r;
    }

    private int dp(float v) { return Math.round(v * getResources().getDisplayMetrics().density); }
}
