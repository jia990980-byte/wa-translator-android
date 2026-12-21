package com.wat.translator;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;

/** 通话记录：和电脑版同一个页面（双语字幕 + AI 总结），数据存在这台手机上 */
public class CallsActivity extends Activity {
    private WebView web;
    private Bridge bridge;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        setTitle("通话记录");
        web = new WebView(this);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        bridge = new Bridge(this, web);
        web.addJavascriptInterface(bridge, "WatNative");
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
