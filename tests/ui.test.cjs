const assert=require('node:assert/strict')
const test=require('node:test')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const read=p=>fs.readFileSync(path.join(process.env.RANK_SITE||path.join(__dirname,'..'),p),'utf8')
const html=read('index.html'),app=read('app.mjs')
const snippet=(a,b)=>{const i=app.indexOf(a),j=app.indexOf(b,i);assert(i>=0&&j>i);return app.slice(i,j)}
const code=snippet('function teaShortTime(','function mountDaily(')+snippet('function mountDaily(', '\n}')+'\n}\nconst journal=mountDaily();globalThis.testMode=journal.roomMode'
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
  nodes[id]=makeEl();nodes[id].hidden=t[0].includes(' hidden')
 }
 const d=id=>nodes[id]
 const days=Array.from({length:91},(_,i)=>({ms:0,spent:0,sessions:0,date:new Date(Date.UTC(2026,11,30-90+i)).toISOString().slice(0,10)}))
 Object.assign(days.at(-1),{ms:3120000,spent:5400000,sessions:2})
 Object.assign(days.at(-2),{ms:600000,spent:1380000,sessions:1})
 const data={guest:!signed,listed:!signed&&!localOnly,localOnly,online:!localOnly,saved:true,name:signed?'Toby':'matchafox_1234',
  todayMs:3120000,streak:2,yesterdayStreak:1,days,rank:localOnly?null:3,yesterdayRank:localOnly?null:8,total:{ms:3720000,spent:6780000,sessions:3}}
 const env={teaAvatar:{},URL,File,navigator:{clipboard:{async writeText(t){if(brokenCopy)throw Error('Permission denied');copied.push(t)}},share(o){files.push(o)},canShare(){return true}},
  document:{getElementById:d,createElement:makeEl,addEventListener(k,fn){listeners[k]=fn},body:makeEl()},
  TiboLog:{read:()=>({...data}),refresh:async()=>listeners.ttchange()},drawTiboCard:(_,s)=>drawn.push(s),
  teaNewFeature:(k,b)=>{b.dot=true;return ()=>{b.dot=false}},
  ttShareUrl:(url,stats)=>{links.push(stats);return url+'-public'},
  ttGoogle:()=>google,ttLogin:async carry=>{claim=carry;Object.assign(data,{name:'Toby',guest:false,listed:false});listeners.ttchange()},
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
  setTimeout:(fn,ms)=>{delayed.push({fn,ms});return delayed.length},clearTimeout(){},setInterval(){},
  addEventListener(k,fn){listeners[k]=fn}}
 if(desktop){
  env.matchMedia=()=>({matches:true})
  env.document.body.classList.contains=k=>k==='in-cafe'||k==='focus'&&env.quiet
 }
 env.window=env
 const g={}
 let auth=''
 if(gis){
  const storage=new Map()
  auth=snippet('const {ttSigned,ttLocalOnly','// Tea Time • Pacific study days').replace(/const audience='[^']*'/,"const audience='mock.apps.googleusercontent.com'")
  const id={initialize(o){g.login=o.callback;g.nonce=o.nonce},renderButton(box){g.box=box.id},disableAutoSelect(){g.disabled=true}}
  Object.assign(env,{crypto,AbortSignal,Event,google:{accounts:{id}},cloudFeed:'https://tibo.example.org/',location:new URL('https://sidiment.github.io/Tibo-Clock/'),
   dispatchEvent(e){listeners[e.type]?.(e)},
   localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
   fetch:async(url,params)=>{
    const body=JSON.parse(params.body)
    if(body.op==='board')return Response.json({ok:true,rows:[]})
    calls.push(body)
    if(body.op==='challenge')return Response.json({ok:true,nonce:'a'.repeat(64)})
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
 return {g,d,roomMode:(quiet=false)=>{env.quiet=quiet;env.testMode()},click:id=>d(id).click(),record:data,delayed,events:listeners,drawn,calls,copied,links,files,claim:()=>claim,download:()=>download}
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
 d('ttClaim').checked=true;await click('ttLogin');assert.equal(m.claim(),true)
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
 assert.equal(g.nonce,'a'.repeat(64))
 assert(d('ttLogin').hidden)
 assert(!d('ttLogin').disabled)
 const stale=g.login
 click('ttDay')
 g.login({credential:'synthetic'})
 await frame()
 assert.equal(calls.length,1)
 click('ttProfile')
 d('ttClaim').checked=true
 g.login({credential:'synthetic'})
 await frame();await frame()
 assert.equal(calls[1].op,'google')
 assert(calls[1].claim)
 assert.equal(calls[1].nonce,g.nonce)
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
test('First-party key login requires a saved key and clears the secret before sharing',async()=>{
 const m=make({gis:true}),{d,click,record,calls}=m
 click('ttUser');click('ttCreate')
 const key=d('ttKeyOut').value
 assert.match(key,/^tt(-[a-f0-9]{5}){8}$/)
 assert(d('ttRegister').disabled)
 assert(!d('ttNewKey').hidden)
 d('ttSaved').checked=true;d('ttSaved').onchange()
 d('ttClaim').checked=true;await click('ttRegister')
 const request=calls.find(c=>c.op==='tibo')
 assert.equal(request.action,'create');assert(request.claim)
 assert(!record.guest)
 assert.equal(d('ttKeyOut').value,'')
 click('ttDay');await click('ttCopyCard')
 assert(!m.copied.some(x=>x.includes(key)))
 assert(!JSON.stringify(m.links).includes(request.key))
 await click('ttLogout')
 assert(record.guest)
 click('ttProfile')
 d('ttKeyValue').value=key
 await d('ttKeyForm').onsubmit({preventDefault(){}})
 assert.equal(calls.filter(c=>c.op==='tibo').at(-1).action,'login')
 assert(!record.guest);assert(!d('ttLog').hidden)
 assert.equal(d('ttKeyValue').value,'')
})
test('A first visit never displays a different guest number during assignment',()=>{
 const m=make(),{d}=m
 m.record.pendingName=true;m.record.name='tibo700';m.events.ttchange()
 assert.equal(d('ttAlias').textContent,'Guest')
 m.record.pendingName=false;m.record.name='tibo031';m.events.ttchange()
 assert.equal(d('ttAlias').textContent,'tibo031')
})
test('Desktop Today lists visitors before a timer, with one highlighted You across pages',async()=>{
 assert.ok(html.includes('>Verified focus</span>'))
 const me={name:'tibo051',ms:0,rank:null}
 const rows=Array.from({length:50},(_,i)=>({name:'Visitor'+i,ms:i?0:4000,rank:i?null:1}))
 const m=make({desktop:true,query:p=>({ok:true,me,rows:p.offset?[me]:rows,total:51,nextOffset:p.offset?null:50})})
 const {d}=m
 m.roomMode();await frame()
 assert.equal(m.calls[0].period,'today')
 assert.equal(m.calls[0].offset,0)
 assert.equal(d('ttSize').textContent,'51 people today')
 assert.equal(d('ttPeople').children.length,50)
 assert.equal(d('ttPinned').children[0].attributes['data-me'],true)
 assert.equal(d('ttPinned').children[0].children[0].textContent,'–')
 assert.equal(d('ttPinned').children[0].children[2].textContent,'0m')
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
