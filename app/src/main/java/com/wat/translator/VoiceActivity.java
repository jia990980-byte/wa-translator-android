package com.wat.translator;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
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
        int pad = dp(18);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(pad, pad, pad, pad);

        TextView title = new TextView(this);
        title.setText("语音转文字");
        title.setTextSize(18);
        title.setTextColor(Color.parseColor("#111B21"));
        root.addView(title);

        status = new TextView(this);
        status.setTextSize(13);
        status.setTextColor(Color.parseColor("#667781"));
        status.setPadding(0, dp(6), 0, dp(6));
        status.setText("正在识别…");
        root.addView(status);

        orig = new TextView(this);
        orig.setTextSize(15);
        orig.setTextColor(Color.parseColor("#111B21"));
        orig.setTextIsSelectable(true);
        zh = new TextView(this);
        zh.setTextSize(16);
        zh.setTextColor(Color.parseColor("#0B5CAD"));
        zh.setTextIsSelectable(true);
        zh.setPadding(0, dp(10), 0, 0);
        LinearLayout texts = new LinearLayout(this);
        texts.setOrientation(LinearLayout.VERTICAL);
        texts.addView(orig);
        texts.addView(zh);
        ScrollView sv = new ScrollView(this);
        sv.addView(texts);
        root.addView(sv, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));

        LinearLayout btns = new LinearLayout(this);
        btns.setGravity(Gravity.END);
        Button copyZh = new Button(this);
        copyZh.setText("复制中文");
        copyZh.setOnClickListener(v -> copy(zhText));
        Button copyOrig = new Button(this);
        copyOrig.setText("复制原文");
        copyOrig.setOnClickListener(v -> copy(origText));
        Button close = new Button(this);
        close.setText("关闭");
        close.setOnClickListener(v -> finish());
        btns.addView(copyOrig);
        btns.addView(copyZh);
        btns.addView(close);
        root.addView(btns);
        setContentView(root);
        setFinishOnTouchOutside(false);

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
                runOnUiThread(() -> { orig.setText("🎤 " + text); status.setText("翻译中…"); });
                String my = Prefs.myLang(this);
                boolean same = lang != null && !lang.isEmpty() && my.toLowerCase(Locale.ROOT).startsWith(lang.toLowerCase(Locale.ROOT).substring(0, Math.min(2, lang.length())));
                if (same) { ui("已识别（客户说的就是中文）"); return; }
                String out = AliClient.translateSync(this, text, my);
                zhText = out;
                runOnUiThread(() -> { zh.setText(out); status.setText(lang == null || lang.isEmpty() ? "已识别并翻译" : "已识别（" + Langs.label(lang) + "）并翻译"); });
            } catch (Exception e) {
                ui("失败：" + e.getMessage());
            }
        });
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
