type Chunk={text:string,timestamp:[number|null,number|null]}
type Timed={t:string,a:number,b:number,review:boolean}
const key=(s:string)=>s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu,'')||s

export function synchronize(chunks:Chunk[],script:string,duration:number){
 const draft:Timed[]=[]
 chunks.forEach(({text,timestamp:[start,end]},i)=>{
  const parts=text.trim().split(/\s+/).filter(Boolean)
  const a=start??draft.at(-1)?.b??0,b=end??chunks[i+1]?.timestamp[0]??duration
  parts.forEach((t,j)=>draft.push({t,a:a+(b-a)*j/parts.length,b:a+(b-a)*(j+1)/parts.length,
   review:start==null||end==null||parts.length>1||b-a>1.25||b-a<.06||draft.at(-1)?.t===t}))
 })
 if(!draft.length)throw Error('No words detected. Check the audio and language.')
 let words=draft,matched:number|null=null
 if(script.trim()){
  const tokens=script.trim().split(/\s+/)
  if(tokens.length>500)throw Error('Use up to 500 words.')
  const left=tokens.map(key),right=draft.map(w=>key(w.t))
  const dp=Array.from({length:left.length+1},()=>new Uint16Array(right.length+1))
  for(let i=left.length-1;i>=0;i--)for(let j=right.length-1;j>=0;j--)
   dp[i][j]=left[i]===right[j]?1+dp[i+1][j+1]:Math.max(dp[i+1][j],dp[i][j+1])
  matched=dp[0][0];words=[]
  let i=0,j=0,prev=0
  function gap(stop:number,next:number){
   const count=stop-words.length
   if(!count)return
   const a=next>prev?draft[prev].a:words.at(-1)?.b??0
   const b=next>prev?draft[next-1].b:draft[next]?.a??duration
   for(let k=0;k<count;k++){
    const v=next-prev===count?draft[prev+k]:{a:a+(b-a)*k/count,b:a+(b-a)*(k+1)/count}
    words.push({...v,t:tokens[words.length],review:true})
   }
  }
  while(i<left.length&&j<right.length){
   if(left[i]===right[j]){
    gap(i,j);words.push({...draft[j],t:tokens[i]});i++;prev=++j
   }else if(dp[i+1][j]>=dp[i][j+1])i++
   else j++
  }
  gap(tokens.length,draft.length)
 }
 let end=Math.floor(duration*1000)
 if(words.length*34>end)throw Error('Too many words for this clip.')
 for(let i=words.length-1;i>=0;i--){
  const w=words[i],b=Math.max((i+1)*34,Math.min(end,Math.round(w.b*1000)))
  end=Math.max(i*34,Math.min(b-34,Math.round(w.a*1000)))
  w.review ||= Math.abs(end/1000-w.a)>.002||Math.abs(b/1000-w.b)>.002
  w.a=end/1000;w.b=b/1000
 }
 return {words,matched,total:words.length,model:'Browser Whisper Base',sections:[]}
}

export async function browserSpeech(file:File,lang:string,script:string,duration:number,status:(s:string)=>void){
 if(file.size>500e6)throw Error('Browser speech supports clips up to 500 MB. Use Windows for larger clips.')
 if(script.trim().split(/\s+/).length>500)throw Error('Use up to 500 words.')
 status('Reading audio on this device…')
 const context=new OfflineAudioContext(1,1,16000)
 const audio=await context.decodeAudioData(await file.arrayBuffer()).catch(()=>{throw Error('Cannot decode audio. Try an MP4 with AAC audio.')})
 const pcm=new Float32Array(Math.min(audio.length,Math.ceil(duration*16000)))
 for(let c=0;c<audio.numberOfChannels;c++){
  const channel=audio.getChannelData(c)
  for(let i=0;i<pcm.length;i++)pcm[i]+=channel[i]/audio.numberOfChannels
 }
 if(!pcm.some(x=>Math.abs(x)>.001))throw Error('Audio is silent or too quiet.')
 const worker=new Worker('/speech-worker.js',{type:'module'})
 let timer=0
 try{
  const chunks=await new Promise<Chunk[]>((resolve,reject)=>{
   timer=window.setTimeout(()=>reject(Error('Speech processing timed out. Try a shorter clip.')),600000)
   worker.onerror=()=>reject(Error('Speech engine failed to load. Check your connection and use current Chrome or Edge.'))
   worker.onmessage=({data})=>{
    if(data.error)reject(Error(data.error))
    else if(data.status)status(data.status)
    else resolve(data.chunks||[])
   }
   status('Loading browser speech engine…')
   worker.postMessage({pcm,lang},[pcm.buffer])
  })
  return synchronize(chunks,script,duration)
 }finally{clearTimeout(timer);worker.terminate()}
}
