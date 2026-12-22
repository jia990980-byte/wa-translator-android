package com.wat.translator;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;

/** 通话记录：和电脑版同一个页面（双语字幕 + AI 总结），数据存在这台手机上 */
public class CallsActivity extends Activity {
    private WebView web;
    private Bridge bridge;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().setStatusBarColor(Color.WHITE);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        float d = getResources().getDisplayMetrics().density;
        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        LinearLayout bar = new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(Color.WHITE);
        bar.setPadding(Math.round(4 * d), 0, Math.round(16 * d), 0);
        TextView back = new TextView(this);
        back.setText("‹");
        back.setTextSize(34);
        back.setTextColor(0xFF111B21);
        back.setGravity(Gravity.CENTER);
        back.setContentDescription("返回");
        back.setOnClickListener(v -> finish());
        bar.addView(back, new LinearLayout.LayoutParams(Math.round(48 * d), Math.round(56 * d)));
        TextView title = new TextView(this);
        title.setText("通话记录");
        title.setTextSize(19);
        title.setTextColor(0xFF111B21);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        bar.addView(title);
        page.addView(bar, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, Math.round(56 * d)));
        web = new WebView(this);
        page.addView(web, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1));
        setContentView(page);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        bridge = new Bridge(this, web);
        web.addJavascriptInterface(bridge, "WatNative");
        // 只给这个本地页面用：把通话全文交给系统的分享面板（发给自己、同事等，由你选）
        web.addJavascriptInterface(new Object() {
            @JavascriptInterface
            public void share(String text) {
                runOnUiThread(() -> startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), "分享通话记录")));
            }
        }, "WatShare");
        String html = asset("ext/calls.html").replace("<script src=\"calls.js\"></script>",
            "<script>" + asset("ext/shim.js") + "\nwindow.chrome = window.__watShim;\nwindow.chrome.tabs = { create: function(){} };\n</script>\n<script>" + asset("ext/calls.js") + "</script>");
        web.loadDataWithBaseURL("https://wat.local/", html, "text/html", "UTF-8", null);
    }

    private String asset(String name) {
        try (InputStream is = getAssets().open(name)) {
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = is.read(buf)) > 0) bo.write(buf, 0, n);
            return bo.toString("UTF-8");
        } catch (Exception e) {
            return "";
        }
    }

    @Override
    protected void onDestroy() {
        bridge.closeAll();
        web.destroy();
        super.onDestroy();
    }
}
