# 官方 WhatsApp + 「译」：按时间表往麦克风里放声音，看客户该听到的有没有放出来、客户的话有没有翻成中文
import json,sys,subprocess as sp,time,numpy as np,os
from scipy.signal import resample_poly
src=open('look.py').read().split("ok=True\nfor name in")[0];a=sys.argv;sys.argv=['x'];exec(src);sys.argv=a
sh=lambda c:sp.run(['adb','shell',c],capture_output=True,text=True).stdout
lang=a[1];F='/data/data/com.wat.translator/files'
plan={'en':[('m','你好，我是做箱包的工厂，很高兴认识你。'),('c','I want to buy two hundred suitcases.'),('m','请问你需要多少个行李箱？'),('c','That is too expensive for me.'),('m','价格是二十六美元一个。')]}
plan['ar']=[('m','你好。'),('c','How long is the delivery time?'),('m','请问你需要多少个行李箱？')]

P=plan[lang];x=[np.zeros(16000*3)];at=[];t=3.0
for who,s in P:
    v=resample_poly(say(s),2,3);x+=[v,np.zeros(16000*9)];at.append((who,s,t,t+len(v)/16000));t+=len(v)/16000+9
pcm=(np.clip(np.concatenate(x),-1,1)*30000).astype('<i2').tobytes();open('/tmp/mic.pcm','wb').write(pcm)
sh('am force-stop com.wat.translator; rm -f '+F+'/spk.pcm '+F+'/spk.txt '+F+'/mic.pcm; mkdir -p '+F)
sp.run(['adb','push','/tmp/mic.pcm','/data/local/tmp/mic.pcm'],capture_output=True)
sh('am start -n com.wat.translator/.InterpStart --es lang '+lang);time.sleep(5)
U=sh('stat -c %U /data/data/com.wat.translator').strip();sh('cp /data/local/tmp/mic.pcm '+F+'/mic.pcm; chown '+U+':'+U+' '+F+' '+F+'/mic.pcm; restorecon -R '+F);t0=float(sh('date +%s%3N'));time.sleep(t+3)
sh('am stopservice -n com.wat.translator/.InterpService');time.sleep(3)
for n in ('spk.pcm','spk.txt'): sp.run(['adb','pull',F+'/'+n,'/tmp/'+n],capture_output=True)
sh('am start -n com.wat.translator/.MainActivity');
L=[l.split() for l in open('/tmp/spk.txt')] if os.path.exists('/tmp/spk.txt') else [];raw=open('/tmp/spk.pcm','rb').read() if L else b'';o=0;seg=[]
for ts,r,n in L: n=int(n);seg.append((float(ts)-t0,resample_poly(np.frombuffer(raw[o:o+n],'<i2').astype(np.float32)/32768,8000,int(r)) if n>1 else np.zeros(1)));o+=n
al=np.zeros(int((t+30)*8000),np.float32);cur=0
for ms,v in seg: i=max(int(ms*8),cur);al[i:i+len(v)]+=v[:max(0,len(al)-i)];cur=i+len(v)
print('喇叭放了 %d 段，共 %.1f 秒'%(len(seg),sum(len(v) for _,v in seg)/8000))
for who,s,a0,a1 in at:
    if who=='m': c,p,j,k=whole(al,trim(say(T[s],8000)));print('  我说「%s」→ 手机念给客户听 %s 完整 %d%%，说完后 %.1f 秒开始'%(s[:14],'✓' if c>=.85 else '✗',c*100,p-a1))
    else: c,p=best(al,trim(say(T[s],8000)));print('  客户说「%s」%s'%(s[:30],'（中文也念出来了）' if c>.85 else ''))
g=sh('cat /data/data/com.wat.translator/shared_prefs/watpage.xml');i=g.find('callLogs')
import html,re
m=re.search(r'name="callLogs">(.*?)</string>',g,re.S);rec=json.loads(html.unescape(m.group(1)))[0] if m else None
print('通话记录：',[(l['kind'],l['src'][:16],l['trans'][:22]) for l in rec['lines']] if rec else '没有')
