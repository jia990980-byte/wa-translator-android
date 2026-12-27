package com.wat.translator;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.text.InputType;
import android.view.Gravity;
import android.transition.AutoTransition;
import android.transition.TransitionManager;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.CompoundButton;
import android.widget.ImageView;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.RadioButton;
import android.widget.RadioGroup;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

/** 设置页：填阿里云、通话同传选项、测试 */
public class SettingsActivity extends Activity {
    private TextView testOut, a11yState;
    private EditText key, ws;
    private RadioGroup region, model;
    private CompoundButton numCheck, callVoice, callLog, bgNotify, wakeLock, smartArabic;
    private Button battery;
    private TextView health;
    private RadioGroup voice, proxyType;
    private CompoundButton proxyOn;
    private EditText proxyHost, proxyPort, proxyUser, proxyPass;
    private TextView proxyOut;

    private static final int INK = Ui.INK, SUB = Ui.SUB;

    /** 一个分组卡片：图标、标题、当前状态，点开看详细设置 */
    private static final class Group { LinearLayout card, body; TextView sub; ImageView arrow; }
    private Group gAli, gCall, gLog, gNotify, gProxy, gNum;
    private LinearLayout root;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().setStatusBarColor(android.graphics.Color.WHITE);
        getWindow().getDecorView().setSystemUiVisibility(android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);

        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setBackgroundColor(Ui.PAPER);
        page.addView(Ui.topBar(this, "设置", v -> { save(); finish(); }), new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(56)));

        LinearLayout scrollBody = new LinearLayout(this);
        scrollBody.setOrientation(LinearLayout.VERTICAL);
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(14), dp(6), dp(14), dp(18));
        scrollBody.addView(root);

        // 阿里云账号
        gAli = group(R.drawable.ic_key, Ui.JADE, "阿里云账号", true);
        LinearLayout c1 = gAli.body;
        c1.addView(label("站点"));
        region = Ui.segments(this, Ui.segment(this, 1, "国内站（北京）"), Ui.segment(this, 2, "国际站（新加坡）"));
        c1.addView(region);
        c1.addView(label("API Key"));
        key = Ui.input(this, "sk-...");
        key.setInputType(Ui.inputPassword());
        // setSingleLine 会把密码隐藏冲掉，要在它后面重新设成隐藏
        key.setTransformationMethod(android.text.method.PasswordTransformationMethod.getInstance());
        c1.addView(key);
        c1.addView(label("业务空间 ID（Workspace ID）"));
        ws = Ui.input(this, "例如 ws-xxxxxxxx");
        c1.addView(ws);
        c1.addView(label("文字翻译模型"));
        model = Ui.segments(this, Ui.segment(this, 11, "快、便宜（推荐）"), Ui.segment(this, 12, "更准，贵约 3 倍"));
        c1.addView(model);
        smartArabic = Ui.toggle(this, "阿拉伯语结合上下文翻译", "用通义大模型看着前几句话翻，口语、错别字更准，费用略高一点");
        c1.addView(smartArabic);
        Button test = Ui.button(this, "保存并测试连接", false);
        test.setOnClickListener(v -> { save(); runTest(); refresh(); });
        c1.addView(test, full(46, 14));
        testOut = text("", 13, SUB);
        testOut.setPadding(0, dp(8), 0, 0);
        c1.addView(testOut);

        // 通话同传
        gCall = group(R.drawable.ic_phone, Ui.CORAL, "通话同传", true);
        LinearLayout c2 = gCall.body;
        String wv = "", wvPkg = "com.google.android.webview";
        try {
            android.content.pm.PackageInfo pi = androidx.webkit.WebViewCompat.getCurrentWebViewPackage(this);
            wv = pi.versionName;
            wvPkg = pi.packageName;
        } catch (Throwable ignore) {}
        boolean calls = MainActivity.callsSupported();
        c2.addView(heading("在本 App 里打电话"));
        c2.addView(notice(calls
            ? "这台手机可以直接打。带同传按阿里云计费，约 10 元/小时；打电话前选「改为直接拨打」就不翻译、不花钱。"
            : "这台手机暂时打不了：网页组件版本 " + wv + "，需要 153 以上。到应用商店更新「Android System WebView」试试。",
            calls ? Ui.MINT : 0xFFFFF1E2, calls ? Ui.JADE : Ui.WARN));
        if (!calls) {
            final String pkg = wvPkg;
            Button update = Ui.button(this, "去应用商店更新", false);
            update.setOnClickListener(v -> openStore(pkg));
            c2.addView(update, full(44, 10));
            c2.addView(text("更新不了也没关系：用官方 WhatsApp 打电话，照样能同传（见下面），还更便宜。", 12.5f, SUB));
        }

        c2.addView(heading("用官方 WhatsApp 打电话"));
        c2.addView(text("约 1.5–3 元/小时", 12.5f, SUB));
        a11yState = text("", 14, INK);
        a11yState.setPadding(0, dp(6), 0, dp(2));
        c2.addView(a11yState);
        c2.addView(step("1", "第一次用：点「去打开」，在「无障碍」里找到「WA翻译助手 · 通话同传」并打开。安卓规定只有无障碍服务才能在通话时同时用麦克风。"));
        c2.addView(step("!", "开关是灰的点不了：先点「允许受限设置」→ 右上角 ⋮ →「允许受限制的设置」，再回来打开。"));
        c2.addView(step("2", "用官方 WhatsApp 给客户打电话，打开免提，屏幕边上会出现「译」，点开就能看字幕。"));
        c2.addView(step("3", "直接说话：客户的话显示成中文；你说中文，App 翻成客户的语言念给他听。通话中会自动静音，客户听不到你的中文原声。"));
        LinearLayout btns = new LinearLayout(this);
        Button openA11y = Ui.button(this, "去打开", true);
        openA11y.setOnClickListener(v -> {
            try { startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)); } catch (Exception ignored) {}
        });
        Button restricted = Ui.button(this, "允许受限设置", false);
        restricted.setOnClickListener(v -> {
            try { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:" + getPackageName()))); } catch (Exception ignored) {}
        });
        LinearLayout.LayoutParams b1 = new LinearLayout.LayoutParams(0, dp(44), 1);
        b1.rightMargin = dp(8);
        btns.addView(openA11y, b1);
        btns.addView(restricted, new LinearLayout.LayoutParams(0, dp(44), 1));
        c2.addView(btns, full(44, 12));
        Button tryIt = Ui.button(this, "试一下悬浮窗", false);
        tryIt.setOnClickListener(v -> {
            if (!InterpA11y.showManual()) { a11yState.setText("请先打开无障碍服务"); a11yState.setTextColor(Ui.BAD); }
            else moveTaskToBack(true);
        });
        c2.addView(tryIt, full(44, 8));

        c2.addView(heading("念给客户听的声音"));
        voice = Ui.segments(this, Ui.segment(this, 22, "女声"), Ui.segment(this, 23, "男声"), Ui.segment(this, 21, "我的声音"));
        c2.addView(voice);
        TextView vn = text("「我的声音」只有部分语言支持。", 12, SUB);
        vn.setPadding(dp(4), dp(6), 0, 0);
        c2.addView(vn);
        callVoice = Ui.toggle(this, "客户的话也念中文", "开免提时念出来的中文客户也会听到，默认只显示文字");
        c2.addView(callVoice);
        callLog = new android.widget.CheckBox(this);

        // 通话记录：点一下直接进去
        gLog = group(R.drawable.ic_history, Ui.SKY, "通话记录", false);
        gLog.card.getChildAt(0).setOnClickListener(v -> startActivity(new Intent(this, CallsActivity.class)));
        gLog.arrow.setRotation(-90);

        // 新消息提醒
        gNotify = group(R.drawable.ic_bell, Ui.MANGO, "新消息提醒", true);
        LinearLayout cn = gNotify.body;
        bgNotify = Ui.toggle(this, "后台接收消息提醒", "通知栏会有一条常驻小通知，保证 App 不被系统关掉");
        bgNotify.setOnCheckedChangeListener((v, on) -> refresh());
        cn.addView(bgNotify);
        cn.addView(step("!", "锁屏也要收到消息：下面 ① ② 都要做一次。VPN 软件也要做 ②，它一停就没网了。"));
        battery = Ui.button(this, "① 允许后台运行", false);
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
        cn.addView(battery, full(44, 12));
        Button launch = Ui.button(this, "② 应用启动管理（荣耀/华为）", false);
        launch.setOnClickListener(v -> openLaunchManager());
        cn.addView(launch, full(44, 8));
        cn.addView(step("!", "② 里找到 WA翻译助手，关掉「自动管理」，「自启动、关联启动、后台活动」三个都打开。清理后台时不要划掉本 App。"));
        wakeLock = Ui.toggle(this, "锁屏时保持接收", "更稳，会多耗一些电");
        wakeLock.setChecked(Prefs.sp(this).getBoolean("wakeLock", true));
        wakeLock.setOnCheckedChangeListener((v, on) -> Prefs.sp(this).edit().putBoolean("wakeLock", on).apply());
        cn.addView(wakeLock);
        health = notice("", Ui.MINT, INK);
        LinearLayout.LayoutParams hl = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        hl.topMargin = dp(10);
        cn.addView(health, hl);
        Button testNotify = Ui.button(this, "试一下提醒", false);
        testNotify.setOnClickListener(v -> {
            android.app.NotificationManager nm = (android.app.NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (Build.VERSION.SDK_INT >= 24 && !nm.areNotificationsEnabled()) {
                Toast.makeText(this, "手机没有允许本 App 发通知，请在这里打开", Toast.LENGTH_LONG).show();
                openNotifySettings(null);
                return;
            }
            Prefs.sp(this).edit().putBoolean("bgNotify", bgNotify.isChecked()).apply();
            MsgNotify.incoming(this, "test", 0, null, "测试客户", "Hello, how much is this suitcase?", null);
        });
        cn.addView(testNotify, full(44, 8));
        Button banner = Ui.button(this, "提醒的横幅和声音", false);
        banner.setOnClickListener(v -> { MsgNotify.channel(this); openNotifySettings(MsgNotify.CH); });
        cn.addView(banner, full(44, 8));
        cn.addView(step("!", "点「试一下提醒」，手机顶上应该弹出一条。没弹出来就点上面这个按钮，把「横幅」打开。"));
        Button lockTest = Ui.button(this, "锁屏测试（点完马上锁屏）", false);
        lockTest.setOnClickListener(v -> {
            if (!bgNotify.isChecked()) {
                Toast.makeText(this, "请先打开上面的「后台接收消息提醒」", Toast.LENGTH_LONG).show();
                return;
            }
            save();
            KeepAlive.start(this);
            LockTest.start(this);
            Toast.makeText(this, "现在马上按电源键锁屏，40 秒后解锁，这里会弹出结果", Toast.LENGTH_LONG).show();
            showLockReport();
        });
        cn.addView(lockTest, full(44, 10));
        cn.addView(step("!", "锁屏等 40 秒再解锁，会弹出测试结果，写明卡在哪一步。收不到的话把结果截图发给开发者。"));

        // 网络代理（静态 IP）
        gProxy = group(R.drawable.ic_globe, Ui.GRAPE, "静态 IP（代理）", true);
        LinearLayout cp = gProxy.body;
        proxyOn = Ui.toggle(this, "使用代理", "本 App 里的 WhatsApp 从代理的 IP 出去");
        proxyOn.setOnCheckedChangeListener((v, on) -> refresh());
        cp.addView(proxyOn);
        proxyType = Ui.segments(this, Ui.segment(this, 32, "SOCKS5"), Ui.segment(this, 31, "HTTP"));
        cp.addView(proxyType);
        cp.addView(label("代理地址"));
        proxyHost = Ui.input(this, "例如 123.45.67.89");
        proxyHost.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        cp.addView(proxyHost);
        cp.addView(label("端口"));
        proxyPort = Ui.input(this, "例如 8000");
        proxyPort.setInputType(InputType.TYPE_CLASS_NUMBER);
        cp.addView(proxyPort);
        cp.addView(label("账号（没有就不填）"));
        proxyUser = Ui.input(this, "");
        cp.addView(proxyUser);
        cp.addView(label("密码（没有就不填）"));
        proxyPass = Ui.input(this, "");
        proxyPass.setInputType(Ui.inputPassword());
        proxyPass.setTransformationMethod(android.text.method.PasswordTransformationMethod.getInstance());
        cp.addView(proxyPass);
        Button testProxy = Ui.button(this, "保存并测试代理", false);
        testProxy.setOnClickListener(v -> { splitProxy(); save(); runProxyTest(); refresh(); });
        cp.addView(testProxy, full(44, 14));
        proxyOut = text(NetProxy.supported() ? "" : "这台手机的网页组件不支持代理设置", 13, SUB);
        proxyOut.setPadding(0, dp(8), 0, 0);
        cp.addView(proxyOut);
        cp.addView(step("!", "先开手机 VPN，再点测试：看到 ✅ 和出口 IP 才算连上，出口 IP 要和服务商给你的静态 IP 一样。地址框可以直接粘贴整串（地址:端口:账号:密码）。通话的声音画面一般不走代理。"));

        // 检查数字和价格：卡片右边直接开关
        gNum = group(R.drawable.ic_sliders, Ui.SLATE, "检查数字和价格", false);
        LinearLayout numHead = (LinearLayout) gNum.card.getChildAt(0);
        numHead.removeView(gNum.arrow);
        android.widget.Switch num = Ui.toggle(this, "", null);
        num.setPadding(0, 0, 0, 0);
        numCheck = num;
        numHead.addView(num);
        numHead.setOnClickListener(v -> num.toggle());

        ScrollView sv = new ScrollView(this);
        sv.addView(scrollBody);
        page.addView(sv, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1));

        // 底部固定的主按钮
        LinearLayout foot = new LinearLayout(this);
        foot.setPadding(dp(16), dp(10), dp(16), dp(12));
        foot.setBackgroundColor(android.graphics.Color.WHITE);
        foot.setElevation(dp(8));
        Button done = Ui.button(this, "完成，进入 WhatsApp", true);
        done.setOnClickListener(v -> { save(); finish(); });
        foot.addView(done, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(50)));
        page.addView(foot);

        setContentView(page);
        load();
        if (!Prefs.configured(this)) setOpen(gAli, true, false);
        if (getIntent().getBooleanExtra("openNotify", false)) {
            setOpen(gNotify, true, false);
            sv.post(() -> sv.smoothScrollTo(0, root.getTop() + gNotify.card.getTop()));
        }
        refresh();
        if (getIntent().getBooleanExtra("wat_demo", false)) { // 只用于截图：打开示例悬浮窗
            InterpA11y.showDemo();
            moveTaskToBack(true);
        }
    }

    private void openStore(String pkg) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, android.net.Uri.parse("market://details?id=" + pkg)));
        } catch (Exception e) {
            try { startActivity(new Intent(Intent.ACTION_VIEW, android.net.Uri.parse("https://play.google.com/store/apps/details?id=" + pkg))); }
            catch (Exception ignored) { android.widget.Toast.makeText(this, "打不开应用商店", android.widget.Toast.LENGTH_SHORT).show(); }
        }
    }

    private Group group(int icon, int color, String title, boolean foldable) {
        Group g = new Group();
        g.card = new LinearLayout(this);
        g.card.setOrientation(LinearLayout.VERTICAL);
        g.card.setBackground(Ui.round(this, android.graphics.Color.WHITE, 20));
        LinearLayout head = new LinearLayout(this);
        head.setGravity(Gravity.CENTER_VERTICAL);
        head.setPadding(dp(14), dp(13), dp(14), dp(13));
        head.setBackground(Ui.ripple(Ui.round(this, android.graphics.Color.TRANSPARENT, 20), 0x1A1B66F5));
        head.addView(Ui.tile(this, icon, color), new LinearLayout.LayoutParams(dp(40), dp(40)));
        LinearLayout texts = new LinearLayout(this);
        texts.setOrientation(LinearLayout.VERTICAL);
        texts.setPadding(dp(13), 0, dp(8), 0);
        texts.addView(Ui.bold(this, title, 16, INK));
        g.sub = text("", 12.5f, SUB);
        texts.addView(g.sub);
        head.addView(texts, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
        g.arrow = Ui.icon(this, R.drawable.ic_down, 0xFFA3A9B4);
        head.addView(g.arrow, new LinearLayout.LayoutParams(dp(28), dp(28)));
        g.card.addView(head);
        g.body = new LinearLayout(this);
        g.body.setOrientation(LinearLayout.VERTICAL);
        g.body.setPadding(dp(16), 0, dp(16), dp(16));
        g.body.setVisibility(View.GONE);
        g.card.addView(g.body);
        if (foldable) head.setOnClickListener(v -> setOpen(g, g.body.getVisibility() != View.VISIBLE, true));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(10);
        root.addView(g.card, lp);
        return g;
    }

    private void setOpen(Group g, boolean open, boolean animate) {
        if (animate) TransitionManager.beginDelayedTransition((ViewGroup) root, new AutoTransition().setDuration(180));
        g.body.setVisibility(open ? View.VISIBLE : View.GONE);
        g.arrow.animate().rotation(open ? 180 : 0).setDuration(animate ? 180 : 0).start();
    }

    /** 每个分组标题下面那行：现在是什么状态 */
    /** 荣耀、华为的「应用启动管理」；进不去就打开本 App 的系统设置页 */
    private void openLaunchManager() {
        String[][] pages = {
            { "com.hihonor.systemmanager", "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity" },
            { "com.hihonor.systemmanager", "com.hihonor.systemmanager.appcontrol.activity.StartupAppControlActivity" },
            { "com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity" },
            { "com.huawei.systemmanager", "com.huawei.systemmanager.appcontrol.activity.StartupAppControlActivity" },
        };
        for (String[] pg : pages) {
            try {
                startActivity(new Intent().setClassName(pg[0], pg[1]));
                Toast.makeText(this, "找到 WA翻译助手 → 关掉「自动管理」→ 三个开关都打开", Toast.LENGTH_LONG).show();
                return;
            } catch (Exception ignored) {}
        }
        Toast.makeText(this, "请到：手机设置 → 应用 → 应用启动管理 → WA翻译助手 → 三个开关都打开", Toast.LENGTH_LONG).show();
        try {
            startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:" + getPackageName())));
        } catch (Exception ignored) {}
    }

    /** 电池有没有放开、最近后台有没有被暂停 */
    private void refreshBackground() {
        if (battery == null) return;
        android.os.PowerManager pm = (android.os.PowerManager) getSystemService(POWER_SERVICE);
        boolean free = pm.isIgnoringBatteryOptimizations(getPackageName());
        battery.setText(free ? "① 允许后台运行  ✓ 已允许" : "① 允许后台运行");
        String test = LockTest.report(this);
        health.setText(BgHealth.summary(this) + (test == null ? "" : "\n\n上次锁屏测试\n" + test));
    }

    /** 打开手机系统里本 App 的通知设置（channel 不为空就直接到那一类） */
    private void openNotifySettings(String channel) {
        if (Build.VERSION.SDK_INT < 26) return;
        try {
            Intent i = new Intent(channel == null ? Settings.ACTION_APP_NOTIFICATION_SETTINGS : Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
            if (channel != null) i.putExtra(Settings.EXTRA_CHANNEL_ID, channel);
            startActivity(i);
        } catch (Exception ignored) {}
    }

    private void refresh() {
        if (gAli == null) return;
        boolean ok = key.getText().length() > 0 && ws.getText().length() > 0;
        gAli.sub.setText(ok ? "已填写，和电脑版插件同一个账号" : "还没填写，填好才能翻译");
        gAli.sub.setTextColor(ok ? Ui.OK : Ui.BAD);
        boolean a11y = InterpA11y.enabled(this);
        gCall.sub.setText(a11y ? "悬浮窗已打开" : "打电话时实时翻译");
        gCall.sub.setTextColor(a11y ? Ui.OK : SUB);
        int n = 0;
        try { n = new org.json.JSONArray(getSharedPreferences("watpage", MODE_PRIVATE).getString("callLogs", "[]")).length(); } catch (Exception ignored) {}
        gLog.sub.setText(n > 0 ? n + " 次通话的字幕和总结" : "打过同传电话后在这里看");
        android.app.NotificationManager nm = (android.app.NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        boolean blocked = Build.VERSION.SDK_INT >= 24 && !nm.areNotificationsEnabled();
        gNotify.sub.setText(!bgNotify.isChecked() ? "已关闭" : blocked ? "手机没有允许通知，点开看" : "已开启，客户发消息会提醒");
        gNotify.sub.setTextColor(bgNotify.isChecked() && blocked ? Ui.BAD : SUB);
        gProxy.sub.setText(proxyOn.isChecked() && proxyHost.getText().length() > 0
            ? "使用中：" + proxyHost.getText() : (proxyOn.isChecked() ? "已打开，还没填地址" : "没有使用"));
        gNum.sub.setText("翻译后对不上会提醒你");
    }

    @Override
    public void onBackPressed() { save(); super.onBackPressed(); }

    @Override
    protected void onResume() {
        super.onResume();
        showLockReport();
        if (a11yState == null) return;
        boolean on = InterpA11y.enabled(this);
        a11yState.setText(on ? "无障碍服务已打开，可以用了" : "无障碍服务还没打开");
        a11yState.setTextColor(on ? Ui.OK : Ui.WARN);
        refresh();
        refreshBackground();
    }

    @Override
    protected void onPause() {
        super.onPause();
        later.removeCallbacksAndMessages(null);
        save();
    }

    private final android.os.Handler later = new android.os.Handler(android.os.Looper.getMainLooper());

    /** 锁屏测试做完回来：直接弹出结果 */
    private void showLockReport() {
        later.removeCallbacksAndMessages(null);
        long wait = LockTest.waitMs(this);
        if (wait < 0 || battery == null || isFinishing()) return;
        if (wait > 0) { later.postDelayed(this::showLockReport, wait + 200); return; }
        String result = LockTest.report(this);
        if (result == null) return;
        LockTest.seen(this);
        refreshBackground();
        new android.app.AlertDialog.Builder(this)
            .setTitle("锁屏测试结果")
            .setMessage(result)
            .setPositiveButton("打开通知设置", (d, w) -> openNotifySettings(null))
            .setNeutralButton("应用启动管理", (d, w) -> openLaunchManager())
            .setNegativeButton("知道了", null)
            .show();
    }

    private void load() {
        key.setText(Prefs.aliKey(this));
        ws.setText(Prefs.aliWorkspace(this));
        region.check("ap-southeast-1".equals(Prefs.aliRegion(this)) ? 2 : 1);
        model.check("qwen-mt-plus".equals(Prefs.mtModel(this)) ? 12 : 11);
        smartArabic.setChecked(Prefs.smartArabic(this));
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
                proxyOut.setTextColor(r.startsWith("✅") ? Ui.OK : r.startsWith("⚠") ? Ui.WARN : Ui.BAD);
            });
        });
    }

    /** 地址框里贴的是整串时，拆到各个框里 */
    private void splitProxy() {
        String[] p = NetProxy.parse(proxyHost.getText().toString());
        if (p == null) {
            proxyHost.setText(proxyHost.getText().toString().replace('\u3002', '.').trim());
            return;
        }
        proxyHost.setText(p[0]);
        proxyPort.setText(p[1]);
        if (p[2] != null) proxyUser.setText(p[2]);
        if (p[3] != null) proxyPass.setText(p[3]);
        if (!p[4].isEmpty()) proxyType.check("socks".equals(p[4]) ? 32 : 31);
    }

    private void save() {
        if (proxyHost != null && proxyHost.getText().toString().contains(":")) splitProxy();
        if (bgNotify != null && !bgNotify.isChecked()) KeepAlive.stop(this);
        Prefs.sp(this).edit()
            .putString("aliKey", key.getText().toString().trim())
            .putString("aliWorkspace", ws.getText().toString().trim().toLowerCase())
            .putString("aliRegion", region.getCheckedRadioButtonId() == 2 ? "ap-southeast-1" : "cn-beijing")
            .putString("mtModel", model.getCheckedRadioButtonId() == 12 ? "qwen-mt-plus" : "qwen-mt-flash")
            .putBoolean("smartArabic", smartArabic.isChecked())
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
            testOut.setTextColor(Ui.BAD);
            return;
        }
        testOut.setText("测试中…两个地址各试一次");
        testOut.setTextColor(SUB);
        AliClient.POOL.execute(() -> {
            String r = AliClient.diag(getApplicationContext());
            AliClient.MAIN.post(() -> {
                testOut.setText(r);
                testOut.setTextColor(r.contains("✅") ? Ui.OK : Ui.BAD);
            });
        });
    }

    private TextView text(String s, float size, int color) { return Ui.text(this, s, size, color); }

    private TextView label(String s) {
        TextView t = text(s, 13, SUB);
        t.setPadding(dp(4), dp(14), 0, dp(6));
        return t;
    }

    private TextView heading(String s) {
        TextView t = Ui.bold(this, s, 14.5f, INK);
        t.setPadding(0, dp(16), 0, dp(8));
        return t;
    }

    private TextView notice(String s, int bg, int fg) {
        TextView t = text(s, 13, fg);
        t.setBackground(Ui.round(this, bg, 14));
        t.setPadding(dp(12), dp(10), dp(12), dp(10));
        return t;
    }

    private LinearLayout.LayoutParams full(int h, int top) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(h));
        lp.topMargin = dp(top);
        return lp;
    }

    private LinearLayout step(String n, String s) {
        boolean warn = "!".equals(n);
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setPadding(0, dp(9), 0, dp(3));
        TextView num = Ui.bold(this, n, 12, warn ? Ui.WARN : Ui.JADE);
        num.setGravity(Gravity.CENTER);
        num.setBackground(Ui.round(this, warn ? 0xFFFFF1E2 : Ui.MINT, 11));
        LinearLayout.LayoutParams nlp = new LinearLayout.LayoutParams(dp(22), dp(22));
        nlp.rightMargin = dp(10);
        row.addView(num, nlp);
        TextView t = text(s, 13.5f, INK);
        row.addView(t, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
        return row;
    }

    private int dp(float v) { return Ui.dp(this, v); }
}
