package com.wat.translator;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.widget.ImageView;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.Locale;

/** 在 WhatsApp 里长按语音 → 分享 → 选这个：转成文字，再翻成中文 */
public class VoiceActivity extends Activity {
    private TextView status, orig, zh;
    private String origText = "", zhText = "";

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackground(Ui.round(this, Color.WHITE, 26));
        root.setClipToOutline(true);

        LinearLayout head = new LinearLayout(this);
        head.setGravity(Gravity.CENTER_VERTICAL);
        head.setBackgroundColor(Ui.DEEP);
        head.setPadding(dp(18), dp(12), dp(10), dp(12));
        head.addView(Ui.bold(this, "语音转文字", 18, Color.WHITE), new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
        ImageView x = Ui.icon(this, R.drawable.ic_close, Color.WHITE);
        x.setContentDescription("关闭");
        x.setPadding(dp(6), dp(6), dp(6), dp(6));
        x.setBackground(Ui.ripple(Ui.round(this, 0x26FFFFFF, 16), 0x40FFFFFF));
        x.setOnClickListener(v -> finish());
        head.addView(x, new LinearLayout.LayoutParams(dp(32), dp(32)));
        root.addView(head);

        status = Ui.text(this, "正在识别…", 13, Ui.SUB);
        status.setPadding(dp(18), dp(12), dp(18), dp(4));
        root.addView(status);

        // 原话在左边的气泡，中文在右边的气泡
        orig = bubble(15, Ui.INK, Ui.corners(this, Ui.FIELD, 5, 18, 18, 18));
        zh = bubble(17, 0xFF06503C, Ui.corners(this, Ui.MINT, 18, 5, 18, 18));
        LinearLayout texts = new LinearLayout(this);
        texts.setOrientation(LinearLayout.VERTICAL);
        texts.setPadding(dp(14), dp(2), dp(14), dp(4));
        LinearLayout.LayoutParams ol = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        ol.rightMargin = dp(28);
        ol.topMargin = dp(6);
        texts.addView(orig, ol);
        LinearLayout.LayoutParams zl = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        zl.leftMargin = dp(28);
        zl.topMargin = dp(8);
        zl.gravity = Gravity.END;
        texts.addView(zh, zl);
        ScrollView sv = new ScrollView(this);
        sv.addView(texts);
        root.addView(sv, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));

        LinearLayout btns = new LinearLayout(this);
        btns.setPadding(dp(14), dp(12), dp(14), dp(16));
        Button copyOrig = Ui.button(this, "复制原文", false);
        copyOrig.setOnClickListener(v -> copy(origText));
        Button copyZh = Ui.button(this, "复制中文", true);
        copyZh.setOnClickListener(v -> copy(zhText));
        LinearLayout.LayoutParams b1 = new LinearLayout.LayoutParams(0, dp(46), 1);
        b1.rightMargin = dp(10);
        btns.addView(copyOrig, b1);
        btns.addView(copyZh, new LinearLayout.LayoutParams(0, dp(46), 1));
        root.addView(btns);
        setContentView(root);
        setFinishOnTouchOutside(false);
        if (getWindow() != null) {
            getWindow().setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(Color.TRANSPARENT));
            getWindow().setLayout(Math.min(getResources().getDisplayMetrics().widthPixels - dp(28), dp(420)), LinearLayout.LayoutParams.WRAP_CONTENT);
        }

        if (getIntent() != null && getIntent().getBooleanExtra("wat_demo", false)) { // 只用于截图
            show(orig, "Good morning. I need 200 pieces of the 20 inch suitcase, what is your best price?");
            show(zh, "早上好。我要 200 个 20 寸的行李箱，最低多少钱？");
            status.setText("已识别（英语）并翻译");
            return;
        }

        if (!Prefs.configured(this)) {
            status.setText("请先打开「WA翻译助手」App，填写阿里云 Key 和业务空间 ID");
            return;
        }
        Intent in = getIntent();
        Uri uri = in == null ? null : (Uri) in.getParcelableExtra(Intent.EXTRA_STREAM);
        if (uri == null) { status.setText("没有收到语音文件"); return; }
        String mime = in.getType();
        try { String t = getContentResolver().getType(uri); if (t != null) mime = t; } catch (Exception ignored) {}
        final String fMime = mime;
        AliClient.POOL.execute(() -> {
            try {
                byte[] audio = readAll(uri);
                String[] r = AliClient.asrSync(this, audio, fMime);
                String text = r[0], lang = r[1];
                if (text.isEmpty()) { ui("没有识别出文字（可能是阿里云不支持的语言，比如豪萨语、斯瓦希里语）"); return; }
                origText = text;
                runOnUiThread(() -> { show(orig, text); status.setText("翻译中…"); });
                String my = Prefs.myLang(this);
                boolean same = lang != null && !lang.isEmpty() && my.toLowerCase(Locale.ROOT).startsWith(lang.toLowerCase(Locale.ROOT).substring(0, Math.min(2, lang.length())));
                if (same) { ui("已识别（客户说的就是中文）"); return; }
                String out = AliClient.translateSync(this, text, my);
                zhText = out;
                runOnUiThread(() -> { show(zh, out); status.setText(lang == null || lang.isEmpty() ? "已识别并翻译" : "已识别（" + Langs.label(lang) + "）并翻译"); });
            } catch (Exception e) {
                ui("失败：" + e.getMessage());
            }
        });
    }

    /** 气泡：没有内容时不显示 */
    private TextView bubble(float size, int color, android.graphics.drawable.Drawable bg) {
        TextView t = Ui.text(this, "", size, color);
        t.setTextIsSelectable(true);
        t.setBackground(bg);
        t.setPadding(dp(14), dp(10), dp(14), dp(10));
        t.setVisibility(View.GONE);
        return t;
    }

    private void show(TextView t, String s) {
        t.setText(s);
        t.setVisibility(View.VISIBLE);
    }

    private void ui(String s) { runOnUiThread(() -> status.setText(s)); }

    private byte[] readAll(Uri uri) throws Exception {
        try (InputStream is = getContentResolver().openInputStream(uri)) {
            if (is == null) throw new Exception("打不开语音文件");
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = is.read(buf)) > 0) {
                bo.write(buf, 0, n);
                if (bo.size() > 10 * 1024 * 1024) throw new Exception("语音太长（超过 10MB）");
            }
            return bo.toByteArray();
        }
    }

    private void copy(String s) {
        if (s == null || s.isEmpty()) return;
        ClipboardManager cm = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
        if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("文字", s));
        Toast.makeText(this, "已复制", Toast.LENGTH_SHORT).show();
    }

    private int dp(float v) { return Math.round(v * getResources().getDisplayMetrics().density); }
}
