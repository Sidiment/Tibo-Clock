import {forecast} from './forecast.mjs?v=5'
import {analyze} from './engine.mjs?v=5'
import {quick} from './quick.mjs'

const $=id=>document.getElementById(id)
const esc=s=>String(s??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]))
const icon=n=>'<svg aria-hidden="true"><use href="#'+n+'"/></svg>'
const ext=(u,t)=>'<a target="_blank" rel="noopener noreferrer" href="'+esc(u)+'">'+esc(t)+icon('out')+'</a>'
const original=(p,label='Open on X')=>ext('https://x.com/'+encodeURIComponent(p.author||'thsottiaux')+'/status/'+encodeURIComponent(p.id),label)
const fmt=new Intl.DateTimeFormat('en-US',{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit',timeZoneName:'short'})
const rowFmt=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'})
const stamp=t=>fmt.format(new Date(t)).replace(' at ',' · ')
const label={reset:'Reset',promo:'Offer',event:'Event',other:'Post'}
const data={posts:[],sources:[],observations:[]}
let pred,filter='all',limit=6,lastText,toastTimer,checked=0,online=false,busy=false,isLocal=false,attempts=[]
function toast(text){
 $('toast').textContent=text;$('toast').hidden=false;clearTimeout(toastTimer)
 toastTimer=setTimeout(()=>$('toast').hidden=true,4200)
}
function dialog(title,body){
 $('detail').innerHTML='<h2>'+esc(title)+'</h2>'+body
 $('dialog').showModal();$('dialog').scrollTop=0
}
$('close').onclick=()=>$('dialog').close()
$('dialog').onclick=e=>{if(e.target===$('dialog')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('dialog').close()}}
function quote(p,title){
 if(!p)return ''
 return '<h3>'+esc(title)+' '+(p.id?original(p,'@'+(p.author||'thsottiaux')):'')+'</h3>'+
 (p.at?'<small>'+stamp(p.at)+'</small>':'')+'<div class="words">'+(p.text?'':'Summary · ')+esc(p.text||p.summary||'Text unavailable')+'</div>'
}
function showPost(p){
 const o=data.observations.find(x=>x.id===p.id)
 dialog('Post details',quote(p.root,'Thread')+quote(p.parent,'Replying to')+
 (p.isReply&&!p.parent?'<small>The parent post wasn’t available. '+(p.parentId?original({author:p.replyTo||'i',id:p.parentId}):'')+'</small>':'')+
 quote(p,p.isReply?'Reply from':'Post by')+
 '<div class="explain">'+esc(p.analysis.reason)+'</div>'+
 (o?'<p>Reset observed on a sample account on '+stamp(o.at)+'.</p>':'')+
 '<small>Source · '+esc(p.source)+(p.scores?' · Context scored by '+esc(p.scores.model||'MobileBERT'):' · Text and context rules')+'</small>'+original(p))
}
$('why').onclick=()=>{
 if(!pred)return showSources()
 dialog('Why this estimate?', '<p>'+esc(pred.reason)+'</p>'+quote(pred.prior,'Earlier post')+quote(pred.post,'Signal')+
 (pred.post?.parent?quote(pred.post.parent,'Replying to'):'')+
 (pred.sample.length?'<h3>Observed resets</h3>'+pred.sample.map(o=>'<div>'+original(o,stamp(o.at))+'</div>').join(''):'')+
 '<small>This tracks public announcements. Resets may reach individual accounts at different times.</small>'+ext('https://chatgpt.com/codex/settings/usage','Check my usage'))
}
function list(){
 for(const b of $('tabs').children)b.setAttribute('aria-pressed',b.dataset.tab===filter)
 const rows=data.posts.filter(p=>filter==='all'||filter===p.analysis.category)
 $('list').innerHTML=rows.slice(0,limit).map(p=>{
  const a=p.analysis, observed=data.observations.some(o=>o.id===p.id)
  const tag=observed?'Observed':a.status==='confirmed'?'Confirmed':a.status==='forecast'?'Forecast':p.id===pred.post?.id&&pred.mode==='anytime'?'Signal':p.isReply&&a.category==='other'?'Reply':label[a.category]
  return '<button class="item" data-id="'+p.id+'" title="See context and original post"><time datetime="'+esc(p.at)+'">'+rowFmt.format(new Date(p.at))+'</time><span class="body">'+(p.text?'':'<small>Summary · </small>')+esc(p.text||p.summary)+'</span><em class="'+a.category+'">'+tag+'</em>'+icon('arrow')+'</button>'
 }).join('')||'<div class="empty">No matching posts yet.</div>'
 $('more').hidden=rows.length<=limit
}
$('list').onclick=e=>{const id=e.target.closest('button')?.dataset.id;if(id)showPost(data.posts.find(p=>p.id===id))}
$('more').onclick=()=>{limit+=12;list()}
$('tabs').onclick=e=>{if(e.target.dataset.tab){filter=e.target.dataset.tab;limit=6;list()}}
const glyph={
 A:'3c 7e c3 c3 c3 ff ff c3 c3 c3',N:'c3 e3 f3 f3 db db cf cf c7 c3',
 Y:'c3 c3 c3 66 66 3c 18 18 18 18',T:'ff ff 18 18 18 18 18 18 18 18',
 I:'7e 7e 18 18 18 18 18 18 7e 7e',M:'c3 e7 ff ff db db c3 c3 c3 c3',
 E:'ff ff c0 c0 fe fe c0 c0 ff ff'
}

const digits=[
'7e c3 c3 c3 c3 c3 c3 c3 c3 7e',
'18 38 78 18 18 18 18 18 18 7e',
'7e c3 03 03 0e 38 60 c0 c0 ff',
'7e c3 03 03 3e 03 03 03 c3 7e',
'06 0e 1e 36 66 c6 ff 06 06 06',
'ff c0 c0 c0 fe 03 03 03 c3 7e',
'3e 60 c0 c0 fe c3 c3 c3 c3 7e',
'ff 03 06 06 0c 18 18 30 30 30',
'7e c3 c3 c3 7e c3 c3 c3 c3 7e',
'7e c3 c3 c3 c3 7f 03 03 06 7c']
function pixels(s){
 let x=0,d=''
 for(const c of s){
  if(c===':'){d+='M'+(x+1)+' 2h2v2h-2zM'+(x+1)+' 6h2v2h-2z';x+=5;continue}
  (glyph[c]||digits[c]).split(' ').forEach((row,y)=>{
   const bits=parseInt(row,16).toString(2).padStart(8,'0')
   for(const run of bits.matchAll(/1+/g))d+='M'+(x+run.index)+' '+y+'h'+run[0].length+'v1h-'+run[0].length+'z'
  })
  x+=9.2
 }
 return '<svg viewBox="0 0 '+(x-1.2)+' 10" preserveAspectRatio="none" aria-hidden="true"><path d="'+d+'"/></svg>'
}
const pad=v=>String(v).padStart(2,'0')
// Original pixel sprite. Paws strike in alternating arcs, keys recoil, code scrolls up the display.
const canvas=$('cat'),ctx=canvas.getContext('2d')
const ink='#311b30',cream='#fff6da',gold='#ffab43',rust='#e36128',red='#fc4030',dark='#564057'
let level=0,paused=matchMedia('(prefers-reduced-motion:reduce)').matches,phase=0,prev=0,drawn=-1
function sprite(step){
 const box=(x,y,w,h,c=ink)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h)}
 const plus=(x,y,c)=>{box(x,y-2,1,5,c);box(x-2,y,5,1,c)}
 ctx.clearRect(0,0,66,52)
 const bob=level>1?[0,-1,-1,0,1,0,0,0][step%8]:0
 box(5,46,55,2,'#a857535c');box(12,48,42,1,'#a8575340')
 if(level>=3){
  for(let i=0;i<10;i++){
   const x=30+3*i,h=4+((i*73+Math.floor(step/3)*19)%13)
   box(x,34-h,4,h+5,rust);box(x+1,32-h,2,5,rust);box(x,39-h,3,h, gold)
  }
  plus(26,9+(step%6),cream);plus(58,15-(step%7),cream)
 }
 if(level===4){
  for(let i=0;i<5;i++){
   const j=(i*7+Math.floor(step/2))%16
   box(33+6*i,17-j,2,2,j>10?cream:rust)
  }
  box(57,7,2,5,ink);box(57,13,2,2,ink);box(61,5,2,6,ink);box(61,12,2,2,ink)
 }
 // Cat leaning into its laptop.
 ctx.save();ctx.translate(0,bob)
 box(32,26,19,16);box(29,31,24,12);box(32,30,18,11,cream);box(46,30,5,10,gold)
 box(28,17,26,12);box(30,15,22,16);box(32,13,18,19)
 for(const x of [29,46]){
  box(x,9,6,10);box(x+1,8,3,2);box(x+2,11,5,5)
  box(x+2,11,2,6,'#ff927b');box(x+4,14,2,3,cream)
 }
 box(30,18,22,10,cream);box(32,15,18,14,cream);box(34,28,14,2,cream)
 box(41,15,9,3,gold);box(45,17,6,3,gold);box(49,19,3,3,gold)
 box(30,16,5,3,gold);box(31,20,3,4);box(41,20,3,4)
 if(level>1){box(30,18,3,2);box(33,19,2,2);box(41,18,4,2);box(39,19,2,2)}
 box(30,24,4,1,'#fb8978');box(43,24,4,1,'#fb8978')
 box(36,24,3,1);box(35,25,5,3);box(36,26,3,2,'#fc6662')
 box(32,30,17,2);box(34,30,13,1,red)
 if(level>1){box(48,21,2,4,'#5da7d3');box(47,23,4,2,'#5da7d3')}
 ctx.restore()
 box(10,40,44,6);box(12,42,39,2,'#aea2bf')
 for(let i=0;i<9;i++)box(22+i*3,39,2,2)
 for(const i of [0,1]){
  const a=(step+4*i)%8,dy=[0,1,4,6,6,3,1,0][a],x=24+11*i-Math.floor(dy/3),y=29+dy
  box(x+3,y-1,7,4);box(x,y,10,6);box(x+1,y+6,7,1)
  box(x+2,y+1,7,4,cream);box(x+6,y+1,3,3,gold)
  if(level>=2&&dy===6){box(x-3,y-2,2,4,'#ffef70');box(x+2,42,3,1,cream)}
 }
 // Chunky laptop with a tiny live terminal.
 for(let y=0;y<16;y++){
  const x=3+Math.floor(y/4)
  box(x,26+y,19,1)
  if(y>1&&y<14)box(x+2,26+y,15,1,'#473851')
 }
 for(let row=0;row<4;row++){
  const n=(Math.floor(step/3)+row)%5
  const x=7+row
  box(x,29+row*3,2,1,'#f98874');box(x+3,29+row*3,3+n,1,n%2?'#80edd0':'#fff3a6')
 }
 box(9,41,15,2,dark)
 if(level>0){plus(8,17+Math.floor(step/4)%3,cream);box(16,18,2,4,rust);box(19,19,2,2,rust)}
}
function play(ms){
 const interval=[150,99,69,46,31][level]
 if(!paused&&ms-prev>=interval){phase++;prev=ms}
 if(drawn!==phase){sprite(phase);drawn=phase}
 if(!paused)requestAnimationFrame(play)
}
function catLabel(){$('meme').title=(paused?'Play':'Pause')+' coding cat';$('meme').setAttribute('aria-label',$('meme').title)}
$('meme').onclick=()=>{paused=!paused;catLabel();if(!paused)requestAnimationFrame(play)}
catLabel();play(0)
function tick(){
 if(!pred)return
 const now=Date.now()
 if(pred.until&&now>=pred.until){render();return}
 if(pred.observedAt){
  const n=Math.max(0,Math.floor((now-pred.observedAt)/1000))
  const text=[Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(pad).join(':')
  level=0
  if(text!==lastText){
   lastText=text
   $('timer').innerHTML=pixels(text)
   $('timer').setAttribute('aria-label',text+' ago')
  }
  return
 }
 const n=Math.ceil((pred.target-now)/1000)
 const active=pred.mode==='anytime'
 const text=active?'ANYTIME':n>0?[Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(pad).join(':'):'Awaiting news'
 level=active?4:n<=0?0:n<300?4:n<1800?3:n<7200?2:n<21600?1:0
 if(text!==lastText){
  const ended=lastText&&lastText.includes(':')&&n<=0&&!active
  lastText=text
  $('timer').innerHTML=n>0||active?pixels(text):esc(text)
  $('timer').setAttribute('aria-label',text)
  if(ended){render();refresh()}
 }
}
function render(){
 if(!data.posts.length)return
 pred=forecast(data)
 const rollout=data.posts.find(x=>x.analysis?.rollout)
 const seen=data.observations[0]
 if(pred.mode==='history'&&rollout&&seen&&Date.parse(seen.at)>=Date.parse(rollout.at)){
  pred={mode:'observed',target:0,observedAt:Date.parse(seen.at),post:rollout,sample:[seen],
    reason:'Time since a sample account received the reset. Individual accounts may update at different times. No new reset time has been announced.'}
 }
 const p=pred.post
 const live=pred.target>Date.now()
 const anytime=pred.mode==='anytime'
 const why='<button id="reason">Why? '+icon('arrow')+'</button>'
 const title=$('why').firstChild
 if(title)title.nodeValue=pred.observedAt?'Time since observed reset ':p?.analysis?.rollout&&live?'Rollout deadline ':'Next Codex reset '
 if(pred.observedAt){
   $('evidence').textContent='Reset observed · '+rowFmt.format(pred.observedAt)
   $('credit').innerHTML=original(rollout,'Tibo on X')+' · '+rowFmt.format(new Date(rollout.at))+why
 }else if(anytime&&p){
   const body=p.text||p.summary||'Open on X'
   $('evidence').innerHTML=original(p,(p.text?'“':'')+body.slice(0,36)+(body.length>36?'…':'')+(p.text?'”':''))
   $('credit').innerHTML=stamp(p.at)+why
 }else if(p?.analysis?.rollout && pred.mode==='by'){
   $('evidence').textContent=live?'Rolling out by '+new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(pred.target):'Deadline passed · awaiting confirmation'
   $('credit').innerHTML=original(p,'Tibo on X')+' · '+rowFmt.format(new Date(p.at))+why
 }else{
   const kind=({history:'Estimate',by:'By',day:'Estimate',at:'Announced',around:'Around'})[pred.mode]
   $('evidence').textContent=live?kind+' · '+stamp(pred.target):pred.target?'Estimate passed · awaiting confirmation':'No new time announced'
   $('credit').innerHTML=(p?original(p,'Source post'): 'Based on observed intervals')+why
 }
 $('reason').onclick=$('why').onclick
 tick();list()
}
function merge(old,arr){
 const map=new Map(old.map(p=>[p.id,p]))
 for(const p of arr){
  if(!/^\d{15,19}$/.test(p.id)||!Number.isFinite(Date.parse(p.at)))continue
  const prev=map.get(p.id),item={...prev,...p}
  if(prev?.text&&!p.text)item.text=prev.text
  if(prev?.summary&&!p.summary)item.summary=prev.summary
  if(!p.scores&&prev&&['text','parent','root'].some(k=>JSON.stringify(prev[k])!==JSON.stringify(item[k])))delete item.scores
  map.set(p.id,item)
 }
 return [...map.values()].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))
}
function absorb(d){
 data.posts=merge(data.posts,d.posts)
 data.observations=merge(data.observations,d.observations)
 data.posts.forEach(p=>p.analysis=analyze(p))
 if(d.updatedAt){data.updatedAt=d.updatedAt;data.model=d.model}
 for(const s of d.sources){
  const prior=data.sources.find(o=>o.name===s.name)
  if(!prior)data.sources.push({...s})
  else if(s.ok&&(!prior.ok||!prior.at||Date.parse(s.at)>=Date.parse(prior.at)))Object.assign(prior,s)
 }
 render()
}
let workerCheck=0
function latestScan(){return Math.max(0,...data.sources.filter(s=>s.name!=='GitHub Pages'&&s.ok&&s.at&&Date.parse(s.at)<=Date.now()+60000).map(s=>Date.parse(s.at)))}
function freshness(){
 if(!checked)return
 const stamp=latestScan(),age=Math.max(0,Math.floor((Date.now()-checked)/1000))
 const stale=!stamp||Date.now()-stamp>1800000
 $('fresh').className=!online?'off':stale?'warn':''
 $('fresh').querySelector('span').textContent=!online?'Offline snapshot':stale?'Feed delayed':age<15?'Just checked':age<60?'Checked '+age+'s ago':'Checked '+Math.floor(age/60)+'m ago'
}
function showSources(){
 const check=checked?'Last check · '+stamp(checked):'Checking sources…'
 const scan=latestScan()
 const providers=data.sources.map(s=>{
  const fresh=attempts.find(f=>f.name===s.name)
  return '<small>'+esc(s.name)+' · '+(fresh&&!fresh.ok?'Unavailable this check':!s.ok?'Unavailable':s.at?stamp(s.at):'No timestamp provided')+'</small>'
 }).join('')
 dialog('Feed status','<p>'+check+'</p><div class="explain">'+(scan?'Latest upstream scan · '+stamp(scan):'Source timestamp unavailable')+'</div>'+
 (workerCheck?'<small>Cloudflare last checked · '+stamp(workerCheck)+'</small>':'')+
 '<p>Refresh checks public indexes of '+ext('https://x.com/thsottiaux/with_replies','Tibo’s posts and replies')+'. These can lag behind X or miss posts.</p>'+providers+
 '<p>'+ext('https://codex-reset.com/api/feed','Codex Reset')+' · '+ext('https://github.com/PengZoneLab/thsottiaux-Tibo-x-monitor','PengZoneLab')+' · '+ext('https://docs.fxembed.com/','FxEmbed')+'</p>'+
 (isLocal?'<p>Local server · '+esc(data.model?.name||'Rules')+'</p>':'<p>Cloudflare checks every two minutes. This page checks every two minutes while visible or when alerts are on. Browsers may pause background checks. GitHub Actions is scheduled every ten minutes to score posts with MobileBERT. Runs may be delayed.</p>')+
 '<small>'+(data.updatedAt?'Saved feed · '+stamp(data.updatedAt)+'<br>':'')+data.posts.filter(p=>p.scores).length+' of '+data.posts.length+' posts have model scores. Text rules and reviewed posts determine precise timing.</small>'+
 (data.observations.length?'<small>Last sample reset · '+stamp(data.observations[0].at)+'</small>':''))
}
$('fresh').onclick=$('sources').onclick=showSources
async function requestFeed(path,opts={}){
 const r=await fetch(path,{cache:'no-store',signal:AbortSignal.timeout(10000),...opts})
 if(!r.ok)throw Error(r.status)
 const body=await r.json()
 if(!body.posts?.length||!Array.isArray(body.sources)||!Array.isArray(body.observations))throw Error('Invalid snapshot')
 return body
}
const cloudFeed='https://tibo-time.2230252278.workers.dev/feed.json'
const ballotUI=setupBallot()
const alerts=setupAlerts()
async function refresh(manual=false){
 if(busy)return
 busy=true;$('sync').disabled=true;$('sync').querySelector('span').textContent='Checking…'
 const ids=new Set(data.posts.map(p=>p.id))
 const prior=latestScan()
 let success=false,backup=null
 attempts=[]
 try{
  workerCheck=0
  if(location.origin==='https://sidiment.github.io'){
   try{
    const started=Date.now()
    const cloud=await requestFeed(cloudFeed,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(4500)})
    ballotUI?.accept(cloud.poll,started)
    const t=Date.parse(cloud.worker?.checkedAt)
    const age=Date.now()-t
    if(age>=-60000&&age<300000&&!cloud.stale&&cloud.sources.some(s=>s.ok&&s.name!=='GitHub Pages')){
     absorb(cloud)
     workerCheck=t;attempts=cloud.sources;success=true
    }else if(Number.isFinite(t)&&age>=-60000)backup=cloud
   }catch(e){console.warn('Cloudflare unavailable',e)}
  }
  if(!success){
   try{
    const saved=await requestFeed('./feed.json?check='+Date.now())
    isLocal=saved.local===true&&['127.0.0.1','localhost'].includes(location.hostname)
    if(!data.updatedAt||Date.parse(saved.updatedAt)>=Date.parse(data.updatedAt))absorb(saved)
   }catch(e){console.warn('Saved feed unavailable',e)}
   // A stale but intact D1 snapshot is preferable to an empty page on first load.
   if(backup&&!data.posts.length)absorb(backup)
  }
  if(manual||!success){
   const d=isLocal?await requestFeed('./api/refresh',{method:'POST',signal:AbortSignal.timeout(105000)}):await quick(data.posts)
   const live=!d.stale&&d.sources.some(s=>s.ok)
   if(!success)attempts=d.sources
   if(live){absorb(d);success=true}
  }
 }catch(e){console.warn('Live check failed',e)}
 finally{
  online=success;checked=Date.now();busy=false;$('sync').disabled=false;$('sync').querySelector('span').textContent='Refresh';freshness()
  ballotUI?.missing()
  if(success)alerts.check(data,pred)
  if(!data.posts.length){$('timer').textContent='Unavailable';$('evidence').textContent='Could not reach any sources. Try Refresh.'}
  if(manual){
   const count=data.posts.filter(p=>!ids.has(p.id)).length
   const newer=latestScan()>prior
   toast(!success?'Live check unavailable. Keeping the saved feed.':count?count+' new post'+(count===1?'':'s')+'.':(newer?'No new posts.':'No newer data.')+(latestScan()?' Last source scan · '+stamp(latestScan()):''))
  }
 }
}
$('sync').onclick=()=>{refresh(true);visitorCount()}
setInterval(tick,1000);setInterval(freshness,5000)
// Distribute reads across the seconds following each even-minute cron tick.
const period=120000
const pollPhase=28000+Math.floor(Math.random()*16000)
function poll(){
 setTimeout(()=>{
  if(!document.hidden||alerts.enabled())refresh()
  poll()
 },period-(Date.now()-pollPhase)%period)
}
poll()
document.addEventListener('visibilitychange',()=>{if(!document.hidden){tick();if(Date.now()-checked>30000)refresh()}})
refresh()

