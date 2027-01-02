# 看结果：客户耳朵里每一句译音有没有到、晚多久、中间断没断；有没有中文漏过去；我耳朵里的中文、字幕记录对不对
import json,sys,numpy as np,os
from scipy.signal import resample_poly,correlate
D=os.path.dirname(os.path.abspath(__file__))+'/';sys.path.insert(0,D)
from say import say
from pairs import MINE,CUST
T=dict(MINE+CUST)
for _a,_b in CUST: T[_b]=_a
def load(f,r): x=np.frombuffer(open(f,'rb').read(),dtype='<i2').astype(np.float32)/32768;from math import gcd;g=gcd(r,8000);return resample_poly(x,8000//g,r//g).astype(np.float32) if len(x) else x
def best(h,t):
    """在 h（8k）里找 t（8k）：返回 (相似度, 位置秒)"""
    if len(h)<len(t) or len(t)<800: return 0,0
    c=correlate(h,t,mode='valid',method='fft');e=np.cumsum(np.concatenate([[0],h.astype(np.float64)**2]));n=np.sqrt(np.maximum(e[len(t):]-e[:-len(t)],1e-6)*float((t**2).sum()));n=np.maximum(n,0.02*float((t**2).sum()));q=c/n;i=int(q.argmax());return float(q[i]),i/8000
def whole(h,t):
    """一小段一小段对：返回 (找到的比例, 开始秒, 中间最大的停顿/跳动毫秒, 放了几遍)"""
    n=2400;ps=[t[i:i+n] for i in range(0,max(1,len(t)-n+1),n)] or [t];loud=[i for i,p in enumerate(ps) if np.sqrt((p**2).mean())>0.02]
    if not loud or len(h)<n*2: return 0,0,0,0
    M=[]
    for i in loud:
        p=ps[i];c=correlate(h,p,mode='valid',method='fft');E=np.cumsum(np.concatenate([[0],h.astype(np.float64)**2]));q=c/np.sqrt(np.maximum(E[len(p):]-E[:-len(p)],1e-4)*float((p**2).sum())+1e-9);M.append(q)
    # 以一段为准投票：在哪个起点，各段都对得上
    bestn=(0,0);cand=[]
    for i,q in zip(loud,M):
        k=q.copy()
        for _ in range(4):
            m=int(k.argmax());
            if k[m]<0.8: break
            cand.append(m-i*n);k[max(0,m-1600):m+1600]=0
    res=[]
    for s in cand:
        off=[]
        for i,q in zip(loud,M):
            a=max(0,s+i*n-4000);b=min(len(q),s+i*n+4000)
            if a<b:
                m=int(q[a:b].argmax())+a
                if q[m]>=0.75: off.append(m-i*n)
        res.append((len(off)/len(loud),s,off))
    if not res: return 0,0,0,0
    top=max(res,key=lambda r:r[0]);off=top[2];jump=max([abs(y-x) for x,y in zip(off,off[1:])] or [0])/8
    st=sorted(r[1] for r in res if r[0]>=0.6);times=0;last=-1e9
    for x in st:
        if x-last>len(t)*0.7: times+=1;last=x
    return top[0],min(off)/8000 if off else 0,jump,times
def merged(name,j):
    L=[(e['at'],load(D+'out/%s.sent%d.pcm'%(name,k),e['sr'])) for k,e in enumerate(j['sent'])]
    if not L: return None,0
    a=min(x[0] for x in L);n=max(int((x[0]-a)*8)+len(x[1]) for x in L);o=np.zeros(n,np.float32)
    for s,x in L: i=int((s-a)*8);o[i:i+len(x)]+=x
    return o,a
def trim(x):
    k=np.where(np.abs(x)>0.01)[0];return x[k[0]:k[-1]+1] if len(k) else x
ok=True
for name in sys.argv[1:]:
    f=D+'out/'+name+'.json'
    if not os.path.exists(f): print(name,'没有结果');ok=False;continue
    j=json.load(open(f));s=j['sc'];h=load(D+'out/'+name+'.heard.pcm',48000);at=j['heardAt'];bad=[]
    print('\n== '+name+'：'+s.get('说明',''))
    exp=s.get('expect',{});order=[];spans=[];SM,SA=merged(name,j)
    tl=s.get('lang','en')
    for i,x in enumerate(s['call'].get('mine',[])):
        zh=x['t'];tr=T.get(zh) or 'zz';end=x['at']/1000+len(say(zh))/24000;t=trim(say(tr,8000));c,p,jp,n=whole(SM,t);p=p+(SA-at)/1000;zc,zp=best(h,trim(say(zh,8000)));t0=p+at/1000
        # 同一句说了几遍
        want=x.get('no') is None
        note='' if (c>=0.85)==want else ' ✗'
        if zc>(0.8 if len(say(zh))<24000 else 0.4) and not s.get('中文可以'): note+=' ✗漏了中文';
        if c>=0.85 and n>1: note+=' ✗放了%d遍'%n
        if c>=0.85 and jp>60: note+=' ✗中间断了 %d 毫秒'%jp
        if c>=0.85 and t0<end-0.2-len(say(zh))/24000: note+=' ?比说话还早'
        if note: bad.append(zh)
        if c>=0.85: order.append(t0);spans.append((p,len(t)))
        print('  我说「%s」→ 客户%s %s 说完后 %.1f 秒开始听到%s'%(zh[:16],'听到了' if c>=0.85 else '没听到','完整 %d%% 跳动 %d 毫秒，'%(c*100,jp),t0-end,note))
    if order!=sorted(order): print('  ✗ 先后乱了');bad.append('order')
    if s.get('听写'):
        import sherpa_onnx
        A=os.environ['ASR']+'/';MM=A+'sherpa-onnx-paraformer-zh-small-2024-03-09/'
        R=sherpa_onnx.OfflineRecognizer.from_paraformer(paraformer=MM+'model.int8.onnx',tokens=MM+'tokens.txt',num_threads=2)
        x=resample_poly(SM,2,1).astype(np.float32);e=np.sqrt((x[:len(x)//1600*1600].reshape(-1,1600)**2).mean(1))>0.01;i=0
        while i<len(e):
            if not e[i]: i+=1;continue
            k=i;q=0
            while k<len(e) and q<4: q=0 if e[k] else q+1;k+=1
            st=R.create_stream();st.accept_waveform(16000,np.concatenate([np.zeros(1600,np.float32),x[i*1600:k*1600],np.zeros(1600,np.float32)]));R.decode_stream(st)
            print('    客户 %.1f～%.1f 秒听到：%s'%(i/10+SA/1000,k/10+SA/1000,st.result.text));i=k
        continue
    # 客户那头响的，除了译音不该有别的（中文原声、铃声、键盘声）
    fr=400;hh=h[:int((j['down']-at)/1000*8000)];e=np.sqrt((hh[:len(hh)//fr*fr].reshape(-1,fr)**2).mean(1))>0.012;cov=np.zeros(len(e),bool)
    for p,n in spans: cov[max(0,int(p*8000/fr)-3):int((p*8000+n)/fr)+4]=True
    up=int((j['up']-at)/1000*8000/fr);ex=np.where(e&~cov)[0]
    if s.get('中文可以') is None and len(ex)>2: print('  ✗ 客户听到了别的声音 %.1f 秒，从 %.1f 秒起'%(len(ex)*fr/8000,ex[0]*fr/8000+at/1000));bad.append('别的声音')
    for i,x in enumerate(s['call'].get('cust',[])):
        en=x['t'];zh=T[en];end=x['at']/1000+len(say(en))/24000;r=(0,0,0)
        for k,e in enumerate(j['ear']):
            c,p=best(load(D+'out/%s.ear%d.pcm'%(name,k),24000),trim(say(zh,8000)))
            if c>r[0]: r=(c,p+e['at']/1000,k)
        want=x.get('no') is None;note='' if (r[0]>=0.85)==want else ' ✗'
        if note: bad.append(en)
        print('  客户说「%s」→ 我%s 完整度 %.2f 说完后 %.1f 秒%s'%(en[:30],'听到中文' if r[0]>=0.85 else '没听到',r[0],r[1]-end,note))
    rec=j.get('rec');L=rec['lines'] if rec else []
    emp=[l for l in L if not l['src'] and not l['trans']]
    print('  记录 %d 句%s：'%(len(L),'（%s %s %s）'%(rec['name'],rec['pn'],rec['lang']) if rec else '')+' ｜ '.join(('我 ' if l['kind']=='mine' else '客 ')+l['src'][:12]+'→'+l['trans'][:14]+('（没听到）' if l.get('miss') else '') for l in L));
    if rec: print('  '+str(rec.get('tech')))
    if emp: bad.append('空句子')
    d=j['diag'];print('  状态 我%s 客%s 连接%s 补翻%s 没送到%s'%(('B' if d['call']['mine']['planB'] else '同传') if d['call']['mine'] else '-',('B' if d['call']['cust']['planB'] else '同传') if d['call']['cust'] else '-',d['opens'],d['saved'],d['missed']),'窗口关了' if not j['panelAfter'] else '✗窗口没关')
    if os.environ.get('V'): 
        for x in j['log']: print('    ',round(x[0]-j['log'][0][0],2),*x[1:])
        print('   ',j['ev']);print('   ',(j.get('panel') or '').replace('\n',' / '))
    print('  结果：'+('全对' if not bad else '✗ '+str(bad)));ok=ok and not bad
sys.exit(0 if ok else 1)
