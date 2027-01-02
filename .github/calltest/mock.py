# 模拟阿里云（照官方文档的事件格式）：同传 WebSocket、听写、翻译、语音合成。会真的听（离线识别）、真的念（离线合成）
import asyncio,json,ssl,sys,time,base64,difflib,re,random,io,wave,os
import numpy as np,sherpa_onnx
from aiohttp import web,WSMsgType
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from say import say
from pairs import MINE,CUST
A=os.environ['ASR']+'/'
M=A+'sherpa-onnx-paraformer-zh-small-2024-03-09/'
rec=sherpa_onnx.OfflineRecognizer.from_paraformer(paraformer=M+'model.int8.onnx',tokens=M+'tokens.txt',num_threads=1)
def asr(x):
    s=rec.create_stream();s.accept_waveform(16000,x);rec.decode_stream(s);return s.result.text.strip()
def vad(sil):
    c=sherpa_onnx.VadModelConfig();c.silero_vad.model=A+'silero_vad.onnx';c.silero_vad.threshold=0.5;c.silero_vad.min_silence_duration=sil;c.silero_vad.min_speech_duration=0.1;c.silero_vad.window_size=512;c.sample_rate=16000
    return sherpa_onnx.VoiceActivityDetector(c,buffer_size_in_seconds=60)
norm=lambda s:re.sub(r'[\W_]+','',s.lower())
ZH={norm(a):(a,b) for a,b in MINE};EN={norm(a):(a,b) for a,b in CUST}
NUM=str.maketrans('0123456789','零一二三四五六七八九')
def find(text,zh):
    """→ (相似度,(原文,译文))；一段里有好几句就都翻出来连在一起"""
    t=norm(text);D=ZH if zh else EN;best=None;hit=[]
    if not t: return None
    for k,v in D.items():
        m=difflib.SequenceMatcher(None,t,k,autojunk=False);r=m.ratio();bl=[x for x in m.get_matching_blocks() if x.size>=2]
        cov=sum(x.size for x in bl)/len(k)
        if best is None or r>best[0]: best=(r,v)
        if cov>=0.6 and len(k)>=4 and bl[-1].a+bl[-1].size-bl[0].a<len(k)*1.5: hit.append((bl[0].a,v))
    if best[0]<0.75 and hit:
        hit.sort();return (1.0,(text,(' ' if zh else '').join(v[1] for _,v in hit)))
    return best
P={};LOG=[];opens=[]
def log(*a): LOG.append([round(time.time(),3),*a])
def reset(p):
    P.clear();P.update(dict(mode='unit',lag=1.0,pace=3.0,jit=0.0,sil=0.5,drop=[],empty=[],dead=0,cut=[],limit=True,mute=False,tts=200,asrMs=500,mtMs=400,ttsMs=700,ids=True,deny=0,late={}));P.update(p);LOG.clear();opens.clear();P['t0']=time.time();P['n']={'mine':0,'cust':0}
reset({})
loop=None
async def asrws(req):
    w=web.WebSocketResponse(max_msg_size=0);await w.prepare(req);log('听写 连上',req.headers.get('Authorization','')[:9])
    async def ev(**o):
        if not w.closed:
            try: await w.send_json({'event_id':'e%d'%random.randrange(1<<30),**o})
            except Exception: pass
    await ev(type='session.created',session={'id':'a'});v=vad(0.5);on=False;cur=[];last=0;lng=lambda s:'zh' if re.search('[\u4e00-\u9fff]',s) else 'en'
    async def hear(x): return await asyncio.get_running_loop().run_in_executor(None,asr,np.concatenate([np.zeros(1600,np.float32),x,np.zeros(1600,np.float32)]))
    async for msg in w:
        if msg.type!=WSMsgType.TEXT: break
        o=json.loads(msg.data);t=o.get('type')
        if t=='session.update': log('听写 config',json.dumps(o['session'],ensure_ascii=False));await ev(type='session.updated',session=o['session'])
        elif t=='input_audio_buffer.append':
            x=np.frombuffer(base64.b64decode(o['audio']),dtype='<i2').astype(np.float32)/32768;v.accept_waveform(x);P['mic']=max(P.get('mic',0),float(np.abs(x).max()) if len(x) else 0)
            cur.append(x);cur=cur[-60:]
            if v.is_speech_detected() and not on: on=True;last=time.time();cur=cur[-4:];await ev(type='input_audio_buffer.speech_started',audio_start_ms=0,item_id='i')
            if on and time.time()-last>0.8:
                last=time.time();s=await hear(np.concatenate(cur))
                if norm(s): await ev(type='conversation.item.input_audio_transcription.text',item_id='i',text='',stash=s,language=lng(s))
            while not v.empty():
                seg=np.array(v.front.samples,dtype=np.float32);v.pop();on=False;s=await hear(seg);log('听写',round(len(seg)/16000,2),s);await ev(type='input_audio_buffer.speech_stopped',audio_end_ms=0,item_id='i');await ev(type='conversation.item.input_audio_transcription.completed',item_id='i',transcript=s,language=lng(s) if norm(s) else '')
        elif t=='session.finish': await ev(type='session.finished');break
    log('听写 断开');return w
