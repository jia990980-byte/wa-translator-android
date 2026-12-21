package com.wat.translator;

import android.accessibilityservice.AccessibilityService;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.TextUtils;
import android.util.DisplayMetrics;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * 只在 WhatsApp / WhatsApp Business 里工作的悬浮翻译：
 *  - 悬浮「译」按钮：输入框里有中文时，点一下翻成客户的语言（你自己点发送）；输入框是空的时，点一下显示/隐藏客户消息的中文翻译
 *  - 长按「译」按钮：选客户语言、开关自动翻译、打开设置
 *  - 客户消息的中文翻译以一层浮动的小标签显示在消息下面，不会挡住点击
 */
public class WaService extends AccessibilityService {
    private static final String[] PKGS = { "com.whatsapp", "com.whatsapp.w4b" };
    private static final int MAX_LABELS = 14;

    private WindowManager wm;
    private final Handler h = new Handler(Looper.getMainLooper());

    private LinearLayout bubble;
    private TextView bubbleMain, bubbleSub;
    private WindowManager.LayoutParams bubbleLp;
    private boolean bubbleShown = false;

    private View menu;
    private final List<TextView> labels = new ArrayList<>();
    private boolean labelsWanted;          // 当前是否显示客户消息的翻译
    private boolean busy = false;          // 正在翻译输入框
    private boolean inWa = false;
    private String chatKey = "";           // 当前聊天（按顶部名称）
    private String chatLang = "";          // 当前客户语言
    private final Map<String, String> mem = new HashMap<>();      // 原文 → 中文
    private final Set<String> pending = new HashSet<>();
    private final Set<String> failed = new HashSet<>();

    private final Runnable refreshRun = this::refreshLabels;
    private final Runnable pollRun = new Runnable() {
        @Override public void run() {
            checkForeground();
            h.postDelayed(this, 1000);
        }
    };

