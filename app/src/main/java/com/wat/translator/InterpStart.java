package com.wat.translator;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;

/**
 * 透明的一闪而过的页面：安卓规定录音服务要在 App 处于前台时才能启动，
 * 所以点「译」以后先开这个页面，拿到麦克风权限、启动录音服务，马上关掉。
 */
public class InterpStart extends Activity {
    private String lang;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        lang = getIntent().getStringExtra("lang");
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            String[] ps = Build.VERSION.SDK_INT >= 33
                ? new String[] { Manifest.permission.RECORD_AUDIO, Manifest.permission.POST_NOTIFICATIONS }
                : new String[] { Manifest.permission.RECORD_AUDIO };
            requestPermissions(ps, 1);
            return;
        }
        go();
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] p, int[] r) {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) go();
        else {
            InterpService.Ui u = InterpService.ui;
            if (u != null) u.onState("没有麦克风权限，用不了同传", true);
            finish();
        }
    }

    private void go() {
        try { InterpService.start(this, lang == null ? "" : lang); }
        catch (Exception e) {
            InterpService.Ui u = InterpService.ui;
            if (u != null) u.onState("启动失败：" + e.getMessage(), true);
        }
        finish();
        overridePendingTransition(0, 0);
    }
}
