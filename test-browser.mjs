import {synchronize} from './browser-speech.ts'
import assert from 'node:assert/strict'
const draft=['One','two','three'].map((text,i)=>({text,timestamp:[i,i+1]}))
for(const [s,n] of [['ONE two three!',3],['one extra two three',3],['one THREE',2],['मेरी कहानी',0],['one two two',2]]){
 const r=synchronize(draft,s,3)
 assert.equal(r.matched,n)
 assert.equal(r.words.map(w=>w.t).join(' '),s)
 r.words.forEach((w,i)=>assert.ok(w.a>=(r.words[i-1]?.b??0)&&w.b>w.a&&w.b<=3))
}
console.log('Five script tests passed')
