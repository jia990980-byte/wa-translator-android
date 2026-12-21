package com.wat.translator;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.graphics.Color;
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

/** 设置页：填阿里云、开启悬浮翻译、测试 */
public class MainActivity extends Activity {
    private TextView status, testOut;
    private EditText key, ws;
    private RadioGroup region, model;
    private CheckBox auto, numCheck;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        int pad = dp(16);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(pad, pad, pad, pad * 2);

        root.addView(text("WA翻译助手", 22, "#00796B", true));
        root.addView(text("在 WhatsApp / WhatsApp Business 里：客户消息自动显示中文；你打中文，点悬浮的「译」按钮翻成客户的语言，再自己点发送。", 14, "#55625E", false));

        // 第一步：阿里云
        root.addView(section("① 阿里云账号（和电脑版用同一个）"));
        root.addView(text("站点", 13, "#111B21", false));
        region = new RadioGroup(this);
        region.setOrientation(RadioGroup.HORIZONTAL);
        region.addView(radio(1, "国内站（北京）"));
        region.addView(radio(2, "国际站（新加坡）"));
        root.addView(region);
        root.addView(text("阿里云百炼 API Key", 13, "#111B21", false));
        key = new EditText(this);
        key.setHint("sk-...");
        key.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        key.setSingleLine(true);
        root.addView(key);
        root.addView(text("业务空间 ID（Workspace ID）", 13, "#111B21", false));
        ws = new EditText(this);
        ws.setHint("例如 ws-xxxxxxxx");
        ws.setSingleLine(true);
        root.addView(ws);
        root.addView(text("文字翻译模型", 13, "#111B21", false));
        model = new RadioGroup(this);
        model.addView(radio(11, "qwen-mt-flash：快、便宜（推荐）"));
        model.addView(radio(12, "qwen-mt-plus：更准一点，约贵 3 倍"));
        root.addView(model);

        Button test = new Button(this);
        test.setText("保存并测试阿里云连接");
        test.setOnClickListener(v -> { save(); runTest(); });
        root.addView(test);
        testOut = text("", 13, "#55625E", false);
        root.addView(testOut);

        // 第二步：开启悬浮翻译
        root.addView(section("② 开启悬浮翻译"));
        status = text("", 14, "#111B21", true);
        root.addView(status);
        root.addView(text("在接下来的页面里找到「已下载的应用」或「已安装的服务」→「WA翻译助手（悬浮翻译）」→ 打开。系统会提示这个权限很大：它只在 WhatsApp 里读取聊天文字，用你的阿里云翻译。", 13, "#55625E", false));
        Button acc = new Button(this);
        acc.setText("去开启无障碍服务");
        acc.setOnClickListener(v -> startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)));
        root.addView(acc);
        root.addView(text("荣耀手机还要让它在后台常驻，否则过一会儿悬浮按钮会消失：", 13, "#55625E", false));
        Button bat = new Button(this);
        bat.setText("去设置：不限制后台 / 允许自启动");
        bat.setOnClickListener(v -> {
            try { startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)); }
            catch (Exception e) { startActivity(new Intent(Settings.ACTION_SETTINGS)); }
        });
        root.addView(bat);

        // 第三步：选项
        root.addView(section("③ 选项"));
        auto = new CheckBox(this);
        auto.setText("打开聊天后自动显示客户消息的中文翻译");
        root.addView(auto);
        numCheck = new CheckBox(this);
        numCheck.setText("翻译后检查数字和价格（对不上会提醒）");
        root.addView(numCheck);

        root.addView(section("怎么用"));
        root.addView(text(
            "• 客户消息：打开 WhatsApp 聊天，客户的消息下面会出现中文小标签。点一下「译」按钮（输入框是空的时）可以显示/隐藏。\n" +
            "• 回复客户：在输入框里打中文 → 点「译」→ 输入框变成客户的语言 → 你自己点发送。\n" +
            "• 客户语言：按号码区号自动判断；判断不了就看客户消息。长按「译」可以给这个客户指定语言，会记住。\n" +
            "• 语音消息：在 WhatsApp 里长按语音 → 右上角「分享」→ 选「语音转文字（WA翻译助手）」。\n" +
            "• 按住「译」按钮可以拖到任何位置。", 14, "#111B21", false));

        ScrollView sv = new ScrollView(this);
        sv.addView(root);
        setContentView(sv);
        load();
    }

    @Override
    protected void onResume() {
        super.onResume();
        boolean on = serviceEnabled();
        status.setText(on ? "✅ 悬浮翻译已开启。打开 WhatsApp 就能看到「译」按钮。" : "❌ 悬浮翻译还没开启");
        status.setTextColor(Color.parseColor(on ? "#008069" : "#D9534F"));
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
        auto.setChecked(Prefs.autoTranslate(this));
        numCheck.setChecked(Prefs.numberCheck(this));
    }

    private void save() {
        Prefs.sp(this).edit()
            .putString("aliKey", key.getText().toString().trim())
            .putString("aliWorkspace", ws.getText().toString().trim().toLowerCase())
            .putString("aliRegion", region.getCheckedRadioButtonId() == 2 ? "ap-southeast-1" : "cn-beijing")
            .putString("mtModel", model.getCheckedRadioButtonId() == 12 ? "qwen-mt-plus" : "qwen-mt-flash")
            .putBoolean("autoTranslate", auto.isChecked())
            .putBoolean("numberCheck", numCheck.isChecked())
            .apply();
    }

    private void runTest() {
        if (!Prefs.configured(this)) {
            testOut.setText("请先填写 API Key 和业务空间 ID");
            testOut.setTextColor(Color.parseColor("#D9534F"));
            return;
        }
        testOut.setText("测试中…");
        testOut.setTextColor(Color.parseColor("#55625E"));
        AliClient.translate(this, "Good morning, how much is it? (test " + System.currentTimeMillis() % 1000 + ")", "zh-CN", (res, err) -> {
            if (res != null) {
                testOut.setText("✅ 连接成功：" + res);
                testOut.setTextColor(Color.parseColor("#008069"));
            } else {
                testOut.setText("❌ 失败：" + err);
                testOut.setTextColor(Color.parseColor("#D9534F"));
            }
        });
    }

    private boolean serviceEnabled() {
        String list = Settings.Secure.getString(getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
        if (list == null) return false;
        String me = new ComponentName(this, WaService.class).flattenToString();
        String meShort = new ComponentName(this, WaService.class).flattenToShortString();
        for (String s : list.split(":")) if (s.equalsIgnoreCase(me) || s.equalsIgnoreCase(meShort)) return true;
        return false;
    }

    private TextView text(String s, int size, String color, boolean bold) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(size);
        t.setTextColor(Color.parseColor(color));
        if (bold) t.setTypeface(t.getTypeface(), android.graphics.Typeface.BOLD);
        t.setPadding(0, dp(4), 0, dp(4));
        t.setLineSpacing(0, 1.15f);
        return t;
    }

    private TextView section(String s) {
        TextView t = text(s, 16, "#00796B", true);
        t.setPadding(0, dp(18), 0, dp(4));
        return t;
    }

    private RadioButton radio(int id, String label) {
        RadioButton r = new RadioButton(this);
        r.setId(id);
        r.setText(label);
        r.setGravity(Gravity.CENTER_VERTICAL);
        return r;
    }

    private int dp(float v) { return Math.round(v * getResources().getDisplayMetrics().density); }
}
