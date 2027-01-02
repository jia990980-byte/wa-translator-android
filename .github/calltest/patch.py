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
print('改好了')
