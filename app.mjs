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
 const p=pred.post
 const live=pred.target>Date.now()
 const anytime=pred.mode==='anytime'
 const why='<button id="reason">Why? '+icon('arrow')+'</button>'
 if(anytime&&p){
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
  if(!document.hidden||alerts.enabled()||ballotUI?.watching?.())refresh()
  poll()
 },period-(Date.now()-pollPhase)%period)
}
poll()
document.addEventListener('visibilitychange',()=>{if(!document.hidden){tick();if(Date.now()-checked>30000)refresh()}})
refresh()

// The only vote-related data sent on a normal feed read is the public tally.
function setupBallot(){
 const box=$('poll')
 if(!box||location.origin!=='https://sidiment.github.io'||!box.querySelectorAll)return
 box.hidden=false
 const poll='reset-v1',storageKey='tibo-time-'+poll
 const options=[...box.querySelectorAll('[data-choice]')]
 const total=$('voteTotal'),toggle=$('voteMode'),endpoint=new URL('/poll',cloudFeed)
 const names=options.map(b=>b.dataset.choice)
 const label=n=>n.toLocaleString('en-US')+(n===1?' vote':' votes')
 const read=()=>{try{return JSON.parse(localStorage.getItem(storageKey))||{}}catch{return {}}}
 let selected=read().vote,results=names.includes(selected),saving=false,latest,previous=0
 function valid(t){
  return t?.poll===poll&&names.every(c=>Number.isSafeInteger(t.counts?.[c])&&t.counts[c]>=0)
    &&t.total===names.reduce((n,c)=>n+t.counts[c],0)
 }
 const progress=$('goalProgress'),goalCount=$('goalCount')
 const roundOf=t=>t?.round||1
 const storedVote=t=>{const s=read();return (s.round||1)===roundOf(t)?s.vote:undefined}
 let linked=false,wasWaiting=false
 const reviewing=()=>location.hash==='#review-round-1'
 const watching=()=>reviewing()&&roundOf(latest)===1
 const asked='2026-12-30T00:08:58.273Z'
 const originPost='https://x.com/thsottiaux/status/2138064766333804799'
 function goal(){
  if(!progress||!latest)return
  const n=roundOf(latest)
  progress.value=Math.min(1000,latest.total)
  goalCount.textContent=progress.value.toLocaleString('en-US')+' / 1,000'
  $('roundNo').textContent='Round '+n.toLocaleString('en-US')
  $('roundLog').disabled=false
  if(reviewing()){
   document.title=(n===1?latest.total.toLocaleString('en-US')+' / 1,000 votes':'Reply ready')+' · Tibo Time'
   if($('liveRound'))$('liveRound').textContent='Round '+n+' is open · '+label(latest.total)+' of 1,000.'
   if(n>1){
    $('roundLog').textContent='Review round 1 reply'
    $('roundLog').onclick=()=>showRounds(1,true)
    if(wasWaiting&&$('liveRound')&&$('dialog').open){
     $('dialog').close()
     showRounds(1,true)
    }
   }
   wasWaiting=n===1
  }
  if(!linked&&!$('dialog').open&&/^#(rounds|round-\d+|review-round-\d+)$/.test(location.hash)){
   linked=true
   const wanted=Number(location.hash.match(/\d+$/)?.[0])||0
   showRounds(wanted,location.hash.startsWith('#review-round-'))
  }
 }
 function duration(a,b){
  const m=Math.round((Date.parse(b)-Date.parse(a))/60000)
  return m<1?'under a minute':(m>=1440?Math.floor(m/1440)+'d ':'')+(m>=60?Math.floor(m%1440/60)+'h ':'')+m%60+'m'
 }
 function replyText(r){
  const parts=names.map((k,i)=>['Reset now','Give me time','Skip this one'][i]+' — '+r.counts[k]+' ('+(r.counts[k]/10).toFixed(1)+'%)')
  return '“When is a good time?” Our Codex reset poll hit 1,000 votes in round '+r.round+'!\n\n'+parts.join('\n')+'\n\nhttps://sidiment.github.io/Tibo-Clock/#round-'+r.round+'\n— Tibo Time #TiboTime'
 }
 function roundCard(r,review){
  if(!valid({...r,poll})||r.total!==1000||!Number.isSafeInteger(r.round))return ''
  const breakdown=names.map((k,i)=>'<div class="goalRow"><b>'+['Reset now','Give me time','Skip this one'][i]+'</b><span>'+r.counts[k]+' · '+(r.counts[k]/10).toFixed(1)+'%</span></div>').join('')
  const start=r.round===1?asked:r.startAt
  const obs=data.observations.filter(o=>Date.parse(o.at)>=Date.parse(start)).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at))[0]
  const outcome=obs?'<small>Reset observed · '+stamp(obs.at)+' · '+duration(start,obs.at)+(r.round===1?' after Tibo’s question':' after this round opened')+'</small>':'<small>Waiting for a reset observation.</small>'
  const message=review?'<h3>Reply for review</h3><div class="words">'+esc(replyText(r))+'</div>'+ext('https://twitter.com/intent/tweet?in_reply_to=2138064766333804799&text='+encodeURIComponent(replyText(r)),'Review reply on X')+'<small>Check the account and the original post before sending. Only reply once. If the composer doesn’t open as a reply, paste the text under '+ext(originPost,'Tibo’s original post')+'.</small>':''
  return '<h3>Round '+r.round+' · 1,000 votes</h3><small>Closed '+stamp(r.at)+'</small><div class="explain">'+breakdown+'</div>'+outcome+message
 }
 function resetCard(o){
  const first=o.priorAt===asked
  return '<h3>Reset observed · '+stamp(o.at)+'</h3><div class="explain"><b>'+duration(o.priorAt,o.at)+'</b> '+(first?'after Tibo’s question':'since the previous observed reset')+'<br>'+label(o.total)+' in round '+o.round+' at detection · '+label(o.allVotes)+' overall<br>Reset now '+o.counts.now+' · Give me time '+o.counts.wait+' · Skip this one '+o.counts.skip+'</div><small>Detected '+stamp(o.detectedAt)+' · '+original(o,'Source post')+'</small>'
 }
 async function showRounds(wanted=0,review=false){
  const active=roundOf(latest)
  const r1=active===1
  const reminder=review&&r1?'<small>Keep this tab open. It checks every two minutes for the first 1,000 votes. Once the reply is ready, review it and send it from your X account. Background tabs may pause.</small>':''
  dialog('Rounds & resets','<p id="liveRound" role="status">Round '+active+' is open · '+label(latest.total)+' of 1,000.</p>'+reminder+'<div id="logBody"  aria-live="polite">Loading history…</div><small>Reset times come from a sample account. Your limits may update at a different time. Vote counts are recorded when we detect a reset.</small>')
  const body=$('logBody')
  const load=async q=>{
   const r=await fetch(endpoint.href+q,{...opts,signal:AbortSignal.timeout(6500)})
   if(!r.ok)throw Error()
   return r.json()
  }
  let list=latest.history||[]
  const [logs,back]=await Promise.allSettled([load('?resets=1'),wanted>0&&wanted<active&&!list.some(r=>r.round===wanted)?load('?before='+(wanted+1)):null])
  if(back.value?.history)list=back.value.history
  if(wanted)list=list.filter(r=>r.round===wanted)
  const records=logs.value?.resets||[]
  const pending=logs.status==='rejected'?'<small>Reset history is unavailable. Try again later.</small>':records.length?records.map(resetCard).join(''):'<small>No new reset observed since the poll opened.</small>'
  const more=list.length&&list.at(-1).round>1&&!wanted?'<button id="olderRounds">Older rounds</button>':''
  body.innerHTML=(list.map(r=>roundCard(r,review)).join('')||'<div class="explain">'+(r1||wanted>=active?'The final tally will appear here when the round reaches 1,000 votes.':'Round history is unavailable. Try again later.')+'</div>')+more+'<h3>Reset history</h3>'+pending
  function next(){
   const b=body.querySelector('#olderRounds')
   if(!b)return
   b.onclick=async()=>{
    b.disabled=true
    try{
     const older=(await load('?before='+list.at(-1).round)).history
     if(!older.length){b.remove();return}
     b.insertAdjacentHTML('beforebegin',older.map(r=>roundCard(r,false)).join(''))
     list=older
     if(list.at(-1).round===1)b.remove()
    }catch{b.textContent='Retry older rounds'}
    finally{b.disabled=false}
   }
  }
  next()
 }
 if($('roundLog'))$('roundLog').onclick=()=>showRounds()
 function draw(){
  goal()
  total.textContent=saving?'Saving…':!latest?'Poll offline':label(latest.total)
  toggle.textContent=!latest?'Retry':results?(selected?'Change vote':'Vote'):'See results'
  toggle.disabled=saving
  box.classList.toggle('results',!!latest&&results)
  const shares=names.map(c=>latest?.total?100*latest.counts[c]/latest.total:0)
  // Largest remainders keep the three displayed percentages at 100.
  const pct=shares.map(Math.floor)
  if(latest?.total){
   const order=[0,1,2].sort((a,b)=>(shares[b]-pct[b])-(shares[a]-pct[a]))
   for(let i=0,left=100-pct[0]-pct[1]-pct[2];i<left;i++)pct[order[i]]++
  }
  options.forEach((b,i)=>{
   const choice=names[i],n=latest?.counts[choice]||0
   b.disabled=saving||!latest
   b.setAttribute('aria-pressed',String(selected===choice))
   b.style.setProperty('--share',pct[i]+'%')
   b.querySelector('small').textContent=latest&&results?label(n):b.dataset.line
   b.querySelector('strong').textContent=pct[i]+'%'
  })
 }
 function accept(t,started=Date.now()){
  if(!saving&&started>=previous&&valid(t)){
   if(roundOf(t)<roundOf(latest))return
   const switched=latest&&roundOf(t)>roundOf(latest)
   latest=t;previous=started;selected=storedVote(t)
   if(switched||(!selected&&read().vote))results=!!selected
   draw()
  }
 }
 const opts={cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'}
 async function reload(){
  const started=Date.now()
  try{
   const r=await fetch(endpoint,{...opts,signal:AbortSignal.timeout(6000)})
   const t=await r.json()
   if(!r.ok||!valid(t))throw Error()
   accept(t,started)
  }catch{if(!latest)draw();toast('Poll unavailable. Try again shortly.')}
 }
 toggle.onclick=()=>{
  if(!latest)return reload()
  results=!results;draw()
  if(results&&Date.now()-previous>5000)reload()
 }
 async function cast(vote,round){
  const saved=read()
  if((saved.round||1)===round&&saved.vote===vote&&!saved.pending){results=true;selected=vote;draw();return}
  let id
  try{
   id=saved.id||crypto.randomUUID()
   localStorage.setItem(storageKey,JSON.stringify({id,vote:saved.vote,round:saved.round||1,pending:true}))
  }catch{toast('Allow local storage to keep one vote per browser.');return}
  const r=await fetch(endpoint,{...opts,method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({poll,id,vote,round}),signal:AbortSignal.timeout(9000)})
  const t=await r.json()
  if((!r.ok&&r.status!==409)||!valid(t))throw Error()
  latest=t;previous=Date.now()
  if(r.status===409){
   selected=storedVote(t);results=!!selected
   toast('That round closed. Choose again in round '+roundOf(t)+'.')
   return
  }
  try{localStorage.setItem(storageKey,JSON.stringify({id,vote,round}))}catch{}
  if(roundOf(t)>round){
   selected=undefined;results=false
   toast('You cast vote 1,000! Round '+round+' is saved. A new round is open.')
   return
  }
  selected=vote;results=true
  toast(({now:'Vote saved. Paws on the button!',wait:'Vote saved. One last prompt…',skip:'Vote saved. Enjoy the catnap.'})[vote])
  if(!matchMedia('(prefers-reduced-motion:reduce)').matches&&!paused){
   const motion={now:[0,-9,0,-5,0],wait:[0,-4,0],skip:[0,4,0]}[vote]
   canvas.animate?.(motion.map(y=>({transform:'translateY('+y+'px)'})),{duration:470,easing:'ease-out'})
  }
 }
 for(const b of options)b.onclick=async()=>{
  if(saving||!latest)return
  saving=true;draw()
  try{
   const round=roundOf(latest),vote=()=>cast(b.dataset.choice,round)
   if(navigator.locks)await navigator.locks.request(storageKey,vote)
   else await vote()
  }catch{toast('Could not confirm your vote. Try again.')}
  finally{saving=false;draw()}
 }
 window.addEventListener('storage',e=>{if(e.key===storageKey&&read().vote&&!read().pending){results=true;reload()}})
 $('aboutPoll').onclick=()=>dialog('Community poll','<p>Every 1,000 votes, we publish the final tally here and start a fresh round. You can change your choice until that round closes.</p><p>Round 1 prepares a public reply to '+ext(originPost,'Tibo’s question')+' signed “— Tibo Time #TiboTime”. The site owner sends it from their own X account after review. Voting never posts from your account.</p><p>Poll rounds and Codex resets are separate. We log the time a sample account sees a reset, how long it waited, and the vote count when detected.</p><small>One vote per browser per round. The server stores a hash of a random local ID and your choice. Only totals are public. Other browsers or clearing site data can count you again.</small>')
 return {accept,watching,missing(){if(!latest&&!saving)draw()}}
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

