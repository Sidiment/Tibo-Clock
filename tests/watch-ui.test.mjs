import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const source=readFileSync(new URL('../app.mjs',import.meta.url),'utf8')
const code=source.slice(source.indexOf('// Reset watch UI'),source.indexOf('// Personal yearbook.'))
const api={}
runInNewContext(code,api)
const now=Date.parse('2026-12-31T00:10:57.945Z')
const midnight=Date.parse('2026-12-31T08:00Z'),day=86400000
const empty=()=>({today:0,tomorrow:0,later:0,unsure:0})
function event(){
 return {ok:true,now,signal:{
   round:'event-2138427656140116438-2026-12-30',kind:'event',notBefore:midnight,confirmedAt:null,closesAt:midnight+day,
   source:{at:new Date(now).toISOString(),text:'Not today, not today',id:'2138427656140116438'},reason:'Today is ruled out.'},
  forecast:{basis:'none',estimateAt:null,chatCounts:empty(),label:'Tomorrow?'},
  allowed:['tomorrow','later','unsure'],counts:empty(),total:0,history:[],
  windows:{today:[midnight-day,midnight],tomorrow:[midnight,midnight+day],later:[midnight+day,null]}}
}

test('A denial leads with Tomorrow? and hides Today without a fabricated clock',()=>{
 const data=event(),v=api.teaWatchView(data,now)
 assert.equal(v.heading,'Tomorrow?')
 assert.equal(v.badge,'Tomorrow?')
 assert.equal(v.options[0].show,false)
 assert.equal(v.options[1].enabled,true)
 assert.equal(v.detail,'')
 assert.equal(v.confirmed,false)
 const after=api.teaWatchView(data,midnight)
 assert.equal(after.heading,'Is today the day?')
 assert.equal(after.options[1].label,'Today')
 assert.ok(after.options[1].enabled)
 assert.ok(api.teaWatchView(data,midnight+day).options.every(o=>!o.enabled))
 data.signal.notBefore=midnight+day
 assert.notEqual(api.teaWatchView(data,now).heading,'Tomorrow?')
})
test('Only count actual votes, keep room chat distinct and label the window',()=>{
 const data=event()
 Object.assign(data.forecast,{basis:'chat',estimateAt:midnight})
 data.forecast.chatCounts.tomorrow=2
 const chat=api.teaWatchView(data,now)
 assert.equal(chat.chat,2)
 assert.equal(chat.options[1].count,0)
 assert.match(chat.detail,/^Chat guess · Tomorrow\? · window starts in 7h 50m$/)
 data.total=data.counts.tomorrow=1
 data.forecast.basis='votes'
 assert.match(api.teaWatchView(data,now).detail,/^Poll leader/)
})
test('Announced times allow a separate punctuality poll until the clock reaches zero',()=>{
 const data=event()
 data.signal.confirmedAt=data.signal.closesAt=now+70000
 data.signal.questionKind='announced'
 data.allowed=['today','tomorrow','later','unsure']
 data.forecast.label='Tibo’s announced time'
 const v=api.teaWatchView(data,now)
 assert.equal(v.heading,'Will yours be on time?')
 assert.equal(v.time,'00:01:10')
 assert.equal(v.confirmed,true)
 assert.equal(v.options[1].label,'Right on time')
 assert.ok(v.options.every(o=>o.enabled))
 assert.ok(api.teaWatchView(data,now+70000).options.every(o=>!o.enabled))
})
test('Timing clues choose distinct questions and the source post stays verbatim',()=>{
 const data=event()
 data.signal.notBefore=null
 const titles=['soon','anytime','tomorrow','fallback'].map(questionKind=>{
  data.signal.questionKind=questionKind
  return api.teaWatchView(data,now).heading
 })
 assert.equal(new Set(titles).size,4)
 assert.equal(titles[2],'Tomorrow?')
 assert.equal(data.signal.source.text,'Not today, not today')
})
test('Weekly choices are calendar windows with no past voting',()=>{
 const data=event()
 Object.assign(data.signal,{kind:'weekly',notBefore:null,source:null})
 data.allowed=['today','tomorrow','later','unsure']
 const v=api.teaWatchView(data,midnight)
 assert.equal(v.badge,'Weekly poll')
 assert.equal(v.options[0].enabled,false)
 assert.equal(v.options[1].label,'Wed–Thu')
 assert.equal(v.options[1].enabled,true)
})
test('Only auto-open an idle, visible room without focus, timer, typing or another panel',()=>{
 const doc={hasFocus:()=>true,body:{classList:new Set(['in-cafe'])},
  querySelector:()=>false,getElementById:()=>({textContent:'Start'})}
 doc.body.classList.contains=doc.body.classList.has
 assert.ok(api.teaWatchIdle(doc))
 doc.body.classList.add('focus')
 assert.ok(!api.teaWatchIdle(doc))
 doc.body.classList.delete('focus')
 for(const extra of [{hidden:true},{activeElement:{matches:()=>true}},{hasFocus:()=>false},
   {querySelector:()=>true},{getElementById:()=>({textContent:'Pause'})}]){
  assert.ok(!api.teaWatchIdle({...doc,...extra}))
 }
})

