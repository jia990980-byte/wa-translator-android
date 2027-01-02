package com.wat.translator;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.graphics.drawable.StateListDrawable;
import android.text.InputType;
import android.view.Gravity;
import android.widget.Button;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.RadioButton;
import android.widget.Switch;
import android.widget.TextView;

/** 全 App 共用的配色和控件样式：设置页、通话记录顶栏、通话悬浮窗、语音转文字都用这一套 */
final class Ui {
    // JADE / MINT / DEEP 是早先绿色版留下的名字，现在是和聊天界面一致的蓝色
    static final int DEEP = 0xFF14316B, JADE = 0xFF1B66F5, JADE2 = 0xFF3D82FF, MINT = 0xFFE8F0FE,
        MANGO = 0xFFF29D1F, CORAL = 0xFFF0655A, SKY = 0xFF2F94D4, GRAPE = 0xFF7A63E8, SLATE = 0xFF5B7C77,
        PAPER = 0xFFF4F6FA, INK = 0xFF10192B, SUB = 0xFF69758A, FIELD = 0xFFF1F4F9, LINE = 0xFFE7EBF2,
        OK = 0xFF087F5B, BAD = 0xFFD0433A, WARN = 0xFFC2610C;

    static int dp(Context c, float v) { return Math.round(v * c.getResources().getDisplayMetrics().density); }

