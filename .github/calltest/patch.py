# 只用来测试的安装包：阿里云的地址换成这台机器上的模拟服务器，网页里的麦克风换成按时间表说话的假麦克风。正式版不用这个
import re,sys,os
R=sys.argv[1]+'/app/src/main/';J=R+'java/com/wat/translator/'
def edit(p,pairs):
    t=open(p,encoding='utf8').read()
    for a,b in pairs:
        assert t.count(a)>=1,(p,a[:80]);t=t.replace(a,b)
    open(p,'w',encoding='utf8').write(t)
edit(J+'AliNet.java',[('return Prefs.aliWorkspace(c) + "." + (intl(c) ? "ap-southeast-1" : "cn-beijing") + ".maas.aliyuncs.com";','return "10.0.2.2:9443";'),('return intl(c) ? "dashscope-intl.aliyuncs.com" : "dashscope.aliyuncs.com";','return "10.0.2.2:9443";')])
edit(J+'Prefs.java',[('getString("aliKey", "")','getString("aliKey", "sk-test")'),('getString("aliWorkspace", "")','getString("aliWorkspace", "wstest")')])
if os.environ.get('FORCE_CALLS')=='1': edit(J+'MainActivity.java',[('        bridge = new Bridge(this, web);\n','        callsOk = true; // 测试：网页组件太旧也照样试\n        bridge = new Bridge(this, web);\n')])
if os.environ.get('FAKE_MIC','1')=='1':
    inj=open(os.path.dirname(os.path.abspath(__file__))+'/inject.js',encoding='utf8').read().replace('module.exports = function () {','(function () { if (window.__T) return;',1).rstrip().rstrip(';').rstrip('}')+'})();\n'
    p=R+'assets/ext/spoof.js';t=open(p,encoding='utf8').read();open(p,'w',encoding='utf8').write(inj+t)
os.makedirs(R+'res/raw',exist_ok=True);os.makedirs(R+'res/xml',exist_ok=True)
open(R+'res/raw/testca.pem','w').write(open(os.path.dirname(os.path.abspath(__file__))+'/c.pem').read())
open(R+'res/xml/nsc.xml','w').write('<?xml version="1.0" encoding="utf-8"?><network-security-config><base-config><trust-anchors><certificates src="system"/><certificates src="@raw/testca"/></trust-anchors></base-config></network-security-config>')
edit(R+'AndroidManifest.xml',[('android:allowBackup="false"','android:allowBackup="false" android:networkSecurityConfig="@xml/nsc"')])
# 官方 WhatsApp + 「译」那条路：麦克风读一个文件（按真实速度），喇叭放的同时存一份
open(J+'TestMic.java','w',encoding='utf8').write("""package com.wat.translator;
import java.io.*;
final class TestMic {
    static File dir; private static RandomAccessFile f; private static long seen;
    static int read(android.media.AudioRecord r, short[] b, int o, int n) {
        int k = r.read(b, o, n); if (k <= 0) { k = n; try { Thread.sleep(n * 1000L / 16000); } catch (Exception e) {} }
        java.util.Arrays.fill(b, o, o + k, (short) 0);
        try {
            File m = new File(dir, "mic.pcm");
            if (m.exists() && m.lastModified() != seen) { seen = m.lastModified(); if (f != null) f.close(); f = new RandomAccessFile(m, "r"); }
            if (f != null) { byte[] d = new byte[k * 2]; int g = f.read(d); for (int i = 0; i + 1 < g; i += 2) b[o + i / 2] = (short) ((d[i] & 255) | (d[i + 1] << 8)); }
        } catch (Exception e) {}
        return k;
    }
    static synchronized void spk(byte[] d, int rate) {
        try (FileOutputStream x = new FileOutputStream(new File(dir, "spk.pcm"), true); FileWriter w = new FileWriter(new File(dir, "spk.txt"), true)) { x.write(d); w.write(System.currentTimeMillis() + " " + rate + " " + d.length + "\\n"); } catch (Exception e) {}
    }
}
""")
edit(J+'InterpService.java',[('int n = rec.read(pcm, 0, pcm.length);','int n = TestMic.read(rec, pcm, 0, pcm.length);'),('        track.write(d, 0, d.length);','        TestMic.spk(d, rate);\n        track.write(d, 0, d.length);'),('        instance = this;\n','        instance = this;\n        TestMic.dir = getFilesDir();\n')])
print('改好了')
