# 造语音：中文、英文各一套句子（离线合成），存成 16k/24k 的 PCM
import numpy as np,json,os,sys
from scipy.signal import resample_poly
A=os.environ['ASR']+'/';O=os.path.dirname(os.path.abspath(__file__))+'/wav/';os.makedirs(O,exist_ok=True)
m=A+'vits-melo-tts-zh_en/'
_t=None
def tts():
    global _t
    if _t is None:
        import sherpa_onnx
        c=sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(vits=sherpa_onnx.OfflineTtsVitsModelConfig(model=m+'model.onnx',lexicon=m+'lexicon.txt',tokens=m+'tokens.txt',dict_dir=m+'dict'),num_threads=2),rule_fsts=','.join(m+x for x in ('phone.fst','date.fst','number.fst')))
        _t=sherpa_onnx.OfflineTts(c)
    return _t
import hashlib
def say(text,rate=24000):
    """→ float32 mono, rate"""
    k=O+hashlib.md5(text.encode()).hexdigest()[:12]+'.npy'
    if not os.path.exists(k):
        a=tts().generate(text,sid=0,speed=1.0)
        x=np.array(a.samples,dtype=np.float32);r=a.sample_rate
        from math import gcd
        g=gcd(24000,r);x=resample_poly(x,24000//g,r//g).astype(np.float32)
        p=np.abs(x).max() or 1;x=x/p*0.6
        np.save(k,x)
    x=np.load(k)
    if rate!=24000:
        from math import gcd
        g=gcd(rate,24000);x=resample_poly(x,rate//g,24000//g).astype(np.float32)
    return x
if __name__=='__main__':
    for t in sys.argv[1:]: x=say(t);print(t,len(x)/24000)
