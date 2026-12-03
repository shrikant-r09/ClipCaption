import unicodedata as ud
from difflib import SequenceMatcher
import numpy as np
from faster_whisper.tokenizer import Tokenizer
from faster_whisper.audio import pad_or_trim

def key(t):
    return ''.join(c for c in ud.normalize('NFC',t.casefold()) if ud.category(c)[0] in 'LMN') or t

def align_script(text,draft,model,audio,language):
    parts=text.split()
    if not parts or len(parts)>500 or len(text)>8000:
        raise ValueError('Paste 1–500 spoken words, up to 8000 characters.')
    tokenizer=Tokenizer(model.hf_tokenizer,model.model.is_multilingual,task='transcribe',language=language)
    result=[]
    matched=0

    def estimate(items,a,b):
        if not items:return
        tokens=[tokenizer.encode(' '+t) for t in items]
        weights=np.array([max(1,len(key(t))) for t in items])
        times=a+(max(0,b-a)*np.r_[0,weights.cumsum()]/weights.sum())
        if len(items)>1 and (b-a>28 or sum(map(len,tokens))>400):
            i=len(items)//2
            estimate(items[:i],a,times[i])
            estimate(items[i:],times[i],b)
            return
        if len(items)>1 and b-a>=.25 and all(tokens):
            clip=audio[round(a*16000):round(b*16000)]
            mel=model.feature_extractor(clip)
            encoded=model.encode(pad_or_trim(mel))
            path=model.model.align(encoded,tokenizer.sot_sequence,[sum(tokens,[])],min(3000,len(clip)//160))[0]
            first={}
            for token,frame in path.alignments:first.setdefault(token,frame)
            bounds=np.r_[0,np.cumsum(list(map(len,tokens)))]
            if all(i in first for i in bounds):
                times=[min(b,a+first[i]/model.tokens_per_second) for i in bounds]
        for t,start,end in zip(items,times,times[1:]):
            result.append(dict(t=t,a=float(start),b=float(end),review=True))

    matcher=SequenceMatcher(None,[key(w['t']) for w in draft],list(map(key,parts)),autojunk=False)
    for kind,i,j,k,l in matcher.get_opcodes():
        if kind=='equal':
            matched+=l-k
            result.extend(dict(w,t=t) for w,t in zip(draft[i:j],parts[k:l]))
        elif kind=='replace':
            estimate(parts[k:l],draft[i]['a'],draft[j-1]['b'])
        elif kind=='insert':
            estimate(parts[k:l],draft[i-1]['b'] if i else 0,draft[i]['a'] if i<len(draft) else len(audio)/16000)
    return result,matched

