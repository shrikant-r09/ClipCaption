import {remember,recall,forget,prune} from './video-cache'
import {browserSpeech} from './browser-speech'
declare const STATIC_PREVIEW: boolean
const previewOnly = typeof STATIC_PREVIEW !== "undefined" && STATIC_PREVIEW
type SpeechReport = {language:string; score:number; model:string; matched:number|null; total:number; sections:{start:number; detected:string; score:number; used:string; count:number}[]}
import React from 'react'
import {createRoot} from 'react-dom/client'
type Word={t:string,a:number,b:number,p?:number,review?:boolean,focus?:boolean}
let words:Word[]=[], file:File, url='', selected=-1, style='Outlined', lang='Auto',quality='Local default',hints='',script='',paste=false,report:SpeechReport|null=null,color='#baff72',size=76,pos=72,busy='',error='',duration=0
const root=createRoot(document.getElementById('root')!)
const video=()=>document.querySelector('video')!
const art=document.createElement('canvas')
art.width=1080;art.height=1920
const ctx=art.getContext('2d')!
const presets=[
 // name, display, supporting, accent, treatment
 ['Plain','Segoe UI','Segoe UI','#ffffff','Bar'],
 ['Outlined','Segoe UI','Segoe UI','#ffffff','Outline'],
 ['Karaoke','Segoe UI','Segoe UI','#baff72','Outline'],
 ['Editorial','Playfair Display','Montserrat','#ffdc99','Underline'],
 ['Modern','Poppins','Lato','#91e6ff','Pill'],
 ['Minimal','Roboto','Lora','#ffffff','Bar'],
 ['Punch','Anton','Work Sans','#ffea43','Outline'],
 ['Poster','Bebas Neue','Open Sans','#ff996e','Block'],
 ['Vintage','Fraunces','Mulish','#ffe0ad','Cocoa'],
 ['Travel','Josefin Sans','PT Serif','#93ffda','Underline'],
 ['Playful','Pacifico','Montserrat','#ffb2e5','Glow'],
 ['Signature','Sacramento','Alice','#ffd9fa','Bar'],
 ['Neon','Impact','Arial','#60fff2','Glow'],
 ['Typewriter','Consolas','Georgia','#ffe992','Block']
]
const substitutes:Record<string,string>={
 'Playfair Display':'Georgia',Montserrat:'Arial',Poppins:'Segoe UI',Lato:'Calibri',Roboto:'Arial',Lora:'Cambria',
 Anton:'Impact','Work Sans':'Calibri','Bebas Neue':'Impact','Open Sans':'Segoe UI',Fraunces:'Georgia',Mulish:'Trebuchet MS',
 'Josefin Sans':'Trebuchet MS','PT Serif':'Cambria',Pacifico:'Segoe Script',Sacramento:'Segoe Script',Alice:'Georgia'
}
const fonts=[...new Set([...Object.keys(substitutes),...Object.values(substitutes),'Consolas','Nirmala UI','Arial Black','Verdana'])]
const ready=new Set<string>()
let display='Segoe UI',bodyFont='Segoe UI',effect='Outline',mode='Picked word',reveal=true,motion='Rise',limit=4
function family(f:string){return ready.has(f)?f:substitutes[f]||f}
function font(f:string,hero:boolean,px=size){
 const n=family(f),weight=['Anton','Bebas Neue','Impact','Pacifico','Alice'].includes(n)?400:style=='Plain'?500:hero?800:700
 return weight+' '+Math.round(px*(hero&&display!==bodyFont?(n=='Sacramento'?1.42:1.14):1))+'px "'+n+'","Nirmala UI",sans-serif'
}
function preset(p:string[]){
 ;[style,display,bodyFont,color,effect]=p
 if(style==='Karaoke')mode='Follow speech'
 if(mode==='Picked word'&&color==='#ffffff')color='#baff72'
 update()
}
async function loadPair(){
 await run('Loading selected fonts…',async()=>{
 for(const f of new Set([display,bodyFont])){
  if(!substitutes[f]||ready.has(f))continue
  const weight=['Anton','Bebas Neue','Pacifico','Sacramento','Alice'].includes(f)?400:700
  const link=document.createElement('link');link.rel='stylesheet';link.referrerPolicy='no-referrer'
  link.href='https://fonts.googleapis.com/css2?family='+encodeURIComponent(f)+':wght@'+weight+'&display=block'
  try{
   await Promise.race([new Promise<void>((resolve,reject)=>{
    link.onerror=reject
    link.onload=async()=>{
     try{
      const faces=Array.from(document.fonts).filter(face=>face.family.replace(/["']/g,'')===f)
      if(!faces.length)throw Error()
      await Promise.all(faces.map(face=>face.load()));resolve()
     }catch(e){reject(e)}
    }
    document.head.append(link)
   }),new Promise((_,no)=>setTimeout(()=>no(Error()),20000))])
   ready.add(f)
  }catch{link.remove();throw Error(f+' unavailable. Using '+family(f)+'.')}
 }
 })
}
function slot(w:Word){
 return Math.min(890,Math.max(...[false,true].map(h=>{
   ctx.font=font(h?display:bodyFont,h)
   const m=ctx.measureText(w.t)
   return Math.max(m.width,m.actualBoundingBoxLeft+m.actualBoundingBoxRight)
 }))+size*.18)
}
function groups(){
 const result:Word[][]=[]
 let g:Word[]=[],width=0
 for(const w of words){
   const n=slot(w)
   if(!g.length||(mode==='Picked word'&&w.focus&&g.some(v=>v.focus))||g.length>=limit||width+n>890||w.a-g.at(-1)!.b>.35||/[.!?।]$/.test(g.at(-1)!.t)){
     result.push(g=[]);width=0
   }
   g.push(w);width+=n+size*.23
 }
 return result
}
function scene(gs:Word[][],t:number){
 const g=gs.find(g=>g[0].a<=t&&t<g.at(-1)!.b)
 const active=g?.find(w=>w.a<=t&&t<w.b)
 const steps=(g||[]).map(w=>{
   const start=reveal?w.a:g![0].a,end=reveal?w.b:g!.at(-1)!.b
   if(t<start)return -1
   const first=Math.ceil(start*30),n=Math.min(6,Math.ceil(end*30)-first)
   return motion==='None'||n<3?1:Math.min(1,(Math.round(t*30)-first+1)/n)
 })
 return {g,active,steps,key:g?steps.join(',')+'/'+gs.indexOf(g)+'/'+(mode==='Follow speech'?words.indexOf(active!):-1):'-'}
}
function draw({g,active,steps}:ReturnType<typeof scene>){
 ctx.clearRect(0,0,1080,1920)
 if(!g)return
 const gap=size*.23,y=pos*19.2
 const widths=g.map(slot),width=widths.reduce((a,b)=>a+b)+gap*(g.length-1)
 let x=(1080-width)/2
 const box=(left:number,w:number,fill:string,r:number)=>{
  ctx.beginPath();ctx.roundRect(left,y-size,w,size*2,r);ctx.fillStyle=fill;ctx.fill()
 }
 const panel=['Bar','Cocoa','Underline'].includes(effect)
 const shown=steps.filter(v=>v>=0).length
 if(panel&&shown)box(x-25,widths.slice(0,shown).reduce((a,b)=>a+b,0)+gap*(shown-1)+50,effect=='Cocoa'?'#49251ff2':'#10121bef',effect=='Cocoa'?size:16)
 ctx.textBaseline='alphabetic';ctx.lineJoin='round';ctx.textAlign='center'
 g.forEach((w,i)=>{
   const u=steps[i]
   if(u<0)return
   const hero=mode==='Picked word'?!!w.focus:mode==='Follow speech'?w===active:i===0
   const rest=(1-u)**3,center=x+widths[i]/2
   ctx.save();ctx.globalAlpha=1-rest
   const scale=motion==='Pop'?1-.32*rest+.055*Math.sin(Math.PI*u):1
   ctx.translate(center,y+(motion==='Rise'?size*.44*rest:0))
   ctx.scale(scale,scale);ctx.translate(-center,-y)
   const badge=hero&&['Pill','Block'].includes(effect)
   if(badge)box(x-gap*.42,widths[i]+gap*.84,color,effect=='Pill'?size*.6:5)
   ctx.save()
   ctx.font=font(hero?display:bodyFont,hero)
   const m=ctx.measureText(w.t),ink=m.actualBoundingBoxLeft+m.actualBoundingBoxRight
   ctx.translate(x+widths[i]/2,y)
   ctx.scale(Math.min(1,(widths[i]-size*.16)/Math.max(1,ink)),Math.min(1,size*1.4/Math.max(1,m.actualBoundingBoxAscent+m.actualBoundingBoxDescent)))
   const cx=(m.actualBoundingBoxLeft-m.actualBoundingBoxRight)/2,cy=(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2
   if(!panel&&!badge){
    ctx.strokeStyle='#101019';ctx.lineWidth=size*.14
    if(hero&&effect=='Glow'){ctx.shadowColor=color;ctx.shadowBlur=size*.46*art.width/1080}
    ctx.strokeText(w.t,cx,cy);ctx.shadowBlur=0
   }
   const rgb=color.slice(1).match(/../g)!.map(v=>parseInt(v,16))
   ctx.fillStyle=badge?(rgb[0]*.299+rgb[1]*.587+rgb[2]*.114>145?'#101019':'white'):hero?color:'white'
   ctx.fillText(w.t,cx,cy);ctx.restore()
   if(hero&&effect=='Underline'){ctx.fillStyle=color;ctx.fillRect(x,y+size*.78,widths[i],size*.055)}
   ctx.restore();x+=widths[i]+gap
 })
}

const stripY=()=>Math.max(0,Math.min(1440,2*Math.round((pos*19.2-240)/2)))
async function frames(){
 const density=original&&highRes?2:1
 art.width=1080*density;art.height=1920*density;ctx.setTransform(density,0,0,density,0,0)
 try{
 const strip=document.createElement('canvas');strip.width=1080*density;strip.height=480*density
 const c=strip.getContext('2d')!
 let bytes=0
 const gs=groups(), out:[number,string][]=[]
 let last=''
 for(let i=0;i<Math.ceil(duration*30);i++){
   const s=scene(gs,i/30)
   if(s.key!==last){draw(s);c.clearRect(0,0,strip.width,strip.height);c.drawImage(art,0,-stripY()*density)
     const png=strip.toDataURL().split(',')[1]
     bytes+=png.length+32
     if(bytes>349e6)throw Error('Animation too large. Try a shorter clip or choose None.')
     out.push([0,png]);last=s.key
     if(out.length%12===0)await new Promise(r=>setTimeout(r,0))
   }
   out.at(-1)![0]++
 }
 return out
 }finally{art.width=1080;art.height=1920;last=''}
}
function srt(){
 const stamp=(t:number)=>new Date(Math.round(t*1000)).toISOString().slice(11,23).replace('.',',')
 return groups().map((g,i)=>[i+1,stamp(g[0].a)+' --> '+stamp(g.at(-1)!.b),g.map(w=>w.t).join(' ')].join('\n')).join('\n\n')+'\n'
}
function save(data:BlobPart,ext:string){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data]))
 a.download=file.name.replace(/\.[^.]+$/,'')+'-captions.'+ext;a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
async function post(path:string,options:object,source=file){
 if(previewOnly) throw Error("This preview requires a browser-playable clip. Try an H.264 MP4 with AAC audio.")
 const r=await fetch('/'+path,{method:'POST',body:new Blob([JSON.stringify({duration,...options}),'\n',source])})
 if(r.status===403)throw Error('Restart the editor server with Start.cmd to enable the new export options.')
 if(!r.ok)throw Error(await r.text())
 return r
}
let processing=false
async function run(label:string,fn:()=>Promise<void>,speech=false){
 processing=speech
 video()?.pause();busy=label;error='';update()
 try{await fn()}catch(e){error=String(e)}
 finally{processing=false;busy='';update()}
}
const replace=()=>!words.length||confirm('Replace the current transcript? Save words first to keep your edits.')
let original=true,aspect=9/16,previewInfo='',proxy=false
let cached:{key:string,blob:Blob}|null=null,highRes=true
async function fingerprint(f:File){
 const hashes:string[]=[]
 for(let i=0;i<f.size;i+=16e6){
  const bytes=await f.slice(i,i+16e6).arrayBuffer()
  hashes.push(Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).join('.'))
 }
 return hashes.join('/')
}
async function playable(blob:Blob,timeout:number){
 const src=URL.createObjectURL(blob),v=document.createElement('video')
 v.muted=true;v.preload='auto'
 let timer
 try{
  await new Promise((resolve,reject)=>{
   timer=setTimeout(()=>reject(Error('Preview timed out')),timeout)
   v.onloadeddata=()=>v.videoWidth&&Number.isFinite(v.duration)&&v.duration>0?resolve(null):reject(Error('Video track unavailable'))
   v.onerror=()=>reject(Error('Unsupported video codec'))
   v.src=src
  })
  return {src,d:v.duration,w:v.videoWidth,h:v.videoHeight}
 }catch(e){URL.revokeObjectURL(src);throw e}
 finally{clearTimeout(timer);v.onloadeddata=null;v.onerror=null;v.removeAttribute('src');v.load()}
}
async function openFile(f:File,light=false){
 if(!light&&dirty()&&!confirm('Start a new project and discard unsaved changes?'))return
 await run('Checking direct playback…',async()=>{
   if(f.size>2e9)throw Error('Choose a video under 2 GB.')
   const start=performance.now()
   let info=light?null:await playable(f,3500).catch(()=>null)
   const converted=!info;let reused=false
   if(!info){
     busy='Building a lightweight playback copy locally. Export will use your original…';update()
     const key=await fingerprint(f)
     reused=cached?.key===key
     const blob=reused?cached!.blob:await(await post('preview',{duration:90},f)).blob()
     info=await playable(blob,15000)
     cached={key,blob}
   }
   if(info.d>90.1){URL.revokeObjectURL(info.src);throw Error('Choose a video up to 90 seconds.')}
   if(!light){
     duration=Math.min(90,info.d);aspect=info.w/info.h;highRes=converted||Math.min(info.w/1080,info.h/1920)>1
     title=f.name.slice(0,100);projectId='';saved='';revision=0;words=[];selected=-1;lang='Auto';report=null;hints=''
   }
   URL.revokeObjectURL(url);url=info.src;file=f;proxy=converted
   previewInfo=(reused?'Cached preview':proxy?'Lightweight preview':'Direct playback · '+info.w+' × '+info.h)+' · ready in '+((performance.now()-start)/1000).toFixed(2)+' s'
 })
}
function choose(i:number){
 selected=i;video().pause()
 if(words[i])video().currentTime=Math.ceil(30*words[i].a)/30+.00001
 update()
}
function invalid(){
 return words.findIndex((w,i)=>!w.t.trim()||/\s/.test(w.t)||!Number.isFinite(w.a)||!Number.isFinite(w.b)||w.a<(words[i-1]?.b??0)||w.b>duration+.001||Math.ceil(w.a*30)>=Math.ceil(w.b*30))
}
function picker(accept:string,fn:(f:File)=>void){
 const el=document.createElement('input');el.type='file';el.accept=accept;el.onchange=()=>el.files?.length&&fn(el.files[0]);el.click()
}
let gs:Word[][]=[],last='',prev=-1
function tick(){
 requestAnimationFrame(tick)
 const v=video();if(!v)return
 const t=v.currentTime,s=scene(gs,Math.floor(t*30+.0001)/30)
 if(last!==s.key){
   draw(s);const c=document.querySelector('canvas')!.getContext('2d')!
   c.clearRect(0,0,1080,1920);c.drawImage(art,0,0,1080,1920);last=s.key
 }
 const idx=words.indexOf(s.active!)
 if(prev!==idx||!document.querySelector('.live')&&idx>=0){
  document.querySelector('.live')?.classList.remove('live')
  const el=document.getElementById('word'+idx);el?.classList.add('live')
  if(!v.paused)el?.scrollIntoView({block:'nearest'})
  prev=idx
 }
 document.getElementById('clock')!.textContent=t.toFixed(2)+' / '+duration.toFixed(2)+' s'
 ;(document.getElementById('seek') as HTMLInputElement).value=String(t)
 document.getElementById('play')!.textContent=v.paused?'▶ Play':'Ⅱ Pause'
}
let keepVideo=localStorage.getItem('keepVideo')!=='off'
function cacheChoice(){
 return <label><input style={{width:'auto'}} type="checkbox" checked={keepVideo} onChange={e=>{keepVideo=e.target.checked;localStorage.setItem('keepVideo',keepVideo?'on':'off');update()}}/> Keep video in this browser when opening or saving. Turn off on shared devices.</label>
}
async function keep(row:any){
 try{if(keepVideo)await remember(row,file);else await forget(row)}
 catch{error='Cloud project is available, but browser storage failed. Keep your original for relinking.'}
}
if(previewOnly){
 const clean=()=>{void prune().catch(()=>{});if(page==='projects')update()}
 window.addEventListener('focus',clean);setInterval(clean,3600000)
 void prune().catch(()=>{})
}
type Card={owner:string,fingerprint?:string,id:string,title:string,expires:number,rev:number}
let page='home',account=JSON.parse(sessionStorage.getItem('cc-account')||'null'),cards:Card[]=[]
let projectId='',revision=0,title='',saved='',returnEditor=false
const policy=previewOnly?'Cloud projects store your script, captions and settings. Continue editing uses a video copy in this browser profile. Keep the original for other devices or if browser storage clears. Cached copies expire locally and are cleaned up when the site runs. Delete finished projects. Projects expire after 30 days without opening or saving.':'Finished editing? Export your work and delete the project to free space. After 30 days without opening or saving, the system removes the project and its stored video copy. If the app is off, cleanup runs at next launch. Originals and downloads stay untouched.'
function state(){
 return {title,filename:file?.name,words,style,lang,quality,hints,script,paste,color,size,pos,display,bodyFont,effect,mode,reveal,motion,limit,original}
}
const dirty=()=>!!file&&JSON.stringify(state())!==saved
window.addEventListener('beforeunload',e=>{if(dirty()){e.preventDefault();e.returnValue=true}})
const endpoint='https://bvwlrfwxtyomryddqsaf.supabase.co'
const publishable='sb_publishable_SOODIHy_YY74jVUI-Y8uIA_gVsKO2Uc'
if(previewOnly&&location.hash){
 const fragment=new URLSearchParams(location.hash.slice(1))
 if(fragment.has('access_token')||fragment.has('error')){
  history.replaceState(null,'',location.pathname)
  page='login';error=fragment.has('error')?'Confirmation link expired or invalid.':'Email confirmed. Log in to continue.'
 }
}
function profileFields(){
 return <><label>Name<input required name="full_name" maxLength={80} autoComplete="name" defaultValue={account?.full_name||''}/></label>
 <label>Nickname (optional)<input name="nickname" maxLength={40} autoComplete="nickname" defaultValue={account?.nickname||''}/></label></>
}
function profile(q:any){
 const tidy=(v:unknown,n:number)=>typeof v==='string'&&!v.includes('@')?v.trim().slice(0,n):''
 return {full_name:tidy(q?.full_name,80),nickname:tidy(q?.nickname,40)}
}
async function cloud(action:string,q:any,media?:File){
 async function api(path:string,method:string,body?:unknown){
  const headers:Record<string,string>={apikey:publishable,'Content-Type':'application/json'}
  if(account) headers.Authorization='Bearer '+account.token
  if(path.startsWith('/rest'))headers.Prefer='return=representation'
  const r=await fetch(endpoint+path,{method,headers,body:JSON.stringify(body)})
  const text=await r.text(),data=text?JSON.parse(text):{}
  if(!r.ok){
   if(r.status===401){account=null;sessionStorage.removeItem('cc-account')}
   throw Error(data.msg||data.message||data.error_description||'Supabase request failed')
  }
  return data
 }
 const info=profile(q)
 if((action==='signup'||action==='profile')&&(!info.full_name||q.nickname?.includes('@')))throw Error('Enter a name. Do not use an email address in either profile field.')
 if(action==='profile'||action==='me'){
  const user=action==='me'?await api('/auth/v1/user','GET'):await api('/auth/v1/user','PUT',{data:info})
  Object.assign(account,profile(user.user_metadata))
  sessionStorage.setItem('cc-account',JSON.stringify(account))
  return Response.json({})
 }
 if(action==='signup'||action==='login'){
  const path=action==='signup'?'signup?redirect_to='+encodeURIComponent(location.origin):'token?grant_type=password'
  const a=await api('/auth/v1/'+path,'POST',{email:q.name.trim(),password:q.password,data:action==='signup'?info:undefined})
  if(!a.access_token){page='login';throw Error('Check your email for a confirmation link, then log in.')}
  return Response.json({...profile(a.user.user_metadata),token:a.access_token})
 }
 if(action==='logout'){
  await api('/auth/v1/logout?scope=local','POST')
  return Response.json({})
 }
 if(action==='manage')return Response.json(await api('/rest/v1/rpc/manage_caption_accounts','POST',q))
 const table='/rest/v1/caption_projects'
 if(action==='list'){
  const rows=await api(table+'?select=id,owner,title,touched,rev,fingerprint&order=touched.desc','GET')
  return Response.json(rows.map((c:any)=>({...c,expires:Date.parse(c.touched)/1000+30*86400})))
 }
 const row=table+'?id=eq.'+encodeURIComponent(q.id)+'&rev=eq.'+q.rev
 let rows
 if(action==='open')rows=await api(row,'PATCH',{touched:new Date().toISOString()})
 else if(action==='delete')rows=await api(row,'DELETE')
 else if(action==='save'){
  const data={state:q.state,title:q.state.title}
  rows=media?await api(table,'POST',{...data,fingerprint:await fingerprint(media)}):await api(row,'PATCH',data)
 }else throw Error('Unknown project action')
 if(!rows.length)throw Error('Project expired or changed. Reload My projects or save a copy.')
 return Response.json(rows[0])
}
async function request(action:string,data:object={},media?:File){
 if(previewOnly)return cloud(action,data,media)
 const r=await fetch('/workspace/'+action,{method:'POST',headers:{Authorization:account?.token||''},body:new Blob([JSON.stringify(data)+'\n',...(media?[media]:[])])})
 if(!r.ok){
  if(r.status===401){account=null;sessionStorage.removeItem('cc-account')}
  throw Error(r.status===403?'Restart Start.cmd to enable local accounts.':await r.text())
 }
 return r
}
let role='',filter='',people:{email:string,role:string,paused:boolean,verified:boolean}[]=[]
async function manage(op:string,target=''){
 return (await cloud('manage',{op,target})).json()
}
async function directory(){
 people=[];role=await manage('role')
 people=await manage('list',filter);page='users'
}
function changeUser(op:string,email:string){
 if(confirm(op+' access for '+email+'?'))run('Updating permissions…',async()=>{
 await manage(op,email);await directory()
 })
}
async function dashboard(){
 if(previewOnly){
  await cloud('me',{});if(!account.full_name){page='profile';return}
  role=await manage('role')
  if(role==='paused'){page='home';throw Error('Cloud project access is suspended. Contact the owner.')}
 }
 cards=await(await request('list')).json();page='projects'
}
function navigate(next:string){
 if(next==='editor')returnEditor=false;error='';page=next;update();window.scrollTo(0,0)
}
function projects(){
 if(!account)return navigate('login')
 run('Loading projects…',dashboard)
}
function leave(target=account?'?projects':''){
 if(dirty()&&!confirm('Leave without saving your latest changes?'))return
 saved=JSON.stringify(state());location.replace(location.pathname+target)
}
async function persist(copy=false){
 if(!account){returnEditor=true;navigate('login');return}
 await run('Saving project…',async()=>{
   const data=state()
   const result=await(await request('save',{id:copy?'':projectId,rev:copy?0:revision,state:data},copy||!projectId?file:undefined)).json()
   projectId=result.id;revision=result.rev;saved=JSON.stringify(data);if(previewOnly)await keep(result)
 })
}
async function reopen(card:Card,clip?:File){

 await run('Opening saved project…',async()=>{
  if(previewOnly&&!clip){
    clip=await recall(card).catch(()=>undefined)
    if(!clip)throw Error('No video copy in this browser. Click Relink video on this project and select the original once.')
  }
  if(clip&&await fingerprint(clip)!==card.fingerprint)throw Error('Choose the original video used for this project.')
  const row=await(await request('open',card)).json();const {state:s,rev}=row
  const blob=clip??await(await request('video',card)).blob()
  await openFile(new File([blob],s.filename))
  if(error)throw Error(error)
  ;({title,words,style,lang,quality,hints,script,paste,color,size,pos,display,bodyFont,effect,mode,reveal,motion,limit,original}=s)
  projectId=card.id;revision=rev;selected=words.length?0:-1;saved=JSON.stringify(state());page='editor';if(previewOnly)await keep(row)
 })
}
function pages(){
 const auth=page==='login'||page==='signup',signup=page==='signup'
 root.render(<fieldset disabled={!!busy}><SideNav key={page}/><header><strong><svg className="cc-brand" viewBox="100 82 920 156" role="img" aria-label="ClipCaption.sn"><use href="#cc-logo"/></svg></strong>{!previewOnly&&<small>LOCAL STUDIO</small>}
 <button className="push" onClick={()=>navigate(returnEditor?'editor':'home')}>{returnEditor?'Back to editor':'Home'}</button>
 {!returnEditor&&(account?<><button onClick={projects}>My projects</button><button onClick={()=>run('Signing out…',async()=>{await request('logout');sessionStorage.removeItem('cc-account');location.replace(location.pathname)})}>Log out</button></>:<><button onClick={()=>navigate('login')}>Log in</button><button onClick={()=>navigate('signup')}>Sign up</button></>)}</header>
 {(busy||error)&&<p role="status" className={error?'error':''}>{busy||error}</p>}
 {page==='home'&&<><div className="hero"><div><small>CAPTION EDITOR / REELS + SHORTS</small><h1>Every word.<br/><em>Your emphasis.</em></h1>
 <p>{previewOnly?'Turn English, Hindi or Hinglish speech into timed captions for Reels and Shorts. Edit every word here and download subtitles, or use the Windows studio to export MP4.':'Turn speech or a script into animated captions. Pick the words that stand out and export at your original resolution.'}</p>
 <div className="row"><button className="primary" onClick={()=>navigate('editor')}>Start a project →</button>{<button onClick={projects}>My projects</button>}</div></div>
 <div className="poster"><small>01 / WORD HIGHLIGHT</small><div>Make it<br/><i>yours.</i></div><small><svg viewBox="0 0 180 40" aria-hidden="true">{Array.from({length:45},(_,i)=>{const h=4+32*Math.abs(Math.sin(i*.31)*Math.cos(i*1.7));return <rect key={i} x={4*i} y={20-h/2} width="2" height={h} rx="1" fill="currentColor"/>})}</svg>00:04</small></div></div>
 <LandingDetails/></>}
 {auth&&<form className="auth" key={page} onSubmit={e=>{e.preventDefault();const fields=new FormData(e.currentTarget)
 run('Checking account…',async()=>{
 account=await(await request(page,Object.fromEntries(fields))).json()
 sessionStorage.setItem('cc-account',JSON.stringify(account))
 if(previewOnly&&!account.full_name){page='profile';return}
 if(returnEditor){returnEditor=false;page='editor'}else await dashboard()
 })}}><small>{previewOnly?'CLOUD ACCOUNT':'ON THIS COMPUTER'}</small><h1>{signup?'Create an account':'Welcome back'}</h1>
 {previewOnly&&signup&&profileFields()}
 <label>{previewOnly?'Email':'Username'}<input type={previewOnly?'email':'text'} name="name" required minLength={3} maxLength={previewOnly?254:32} autoComplete="username"/></label>
 <label>Password<input name="password" type="password" required minLength={10} maxLength={128} autoComplete={signup?'new-password':'current-password'}/></label>
 {previewOnly?<p>Use at least 10 characters. Email confirmation is currently limited to approved team addresses. Windows accounts are separate.</p>:<p>Use letters, numbers, underscores or hyphens for your username. Choose a unique password of at least 10 characters. Local accounts have no password recovery.</p>}
 <button className="primary wide">{signup?'Sign up':'Log in'}</button><button type="button" className="wide" onClick={()=>navigate(signup?'login':'signup')}>{signup?'Already registered? Log in':'Create an account'}</button></form>}
 {page==='profile'&&account&&<form className="auth" onSubmit={e=>{
 e.preventDefault();const data=Object.fromEntries(new FormData(e.currentTarget))
 run('Saving profile...',async()=>{await cloud('profile',data)
 if(returnEditor){returnEditor=false;page='editor'}else await dashboard()})
 }}><h1>Your profile</h1><p>Your dashboard shows your nickname if provided, otherwise your name.</p>{profileFields()}<button className="primary wide">Save profile</button></form>}
 {page==='users'&&account&&<><h1>Manage users</h1>
 <p>Search registered email addresses. Up to 100 matches appear at a time. Only verified, active users can become admins. Pausing blocks cloud projects and admin access. The 30-day expiry still applies.</p>
 <form className="row" onSubmit={e=>{e.preventDefault();run('Searching…',directory)}}>
 <input aria-label="Search accounts" placeholder="Email or part of an address" value={filter} onChange={e=>{filter=e.target.value;update()}}/><button>Search</button></form>
 {!people.length&&<p>No matching accounts.</p>}
 <div className="cards">{people.map(u=><section key={u.email}><small>{u.role.toUpperCase()} · {u.paused?'PAUSED':u.verified?'VERIFIED':'UNVERIFIED'}</small><h2>{u.email}</h2>
 {u.role!=='owner'&&(role==='owner'||u.role==='user')&&<div className="row">
 {role==='owner'&&<button disabled={u.role!=='admin'&&(!u.verified||u.paused)} onClick={()=>changeUser(u.role==='admin'?'revoke':'grant',u.email)}>{u.role==='admin'?'Remove admin':'Make admin'}</button>}
 <button onClick={()=>changeUser(u.paused?'restore':'pause',u.email)}>{u.paused?'Restore access':'Pause access'}</button></div>}</section>)}</div></>}
 {page==='projects'&&account&&['owner','admin'].includes(role)&&<button onClick={()=>run('Loading users…',directory)}>Manage users · {role}</button>}
 {page==='projects'&&account&&<><div className="row"><h1>My projects · {previewOnly?(account.nickname||account.full_name||'Creator'):account.name}</h1>{previewOnly&&<button onClick={()=>navigate('profile')}>Edit profile</button>}<button className="primary push" onClick={()=>navigate('editor')}>＋ New project</button></div>
 <p className="policy">{policy}</p>{previewOnly&&cacheChoice()}{!cards.length&&<p>No saved projects yet. Open a video and choose Save project.</p>}
 <div className="cards">{cards.filter(c=>c.expires*1000>Date.now()).map(c=><section key={c.id}><small>{previewOnly?'CLOUD PROJECT':'LOCAL PROJECT'}</small><h2>{c.title}</h2><p>Expires {new Date(c.expires*1000).toLocaleString()}</p><div className="row"><button onClick={()=>reopen(c)}>Continue editing</button>{previewOnly&&<button onClick={()=>picker('video/*',f=>reopen(c,f))}>Relink video</button>}<button className="error" onClick={()=>confirm('Permanently delete “'+c.title+(previewOnly?'”?':'” and its stored video copy?'))&&run('Deleting…',async()=>{await request('delete',c);if(previewOnly)await forget(c).catch(()=>{error='Cloud project deleted. Clear site data to remove the browser copy.'});await dashboard()})}>Delete</button></div></section>)}</div></>}
 {page!=='projects'&&<p className="policy">{policy}</p>}</fieldset>)
}


function update(){
 if(page!=='editor'){pages();return}
 gs=groups();last=''
 const w=words[selected],bad=invalid(),disabled=!words.length||bad>=0
 root.render(<fieldset disabled={!!busy}><SideNav key={page}/><header><strong><svg className="cc-brand" viewBox="100 82 920 156" role="img" aria-label="ClipCaption.sn"><use href="#cc-logo"/></svg></strong>{!previewOnly&&<small>LOCAL STUDIO</small>}
 <button onClick={()=>leave()}>{account?'← My projects':'← Home'}</button>
 {<button disabled={!file||bad>=0||!title.trim()} onClick={()=>persist()}>{account?'Save project':'Log in to save'}</button>}
 {projectId&&<button disabled={bad>=0||!title.trim()} onClick={()=>persist(true)}>Save copy</button>}
 <button className="push" onClick={()=>picker('video/*',openFile)}>＋ Open video</button>
 <button disabled={disabled} onClick={()=>save(srt(),'srt')}>↓ SRT</button>
 <button className="primary" disabled={previewOnly||disabled} onClick={()=>run('Encoding MP4…',async()=>save(await(await post(original?'source-export':'animate',{frames:await frames(),top:stripY()})).blob(),'mp4'))}>↓ Export MP4</button></header>{previewOnly&&<p role="note" style={{padding:"0 16px"}}>Browser speech works with playable clips up to 500 MB. Lighter previews and MP4 export require Windows.</p>}
 <h1>{file?.name||'Caption studio'}</h1>
 <p role="status" className={error?'error':''}>{busy||error|| (file?'Draft • Review words and timing before publishing.':'Open an MP4, MOV or WebM up to 90 seconds and 2 GB.')}</p>
 {file&&<div className="row"><label>Project name<input maxLength={100} value={title} onChange={e=>{title=e.target.value;update()}}/></label><small>{dirty()?'UNSAVED':previewOnly?'SAVED ONLINE':'SAVED LOCALLY'}</small>{previewOnly&&cacheChoice()}<details><summary>30-day retention</summary><p>{policy}</p></details></div>}
 <main><section><small>01 / SPEECH</small><h2>Transcript <span style={{color:'#8993a3'}}>· {words.length} words</span></h2>
 <div className="row" style={{marginBottom:12}}>{['Auto-generate','Paste your script'].map((m,i)=><button key={m} aria-pressed={paste===!!i} className={paste===!!i?'chosen':''} onClick={()=>{paste=!!i;update()}}>{m}</button>)}</div>
 {paste&&<label>Paste the spoken words in order<textarea aria-label="Narration script" rows={5} maxLength={8000} placeholder="Paste your script here…" style={{width:'100%',padding:12,font:'inherit',borderRadius:9,resize:'vertical'}} value={script} onChange={e=>{script=e.target.value;update()}}/>Up to 500 words. Wording stays yours. Timing is estimated and lines wrap to fit.</label>}
 <div className="row"><select aria-label="Speech language" value={previewOnly&&lang==='Auto'?'English':lang} onChange={e=>{lang=e.target.value;update()}}>{['Auto','English','Hindi','Hinglish','Marathi'].filter(l=>!previewOnly||l!=='Auto').map(l=><option key={l}>{l}</option>)}</select>
 {previewOnly?<p>Whisper Base runs on this device. First use downloads the model from Hugging Face and the engine from jsDelivr. Script sync estimates unmatched timings. Review before publishing.</p>:<> <select aria-label="Speech model" value={quality} onChange={e=>{quality=e.target.value;update()}}><option>Local default</option><option value="Turbo">Large v3 Turbo</option></select>
 <input aria-label="Optional spelling hints" placeholder="Optional names or terms, separated by commas" maxLength={120} value={hints} onChange={e=>{hints=e.target.value;update()}}/></>}
 <button className="primary" disabled={!file||(paste&&!script.trim())} onClick={()=>replace()&&run(paste?'Aligning your script…':'Transcribing locally…',async()=>{
 const draft=previewOnly?await browserSpeech(file,lang,paste?script:'',duration,s=>{busy=s;update()}):await(await post('draft',{lang,quality,hints,script:paste?script:''})).json();if(Array.isArray(draft)||(paste&&draft.matched==null))throw Error('Restart Start.cmd to update the speech server.');if(!draft.words.length)throw Error('No speech detected. Add words manually.')
 report=draft;words=draft.words;choose(0)
 },true)}>{paste?'Sync script to audio':'Generate captions'}</button></div>
 {processing&&<div className="cc-job"><b>{paste?'Syncing script':'Generating captions'}</b><span>{busy}</span>
 <progress aria-label={busy} max={100} value={busy.endsWith('%')?Number(busy.match(/[0-9]+(?=%$)/)?.[0]):undefined}/></div>}
 {report?.matched!=null&&<p className={report.matched/report.total<.5?'error':'note'}>Script alignment · {report.matched}/{report.total} words matched the model draft. {report.matched/report.total<.5?'Low overlap. Check the script and review all timings.':'Review orange underlines for uncertain timings.'}</p>}
 {report&&!previewOnly&&<details className="note"><summary>Detected {report.language} · {report.score}% language score · {report.model} {report.sections.some(s=>!s.count||s.score<75||s.used!==s.detected)?'⚠ Check sections':''}</summary>
 {report.sections.map(s=><div key={s.start}>{s.start}s · {s.detected} {s.score}% · used {s.used} · {s.count} draft words</div>)}Language scores do not measure transcript accuracy.</details>}
 {words.some(w=>w.review)&&<button onClick={()=>{let i=words.findIndex((w,i)=>w.review&&i>selected);if(i<0)i=words.findIndex(w=>w.review);choose(i);document.getElementById('word'+i)?.scrollIntoView({block:'nearest'})}}>Next flagged word · {words.filter(w=>w.review).length}</button>}
 <div className="words">{!words.length?<><p>Generate a draft or load saved words. Select a word to jump to it and edit its timing.</p></>:words.map((w,i)=><button style={w.review?{borderBottom:'3px solid #ffad66'}:{}} id={'word'+i} className={selected===i?'chosen':''} key={i} onClick={()=>choose(i)}>{w.focus?'★ ':''}{w.t||'…'}</button>)}</div>
 {w&&<div className="row" key={selected}><label style={{flex:2}}>Word {selected+1}<input value={w.t} onChange={e=>{w.t=e.target.value;delete w.p;update()}}/></label>
 {(['a','b'] as const).map(k=><label key={k}>{k=='a'?'Start':'End'} (s)<input type="number" step=".001" value={Number.isFinite(w[k])?w[k]:''} onChange={e=>{w[k]=e.target.valueAsNumber;update()}}/></label>)}</div>}
 {w&&<button aria-pressed={!!w.focus} className={w.focus?'chosen':''} onClick={()=>{
 const enable=!w.focus
 mode='Picked word'
 if(enable){
   for(const v of groups().find(g=>g.includes(w))||[])delete v.focus
   if(color==='#ffffff')color='#baff72'
 }
 w.focus=enable;update()
 }}>{w.focus?'★ Remove highlight':'☆ Highlight this word'}</button>}
 {w&&<div className="note">{w.p!=null&&'Model word score '+Math.round(w.p*100)+'% · '}<button onClick={()=>{video().currentTime=Math.max(0,w.a-.4);video().play()}} disabled={bad>=0}>Replay context</button> {w.review&&<button onClick={()=>{w.review=false;update()}}>Mark reviewed</button>}</div>}
 {bad>=0&&<p className="error">Check word {bad+1}. Use one word and a non-overlapping interval inside the clip covering at least one frame.</p>}
 <div className="row"><button disabled={!file||bad>=0} onClick={()=>{
 let a=w?w.b:Math.min(video().currentTime,Math.max(0,duration-.3)),b=Math.min(a+.3,words[selected+1]?.a??duration)
 if(w&&b-a<.034){b=w.b;a=w.b=Math.round((w.a+b)*500)/1000}
 words.splice(selected+1,0,{a,b,t:'word'});choose(selected+1)
 }}>＋ Word</button><button disabled={!w} onClick={()=>{words.splice(selected,1);choose(Math.min(selected,words.length-1))}}>Remove</button></div>
 </section><section><label>Export format<select className="wide" value={original?'source':'reel'} onChange={e=>{original=e.target.value==='source';update()}}><option value="source">Match source · size and fps</option><option value="reel">Reel · 1080 × 1920 · 30 fps</option></select></label>
 <div id="screen" style={original?{aspectRatio:String(aspect),maxWidth:(57*aspect)+'vh'}:{}}><video src={url||undefined} playsInline/><canvas width="1080" height="1920"/>{!file&&<div className="empty">Your voice.<em>Your captions.</em></div>}</div>
 {file&&<div className="note">{previewInfo} {!previewOnly&&!proxy&&<button title="Use if playback stutters or audio is missing" onClick={()=>openFile(file,true)}>Use lighter preview</button>}</div>}
 <input id="seek" type="range" aria-label="Seek" min="0" max={duration} step=".001" onChange={e=>video().currentTime=+e.target.value}/><div className="row"><button id="play" disabled={!file} onClick={()=>video().paused?video().play():video().pause()}/><span id="clock" className="push"/></div></section>
 <section><small>02 / APPEARANCE</small><h2>Caption style</h2>
 <div className="pair">
 <label>Reveal<select value={reveal?'Word by word':'Whole line'} onChange={e=>{reveal=e.target.selectedIndex===0;update()}}><option>Word by word</option><option>Whole line</option></select></label>
 <label>Entrance<select value={motion} onChange={e=>{motion=e.target.value;update()}}>{['Rise','Pop','Fade','None'].map(v=><option key={v}>{v}</option>)}</select></label>
 </div>
 <label>Emphasis <select value={mode} onChange={e=>{mode=e.target.value;update()}}><option>Picked word</option><option>Follow speech</option><option>First word</option></select></label>
 <div className="note">{mode==='Picked word'?'Select a transcript word, then click ☆ Highlight this word. Only starred words get emphasis, one per line.':'Choose Picked word to use your stars.'}</div>
 <div className="gallery">{presets.map(p=><button aria-pressed={style===p[0]} key={p[0]} className={style===p[0]?'chosen':''} onClick={()=>preset(p)}>
 <span style={{font:font(p[2],false,15),color:'white'}}>My <b style={{font:font(p[1],true,19),color:p[3]}}>Reel</b></span>{p[0]}</button>)}</div>
 <div className="pair">{[display,bodyFont].map((v,i)=><label key={i}>{i?'Supporting font':'Display font'}
 <select value={v} onChange={e=>{if(i)bodyFont=e.target.value;else display=e.target.value;update()}}>{fonts.map(f=><option key={f}>{f}</option>)}</select></label>)}</div>
 <div className="note">Rendering with {family(display)} + {family(bodyFont)}. Missing Devanagari glyphs use Nirmala UI.</div>
 {(family(display)!=display||family(bodyFont)!=bodyFont)&&<button className="wide" onClick={loadPair}>Load selected Google Fonts ↗</button>}
 <div className="pair">
 <label>Treatment<select value={effect} onChange={e=>{effect=e.target.value;update()}}>{['Outline','Bar','Pill','Block','Underline','Cocoa','Glow'].map(l=><option key={l}>{l}</option>)}</select></label>
 <label>Accent<input type="color" style={{padding:3,height:38}} value={color} onChange={e=>{color=e.target.value;update()}}/></label>
 <label>Words per line<select value={limit} onChange={e=>{limit=+e.target.value;update()}}>{[1,2,3,4,5,6].map(n=><option key={n} value={n}>Up to {n}</option>)}</select></label></div>

 <label>Text size · {size} px<input type="range" min="44" max="110" value={size} onChange={e=>{size=+e.target.value;update()}}/></label>
 <label>Vertical position · {pos}%<input type="range" min="10" max="90" value={pos} onChange={e=>{pos=+e.target.value;update()}}/></label>
 <p>{original?'Source size and frame rate · high-quality H.264 SDR':'1080 × 1920 · 30 fps · fit with black bars'}<br/>Caption animation · 30 updates/sec</p></section></main>
 <footer><button disabled={disabled} onClick={()=>save(JSON.stringify(words),'json')}>Save words</button>
 <button disabled={!file} onClick={()=>replace()&&picker('.json',f=>run('Loading…',async()=>{
 const a=JSON.parse(await f.text());if(!Array.isArray(a)||!a.length||a.some(w=>typeof w.t!='string'||!Number.isFinite(w.a)||!Number.isFinite(w.b)))throw Error('Invalid word file.')
 report=null;if(a.some(v=>v.focus))mode='Picked word';words=a;choose(0)
 }))}>Load words</button> Word files exclude styles. Saved projects keep your style settings.</footer></fieldset>)
}
update();tick();if(location.search==='?projects')projects()


function LandingDetails(){
 const [copy,setCopy]=React.useState('')
 const [picked,setPicked]=React.useState(2)
 return <div className="cc-details">
 <section className="cc-lab"><div><small>INTERACTIVE SAMPLE</small><h2>Which word matters?</h2>
 <p>Tap a word or its timing block to move the highlight. In the editor, karaoke follows the voice.</p></div>
 <div className="cc-sample"><div>{['Find','your','voice.'].map((w,i)=><button key={w} aria-pressed={picked===i} onClick={()=>setPicked(i)}>{w}</button>)}</div>
 <div className="cc-track">{['0.00','0.38','0.65'].map((t,i)=><button key={t} aria-pressed={picked===i} onClick={()=>setPicked(i)}>{t}s</button>)}</div></div></section>
 <h2>From clip to captions</h2>
 <div className="cc-steps">{[
 ['Choose your source','Open an MP4, MOV or WebM up to 90 seconds and 2 GB. Generate a draft from speech or paste your own script to sync.'],
 ['Review the timing','Select a word to jump to its place in the clip. Fix spelling and adjust start and end times, especially where languages switch.'],
 ['Style and export','Try a preset, change the font and star a keyword. Download SRT for timed text. Use the Windows studio for an MP4 with animated captions.']
 ].map(([title,copy],i)=><article key={title}><small>0{i+1}</small><h3>{title}</h3><p>{copy}</p></article>)}</div>
 <section className="cc-faq"><h2>Before you start</h2><div>
 <details><summary>Why can the first transcription take longer?</summary><p>The speech engine and model may need to download first. Processing runs on your device, so speed depends on your hardware and clip length.</p></details>
 <details><summary>Will my script match the audio exactly?</summary><p>Sync estimates timings for words it cannot match. Check the match count and review the underlined words against the audio.</p></details>
 <details><summary>Where is my project saved?</summary><p>{policy}</p></details>
 </div></section>
 <section className="cc-contact" id="contact"><div><small>CONTACT & FEEDBACK</small><h2>Help shape ClipCaption.sn</h2><p>Email Shrikant Rathod with a question, bug report or feature idea. For bugs, include your browser and the steps that led to the problem.</p></div>
 <div style={{minWidth:0}}><a style={{overflowWrap:'anywhere'}} href="mailto:snrathod988@gmail.com?subject=ClipCaption.sn%20feedback">snrathod988@gmail.com &#8599;</a>
 <button type="button" onClick={async()=>{try{await navigator.clipboard.writeText('snrathod988@gmail.com');setCopy('Email copied')}catch{setCopy('Select the address above to copy it.')}}}>Copy email</button> <span role="status">{copy}</span></div></section>
 <footer><svg className="cc-brand" viewBox="100 82 920 156" role="img" aria-label="ClipCaption.sn"><use href="#cc-logo"/></svg>
 <span>&copy; {new Date().getFullYear()} Shrikant Rathod</span><button onClick={()=>window.scrollTo({top:0})}>Back to top &#8593;</button></footer>
 </div>
}

function SideNav(){
 const [open,setOpen]=React.useState(false)
 const toggle=React.useRef<HTMLButtonElement>(null)
 function go(next:string){
  setOpen(false)
  if(page===next){window.scrollTo(0,0);return}
  if((page==='editor'||returnEditor)&&next!=='editor'){leave(next==='projects'?'?projects':'');return}
  if(next==='projects')projects()
  else navigate(next)
 }
 return <nav className="side-nav" aria-label="Main navigation" onKeyDown={e=>{
  if(e.key==='Escape'&&open){setOpen(false);toggle.current?.focus()}
 }}>
 <button ref={toggle} className="nav-toggle" aria-expanded={open} aria-controls="nav-links" onClick={()=>setOpen(!open)}>{open?'Close menu':'☰  Menu'}</button>
 <div id="nav-links" data-open={open}>{[
 ['home','Home','M3 10l9-7 9 7v10h-7v-6h-4v6H3Z'],
 ['editor','Studio','M3 5h18v14H3z M10 9l5 3-5 3z'],
 ['projects','My projects','M3 19V5h7l2 2h9v12z M3 10h18']
 ].map(([target,label,path])=><button key={target} disabled={page==='profile'} aria-current={page===target?'page':undefined} onClick={()=>go(target)}>
 <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d={path}/></svg>{label}
 </button>)}</div></nav>
}