async def ws(req):
    if 'asr' in req.query.get('model',''): return await asrws(req)
    w=web.WebSocketResponse(max_msg_size=0);await w.prepare(req)
    now=time.time();P['t0']=P['t0'] if P.get('go') else now;P['go']=1;opens[:]=[t for t in opens if now-t<60];opens.append(now);log('open',len(opens),req.headers.get('Authorization','')[:9])
    if (P['limit'] and len(opens)>10) or P['deny']>0:
        if P['deny']>0: P['deny']-=1
        log('1007');await w.close(code=1007,message=b'Requests rate limit exceeded, please try again later.');return w
    sid='s%d'%len(LOG);lang=None;v=None;total=0;kind='?';q=asyncio.Queue();alive=[True];turn=[];lastEnd=0;fin_=[False];busy=[0]
    async def ev(**o):
        if alive[0] and not w.closed:
            try: await w.send_json({'event_id':'e%d'%random.randrange(1<<30),**o})
            except Exception: pass
    await ev(type='session.created',session={'id':sid})
    async def speak():
        while True:
            unit=await q.get()
            if unit is None: return
            text,end,idx,lag=unit;busy[0]=1
            await asyncio.sleep(lag)
            r=find(text,lang!='zh')
            tr=r[1][1] if r and r[0]>0.45 else ''
            it,ot,rid='item_%s_%d'%(sid,idx),'out_%s_%d'%(sid,idx),'resp_%s_%d'%(sid,idx)
            I=(lambda **k:k) if P['ids'] else (lambda **k:{})
            if idx in P['empty']:
                log(kind,'empty',text);await ev(type='response.audio_transcript.done',transcript='',**I(item_id=ot,response_id=rid));await ev(type='response.done',response={'id':rid,'status':'cancelled'});busy[0]=0;continue
            log(kind,'say',text,'→',tr)
            await ev(type='input_audio_buffer.speech_started',audio_start_ms=0,item_id=it)
            half=len(text)//2
            await ev(type='conversation.item.input_audio_transcription.delta',delta=text[:half],content_index=0,**I(item_id=it))
            await ev(type='conversation.item.created',previous_item_id=it if P['ids'] else None,item={'id':ot,'role':'assistant','status':'in_progress','content':[]})
            await ev(type='response.created',response={'id':rid,'status':'in_progress'})
            words=tr.split(' ') if lang!='zh' else list(tr)
            sep=' ' if lang!='zh' else ''
            x=(say(tr) if tr else np.zeros(2400,np.float32));i16=(np.clip(x,-1,1)*32767).astype('<i2')
            n=4800;k=max(1,-(-len(i16)//n));wi=0
            for j in range(k):
                want=len(words)*(j+1)//k
                if want>wi: await ev(type='response.audio_transcript.delta',delta=(sep if wi else '')+sep.join(words[wi:want]),**I(item_id=ot,response_id=rid));wi=want
                c=i16[j*n:(j+1)*n];await ev(type='response.audio.delta',delta=base64.b64encode(c.tobytes()).decode(),**I(item_id=ot,response_id=rid))
                await asyncio.sleep(len(c)/24000/P['pace']+(random.random()*P['jit'] if random.random()<0.3 else 0))
            await ev(type='conversation.item.input_audio_transcription.completed',transcript=text,language='zh' if lang!='zh' else 'en',**I(item_id=it))
            await ev(type='response.audio_transcript.done',transcript=tr,**I(item_id=ot,response_id=rid))
            await ev(type='response.audio.done',**I(item_id=ot,response_id=rid))
            await ev(type='response.done',response={'id':rid,'status':'completed','usage':{'input_tokens_details':{'audio_tokens':10},'output_tokens_details':{'audio_tokens':10,'text_tokens':5}}});busy[0]=0
    task=asyncio.create_task(speak())
    def unit(text,end):
        i=P['n'][kind];P['n'][kind]+=1
        if P.get('onlyFinish') and not fin_[0]: turn.append(text);log(kind,'不翻，等说完',text);return
        if kind in P['drop'] or (kind,i) in [tuple(x) for x in P['drop'] if isinstance(x,list)] : log(kind,'drop',text);return
        q.put_nowait((text,end,i,P['late'].get(str(i),P['lag'])))
    try:
        async for msg in w:
            if msg.type!=WSMsgType.TEXT: break
            o=json.loads(msg.data);t=o.get('type')
            if t=='session.update':
                s=o['session'];lang=s['translation']['language'];kind='cust' if lang=='zh' else 'mine';v=vad(P['sil']);log(kind,'config',json.dumps(s,ensure_ascii=False));await ev(type='session.updated',session=s)
            elif t=='input_audio_buffer.append':
                x=np.frombuffer(base64.b64decode(o['audio']),dtype='<i2').astype(np.float32)/32768;total+=len(x)
                if P['dead'] and time.time()-P['t0']>P['dead']: continue
                v.accept_waveform(x)
                while not v.empty():
                    s=v.front;seg=np.array(s.samples,dtype=np.float32);end=(s.start+len(seg))/16000;v.pop()
                    text=await asyncio.get_running_loop().run_in_executor(None,asr,np.concatenate([np.zeros(1600,np.float32),seg,np.zeros(1600,np.float32)]))
                    log(kind,'hear',round(len(seg)/16000,2),text,'音频时间',round(end,2))
                    if not norm(text): continue
                    if P['mode']=='unit': unit(text,end)
                    else: turn.append(text);lastEnd=end
                if turn and P['mode']!='unit' and total/16000-lastEnd>=3.0 and not v.is_speech_detected(): unit(''.join(turn) if lang!='zh' else ' '.join(turn),lastEnd);turn.clear()
                for c in list(P['cut']):
                    if c[0]==kind and time.time()-P['t0']>c[1]: P['cut'].remove(c);log(kind,'cut');alive[0]=False;await w.close(code=1011,message=b'internal');return w
            elif t=='session.finish':
                fin_[0]=True
                if turn: unit(''.join(turn),0);turn.clear()
                async def fin():
                    await asyncio.sleep(1)
                    while not q.empty() or busy[0]: await asyncio.sleep(.1)
                    await ev(type='session.finished');await w.close()
                asyncio.create_task(fin())
    finally:
        alive[0]=False;task.cancel();log(kind,'closed',round(total/16000,1),'秒音频')
    return w
async def chat(req):
    o=await req.json();m=o['model']
    if m=='qwen3-asr-flash':
        d=o['messages'][0]['content'][0]['input_audio']['data'];b=base64.b64decode(d.split(',',1)[1]);wv=wave.open(io.BytesIO(b));x=np.frombuffer(wv.readframes(wv.getnframes()),dtype='<i2').astype(np.float32)/32768
        text=await asyncio.get_running_loop().run_in_executor(None,asr,np.concatenate([np.zeros(1600,np.float32),x,np.zeros(1600,np.float32)]));await asyncio.sleep(P['asrMs']/1000)
        log('B听写',o.get('asr_options'),round(len(x)/16000,2),'秒 峰值',round(float(np.abs(x).max()),2),text)
        return web.json_response({'choices':[{'message':{'content':text,'annotations':[{'language':'zh'}]}}],'usage':{'seconds':len(x)/16000}})
    await asyncio.sleep(P['mtMs']/1000)
    t=o['messages'][-1]['content'];zh=o.get('translation_options',{}).get('target_lang')!='Chinese';r=find(t,zh);out=r[1][1] if r and r[0]>0.3 else 'unknown'
    log('B翻译',t,'→',out);return web.json_response({'choices':[{'message':{'content':out}}],'usage':{'prompt_tokens':10,'completion_tokens':10}})
async def tts(req):
    o=await req.json();await asyncio.sleep(P['ttsMs']/1000)
    if P['tts']!=200: log('B念',P['tts']);return web.json_response({'code':'AccessDenied.Unpurchased','message':'Access to model denied.'},status=P['tts'])
    t=o['input']['text'];k=str(len(LOG))+'.wav';x=(np.clip(say(t),-1,1)*32767).astype('<i2');b=io.BytesIO();w=wave.open(b,'wb');w.setnchannels(1);w.setsampwidth(2);w.setframerate(24000);w.writeframes(x.tobytes());w.close();FILES[k]=b.getvalue();log('B念',o['input']['voice'],o['input']['language_type'],t)
    return web.json_response({'output':{'finish_reason':'stop','audio':{'data':'','url':'http://'+(req.headers['Host'] if req.headers.get('Host','').startswith('10.0.2.2') else 'dashscope-result-bj.oss-cn-beijing.aliyuncs.com')+'/'+k}},'usage':{'characters':len(t)}})
FILES={}
async def oss(req):
    if 'Authorization' in req.headers: return web.Response(status=400)
    return web.Response(body=FILES[req.match_info['k']],content_type='audio/wav')
async def ctl(req): reset(await req.json());return web.json_response({})
async def getlog(req): return web.json_response(LOG)
app=web.Application(client_max_size=1<<28)
app.add_routes([web.get('/api-ws/v1/realtime',ws),web.post('/compatible-mode/v1/chat/completions',chat),web.post('/api/v1/services/aigc/multimodal-generation/generation',tts),web.post('/ctl',ctl),web.get('/log',getlog),web.get(r'/{k:\d+\.wav}',oss)])
if __name__=='__main__':
    asr(say(MINE[0][0],16000))
    c=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);d=os.path.dirname(os.path.abspath(__file__));c.load_cert_chain(d+'/c.pem',d+'/k.pem')
    web.run_app(app,host='127.0.0.1',port=int(sys.argv[1]) if len(sys.argv)>1 else 9443,ssl_context=c,print=lambda *a:print('ready',flush=True),access_log=None)