// Votes closed when the rollout started. Reactions are a separate, reversible check-in.
function setupBallot(){
 const box=$('poll')
 if(!box||location.origin!=='https://sidiment.github.io'||!box.querySelectorAll)return
 const endpoint=new URL('/poll',cloudFeed)
 let latest,linked=false,previous=0
 const label=n=>n.toLocaleString('en-US')+(n===1?' vote':' votes')
 const asked='2026-12-30T00:08:58.273Z'
 async function showHistory(){
  const r=latest?.history?.find(x=>x.round===1)
  if(!r)return
  const breakdown=['now','wait','skip'].map((k,i)=>'<div class="goalRow"><b>'+['Reset now','Give me time','Skip this one'][i]+'</b><span>'+r.counts[k]+' · '+(r.total?r.counts[k]*100/r.total:0).toFixed(1)+'%</span></div>').join('')
  dialog('Round 1 · '+label(r.total),'<small>Voting closed · '+stamp(r.at)+'</small><div class="explain">'+breakdown+'</div>'+
   '<h3>Reset timeline</h3>'+original({id:'2138064766333804799'},"Tibo’s question")+'<small>'+stamp(asked)+'</small>'+
   original({id:'2138086935554113935'},'Rollout announced')+'<small>'+stamp('2026-12-30T01:37:03.827Z')+'</small>'+
   '<div id="resetStamp">Checking for a reset…</div>'+
   '<small>The heatmap shows when people tapped “Got mine!” One response per browser. You can change it. Individual accounts may update at different times.</small>')
  const node=$('resetStamp')
  try{
   const res=await fetch(endpoint.href+'?resets=1',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(6000)})
   if(!res.ok)throw Error()
   const {resets}=await res.json()
   node.innerHTML=resets.map(o=>{
    const minutes=Math.max(0,Math.round((Date.parse(o.at)-Date.parse(o.priorAt))/60000))
    const wait=(minutes>=60?Math.floor(minutes/60)+'h ':'')+minutes%60+'m'
    return '<h3>Sample account reset</h3>'+original(o,stamp(o.at))+'<small>'+wait+(o.priorAt===asked?' after Tibo’s question':' since the last reset')+' · '+label(o.total)+' at detection</small>'
   }).join('')||'<small>Waiting for a sample account to report a reset.</small>'
  }catch{node.textContent='Reset history unavailable.'}
 }
 const panel=setupCelebration(showHistory)
 function accept(t,started=Date.now()){
  if(started<previous||!t?.closed||!t.reactions)return
  latest=t;previous=started
  panel.render(t,started)
  if(!linked && /^#(rounds|round-1|review-round-1)$/.test(location.hash)&&!$('dialog').open){
   linked=true
   showHistory()
  }
 }
 async function reload(){
  const start=Date.now()
  try{
   const res=await fetch(endpoint,{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(6500)})
   if(res.ok)accept(await res.json(),start)
  }catch{}
  if(!latest){
   box.hidden=false
   box.innerHTML='<button type="button" class="retryReports">Reload community reports ↻</button>'
   box.querySelector('button').onclick=reload
  }
 }
 return {accept,missing(){if(!latest)reload()}}
}

