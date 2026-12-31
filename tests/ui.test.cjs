const assert=require('node:assert/strict')
const test=require('node:test')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const read=p=>fs.readFileSync(path.join(process.env.RANK_SITE||path.join(__dirname,'..'),p),'utf8')
const html=read('index.html'),app=read('app.mjs')
const snippet=(a,b)=>{const i=app.indexOf(a),j=app.indexOf(b,i);assert(i>=0&&j>i);return app.slice(i,j)}
const code=snippet('function teaShortTime(','function mountDaily(')+snippet('function mountDaily(', '\n}')+'\n}\nconst journal=mountDaily();globalThis.testMode=journal.roomMode;globalThis.timer=journal.sync'
const frame=()=>new Promise(setImmediate)
function make({desktop=false,google=true,signed=false,localOnly=false,query,brokenCopy=false,gis=false}={}){
 const makeEl=()=>({hidden:false,style:{},classList:{toggle(){}},dataset:{},attributes:{},children:[],
   append(...xs){this.children.push(...xs)},replaceChildren(...xs){this.children=xs},
   setAttribute(k,v){this.attributes[k]=''+v},toggleAttribute(k,v){if(v)this.attributes[k]=true;else delete this.attributes[k]},
   addEventListener(k,fn){this[k+'Fn']=fn},querySelector(){return {}},focus(){},select(){},after(el){nodes[el.id]=el},remove(){},click(){if(this.disabled)return;this.clickFn?.();if(this.download)download=this.download;return this.onclick?.()},
   showModal(){this.open=true},close(){this.open=false;this.closeFn()},toDataURL(){return 'data:image/png'},toBlob(fn){fn(new Blob(['png']))}})
 const nodes={},listeners={},delayed=[],drawn=[],calls=[],copied=[],files=[],links=[]
 let download='',saved='',claim=null,boardRequests=0
 for(const t of html.matchAll(/<[a-z0-9]+\b[^>]*?\bid="([^"]+)"[^>]*>/gi)){
  const id=t[1]
  if(id.startsWith('tt')||id.startsWith('daily'))assert(!nodes[id],'duplicate ID '+id)
  nodes[id]=makeEl();nodes[id].id=id;nodes[id].hidden=t[0].includes(' hidden')
 }
 const d=id=>nodes[id]
 const days=Array.from({length:91},(_,i)=>({ms:0,spent:0,sessions:0,date:new Date(Date.UTC(2026,11,30-90+i)).toISOString().slice(0,10)}))
 Object.assign(days.at(-1),{ms:3120000,spent:5400000,sessions:2})
 Object.assign(days.at(-2),{ms:600000,spent:1380000,sessions:1})
 const data={guest:!signed,listed:!signed&&!localOnly,localOnly,online:!localOnly,saved:true,name:signed?'Toby':'matchafox_1234',
  todayMs:3120000,streak:2,yesterdayStreak:1,days,rank:localOnly?null:3,yesterdayRank:localOnly?null:8,total:{ms:3720000,spent:6780000,sessions:3}}
 const intervals=new Map()
 let now=Date.parse('2026-12-30T12:00:00-08:00')
 const g={}
 const env={Date:class extends Date{static now(){return now}},teaAvatar:{},URL,File,navigator:{clipboard:{async writeText(t){if(brokenCopy)throw Error('Permission denied');copied.push(t)}},share(o){files.push(o)},canShare(){return true}},
  document:{getElementById:d,createElement:makeEl,addEventListener(k,fn){listeners[k]=fn},body:makeEl()},
  TiboLog:{read:()=>({...data}),refresh:async()=>listeners.ttchange()},drawTiboCard:(_,s)=>drawn.push(s),
  teaNewFeature:(k,b)=>{b.dot=true;return ()=>{b.dot=false}},
  ttShareUrl:(url,stats)=>{links.push(stats);return url+'-public'},
  ttGoogle:()=>google,ttPrepareGoogle:accept=>{g.mockLogin=accept},ttLogin:async carry=>{claim=carry;Object.assign(data,{name:'Toby',guest:false,listed:false});listeners.ttchange()},
  ttLogout:async()=>{Object.assign(data,{name:'sleepycat_9999',guest:true,listed:true});listeners.ttchange()},
  ttRequest:async p=>{
   calls.push(p)
   if(query)return query(p)
   if(p.op==='board'){boardRequests++;return {ok:true,rows:[{name:'<b>Jane</b>',rank:1,ms:3390000},{name:'Rex',rank:2,ms:3300000}],me:{name:data.name,ms:3120000,rank:3}}}
   if(p.op==='check')return {ok:true,available:p.name!=='TAKEN'}
   if(p.op==='edit'){
    if(p.name==='TAKEN')return {ok:false,error:'taken'}
    if(p.name)data.name=p.name
    data.listed=p.listed;return {ok:true}
   }
  },
  teaPairLink:()=> 'https://example.com/#tea-SECRET',
  setTimeout:(fn,ms)=>{delayed.push({fn,ms});return delayed.length},clearTimeout(){},setInterval(fn,ms){intervals.set(ms,fn)},
  addEventListener(k,fn){listeners[k]=fn}}
 if(desktop){
  env.matchMedia=()=>({matches:true})
  env.document.body.classList.contains=k=>k==='in-cafe'||k==='focus'&&env.quiet
 }
 env.window=env
 let auth=''
 if(gis){
  const storage=new Map()
  auth=snippet('const {ttSigned,ttLocalOnly','// Tea Time • Pacific study days')
  const id={initialize(o){g.login=o.callback;g.nonce=o.nonce;g.clientId=o.client_id},renderButton(box){g.box=box.id},disableAutoSelect(){g.disabled=true}}
  g.enabled=google
  Object.assign(env,{crypto,AbortSignal,Event,google:{accounts:{id}},cloudFeed:'https://tibo.example.org/',location:new URL('https://sidiment.github.io/Tibo-Clock/'),
   dispatchEvent(e){listeners[e.type]?.(e)},
   localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
   fetch:async(url,params)=>{
    const body=JSON.parse(params.body)
    if(body.op==='board')return Response.json({ok:true,rows:[]})
    calls.push(body)
    if(body.op==='challenge')return g.enabled?Response.json({ok:true,nonce:'a'.repeat(64),clientId:'1234567890-uifixture.apps.googleusercontent.com'}):Response.json({ok:false,error:'google-disabled'},{status:503})
    if(body.op==='google'||body.op==='tibo')return Response.json({ok:true,session:'c'.repeat(64),claimed:body.claim})
    if(body.op==='logout')return Response.json({ok:true})
    throw Error('Unexpected mock request')
   }
  })
  env.TiboLog.reset=keep=>{
   const guest=!storage.has('tibo-time.identity.v1');claim=keep
   Object.assign(data,{guest,listed:guest,name:guest?'testcat_0042':'Toby'})
  }
 }
 vm.runInNewContext(auth+'\n'+code,env)
 return {g,d,timer:on=>env.timer('work',on?now+50000:null,false,25),next:n=>{now+=n},tick:ms=>intervals.get(ms)(),
  hide:v=>{env.document.hidden=v;listeners.visibilitychange()},roomMode:(quiet=false)=>{env.quiet=quiet;env.testMode()},click:id=>d(id).click(),record:data,delayed,events:listeners,drawn,calls,copied,links,files,claim:()=>claim,download:()=>download}
}
test('Guest card uses selected day everywhere, never a private room code',async()=>{
 const m=make(),{d,click,drawn}=m
 assert.equal(d('dailyEntry').dot,true)
 assert.equal(d('ttAlias').textContent,'matchafox_1234')
 assert.equal(d('ttPlace').textContent,'#3')
 click('dailyEntry');assert(!d('ttLog').hidden);click('ttDay')
 assert.equal(d('dailyEntry').dot,false)
 assert.equal(drawn.at(-1).todayMs,3120000)
 assert.equal(drawn.at(-1).rank,3)
 click('ttYesterday')
 const prev=drawn.at(-1)
 assert.equal(prev.date,'2026-12-29')
 assert.equal(prev.streak,1)
 assert.equal(prev.sessions,1)
 assert.equal(prev.rank,8)
 assert.equal(prev.todayMs,600000)
 assert.equal(prev.spentMs,1380000)
 click('dailySave');assert.equal(m.download(),'Tea-Time-2026-12-29.png')
 const draft=new URL(d('dailyPost').href)
 assert(draft.searchParams.get('text').includes('yesterday'))
 assert(!draft.href.includes('SECRET'))
 await click('dailyNative');assert.equal(m.files[0].files[0].name,'Tea-Time-2026-12-29.png')
 await click('ttCopyCard');assert.equal(m.links[0].date,'2026-12-29');assert(!m.copied[0].includes('SECRET'))
 await click('dailyCopy');assert(m.copied[1].includes('SECRET'))
 click('ttToday');assert.equal(drawn.at(-1).date,'2026-12-30');assert(!d('dailyPost').href.includes('yesterday'))
})
test('Guest day/history is accessible with privacy controls and disabled storage service',async()=>{
 const m=make({localOnly:true,google:false,brokenCopy:true}),{d,click}=m
 click('dailyEntry')
 assert.equal(d('ttProfile').hidden,false);assert.equal(d('ttOpt').hidden,true);click('ttDay')
 await click('ttCopyCard');assert(!d('inviteFallback').hidden);assert(!d('inviteFallback').value.includes('SECRET'))
 click('ttHistory')
 assert.equal(d('ttMap').children.length,91)
 assert.equal(d('ttMap').children.at(-1).tabIndex,0)
 d('ttMap').children.at(-1).onkeydown({key:'ArrowUp',preventDefault(){}})
 assert(d('ttMapNote').textContent.includes('10m focused'))
 click('ttRanks');await frame()
 assert.deepEqual(m.calls.map(c=>c.op),['board'])
 assert(d('ttBoardNote').textContent.includes('private'))
})
test('Leaderboard keeps your total visible outside top results, uses text nodes, supports guest delisting',async()=>{
 const m=make(),{d,click}=m
 click('dailyEntry');click('ttRanks');await frame()
 assert(!d('ttMine').hidden)
 assert.equal(d('ttRows').children[0].children[1].textContent,'<b>Jane</b>')
 assert.equal(d('ttMine').children[0].textContent,'#3')
 click('ttPeriodYesterday');await frame()
 assert.equal(m.calls.at(-1).period,'yesterday')
 d('ttListed').checked=false;await d('ttListed').onchange()
 assert.equal(m.calls.find(x=>x.op==='edit').listed,false)
 assert(!('name' in m.calls.find(x=>x.op==='edit')))
 assert(!m.record.listed)
})
test('Later ranking request wins if first response is stale',async()=>{
 const resolvers={}
 const m=make({query:p=>new Promise(r=>resolvers[p.period]=r)}),{d,click}=m
 click('dailyEntry');click('ttRanks');click('ttPeriodAll')
 resolvers.all({ok:true,rows:[{rank:1,ms:120000,name:'Week'}]});await frame()
 resolvers.today({ok:true,rows:[{rank:1,ms:120000,name:'Today'}]});await frame()
 assert.equal(d('ttRows').children[0].children[1].textContent,'Week')
})
test('Login with explicit import, duplicate check, signed rename, listing and signout',async()=>{
 const m=make(),{d,click}=m
 click('dailyEntry');click('ttProfile')
 assert(!d('ttClaim').checked)
 d('ttClaim').checked=true;await m.g.mockLogin({credential:'mock'});assert.equal(m.claim(),true)
 assert.equal(d('ttRename').hidden,false)
 assert.equal(d('ttListed').checked,false)
 const input=d('ttHandle')
 input.value='TAKEN';input.oninput();await m.delayed.at(-1).fn()
 assert(d('ttNameNote').textContent.includes('taken'))
 const submit=()=>d('ttRename').onsubmit({preventDefault(){}})
 await submit();assert.equal(m.record.name,'Toby')
 input.value='Mila_01';input.oninput();await m.delayed.at(-1).fn();await submit()
 assert.equal(m.record.name,'Mila_01')
 d('ttListed').checked=true;await d('ttListed').onchange();assert(m.record.listed)
 await click('ttLogout')
 assert(m.record.guest);assert.equal(d('ttHandle').value,'');assert.equal(d('ttAlias').textContent,'sleepycat_9999')
})
test('Official GIS UI handoff, opt-in claim, signout and stale popup rejection',async()=>{
 const m=make({gis:true}),{d,click,record,calls,g}=m
 click('dailyEntry')
 assert.equal(calls.length,0)
 click('ttProfile')
 await frame()
 assert.equal(g.box,'ttGoogleSignIn')
 assert.equal(g.clientId,'1234567890-uifixture.apps.googleusercontent.com')
 assert.equal(g.nonce,'a'.repeat(64))
 assert(!d('ttGoogleSignIn').hidden)
 assert(d('ttGoogleNotice').hidden)
 const stale=g.login
 click('ttDay')
 g.login({credential:'synthetic'})
 await frame()
 assert.equal(calls.length,1)
 click('ttProfile');await frame()
 d('ttClaim').checked=true
 g.login({credential:'synthetic'})
 await frame();await frame()
 assert.equal(calls[1].op,'challenge')
 assert.equal(calls[2].op,'google')
 assert(calls[2].claim)
 assert.equal(calls[2].nonce,g.nonce)
 assert(!record.guest)
 assert.equal(d('ttAlias').textContent,'Toby')
 assert(!d('ttLogout').hidden)
 assert(d('ttGuest').hidden)
 assert.equal(d('ttListed').checked,false)
 await click('ttLogout')
 assert.equal(calls.at(-1).op,'logout')
 assert(g.disabled)
 assert(record.guest)
 assert.equal(d('ttAlias').textContent,'testcat_0042')
 click('ttProfile');await frame()
 const count=calls.length
 stale({credential:'synthetic'})
 await frame()
 assert.equal(calls.length,count)
 assert(record.guest)
})
test('Public winners open directly, paginated by date. Profile independently defaults to stats.',async()=>{
 const m=make({query:p=>Promise.resolve(p.period==='champions'?{ok:true,me:null,rows:[{date:p.before?'2026-12-28':'2026-12-29',name:p.before?'tibo001':'tibo010',rank:1,ms:1500000}],nextBefore:p.before?null:'2026-12-29'}:{ok:true,rows:[],me:null})})
 m.click('ttHall');await frame()
 const d=m.d
 assert.equal(d('dailyHeading').textContent,'Leaderboard')
 assert(d('ttPersonal').hidden&&!d('ttBoard').hidden)
 assert.equal(d('ttRows').children[0].children[0].textContent,'Dec 29, 2026')
 assert(!d('ttOlder').hidden)
 m.click('ttOlder');await frame()
 assert.equal(d('ttRows').children.length,2)
 assert(d('ttOlder').hidden)
 m.click('ttMyStats')
 assert(!d('ttLog').hidden&&d('ttBoard').hidden)
 m.click('dailyClose');m.click('ttUser')
 assert(!d('ttAccount').hidden&&!d('ttGuest').hidden)
 m.click('ttStay')
 assert(!d('ttLog').hidden)
 assert(!html.includes('id="sync"'))
})
test('Google is primary, with no SDK call until a guest visits sign-in',async()=>{
 const m=make({gis:true}),{d,click,g,calls}=m
 assert.equal(calls.length,0)
 click('ttUser');await frame()
 assert.equal(d('dailyHeading').textContent,'Sign in')
 assert(d('ttPersonal').hidden&&d('ttDetails').hidden)
 assert(!d('ttGoogleSignIn').hidden&&d('ttGoogleNotice').hidden)
 assert(!d('ttLegacy').open)
 assert.equal(calls[0].op,'challenge')
 const old=g.login
 click('dailyClose');click('ttUser');await frame()
 const n=calls.length
 old({credential:'stale'})
 await frame()
 assert.equal(calls.length,n)
 g.login({credential:'mock'})
 g.login({credential:'duplicate'})
 await frame();await frame()
 assert.equal(calls.filter(c=>c.op==='google').length,1)
 assert.equal(calls.find(c=>c.op==='google').claim,false)
 assert.equal(m.record.guest,false)
})
test('Leaving sign-in cancels guest transfer, even when the same dialog stays open',async()=>{
 const {d,click,g,calls}=make({gis:true})
 click('ttUser');await frame()
 d('ttClaim').checked=true
 click('ttStay');click('ttProfile');await frame()
 assert.equal(d('ttClaim').checked,false)
 d('ttClaim').checked=true
 click('ttDay');click('ttProfile');await frame()
 assert.equal(d('ttClaim').checked,false)
 g.login({credential:'mock'});await frame()
 assert.equal(calls.find(c=>c.op==='google').claim,false)
})
test('An open Account panel initializes Google once when the session ends, even across repeated refreshes',async()=>{
 const {d,click,calls,g,events,record}=make({gis:true,signed:true})
 click('ttUser');await frame()
 assert.equal(calls.length,0)
 Object.assign(record,{guest:true,name:'tibo234'})
 events.ttchange();events.ttchange();await frame()
 assert(!d('ttGoogleSignIn').hidden)
 assert.equal(g.box,'ttGoogleSignIn')
 const original=g.login
 record.name='tibo235';events.ttchange();await frame()
 assert.equal(g.login,original)
 assert.equal(calls.filter(c=>c.op==='challenge').length,1)
 Object.assign(record,{guest:false,name:'Toby'})
 events.ttchange()
 original({credential:'stale'});await frame()
 assert(!calls.some(c=>c.op==='google'))
 assert(d('ttGoogleSignIn').hidden)
 assert(!d('ttLogout').hidden)
})
test('Google Retry refreshes a stale challenge instead of submitting an expired credential',async()=>{
 const {d,click,calls,g,delayed}=make({gis:true})
 click('ttUser');await frame()
 const before=g.login
 delayed.find(t=>t.ms===8000).fn()
 delayed.find(t=>t.ms===9*60000).fn()
 const refresh=d('ttGoogleSignIn').children[0]
 assert.equal(refresh.textContent,'Refresh Google sign-in')
 before({credential:'stale'})
 await frame()
 assert.equal(calls.length,1)
 await refresh.click();await frame()
 assert.equal(calls.at(-1).op,'challenge')
 assert.notEqual(g.login,before)
})
test('A disabled Worker keeps guest access, then supplies the Web client when configured',async()=>{
 const {d,g,click}=make({gis:true,google:false})
 click('ttUser');await frame()
 assert.equal(g.login,undefined)
 assert(d('ttGoogleSignIn').hidden)
 assert(!d('ttGoogleNotice').hidden)
 assert(d('ttCarry').hidden)
 click('ttStay')
 assert(!d('ttLog').hidden)
 g.enabled=true
 click('ttProfile');await frame()
 assert(!d('ttGoogleSignIn').hidden)
 assert(d('ttGoogleNotice').hidden)
 assert.equal(g.clientId,'1234567890-uifixture.apps.googleusercontent.com')
})
test('Without a Google client the guest path stays useful and no fake sign-in button appears',async()=>{
 const {d,click,calls}=make({google:false})
 click('ttUser')
 assert(d('ttGoogleSignIn').hidden)
 assert(!d('ttGoogleNotice').hidden)
 assert(d('ttCarry').hidden)
 assert(!d('ttLegacy').open)
 assert(!html.includes('id="ttCreate"'))
 assert(!html.includes('id="ttRegister"'))
 assert.equal(calls.length,0)
 click('ttStay')
 assert(!d('ttLog').hidden&&!d('ttPersonal').hidden)
})
test('Existing Tibo keys still work and are cleared when leaving the form',async()=>{
 const m=make({gis:true}),{d,click,record,calls}=m
 click('ttUser');await frame()
 const key='tt-'+Array(8).fill('abcde').join('-')
 const legacy=d('ttLegacy')
 legacy.open=true;legacy.ontoggle()
 d('ttKeyValue').value=key
 legacy.open=false;legacy.ontoggle()
 assert.equal(d('ttKeyValue').value,'')
 legacy.open=true;legacy.ontoggle()
 d('ttKeyValue').value=key
 d('ttClaim').checked=true
 await d('ttKeyForm').onsubmit({preventDefault(){}})
 const request=calls.find(c=>c.op==='tibo')
 assert.equal(request.action,'login')
 assert(request.claim)
 assert(!record.guest&&!d('ttLog').hidden)
 assert.equal(d('ttKeyValue').value,'')
 assert(!legacy.open)
 click('ttDay');await click('ttCopyCard')
 assert(!m.copied.some(x=>x.includes(key)))
 assert(!JSON.stringify(m.links).includes(request.key))
 await click('ttLogout');assert(record.guest)
})
test('A private guest cannot transfer local-only activity via the sign-in flow',async()=>{
 const m=make({gis:true,localOnly:true})
 m.click('ttUser');await frame()
 assert(m.d('ttCarry').hidden)
 m.d('ttClaim').checked=true
 m.g.login({credential:'mock'})
 await frame()
 assert.equal(m.calls.find(c=>c.op==='google').claim,false)
})
test('A first visit never displays a different guest number during assignment',()=>{
 const m=make(),{d}=m
 m.record.pendingName=true;m.record.name='tibo700';m.events.ttchange()
 assert.equal(d('ttAlias').textContent,'Guest')
 m.record.pendingName=false;m.record.name='tibo031';m.events.ttchange()
 assert.equal(d('ttAlias').textContent,'tibo031')
})
test('Desktop Today lists visitors before a timer, with one highlighted You across pages',async()=>{
 assert.ok(html.includes('>In room</span>')&&html.includes('>Focus</span>'))
 const me={name:'tibo051',spent:0,ms:0,rank:null}
 const rows=Array.from({length:50},(_,i)=>({name:'Visitor'+i,spent:i?0:6000,ms:i?0:4000,rank:i?null:1}))
 const m=make({desktop:true,query:p=>({ok:true,me,rows:p.offset?[me]:rows,total:51,nextOffset:p.offset?null:50})})
 const {d}=m
 m.roomMode();await frame()
 assert.equal(m.calls[0].period,'today')
 assert.equal(m.calls[0].offset,0)
 assert.equal(d('ttSize').textContent,'51 people today')
 assert.equal(d('ttPeople').children.length,50)
 assert.equal(d('ttPinned').children[0].attributes['data-me'],true)
 assert.equal(d('ttPinned').children[0].children[0].textContent,'–')
 assert.equal(d('ttPinned').children[0].children[2].textContent,'0:00')
 assert.equal(d('ttPinned').children[0].children[3].textContent,'0:00')
 assert.equal(m.calls[0].metric,'room')
 await m.click('ttMore')
 assert.equal(m.calls.at(-1).offset,50)
 assert.equal(d('ttPeople').children.length,51)
 assert.equal(d('ttPeople').children.filter(n=>n.attributes['data-me']).length,1)
 assert.equal(d('ttPinned').hidden,true)
 assert.equal(d('ttMore').hidden,true)
})
test('Focus suppresses the roster and ignores late replies, resetting to Today next day',async()=>{
 let release
 const m=make({desktop:true,query:()=>new Promise(done=>{release=done})})
 m.roomMode();m.roomMode(true)
 assert.equal(m.d('ttRoomBoard').attributes['aria-hidden'],'true')
 assert.equal(m.d('ttRoomBoard').attributes.inert,true)
 release({ok:true,rows:[{name:'Old',ms:50000,rank:1}]})
 await frame();m.events.ttchange()
 assert.equal(m.calls.length,1)
 assert.equal(m.d('ttPeople').children.length,0)
 m.roomMode(false);assert.equal(m.d('ttRoomBoard').attributes['aria-hidden'],'false')
 m.click('ttSideAll');assert.equal(m.calls.at(-1).period,'all')
 m.record.days.at(-1).date='2026-12-31';m.events.ttchange()
 assert.equal(m.calls.at(-1).period,'today')
})
test('Returning visitor waits for check-in, a private viewer never highlights a matching name',async()=>{
 const m=make({desktop:true,query:()=>({ok:true,rows:[{name:m.record.name,ms:0,rank:null}],me:null})})
 Object.assign(m.record,{awaitingVisit:true,online:false})
 m.events.ttchange();m.roomMode()
 assert.equal(m.calls.length,0)
 Object.assign(m.record,{awaitingVisit:false,online:true,listed:false})
 m.events.ttchange();await frame()
 assert.equal(m.calls.length,1)
 assert.equal(m.d('ttPinned').hidden,true)
 assert.equal(m.d('ttPeople').children[0].attributes['data-me'],undefined)
 assert.match(m.d('ttSideHint').textContent,/private/)
})
test('Personal time and My stats advance in seconds, independently of public reads',async()=>{
 const m=make({desktop:true})
 m.record.roomRunning=true
 m.timer(true);m.roomMode();await frame()
 m.click('dailyEntry')
 const table=m.d('ttTotals'),calendar=m.d('ttMap').children
 m.next(4000);m.timer(true);m.tick(1000)
 assert.equal(m.d('dailyLabel').textContent,'52m 04s')
 assert.equal(table.children[0].children[1].textContent,'1h 30m 04s')
 assert.equal(table.children[1].children[2].textContent,'1h 02m 04s')
 assert.equal(m.d('ttMap').children,calendar)
 assert.equal(m.calls.length,1)
 m.timer(false);m.next(5000);m.tick(1000)
 assert.equal(table.children[0].children[1].textContent,'1h 30m 05s')
 assert.equal(table.children[1].children[1].textContent,'52m')
})
test('A verified timer update supersedes an in-flight stale sidebar request and refreshes the expanded board',async()=>{
 const pending=[]
 const m=make({desktop:true,query:p=>new Promise(resolve=>pending.push(ms=>{
  const me={name:m.record.name,ms,spent:ms+30000,rank:1}
  resolve({ok:true,total:1,rows:[me],me})
 }))})
 const value=()=>m.d('ttPeople').children[0].children[3].textContent
 m.roomMode();m.timer(true)
 assert.equal(pending.length,1)
 m.record.timerUpdate=1;m.events.ttchange()
 assert.equal(pending.length,2)
 pending[1](5000);await frame()
 pending[0](0);await frame()
 assert.equal(value(),'0:05')
 assert.equal(m.d('ttPeople').children[0].children[2].textContent,'0:35')
 m.click('ttRanks');pending[2](5000);await frame()
 m.timer(false)
 assert.equal(pending.length,3)
 m.record.timerUpdate=2;m.events.ttchange()
 pending[3](64000);await frame()
 assert.equal(m.d('ttMine').children[2].textContent,'1:34')
 assert.equal(m.d('ttMine').children[3].textContent,'1:04')
 assert.equal(pending.length,4)
 m.click('dailyClose')
 pending[4](64000);await frame()
 assert.equal(value(),'1:04')
})
test('The visible list resumes after hidden timer progress and private timers never poll every second',async()=>{
 const m=make({desktop:true})
 m.roomMode();await frame();m.timer(true)
 m.hide(true);m.next(45000);m.record.timerUpdate=4;m.events.ttchange()
 m.tick(60000);assert.equal(m.calls.length,1)
 m.hide(false);await frame()
 assert.equal(m.calls.filter(c=>c.period==='today').length,2)
 const p=make({desktop:true,localOnly:true})
 p.roomMode();await frame();p.timer(true)
 for(let i=0;i<30;i++){p.next(1000);p.timer(true);p.tick(1000)}
 assert.equal(p.calls.length,1)
})
test('A timer update refreshes the authenticated row beyond the first 50 without collapsing loaded pages',async()=>{
 const rows=Array.from({length:65},(_,i)=>({name:'Guest'+i,spent:0,ms:0,rank:null}))
 let me=rows[64]
 const m=make({desktop:true,query:p=>({ok:true,me,rows:rows.slice(p.offset,p.offset+50),total:65,nextOffset:p.offset?null:50})})
 m.roomMode();await frame();await m.click('ttMore')
 m.d('ttScroll').scrollTop=2100
 me={...me,spent:7267000,ms:3667000,rank:1}
 rows.pop();rows.unshift(me)
 m.record.timerUpdate=1;m.events.ttchange();await frame()
 const people=m.d('ttPeople').children
 assert.equal(m.calls.length,3)
 assert.equal(m.calls.at(-1).offset,40)
 assert.equal(people.find(item=>item.attributes['data-me']).children[2].textContent,'2:01:07')
 assert.equal(people.find(item=>item.attributes['data-me']).children[3].textContent,'1:01:07')
 assert.ok(people.length>50)
 assert.equal(m.d('ttScroll').scrollTop,2100)
})
test('Time in the room leads, focus clocks stop at deadlines, and stale leases freeze',async()=>{
 const m=make({desktop:true,query:p=>{
  const me={name:m.record.name,rank:2,spent:3599000,ms:59000,roomLeft:9000,focusLeft:2100}
  const rows=[{name:'Reader',rank:1,spent:4000000,ms:0,roomLeft:65000,focusLeft:0},me]
  return {ok:true,rows,me,total:2}
 }})
 m.roomMode();await frame()
 const readings=node=>node.children.slice(2).map(el=>el.textContent)
 const list=m.d('ttPeople')
 assert.equal(m.d('ttPlace').textContent,'#2')
 assert.deepEqual(readings(list.children[1]),['59:59','0:59'])
 m.next(2000);m.tick(1000)
 assert.deepEqual(readings(list.children[0]),['1:06:42','0:00'])
 assert.deepEqual(readings(list.children[1]),['1:00:01','1:01'])
 m.next(5000);m.tick(1000)
 assert.deepEqual(readings(list.children[1]),['1:00:06','1:01'])
 m.next(5000);m.tick(1000)
 assert.deepEqual(readings(list.children[1]),['1:00:08','1:01'])
 assert.equal(m.calls.length,1)
 m.click('ttRanks');await frame()
 m.next(1000);m.tick(1000)
 assert.deepEqual(readings(m.d('ttMine')),['1:00:00','1:00'])
 assert.deepEqual(readings(m.d('ttRows').children[1]),['1:00:00','1:00'])
 assert.equal(m.calls.length,2)
 m.next(20000);m.tick(5000);await frame()
 assert.equal(m.calls.length,2)
 m.next(35000);m.tick(5000);await frame()
 assert.equal(m.calls.length,3)
 assert.ok(m.calls.every(c=>c.op==='board'&&c.metric==='room'))
})
test('Today and All time tick once per second, syncing once a minute even on duplicate notifications',async()=>{
 for(const period of ['today','all']){
  let elapsed=0
  const m=make({desktop:true,query:()=>({ok:true,rows:[{name:'Reader',rank:1,ms:elapsed,spent:elapsed+1000,roomLeft:130000,focusLeft:130000}]})})
  m.roomMode();await frame()
  if(period==='all'){m.click('ttSideAll');await frame()}
  const start=m.calls.length
  for(let s=1;s<=105;s++){
   elapsed+=1000;m.next(1000);m.tick(1000)
   if(s%5===0){m.tick(5000);m.events.ttchange();await frame()}
   const clock=n=>Math.floor(n/60)+':'+String(n%60).padStart(2,'0')
   assert.deepEqual(m.d('ttPeople').children[0].children.slice(2).map(x=>x.textContent),[clock(s+1),clock(s)])
   assert.equal(m.calls.length,start+Number(s>=55))
  }
 }
})
test('Board retries slow down on outage, preserve live clocks within leases, and recover immediately on manual retry',async()=>{
 let unavailable=false
 const m=make({desktop:true,query:()=>unavailable?{ok:false,error:'unavailable'}:{ok:true,rows:[{name:'Reader',spent:0,ms:0,roomLeft:130000,focusLeft:130000}]}})
 m.roomMode();await frame()
 unavailable=true
 const advance=async ms=>{m.next(ms);m.tick(1000);m.tick(5000);await frame()}
 await advance(60000)
 assert.equal(m.calls.length,2)
 await advance(55000)
 assert.equal(m.calls.length,2)
 assert.equal(m.d('ttPeople').children[0].children[3].textContent,'1:55')
 await advance(5000)
 assert.equal(m.calls.length,3)
 await advance(60000)
 assert.equal(m.calls.length,3)
 assert.equal(m.d('ttPeople').children[0].children[3].textContent,'2:10')
 assert.equal(m.d('ttSideRetry').hidden,false)
 unavailable=false
 await m.click('ttSideRetry')
 assert.equal(m.d('ttSideRetry').hidden,true)
 assert.equal(m.calls.length,4)
 await advance(60000)
 assert.equal(m.calls.length,5)
})
test('Daily winners and historical ranks use room totals and do not keep ticking',async()=>{
 const m=make({query:p=>({ok:true,rows:[{date:'2026-12-29',name:'Reader',spent:5432000,ms:33000,rank:1}]})})
 m.click('ttHall');await frame()
 const cells=m.d('ttRows').children[0].children
 assert.equal(cells[2].textContent,'1:30:32')
 assert.equal(cells[3].textContent,'0:33')
 assert.equal(m.d('ttFeatured').children[0].children[2].textContent,'1:30:32')
 m.next(25000);m.tick(5000);m.tick(1000)
 assert.equal(m.calls.length,1)
 assert.equal(m.calls[0].metric,'room')
 assert.equal(cells[2].textContent,'1:30:32')
})
test('Presence shares the 503 retry window between tabs and returns to 40s after a successful reply',async t=>{
 t.mock.timers.enable({apis:['Date','setTimeout'],now:1800000000000})
 let requests=0
 const store=new Map(),counts=[]
 const create=()=>vm.runInNewContext(snippet('function setupPresence(','// Tea Time\'s live station')+'\nsetupPresence(cafe)',{
  Date,setTimeout,clearTimeout,URL,crypto,AbortController,AbortSignal,
  cloudFeed:'https://example.com/feed.json',document:new EventTarget(),window:new EventTarget(),navigator:{},
  $:()=>null,localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},
  fetch:async()=>++requests<=2?new Response(null,{status:503}):Response.json({online:42,readers:10}),
  cafe:{setOnline:n=>counts.push(n)}
 })
 const a=create(),b=create()
 a.setActive(true);await frame()
 b.setActive(true);await frame()
 assert.equal(requests,1)
 const tick=async ms=>{t.mock.timers.tick(ms);await frame()}
 await tick(12000);await a.update()
 assert.equal(requests,1)
 await tick(28000)
 assert.equal(requests,2)
 await tick(40000);await b.update()
 assert.equal(requests,2)
 await tick(40000)
 assert.equal(requests,3)
 assert.equal(counts.at(-1),42)
 await tick(40000)
 assert.equal(requests,4)
})
test('Feed retries back off per Worker without disabling Pages or alternate feed sources',async()=>{
 let now=1800000000000,requests=0,saved=0,fallbacks=0,down=true
 const cloudFeed='https://example.com/feed.json'
 const snapshot=()=>({worker:{checkedAt:new Date(now).toISOString()},sources:[{name:'public',ok:true}]})
 const ctx={
  Date:class extends Date{static now(){return now}},cloudFeed,AbortSignal,console:{warn(){}},
  location:new URL('https://sidiment.github.io/Tibo-Clock/'),data:{posts:[{}]},latestScan(){},absorb(){},
  regular:null,ballotUI:null,alerts:{check(){}},pred:{},busy:false,freshness(){},
  requestFeed:async path=>{
   if(path===cloudFeed){requests++;if(down)throw Error(503)}
   else saved++
   return snapshot()
  },
  quick:async()=>{fallbacks++;return snapshot()}
 }
 vm.runInNewContext(snippet('let feedFailures=', 'setInterval(tick,1000)'),ctx)
 await ctx.refresh()
 now+=120000;await ctx.refresh()
 now+=120000;await ctx.refresh()
 assert.deepEqual([requests,saved,fallbacks],[2,3,3])
 down=false
 now+=120000;await ctx.refresh()
 now+=120000;await ctx.refresh()
 assert.deepEqual([requests,saved,fallbacks],[4,3,3])
})