test('The real UI auto-opens once, posts only on user choice and reuses the anonymous ballot ID',async()=>{
 const events=new Map(),requests=[],elements=new Map(),storage=new Map(),timers=[]
 function el(){
  const listeners={},attrs={}
  return {textContent:'',children:[],setAttribute:(k,v)=>attrs[k]=v,removeAttribute:k=>delete attrs[k],attrs,
   addEventListener:(k,fn)=>listeners[k]=fn,listeners,style:{setProperty(){}},
   querySelector:s=>{if(!elements.has(s))elements.set(s,el());return elements.get(s)},
   append(child){this.children.push(child)},after(child){elements.set(child.id,child)},
   set innerHTML(v){this.firstElementChild=el();this.lastElementChild=el()},
   showModal(){this.open=true},close(){this.open=false;listeners.close()}}
 }
 const logo=el(),body=el()
 body.classList={contains:c=>c==='in-cafe'}
 const document={body,hasFocus:()=>true,getElementById:id=>id==='normalBrand'?logo:elements.get(id),
  createElement:el,querySelector:()=>null,addEventListener:(k,f)=>events.set(k,f)}
 let t=now,conflict=false
 class Clock extends Date{static now(){return t}}
 const context={document,window:document,URL,Date:Clock,AbortController,crypto,
  cloudFeed:'https://tibo-time.2230252278.workers.dev/feed.json',
  localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
  setTimeout:(fn,ms)=>{timers.push({fn,ms})},clearTimeout(){},setInterval(){},clearInterval(){},
  fetch:async(url,opts)=>{
   assert.equal(url.pathname,'/watch')
   const data=event(),post=opts.body&&JSON.parse(opts.body)
   requests.push(post)
   if(post&&conflict)return {ok:false,status:409}
   if(post)data.total=data.counts[post.choice]=1
   return {ok:true,status:200,json:async()=>data}
  }}
 const flush=()=>new Promise(resolve=>setImmediate(resolve))
 runInNewContext(code,context);await flush()
 const dialog=body.children[0]
 assert.equal(elements.get('ttWatch').lastElementChild.textContent,'Tomorrow?')
 assert.deepEqual(requests,[undefined])
 t+=3000
 timers.find(x=>x.ms===2600).fn()
 assert.ok(dialog.open)
 const buttons=elements.get('.ttWatchChoices').children
 assert.equal(elements.get('q').textContent,'Not today, not today')
 assert.match(elements.get('a').href,/^https:\/\/x.com\/thsottiaux\/status\/2138427656140116438$/)
 assert.match(elements.get('a').textContent,/Dec 30, 4:10 PM PT/)
 assert.ok(buttons[0].hidden)
 await buttons[1].listeners.click()
 assert.equal(buttons[1].attrs['aria-pressed'],'true')
 await buttons[2].listeners.click()
 assert.equal(requests[1].id,requests[2].id)
 assert.equal(requests[2].choice,'later')
 assert.equal(requests[2].round,event().signal.round)
 assert.deepEqual(Object.keys(requests[1]).sort(),['choice','id','round'])
 assert.equal(buttons[1].attrs['aria-pressed'],'false')
 assert.equal(buttons[2].attrs['aria-pressed'],'true')
 conflict=true
 await buttons[1].listeners.click()
 assert.equal(requests.length,5)
 assert.equal(requests[4],undefined)
 assert.equal(buttons[1].attrs['aria-pressed'],'false')
 assert.match(elements.get('[role="status"]').textContent,/poll changed/)
 dialog.close()
 timers.find(x=>x.ms===2600).fn()
 assert.ok(!dialog.open)
 document.hidden=true
 events.get('visibilitychange')()
 await timers.find(x=>x.ms===120000).fn()
 assert.equal(requests.length,5)
 document.hidden=false
 t+=120000
 events.get('visibilitychange')()
 await flush()
 assert.equal(requests.length,6)
 assert.equal(timers.filter(x=>x.ms===2600).length,1)
})