    // ---------------- 生命周期 ----------------

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        wm = (WindowManager) getSystemService(WINDOW_SERVICE);
        labelsWanted = Prefs.autoTranslate(this);
        createBubble();
        h.post(pollRun);
    }

    @Override
    public void onDestroy() {
        h.removeCallbacksAndMessages(null);
        hideMenu();
        clearLabels();
        if (bubble != null && bubbleShown) { try { wm.removeView(bubble); } catch (Exception ignored) {} }
        super.onDestroy();
    }

    @Override
    public void onInterrupt() {}

    @Override
    public void onAccessibilityEvent(AccessibilityEvent e) {
        int type = e.getEventType();
        if (type == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) checkForeground();
        if (!inWa) return;
        if (type == AccessibilityEvent.TYPE_VIEW_SCROLLED) {
            hideLabels();                       // 滚动时先藏起来，停下来再按新位置显示
            schedule(350);
        } else if (type == AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED || type == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) {
            schedule(500);
        }
    }

    private void schedule(long ms) {
        h.removeCallbacks(refreshRun);
        h.postDelayed(refreshRun, ms);
    }

    private boolean isWa(CharSequence pkg) {
        if (pkg == null) return false;
        for (String p : PKGS) if (p.contentEquals(pkg)) return true;
        return false;
    }

    /** WhatsApp 在前台才显示悬浮按钮 */
    private void checkForeground() {
        AccessibilityNodeInfo root = null;
        try { root = getRootInActiveWindow(); } catch (Exception ignored) {}
        boolean now = root != null && isWa(root.getPackageName());
        if (now != inWa) {
            inWa = now;
            if (inWa) { showBubble(); schedule(200); }
            else { hideBubble(); hideMenu(); clearLabels(); }
        }
    }

    // ---------------- 工具 ----------------

    private int dp(float v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    private int screenW() {
        DisplayMetrics dm = getResources().getDisplayMetrics();
        return dm.widthPixels;
    }

    private int screenH() {
        DisplayMetrics dm = getResources().getDisplayMetrics();
        return dm.heightPixels;
    }

    private WindowManager.LayoutParams overlayLp(boolean touchable) {
        WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
                | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS
                | (touchable ? 0 : WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE),
            PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.TOP | Gravity.START;
        return lp;
    }

    private void toast(String s) {
        Toast.makeText(this, s, Toast.LENGTH_SHORT).show();
    }

    private static boolean hasChinese(String s) {
        if (s == null) return false;
        int han = 0, letters = 0;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (Character.isLetter(c)) { letters++; if (c >= 0x4E00 && c <= 0x9FFF) han++; }
        }
        return letters > 0 && han * 2 >= letters;
    }

    private AccessibilityNodeInfo findOne(AccessibilityNodeInfo root, String idName) {
        if (root == null || root.getPackageName() == null) return null;
        List<AccessibilityNodeInfo> l = root.findAccessibilityNodeInfosByViewId(root.getPackageName() + ":id/" + idName);
        return (l == null || l.isEmpty()) ? null : l.get(0);
    }

    // ---------------- 悬浮按钮 ----------------

    private void createBubble() {
        bubble = new LinearLayout(this);
        bubble.setOrientation(LinearLayout.VERTICAL);
        bubble.setGravity(Gravity.CENTER);
        GradientDrawable bg = new GradientDrawable();
        bg.setShape(GradientDrawable.OVAL);
        bg.setColor(Color.parseColor("#E600A884"));
        bg.setStroke(dp(2), Color.WHITE);
        bubble.setBackground(bg);
        bubble.setElevation(dp(6));
        bubbleMain = new TextView(this);
        bubbleMain.setText("译");
        bubbleMain.setTextColor(Color.WHITE);
        bubbleMain.setTextSize(17);
        bubbleMain.setGravity(Gravity.CENTER);
        bubbleSub = new TextView(this);
        bubbleSub.setTextColor(Color.WHITE);
        bubbleSub.setTextSize(9);
        bubbleSub.setGravity(Gravity.CENTER);
        bubble.addView(bubbleMain);
        bubble.addView(bubbleSub);

        bubbleLp = overlayLp(true);
        bubbleLp.width = dp(54);
        bubbleLp.height = dp(54);
        int[] pos = Prefs.bubblePos(this);
        bubbleLp.x = pos[0] >= 0 ? pos[0] : screenW() - dp(66);
        bubbleLp.y = pos[1] >= 0 ? pos[1] : screenH() / 2;

        bubble.setOnTouchListener(new View.OnTouchListener() {
            float sx, sy; int ox, oy; boolean moved; long downAt;
            final Runnable longPress = () -> { moved = true; showMenu(); };
            @Override public boolean onTouch(View v, MotionEvent ev) {
                switch (ev.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        sx = ev.getRawX(); sy = ev.getRawY(); ox = bubbleLp.x; oy = bubbleLp.y; moved = false; downAt = System.currentTimeMillis();
                        h.postDelayed(longPress, 550);
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        float dx = ev.getRawX() - sx, dy = ev.getRawY() - sy;
                        if (!moved && Math.abs(dx) + Math.abs(dy) > dp(8)) { moved = true; h.removeCallbacks(longPress); }
                        if (moved && menu == null) {
                            bubbleLp.x = Math.max(0, Math.min(screenW() - bubbleLp.width, ox + (int) dx));
                            bubbleLp.y = Math.max(0, Math.min(screenH() - bubbleLp.height, oy + (int) dy));
                            try { wm.updateViewLayout(bubble, bubbleLp); } catch (Exception ignored) {}
                        }
                        return true;
                    case MotionEvent.ACTION_UP:
                    case MotionEvent.ACTION_CANCEL:
                        h.removeCallbacks(longPress);
                        if (moved) Prefs.setBubblePos(WaService.this, bubbleLp.x, bubbleLp.y);
                        else if (ev.getActionMasked() == MotionEvent.ACTION_UP) onBubbleTap();
                        return true;
                }
                return false;
            }
        });
    }

    private void showBubble() {
        if (bubbleShown || bubble == null) return;
        try { wm.addView(bubble, bubbleLp); bubbleShown = true; } catch (Exception ignored) {}
        updateBubbleText();
    }

    private void hideBubble() {
        if (!bubbleShown) return;
        try { wm.removeView(bubble); } catch (Exception ignored) {}
        bubbleShown = false;
    }

    private void updateBubbleText() {
        if (bubbleMain == null) return;
        bubbleMain.setText(busy ? "…" : "译");
        String code = chatLang.isEmpty() ? "" : chatLang.toUpperCase(Locale.ROOT);
        if (code.startsWith("ZH")) code = "中";
        bubbleSub.setText(code);
        bubbleSub.setVisibility(code.isEmpty() ? View.GONE : View.VISIBLE);
    }

    private void onBubbleTap() {
        hideMenu();
        if (!Prefs.configured(this)) {
            toast("请先打开「WA翻译助手」App，填写阿里云 Key 和业务空间 ID");
            openSettings();
            return;
        }
        AccessibilityNodeInfo root = getRootInActiveWindow();
        AccessibilityNodeInfo entry = findOne(root, "entry");
        String text = "";
        if (entry != null) {
            boolean hint = entry.isShowingHintText();
            CharSequence cs = entry.getText();
            if (!hint && cs != null) text = cs.toString().trim();
        }
        if (!text.isEmpty()) {
            translateInput(text);
        } else {
            labelsWanted = !labelsWanted;
            if (labelsWanted) { toast("显示客户消息的中文翻译"); schedule(0); }
            else { toast("已隐藏翻译（再点一次显示）"); clearLabels(); }
        }
    }

    private void openSettings() {
        Intent i = new Intent(this, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        startActivity(i);
    }

    // ---------------- 当前聊天和客户语言 ----------------

    /** 读顶部的聊天名称；号码没存名字时就是 +234 803 ... 这样的号码 */
    private void readChat(AccessibilityNodeInfo root) {
        AccessibilityNodeInfo name = findOne(root, "conversation_contact_name");
        String key = "";
        if (name != null && name.getText() != null) key = name.getText().toString().replaceAll("[\\u200e\\u200f\\u202a-\\u202e]", "").trim();
        if (!key.equals(chatKey)) {
            chatKey = key;
            chatLang = "";
            mem.clear();
            failed.clear();
        }
        if (chatLang.isEmpty()) {
            String saved = Prefs.customerLang(this, chatKey);
            if (!saved.isEmpty()) chatLang = saved;
            else {
                String digits = chatKey.replaceAll("[^0-9]", "");
                if (chatKey.trim().startsWith("+") && digits.length() >= 8) chatLang = Langs.langForPhone(digits);
            }
        }
        updateBubbleText();
    }

    /** 屏幕上最后几条客户消息（用来判断客户说什么语言） */
    private String lastIncomingText(AccessibilityNodeInfo root) {
        List<Msg> msgs = readMessages(root);
        for (int i = msgs.size() - 1; i >= 0; i--) if (msgs.get(i).incoming) return msgs.get(i).text;
        return "";
    }

    // ---------------- 翻译输入框 ----------------

    private void translateInput(String text) {
        AccessibilityNodeInfo root = getRootInActiveWindow();
        readChat(root);
        final String lastIn = lastIncomingText(root);
        busy = true;
        updateBubbleText();
        AliClient.POOL.execute(() -> {
            String lang = chatLang;
            if (lang.isEmpty() && !lastIn.isEmpty()) lang = AliClient.detectSync(this, lastIn);
            if (lang.isEmpty()) lang = "en";
            final String target = lang;
            if (target.toLowerCase(Locale.ROOT).startsWith("zh") && hasChinese(text)) {
                AliClient.MAIN.post(() -> { busy = false; updateBubbleText(); toast("这个客户用中文，不用翻译，直接发送就行"); });
                return;
            }
            String out = null, err = null;
            try { out = AliClient.translateSync(this, text, target); } catch (Exception ex) { err = ex.getMessage(); }
            final String result = out, error = err;
            AliClient.MAIN.post(() -> {
                busy = false;
                if (chatLang.isEmpty()) chatLang = target;
                updateBubbleText();
                if (result == null) { toast("翻译失败：" + error); return; }
                AccessibilityNodeInfo r2 = getRootInActiveWindow();
                AccessibilityNodeInfo entry = findOne(r2, "entry");
                if (entry == null) { toast("没找到输入框，译文已放到剪贴板"); copy(result); return; }
                Bundle args = new Bundle();
                args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, result);
                boolean ok = entry.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args);
                if (!ok) { copy(result); toast("没能写入输入框，译文已放到剪贴板，长按输入框粘贴"); return; }
                List<String> miss = Prefs.numberCheck(this) ? AliClient.missingNumbers(text, result) : new ArrayList<>();
                if (!miss.isEmpty()) {
                    Toast.makeText(this, "注意：原文的 " + TextUtils.join("、", miss) + " 在译文里找不到，请检查后再发送", Toast.LENGTH_LONG).show();
                } else {
                    toast("已翻成" + Langs.label(target) + "，确认后点发送");
                }
            });
        });
    }

    private void copy(String s) {
        android.content.ClipboardManager cm = (android.content.ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
        if (cm != null) cm.setPrimaryClip(android.content.ClipData.newPlainText("译文", s));
    }

    // ---------------- 客户消息的中文翻译 ----------------

    private static final class Msg {
        String text; Rect r; boolean incoming;
    }

    private List<Msg> readMessages(AccessibilityNodeInfo root) {
        List<Msg> out = new ArrayList<>();
        if (root == null || root.getPackageName() == null) return out;
        List<AccessibilityNodeInfo> nodes = root.findAccessibilityNodeInfosByViewId(root.getPackageName() + ":id/message_text");
        if (nodes == null) return out;
        int w = screenW();
        for (AccessibilityNodeInfo n : nodes) {
            CharSequence cs = n.getText();
            if (cs == null) continue;
            String t = cs.toString().trim();
            if (t.isEmpty()) continue;
            Rect r = new Rect();
            n.getBoundsInScreen(r);
            if (r.height() <= 0 || r.width() <= 0) continue;
            Msg m = new Msg();
            m.text = t;
            m.r = r;
            // 客户的消息靠左，自己的靠右
            m.incoming = r.left < w * 0.30;
            out.add(m);
        }
        out.sort((a, b) -> Integer.compare(a.r.top, b.r.top));
        return out;
    }

    private void refreshLabels() {
        if (!inWa) return;
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null || !isWa(root.getPackageName())) return;
        readChat(root);
        if (!labelsWanted || !Prefs.configured(this)) { clearLabels(); return; }

        // 只在聊天列表区域内显示：顶部栏下面、输入框上面
        int top = 0, bottom = screenH();
        AccessibilityNodeInfo name = findOne(root, "conversation_contact_name");
        if (name != null) { Rect r = new Rect(); name.getBoundsInScreen(r); top = r.bottom + dp(12); }
        AccessibilityNodeInfo entry = findOne(root, "entry");
        if (entry != null) { Rect r = new Rect(); entry.getBoundsInScreen(r); bottom = r.top - dp(8); }

        String myLang = Prefs.myLang(this);
        List<Msg> msgs = readMessages(root);
        List<Msg> show = new ArrayList<>();
        for (Msg m : msgs) {
            if (!m.incoming) continue;
            if (m.r.bottom < top || m.r.bottom > bottom) continue;
            if (myLang.startsWith("zh") && hasChinese(m.text)) continue;
            show.add(m);
        }
        int used = 0;
        for (Msg m : show) {
            if (used >= MAX_LABELS) break;
            String zh = mem.get(m.text);
            if (zh == null) {
                String c = AliClient.cached(this, m.text, myLang);
                if (c != null) { zh = c; mem.put(m.text, c); }
            }
            if (zh == null) {
                requestTranslation(m.text, myLang);
                continue;
            }
            if (zh.trim().equalsIgnoreCase(m.text.trim())) continue;
            placeLabel(used++, zh, m.r, bottom);
        }
        for (int i = used; i < labels.size(); i++) labels.get(i).setVisibility(View.GONE);
    }

    private void requestTranslation(String text, String lang) {
        if (pending.contains(text) || failed.contains(text)) return;
        pending.add(text);
        AliClient.translate(this, text, lang, (res, err) -> {
            pending.remove(text);
            if (res != null) { mem.put(text, res); schedule(60); }
            else {
                failed.add(text);
                if (failed.size() == 1) toast("翻译失败：" + err);
            }
        });
    }

    private void placeLabel(int i, String text, Rect r, int bottomLimit) {
        TextView tv;
        if (i < labels.size()) {
            tv = labels.get(i);
        } else {
            tv = new TextView(this);
            tv.setTextSize(13);
            tv.setTextColor(Color.parseColor("#0B5CAD"));
            GradientDrawable bg = new GradientDrawable();
            bg.setColor(Color.parseColor("#F2FFFFFF"));
            bg.setCornerRadius(dp(6));
            bg.setStroke(1, Color.parseColor("#3300A884"));
            tv.setBackground(bg);
            tv.setPadding(dp(6), dp(2), dp(6), dp(3));
            WindowManager.LayoutParams lp = overlayLp(false);
            try { wm.addView(tv, lp); } catch (Exception e) { return; }
            labels.add(tv);
        }
        tv.setText(text);
        WindowManager.LayoutParams lp = (WindowManager.LayoutParams) tv.getLayoutParams();
        if (lp == null) return;
        int maxW = screenW() - r.left - dp(10);
        lp.x = r.left;
        lp.y = Math.min(r.bottom + dp(1), bottomLimit - dp(18));
        lp.width = WindowManager.LayoutParams.WRAP_CONTENT;
        tv.setMaxWidth(Math.max(dp(140), Math.min(maxW, Math.max(r.width() + dp(40), dp(220)))));
        tv.setVisibility(View.VISIBLE);
        try { wm.updateViewLayout(tv, lp); } catch (Exception ignored) {}
    }

    private void hideLabels() {
        for (TextView tv : labels) tv.setVisibility(View.GONE);
    }

    private void clearLabels() {
        for (TextView tv : labels) { try { wm.removeView(tv); } catch (Exception ignored) {} }
        labels.clear();
    }

    // ---------------- 长按菜单 ----------------

    private void showMenu() {
        hideMenu();
        AccessibilityNodeInfo root = getRootInActiveWindow();
        readChat(root);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.WHITE);
        bg.setCornerRadius(dp(14));
        box.setBackground(bg);
        box.setElevation(dp(10));
        box.setPadding(dp(12), dp(10), dp(12), dp(10));

        TextView title = new TextView(this);
        title.setText(chatKey.isEmpty() ? "WA翻译助手" : "当前客户：" + chatKey);
        title.setTextSize(14);
        title.setTextColor(Color.parseColor("#111B21"));
        title.setPadding(0, 0, 0, dp(6));
        box.addView(title);

        box.addView(menuButton("客户语言：" + (chatLang.isEmpty() ? "自动判断" : Langs.label(chatLang)) + "（点击更换）", v -> showLangPicker()));
        box.addView(menuButton((labelsWanted ? "✓ " : "") + "显示客户消息的中文翻译", v -> {
            labelsWanted = !labelsWanted;
            Prefs.sp(this).edit().putBoolean("autoTranslate", labelsWanted).apply();
            hideMenu();
            if (labelsWanted) schedule(0); else clearLabels();
        }));
        box.addView(menuButton("打开设置", v -> { hideMenu(); openSettings(); }));
        box.addView(menuButton("关闭", v -> hideMenu()));
        showPanel(box);
    }

    private void showLangPicker() {
        hideMenu();
        LinearLayout list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        list.addView(menuButton("自动判断（按号码或客户消息）", v -> { setLang(""); }));
        for (String[] l : Langs.LIST) {
            final String code = l[0];
            list.addView(menuButton((code.equalsIgnoreCase(chatLang) ? "✓ " : "") + l[1], v -> setLang(code)));
        }
        ScrollView sv = new ScrollView(this);
        sv.addView(list);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.WHITE);
        bg.setCornerRadius(dp(14));
        box.setBackground(bg);
        box.setElevation(dp(10));
        box.setPadding(dp(12), dp(10), dp(12), dp(10));
        TextView title = new TextView(this);
        title.setText("选择客户语言" + (chatKey.isEmpty() ? "" : "（" + chatKey + "）"));
        title.setTextSize(14);
        title.setTextColor(Color.parseColor("#111B21"));
        title.setPadding(0, 0, 0, dp(6));
        box.addView(title);
        box.addView(sv, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, Math.min(dp(420), screenH() / 2)));
        box.addView(menuButton("取消", v -> hideMenu()));
        showPanel(box);
    }

    private void setLang(String code) {
        Prefs.setCustomerLang(this, chatKey, code);
        chatLang = code;
        hideMenu();
        updateBubbleText();
        toast(code.isEmpty() ? "改为自动判断客户语言" : "这个客户以后都翻成" + Langs.label(code));
    }

    private Button menuButton(String text, View.OnClickListener l) {
        Button b = new Button(this);
        b.setAllCaps(false);
        b.setText(text);
        b.setTextSize(14);
        b.setGravity(Gravity.START | Gravity.CENTER_VERTICAL);
        b.setOnClickListener(l);
        return b;
    }

    private void showPanel(View box) {
        WindowManager.LayoutParams lp = overlayLp(true);
        lp.flags |= WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH;
        lp.width = Math.min(screenW() - dp(32), dp(340));
        lp.x = (screenW() - lp.width) / 2;
        lp.y = Math.max(dp(60), screenH() / 5);
        box.setOnTouchListener((v, ev) -> {
            if (ev.getActionMasked() == MotionEvent.ACTION_OUTSIDE) { hideMenu(); return true; }
            return false;
        });
        try { wm.addView(box, lp); menu = box; } catch (Exception ignored) {}
    }

    private void hideMenu() {
        if (menu != null) { try { wm.removeView(menu); } catch (Exception ignored) {} menu = null; }
    }
}