// Bucket only real reports. Earlier and future time slots have no invented counts.
function renderHeat(box,t){
 const track=box.querySelector('.heat')
 const map=new Map((Array.isArray(t.heat)?t.heat:[]).filter(r=>Array.isArray(r)&&Number.isSafeInteger(r[0])&&Number.isSafeInteger(r[1])&&r[1]>0))
 const first=Date.parse(t.history?.[0]?.at)
 if(!track||!Number.isFinite(first))return
 const min=60000, n=30, now=Date.now(), start=Math.floor(first/(5*min))*5*min
 const end=Math.max(now,...map.keys())
 const step=([1,2,5,10,15,30,60,120,240,480,720,1440].find(m=>start+n*m*min>end)||Math.ceil((end-start+1)/n/min))*min
 const values=Array(n).fill(0)
 for(const [time,count] of map){
  const idx=Math.floor((time-start)/step)
  if(idx>=0&&idx<n)values[idx]+=count
 }
 const fmt=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',hour:'numeric',minute:'2-digit',...(step>=3600000?{month:'short',day:'numeric'}:{})})
 const last=Math.max(0,Math.min(n-1,Math.floor((end-start)/step)))
 const peak=Math.max(...values)
 const caption=box.querySelector('.heat-info')
 const detail=i=>{
  const ms=start+i*step
  return fmt.format(ms)+(step>min?' – '+fmt.format(ms+step-min):'')+' PT · '+
   (ms+step<=first?'Before check-ins':i>last?'Upcoming':values[i]+' report'+(values[i]===1?'':'s'))
 }
 const summary=peak?'Peak · '+detail(values.indexOf(peak)):'No reports yet'
 const show=i=>{
  const v=Math.max(0,Math.min(n-1,i))
  track.setAttribute('aria-valuenow',v)
  track.setAttribute('aria-valuetext',detail(v))
  for(const [j,b] of [...track.children].entries())b.classList.toggle('probe',j===v)
  caption.textContent=detail(v)
 }
 const reset=()=>{
  for(const b of track.children)b.classList.remove('probe')
  caption.textContent=summary
 }
 track.innerHTML=values.map((v,i)=>{
  const state=v?'hot'+Math.ceil(v*4/peak):start+(i+1)*step<=first?'before':i>last?'future':'zero'
  return '<i class="'+state+(i===last?' current':'')+'" data-cell="'+i+'" title="'+esc(detail(i))+'"></i>'
 }).join('')
 track.setAttribute('aria-valuenow',last)
 track.setAttribute('aria-valuetext',detail(last))
 box.querySelector('.heat-labels').innerHTML=[0,10,20,29].map(i=>'<span>'+esc(fmt.format(start+i*step))+'</span>').join('')
 box.querySelector('.heat-scale').textContent=step===min?'Reports per minute · PT':'Reports per '+step/min+' min · PT'
 box.querySelector('.closed-stamp').textContent='Closed '+rowFmt.format(first)
 reset()
 track.onpointerover=track.onclick=e=>{if(e.target.dataset.cell!==undefined)show(+e.target.dataset.cell)}
 track.onpointerleave=e=>{if(e.pointerType==='mouse')reset()}
 track.onfocus=()=>show(+track.getAttribute('aria-valuenow'))
 track.onblur=reset
 track.onkeydown=e=>{
  const i=+track.getAttribute('aria-valuenow'),x={ArrowLeft:i-1,ArrowRight:i+1,Home:0,End:n-1}[e.key]
  if(x!==undefined){e.preventDefault();show(x)}
 }
}

