import {forecast} from './forecast.mjs?v=6'
import {analyze} from './engine.mjs?v=6'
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
let teaSchedule=null
function teaClock(now=Date.now()){
 return teaSchedule&&now>=teaSchedule.start&&now<teaSchedule.end
}
function teaLabel(end){
 return new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(end)
}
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
 if(teaClock())return dialog('Tea Time', '<p>The reset poll closes at '+teaLabel(teaSchedule.end)+'. Stay here for a live lo-fi work session, or switch to white noise.</p><p>Yellow marks early check-ins. After the scheduled time, tap Got mine! again to add a green check-in.</p>'+quote(data.posts.find(x=>'rollout-'+x.id===teaSchedule.id),'Rollout announcement'))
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
 if($('hero').hidden)return
 const interval=[150,99,69,46,31][level]
 if(!paused&&ms-prev>=interval){phase++;prev=ms}
 if(drawn!==phase){sprite(phase);drawn=phase}
 if(!paused)requestAnimationFrame(play)
}
function catLabel(){$('meme').title=(paused?'Play':'Pause')+' coding cat';$('meme').setAttribute('aria-label',$('meme').title)}
$('meme').onclick=()=>{paused=!paused;catLabel();if(!paused)requestAnimationFrame(play)}
catLabel();play(0)
function tick(){
 const now=Date.now()
 if(teaClock(now)){
  const n=Math.ceil((teaSchedule.end-now)/1000)
  const text=[Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(pad).join(':')
  level=n<60?4:n<300?3:n<600?2:1
  if(lastText!=='tea'+text){
   lastText='tea'+text
   $('why').firstChild.nodeValue='Tea Time starts in '
   $('timer').innerHTML=pixels(text)
   $('timer').setAttribute('aria-label',text+' until Tea Time')
   $('evidence').textContent='Poll closes at '+teaLabel(teaSchedule.end)
   $('credit').textContent='🎧 Go wild. Enjoy the lo-fi work session!'
  }
  return
 }
 if(!pred)return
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
 const rollout=data.posts.find(x=>x.analysis?.rollout||x.analysis?.status==='confirmed')
 const seen=data.observations[0]
 if(pred.mode==='history'&&seen&&(!rollout||Date.parse(seen.at)>=Date.parse(rollout.at))){
  pred={mode:'observed',target:0,observedAt:Date.parse(seen.at),post:rollout,sample:[seen],
    reason:'Time since a sample account received the reset. Individual accounts may update at different times. No new reset time has been announced.'}
 }
 if(pred.mode==='history'&&rollout?.analysis?.status==='confirmed'){
  pred={mode:'confirmed',target:0,observedAt:Date.parse(rollout.at),post:rollout,sample:[],reason:rollout.analysis.reason}
 }
 if(teaClock()){lastText=null;tick();list();return}
 const p=pred.post
 const live=pred.target>Date.now()
 const anytime=pred.mode==='anytime'
 const why='<button id="reason">Why? '+icon('arrow')+'</button>'
 const title=$('why').firstChild
 if(title)title.nodeValue=pred.mode==='confirmed'?'Time since confirmation ':pred.observedAt?'Time since observed reset ':p?.analysis?.rollout&&live?'Rollout deadline ':'Next Codex reset '
 if(pred.observedAt){
   $('evidence').textContent=(pred.mode==='confirmed'?'Tibo confirmed · ':'Reset observed · ')+rowFmt.format(pred.observedAt)
   $('credit').innerHTML=original(rollout||seen,'Tibo on X')+' · '+rowFmt.format(new Date((rollout||seen).at))+why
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
const regular=setupRegularClock()
const studyRoom=setupStudyRoom()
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
    regular?.receive(cloud.clock,started)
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
  regular?.draw()
  if(!data.posts.length){$('timer').textContent='Unavailable';$('evidence').textContent='Could not reach any sources. Try Refresh.'}
  if(manual){
   const count=data.posts.filter(p=>!ids.has(p.id)).length
   const newer=latestScan()>prior
   toast(!success?'Live check unavailable. Keeping the saved feed.':count?count+' new post'+(count===1?'':'s')+'.':(newer?'No new posts.':'No newer data.')+(latestScan()?' Last source scan · '+stamp(latestScan()):''))
  }
 }
}
$('sync').onclick=()=>{refresh(true);visitorCount();studyRoom?.update()}
setInterval(tick,1000);setInterval(freshness,5000)
// Distribute reads across the seconds following each even-minute cron tick.
const period=120000
const pollPhase=28000+Math.floor(Math.random()*16000)
function poll(){
 setTimeout(()=>{
  if(!document.hidden||alerts.enabled()||$('cafe')?.hasAttribute?.('data-playing'))refresh()
  poll()
 },period-(Date.now()-pollPhase)%period)
}
poll()
document.addEventListener('visibilitychange',()=>{if(!document.hidden){tick();if(Date.now()-checked>30000)refresh()}})
refresh()

// Vote, reset check-in and read-only coffee recap share one live, server-owned round.
function setupBallot(){
 const box=$('poll')
 if(!box||location.origin!=='https://sidiment.github.io'||!box.querySelectorAll)return
 const endpoint=new URL('/poll',cloudFeed)
 const opts={credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'}
 const names=['now','wait','skip'], titles=['Reset now','Give me time','Skip this one']
 const count=n=>Number.isSafeInteger(n)&&n>=0, fmt=n=>n.toLocaleString('en-US')
 const votes=n=>fmt(n)+(n===1?' vote':' votes')
 const validRound=r=>count(r?.round)&&r.round>0&&names.every(k=>count(r.counts?.[k]))&&r.total===names.reduce((a,k)=>a+r.counts[k],0)
 const valid=t=>t?.poll==='reset-v1'&&validRound(t)&&(t.phase==='vote'?!t.closed:
  ['celebrate','coffee'].includes(t.phase)&&t.closed===true&&['got','waiting'].every(k=>count(t.reactions?.[k]))&&
  (t.phase==='coffee'||typeof t.reactionPoll==='string'&&t.reactionPoll.length>0))
 const read=k=>{try{return JSON.parse(localStorage.getItem(k))||{}}catch{return {}}}
 const when=v=>Number.isFinite(Date.parse(v))?stamp(v):''
 const one=sel=>box.querySelector(sel)
 let latest,previous=0,saving=false,loading=false,linked=false,timer,buttons,key,results=false
 let prayerTimer,prayerBusy=false,prayers=[]
 const expired=t=>t.phase!=='coffee'&&t.phaseUntil>0&&Date.now()>=t.phaseUntil
 const isEarly=t=>t.phase==='celebrate'&&Date.now()<t.reportsFrom
 const stored=()=>{
  const s=read(key)
  if(s.pending||!latest.closed&&s.round!==latest.round)return null
  if(s.vote==='got'&&latest.reportsFrom&&!isEarly(latest)&&!(s.recordedAt>=latest.reportsFrom))return null
  return s.vote
 }
 async function get(q=''){
  const r=await fetch(endpoint.href+q,{...opts,signal:AbortSignal.timeout(6500)})
  if(!r.ok)throw Error()
  return r.json()
 }
 function roundCard(r){
  const breakdown=names.map((k,i)=>'<div class="goalRow"><b>'+titles[i]+'</b><span>'+fmt(r.counts[k])+' · '+
   (r.total?100*r.counts[k]/r.total:0).toFixed(1)+'%</span></div>').join('')
  return '<h3>Round '+r.round+' · '+votes(r.total)+'</h3><small>Voting closed · '+when(r.at)+'</small><div class="explain">'+breakdown+'</div>'
 }
 function resetCard(o){
  const mins=Math.round((Date.parse(o.at)-Date.parse(o.priorAt))/60000)
  const elapsed=mins>=0?(mins>=60?Math.floor(mins/60)+'h ':'')+mins%60+'m since the previous signal · ':''
  return '<h3>Sample account reset</h3>'+(/^\d{15,19}$/.test(o.id)?original(o,stamp(o.at)):stamp(o.at))+
    '<small>'+elapsed+(count(o.total)?votes(o.total)+' at detection':'')+(count(o.round)?' · Round '+o.round:'')+'</small>'
 }
 async function showHistory(){
  const t=latest
  dialog('Rounds & resets','<div id="roundArchive"></div><button type="button" id="olderRounds" hidden>Older rounds</button>'+
   '<h3>Reset history</h3><div id="resetArchive" role="status">Loading resets…</div>'+
   '<small>Buttons count one current response per browser. Yellow marks early reports. After the scheduled time, tap “Got mine!” again to check in green. Each tap on “Still waiting” adds a prayer to the purple row.</small>')
  const history=$('roundArchive'),older=$('olderRounds'),logs=$('resetArchive')
  let before=Infinity
  function append(list){
   const rows=(list||[]).filter(r=>validRound(r)&&r.round<before)
   if(rows.length)history.insertAdjacentHTML('beforeend',rows.map(roundCard).join(''))
   else if(!history.innerHTML)history.textContent='No rounds have closed yet.'
   before=rows.at(-1)?.round||0
   older.hidden=before<=1
  }
  append(t.history)
  older.onclick=async()=>{
   older.disabled=true
   try{append((await get('?before='+before)).history);older.textContent='Older rounds'}
   catch{older.textContent='Retry older rounds'}
   finally{older.disabled=false}
  }
  try{
   const list=(await get('?resets=1')).resets
   logs.innerHTML=list.filter(o=>when(o.at)).map(resetCard).join('')||'<small>No sample reset recorded yet.</small>'
  }catch{logs.textContent='Reset history unavailable.'}
 }
 function mountVote(){
  box.className='voting'
  box.innerHTML="\n<div class=\"ballot-head\"><h2 id=\"voteTitle\">Should Tibo press the button?<button id=\"aboutPoll\" aria-label=\"About this poll\"><svg aria-hidden=\"true\"><use href=\"#info\"/></svg></button></h2>\n<span id=\"voteTotal\" role=\"status\">Loading votes…</span><button id=\"voteMode\" disabled>See results</button></div>\n<div class=\"choices\">\n<button data-choice=\"now\" data-line=\"I’m out of tokens.\" aria-pressed=\"false\" disabled><svg class=\"pickIcon\" viewBox=\"0 0 16 16\" aria-hidden=\"true\" shape-rendering=\"crispEdges\"><path fill=\"#311b30\" d=\"M7 0h2v1h-2zM7 1h1v1h-1zM9 1h1v2h-1zM6 2h1v1h-1zM5 3h1v3h-1zM10 3h1v4h-1zM2 4h2v1h-2zM2 5h1v2h-1zM4 5h1v1h-1zM12 5h1v1h-1zM11 6h1v1h-1zM13 6h1v3h-1zM1 7h1v2h-1zM0 9h1v3h-1zM14 9h1v3h-1zM1 12h1v2h-1zM13 12h1v3h-1zM2 14h2v1h-2zM12 14h1v1h-1zM4 15h8v1h-8z\"/><path fill=\"#fc4030\" d=\"M8 1h1v2h-1zM7 2h1v3h-1zM6 3h1v3h-1zM9 3h1v4h-1zM13 3h1v2h-1zM3 5h1v3h-1zM4 6h2v1h-2zM12 6h1v4h-1zM2 7h1v3h-1zM4 7h1v1h-1zM10 7h2v1h-2zM1 9h1v3h-1zM13 9h1v3h-1zM2 12h1v1h-1zM12 12h1v1h-1zM3 13h1v1h-1zM11 13h1v1h-1zM5 14h1v1h-1zM10 14h1v1h-1z\"/><path fill=\"#ffab43\" d=\"M3 2h1v1h-1zM8 3h1v2h-1zM8 7h1v4h-1zM7 8h1v2h-1zM9 8h1v6h-1zM3 9h1v3h-1zM6 9h1v2h-1zM4 10h2v3h-2zM10 10h2v1h-2zM11 11h1v1h-1zM10 12h1v1h-1zM5 13h2v1h-2zM8 13h1v1h-1z\"/><path fill=\"#ff7925\" d=\"M7 5h2v2h-2zM6 6h1v3h-1zM5 7h1v3h-1zM7 7h1v1h-1zM9 7h1v1h-1zM3 8h2v1h-2zM10 8h2v2h-2zM4 9h1v1h-1zM2 10h1v2h-1zM12 10h1v2h-1zM10 11h1v1h-1zM3 12h1v1h-1zM11 12h1v1h-1zM4 13h1v1h-1zM10 13h1v1h-1zM6 14h4v1h-4z\"/><path fill=\"#fff6da\" d=\"M7 10h1v4h-1zM6 11h1v2h-1zM8 11h1v2h-1z\"/><path fill=\"#a83037\" d=\"M2 13h1v1h-1zM12 13h1v1h-1zM4 14h1v1h-1zM11 14h1v1h-1z\"/></svg><span><b>Reset now</b><small>I’m out of tokens.</small></span><strong></strong></button>\n<button data-choice=\"wait\" data-line=\"One last prompt…\" aria-pressed=\"false\" disabled><svg class=\"pickIcon\" viewBox=\"0 0 16 16\" aria-hidden=\"true\" shape-rendering=\"crispEdges\"><path fill=\"#95675f\" d=\"M4 0h1v4h-1zM8 0h1v4h-1zM3 1h1v1h-1zM7 1h1v1h-1zM5 2h1v1h-1zM9 2h1v1h-1z\"/><path fill=\"#311b30\" d=\"M1 5h10v1h-10zM0 6h1v6h-1zM11 6h1v7h-1zM12 7h3v1h-3zM15 8h1v3h-1zM14 11h1v1h-1zM1 12h1v2h-1zM10 12h1v1h-1zM12 12h2v1h-2zM9 13h1v1h-1zM2 14h7v1h-7z\"/><path fill=\"#fff6da\" d=\"M1 6h2v1h-2zM9 6h2v1h-2zM1 7h1v2h-1zM10 7h1v2h-1zM2 8h8v1h-8zM3 9h1v3h-1zM6 9h1v3h-1zM2 10h1v1h-1zM4 10h2v3h-2zM7 10h1v1h-1z\"/><path fill=\"#763e26\" d=\"M3 6h6v2h-6zM2 7h1v1h-1zM9 7h1v1h-1z\"/><path fill=\"#fc4030\" d=\"M12 8h1v1h-1zM1 9h2v1h-2zM4 9h2v1h-2zM7 9h3v1h-3zM1 10h1v2h-1zM8 10h2v2h-2zM2 11h1v2h-1zM7 11h1v2h-1zM12 11h1v1h-1zM3 12h1v1h-1zM6 12h1v1h-1zM8 12h1v1h-1z\"/><path fill=\"#a83037\" d=\"M13 8h2v1h-2zM10 9h1v3h-1zM14 9h1v2h-1zM13 11h1v1h-1zM9 12h1v1h-1zM2 13h7v1h-7z\"/></svg><span><b>Give me time</b><small>One last prompt…</small></span><strong></strong></button>\n<button data-choice=\"skip\" data-line=\"I’m good for now.\" aria-pressed=\"false\" disabled><svg class=\"pickIcon\" viewBox=\"0 0 16 16\" aria-hidden=\"true\" shape-rendering=\"crispEdges\"><path fill=\"#fc4030\" d=\"M11 0h5v1h-5zM14 1h2v1h-2zM13 2h2v1h-2zM12 3h2v2h-2zM11 4h1v1h-1zM14 4h2v1h-2z\"/><path fill=\"#311b30\" d=\"M2 3h2v1h-2zM2 4h1v3h-1zM4 4h1v1h-1zM5 5h5v1h-5zM12 5h2v1h-2zM10 6h2v1h-2zM13 6h1v3h-1zM1 7h1v2h-1zM0 9h1v3h-1zM3 9h1v2h-1zM10 9h1v2h-1zM14 9h1v3h-1zM4 10h2v1h-2zM8 10h2v1h-2zM7 11h1v1h-1zM1 12h1v1h-1zM6 12h1v1h-1zM8 12h1v1h-1zM13 12h1v1h-1zM2 13h1v1h-1zM12 13h1v1h-1zM3 14h2v1h-2zM10 14h2v1h-2zM5 15h5v1h-5z\"/><path fill=\"#ffab43\" d=\"M3 4h1v1h-1zM4 5h1v1h-1zM7 6h3v1h-3zM12 6h1v1h-1zM2 7h1v1h-1zM9 7h2v1h-2zM10 8h3v1h-3z\"/><path fill=\"#ff927b\" d=\"M3 5h1v2h-1zM11 7h2v1h-2zM2 11h2v1h-2zM11 11h2v1h-2z\"/><path fill=\"#fff6da\" d=\"M4 6h3v4h-3zM3 7h1v2h-1zM7 7h2v3h-2zM2 8h1v3h-1zM9 8h1v2h-1zM1 9h1v3h-1zM11 9h3v2h-3zM6 10h2v1h-2zM4 11h3v1h-3zM8 11h3v1h-3zM13 11h1v1h-1zM2 12h4v1h-4zM7 12h1v3h-1zM9 12h4v1h-4zM3 13h4v1h-4zM8 13h4v1h-4zM5 14h2v1h-2zM8 14h2v1h-2z\"/></svg><span><b>Skip this one</b><small>I’m good for now.</small></span><strong></strong></button>\n</div>\n<div class=\"goal\" id=\"rounds\">\n<svg viewBox=\"0 0 17 17\" aria-hidden=\"true\" shape-rendering=\"crispEdges\"><path fill=\"#351d30\" d=\"M2 1h2v1h11v7H9v2H4v5H2zM0 15h6v2H0z\"/><path fill=\"#f85635\" d=\"M4 3h9v4H7v2H4z\"/><path fill=\"#ffbb4e\" d=\"M4 3h2v6H4z\"/></svg>\n<p id=\"goalText\"><b id=\"roundNo\"></b> · Closes at rollout or <b>1,000 votes</b>. <button id=\"roundLog\">Rounds &amp; resets <svg aria-hidden=\"true\"><use href=\"#arrow\"/></svg></button></p>\n<div class=\"goalMeter\"><progress id=\"goalProgress\" max=\"1000\" aria-label=\"Votes toward 1,000\"></progress><b id=\"goalCount\"></b></div>\n</div>\n"
  buttons=[...box.querySelectorAll('[data-choice]')]
  results=names.includes(stored())
  one('#roundLog').onclick=showHistory
  one('#voteMode').onclick=()=>{results=!results;paint();if(results&&Date.now()-previous>5000)reload()}
  one('#aboutPoll').onclick=()=>dialog('Community poll','<p>Vote once per browser. You can change your vote while this round is open.</p>'+
    '<p>At 1,000 votes we save the tally and open a fresh round. When a reset rolls out, voting closes and the final tally stays in Rounds & resets.</p>'+
    '<small>Votes do not trigger a reset. A random browser ID keeps your vote unique.</small>')
 }
 function mountReports(){
  const coffee=latest.phase==='coffee'
  box.className=coffee?'celebration recap':'celebration'
  const head=coffee?'<details><summary><span id="voteTitle">'+(latest.reactionPoll?'Last reset':'Last poll')+'</span><span class="recap-count"></span></summary>':
   '<div class="celebrate-head"><h2 id="voteTitle">Did you get your reset?</h2><a class="usage" target="_blank" rel="noopener noreferrer" href="https://chatgpt.com/codex/settings/usage">Check my usage ↗</a></div>'
  box.innerHTML=head+
   '<div class="reactions"><button type="button" class="reaction" data-vote="got" aria-pressed="false"><span>🎉 Got mine!</span><strong></strong></button>'+
   '<button type="button" class="reaction" data-vote="waiting" aria-pressed="false" title="Tap again to send another prayer"><span>🙏 Still waiting</span><strong></strong></button></div>'+
   '<div class="heat-panel"><div class="heat-head"><span class="heat-scale"></span><span class="early-reports"></span><span class="heat-info"></span></div>'+
   '<div class="heat-grid"><div class="heat-key"><span>Got mine</span><span>Prayers</span></div><div class="heat" role="slider" tabindex="0" aria-label="Got mine reports and repeat prayers over time" aria-valuemin="0" aria-valuemax="29"></div><div class="heat-labels"></div></div></div>'+
   '<div class="final-tally"><button type="button" class="round-history"></button>'+
   names.map((k,i)=>'<span>'+titles[i]+' <b data-final="'+k+'"></b></span>').join('')+
   '<span class="closed-stamp"></span></div><small class="observed-stamp" hidden></small>'+(coffee?'</details>':'')
  buttons=[...box.querySelectorAll('.reaction')]
  if(!latest.reactionPoll){
   one('.reactions').hidden=true
   one('.heat-panel').hidden=true
  }
  one('.round-history').onclick=showHistory
 }
 function earlyCount(t){
  return (t.heat||[]).reduce((n,[ms,c])=>ms<t.reportsFrom?n+c:n,0)
 }
 function paint(){
  if(!latest||!buttons)return
  const t=latest, selected=stored()
  if(!t.closed){
   one('#voteTotal').textContent=saving?'Saving…':votes(t.total)
   one('#voteMode').textContent=results?(selected?'Change vote':'Vote'):'See results'
   one('#voteMode').disabled=saving
   one('#roundNo').textContent='Round '+fmt(t.round)
   one('#goalProgress').value=t.total
   one('#goalCount').textContent=fmt(t.total)+' / 1,000'
   box.classList.toggle('results',results)
   const shares=names.map(k=>t.total?100*t.counts[k]/t.total:0)
   const pct=shares.map(Math.floor)
   const order=[0,1,2].sort((a,b)=>(shares[b]-pct[b])-(shares[a]-pct[a]))
   if(t.total)for(let i=0,n=100-pct[0]-pct[1]-pct[2];i<n;i++)pct[order[i]]++
   buttons.forEach((b,i)=>{
    b.style.setProperty('--share',pct[i]+'%')
    b.querySelector('small').textContent=results?votes(t.counts[b.dataset.choice]):b.dataset.line
    b.querySelector('strong').textContent=pct[i]+'%'
   })
  }else{
   if(t.phase==='coffee')one('.recap-count').textContent=t.reactionPoll?fmt(t.reactions.got-earlyCount(t))+' got it · '+fmt(t.reactions.waiting)+' waiting':votes(t.total)
   one('.round-history').textContent='Round '+fmt(t.round)+' final · '+votes(t.total)+' ↗'
   for(const k of names)one('[data-final="'+k+'"]').textContent=fmt(t.counts[k])
   for(const b of buttons){
    const got=b.dataset.vote==='got'
    if(got)b.classList.toggle('before-time',isEarly(t))
    b.querySelector('strong').textContent=fmt(got?(isEarly(t)?earlyCount(t):Math.max(0,t.reactions.got-earlyCount(t))):t.reactions.waiting)
   }
  }
  for(const b of buttons){
   b.setAttribute('aria-pressed',String((b.dataset.vote||b.dataset.choice)===selected))
   b.disabled=t.phase==='coffee'||(saving&&b.dataset.vote!=='waiting')||(b.dataset.vote==='got'&&selected==='got'&&!prayers.length)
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

 async function cast(b,t,k,taps){
  if(latest.round!==t.round||latest.phase!==t.phase||key!==k||expired(t))return syncPhase()
  const vote=b.dataset.vote||b.dataset.choice,old=read(k)

  if(vote!=='waiting'&&stored()===vote){results=true;return}
  const poll=t.closed?t.reactionPoll:t.poll
  let id
  try{
   id=old.id||crypto.randomUUID()
   localStorage.setItem(k,JSON.stringify({...old,id,pending:true}))
  }catch{toast('Allow site storage to save your response.');return}
  const body={poll,vote,id}
  if(!t.closed)body.round=t.round
  if(vote==='waiting'){body.taps=taps;body.nonce=crypto.randomUUID()}
  const r=await fetch(endpoint,{...opts,method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(9000)})
  const next=await r.json()
  if((!r.ok&&r.status!==409)||!valid(next))throw Error()
  if(r.ok)localStorage.setItem(k,JSON.stringify({id,vote,round:t.round,recordedAt:next.recordedAt}))
  else localStorage.setItem(k,JSON.stringify({...old,id}))
  if(r.ok&&!t.closed&&t.round===next.round)results=true
  accept(next,Date.now(),true)
  if(!r.ok){toast('This round has closed. Your response was not counted.');return}
  if(t.closed){
   if(vote==='got'&&latest.phase==='celebrate'){
    toast(next.recordedAt<next.reportsFrom?'Before time? 👀 Saved in yellow.':'You’re back! Go ship something.')
    burst(b)
   }
  }else if(t.round!==next.round||next.closed)toast('Vote saved! Round '+t.round+' is closed.')
  else{
   toast(({now:'Vote saved. Paws on the button!',wait:'Vote saved. One last prompt…',skip:'Vote saved. Enjoy the catnap.'})[vote])
   if(!paused&&!matchMedia('(prefers-reduced-motion:reduce)').matches){
    const motion={now:[0,-9,0,-5,0],wait:[0,-4,0],skip:[0,4,0]}[vote]
    canvas.animate?.(motion.map(y=>({transform:'translateY('+y+'px)'})),{duration:470,easing:'ease-out'})
   }
  }
 }
 // Coalesce taps for one rollout. Keep a later switch to ‘Got mine’ in order.
 function schedulePrayer(){
  if(prayerTimer||prayerBusy||!prayers.length)return
  const job=prayers[0]
  const wait=job.taps?Math.min(1200,Math.max(0,(latest.phaseUntil||Infinity)-Date.now()-250)):0
  prayerTimer=setTimeout(async()=>{
   prayerTimer=null
   if(!prayers.length)return
   if(saving){prayerTimer=setTimeout(()=>{prayerTimer=null;schedulePrayer()},100);return}
   const job=prayers[0],n=Math.min(15,job.taps)
   job.taps-=n
   if(!job.taps)prayers.shift()
   prayerBusy=true
   try{await submit(job.b,n)}
   finally{prayerBusy=false;schedulePrayer()}
  },wait)
 }
 function choose(b){
  if(latest.phase==='coffee'||!buttons.includes(b))return
  if(expired(latest))return syncPhase()
  if(b.dataset.vote==='waiting'){
   burst(b)
   const last=prayers.at(-1)
   if(last?.b===b)last.taps++
   else prayers.push({b,taps:1})
   schedulePrayer();paint()
   return
  }
  if(b.dataset.vote==='got'&&prayers.length){
   if(prayers.at(-1).b!==b)prayers.push({b,taps:0})
   return
  }
  return submit(b)
 }
 async function submit(b,taps){
  if(saving||latest.phase==='coffee'||!buttons.includes(b))return
  saving=true;paint()
  const t=latest,k=key
  try{
   if(navigator.locks)await navigator.locks.request(k,()=>cast(b,t,k,taps))
   else await cast(b,t,k,taps)
  }catch{toast('Could not confirm your response. Try again.')}
  finally{saving=false;paint()}
 }
 function observedTime(t){
  const start=Date.parse(t.roundStartedAt||t.history?.[0]?.startAt)
  const sample=typeof data!=='undefined'&&data.observations?.find(o=>Date.parse(o.at)>=start)
  const observed=when(t.observedAt||t.history?.[0]?.observedAt||sample?.at)
  const node=one('.observed-stamp')
  node.hidden=!observed
  if(observed)node.textContent='Sample reset · '+observed
 }
 function activate(t){
  const changed=!latest||latest.phase!==t.phase||latest.round!==t.round||t.closed&&latest.reactionPoll!==t.reactionPoll
  latest=t
  if(changed){
   clearTimeout(prayerTimer);prayerTimer=null;prayers=[]
   key='tibo-time-'+(t.closed?t.reactionPoll:t.poll)
   if(t.closed)mountReports()
   else mountVote()
   for(const b of buttons)if(t.phase!=='coffee')b.onclick=()=>choose(b)
   box.hidden=false
  }
  paint()
  if(t.closed){
   if(t.reactionPoll)renderHeat(box,t)
   else{
    const closed=t.history?.find(r=>r.round===t.round)
    one('.closed-stamp').textContent=when(closed?.at)?'Closed '+rowFmt.format(Date.parse(closed.at)):'Voting closed'
   }
   observedTime(t)
  }
  clearTimeout(timer)
  const before=isEarly(t)
  const next=before?Math.min(t.reportsFrom,t.phaseUntil):t.phaseUntil
  if(t.phase!=='coffee'&&next>0)timer=setTimeout(()=>{
   if(latest!==t)return
   if(expired(t))syncPhase()
   else activate(t)
  },Math.min(2147483647,Math.max(0,next-Date.now())))
  const showTea=t.phase==='celebrate'&&t.phaseUntil>0
  if(changed||teaSchedule?.end!==t.phaseUntil||teaSchedule?.start!==t.reportsFrom){
   teaSchedule=showTea?{start:t.reportsFrom||0,end:t.phaseUntil,id:t.reactionPoll}:null
   lastText=null
   if(teaClock())tick()
   else if(changed&&t.phase!=='coffee')render()
  }
  if(changed)setSitePhase(t.phase,t)
 }
 function atExpiry(t){
  return {...t,phase:'coffee',closed:true,phaseUntil:0,localExpiry:true,reactions:t.reactions||{got:0,waiting:0}}
 }
 function syncPhase(){
  if(latest&&expired(latest))activate(atExpiry(latest))
  if(latest?.closed)observedTime(latest)
 }
 function accept(t,started=Date.now(),fromPost=false){
  if(!valid(t)||started<previous||latest&&t.round<latest.round)return
  if(latest&&t.round===latest.round){
   if(latest.closed&&!t.closed&&(!latest.localExpiry||expired(t)))return
   if(saving&&!fromPost&&latest.phase===t.phase)return
   if(latest.phase==='coffee'&&t.phase==='celebrate'&&t.reactionPoll===latest.reactionPoll&&expired(t))t={...t,phase:'coffee',phaseUntil:0}
  }
  previous=started
  activate(expired(t)?atExpiry(t):t)
  if(!linked&&/^#(rounds|round-\d+)$/.test(location.hash)&&!$('dialog').open){
   linked=true;showHistory()
  }
 }
 async function reload(){
  if(loading)return
  loading=true
  const started=Date.now()
  try{accept(await get(),started)}catch{}
  finally{loading=false}
  if(!latest){
   box.hidden=false
   box.innerHTML='<button type="button" class="retryReports" id="voteTitle">Reload community poll ↻</button>'
   one('button').onclick=reload
  }
 }
 window.addEventListener('storage',e=>{
  if(latest&&e.key===key&&!saving&&!read(key).pending){
   if(!latest.closed)results=!!stored()
   paint();reload()
  }
 })
 return {accept,missing(){if(!latest)reload();else syncPhase()},syncPhase}
}

function renderHeat(box,t){
 const track=box.querySelector('.heat')
 const buckets=a=>new Map((Array.isArray(a)?a:[]).filter(r=>Array.isArray(r)&&Number.isSafeInteger(r[0])&&Number.isSafeInteger(r[1])&&r[1]>0))
 const map=buckets(t.heat), prayers=buckets(t.prayers)
 const first=Date.parse(t.history?.[0]?.at)
 if(!track||!Number.isFinite(first))return
 const min=60000, n=30, now=t.phase==='coffee'?Math.max(first+min,...map.keys()):Date.now(), start=Math.floor(first/(5*min))*5*min
 const end=Math.max(t.phase==='coffee'?first:now,...map.keys(),...prayers.keys())
 const step=([1,2,5,10,15,30,60,120,240,480,720,1440].find(m=>start+n*m*min>end)||Math.ceil((end-start+1)/n/min))*min
 const group=m=>{
  const counts=Array(n).fill(0)
  for(const [time,count] of m){
   const idx=Math.floor((time-start)/step)
   if(idx>=0&&idx<n)counts[idx]+=count
  }
  return counts
 }
 const old=new Map([...map].filter(([ms])=>ms<t.reportsFrom))
 const early=group(old)
 const values=group(new Map([...map].filter(([ms])=>!(ms<t.reportsFrom)))), taps=group(prayers)
 const earlyTotal=early.reduce((a,b)=>a+b,0)
 const tag=box.querySelector('.early-reports')
 tag.hidden=!earlyTotal
 tag.textContent='Before time? 👀 · '+earlyTotal
 tag.title='Early check-ins are yellow. Tap Got mine! again after the scheduled time to check in green.'
 const fmt=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',hour:'numeric',minute:'2-digit',...(step>=3600000?{month:'short',day:'numeric'}:{})})
 const last=Math.max(0,Math.min(n-1,Math.floor((end-start)/step)))
 const peak=Math.max(...values),most=Math.max(...taps)
 const caption=box.querySelector('.heat-info')
 const detail=i=>{
  const ms=start+i*step
  return fmt.format(ms)+(step>min?' – '+fmt.format(ms+step-min):'')+' PT · '+
   (ms+step<=first?'Before check-ins':i>last?'Upcoming':(early[i]?early[i]+' early · ':'')+values[i]+' got it · '+(taps[i]?taps[i]+' prayer'+(taps[i]===1?'':'s'):'— prayers'))
 }
 const sum=taps.reduce((a,b)=>a+b,0)
 const summary=sum.toLocaleString('en-US')+' prayer'+(sum===1?'':'s')+(t.phase==='coffee'?'':' · Tap to pray')
 const show=i=>{
  const v=Math.max(0,Math.min(n-1,i))
  track.setAttribute('aria-valuenow',v)
  track.setAttribute('aria-valuetext',detail(v))
  for(const [j,b] of [...track.children].entries())b.classList.toggle('probe',j%n===v)
  caption.textContent=detail(v)
 }
 const reset=()=>{
  for(const b of track.children)b.classList.remove('probe')
  caption.textContent=summary
 }
 const row=(series,high,kind)=>series.map((v,i)=>{
  const state=kind==='received'&&early[i]?(v?'mixed':'early'+Math.ceil(early[i]*4/Math.max(...early))):v?'hot'+Math.ceil(v*4/high):start+(i+1)*step<=first?'before':i>last?'future':'zero'
  return '<i class="'+kind+' '+state+(i===last&&t.phase!=='coffee'?' current':'')+'" data-cell="'+i+'" title="'+esc(detail(i))+'"></i>'
 }).join('')
 track.innerHTML=row(values,peak,'received')+row(taps,most,'prayer')
 track.setAttribute('aria-valuenow',last)
 track.setAttribute('aria-valuetext',detail(last))
 box.querySelector('.heat-labels').innerHTML=[0,10,20,29].map(i=>'<span>'+esc(fmt.format(start+i*step))+'</span>').join('')
 box.querySelector('.heat-scale').textContent=step===min?'Per minute · PT':'Per '+step/min+' min · PT'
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



function setupStudyRoom(){
 const view=$('cafe')
 if(!view?.toggleAttribute||!$('cafeVolume')?.setAttribute)return null
 const cafe=setupCafe(), presence=setupPresence(cafe)
 const toggle=$('roomLink'), stream=$('stream'),showFeed=$('feedButton')
 let phase=null,open=false,preview=location.hash==='#tea',showPosts=false
 cafe.watch?.(using=>presence.setActive(open||using))
 function switchView(){
  const active=phase==='coffee'||preview
  if(open!==active){
   open=active
   if(active)showPosts=false
   $('hero').hidden=active
   document.title=active?'Tea Time · Tibo Time':'Tibo Time · Codex reset tracker'
   cafe.setActive(active)
   presence.setActive(active||!!cafe.inUse?.())
   document.body.classList.toggle('in-cafe',active)
   if(!active&&!paused)requestAnimationFrame(play)
   if(preview||location.hash==='#reset')window.scrollTo({top:0,behavior:'instant'})
  }
  showFeed.hidden=!active
  stream.hidden=active&&!showPosts
  showFeed.textContent=showPosts?'Hide posts':'Tibo’s latest posts'
  showFeed.setAttribute('aria-expanded',String(!stream.hidden))
  $('poll').hidden=active&&phase!=='coffee'||!phase
  toggle.hidden=phase==='coffee'
  toggle.textContent=active?'Back to reset':'Tea Time'
  toggle.href=active?'#reset':'#tea'
 }
 showFeed.onclick=()=>{showPosts=!showPosts;switchView()}
 window.addEventListener('hashchange',()=>{
  preview=location.hash==='#tea'
  switchView()
 })
 if(preview)switchView()
 return {
  set(next){
   const signalChanged=phase!==null&&next!==phase
   if(signalChanged&&preview){
    preview=false
    history.replaceState(null,'',location.pathname+location.search)
   }
   phase=next
   switchView()
   if(signalChanged&&next==='coffee'&&!paused)teaArrival(view)
  },update:presence.update
 }
}
function setSitePhase(phase,t){
 studyRoom?.set(phase)
}

// This ID is independent of the visitor counter and the reset ballots.
// One heartbeat per browser, with server-pushed counts between heartbeats.
function setupPresence(cafe){
 const key='tibo.cafe.session.v1'
 const get=()=>{try{return JSON.parse(localStorage.getItem(key))||{}}catch{return {}}}
 let active=false,busy=false,since=0,tabId=null,session=0,controller,watch,timer
 function listening(){return $('cafe')?.hasAttribute('data-playing')}
 function show(n){
  if(!active||!Number.isSafeInteger(n)||n<0)return
  cafe.setOnline(n)
  clearTimeout(watch)
  watch=setTimeout(()=>{if(active)cafe.setOnline(null)},112000)
 }
 async function update(){
  if(!active||busy||(document.hidden&&!listening())||Date.now()-since<45000)return
  busy=true
  const epoch=session
  async function beat(){
   if(!active||epoch!==session)return
   const memo=get(), now=Date.now()
   if(memo.at<=now&&memo.at>now-65000&&Number.isSafeInteger(memo.online)&&memo.online>0){
    show(memo.online)
    return
   }
   const id=(memo.at<=now&&memo.at>now-180000?memo.id:null)||tabId||crypto.randomUUID()
   tabId=id
   controller?.abort()
   const link=controller=new AbortController()
   const timeout=setTimeout(()=>link.abort(),9000)
   let stream
   const accept=online=>{
    if(!active||epoch!==session||link.signal.aborted||!Number.isSafeInteger(online)||online<1)return
    since=now
    show(online)
    try{localStorage.setItem(key,JSON.stringify({id,at:now,online}))}catch{}
   }
   try{
    const result=await fetch(new URL('/presence',cloudFeed),{method:'POST',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',
     headers:{'Content-Type':'application/json','Accept':'application/x-ndjson'},body:JSON.stringify({id}),signal:link.signal})
    if(!result.ok)throw Error()
    if(!result.headers?.get('Content-Type')?.includes('application/x-ndjson')){
     accept((await result.json()).online)
     return
    }
    const reader=result.body.getReader(), decoder=new TextDecoder()
    let pending=''
    stream=async()=>{
     while(!link.signal.aborted){
      const part=await reader.read()
      if(part.done)return false
      pending+=decoder.decode(part.value,{stream:true})
      if(pending.length>8192)throw Error()
      if(!pending.includes('\n'))continue
      const lines=pending.split('\n')
      pending=lines.pop()
      for(const line of lines)if(line)accept(JSON.parse(line).online)
      return true
     }
     return false
    }
    if(!await stream())throw Error()
   }finally{clearTimeout(timeout)}
   // Release the cross-tab lock after registering. The connection stays open.
   ;(async()=>{try{while(await stream()){}}catch{}finally{link.abort()}})()
  }
  try{
   if(navigator.locks)await navigator.locks.request(key,beat)
   else await beat()
  }catch{if(active&&epoch===session)cafe.setOnline(null)}
  finally{if(epoch===session)busy=false}
 }
 window.addEventListener('storage',e=>{
  if(!active||e.key!==key)return
  const memo=get()
  if(memo.at>Date.now()-110000)show(memo.online)
 })
 document.addEventListener('visibilitychange',update)
 return {setActive(on){
  if(active===on)return
  active=on;session++;busy=false
  if(active){since=0;update();timer=setInterval(update,85000)}
  else{clearInterval(timer);clearTimeout(watch);controller?.abort();controller=null}
 },update}
}

// Tea Time's live station. Render the next phrase ahead of playback so the
// main thread's frame rate never controls the beat. All sounds are made here.
function teaInstruments(){
 const rate=24000, beat=.8, pi=Math.PI*2, rnd=Math.random
 const cache=new Map()
 const make=(time,f)=>{
  const a=new Float32Array(Math.round(time*rate))
  for(let j=0;j<a.length;j++)a[j]=f(j/rate,j)
  return a
 }
 function note(k,voice){
  const key=voice+':'+k
  if(cache.has(key))return cache.get(key)
  const hz=440*Math.pow(2,(k-69)/12),bass=voice==='bass',bell=voice==='bell'
  const wave=make(bass?2:3.6,t=>{
   const p=pi*hz*t, x=p+.035*Math.sin(pi*4.2*t)
   if(bass)return (1-Math.exp(-t*130))*Math.exp(-t*1.55)*(.8*Math.sin(x)+.24*Math.sin(2*x)+.11*Math.sin(3*x)*Math.exp(-t*9))
   const attack=1-Math.exp(-t*(bell?85:63)), envelope=attack*Math.exp(-t*(bell?1.95:1.3))
   const tine=Math.sin(x+.42*Math.sin(2*x)*Math.exp(-t*4))
   return envelope*(.63*tine+.27*Math.sin(p*1.003)+.11*Math.sin(2*x)*Math.exp(-2*t)+
    (bell?.15:.055)*Math.sin(3.99*p)*Math.exp(-4*t)+.038*Math.sin(7*p)*Math.exp(-16*t))
  })
  cache.set(key,wave)
  return wave
 }
 let low=0,high=0
 const kick=make(.42,t=>Math.sin(pi*(48*t+1.04*(1-Math.exp(-t*72))))*Math.exp(-t*12)*(1-Math.exp(-540*t)))
 const snare=make(.28,t=>{
  const x=rnd()*2-1;low+=.4*(x-low);high+=.11*(x-high)
  return (1-Math.exp(-t*440))*(1.45*(low-high)*Math.exp(-t*17)+.35*Math.sin(pi*187*t)*Math.exp(-t*28))
 })
 const hat=make(.135,t=>{
  const x=rnd()*2-1;low+=.85*(x-low)
  return (x-low)*2.8*Math.exp(-t*38)
 })
 // Each voicing has a separate bass note and a small pool for sparse answers.
 const bars=[
  [36,[52,55,59,62],[67,71,74,76]], [40,[50,55,59,66],[66,69,71,74]],
  [33,[48,55,59,64],[64,67,71,72]], [31,[47,50,55,62],[62,66,67,71]],
  [29,[48,52,55,57],[64,67,69,72]], [33,[48,52,55,59],[67,71,72,76]],
  [38,[53,57,60,64],[64,65,69,72]], [31,[47,53,57,64],[62,65,69,71]],
  [36,[52,59,62,67],[64,67,71,74]], [35,[50,55,59,64],[64,67,71,74]],
  [33,[52,55,60,64],[67,69,72,76]], [31,[50,55,59,62],[62,67,71,74]],
  [29,[48,52,57,60],[64,67,69,72]], [40,[50,55,59,64],[64,66,67,71]],
  [38,[53,57,60,64],[65,69,72,76]], [31,[48,53,57,62],[62,65,67,69]]
 ]
 let index=0
 const duration=16*beat
 function phrase(){
  const a=new Float32Array(Math.round((duration+3.6)*rate))
  const mix=(wave,start,gain,hold=4)=>{
   const from=Math.max(0,Math.round(start*rate)), length=Math.min(wave.length,Math.round(hold*rate),a.length-from)
   const fade=Math.min(Math.round(.065*rate),length>>2)
   for(let i=0;i<length;i++)a[from+i]+=wave[i]*gain*Math.min(1,(length-i)/fade)
  }
  for(let bar=0;bar<4;bar++){
   const m=index++%bars.length,[root,chord,accents]=bars[m],base=4*beat*bar
   const hit=(pos,delay=0)=>base+pos*beat+delay
   const quiet=m===8||m===9||m===14
   for(let j=0;j<4;j++){
    mix(note(chord[j],'keys'),hit(0,j*.016),.118-j*.008,2.8)
    if(m%4!==2)mix(note(chord[j],'keys'),hit(m%2?2.55:2.05,j*.01),.041,.78)
   }
   mix(note(root,'bass'),hit(0,.014),.23,1.46)
   mix(note(root+(m%3===1?7:12),'bass'),hit(2.02),.14,.83)
   if(!quiet&&rnd()<.58)mix(note(bars[(m+1)%bars.length][0]-1,'bass'),hit(3.57),.08,.28)
   if(!quiet||m===9)for(const k of (m%2?[0,1.56,2.56]:[0,2.01]))mix(kick,hit(k),k===0?.40:.28)
   if(!quiet)for(const k of [1,3])mix(snare,hit(k,.02+rnd()*.013),.144)
   for(let i=0;i<8;i++)if(!quiet||i%2===0)mix(hat,hit(i*.5+(i%2?.06:0),rnd()*.009),(i%2?.024:.042)*(.75+rnd()*.45))
   const phrases=[[.57,1.56,2.02],[1.04,2.56],[.56,1.05,1.56,3.03],[2.56,3.06],[]]
   const pattern=phrases[m%4===3?4:Math.floor(rnd()*5)]
   let j=Math.floor(rnd()*4)
   for(const off of pattern){
    const v=.056+rnd()*.028
    const tone=note(accents[j],'bell')
    mix(tone,hit(off,.02),v,1.4);mix(tone,hit(off,.62),v*.23,1.15)
    j=(j+(rnd()>.58?1:3))%4
   }
  }
  return a
 }
 return {phrase,rate,duration,noise:()=>make(7,()=>.19*(rnd()*2-1))}
}
function setupCafe(){
 const box=$('cafe'),count=$('cafeCount'),btn=$('cafePlay'),status=$('cafeStatus'),slider=$('cafeVolume'),mute=$('cafeMute')
 const modes={lofi:$('cafeLofi'),noise:$('cafeNoise')}
 const key='tibo-time.radio.'
 function read(k){try{return localStorage.getItem(key+k)}catch{return null}}
 function save(k,v){try{localStorage.setItem(key+k,String(v))}catch{}}
 const toggle=$('musicToggle'),station=$('station'),hide=$('musicMin')
 let inRoom=false,expanded=false,watch
 const active=true
 const inUse=()=>expanded||playing
 function expand(next){
  expanded=next
  toggle.hidden=next
  toggle.setAttribute('aria-expanded',String(next))
  station.toggleAttribute('data-open',next)
  watch?.(inUse())
 }
 let paused=read('paused')==='true',playing=false,last=30,mode=read('mode')==='noise'?'noise':'lofi'
 let ctx,master,bank,channel,filter,sources=[],timer,next=0,generation=0
 function ramp(node,value,sec=.06){
  node.gain.cancelScheduledValues(ctx.currentTime)
  node.gain.setTargetAtTime(value,ctx.currentTime,sec)
 }
 function volume(n){
  slider.value=String(n)
  if(n>0)last=n
  if(master)ramp(master,n/100)
  mute.toggleAttribute('data-muted',n===0)
  mute.title=n?'Mute':'Unmute'
  mute.setAttribute('aria-label',mute.title)
 }
 function paint(value,msg){
  playing=value
  const what=mode==='lofi'?'Lo-fi':'White noise'
  toggle.querySelector('span').textContent=what
  toggle.setAttribute('aria-label',(value?'Open player · ':'Play ')+what)
  toggle.toggleAttribute('data-playing',value)
  watch?.(inUse())
  box.toggleAttribute('data-playing',value)
  $('station')?.toggleAttribute?.('data-playing',value)
  for(const [m,b] of Object.entries(modes))b.setAttribute('aria-pressed',String(mode===m))
  btn.title=(value?'Pause ':'Play ')+what
  btn.setAttribute('aria-label',btn.title)
  status.textContent=msg||what+(value?' playing':' paused')
 }
 function release(){
  clearInterval(timer)
  if(!channel)return
  const old=channel
  ramp(old,0,.035)
  for(const s of sources){try{s.stop(ctx.currentTime+.24)}catch{}}
  sources=[];channel=null
  setTimeout(()=>old.disconnect(),320)
 }
 function stop(){
  const ticket=++generation
  release();paint(false)
  if(ctx)setTimeout(()=>{if(generation===ticket&&!playing)ctx.suspend().catch(()=>{})},320)
 }
 function add(a,time,loop=false){
  const b=ctx.createBuffer(1,a.length,bank.rate)
  b.copyToChannel(a,0)
  const src=ctx.createBufferSource();src.buffer=b;src.loop=loop
  src.connect(channel);sources.push(src)
  src.onended=()=>{src.disconnect();sources=sources.filter(s=>s!==src)}
  src.start(time)
 }
 function fill(){
  if(!channel||mode!=='lofi'||ctx.state!=='running')return
  if(next<ctx.currentTime)next=ctx.currentTime+.12
  while(next<ctx.currentTime+68){
   const a=bank.phrase()
   if(next<ctx.currentTime)next=ctx.currentTime+.03
   add(a,next)
   next+=bank.duration
  }
 }
 function start(){
  if(!active||paused||playing||!ctx||ctx.state!=='running')return
  if(!bank)bank=teaInstruments()
  release()
  channel=ctx.createGain();channel.gain.value=0
  channel.connect(mode==='lofi'?filter:master)
  ramp(channel,mode==='lofi'?.94:.64,.11)
  if(mode==='noise')add(bank.noise(),ctx.currentTime,true)
  else{
   const a=bank.phrase()
   next=ctx.currentTime+.04
   add(a,next);next+=bank.duration
   timer=setInterval(fill,4000)
  }
  paint(true)
 }
 function play(){
  try{
   if(!ctx){
    ctx=new (window.AudioContext||window.webkitAudioContext)()
    master=ctx.createGain();master.gain.value=+slider.value/100
    const limiter=ctx.createDynamicsCompressor()
    limiter.threshold.value=-9;limiter.ratio.value=4;limiter.release.value=.28
    master.connect(limiter);limiter.connect(ctx.destination)
    filter=ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=5900;filter.Q.value=.45
    filter.connect(master)
    ctx.onstatechange=()=>{
     if(ctx.state==='running')start()
     else if(playing){release();paint(false)}
    }
   }
   const ticket=++generation
   if(ctx.state==='running')start()
   else{
    paint(false,'Press play to start')
    ctx.resume().then(()=>{if(ticket===generation)start()}).catch(()=>{if(ticket===generation)paint(false,'Press play to start')})
   }
  }catch{paint(false,'Audio unavailable');toast('Audio unavailable in this browser.')}
 }
 const saved=Number(read('volume')??30)
 volume(Number.isFinite(saved)&&saved>=0&&saved<=100?saved:30)
 paint(false)
 slider.oninput=()=>{volume(+slider.value);save('volume',slider.value)}
 mute.onclick=()=>{volume(+slider.value===0?last:0);save('volume',slider.value)}
 btn.onclick=()=>{
  if(!active)return
  paused=playing;save('paused',paused)
  if(paused)stop();else play()
 }
 for(const [m,b] of Object.entries(modes))b.onclick=()=>{
  if(!active)return
  if(playing&&mode===m)return
  mode=m;paused=false;save('mode',mode);save('paused',false)
  release();paint(false);play()
 }
 const hint=show=>count.setAttribute('aria-expanded',String(show))
 count.onclick=()=>hint(count.getAttribute('aria-expanded')!=='true')
 count.onblur=()=>hint(false)
 count.onkeydown=e=>{if(e.key==='Escape')hint(false)}
 toggle.onclick=()=>{
  expand(true)
  if(!playing){paused=false;save('paused',false);play()}
  btn.focus({preventScroll:true})
 }
 hide.onclick=()=>{hint(false);expand(false);toggle.focus({preventScroll:true})}
 station.onkeydown=e=>{if(e.key==='Escape')hide.onclick()}
 return {
  watch(fn){watch=fn},inUse,
  setActive(on){
   box.hidden=!on
   if(on)regular?.draw()
   if(inRoom===!!on)return
   inRoom=!!on
   if(!on)hint(false)
   expand(!!on)
   if(on&&!paused&&!playing)play()
  },
  setOnline(n){
   const known=Number.isSafeInteger(n)&&n>=0
   count.toggleAttribute('data-live',known)
   count.querySelector('span').textContent=known?n.toLocaleString('en-US')+' online':'Offline'
  }
 }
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



// A short shower of pixel notes, stars and tapioca pearls for the live handoff.
function teaArrival(room){
 if(!room || room.hidden || document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches || room.querySelector('.tea-arrival'))return
 const burst=document.createElement('div')
 burst.className='tea-arrival'
 burst.setAttribute('aria-hidden','true')
 const colors=['#66263f','#fff4b1','#d44436','#fffbea']
 const small=window.matchMedia('(max-width:650px)').matches
 const count=small?18:28
 for(let i=0;i<count;i++){
  const p=document.createElement('i')
  const side=i%2?1:-1
  // Dense at the start, then slow to a handful of drifting notes.
  const t=i/(count-1)
  const x=3+(i*17%25)
  p.style.left=(side<0?x:100-x)+'%'
  p.style.color=colors[(i+Math.floor(i/4))%colors.length]
  p.style.animationDelay=(3*t*t)+'s'
  p.style.animationDuration=(1.85+1.15*t)+'s'
  p.style.setProperty('--drift',side*(2+i%6)+'cqw')
  p.style.setProperty('--tilt',side*(8+i%5*4)+'deg')
  burst.append(p)
 }
 room.append(burst)
 setTimeout(()=>burst.remove(),6000)
}

// The server projects a shared sample. A private Usage timestamp overrides
// one window for this browser only. Neither source can trigger a public reset.
function setupRegularClock(){
 const face=$('regularClock'),room=$('cafe'),controls=$('windowOptions')
 if(!controls?.querySelectorAll||!face)return
 const choices=[...controls.querySelectorAll('[data-window]')]
 const spans={fiveHour:18000000,weekly:604800000}
 const key='tibo-time.windows.v1'
 const load=()=>{try{return JSON.parse(localStorage.getItem(key))||{}}catch{return {}}}
 let config=load(),mode=config.mode==='weekly'?'weekly':'fiveHour'
 const linked=typeof setupResetSync==='function'?setupResetSync(()=>{signature='';draw()}):null
 let snapshot,offset=0,signature='',digits='',refreshed=0,updating=false
 function save(){
  config.mode=mode
  try{localStorage.setItem(key,JSON.stringify(config))}
  catch{toast('Changes will last until you close this tab.')}
 }
 const now=()=>Date.now()+offset
 const valid=t=>Number.isSafeInteger(t)&&t>0
 function receive(c,started){
  if(!valid(c?.serverNow)||!c.windows||c.serverNow<(snapshot?.serverNow||0))return
  const end=Date.now()
  // Use the midpoint of the request to compensate for local clock drift.
  if(end-started>=0&&end-started<=10000)offset=c.serverNow-Math.round((started+end)/2)
  snapshot=c
  refreshed=end
  draw()
 }
 async function sync(){
  if(updating||Date.now()-refreshed<20000||location.origin!=='https://sidiment.github.io')return
  updating=true
  const started=Date.now()
  try{
   const res=await fetch(new URL('/clock',cloudFeed),{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(6000)})
   if(res.ok)receive(await res.json(),started)
  }catch{}finally{refreshed=Date.now();updating=false}
 }
 function details(){
  const automatic=linked?.read(mode)
  if(automatic)return {...automatic,personal:true}
  const time=now(),span=spans[mode],mine=config[mode]
  if(valid(mine)&&mine>time)return {target:mine,personal:true}
  const base=snapshot?.anchor||Date.parse(data.observations[0]?.at)
  if(!valid(base)||base>time)return {}
  const supplied=snapshot?.windows?.[mode]
  const target=valid(supplied)&&supplied>time?supplied:base+(1+Math.floor((time-base)/span))*span
  return {target,base,personal:false}
 }
 function draw(){
  if(room.hidden)return
  const {target,personal,active,status}=details()
  if(!active&&config[mode]&&config[mode]<=now()){
   delete config[mode];save()
   toast('Your timer ended. Check Usage for your next reset.')
  }
  const sig=[mode,target,personal,active,status].join('/')
  if(signature!==sig){
   digits='';signature=sig
   for(const b of choices)b.setAttribute('aria-pressed',String(b.dataset.window===mode))
   const label=$('regularLabel')
   label.textContent=target?(active?'Codex reset':personal?'My reset':'Reset estimate')+' · '+(target-now()>86400000?rowFmt.format(target):new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(target)):active?(status==='Synced'?'No reset time for this window':status):'Waiting for a reset sample'
   $('myWindow').hidden=!!active
   label.title=target?stamp(target):''
   $('myWindow').textContent=personal?'Edit my time':'Set my time'
  }
  if(!target){
   if(digits!=='empty'){
    digits='empty';face.textContent='— — : — — : — —';face.setAttribute('aria-label','No estimate available')
   }
   if(!active&&!busy&&!document.hidden)sync()
   return
  }
  const remaining=Math.max(0,Math.ceil((target-now())/1000))
  const time=[Math.floor(remaining/3600),Math.floor(remaining/60)%60,remaining%60].map(pad).join(':')
  if(digits!==time){
   digits=time
   face.innerHTML=pixels(time)
   face.setAttribute('aria-label',time+(personal?' until your reset':' until the estimated reset'))
  }
 }
 function settings(){
  if(linked?.read(mode))return $('syncUsage').onclick()
  const {base,personal,target}=details()
  const sample=base||snapshot?.anchor
  const name=mode==='weekly'?'weekly':'5-hour'
  const note=valid(sample)?'The shared estimate repeats every '+(mode==='weekly'?'7 days':'5 hours')+' from a sample reset observed on '+esc(stamp(sample))+'.':'The shared clock needs an observed reset.'
  dialog('Your '+name+' reset','<p>'+note+' Your account can reset at a different time.</p>'+
   '<p>Copy the next '+name+' reset time from '+ext('https://chatgpt.com/codex/settings/usage','Usage')+' in your local time zone.</p>'+
   '<form id="windowForm"><label for="myReset">Local date and time · '+esc(Intl.DateTimeFormat().resolvedOptions().timeZone)+'</label>'+
   '<input id="myReset" type="datetime-local" required><small>Saved on this browser only. When your timer ends, the shared estimate returns.</small>'+
   '<div class="timer-actions"><button type="submit">Start countdown</button><button type="button" id="useShared">Use shared estimate</button></div></form>'+
   '<small>'+ext('https://help.openai.com/en/articles/20001498-how-resets-work-in-codex','How reset windows work')+'</small>')
  const input=$('myReset')
  const local=ms=>new Date(ms-new Date(ms).getTimezoneOffset()*60000).toISOString().slice(0,16)
  input.min=local(now())
  if(personal)input.value=local(target)
  input.oninput=()=>input.setCustomValidity('')
  const apply=()=>{
   save();signature='';draw();$('dialog').close()
  }
  $('windowForm').onsubmit=e=>{
   e.preventDefault()
   const t=new Date(input.value).getTime()
   if(!valid(t)||t<=now()||t-now()>31*86400000||local(t)!==input.value){
    input.setCustomValidity('Choose a valid upcoming time within 31 days.');input.reportValidity();return
   }
   config[mode]=t;apply()
  }
  $('useShared').onclick=()=>{delete config[mode];apply()}
 }
 for(const b of choices)b.onclick=()=>{mode=b.dataset.window;save();draw()}
 $('myWindow').onclick=$('regularInfo').onclick=settings
 window.addEventListener('storage',e=>{
  if(e.key!==key)return
  config=load();mode=config.mode==='weekly'?'weekly':'fiveHour';signature='';draw()
 })
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!room.hidden)draw()})
 setInterval(()=>{if(!document.hidden)draw()},1000)
 return {receive,draw}
}

// A read-only handle to the helper's small timestamp file. Do not accept
// credentials, CLI logs, session files, arbitrary JSON or directory handles.
function setupResetSync(redraw){
 const button=$('syncUsage')
 if(!button)return null
 let handle=null,latest=null,blocked=false,issue='',epoch=0,loading=false
 const supported=typeof window.showOpenFilePicker==='function'
 const database='tibo-time-reset-handles'
 const channel=typeof BroadcastChannel==='function'?new BroadcastChannel(database):null
 function storage(action,file){
  return new Promise((resolve,reject)=>{
   const open=indexedDB.open(database,1)
   open.onupgradeneeded=()=>open.result.createObjectStore('settings')
   open.onerror=()=>reject(open.error)
   open.onsuccess=()=>{
    const db=open.result
    try{
     const t=db.transaction('settings',action==='get'?'readonly':'readwrite')
     const store=t.objectStore('settings')
     const op=action==='put'?store.put(file,'clock'):store[action]('clock')
     t.oncomplete=()=>{db.close();resolve(op.result)}
     t.onabort=()=>{db.close();reject(t.error)}
    }catch(e){db.close();reject(e)}
   }
  })
 }
 const fresh=()=>latest&&Date.now()-latest.updatedAt<=300000&&latest.updatedAt<=Date.now()+60000
 const label=()=>!handle?'Auto-sync':blocked?'Resume sync':issue?'Check sync':!fresh()?'Sync paused':'Synced'
 function paint(){
  button.textContent=label()
  button.toggleAttribute('data-ok',!!handle&&!blocked&&!issue&&!!fresh())
  redraw()
 }
 function read(mode){
  if(!handle)return null
  const ok=!blocked&&!issue&&fresh()
  return {active:true,status:label(),target:ok&&latest.windows[mode]>Date.now()?latest.windows[mode]:null}
 }
 async function parse(fileHandle){
  if(fileHandle.name!=='tibo-reset.json')throw Error()
  const file=await fileHandle.getFile()
  if(file.size>1024||file.size<40)throw Error()
  const raw=JSON.parse(await file.text())
  const keys=x=>Object.keys(x).sort().join(',')
  if(raw?.format!=='tibo-reset-v1'||keys(raw)!=='format,updatedAt,windows'||!Number.isSafeInteger(raw.updatedAt)||
     raw.updatedAt<=0||raw.updatedAt>Date.now()+60000||keys(raw.windows)!=='fiveHour,weekly')throw Error()
  for(const t of Object.values(raw.windows))if(t!==null&&(!Number.isSafeInteger(t)||t<=0||t>raw.updatedAt+32*86400000))throw Error()
  return raw
 }
 async function refresh(){
  if(!handle||loading||document.hidden||blocked)return
  const version=epoch,src=handle
  loading=true
  try{
   const grant=await src.queryPermission({mode:'read'})
   if(version!==epoch)return
   if(grant!=='granted'){blocked=true;latest=null;return}
   const item=await parse(src)
   if(version!==epoch)return
   latest=item;issue=''
  }catch{if(version===epoch){issue='Check the selected file.';latest=null}}
  finally{loading=false;if(version===epoch)paint()}
 }
 async function restore(){
  const version=++epoch
  try{
   const file=await storage('get')
   if(version!==epoch)return
   handle=file||null;blocked=false;issue='';latest=null
   if(handle)await refresh()
   else paint()
  }catch{}
 }
 async function clear(){
  ++epoch;handle=null;blocked=false;latest=null;issue=''
  paint()
  try{await storage('delete');channel?.postMessage('reload')}catch{}
 }
 function open(){
  const note=handle?(blocked?'Allow read access again to resume.':issue||(!fresh()?'Sync paused. Restart the helper in the same folder.':'Synced locally. Last check · '+stamp(latest.updatedAt))):''
  dialog('Sync from Codex',supported?
   '<p>Use your own 5-hour and weekly reset times. Requires desktop Chrome or Edge, Node.js 20+ and the '+ext('https://developers.openai.com/codex/cli/','Codex CLI')+' signed in with ChatGPT.</p>'+
   '<ol class="syncSteps"><li><button id="getHelper" type="button">Download helper</button> · '+ext('https://github.com/Sidiment/Tibo-Clock/blob/main/tibo-sync.mjs','Review source')+'</li>'+
   '<li>In a private folder with the helper, run <code>node tibo-sync.mjs</code> and leave it running.</li>'+
   '<li>Choose only the generated <code>tibo-reset.json</code> below.</li></ol>'+
   '<small>Codex checks every 2 minutes. Only reset times and a sync timestamp are read locally. No credentials or personal usage are sent to Tibo Time. Press Ctrl+C in the terminal to stop the helper.</small>'+
   '<p role="status" id="syncNote">'+esc(note)+'</p><div class="timer-actions"><button type="submit" id="pickReset">'+(blocked?'Resume sync':handle?'Choose another file':'Choose tibo-reset.json')+'</button>'+
   (handle?'<button id="unlinkReset" type="button">Disconnect</button>':'')+'</div>':
   '<p>Automatic sync needs desktop Chrome or Edge and a signed-in Codex CLI. You can still set your time from '+ext('https://chatgpt.com/codex/settings/usage','Usage')+'.</p>')
  if(!supported)return
  $('getHelper').onclick=()=>{
   const url=URL.createObjectURL(new Blob([syncHelperSource()],{type:'text/javascript;charset=utf-8'}))
   const link=document.createElement('a');link.href=url;link.download='tibo-sync.mjs';link.click()
   setTimeout(()=>URL.revokeObjectURL(url),30000)
  }
  if(handle)$('unlinkReset').onclick=async()=>{await clear();$('dialog').close();toast('Sync disconnected. Stop the helper with Ctrl+C.')}
  $('pickReset').onclick=async()=>{
   const status=$('syncNote')
   try{
    let file
    if(blocked&&handle){
     if(await handle.requestPermission({mode:'read'})!=='granted'){status.textContent='Read access was not granted.';return}
     file=handle
    }else{
     ;[file]=await window.showOpenFilePicker({multiple:false,excludeAcceptAllOption:true,types:[{description:'Tibo reset times',accept:{'application/json':['.json']}}]})
    }
    const value=await parse(file)
    if(!$('dialog').open||$('syncNote')!==status)return
    ++epoch;handle=file;latest=value;issue='';blocked=false
    if(!latest.windows.fiveHour&&latest.windows.weekly)$('windowOptions').querySelector('[data-window="weekly"]')?.click()
    paint()
    let remember=true
    try{await storage('put',file);channel?.postMessage('reload')}catch{remember=false}
    $('dialog').close()
    toast(!fresh()?'Sync paused. Start the local helper.':remember?'Auto-sync connected.':'Sync connected for this tab.')
   }catch(e){if(e.name!=='AbortError')status.textContent='Choose tibo-reset.json created by the Tibo Time helper.'}
  }
 }
 button.onclick=open
 if(supported){
  if(channel)channel.onmessage=()=>restore()
  document.addEventListener('visibilitychange',refresh)
  setInterval(refresh,20000)
  restore()
 }
 return {read,clear}
}

// Match the downloadable script to this release, including when offline.
function syncHelperSource(){return "#!/usr/bin/env node\n// Tibo Time \u2022 optional local Codex reset clock. Node 20+, no dependencies.\n// Run in a private, non-synced folder: node tibo-sync.mjs\n// Uses the signed-in Codex CLI over stdio. No browser credentials, network\n// listener, model turns, or reset redemptions. Codex contacts its own service.\n// https://developers.openai.com/codex/app-server/\nimport {\n  constants as F, closeSync, existsSync, fchmodSync, fstatSync, ftruncateSync,\n  lstatSync, openSync, readSync, writeSync\n} from 'node:fs'\nimport {spawn, spawnSync} from 'node:child_process'\nimport {delimiter, join} from 'node:path'\nimport {createInterface} from 'node:readline'\n\nconst file = 'tibo-reset.json'\nconst format = 'tibo-reset-v1'\nconst windowsOS = process.platform === 'win32'\nconst usage = `Tibo Time \u2022 local reset sync (Node 20+)\n1. Install Codex CLI and sign in with ChatGPT using codex login.\n2. In a private, non-synced folder run: node tibo-sync.mjs\n3. Choose tibo-reset.json in Tibo Time. Leave this terminal running.\nCodex checks your limits every two minutes and on changes. The file contains\nonly reset timestamps, update time and a format marker. No uploads by this helper.\nPress Ctrl+C to stop. Delete tibo-reset.json when you no longer need it.`\nif (process.argv.length > 2 || Number(process.versions.node.split('.')[0]) < 20) {\n  console.log(usage)\n  process.exit(['--help','-h'].includes(process.argv[2]) ? 0 : 1)\n}\n\nfunction cli() {\n  if (!windowsOS) return ['codex']\n  // Avoid cmd.exe, command interpolation, and shell search of the working folder.\n  for (const dir of process.env.PATH.split(delimiter)) {\n    if (!dir) continue\n    const exe = join(dir, 'codex.exe')\n    if (existsSync(exe)) return [exe]\n    const js = join(dir, 'node_modules', '@openai', 'codex', 'bin', 'codex.js')\n    if (existsSync(js)) return [process.execPath, js]\n  }\n  throw Error()\n}\n\n// On Windows chmod(0600) does not install an owner-only ACL.\nfunction restrictWindowsFile() {\n  const shell = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')\n  const result = spawnSync(shell, ['-NoLogo','-NoProfile','-NonInteractive','-Command',`\n    $ErrorActionPreference = 'Stop'\n    $f = Get-Item -Force -LiteralPath '.\\\\tibo-reset.json'\n    if ($f.Attributes -band [System.IO.FileAttributes]::ReparsePoint) { exit 1 }\n    $sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User\n    $acl = Get-Acl -LiteralPath $f.FullName\n    if (-not $acl.GetOwner([System.Security.Principal.SecurityIdentifier]).Equals($sid)) { exit 1 }\n    $acl.SetAccessRuleProtection($true, $false)\n    foreach ($r in @($acl.Access)) { $acl.RemoveAccessRuleSpecific($r) }\n    $acl.AddAccessRule([System.Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl','Allow'))\n    Set-Acl -LiteralPath $f.FullName -AclObject $acl\n  `], {stdio:'ignore', windowsHide:true, timeout:10000})\n  if (result.status !== 0) throw Error()\n}\n\nconst timestamp = n => Number.isSafeInteger(n) && n > 0 && n <= 8640000000000000\nfunction ownSnapshot(text) {\n  const item = JSON.parse(text)\n  const keys = obj => Object.keys(obj).sort().join(',')\n  return keys(item) === 'format,updatedAt,windows' && item.format === format &&\n    timestamp(item.updatedAt) && keys(item.windows) === 'fiveHour,weekly' &&\n    Object.values(item.windows).every(t => t === null || timestamp(t))\n}\nlet fd, previous\nfunction checkedFile() {\n  const disk = lstatSync(file, {bigint:true})\n  const open = fstatSync(fd, {bigint:true})\n  if (!disk.isFile() || disk.dev !== open.dev || disk.ino !== open.ino ||\n      open.nlink !== 1n || open.size > 1024n ||\n      (!windowsOS && open.uid !== BigInt(process.getuid()))) throw Error()\n  const buf = Buffer.alloc(Number(open.size))\n  if (readSync(fd, buf, 0, buf.length, 0) !== buf.length) throw Error()\n  return buf.toString()\n}\nfunction publish(windows) {\n  if (fd === undefined) {\n    const flags = F.O_RDWR | (F.O_NOFOLLOW || 0) | (F.O_NONBLOCK || 0)\n    let created = false\n    try {\n      fd = openSync(file, flags | F.O_CREAT | F.O_EXCL, 0o600)\n      created = true\n    } catch (e) {\n      if (e.code !== 'EEXIST' || !lstatSync(file).isFile()) throw e\n      fd = openSync(file, flags)\n    }\n    previous = checkedFile()\n    if (created ? previous !== '' : !ownSnapshot(previous)) throw Error()\n    if (windowsOS) restrictWindowsFile()\n    else fchmodSync(fd, 0o600)\n  }\n  if (checkedFile() !== previous) throw Error()\n  // Preserve the selected browser file handle. Fixed-width JSON keeps every\n  // subsequent update to one small write, even when a window disappears.\n  const text = JSON.stringify({format, updatedAt:Date.now(), windows}).padEnd(160) + '\\n'\n  if (writeSync(fd, text, 0, 'utf8') !== text.length) throw Error()\n  if (previous.length > text.length) ftruncateSync(fd, text.length)\n  previous = text\n}\n\nfunction limits(result) {\n  const item = result?.rateLimitsByLimitId?.codex ?? result?.rateLimits\n  if (!item || typeof item !== 'object' || (item.limitId && item.limitId !== 'codex') ||\n      !('primary' in item || 'secondary' in item)) return null\n  const windows = {fiveHour:null, weekly:null}\n  for (const w of [item.primary, item.secondary]) {\n    if (!timestamp(w?.resetsAt) || !timestamp(w.resetsAt * 1000)) continue\n    const ms = w.resetsAt * 1000\n    if (ms <= Date.now()) continue\n    if (w.windowDurationMins === 300) windows.fiveHour = ms\n    if (w.windowDurationMins === 10080) windows.weekly = ms\n  }\n  return windows\n}\n\nlet child, interval, timeout, pending = 1, seq = 1, stopped = false, status = ''\nfunction notice(message) {\n  if (message !== status) console.log(message)\n  status = message\n}\nfunction stop(error) {\n  if (stopped) return\n  stopped = true\n  clearInterval(interval)\n  clearTimeout(timeout)\n  if (fd !== undefined) closeSync(fd)\n  if (error) { console.error(error); process.exitCode = 1 }\n  else console.log('Sync stopped. The last local snapshot remains in tibo-reset.json if created.')\n  if (child) {\n    child.stdin.end()\n    setTimeout(() => child.kill(), 2000).unref()\n  }\n}\nconst unavailable = 'Codex unavailable. Check that Codex CLI is installed and signed in, then restart.'\nconst retry = 'Limits unavailable. Check codex login. Retrying in two minutes.'\nfunction send(message) {\n  child.stdin.write(JSON.stringify(message) + '\\n')\n}\nfunction request() {\n  if (stopped || pending) return\n  pending = ++seq\n  send({method:'account/rateLimits/read', id:pending})\n  timeout = setTimeout(() => { pending = 0; notice(retry) }, 30000)\n}\nfunction receive(line) {\n  if (stopped) return\n  let m\n  try { m = JSON.parse(line) } catch { return }\n  if (!m || typeof m !== 'object') return\n  const update = m.method === 'account/rateLimits/updated'\n  if (!update) {\n    if (!pending || m.id !== pending || m.method) return\n    clearTimeout(timeout)\n    pending = 0\n    if (m.id === 1) {\n      if (!m.result || m.error) return stop(unavailable)\n      send({method:'initialized'})\n      request()\n      interval = setInterval(request, 120000)\n      return\n    }\n  } else if (seq === 1) return\n  const windows = limits(update ? m.params : m.result)\n  if (!windows) { if (!update) notice(retry); return }\n  try { publish(windows) }\n  catch { return stop('Cannot safely update tibo-reset.json. Use a private writable folder with no conflicting file, then restart.') }\n  notice(windows.fiveHour || windows.weekly\n    ? 'Sync active. Select tibo-reset.json in Tibo Time. Press Ctrl+C to stop.'\n    : 'Sync active. No upcoming 5-hour or weekly reset is available yet.')\n}\n\nconsole.log(usage)\ntry {\n  const [command, ...args] = cli()\n  child = spawn(command, [...args, 'app-server', '--listen', 'stdio://'], {\n    stdio:['pipe','pipe','ignore'], windowsHide:true\n  })\n  child.on('error', () => stop(unavailable))\n  child.on('exit', () => stop(unavailable))\n  child.stdin.on('error', () => stop(unavailable))\n  child.stdout.on('error', () => stop(unavailable))\n  for (const sig of ['SIGINT','SIGTERM','SIGHUP']) process.once(sig, () => stop())\n  createInterface({input:child.stdout, crlfDelay:Infinity}).on('line', receive)\n  timeout = setTimeout(() => stop(unavailable), 30000)\n  send({method:'initialize', id:1, params:{\n    clientInfo:{name:'tibo_time', title:'Tibo Time', version:'1.0.0'}\n  }})\n} catch { stop(unavailable) }\n"}
