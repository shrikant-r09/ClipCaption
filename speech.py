import os, math, re
import numpy as np
from faster_whisper import WhisperModel
from faster_whisper.vad import get_speech_timestamps, VadOptions

RATE=16000
model=None
loaded=None
codes={'English':'en','Marathi':'mr','Hindi':'hi','Hinglish':'hi'}
names={'en':'English','mr':'Marathi','hi':'Hindi'}
prompts={'mr':'मराठी भाषेतील संभाषण.', 'hi':'हिंदी में बातचीत।'}

def windows(audio):
    # Split near a quiet 80 ms interval to avoid drifting across long passages.
    start=0
    while len(audio)-start>22*RATE:
        lo=start+12*RATE
        blocks=audio[lo:lo+6*RATE].reshape(-1,1280)
        end=lo+int(np.argmin(np.mean(blocks**2,axis=1)))*1280+640
        yield start,end
        start=end
    yield start,len(audio)

def recognize(pcm, options, duration):
    global model,loaded
    audio=np.frombuffer(pcm,np.float32).copy()
    spans=get_speech_timestamps(audio,VadOptions(threshold=.36,min_silence_duration_ms=400,speech_pad_ms=150))
    if not spans: raise ValueError('No speech detected. Check the audio track.')
    requested='turbo' if options.get('quality')=='Turbo' else os.getenv('CC_MODEL','base')
    if loaded!=requested:
        try:
            model=WhisperModel(requested,device='cpu',compute_type='int8',local_files_only=True)
        except Exception as e:
            if requested=='turbo': raise ValueError('Turbo could not load. Run Install-Turbo.cmd online, or choose Local default. '+str(e)) from e
            raise
        loaded=requested
    lang=options.get('lang','Auto')
    chunks=[]
    scores={}
    for a,b in windows(audio):
        parts=[audio[max(a,s['start']):min(b,s['end'])] for s in spans if s['end']>a and s['start']<b]
        if not parts: continue
        speech=np.concatenate(parts)
        code,p,dist=model.detect_language(audio=speech)
        for k,v in dist: scores[k]=scores.get(k,0)+len(speech)*v
        chunks.append((a,b,code,p,len(speech)))
    main=max(scores,key=scores.get)
    words=[]
    sections=[]
    for a,b,code,p,n in chunks:
        use=codes.get(lang,code if p>=.75 and n>=3*RATE else main)
        prompt=prompts.get(use,'')
        if lang=='Hinglish':prompt='हिंदी और English में बातचीत।'
        hints=str(options.get('hints','')).strip()[:120]
        segments,_=model.transcribe(audio[a:b],language=use,task='transcribe',initial_prompt=prompt or None,
            hotwords=hints or None,temperature=0,beam_size=5,word_timestamps=True,
            condition_on_previous_text=False,vad_filter=True,vad_parameters=dict(threshold=.36,min_silence_duration_ms=700))
        segments=list(segments)
        def broken(items):
            text=' '.join(s.text for s in items)
            return not any(c.isalnum() for c in text) or bool(re.search(r'(.{1,20}?)\1{5,}',text))
        retry=broken(segments)
        if retry:
            alt,_=model.transcribe(audio[a:b],language=use,task='transcribe',
                initial_prompt='Marathi bolat aahe.' if use=='mr' else None,
                temperature=0,beam_size=3,word_timestamps=True,condition_on_previous_text=False)
            segments=list(alt)
            if broken(segments): segments=[]
        before=len(words)
        for seg in segments:
            for w in seg.words or []:
                tokens=w.word.split()
                for j,t in enumerate(tokens):
                    start=a/RATE+w.start+j*(w.end-w.start)/len(tokens)
                    end=a/RATE+w.start+(j+1)*(w.end-w.start)/len(tokens)
                    review=(retry or w.probability<.65 or end-start<.06 or end-start>1.25 or len(tokens)>1
                        or seg.compression_ratio>2.4 or seg.avg_logprob< -1 or bool(words and words[-1]['t']==t))
                    words.append(dict(t=t,a=round(start,3),b=round(min(end,b/RATE,duration),3),p=round(float(w.probability),3),review=bool(review)))
        sections.append(dict(start=round(a/RATE,2),detected=names.get(code,code),score=round(p*100),used=names.get(use,use),count=len(words)-before))
    matched=None
    if options.get('script'):
        from script_align import align_script
        words,matched=align_script(options['script'],words,model,audio,codes.get(lang,main))
    if not words:raise ValueError('No words recognized. Try another language or model.')
    limit=math.floor(duration*1000)
    if len(words)*34>limit:raise ValueError('Unreliable alignment. Try a different model.')
    for i in reversed(range(len(words))):
        w=words[i]
        end=max((i+1)*34,min(limit,round(w['b']*1000)))
        start=max(i*34,min(end-34,round(w['a']*1000)))
        w['review'] |= start/1000!=w['a'] or end/1000!=w['b']
        w.update(review=bool(w['review']),a=start/1000,b=end/1000)
        limit=start
    return dict(words=words,matched=matched,total=len(words),language=names.get(main,main),score=round(100*scores[main]/sum(scores.values())),sections=sections,model=os.path.basename(loaded))