// Independent of the original ballot. The closed tally remains a snapshot.
function setupCelebration(showHistory){
 const box=$('poll'), poll='rollout-2138086935554113935', key='tibo-time-'+poll
 const endpoint=new URL('/poll',cloudFeed)
 const choices=['got','waiting'], count=n=>Number.isSafeInteger(n)&&n>=0
 const read=()=>{try{return JSON.parse(localStorage.getItem(key))||{}}catch{return {}}}
 const valid=t=>t?.closed===true&&t.poll==='reset-v1'&&choices.every(k=>count(t.reactions?.[k]))
 const format=n=>n.toLocaleString('en-US')
 let buttons, saving=false, previous=0, responses
 function paint(){
  const saved=read()
  for(const b of buttons){
   const vote=b.dataset.vote, n=b.querySelector('strong'), value=format(responses[vote])
   if(n.textContent!==value)n.textContent=value
   b.setAttribute('aria-pressed',String(!saved.pending&&saved.vote===vote))
   b.disabled=saving
  }
 }
 function burst(b){
  if(paused||matchMedia('(prefers-reduced-motion:reduce)').matches||!b.animate)return
  const r=b.getBoundingClientRect(), got=b.dataset.vote==='got'
  const colors=got?['#f07241','#ffbe26','#38bc8b','#986af5']:['#8767ed','#bf80ee','#ec7291']
  for(let i=0;i<(got?18:9);i++){
   const particle=document.createElement('span'), direction=Math.random()-.5
   particle.setAttribute('aria-hidden','true')
   particle.style.cssText='pointer-events:none;position:fixed;z-index:10;left:'+(r.left+r.width/2)+'px;top:'+(r.top+r.height/2)+'px;color:'+colors[i%colors.length]+';'+(got?'background:currentColor;width:6px;height:10px;border-radius:2px':'font-size:16px')
   if(!got)particle.textContent='♥'
   document.body.append(particle)
   const x=direction*Math.min(240,r.width), y=45+Math.random()*60
   const move=(a,c,d)=>'translate('+a+'px,'+c+'px) rotate('+d+'deg)'
   const anim=particle.animate([{transform:move(0,0,0),opacity:1},
    {transform:move(x*.72,-y,got?200:12),opacity:1,offset:.6},
    {transform:move(x,got?10:-y-32,got?410:-10),opacity:0}],
    {duration:650+Math.random()*350,easing:'ease-out'})
   anim.onfinish=anim.oncancel=()=>particle.remove()
  }
 }
 async function cast(b){
  const vote=b.dataset.vote, old=read()
  if(old.vote===vote&&!old.pending)return
  let id
  try{
   id=old.id||crypto.randomUUID()
   localStorage.setItem(key,JSON.stringify({id,vote:old.vote,pending:true}))
  }catch{toast('Allow site storage to save your response.');return}
  const r=await fetch(endpoint,{method:'POST',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',
   headers:{'Content-Type':'application/json'},body:JSON.stringify({poll,id,vote}),signal:AbortSignal.timeout(9000)})
  const t=await r.json()
  if(!r.ok||!valid(t))throw Error()
  responses=t.reactions
  renderHeat(box,t)
  previous=Date.now()
  localStorage.setItem(key,JSON.stringify({id,vote}))
  toast(vote==='got'?'You’re back! Go ship something.':'Paws crossed for you!')
  burst(b)
 }
 async function choose(b){
  if(saving)return
  saving=true;paint()
  try{
   if(navigator.locks)await navigator.locks.request(key,()=>cast(b))
   else await cast(b)
  }catch{toast('Could not confirm your response. Try again.')}
  finally{saving=false;paint()}
 }
 function render(t,started=Date.now()){
  if(saving||started<previous||!valid(t))return
  if(!buttons){
   if(!count(t.total)||!['now','wait','skip'].every(k=>count(t.counts?.[k]))||
      t.counts.now+t.counts.wait+t.counts.skip!==t.total)return
   box.className='celebration'
   box.innerHTML='<div class="celebrate-head"><h2 id="voteTitle">Did you get your reset?</h2>'+
    '<a class="usage" target="_blank" rel="noopener noreferrer" href="https://chatgpt.com/codex/settings/usage">Check my usage ↗</a></div>'+
    '<div class="reactions"><button type="button" class="reaction" data-vote="got" aria-pressed="false"><span>🎉 Got mine!</span><strong></strong></button>'+
    '<button type="button" class="reaction" data-vote="waiting" aria-pressed="false"><span>🙏 Still waiting</span><strong></strong></button></div>'+
    '<div class="heat-panel"><div class="heat-head"><span class="heat-scale"></span><span class="heat-info"></span></div>'+
    '<div class="heat" role="slider" tabindex="0" aria-label="Got mine reports over time" aria-valuemin="0" aria-valuemax="29"></div><div class="heat-labels"></div></div>'+
    '<div class="final-tally"><button type="button" class="round-history">Round 1 final · '+format(t.total)+(t.total===1?' vote':' votes')+' ↗</button>'+
    '<span>Reset now <b>'+format(t.counts.now)+'</b></span><span>Give me time <b>'+format(t.counts.wait)+'</b></span>'+
    '<span>Skip this one <b>'+format(t.counts.skip)+'</b></span><span class="closed-stamp"></span></div>'
   buttons=[...box.querySelectorAll('.reaction')]
   for(const b of buttons)b.onclick=()=>choose(b)
   box.querySelector('.round-history').onclick=()=>showHistory()
   window.addEventListener('storage',e=>{if(e.key===key&&!saving)paint()})
   box.hidden=false
  }
  previous=started;responses=t.reactions;paint();renderHeat(box,t)
 }
 return {render}
}

