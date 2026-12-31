// Run against the generated app with silent browser + Web Audio stand-ins.
import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {setImmediate as settle} from 'node:timers/promises'
const source=readFileSync(process.env.TEA_APP||new URL('../app.mjs',import.meta.url),'utf8')
const player=source.slice(source.indexOf('function setupCafe()'),source.indexOf('// Desktop notifications'))
const cache='tibo-time.radio.reload.v1'
function storage(data=new Map()){
 return {setItem:(k,v)=>data.set(k,String(v)),getItem:k=>data.get(k)??null,removeItem:k=>data.delete(k)}
}
function tab({session=storage(),local=storage(),kind='navigate',blocked=false,hidden=false}={}){
 const nodes=new Map(),starts=[],contexts=[],tracks=[],errors=[]
 function $(id){
  if(!nodes.has(id)){
   const values=new Map()
   nodes.set(id,Object.assign(new EventTarget(),{
    setAttribute:(k,v)=>values.set(k,String(v)),getAttribute:k=>values.get(k),
    hasAttribute:k=>values.has(k),toggleAttribute:(k,on)=>on?values.set(k,''):values.delete(k),
    querySelector:selector=>$(id+selector),focus(){}
   }))
  }
  return nodes.get(id)
 }
 let time=0,external
 const document=Object.assign(new EventTarget(),{hidden})
 const pair=()=>({value:0,cancelScheduledValues(){},setTargetAtTime(v){this.value=v}})
 const node=()=>({connect(){},disconnect(){}})
 class Context{
  constructor(){contexts.push(this);this.state=blocked?'suspended':'running';this.destination={}}
  get currentTime(){return time}
  createGain(){return {...node(),gain:pair()}}
  createDynamicsCompressor(){return {...node(),threshold:pair(),ratio:pair(),release:pair()}}
  createBiquadFilter(){return {...node(),frequency:pair(),Q:pair()}}
  createBuffer(channels,length){return {copyToChannel(){},getChannelData:()=>new Float32Array(length)}}
  createBufferSource(){return {...node(),stop(){},start(at,offset){starts.push({at,offset,loop:this.loop})}}}
  async suspend(){this.state='suspended'}
  async resume(){if(blocked)throw Error('NotAllowedError');this.state='running';this.onstatechange?.()}
 }
 const mediaDevices=new EventTarget()
 const window=Object.assign(new EventTarget(),{
  sessionStorage:session,navigator:{mediaDevices},AudioContext:Context,
  performance:{getEntriesByType:()=>[{type:kind}]}
 })
 const room=runInNewContext(player+'\nsetupCafe()',{
  $,document,window,localStorage:local,setTimeout(){},setInterval(){},clearTimeout(){},clearInterval(){},
  setupTeaLinks:({pauseLocal})=>{external=pauseLocal},regular:{draw(){}},toast:s=>errors.push(s),
  teaInstruments:(track,at)=>{tracks.push({track,at});return {duration:12.8,rate:24000,phrase:()=>new Float32Array(64)}},
  teaAmbience:()=>[new Float32Array(24000),new Float32Array(24000)]
 })
 room.setActive(true)
 return {$,starts,contexts,tracks,errors,external,session,local,
  position:s=>{time=s},allow:()=>{blocked=false},
  show(){document.hidden=false;document.dispatchEvent(new Event('visibilitychange'))},
  disconnect:()=>mediaDevices.dispatchEvent(new Event('devicechange')),
  click:async id=>{$(id).onclick();await settle()},
  reload(options){window.dispatchEvent(new Event('pagehide'));return tab({local,session,kind:'reload',...options})},
  playing:()=>$('station').hasAttribute('data-playing'),
  ambient:()=>$('station').hasAttribute('data-ambient')
 }
}
test('Reload resumes the audible phrase, track, mute, last volume, and minimized player',async()=>{
 const a=tab()
 assert.equal(a.contexts.length,0)
 await a.click('cafePlay');await a.click('cafeNext')
 a.$('cafeVolume').value='62';a.$('cafeVolume').oninput()
 await a.click('cafeMute');await a.click('musicMin')
 a.position(28.04)
 const b=a.reload()
 assert.equal(b.playing(),true)
 assert.equal(b.$('station').hasAttribute('data-open'),false)
 assert.equal(b.$('cafeVolume').value,'0')
 assert.equal(b.tracks[0].track,'midnight')
 assert.ok(Math.abs(b.tracks[0].at-28)<.01)
 assert.ok(Math.abs(b.starts[0].offset-2.4)<.01)
 await b.click('cafeMute');assert.equal(b.$('cafeVolume').value,'62')
 assert.equal(b.session.getItem(cache),null)
})
test('Blocked reload offers one Resume gesture, including minimized player',async()=>{
 const a=tab()
 await a.click('cafeNoise');await a.click('cafeNext');await a.click('musicMin')
 const b=a.reload({blocked:true})
 await settle()
 assert.equal(b.playing(),false)
 assert.equal(b.$('cafePlay').getAttribute('aria-label'),'Resume Sounds')
 assert.equal(b.$('musicToggle').getAttribute('aria-label'),'Resume Sounds')
 b.allow();await b.click('musicToggle')
 assert.equal(b.playing(),true)
 assert.equal(b.starts.length,1)
 assert.equal(b.$('cafeTrack').value,'balanced')
})
test('Classroom-only mix stays independent and resumes without starting lo-fi',async()=>{
 const a=tab()
 await a.click('roomSound');assert.equal(a.ambient(),true)
 await a.click('musicMin')
 const b=a.reload({blocked:true})
 await settle();assert.equal(b.ambient(),false)
 assert.equal(b.$('musicToggle').getAttribute('aria-label'),'Resume classroom ambience')
 b.allow();await b.click('musicToggle')
 assert.equal(b.ambient(),true);assert.equal(b.playing(),false)
 await b.click('roomSound')
 const c=b.reload()
 assert.equal(c.ambient(),false);assert.equal(c.contexts.length,0)
})
test('An explicit pause, an external source, or a new tab never restarts the local radio',async()=>{
 for(const end of ['pause','embed','new']){
  const a=tab()
  await a.click('cafePlay')
  if(end==='pause')await a.click('cafePlay')
  if(end==='embed')a.external()
  const b=a.reload(end==='new'?{kind:'navigate'}:{})
  assert.equal(b.playing(),false)
  assert.equal(b.contexts.length,0)
 }
})
test('An output lost just before refresh never falls back to speakers',async()=>{
 const a=tab()
 await a.click('cafePlay');a.disconnect()
 const b=a.reload()
 assert.equal(b.playing(),false);assert.equal(b.contexts.length,0)
 assert.equal(b.$('cafePlay').getAttribute('aria-label'),'Resume Lo-fi')
 await b.click('cafePlay');assert.equal(b.playing(),true)
})
test('A hidden reload waits for the tab to become visible',async()=>{
 const a=tab()
 await a.click('cafePlay');await a.click('roomSound')
 const b=a.reload({hidden:true})
 assert.equal(b.contexts.length,0)
 b.show();await settle()
 assert.equal(b.playing(),true);assert.equal(b.ambient(),true)
})
test('Expired, corrupt or inaccessible session data fails silent',()=>{
 for(const raw of ['bad',JSON.stringify({radio:true,mode:'lofi',track:'sunset',at:Date.now()-900000}),null]){
  const session=storage()
  if(raw)session.setItem(cache,raw)
  else session.getItem=()=>{throw Error('No storage')}
  const b=tab({kind:'reload',session})
  assert.equal(b.contexts.length,0)
 }
})
