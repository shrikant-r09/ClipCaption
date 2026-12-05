type Item={owner:string,id:string}
const key=(p:Item)=>p.owner+'/'+p.id
async function transaction(fn:(meta:IDBObjectStore,media:IDBObjectStore,set:(f:File)=>void)=>void){
 const db=await new Promise<IDBDatabase>((ok,no)=>{
  const r=indexedDB.open('clipcaption-originals',1)
  r.onupgradeneeded=()=>{r.result.createObjectStore('dates');r.result.createObjectStore('videos')}
  r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)
 })
 try{
  return await new Promise<File|undefined>((ok,no)=>{
   let file:File|undefined
   const t=db.transaction(['dates','videos'],'readwrite')
   t.oncomplete=()=>ok(file);t.onabort=()=>no(t.error)
   fn(t.objectStore('dates'),t.objectStore('videos'),f=>file=f)
  })
 }finally{db.close()}
}
export function remember(p:Item&{touched:string},file:File){
 return transaction((dates,media)=>{
  const k=key(p)
  dates.put(Date.parse(p.touched)+30*86400000,k)
  const r=media.getKey(k)
  r.onsuccess=()=>{if(!r.result)media.put(file,k)}
 })
}
export function recall(p:Item){
 return transaction((dates,media,set)=>{
  const k=key(p),r=dates.get(k)
  r.onsuccess=()=>{
   if(r.result>Date.now()){
    const v=media.get(k);v.onsuccess=()=>set(v.result)
   }else{dates.delete(k);media.delete(k)}
  }
 })
}
export function forget(p:Item){
 return transaction((dates,media)=>{dates.delete(key(p));media.delete(key(p))})
}
export function prune(){
 return transaction((dates,media)=>{
  const r=dates.openCursor()
  r.onsuccess=()=>{
   const c=r.result
   if(!c)return
   if(c.value<=Date.now()){media.delete(c.key);c.delete()}
   c.continue()
  }
 })
}