    static GradientDrawable round(Context c, int fill, float r) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(fill);
        g.setCornerRadius(dp(c, r));
        return g;
    }

    /** 四个角分别设置：左上、右上、右下、左下 */
    static GradientDrawable corners(Context c, int fill, float tl, float tr, float br, float bl) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(fill);
        g.setCornerRadii(new float[] { dp(c, tl), dp(c, tl), dp(c, tr), dp(c, tr), dp(c, br), dp(c, br), dp(c, bl), dp(c, bl) });
        return g;
    }

    static GradientDrawable grad(Context c, int from, int to, float r) {
        GradientDrawable g = new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[] { from, to });
        g.setCornerRadius(dp(c, r));
        return g;
    }

    static Drawable ripple(Drawable content, int color) {
        return new RippleDrawable(ColorStateList.valueOf(color), content, null);
    }

    static TextView text(Context c, String s, float size, int color) {
        TextView t = new TextView(c);
        t.setText(s);
        t.setTextSize(size);
        t.setTextColor(color);
        t.setLineSpacing(0, 1.2f);
        return t;
    }

    static TextView bold(Context c, String s, float size, int color) {
        TextView t = text(c, s, size, color);
        t.setTypeface(Typeface.DEFAULT_BOLD);
        return t;
    }

    /** 主按钮（渐变）和次按钮（浅蓝底） */
    static Button button(Context c, String s, boolean primary) {
        Button b = new Button(c);
        b.setText(s);
        b.setAllCaps(false);
        b.setTextSize(15.5f);
        b.setTypeface(Typeface.DEFAULT_BOLD);
        b.setStateListAnimator(null);
        b.setMinHeight(0);
        b.setMinimumHeight(0);
        b.setPadding(dp(c, 14), 0, dp(c, 14), 0);
        b.setTextColor(primary ? Color.WHITE : JADE);
        b.setBackground(ripple(round(c, primary ? JADE : MINT, 26), primary ? 0x40FFFFFF : 0x221B66F5));
        return b;
    }

    static EditText input(Context c, String hint) {
        EditText e = new EditText(c);
        e.setHint(hint);
        e.setSingleLine(true);
        e.setTextSize(15);
        e.setTextColor(INK);
        e.setHintTextColor(0xFFA3A9B4);
        StateListDrawable bg = new StateListDrawable();
        GradientDrawable on = round(c, Color.WHITE, 14);
        on.setStroke(dp(c, 2), JADE);
        bg.addState(new int[] { android.R.attr.state_focused }, on);
        bg.addState(new int[] {}, round(c, FIELD, 14));
        e.setBackground(bg);
        e.setPadding(dp(c, 14), 0, dp(c, 14), 0);
        e.setMinHeight(dp(c, 48));
        return e;
    }

    /** 开关：左边标题和说明，右边滑块 */
    static Switch toggle(Context c, String title, String sub) {
        Switch s = new Switch(c);
        if (sub == null) s.setText(title);
        else {
            android.text.SpannableString sp = new android.text.SpannableString(title + "\n" + sub);
            sp.setSpan(new android.text.style.AbsoluteSizeSpan(12, true), title.length() + 1, sp.length(), 0);
            sp.setSpan(new android.text.style.ForegroundColorSpan(SUB), title.length() + 1, sp.length(), 0);
            s.setText(sp);
        }
        s.setTextSize(15);
        s.setTextColor(INK);
        s.setPadding(0, dp(c, 10), 0, dp(c, 10));
        styleSwitch(s);
        return s;
    }

    static void styleSwitch(Switch s) {
        Context c = s.getContext();
        GradientDrawable thumb = new GradientDrawable();
        thumb.setShape(GradientDrawable.OVAL);
        thumb.setColor(Color.WHITE);
        thumb.setSize(dp(c, 26), dp(c, 26));
        thumb.setStroke(dp(c, 3), Color.TRANSPARENT);
        StateListDrawable track = new StateListDrawable();
        GradientDrawable on = round(c, JADE, 13);
        on.setSize(dp(c, 48), dp(c, 26));
        GradientDrawable off = round(c, 0xFFCDD2DA, 13);
        off.setSize(dp(c, 48), dp(c, 26));
        track.addState(new int[] { android.R.attr.state_checked }, on);
        track.addState(new int[] {}, off);
        s.setThumbTintList(null);
        s.setTrackTintList(null);
        s.setThumbDrawable(thumb);
        s.setTrackDrawable(track);
        s.setShowText(false);
        s.setSwitchMinWidth(dp(c, 48));
        s.setSwitchPadding(dp(c, 10));
        s.setBackground(null);
    }

    /** 分段选择里的一格（放在 RadioGroup 里，选中的变成白色浮起） */
    static RadioButton segment(Context c, int id, String label) {
        RadioButton r = new RadioButton(c);
        r.setId(id);
        r.setText(label);
        r.setTextSize(13.5f);
        r.setGravity(Gravity.CENTER);
        r.setButtonDrawable(new android.graphics.drawable.ColorDrawable(Color.TRANSPARENT));
        r.setButtonDrawable((Drawable) null);
        StateListDrawable bg = new StateListDrawable();
        bg.addState(new int[] { android.R.attr.state_checked }, round(c, JADE, 11));
        bg.addState(new int[] {}, round(c, Color.TRANSPARENT, 11));
        r.setBackground(bg);
        r.setTextColor(new ColorStateList(new int[][] { { android.R.attr.state_checked }, {} }, new int[] { Color.WHITE, SUB }));
        r.setPadding(dp(c, 6), dp(c, 8), dp(c, 6), dp(c, 8));
        r.setMinHeight(dp(c, 40));
        return r;
    }

    static android.widget.RadioGroup segments(Context c, RadioButton... items) {
        android.widget.RadioGroup g = new android.widget.RadioGroup(c);
        g.setOrientation(LinearLayout.HORIZONTAL);
        g.setBackground(round(c, FIELD, 14));
        g.setPadding(dp(c, 4), dp(c, 4), dp(c, 4), dp(c, 4));
        for (RadioButton r : items) g.addView(r, new android.widget.RadioGroup.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
        return g;
    }

    /** 彩色小方块图标 */
    static ImageView tile(Context c, int icon, int color) {
        ImageView v = new ImageView(c);
        v.setImageResource(icon);
        v.setImageTintList(ColorStateList.valueOf(color));
        v.setBackground(round(c, (color & 0xFFFFFF) | 0x22000000, 12)); // 浅底、同色图标，和网页里的一样
        int p = dp(c, 9);
        v.setPadding(p, p, p, p);
        return v;
    }

    static ImageView icon(Context c, int res, int tint) {
        ImageView v = new ImageView(c);
        v.setImageResource(res);
        v.setImageTintList(ColorStateList.valueOf(tint));
        v.setScaleType(ImageView.ScaleType.CENTER);
        return v;
    }

    /** 顶栏：左边返回，标题在正中间 */
    static android.widget.FrameLayout topBar(Context c, String title, android.view.View.OnClickListener back) {
        android.widget.FrameLayout bar = new android.widget.FrameLayout(c);
        bar.setBackgroundColor(PAPER);
        TextView t = bold(c, title, 17, INK);
        t.setGravity(Gravity.CENTER);
        bar.addView(t, new android.widget.FrameLayout.LayoutParams(-1, -1));
        ImageView b = icon(c, R.drawable.ic_back, INK);
        b.setContentDescription("返回");
        b.setBackground(ripple(round(c, Color.TRANSPARENT, 22), 0x22000000));
        b.setOnClickListener(back);
        android.widget.FrameLayout.LayoutParams lp = new android.widget.FrameLayout.LayoutParams(dp(c, 44), dp(c, 44), Gravity.CENTER_VERTICAL);
        lp.leftMargin = dp(c, 6);
        bar.addView(b, lp);
        return bar;
    }

    static int inputPassword() { return InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD; }
}
