package com.wat.translator;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

/** 各个牌子的手机，「允许后台一直运行」藏在不同的地方：认出牌子，打开对的那一页，说清楚点哪里 */
final class Brand {
    private Brand() {}

    final String title, how;
    private final String[][] pages;

    private Brand(String title, String how, String[]... pages) { this.title = title; this.how = how; this.pages = pages; }

    static String maker() { return (Build.MANUFACTURER + " " + Build.BRAND).toLowerCase(java.util.Locale.US); }

    static Brand mine() { return of(maker()); }

    static Brand of(String m) {
        if (m.matches(".*(honor|huawei).*")) return new Brand("应用启动管理", "找到「WA翻译助手」，关掉「自动管理」，三个开关都打开",
            p("com.hihonor.systemmanager", "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity"),
            p("com.hihonor.systemmanager", "com.hihonor.systemmanager.appcontrol.activity.StartupAppControlActivity"),
            p("com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"),
            p("com.huawei.systemmanager", "com.huawei.systemmanager.appcontrol.activity.StartupAppControlActivity"));
        if (m.matches(".*(xiaomi|redmi|poco|blackshark).*")) return new Brand("省电策略", "选「无限制」。再回到这个 App 的设置页，打开「自启动」",
            p("com.miui.powerkeeper", "com.miui.powerkeeper.ui.HiddenAppsConfigActivity"),
            p("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"));
        if (m.matches(".*(oppo|realme|oneplus).*")) return new Brand("后台运行", "点「耗电管理」，打开「允许完全后台行为」和「允许应用自启动」");
        if (m.matches(".*(vivo|iqoo).*")) return new Brand("后台高耗电", "找到「WA翻译助手」，打开",
            p("com.vivo.abe", "com.vivo.applicationbehaviorengine.ui.ExcessivePowerManagerActivity"),
            p("com.iqoo.powersaving", "com.iqoo.powersaving.PowerSavingManagerActivity"),
            p("com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"));
        if (m.contains("samsung")) return new Brand("电池", "点「电池」，选「不受限制」");
        if (m.contains("meizu")) return new Brand("后台管理", "选「允许后台运行」", p("com.meizu.safe", "com.meizu.safe.permission.SmartBGActivity"));
        return new Brand("电池", "点「电池」或「耗电」，选「不限制」");
    }

    private static String[] p(String pkg, String cls) { return new String[] { pkg, cls }; }

    /** 打开那一页；打不开就到系统里这个 App 的设置页 */
    void open(Activity a) {
        String name = a.getString(R.string.app_name);
        for (String[] x : pages) {
            try {
                a.startActivity(new Intent().setClassName(x[0], x[1]).putExtra("package_name", a.getPackageName()).putExtra("package_label", name));
                return;
            } catch (Exception ignored) {}
        }
        try { a.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + a.getPackageName()))); } catch (Exception ignored) {}
    }
}
