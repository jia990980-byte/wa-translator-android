package com.wat.translator;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;
import android.os.Build;

/**
 * 在后台一直放一段听不见的声音。
 * 国产手机会把后台的 App 冻住（常驻通知、保持唤醒都不管用），正在放声音的 App 不会冻——听歌软件就是这样一直开着的。
 * 不抢声音：别的 App 放歌、打电话都不受影响。只在看不见 App 的时候放。
 */
final class Silence {
    private Silence() {}

    private static AudioTrack track;

    static synchronized void play(Context c, boolean on) {
        if (!on) { stop(); return; }
        try {
            if (track != null && track.getPlayState() == AudioTrack.PLAYSTATE_PLAYING) return;
            stop();
            int rate = 8000;
            short[] pcm = new short[rate * 4]; // 4 秒，循环放
            java.util.Random r = new java.util.Random(7);
            for (int i = 0; i < pcm.length; i += 40) pcm[i] = (short) (r.nextInt(3) - 1); // 最小的一格：耳朵听不到，又不是完全没有声音
            AudioTrack.Builder b = new AudioTrack.Builder()
                .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
                .setAudioFormat(new AudioFormat.Builder().setSampleRate(rate).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                .setTransferMode(AudioTrack.MODE_STATIC)
                .setBufferSizeInBytes(pcm.length * 2);
            if (Build.VERSION.SDK_INT >= 26) b.setPerformanceMode(AudioTrack.PERFORMANCE_MODE_POWER_SAVING);
            AudioTrack t = b.build();
            t.write(pcm, 0, pcm.length);
            t.setLoopPoints(0, pcm.length, -1);
            // 固定走手机自己的喇叭：不占着蓝牙耳机（耳机同时连着电脑时，不会把电脑的声音抢走）
            AudioManager am = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE);
            for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_OUTPUTS))
                if (d.getType() == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER) { t.setPreferredDevice(d); break; }
            t.play();
            track = t;
        } catch (Exception ignored) {} // 放不了就算了，别的办法还在
    }

    private static void stop() {
        if (track == null) return;
        try { track.stop(); } catch (Exception ignored) {}
        try { track.release(); } catch (Exception ignored) {}
        track = null;
    }

    static synchronized boolean playing() { return track != null && track.getPlayState() == AudioTrack.PLAYSTATE_PLAYING; }
}