// Desktop notifications while a tab is open. Permission alone is not an opt-in.
function setupAlerts(){
 const key='tibo-time.alerts.v1', opened=Date.now(), button=$('alerts')
 const supported=window.isSecureContext && typeof Notification==='function' && typeof Notification.requestPermission==='function'
 function read(){
  try{return JSON.parse(localStorage.getItem(key)||'{}')||{}}catch{return null}
 }
 function save(state){
  try{localStorage.setItem(key,JSON.stringify(state));return true}catch{return false}
 }
 const enabled=()=>supported && Notification.permission==='granted' && !!read()?.since
 function sync(){
  const on=enabled()
  button.dataset.enabled=String(on)
  button.querySelector('span').textContent=on?'Alerts on':'Alerts'
  button.setAttribute('aria-label','Desktop alerts, '+(on?'on':'off'))
 }
 function send(title,body,tag){
  try{
   const n=new Notification('Tibo Time · '+title,{body,icon:new URL('./tibo.jpg',location.href).href,tag:'tibo-time-'+tag})
   n.onclick=()=>{window.focus();n.close()}
   n.onerror=()=>toast('Delivery failed. Check browser and system notification settings.')
   return true
  }catch{return false}
 }
 function panel(message=''){
  sync()
  const on=enabled()
  const storage='Allow site storage in your browser to save alert settings.'
  const issue=!supported?'Try Chrome or Edge on a computer over HTTPS.':
    !read()?storage:Notification.permission==='denied'?'Notifications are blocked. Open site settings beside the address bar, allow notifications and reload.':''
  const actions=on?'<button id="alertTest">Send test</button><button id="alertOff">Turn off</button>':
    '<button id="alertEnable">Enable alerts</button>'
  dialog('Desktop alerts',
   '<p>Get notified when Tibo gives a reset time, confirms a reset, or a sample account sees one. Estimates stay on this page.</p>'+
   '<div class="explain">Keep a tab open. Background tabs can be paused, so alerts may arrive late or be missed.</div>'+
   '<small>On Windows, allow notifications for this site in Chrome or Edge. In Settings → System → Notifications, turn on your browser and check Do not disturb.</small>'+
   '<div class="alert-actions">'+(issue?'':actions)+'</div><p role="status" id="alertStatus">'+esc(issue||message)+'</p>')
  if(issue)return
  const status=$('alertStatus')
  if(on){
   $('alertTest').onclick=()=>{status.textContent=send('Test alert','Desktop alerts are on. This is a test.','test')?
    'Test sent. If it didn’t appear, check your browser and Windows settings.':'This browser couldn’t send a desktop notification.'}
   $('alertOff').onclick=()=>{
    if(!save({})){status.textContent=storage;return}
    panel('Alerts are off.');$('alertEnable')?.focus()
   }
  }else{
   $('alertEnable').onclick=async e=>{
    const trigger=e.currentTarget
    trigger.disabled=true
    try{
     const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission()
     if(permission!=='granted'){
      status.textContent=permission==='denied'?'Blocked. Allow notifications in browser site settings and reload.':'Permission dismissed. Alerts are still off.'
     }else if(!save({since:Date.now()})) status.textContent=storage
     else{
      sync()
      if(trigger.isConnected && $('dialog').open){panel('Alerts are on for this browser.');$('alertTest')?.focus()}
     }
    }catch{status.textContent='Couldn’t enable notifications. Try a desktop browser.'}
    finally{trigger.disabled=false}
   }
  }
 }
 button.setAttribute('aria-haspopup','dialog')
 button.onclick=()=>panel()
 window.addEventListener('storage',e=>{if(e.key===key||e.key===null)sync()})
 window.addEventListener('focus',sync)
 sync()

 function check(data,pred){
  if(!enabled())return
  function notify(){
   const state=read(), now=Date.now()
   if(!state?.since||!enabled())return
   // No backfill on sign-up, reopen, or resume after a long sleep.
   const floor=Math.max(opened,state.since,now-20*60000)
   const fresh=t=>t>floor && t<=now
   const observed=Math.max(0,...(data.observations||[]).map(o=>Date.parse(o.at)).filter(fresh))
   const confirmed=Math.max(0,...(data.posts||[]).filter(p=>p.analysis?.status==='confirmed').map(p=>Date.parse(p.at)).filter(fresh))
   const latest=Math.max(observed,confirmed)
   if(latest && latest>(state.reset||0) && now-(state.sent||0)>=3600000){
    state.reset=latest;state.sent=now
    if(save(state) && !send(confirmed?'Reset confirmed':'Reset observed',
     (confirmed?'Tibo reported a reset.':'A sample account saw a reset.')+' Check your own usage page.','reset'))
     toast('Couldn’t send a desktop alert. Check your settings.')
   }
   const p=pred?.post,a=p?.analysis
   if(!['at','by','around'].includes(pred?.mode)||a?.status!=='forecast'||!fresh(Date.parse(p.at)))return
   const target=Date.parse(a.target)
   if(target!==pred.target||target<=now||target===state.target||Date.parse(p.at)<=(state.reset||0))return
   state.target=target
   if(save(state) && !send('Reset announced','Tibo expects a reset '+pred.mode+' '+stamp(target)+'.','time-'+target))
    toast('Couldn’t send a desktop alert. Check your settings.')
  }
  // Serialize the read, claim and notification across tabs in Chrome and Edge.
  if(navigator.locks)return navigator.locks.request(key,notify).catch(()=>{})
  notify()
 }
 return {enabled,check}
}

