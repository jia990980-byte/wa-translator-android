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
    private CompoundButton numCheck, callVoice, callLog, bgNotify, smartArabic;
    private Check cPerm, cBattery, cBrand;
    private TextView health, healthMore;
    private RadioGroup voice, proxyType;
    private CompoundButton proxyOn;
    private EditText proxyHost, proxyPort, proxyUser, proxyPass;
    private TextView proxyOut;

    private static final int INK = Ui.INK, SUB = Ui.SUB;

    /** 提醒要过的一关：左边打勾或感叹号，右边「去打开」 */
    private final class Check {
        final LinearLayout row;
        private final TextView mark, sub, act;

        Check(String title, View.OnClickListener go) {
            row = new LinearLayout(SettingsActivity.this);
            row.setGravity(Gravity.CENTER_VERTICAL);
            row.setPadding(0, dp(12), 0, dp(12));
            mark = Ui.bold(SettingsActivity.this, "", 14, Color.WHITE);
            mark.setGravity(Gravity.CENTER);
            LinearLayout.LayoutParams m = new LinearLayout.LayoutParams(dp(24), dp(24));
            m.rightMargin = dp(12);
            row.addView(mark, m);
            LinearLayout t = new LinearLayout(SettingsActivity.this);
            t.setOrientation(LinearLayout.VERTICAL);
            t.addView(text(title, 15.5f, INK));
            sub = text("", 13, SUB);
            t.addView(sub);
            row.addView(t, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
            act = Ui.bold(SettingsActivity.this, "去打开", 14, Color.WHITE);
            act.setGravity(Gravity.CENTER);
            act.setBackground(Ui.ripple(Ui.round(SettingsActivity.this, Ui.JADE, 17), 0x40FFFFFF));
            act.setPadding(dp(15), 0, dp(15), 0);
            act.setOnClickListener(go);
            LinearLayout.LayoutParams a = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, dp(34));
            a.leftMargin = dp(10);
            row.addView(act, a);
        }

        void set(boolean ok, String how, String button) {
            mark.setText(ok ? "✓" : "!");
            mark.setBackground(Ui.round(SettingsActivity.this, ok ? 0xFF17A05A : 0xFFE8861A, 12));
            sub.setText(how);
            sub.setVisibility(how.isEmpty() ? View.GONE : View.VISIBLE);
            act.setText(button);
            act.setVisibility(button.isEmpty() ? View.GONE : View.VISIBLE);
        }
    }

    /** 一个分组卡片：图标、标题、当前状态，点开看详细设置 */
    private static final class Group { LinearLayout card, body; TextView sub; ImageView arrow; }
    private Group gAli, gCall, gLog, gNotify, gProxy, gNum;
    private LinearLayout root;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().setStatusBarColor(Ui.PAPER);
        getWindow().setNavigationBarColor(Ui.PAPER);
        getWindow().getDecorView().setSystemUiVisibility(android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);

        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setBackgroundColor(Ui.PAPER);
        final String only = getIntent().getStringExtra("only"); // 只看其中一页
        String name = "ali".equals(only) ? "阿里云账号" : "call".equals(only) ? "通话同传" : "proxy".equals(only) ? "静态 IP（代理）" : "notify".equals(only) ? "新消息提醒" : "设置";
        page.addView(Ui.topBar(this, name, v -> { save(); finish(); }), new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(56)));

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
        smartArabic = Ui.toggle(this, "阿拉伯语结合上下文翻译", "更准，费用略高");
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
            ? "同传约 10 元/小时。选「改为直接拨打」不翻译、不花钱。"
            : "暂时打不了：网页组件版本 " + wv + "，要更新到 153 以上。",
            calls ? Ui.MINT : 0xFFFFF1E2, calls ? Ui.JADE : Ui.WARN));
        if (!calls) {
            final String pkg = wvPkg;
            Button update = Ui.button(this, "去应用商店更新", false);
            update.setOnClickListener(v -> openStore(this, pkg));
            c2.addView(update, full(44, 10));
            c2.addView(text("更新不了，就用下面的方法，更便宜。", 12.5f, SUB));
        }

        c2.addView(heading("用官方 WhatsApp 打电话"));
        c2.addView(text("约 1.5–3 元/小时", 12.5f, SUB));
        a11yState = text("", 14, INK);
        a11yState.setPadding(0, dp(6), 0, dp(2));
        c2.addView(a11yState);
        c2.addView(step("1", "第一次用：点「去打开」，打开「WA翻译助手 · 通话同传」。"));
        c2.addView(step("!", "开关是灰的：点「允许受限设置」→ 右上角 ⋮ →「允许受限制的设置」。"));
        c2.addView(step("2", "用官方 WhatsApp 打电话，开免提，点屏幕边上的「译」。"));
        c2.addView(step("3", "直接说中文，App 翻译后念给客户听。客户听不到你的原声。"));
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
        TextView vn = text("「我的声音」只支持部分语言。", 12, SUB);
        vn.setPadding(dp(4), dp(6), 0, 0);
        c2.addView(vn);
        callVoice = Ui.toggle(this, "客户的话也念中文", "开免提时客户也会听到");
        c2.addView(callVoice);
        callLog = new android.widget.CheckBox(this);

        // 通话记录：点一下直接进去
        gLog = group(R.drawable.ic_history, Ui.SKY, "通话记录", false);
        gLog.card.getChildAt(0).setOnClickListener(v -> startActivity(new Intent(this, CallsActivity.class)));
        gLog.arrow.setRotation(-90);

        // 新消息提醒
        gNotify = group(R.drawable.ic_bell, Ui.MANGO, "新消息提醒", true);
        LinearLayout cn = gNotify.body;
        health = notice("", Ui.MINT, INK);
        health.setTextSize(15);
        cn.addView(health, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        bgNotify = Ui.toggle(this, "客户发来消息就提醒", "锁屏、用别的 App 时也提醒");
        bgNotify.setOnCheckedChangeListener((v, on) -> { Prefs.sp(this).edit().putBoolean("bgNotify", on).apply(); refresh(); refreshBackground(); });
        cn.addView(bgNotify);
        cPerm = new Check("允许发通知", v -> openNotifySettings(MsgNotify.CH));
        cn.addView(cPerm.row);
        cBattery = new Check("允许后台运行", v -> {
            try {
                startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, android.net.Uri.parse("package:" + getPackageName())));
            } catch (Exception e) {
                try { startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)); } catch (Exception ignored) {}
            }
        });
        cn.addView(cBattery.row);
        cBrand = new Check(Brand.mine().title, v -> openLaunchManager());
        cn.addView(cBrand.row);
        cn.addView(text("VPN 软件也要这样打开一遍。VPN 在后台一停，消息就进不来。清理后台时别划掉本 App。", 13, SUB));
        Button lockTest = Ui.button(this, "试一下：点完马上锁屏", false);
        lockTest.setOnClickListener(v -> {
            if (!bgNotify.isChecked()) {
                Toast.makeText(this, "先打开上面的提醒开关", Toast.LENGTH_LONG).show();
                return;
            }
            save();
            KeepAlive.start(this);
            LockTest.start(this);
            Toast.makeText(this, "现在按电源键锁屏，40 秒后解锁，这里会说结果", Toast.LENGTH_LONG).show();
            showLockReport();
        });
        cn.addView(lockTest, full(46, 14));
        healthMore = text("", 12.5f, SUB);
        healthMore.setPadding(dp(2), dp(12), 0, 0);
        cn.addView(healthMore);

        // 网络代理（静态 IP）
        gProxy = group(R.drawable.ic_globe, Ui.GRAPE, "静态 IP（代理）", true);
        LinearLayout cp = gProxy.body;
        proxyOn = Ui.toggle(this, "使用代理", "WhatsApp 走静态 IP");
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
        cp.addView(label("账号（可不填）"));
        proxyUser = Ui.input(this, "");
        cp.addView(proxyUser);
        cp.addView(label("密码（可不填）"));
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
        cp.addView(step("!", "先开 VPN 再测试。看到 ✅，而且出口 IP 和你的静态 IP 一样，才算连上。地址框可以粘贴整串。通话一般不走代理。"));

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
        Group one = "ali".equals(only) ? gAli : "call".equals(only) ? gCall : "proxy".equals(only) ? gProxy : "notify".equals(only) ? gNotify : null;
        if (one != null) {
            for (int i = 0; i < root.getChildCount(); i++) root.getChildAt(i).setVisibility(root.getChildAt(i) == one.card ? View.VISIBLE : View.GONE);
            one.card.getChildAt(0).setVisibility(View.GONE);
            one.body.setPadding(dp(16), dp(16), dp(16), dp(18));
            setOpen(one, true, false);
            foot.setVisibility(View.GONE);
        } else if (!Prefs.configured(this)) setOpen(gAli, true, false);
        refresh();
        if (getIntent().getBooleanExtra("wat_demo", false)) { // 只用于截图：打开示例悬浮窗
            InterpA11y.showDemo();
            moveTaskToBack(true);
        }
    }

    static void openStore(Activity a, String pkg) {
        try {
            a.startActivity(new Intent(Intent.ACTION_VIEW, android.net.Uri.parse("market://details?id=" + pkg)));
        } catch (Exception e) {
            try { a.startActivity(new Intent(Intent.ACTION_VIEW, android.net.Uri.parse("https://play.google.com/store/apps/details?id=" + pkg))); }
            catch (Exception ignored) { android.widget.Toast.makeText(a, "打不开应用商店", android.widget.Toast.LENGTH_SHORT).show(); }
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
    /** 手机自己的「后台管理」那一页：每个牌子不一样 */
    private void openLaunchManager() {
        Brand b = Brand.mine();
        Prefs.sp(this).edit().putLong("brandAt", System.currentTimeMillis()).apply();
        b.open(this);
        Toast.makeText(this, b.how, Toast.LENGTH_LONG).show();
    }

    /** 提醒能不能收到：差哪一步就说哪一步 */
    private void refreshBackground() {
        if (cPerm == null) return;
        boolean perm = NotifyState.allowed(this), bat = NotifyState.battery(this), brand = NotifyState.brand(this);
        long at = Prefs.sp(this).getLong("brandAt", 0);
        cPerm.set(perm, perm ? "" : "现在被关着，什么提醒都弹不出来", perm ? "" : "去打开");
        cBattery.set(bat, bat ? "" : "弹出来的窗口里点「允许」", bat ? "" : "去打开");
        cBrand.set(brand, brand ? "已经设过，要改再点" : (at > 0 ? "设过了，可后来还是被手机停掉过。再进去看一眼：" : "") + Brand.mine().how, brand ? "再看看" : "去打开");
        int left = (perm ? 0 : 1) + (bat ? 0 : 1) + (brand ? 0 : 1);
        boolean on = bgNotify.isChecked(), good = on && left == 0;
        health.setText(!on ? "提醒关着，客户发来消息不会响。" : good ? "能正常提醒，锁屏也收得到。" : "还差 " + left + " 步。做完以后，锁屏、用别的 App 时也收得到。");
        health.setTextColor(good ? 0xFF0B6B3C : 0xFF7A4A00);
        health.setBackground(Ui.round(this, good ? 0xFFE1F5E8 : 0xFFFFF1D6, 14));
        String test = LockTest.report(this);
        healthMore.setText(BgHealth.summary(this) + (test == null ? "" : "\n\n上次试的结果\n" + test));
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
        gAli.sub.setText(ok ? "已填写" : "没填写，不能翻译");
        gAli.sub.setTextColor(ok ? Ui.OK : Ui.BAD);
        boolean a11y = InterpA11y.enabled(this);
        gCall.sub.setText(a11y ? "悬浮窗已打开" : "打电话时翻译");
        gCall.sub.setTextColor(a11y ? Ui.OK : SUB);
        int n = 0;
        try { n = new org.json.JSONArray(getSharedPreferences("watpage", MODE_PRIVATE).getString("callLogs", "[]")).length(); } catch (Exception ignored) {}
        gLog.sub.setText(n > 0 ? n + " 次通话" : "还没有记录");
        android.app.NotificationManager nm = (android.app.NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        boolean blocked = Build.VERSION.SDK_INT >= 24 && !nm.areNotificationsEnabled();
        boolean good = "ok".equals(NotifyState.of(this));
        gNotify.sub.setText(!bgNotify.isChecked() ? "已关闭" : blocked ? "手机没有允许通知，点开看" : good ? "正常" : "还要设置一下，点开看");
        gNotify.sub.setTextColor(bgNotify.isChecked() && !good ? Ui.BAD : SUB);
        gProxy.sub.setText(proxyOn.isChecked() && proxyHost.getText().length() > 0
            ? "使用中：" + proxyHost.getText() : (proxyOn.isChecked() ? "已打开，还没填地址" : "没有使用"));
        gNum.sub.setText("对不上会提醒");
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
        if (wait < 0 || cPerm == null || isFinishing()) return;
        if (wait > 0) { later.postDelayed(this::showLockReport, wait + 200); return; }
        String result = LockTest.report(this);
        if (result == null) return;
        LockTest.seen(this);
        refreshBackground();
        new android.app.AlertDialog.Builder(this)
            .setTitle("试的结果")
            .setMessage(result)
            .setPositiveButton("打开通知设置", (d, w) -> openNotifySettings(null))
            .setNeutralButton(Brand.mine().title, (d, w) -> openLaunchManager())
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
