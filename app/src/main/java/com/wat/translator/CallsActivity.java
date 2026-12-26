package com.wat.translator;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.LinearLayout;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;

/** 通话记录：和电脑版同一个页面（双语字幕 + AI 总结），数据存在这台手机上 */
public class CallsActivity extends Activity {
    private WebView web;
    private Bridge bridge;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().setStatusBarColor(android.graphics.Color.WHITE);
        getWindow().getDecorView().setSystemUiVisibility(android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setBackgroundColor(Ui.PAPER);
        page.addView(Ui.topBar(this, "通话记录", v -> finish()), new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, Ui.dp(this, 56)));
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
        // 手机上换成和聊天界面一致的蓝色（电脑版还是原来的颜色）
        String colors = "<style>:root{--bg:#f2f3f6;--ink:#14161a;--sub:#6b7280;--line:#e6e8ed;--jade:#1b66f5;--jade2:#3d82ff;--mint:#e8f0fe;--field:#f3f4f7;--deep:#14316b}"
            + ".intro{background:#fff;color:#6b7280;padding:12px 20px 14px;border-radius:0 0 22px 22px}"
            + ".empty .b2{background:#1b66f5;color:#fff}.chev{border-color:#a3a9b4}#toast{background:#14161a}"
            + "@media (prefers-color-scheme: dark){:root{--bg:#101216;--card:#1b1e24;--ink:#e9ebf0;--sub:#9aa1ad;--line:#2a2e37;--mint:#1c2b4a;--field:#22262e}.intro{background:#1b1e24;color:#9aa1ad}}"
            + "</style></head>";
        String html = asset("ext/calls.html").replace("</head>", colors).replace("<script src=\"calls.js\"></script>",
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