// Count first visits on the production site only. This sends a shared site key,
// never a per-user ID. Polling and the Refresh button only read the count.
const visitorKey='tibotime_sidiment_visitor_f27d6849'
const production=location.origin==='https://sidiment.github.io' && location.pathname.startsWith('/Tibo-Clock/')
async function visitorCount(register=false){
 if(!production){$('visitors').hidden=true;return}
 async function request(){
  let action='get'
  try{
   if(register&&!localStorage.getItem(visitorKey)){
    localStorage.setItem(visitorKey,'pending')
    action='hit'
   }
  }catch{ /* Storage blocked: do not register recurring visits. */ }
  try{
   const res=await fetch('https://countapi.mileshilliard.com/api/v1/'+action+'/'+visitorKey,{
    cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(7000)
   })
   if(!res.ok)throw Error('Counter unavailable')
   const {value}=await res.json()
   if(!/^\d+$/.test(String(value))||!Number.isSafeInteger(Number(value)))throw Error('Invalid count')
   if(action==='hit')localStorage.setItem(visitorKey,'counted')
   $('visitors').textContent=Number(value).toLocaleString('en-US')+(Number(value)===1?' visitor':' visitors')
  }catch{
   if(action==='hit')try{localStorage.removeItem(visitorKey)}catch{}
   $('visitors').textContent='Visitors unavailable'
  }
 }
 if(navigator.locks)await navigator.locks.request(visitorKey,request)
 else await request()
}
$('visitors').onclick=()=>dialog('Visitors','<p>'+esc($('visitors').textContent)+'</p>'+
 '<p>Estimated unique browsers since Dec 29, 2026. A local flag prevents repeat counts on refresh. Clearing site data or using another device can count you again.</p>'+
 '<small>The total is public and approximate. A request to '+ext('https://countapi.mileshilliard.com/','Count API')+' sends the site key and normal connection data, without a personal identifier or page referrer.</small>')
visitorCount(true)

