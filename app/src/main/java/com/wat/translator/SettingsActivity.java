package com.wat.translator;

import android.app.Activity;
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

/** 设置页：填阿里云、通话同传选项、测试 */
public class SettingsActivity extends Activity {
    private TextView testOut;
    private EditText key, ws;
    private RadioGroup region, model;
    private CheckBox numCheck, callVoice, callLog;
    private RadioGroup voice;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        int pad = dp(16);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(pad, pad, pad, pad * 2);

        root.addView(text("WA翻译助手 设置", 22, "#00796B", true));
        root.addView(text("设置好后返回，就是带翻译的 WhatsApp。", 14, "#55625E", false));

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
        // setSingleLine 会把密码隐藏冲掉，要在它后面重新设成隐藏
        key.setTransformationMethod(android.text.method.PasswordTransformationMethod.getInstance());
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

        // 第二步：通话同传
        root.addView(section("② 通话同传"));
        callVoice = new CheckBox(this);
        callVoice.setText("开启：你说中文，客户听到他的语言；客户说话，你听到中文");
        root.addView(callVoice);
        root.addView(text("翻译语音的音色", 13, "#111B21", false));
        voice = new RadioGroup(this);
        voice.addView(radio(21, "说话人自己的声音（通话中自动克隆）"));
        voice.addView(radio(22, "Tina · 女声，甜美温暖"));
        voice.addView(radio(23, "Ethan · 男声，阳光温暖"));
        root.addView(voice);
        callLog = new CheckBox(this);
        callLog.setText("保存通话记录（双语字幕 + 挂断后 AI 总结）");
        root.addView(callLog);
        root.addView(text("按说话时长计费，大约每小时通话 15–25 元（以阿里云账单为准）。通话时请戴耳机。", 13, "#55625E", false));

        // 第三步：选项
        root.addView(section("③ 选项"));
        numCheck = new CheckBox(this);
        numCheck.setText("翻译后检查数字和价格（对不上会提醒）");
        root.addView(numCheck);

        root.addView(section("怎么用"));
        root.addView(text(
            "• 第一次打开：在 WhatsApp 网页里点「使用电话号码登录」，输入你的号码，会显示 8 位码。\n" +
            "  然后在手机的 WhatsApp 里：设置 →「已关联的设备」→「关联新设备」→ 最下面「改用电话号码关联」→ 输入那 8 位码。\n" +
            "• 客户消息下面会自动显示中文；你打中文按发送，会先翻成客户的语言再发出去。\n" +
            "• 语音消息点「转文字」；或者在 WhatsApp 里长按语音 → 分享 → 「语音转文字（WA翻译助手）」。\n" +
            "• 和电脑上的 WhatsApp 网页版同一时间只能用一个，在哪边用就在哪边点「在此使用」。", 14, "#111B21", false));

        Button done = new Button(this);
        done.setText("完成，进入 WhatsApp");
        done.setTextColor(0xFFFFFFFF);
        done.setBackgroundColor(0xFF00A884);
        done.setOnClickListener(v -> { save(); finish(); });
        LinearLayout.LayoutParams dlp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        dlp.topMargin = 40;
        dlp.bottomMargin = 60;
        root.addView(done, dlp);

        ScrollView sv = new ScrollView(this);
        sv.addView(root);
        setContentView(sv);
        load();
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
        numCheck.setChecked(Prefs.numberCheck(this));
        callVoice.setChecked(Prefs.sp(this).getBoolean("callVoice", false));
        callLog.setChecked(Prefs.sp(this).getBoolean("callLog", true));
        String v = Prefs.sp(this).getString("aliVoice", "Tina");
        voice.check("clone".equals(v) ? 21 : ("Ethan".equals(v) ? 23 : 22));
    }

    private void save() {
        Prefs.sp(this).edit()
            .putString("aliKey", key.getText().toString().trim())
            .putString("aliWorkspace", ws.getText().toString().trim().toLowerCase())
            .putString("aliRegion", region.getCheckedRadioButtonId() == 2 ? "ap-southeast-1" : "cn-beijing")
            .putString("mtModel", model.getCheckedRadioButtonId() == 12 ? "qwen-mt-plus" : "qwen-mt-flash")
            .putBoolean("numberCheck", numCheck.isChecked())
            .putBoolean("callVoice", callVoice.isChecked())
            .putBoolean("callLog", callLog.isChecked())
            .putString("aliVoice", voice.getCheckedRadioButtonId() == 21 ? "clone" : (voice.getCheckedRadioButtonId() == 23 ? "Ethan" : "Tina"))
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
