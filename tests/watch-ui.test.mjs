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
  timePoll:{round:'time-2138427656140116438-2026-12-30',noonAt:midnight+43200000,fourAt:midnight+57600000,closesAt:midnight+43200000,total:0,counts:{noon:0,four:0}},
  forecast:{basis:'none',estimateAt:null,chatCounts:empty(),label:'Tomorrow?'},
  allowed:['tomorrow','later','unsure'],counts:empty(),total:0,history:[],
  windows:{today:[midnight-day,midnight],tomorrow:[midnight,midnight+day],later:[midnight+day,null]}}
}
function evening(at){
 const data=event(),source='2138509638547222619'
 data.now=at
 data.signal={round:'event-'+source+'-2026-12-30',kind:'event',questionKind:'day',notBefore:null,
  confirmedAt:null,closesAt:Date.parse('2027-01-01T05:36:44.074Z'),
  source:{id:source,at:'2026-12-31T05:36:44.074Z',text:'Tomorrow = Reset'}}
 data.timePoll={round:'time67-'+source+'-2026-12-30',sixAt:midnight+18*3600000,
  sevenAt:midnight+19*3600000,closesAt:midnight+18*3600000,total:0,counts:{six:0,seven:0,other:0}}
 data.counts={today:35,tomorrow:52,later:6,unsure:7}
 data.total=100
 data.allowed=[]
 data.weekly=event()
 data.weekly.signal={kind:'weekly',round:'weekly-2026-12-28',closesAt:midnight+4*day}
 data.weekly.timePoll=null
 return data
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
 assert.match(chat.detail,/^Chat guess · Tomorrow\?$/)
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
test('Room poll sits before the classroom with the original icons and no modal',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8')
 const css=readFileSync(new URL('../style.css',import.meta.url),'utf8')
 const ids=['cafe','ttWatchPoll','studyZone','poll'].map(id=>html.indexOf('id="'+id+'"'))
 assert.ok(ids[0]>0&&ids[0]<ids[1]&&ids[1]<ids[2]&&ids[2]<ids[3])
 assert.match(css,/\.in-cafe\.focus #ttWatchPoll\{[^}]*visibility:hidden/)
 assert.doesNotMatch(code,/showModal|ttWatchDialog|teaWatchIdle/)
 const data=event()
 const cards=api.teaWatchCards(data,api.teaWatchView(data,now))
 assert.deepEqual(Array.from(cards,c=>c.icon),['fire','cup','cat'])
 for(const c of cards)assert.ok(html.includes('id="vote-'+c.icon+'"'))
 assert.equal(cards[2].line,'Just here for tea.')
})
test('A timing post opens the inline ballot. Idle responses remove it and never submit a vote.',async()=>{
 const events=new Map(),requests=[],elements=new Map(),storage=new Map(),timers=[]
 function el(){
  const listeners={},attrs={},parts=new Map()
  return {textContent:'',children:[],setAttribute:(k,v)=>attrs[k]=v,removeAttribute:k=>delete attrs[k],attrs,
   addEventListener:(k,fn)=>listeners[k]=fn,listeners,style:{setProperty(){}},
   querySelector:s=>{if(!parts.has(s))parts.set(s,el());return parts.get(s)},
   append(child){this.children.push(child)},after(child){elements.set(child.id,child)},
   set innerHTML(v){this.firstElementChild=el();this.lastElementChild=el()},
   showModal(){this.open=true},close(){this.open=false;listeners.close()}}
 }
 const panel=el(),body=el()
 panel.classList={toggle(){}}
 const find=s=>panel.querySelector(s)
 let focus=false
 body.classList={contains:c=>c==='in-cafe'||(focus&&c==='focus')}
 const document={body,getElementById:id=>id==='ttWatchPoll'?panel:null,
  createElement:el,addEventListener:(k,f)=>events.set(k,f)}
 let t=now,conflict=false,idle=false,outage=false,update=false
 const clocks=[]
 class Clock extends Date{static now(){return t}}
 const context={document,window:document,URL,Date:Clock,AbortController,crypto,focusRoom:{presentEvent:model=>clocks.push(model)},
  cloudFeed:'https://tibo-time.2230252278.workers.dev/feed.json',
  localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
  setTimeout:(fn,ms)=>{timers.push({fn,ms})},clearTimeout(){},setInterval(fn,ms){timers.push({fn,ms})},clearInterval(){},
  fetch:async(url,opts)=>{
   assert.equal(url.pathname,'/watch')
   const data=update?evening(t):event(),post=opts.body&&JSON.parse(opts.body)
   requests.push(post)
   if(outage)return {status:503,ok:false,json:async()=>({ok:false})}
   if(idle)return {ok:true,status:200,json:async()=>({ok:true,now:t,signal:null})}
   if(post&&conflict)return {ok:false,status:409}
   if(post?.round===data.timePoll.round){
    data.timePoll.total=data.timePoll.counts[post.choice]=1
    if(!update)data.total=data.counts.later=1
   }else if(post)data.total=data.counts[post.choice]=1
   return {ok:true,status:200,json:async()=>data}
  }}
 const flush=()=>new Promise(resolve=>setImmediate(resolve))
 runInNewContext(code,context)
 assert.equal(panel.hidden,true)
 await flush()
 assert.equal(clocks.at(-1).round,event().signal.round)
 assert.equal(panel.hidden,false)
 assert.equal(find('#ttWatchTitle').textContent,'Tomorrow?')
 assert.deepEqual(requests,[undefined])
 const buttons=find('.choices').children.filter(btn=>!btn.hidden)
 assert.equal(find('q').textContent,'Not today, not today')
 assert.equal(find('.ttWatchSource').href,'https://x.com/thsottiaux/status/2138427656140116438')
 assert.match(find('time').textContent,/Dec 30, 4:10 PM PT/)
 assert.equal(buttons.length,3)
 assert.equal(buttons[0].querySelector('b').textContent,'Yep, tomorrow')
 assert.equal(buttons[2].querySelector('b').textContent,'No clue')
 await buttons[0].listeners.click()
 assert.equal(buttons[0].attrs['aria-pressed'],'true')
 await buttons[1].listeners.click()
 assert.equal(requests[1].id,requests[2].id)
 assert.equal(requests[2].choice,'later')
 assert.equal(requests[2].round,event().signal.round)
 assert.deepEqual(Object.keys(requests[1]).sort(),['choice','id','round'])
 assert.equal(buttons[0].attrs['aria-pressed'],'false')
 assert.equal(buttons[1].attrs['aria-pressed'],'true')
 conflict=true
 await buttons[0].listeners.click()
 assert.equal(requests.length,5)
 assert.equal(requests[4],undefined)
 assert.equal(buttons[0].attrs['aria-pressed'],'false')
 assert.match(find('.ttWatchStatus').textContent,/poll changed/)
 assert.equal(panel.hidden,false)
 document.hidden=true
 events.get('visibilitychange')()
 await timers.find(x=>x.ms===30000).fn()
 assert.equal(requests.length,5)
 document.hidden=false
 t+=120000
 focus=true
 events.get('visibilitychange')()
 await flush()
 assert.equal(requests.length,5)
 focus=false
 events.get('visibilitychange')()
 await flush()
 assert.equal(requests.length,6)
 assert.equal(panel.hidden,false)
 idle=true
 await timers.filter(x=>x.ms===30000).at(-1).fn()
 assert.equal(panel.hidden,true)
 assert.equal(clocks.at(-1),null)
 await buttons[0].listeners.click()
 assert.equal(requests.length,7)
 idle=false
 await timers.filter(x=>x.ms===60000).at(-1).fn()
 assert.equal(panel.hidden,false)
 assert.equal(clocks.at(-1).round,event().signal.round)
 conflict=false
 assert.equal(find('#ttTimePoll').hidden,false)
 const legacyNoon=find('#ttSix'),legacyFour=find('#ttSeven')
 assert.equal(legacyNoon.querySelector('span').textContent,'12 PM PT')
 assert.equal(legacyFour.querySelector('span').textContent,'4 PM PT')
 assert.equal(find('#ttOther').hidden,true)
 await legacyFour.onclick()
 assert.equal(requests.at(-1).round,event().timePoll.round)
 assert.equal(requests.at(-1).choice,'four')
 assert.equal(requests.at(-1).id,requests[1].id)
 assert.equal(legacyFour.attrs['aria-pressed'],'true')
 assert.equal(buttons[1].attrs['aria-pressed'],'true')
 assert.match(clocks.at(-1).label,/4 PM PT/)
 await legacyNoon.onclick()
 assert.equal(legacyFour.attrs['aria-pressed'],'false')
 assert.equal(legacyNoon.attrs['aria-pressed'],'true')
 assert.match(clocks.at(-1).label,/12 PM PT/)
 outage=true
 await legacyFour.onclick()
 assert.match(find('.ttWatchStatus').textContent,/not saved/)
 assert.equal(legacyNoon.attrs['aria-pressed'],'true')
 const failed=requests.length
 t+=35000
 events.get('visibilitychange')()
 await flush()
 assert.equal(requests.length,failed)
 t+=25000
 await timers.filter(x=>x.ms===25000).at(-1).fn()
 assert.equal(requests.length,failed+1)
 assert.equal(requests.at(-1),undefined,'failed votes are never replayed')
 assert.equal(timers.filter(x=>x.ms!==1000).at(-1).ms,120000)
 outage=false
 await legacyFour.onclick()
 assert.equal(timers.filter(x=>x.ms!==1000).at(-1).ms,30000)
 const tick=timers.filter(x=>x.ms===1000).at(-1).fn
 const before=requests.length
 t+=event().timePoll.closesAt-now-1000
 tick()
 assert.equal(find('.ttTimeTitle').textContent,'What time today?')
 assert.equal(legacyFour.disabled,false)
 t+=1000
 tick()
 assert.equal(find('.ttTimeTitle').textContent,'Time vote closed')
 assert.equal(legacyFour.disabled,true)
 assert.equal(legacyNoon.disabled,true)
 assert.match(clocks.at(-1).label,/4 PM PT/)
 await legacyFour.onclick()
 assert.equal(requests.length,before)

 // Existing tabs can switch rounds without recasting their earlier choice.
 update=true
 await timers.filter(x=>x.ms===30000).at(-1).fn()
 assert.equal(find('.choices').hidden,true)
 assert.equal(find('.ttWatchMeta').textContent,'0 votes')
 assert.equal(find('.ttWatchEstimate').textContent,'Community guess · Voting closes at 6 PM PT')
 assert.equal(find('#ttWatchTitle').textContent,'Dec 31 reset')
 assert.equal(find('q').textContent,'Tomorrow = Reset')
 assert.match(find('#ttWatchDetails p').textContent,/Earlier date poll · 100 votes/)
 assert.doesNotMatch(find('#ttWatchDetails p').textContent,/noon|4 PM/)
 const choices=['#ttSix','#ttSeven','#ttOther'].map(find)
 assert.equal(find('#ttTimePoll').attrs['data-size'],'3')
 assert.deepEqual(choices.map(b=>b.querySelector('span').textContent),['6 PM PT','7 PM PT','Other time'])
 assert(choices.every(b=>b.querySelector('small').textContent==='0 votes'))
 assert(choices.every(b=>!b.hidden&&!b.disabled&&b.attrs['aria-pressed']==='false'))
 assert.equal(clocks.at(-1).sixtySeven,true)
 assert.equal(clocks.at(-1).digits,'ANYTIME')
 for(const [i,key] of ['six','seven','other'].entries()){
  await choices[i].onclick()
  assert.equal(requests.at(-1).choice,key)
  assert.equal(requests.at(-1).round,evening(t).timePoll.round)
  assert.equal(find('.ttWatchMeta').textContent,'1 vote')
  assert.deepEqual(choices.map(b=>b.attrs['aria-pressed']),choices.map((_,j)=>String(i===j)))
  assert.match(clocks.at(-1).note,[/6 PM PT/,/7 PM PT/,/Other time/][i])
 }
 assert.equal(clocks.at(-1).digits,'ANYTIME')
 assert.equal(storage.get('tibo-time.watch.choice.time'),event().timePoll.round+'/four')
 assert.equal(storage.get('tibo-time.watch.choice.time67'),evening(t).timePoll.round+'/other')
 find('.ttWatchSwitch').onclick()
 assert.equal(find('#ttTimePoll').hidden,true)
 assert.equal(find('.choices').hidden,false)
 assert.equal(find('.ttWatchMeta').textContent,'0 votes')
 assert.equal(clocks.at(-1).sixtySeven,true)
 find('.ttWatchSwitch').onclick()
 assert.equal(find('#ttTimePoll').hidden,false)
 assert.equal(find('.choices').hidden,true)
 assert.equal(choices[2].attrs['aria-pressed'],'true')
 await choices[1].onclick()
 t=evening(t).timePoll.sixAt
 timers.filter(x=>x.ms===1000).at(-1).fn()
 assert.equal(find('.ttTimeTitle').textContent,'Time vote closed')
 assert.equal(find('.ttWatchEstimate').textContent,'Community guess · Time unconfirmed')
 assert(choices.every(b=>b.disabled))
 assert.equal(clocks.at(-1).digits,'01:00:00')
 const closedCount=requests.length
 await choices[0].onclick()
 assert.equal(requests.length,closedCount)
})

test('A phase change with inline polls keeps the classroom mounted unless the user chooses #reset',()=>{
 const nodes=new Map(),calls=[],listeners={}
 function $(id){
  if(!nodes.has(id))nodes.set(id,{toggleAttribute(){},setAttribute(){}})
  return nodes.get(id)
 }
 const location={hash:''}
 const run=source.slice(source.indexOf('function setupStudyRoom('),source.indexOf('function setSitePhase('))
 const room=runInNewContext(run+'\nsetupStudyRoom()',{teaWatchTop:api.teaWatchTop,
  $,location,window:{addEventListener:(k,f)=>listeners[k]=f,scrollTo(){}},paused:true,
  document:{body:{classList:{toggle(){}}}},setupPresence:()=>({setActive(){}}),
  setupCafe:()=>({setActive:on=>calls.push(on)})})
 room.set('coffee')
 room.set('vote')
 room.set('celebrate')
 assert.deepEqual(calls,[true])
 assert.equal($('hero').hidden,true)
 assert.equal($('poll').hidden,true)
 location.hash='#reset'
 listeners.hashchange()
 assert.deepEqual(calls,[true,false])
 assert.equal($('hero').hidden,false)
 location.hash='#tea'
 listeners.hashchange()
 assert.deepEqual(calls,[true,false,true])
})

test('Static outage bulletin is time limited, labels midnight as day start and never invents a vote',()=>{
 const time=Date.parse('2026-12-31T04:13:28.992Z')
 assert.equal(api.teaDec31Notice(time-1),null)
 const data=api.teaDec31Notice(time)
 assert.equal(data.signal.source.id,'2138488687654748540')
 assert.equal(data.total,null)
 const view=api.teaWatchView(data,time)
 assert.equal(view.options.some(o=>o.show),false)
 assert.equal(api.teaWatchCards(data,view).length,0)
 assert.equal(api.teaWatchTop(data,time).label,'Dec 31 starts in')
 assert.equal(api.teaWatchTop(data,midnight).digits,'ANYTIME')
 assert.equal(api.teaDec31Notice(midnight+day),null)
})
