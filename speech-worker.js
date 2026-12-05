import {pipeline,env} from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js'
env.allowLocalModels=false
env.backends.onnx.wasm.numThreads=1
self.onmessage=async({data:{pcm,lang}})=>{
 try{
  let last=0
  const asr=await pipeline('automatic-speech-recognition','onnx-community/whisper-base_timestamped',{
   device:'wasm',dtype:'q8',progress_callback:p=>{
    if(p.status==='progress'&&Date.now()-last>300){
     last=Date.now();postMessage({status:'Loading '+p.file+' · '+Math.round(p.progress||0)+'%'})
    }
   }
  })
  postMessage({status:'Listening and estimating word timings on this device…'})
  const result=await asr(pcm,{language:{English:'en',Hindi:'hi',Hinglish:'hi',Marathi:'mr'}[lang],
   task:'transcribe',return_timestamps:'word',chunk_length_s:25,stride_length_s:4})
  postMessage({chunks:result.chunks})
 }catch(e){postMessage({error:'Browser speech: '+String(e.message||e)})}
}
