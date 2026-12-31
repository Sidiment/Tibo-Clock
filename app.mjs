const ttInbound=ttSharedCard(location.hash)
if(ttInbound)history.replaceState(history.state,'',location.pathname+location.search+'#tea')
import {forecast} from './forecast.mjs?v=7'
import {analyze} from './engine.mjs?v=7'
import {quick} from './quick.mjs'

const $=id=>document.getElementById(id)
const esc=s=>String(s??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]))
const icon=n=>'<svg aria-hidden="true"><use href="#'+n+'"/></svg>'
const ext=(u,t)=>'<a target="_blank" rel="noopener noreferrer" href="'+esc(u)+'">'+esc(t)+icon('out')+'</a>'
const original=(p,label='Open on X')=>ext('https://x.com/'+encodeURIComponent(p.author||'thsottiaux')+'/status/'+encodeURIComponent(p.id),label).replace('<a ', '<a class="original" ')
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
   const kind=p?.analysis?.inferred?'Estimate':({history:'Estimate',by:'By',day:'Estimate',at:'Announced',around:'Around'})[pred.mode]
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
 data.posts.forEach(p=>p.analysis=analyze(p,data))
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
 '<p>Tibo Time checks public indexes of '+ext('https://x.com/thsottiaux/with_replies','Tibo’s posts and replies')+'. These can lag behind X or miss posts.</p>'+providers+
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
// A private invitation is a random room code, never a browser or chat ID.
// Keep it in this tab only. Fragments are not sent to the static host.
let teaInviteMinutes=25,teaParty='',teaPartyChanged
const teaPartyKey='tibo-time.invite.v1'
function teaSetParty(code){
 if(!code||code===teaParty)return
 teaParty=code
 try{sessionStorage.setItem(teaPartyKey,JSON.stringify({code,at:Date.now()}))}catch{}
 teaPartyChanged?.()
}
function teaPairLink(minutes){
 if(!teaParty){
  const bytes=crypto.getRandomValues(new Uint8Array(16))
  teaSetParty(Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join(''))
 }
 const m=Number.isInteger(minutes)&&minutes>0&&minutes<=180?minutes:25
 return 'https://sidiment.github.io/Tibo-Clock/?via=invite&min='+m+'#tea-'+teaParty
}
function teaTakeInvite(){
 function take(){
  const code=/^#tea-([a-f0-9]{32})$/.exec(location.hash)
  if(!code)return false
  const incoming=new URLSearchParams(location.search).get('via')==='invite'
  try{history.replaceState(history.state,'',location.pathname+location.search+'#tea')}catch{}
  if(incoming)teaSetParty(code[1])
  return incoming
 }
 if(!take()){
  try{
   const saved=JSON.parse(sessionStorage.getItem(teaPartyKey))
   if(typeof saved?.code==='string'&&/^[a-f0-9]{32}$/.test(saved.code)&&saved.at<=Date.now()&&Date.now()-saved.at<4*3600000)teaParty=saved.code
   else sessionStorage.removeItem(teaPartyKey)
  }catch{}
 }
 window.addEventListener('hashchange',take)
 const normal=$('inviteSeat'),focus=$('focusInviteSeat')
 const inviteSeen=typeof teaNewFeature==='function'?teaNewFeature('invite-listen-v1',normal,focus):null
 function guide(copied=false,manual=''){
  const intro=manual?'Copy the link below and send it privately to one friend.':
   copied?'Invite copied. Send it privately to one friend.':'Copy an invite and send it privately to one friend.'
  dialog('Listen together',
   '<div class="teaGuide"><ol><li>'+intro+(manual?'<input id="seatLink" type="text" readonly aria-label="Invitation link">':'')+'</li>'+
   '<li>Open <b>Link</b> in the player. Paste a video or playlist and press <b>Open</b>.</li>'+
   '<li>Tap <b>Listen together</b>. Your friend opens the invite and taps <b>Join</b>.</li></ol>'+
   '<small>YouTube follows your controls. Bilibili shares an estimated start time.</small>'+
   '<button id="guideOpen" type="button">Open player</button></div>')
  const go=$('guideOpen')
  if(go)go.onclick=()=>{
   $('dialog').close()
   const station=$('station')
   if(station.hasAttribute('data-mini'))$('linkExpand').click()
   else if(!station.hasAttribute('data-link'))$('teaLink').click()
   else if(!station.hasAttribute('data-screen'))$('linkInput').focus()
  }
  if(manual){const field=$('seatLink');field.value=manual;field.focus();field.select()}
  inviteSeen?.()
 }
 const help=$('listenHelp')
 if(help)help.onclick=()=>guide()
 async function copy(){
  const first=normal?.hasAttribute?.('data-new')||focus?.hasAttribute?.('data-new')
  const url=teaPairLink(teaInviteMinutes)
  if(!document.body.classList.contains('in-cafe'))location.hash='tea'
  try{
   await navigator.clipboard.writeText(url)
   if(first){guide(true);return}
   toast('Invite copied. Send it to one friend to sit together.')
  }catch{
   if(first){guide(false,url);return}
   dialog('Sit next to me','<p>Send this link to one friend. Stay in Tea Time to sit together.</p><input id="seatLink" type="text" readonly aria-label="Invitation link">')
   const input=$('seatLink')
   input.value=url;input.focus();input.select()
  }
 }
 for(const id of ['inviteSeat','focusInviteSeat']){
  const button=$(id)
  if(button)button.onclick=copy
 }
}

// Older room bookmarks now use the same single-screen study room.
const legacyRoom=['#chalk','#pixel','#type'].includes(location.hash)
if(legacyRoom)history.replaceState(null,'',location.pathname+location.search+'#tea')
// Room messages use the existing online-count stream. The panel's history
// never feeds the floor. Neither the guest ID nor chat goes in a storage event.
const roomSpeech=(()=>{
 let layer,seat='',present=false,focused=false,closePanel
 let channel
 const visible=()=>present&&!focused&&!document.hidden
 function receive(voices,now){
  if(!visible()||!Array.isArray(voices)||!Number.isSafeInteger(now))return
  layer?.update(voices.slice(0,5),now)
 }
 try{
  if(typeof BroadcastChannel==='function'){
   channel=new BroadcastChannel('tibo-time:room:speech:v1')
   channel.onmessage=({data})=>{
    if(!visible()||!data||!Number.isFinite(data.sent))return
    const elapsed=Math.max(0,Date.now()-data.sent)
    if(elapsed<18000)receive(data.voices,data.now+elapsed)
   }
  }
 }catch{}
 function relay(voices,now){
  if(!Array.isArray(voices)||!voices.length)return
  receive(voices,now)
  try{channel?.postMessage({voices,now,sent:Date.now()})}catch{}
 }
 const clear=()=>layer?.clear()
 document.addEventListener('visibilitychange',clear)
 window.addEventListener('pagehide',clear)
 window.addEventListener('offline',clear)
 return {
  receive,relay,
  attach(value){layer=value},
  onFocus(close){closePanel=close},
  seat(value){if(value!==seat){if(seat)clear();seat=value}},
  active(on){if(present!==on){present=on;clear()}},
  focus(on){focused=on;clear();if(on)closePanel?.()},
  mute(name,on){layer?.mute(name,on)},
  // The seat is temporary and independent from any visitor or ballot ID.
  address(){return present&&seat?{seat}:{}},
  subscribe(){return !focused&&!document.hidden}
 }
})()

// Tibo Time · on-device work log.
// Tibo Time • device-bound guest record, optional Google sign-in.
// This closure sends only a random guest or app session key to our Worker.
// Neither value goes into a shared link, a chat message, or an analytics event.
const {ttSigned,ttLocalOnly,ttRequest,ttLogin,ttLogout,ttGoogle,ttKeyLogin,ttPrepareGoogle,ttDismissGoogle}=(()=>{
 if(!globalThis.crypto?.getRandomValues||!globalThis.crypto?.randomUUID)return {ttGoogle:()=>false,ttLocalOnly:()=>true,ttSigned:()=>false}
 let googleDisabled=false
 const idKey='tibo-time.identity.v1',deviceKey='tibo-time.anonymous.v1'
 const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('')
 const valid=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x)
 const get=k=>{try{return localStorage.getItem(k)||''}catch{return ''}}
 const set=(k,v)=>{try{if(v)localStorage.setItem(k,v);else localStorage.removeItem(k)}catch{}}
 function guestKey(){
  let x=get(deviceKey)
  if(!valid(x)){x=random();set(deviceKey,x)}
  return x
 }
 const anonymousLogin=random()
 let guest=guestKey(),auth=get(idKey),identity=0,expired=auth==='expired'
 const signed=()=>valid(auth)
 const localOnly=()=>!signed()&&(expired||get('tibo-time.usage-off.v1')==='1'||navigator.globalPrivacyControl===true||
  [navigator.doNotTrack,navigator.msDoNotTrack,window.doNotTrack].some(v=>/^(1|yes)$/i.test(v)))
 const available=()=>!googleDisabled&&location.origin==='https://sidiment.github.io'&&location.pathname.startsWith('/Tibo-Clock/')
 const changed=(next,claimed=false)=>{
  identity++;auth=next;expired=next==='expired'
  if(claimed){guest=random();set(deviceKey,guest)}
  set(idKey,next)
  globalThis.TiboLog?.reset(claimed)
  window.dispatchEvent(new Event('ttchange'))
 }
 async function request(data,keepalive=false,timeoutMs=12000){
  if(!signed()&&localOnly()&&!['board','challenge','google','tibo'].includes(data.op))return {ok:false,error:'local'}
  if(!signed()&&['beat','profile','edit'].includes(data.op))data={...data,keep:true}
  const revision=identity,priv=signed()
  const source=!localOnly()?guest:['challenge','google'].includes(data.op)?anonymousLogin:random()
  const key=priv?'Bearer '+auth:'Guest '+source
  const res=await fetch(new URL('/study',cloudFeed),{
   method:'POST',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error',
   headers:{'Content-Type':'application/json','Authorization':key},
   body:JSON.stringify(data),keepalive:!!keepalive,signal:AbortSignal.timeout(timeoutMs)
  })
  const result=await res.json()
  if(revision!==identity)return {ok:false,error:'changed'}
  if(res.status===401&&priv&&data.op!=='logout'&&result.error==='session')changed('expired')
  if(!res.ok||result.ok!==true)return {ok:false,error:result.error||'unavailable'}
  return result
 }
 let script,current=0,timeout
 function gis(){
  if(window.google?.accounts?.id)return Promise.resolve(window.google.accounts.id)
  if(!script)script=new Promise((resolve,reject)=>{
   const el=document.createElement('script')
   el.src='https://accounts.google.com/gsi/client';el.async=true
   const alarm=setTimeout(()=>{el.remove();script=null;reject(Error('timeout'))},14000)
   el.onerror=()=>{clearTimeout(alarm);el.remove();script=null;reject(Error('blocked'))}
   el.onload=()=>{
    const id=window.google?.accounts?.id
    if(!id){el.onerror();return}
    clearTimeout(alarm);resolve(id)
   }
   document.head.append(el)
  })
  return script
 }
 // Load Google's button only on a guest's explicit visit to the sign-in panel.
 // A popup belongs to that visit. Closing it must invalidate its callback even
 // if the panel is reopened before the old popup returns.
 function dismiss(){
  current++;clearTimeout(timeout);googleDisabled=false
  document.getElementById('ttGoogleSignIn')?.replaceChildren()
 }
 async function prepare(accept){
  const box=document.getElementById('ttGoogleSignIn')
  if(!box||box.hidden||!available()||signed()||typeof accept!=='function')return
  clearTimeout(timeout)
  const round=++current,rev=identity
  const active=()=>round===current&&rev===identity&&!signed()&&document.getElementById('dailyDialog')?.open&&
   !document.getElementById('ttAccount')?.hidden&&!box.hidden
  const retry=(text='Google unavailable · Retry')=>{
   if(!active())return
   current++;clearTimeout(timeout)
   const btn=document.createElement('button')
   btn.type='button';btn.className='ttPill';btn.textContent=text;btn.onclick=()=>prepare(accept)
   box.replaceChildren(btn)
  }
  box.textContent='Connecting to Google…'
  try{
   // Wait for the server's configuration before contacting Google. An older
   // Worker can still serve guests and saved keys during a rolling release.
   const challenge=await request({op:'challenge'})
   if(!active())return
   if(challenge.error==='google-disabled'||challenge.error==='invalid'||(challenge.ok&&!challenge.clientId)){
    googleDisabled=true
    box.replaceChildren()
    window.dispatchEvent(new Event('ttchange'))
    return
   }
   const {nonce,clientId:audience}=challenge
   if(!challenge.ok||!valid(nonce)||typeof audience!=='string'||!/^\d+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(audience))throw Error()
   const id=await gis()
   if(!active())return
   id.initialize({client_id:audience,nonce,auto_select:false,ux_mode:'popup',itp_support:false,
    callback:response=>{
     if(!active()||box.inert||typeof response?.credential!=='string'||!response.credential)return
     clearTimeout(timeout);current++
     box.textContent='Signing in…'
     accept({nonce,credential:response.credential})
    }})
   box.replaceChildren()
   id.renderButton(box,{type:'standard',theme:'outline',size:'large',shape:'pill',text:'continue_with',width:240})
   timeout=setTimeout(()=>{
    if(!active())return
    if(!box.querySelector('iframe')){retry();return}
    timeout=setTimeout(()=>retry('Refresh Google sign-in'),9*60000)
   },8000)
  }catch{retry()}
 }
 async function login(claim,proof){
  if(!valid(proof?.nonce)||!proof.credential||signed()||!available())throw Error('Please use the Google button.')
  const original=identity,keep=!!claim&&!localOnly()
  try{
   await globalThis.TiboLog?.leave?.()
   if(identity!==original)throw Error()
   const result=await request({op:'google',nonce:proof.nonce,credential:proof.credential,claim:keep})
   if(!result.ok||!valid(result.session)||original!==identity)throw Error()
   changed(result.session,keep&&result.claimed===true)
  }catch{
   if(original===identity)globalThis.TiboLog?.reset()
   throw Error('Sign-in could not be verified. Please try again.')
  }
 }
 // Existing key accounts remain accessible. All new sign-ins use Google.
 async function keyLogin(action,input,claim){
  const key=String(input).trim().toLowerCase().replace(/^tt-/,'').replace(/[-\s]/g,'')
  if(!/^[a-f0-9]{40}$/.test(key))throw Error('Paste the entire Tibo key, including all eight groups.')
  if(signed()||action!=='login')throw Error('Already signed in.')
  const original=identity,keep=!!claim&&!localOnly()
  try{
   await globalThis.TiboLog?.leave?.()
   if(identity!==original)throw Error()
   const result=await request({op:'tibo',action,key,claim:keep})
   if(!result.ok||!valid(result.session)||original!==identity)throw Error(result.error||'retry')
   changed(result.session,keep&&result.claimed===true)
  }catch(e){
   if(original===identity)globalThis.TiboLog?.reset()
   throw Error(e?.message==='key'?'Unknown Tibo key. Check your saved key.':'Couldn’t connect. Keep your key and try again.')
  }
 }
 async function logout(){
  const rev=identity
  if(!signed())return
  try{
   await globalThis.TiboLog?.leave?.()
   if(rev===identity)await request({op:'logout'},true).catch(()=>{})
  }finally{
   if(rev===identity){
    changed('')
    try{window.google?.accounts?.id?.disableAutoSelect()}catch{}
    dismiss()
   }
  }
 }
 window.addEventListener('storage',e=>{
  if(e.key===idKey||e.key==null){
   const next=get(idKey)
   if(next===auth)return
   auth=next;identity++;expired=next==='expired';guest=guestKey()
   globalThis.TiboLog?.reset()
   window.dispatchEvent(new Event('ttchange'))
  }else if(e.key===deviceKey&&valid(e.newValue))guest=e.newValue
 })
 return {ttSigned:signed,ttLocalOnly:localOnly,ttRequest:request,ttLogin:login,ttLogout:logout,ttGoogle:available,ttKeyLogin:keyLogin,ttPrepareGoogle:prepare,ttDismissGoogle:dismiss}
})()

// Tea Time • Pacific study days. The private guest journal is independent of
// the public scoreboard. No local totals, exact timestamps or old runs are sent.
;(()=>{
 if(!globalThis.crypto?.randomUUID)return
 const root=globalThis, minute=60000, grace=130000, limit=180*minute, day=86400000
 const pacific=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'})
 const dateOf=t=>pacific.format(t)
 const boundaries=new Map()
 const shift=(date,n)=>new Date(Date.parse(date+'T12:00:00Z')+n*day).toISOString().slice(0,10)
 // Pacific midnight is either 07 or 08 UTC. Derive each separately on DST days.
 function midnight(date){
  if(boundaries.has(date))return boundaries.get(date)
  const seven=Date.parse(date+'T07:00:00Z'),start=dateOf(seven)===date?seven:seven+3600000
  if(boundaries.size>128)boundaries.clear()
  boundaries.set(date,start)
  return start
 }
 const valid=n=>Number.isSafeInteger(n)&&n>=0&&n<8640000000000000
 const uuid=()=>root.crypto?.randomUUID?.()||Date.now()+'-'+Math.random().toString(36).slice(2)
 const prefix='tibo-time.study.v2.', legacy='tibo-time.focus.v1.', nick=prefix+'guest'
 const book=prefix+'year.', firstSync=prefix+'enrolled'
 const own=k=>k?.startsWith(prefix)||k?.startsWith(legacy)
 const validName=n=>typeof n==='string'&&/^[a-zA-Z0-9_]{3,20}$/.test(n)
 const alias=()=>'tibo'+String(1+Math.floor(Math.random()*999)).padStart(3,'0')
 const iso=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&shift(s,0)===s
 let db
 try{db=root.localStorage;void db.length}catch{db=null}
 function save(k,v){if(db)try{if(v==null)db.removeItem(k);else db.setItem(k,v)}catch{db=null}}
 function load(k){if(db)try{return db.getItem(k)}catch{db=null}}
 function keys(){
  const list=[]
  if(db)try{for(let i=db.length-1;i>=0;i--){const k=db.key(i);if(own(k))list.push(k)}}catch{db=null}
  return list
 }
 let nickName, revision=load(prefix+'revision')
 function name(){
  if(!nickName){
   nickName=load(nick)
   if(!/^tibo\d{3,16}$/.test(nickName)){nickName=alias();save(nick,nickName)}
  }
  return nickName
 }
 const signed=()=>typeof ttSigned==='function'&&ttSigned()
 const local=()=>!root.crypto?.randomUUID||typeof ttLocalOnly==='function'&&ttLocalOnly()
 const connected=()=>root.navigator?.onLine!==false
 const signal=()=>root.dispatchEvent?.(new Event('ttchange'))
 let guest=!signed(), active=true, leaving=false, tab=uuid(), profile=null, meta={}, success=false
 let work=null, arrival=Date.now(), last=arrival, persisted=arrival, stay=uuid(), here=connected()
 let serial=0, latest=0, lastProfile=0
 let records=new Map(), previous='', dirty=true, generation=0, queue=Promise.resolve(), fence=0, ack=0, lastBeat=0
 // Guest-only yearly volumes contain daily sums, never exact times. Keep the
 // original legacy portion of a mixed day so an account claim can leave it
 // on this device. A year is roughly 12 KiB even with daily visits.
 let archive=new Map(),reloadBooks=true,archiveDate='',past=emptyTotals()
 function emptyTotals(){return {ms:0,spent:0,sessions:0}}
 function volume(k){
  const rows={}
  try{
   for(const [date,row] of Object.entries(JSON.parse(load(k))||{})){
    if(k!==book+date.slice(0,4)||!iso(date)||!Array.isArray(row)||![3,6].includes(row.length))continue
    if(row.every(valid)&&row.every(n=>n<=25*3600000))rows[date]=row
   }
  }catch{}
  return rows
 }
 const pack=d=>[d.ms,d.spent,d.sessions]
 const unpack=([ms,spent,sessions])=>({ms,spent,sessions})
 function compact(today){
  let edge=midnight(shift(today,-14))
  const raw=[...records].filter(([,v])=>typeof v[0]==='number').sort((a,b)=>b[1][1]-a[1][1])
  // Never split overlapping timer completions into separate transactions.
  for(const [,[a,b]] of raw)if(a<edge&&b>edge)edge=midnight(dateOf(a))
  const old=raw.filter(([,v])=>v[1]<=edge)
  if(!old.length)return
  const sums=daily(old.map(([,v])=>v),0,edge)
  const localDays=daily(old.filter(([k])=>k.startsWith(legacy)).map(([,v])=>v),0,edge)
  const updates=new Map()
  for(const [date,row] of sums){
   const k=book+date.slice(0,4)
   if(!updates.has(k))updates.set(k,volume(k))
   const rows=updates.get(k)
   if(!rows[date])rows[date]=[...pack(row),...(localDays.has(date)?pack(localDays.get(date)):[])]
   archive.set(date,unpack(rows[date]))
  }
  archiveDate=''
  // Commit every affected volume before retiring any leg. A reload after
  // interrupted compaction reuses an existing daily row instead of adding it.
  if(db&&revision===load(prefix+'revision')){
   for(const [k,rows] of updates)save(k,JSON.stringify(rows))
   if(db&&revision===load(prefix+'revision'))for(const [k,v] of old){
    if(load(k)===JSON.stringify(v))save(k,null)
   }
  }
  for(const [k] of old)records.delete(k)
 }
 // Each live leg has an independent key so two tabs can update safely.
 function sync(date){
  if(!guest||(!dirty&&previous===date))return
  if(db){
   const fresh=new Map(),stored=new Map()
   for(const k of keys()){
    if(k===nick||k===firstSync||k===prefix+'revision')continue
    if(k.startsWith(book)){
     if(reloadBooks)for(const [date,row] of Object.entries(volume(k)))stored.set(date,unpack(row))
     continue
    }
    let v
    try{v=JSON.parse(load(k))}catch{continue}
    if(!Array.isArray(v))continue
    if(k===legacy+'streak'||k===prefix+'streak'){
     if(iso(v[0])&&valid(v[1]))fresh.set(k,v)
     continue
    }
    const [a,b,c]=v
    if(!valid(a)||!valid(b)||a>=b||b-a>(c===false?366*day:limit)||
       c!==null&&c!==false&&(!valid(c)||c>a||b-c>limit))continue
    fresh.set(k,v)
   }
   if(db){
    records=fresh
    if(reloadBooks){archive=stored;reloadBooks=false;archiveDate=''}
   }
  }
  compact(date)
  if(archiveDate!==date){
   past=emptyTotals()
   for(const [d,row] of archive)if(d<=date)addTotals(past,row)
   archiveDate=date
  }
  dirty=false;previous=date
 }
 function put(id,a,b,kind){
  if(!(a<b))return
  const k=prefix+id, v=[a,b,kind]
  records.set(k,v)
  if(guest&&revision===load(prefix+'revision'))save(k,JSON.stringify(v))
 }
 function observe(now,force=false){
  if(!active||!valid(now))return
  if(now<last||now-last>grace){
   if(here&&last>arrival)put(stay,arrival,last,false)
   stay=uuid();arrival=now;persisted=now
  }
  last=now
  if(!force&&now-persisted<15000)return
  if(here){
   // Bound uninterrupted stays to individual PT dates for compaction.
   if(dateOf(arrival)!==dateOf(now)){
    const border=midnight(dateOf(now))
    put(stay,arrival,border,false);arrival=border;stay=uuid()
   }
   put(stay,arrival,now,false)
  }
  if(work)put(work.id,work.start,Math.min(work.end,now),now>=work.end?work.start:null)
  persisted=now
 }
 function span(list){
  let sum=0, stop=0
  for(const [a,b] of list.sort((x,y)=>x[0]-y[0])){
   sum+=Math.max(0,b-Math.max(stop,a));stop=Math.max(stop,b)
  }
  return sum
 }
 const rank=n=>Number.isSafeInteger(n)&&n>0?n:null
 function addTotals(t,row){
  t.ms+=row.ms;t.spent+=row.spent;t.sessions+=row.sessions
 }
 function daily(intervals,start,now){
  const map=new Map(), completed=[]
  function add(a,b,finished){
   a=Math.max(a,start);b=Math.min(now,b)
   if(a>=b)return
   if(finished!==null&&finished!==false)completed.push([finished,b])
   while(a<b){
    const date=dateOf(a), to=Math.min(b,midnight(shift(date,1)))
    if(!(to>a))break
    if(!map.has(date))map.set(date,{all:[],focus:[],sessions:0})
    const group=map.get(date)
    group.all.push([a,to]);if(finished!==false)group.focus.push([a,to])
    a=to
   }
  }
  for(const v of intervals)add(...v)
  let tail=0
  for(const [a,b] of completed.sort((x,y)=>x[1]-y[1])){
   if(a<tail)continue
   map.get(dateOf(b-1)).sessions++
   tail=b
  }
  for(const [date,d] of map)map.set(date,{ms:span(d.focus),spent:span(d.all),sessions:d.sessions})
  return map
 }
 function read(now=Date.now(),yearRows=null){
  if(guest===signed())reset()
  if(!valid(now))now=Date.now()
  const today=dateOf(now)
  sync(today)
  const anchors=new Map(),intervals=[]
  for(const [k,v] of records){
   if(k===legacy+'streak'||k===prefix+'streak'){anchors.set(v[0],v[1]);continue}
   if((!here||k!==prefix+stay)&&(!active||k!==prefix+work?.id))intervals.push(v)
  }
  if(here)intervals.push([arrival,now-last>grace?last:now,false])
  if(active&&work)intervals.push([work.start,Math.min(work.end,now),now>=work.end?work.start:null])
  const map=daily(intervals,guest?0:fence,now)
  const remote=new Map((!guest&&profile?.days||[]).map(d=>[d.date,d]))
  const days=[],total=guest?{...past}:profile?.total?{...profile.total}:emptyTotals()
  for(const [date,row] of map)if(!guest||!archive.has(date))addTotals(total,row)
  function rowFor(date){
   const current=map.get(date)
   if(guest)return archive.get(date)||current
   const row=remote.get(date)
   if(!row||!current)return row||current
   const sum={...current};addTotals(sum,row);return sum
  }
  if(yearRows){
   for(const date of (guest?archive:remote).keys())if(date<=today)yearRows.set(date,rowFor(date))
   for(const date of map.keys())yearRows.set(date,rowFor(date))
  }
  let streak=0,yesterdayStreak=0
  for(let d=shift(today,-91);;d=shift(d,-1)){
   if(anchors.has(d)){streak+=anchors.get(d);break}
   if(!(rowFor(d)?.ms>=minute))break
   streak++
  }
  for(let i=-90;i<=0;i++){
   const date=shift(today,i),item={date,...(rowFor(date)||emptyTotals())}
   if(anchors.has(date))streak=Math.max(streak,anchors.get(date))
   else if(item.ms>=minute)streak++
   else if(i!==0)streak=0
   if(i===-1)yesterdayStreak=streak
   days.push(item)
  }
  const t=days.at(-1)
  if(!guest&&profile&&meta.profileDate===today){
   const prior=Math.max(0,(profile.streak||0)-(remote.get(today)?.ms>=minute?1:0))
   yesterdayStreak=Math.max(yesterdayStreak,prior)
   streak=yesterdayStreak+(t.ms>=minute?1:0)
  }
  const localOnly=local()
  return {todayMs:t.ms,sessions:t.sessions,streak,yesterdayStreak,saved:guest?!!db:success,days,total,
   roomRunning:active&&here,timerUpdate:meta.timerUpdate||0,
   awaitingVisit:!localOnly&&connected()&&!latest,
   pendingName:guest&&!localOnly&&connected()&&!meta.name&&!load(firstSync)&&!latest,
   guest,name:guest?name():meta.name||'Member',listed:!localOnly&&(meta.listed??guest),localOnly,online:success&&connected()&&!localOnly,
   rank:!localOnly&&meta.date===today?rank(meta.rank):null,overall:!localOnly&&meta.listed!==false?rank(meta.overall):null,
   yesterdayRank:localOnly?null:rank(meta.date===today?meta.yesterdayRank:meta.date===shift(today,-1)?meta.rank:null)}
 }
 // The chart stays at 13 weeks. Only the yearly recap asks for older rows.
 // Account rows are memory-only. Older account dates come from the private API.
 function year(year){
  const y=String(year)
  if(!/^\d{4}$/.test(y))return []
  const rows=new Map()
  read(Date.now(),rows)
  return [...rows.keys()].filter(d=>d.startsWith(y+'-')).sort().map(date=>{
   const {ms,spent,sessions}=rows.get(date)
   return {date,ms,spent,sessions}
  })
 }
 // Serialise transitions for this tab. Only the server can grant leaderboard
 // time: send a remaining duration, never self-reported elapsed/total values.
 function send(data,at,keepalive=false){
  if((leaving&&data.event!=='leave')||local()||!connected()||typeof ttRequest!=='function')return Promise.resolve(null)
  const gen=generation, id=++serial, isProfile=data.op==='profile'
  const exec=async()=>{
   if(gen!==generation||local()||guest===signed())return null
   try{
    const snapshot=ack
    const result=await ttRequest(data,keepalive,data.event==='leave'?3000:12000)
    if(gen!==generation||guest===signed()||local())return null
    if(!result?.ok||typeof result.guest==='boolean'&&result.guest!==guest)throw Error('Unavailable')
    if(isProfile&&id<lastProfile)return result
    if(isProfile)lastProfile=id
    const fresh=id>latest
    if(fresh){latest=id;success=true}
    if(fresh&&validName(result.name)){
     meta.name=result.name
     if(guest&&nickName!==result.name){nickName=result.name;save(nick,nickName)}
    }
    if(fresh&&typeof result.listed==='boolean')meta.listed=result.listed
    const date=dateOf(at)
    if(guest&&!load(firstSync))save(firstSync,date)
    if(fresh&&date!==meta.date){meta.yesterdayRank=meta.date===shift(date,-1)?meta.rank:null;meta.rank=null;meta.date=date}
    if(fresh&&'rank' in result)meta.rank=result.rank
    if(isProfile){
     profile=result
     meta.profileDate=date;meta.profileAt=at;meta.overall=result.overall
     if(date===meta.date)meta.yesterdayRank=result.yesterdayRank
     if(!guest){
      fence=snapshot||at
      for(const [k,v] of records)if(v[1]<=fence)records.delete(k)
     }
    }else if(fresh){
     // Refresh the board when a timer actually changes, not on each
     // lease renewal. Recheck after a missed start or expired lease.
     if(data.event!=='leave'){
      const timerWork=data.left>0?data.work:''
      if(timerWork!==(meta.timerWork||'')||(ack&&at-ack>=grace))meta.timerUpdate=id
      meta.timerWork=timerWork
     }
     ack=at
    }
    signal()
    return result
   }catch{
    if(gen===generation&&id>latest){latest=id;success=false;signal()}
    return null
   }
  }
  if(keepalive)return exec()
  // Reads wait for preceding beats, but never delay a later timer event.
  if(isProfile)return queue.then(exec,exec)
  return queue=queue.then(exec,exec)
 }
 function profileRequest(now){
  return send({op:'profile',metric:'room',...(guest?{name:name()}:{})},now)
 }
 function beat(event,now,leg=work,keepalive=false){
  lastBeat=now
  const left=leg&&event!=='pause'?Math.min(limit,Math.max(0,leg.end-now)):0
  return send({op:'beat',metric:'room',event,tab,work:leg?.id||'',left,...(guest?{name:name()}:{})},now,keepalive)
 }
 // A board can have a newer position than the last profile read. Only
 // the authenticated self row can supply it, never the browser clock.
 function place(period,me,day){
  if(!me||local()||!meta.listed||me.name!==meta.name||day!==meta.date)return
  if(period==='today')meta.rank=rank(me.rank)
  if(period==='all')meta.overall=rank(me.rank)
  if(period==='yesterday')meta.yesterdayRank=rank(me.rank)
 }
 function transition(mode,deadline,now=Date.now()){
  if(!active||!valid(now))return
  const end=mode==='work'&&valid(deadline)&&deadline>now&&deadline-now<=limit?deadline:null
  const changed=(work?.end??null)!==end
  observe(now,changed)
  if(!changed){
   // Piggyback on the visible countdown. Make a short first session visible
   // promptly, then sync twice a minute. Hidden tabs use the normal pulse.
   if(work&&!root.document?.hidden&&work.end-now>1500&&now-lastBeat>=(lastBeat===work.start?5000:30000))beat('tick',now)
   return
  }
  const old=work
  work=end?{start:now,end,id:uuid()}:null
  if(old)beat(now>=old.end?'finish':'pause',now,old)
  if(work)beat('start',now)
  if(old)profileRequest(now)
  signal()
 }
 function pulse(initial=false){
  if(!active)return
  const now=Date.now()
  if(guest===signed()){reset();return}
  if(work&&now>=work.end){transition('work',null,now);return}
  observe(now,true)
  if(initial||now-lastBeat>=45000||now<lastBeat)beat('tick',now)
  if(initial||meta.profileDate!==dateOf(now)||(!guest&&now-meta.profileAt>=5*minute))profileRequest(now)
 }
 function refresh(){
  if(guest===signed())return reset()
  const now=Date.now()
  if(active&&now-lastBeat>=15000){observe(now,true);beat('tick',now)}
  return profileRequest(now)
 }
 function leave(){
  const now=Date.now()
  observe(now,true)
  // A slow profile read must not hold up login or sign-out. Close the
  // current lease directly and discard queued updates for the old identity.
  generation++;queue=Promise.resolve();leaving=true
  return beat('leave',now,work,true)
 }
 function reset(claimed=false){
  leaving=false
  const now=Date.now(),end=work?.end
  if(guest&&claimed!==true)observe(now,true)
  if(claimed===true){
   // Only guest records within the claim window are transferred. Preserve
   // local-only pre-upgrade days and the original, device-only v1 journal.
   const first=load(firstSync),week=shift(dateOf(now),-6)
   const since=iso(first)&&first<week?first:week,cutoff=midnight(since)
   save(prefix+'revision',uuid())
   save(firstSync,null)
   for(const k of keys()){
    if(k===nick){save(k,null);continue}
    if(k.startsWith(book)){
     const rows=volume(k)
     for(const [d,v] of Object.entries(rows))if(d>=since){
      if(v.length===6)rows[d]=v.slice(3)
      else delete rows[d]
     }
     save(k,Object.keys(rows).length?JSON.stringify(rows):null)
     continue
    }
    if(!k.startsWith(prefix)||k===prefix+'revision'||k===prefix+'streak')continue
    try{
     const [a,b,c]=JSON.parse(load(k))
     if(a>=cutoff)save(k,null)
     else if(b>cutoff)save(k,JSON.stringify([a,cutoff,c===false?false:null]))
    }catch{}
   }
   nickName=null
  }
  revision=load(prefix+'revision')
  guest=!signed();generation++;queue=Promise.resolve();profile=null;meta={};success=false;latest=0
  archive.clear();past=emptyTotals();archiveDate='';reloadBooks=true
  tab=uuid();dirty=true;records.clear();previous='';ack=fence=lastBeat=0
  arrival=last=persisted=now;stay=uuid();here=active&&connected()
  work=active&&end>now?{start:now,end,id:uuid()}:null
  signal()
  if(active){beat(work?'start':'tick',now);return profileRequest(now)}
  return Promise.resolve(null)
 }
 root.addEventListener?.('storage',e=>{
  if(!e.key||e.key===nick)nickName=null
  if(!e.key||own(e.key))dirty=true
  if(!e.key||e.key.startsWith(book))reloadBooks=true
 })
 root.addEventListener?.('offline',()=>{
  observe(Date.now(),true);here=false;success=false;signal()
 })
 root.addEventListener?.('online',()=>{
  if(!active)return
  arrival=last=persisted=Date.now();stay=uuid();here=true;pulse(true)
 })
 root.document?.addEventListener?.('visibilitychange',()=>{
  if(!active)return
  const now=Date.now()
  // A backgrounded tab may suspend its timers. Check the real deadline
  // and renew the server lease when it becomes visible again.
  if(root.document.hidden){observe(now,true);return}
  if(work&&work.end<=now){transition('work',null,now);return}
  if(work&&now-lastBeat>=15000){observe(now,true);beat('tick',now)}
  else if(now-lastBeat>=45000||now<lastBeat)pulse()
 })
 root.addEventListener?.('pagehide',()=>{
  if(!active)return
  const now=Date.now()
  observe(now,true);active=here=false
  if(!leaving)beat('leave',now,work,true)
 })
 root.addEventListener?.('pageshow',()=>{
  if(active)return
  const now=Date.now()
  active=true;here=connected();arrival=last=persisted=now;stay=uuid();tab=uuid()
  work=work?.end>now?{start:now,end:work.end,id:uuid()}:null
  pulse(true)
 })
 root.ttLocalYear=year
 root.TiboLog=Object.freeze({step:transition,read,refresh,reset,leave,name,year,place})
 root.setInterval?.(()=>pulse(),60000)
 pulse(true)
})()

// Card links use a fragment only. A shared snapshot is a preview, never a score.
function ttShareUrl(link,stats){
 const url=new URL(link)
 if(url.origin!=='https://sidiment.github.io'||url.pathname!=='/Tibo-Clock/')throw Error('Unexpected destination')
 const clamp=(v,hi)=>Math.max(0,Math.min(hi,Math.floor(Number(v)||0)))
 const payload=[stats.date,stats.name,clamp(stats.todayMs/1000,90000),clamp(stats.spentMs/1000,90000),clamp(stats.sessions,1500),clamp(stats.streak,365000),clamp(stats.rank,10000000)]
 if(!/^\d{4}-\d\d-\d\d$/.test(payload[0])||!/^[a-z0-9_]{3,20}$/i.test(payload[1]))return link
 url.hash='tea/card/'+payload.join('/')
 return url.href
}
function ttSharedCard(hash){
 if(typeof hash!=='string'||hash.length>128||!hash.startsWith('#tea/card/'))return null
 const items=hash.slice(10).split('/')
 if(items.length!==7)return null
 const [date,name]=items
 if(!/^\d{4}-\d\d-\d\d$/.test(date)||!/^[a-z0-9_]{3,20}$/i.test(name))return null
 const instant=new Date(date+'T12:00:00Z')
 if(!Number.isFinite(+instant)||instant.toISOString().slice(0,10)!==date)return null
 const nums=items.slice(2)
 if(nums.some((s,i)=>!/^(0|[1-9]\d{0,7})$/.test(s)||Number(s)>[90000,90000,1500,365000,10000000][i]))return null
 const [focus,spent,sessions,streak,rank]=nums.map(Number)
 return {name,todayMs:focus*1000,spentMs:spent*1000,sessions,streak,rank:rank||null,date,
 dateLabel:instant.toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'}),host:'sidiment.github.io/Tibo-Clock/'}
}
function ttShowShared(stats){
 if(!stats||!globalThis.drawTiboCard||document.querySelector('dialog[open]'))return
 const panel=document.createElement('dialog'),canvas=document.createElement('canvas'),h=document.createElement('h2'),button=document.createElement('button'),note=document.createElement('p')
 h.textContent=stats.name+'’s study card'
 note.textContent='Shared snapshot · '+stats.dateLabel+' PT'
 canvas.width=1200;canvas.height=675
 canvas.setAttribute('role','img')
 canvas.setAttribute('aria-label',stats.name+' focused for '+teaShortTime(stats.todayMs)+', '+stats.sessions+' completed sessions')
 button.type='button';button.textContent='Join the study room';button.onclick=()=>panel.close()
 panel.className='ttSharedCard';panel.setAttribute('aria-label','Shared study card')
 panel.append(h,canvas,note,button);document.body.append(panel)
 panel.addEventListener('close',()=>panel.remove(),{once:true})
 try{globalThis.drawTiboCard(canvas,stats);panel.showModal()}catch{panel.remove()}
}

/* Tea Time • a portable, entirely local focus card. No image fetches, no cross-origin pixels. */
;(() => {
  'use strict'
  const ink = '#342035', cream = '#fff4d2', gold = '#ffe298', chalk = '#bad5c7'
  const sans = 'system-ui, -apple-system, "Segoe UI", sans-serif'
  const mono = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace'
  // A small display face for the numbers on the board. Units sit on the baseline.
  const glyph = {
    '0':['0111110','1111111','1100011','1100011','1100011','1100011','1100011','1111111','0111110'],
    '1':['00110','01110','11110','00110','00110','00110','00110','11111','11111'],
    '2':['0111110','1111111','1100011','0000111','0001110','0011100','0111000','1111111','1111111'],
    '3':['1111110','1111111','0000011','0011110','0011110','0000011','0000011','1111111','1111110'],
    '4':['0000110','0001110','0011110','0110110','1100110','1111111','1111111','0000110','0000110'],
    '5':['1111111','1111111','1100000','1111110','1111111','0000011','1100011','1111111','0111110'],
    '6':['0011110','0111110','1100000','1111110','1111111','1100011','1100011','1111111','0111110'],
    '7':['1111111','1111111','0000011','0000110','0001100','0011000','0011000','0011000','0011000'],
    '8':['0111110','1111111','1100011','0111110','0111110','1100011','1100011','1111111','0111110'],
    '9':['0111110','1111111','1100011','1100011','1111111','0111111','0000011','0111110','0111100'],
    h:['110000','110000','110000','111110','111111','110011','110011','110011','110011'],
    m:['11011010','11111111','11011011','11011011','11011011','11011011'],
    s:['011111','110000','111110','011111','000011','111110']
  }
  const floorNumber = value => Number.isFinite(+value) ? Math.max(0,Math.floor(+value)) : 0
  function elapsed(ms){
    const seconds = Math.floor(ms/1000), minutes = Math.floor(seconds/60)
    if (seconds<60) return seconds+'s'
    const h = Math.floor(minutes/60), m = minutes%60
    return [h?h+'h':'',m?m+'m':''].filter(Boolean).join(' ')
  }
  function drawTiboCard(canvas,stats={}){
    canvas.width = 1200
    canvas.height = 675
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas is unavailable')
    const ms = floorNumber(stats.todayMs), sessions = floorNumber(stats.sessions), streak = floorNumber(stats.streak)
    const invite = ms<1000
    const date = String(stats.dateLabel||new Date().toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}))
    const host = String(stats.host||'sidiment.github.io/Tibo-Clock/').replace(/^https?:\/\//i,'').replace(/[?#].*$/,'')
    const r = (x,y,w,h,c) => {ctx.fillStyle=c;ctx.fillRect(x,y,w,h)}
    const text = (s,x,y,font,c,max=1080,align='center') => {
      ctx.fillStyle=c; ctx.font=font; ctx.textAlign=align; ctx.textBaseline='alphabetic'
      ctx.fillText(s,x,y,max)
      return Math.min(ctx.measureText(s).width,max)
    }
    const pixel = (x,y,scale=4) => (i,j,w,h,c) => r(x+i*scale,y+j*scale,w*scale,h*scale,c)
    const twinkle = (x,y,s,c) => {
      const b=pixel(x-3*s,y-3*s,s)
      b(3,0,1,7,c); b(0,3,7,1,c); b(2,2,3,3,c)
    }

    // Deep green slate and a very light dusting of dry chalk.
    const gradient = ctx.createRadialGradient(600,260,15,600,265,725)
    gradient.addColorStop(0,'#285748');gradient.addColorStop(1,'#173731')
    r(0,0,1200,675,'#152d2b'); r(0,0,1200,396,gradient)
    let seed=45
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
    for(let i=0;i<2550;i++)r(Math.floor(random()*1200),Math.floor(random()*395),1+(i%3),1,i%2?'#f7f2c716':'#123b330d')
    // Tea mug, yellow tag and steam, drawn in the same grid as the room.
    const mug = pixel(52,25,3)
    mug(4,0,1,2,chalk);mug(3,2,1,2,chalk);mug(9,1,1,2,chalk);mug(8,3,1,1,chalk)
    mug(0,5,13,6,cream);mug(1,11,11,2,cream);mug(3,13,7,1,cream)
    mug(13,6,2,1,cream);mug(15,7,1,3,cream);mug(13,10,2,1,cream)
    mug(1,6,11,1,'#bb7547');mug(8,6,1,3,'#ac673c');mug(7,9,3,3,'#e19842')
    mug(0,15,13,1,gold)
    const crossed=text('Tibo Time',119,68,'italic 31px Georgia,serif',chalk,165,'left')
    ctx.beginPath();ctx.moveTo(116,60);ctx.lineTo(122+crossed,53);ctx.strokeStyle=gold;ctx.lineWidth=3;ctx.stroke()
    text('Tea Time',138+crossed,68,'bold 35px '+sans,cream,210,'left')
    text(date,1148,65,'500 25px '+mono,chalk,480,'right')

    // Chalk stars frame the total, keeping the number and its unit a single group.
    twinkle(143,201,5,'#ecce81');twinkle(187,166,2,'#ebdfb0')
    twinkle(1061,232,4,'#e7d8a8');twinkle(1016,269,2,'#b6c69e')
    twinkle(241,285,2,'#9fbea4');twinkle(941,118,2,'#c5cba0')
    const who=String(stats.name||'').slice(0,20)
    const label=who?(who+(invite?'   ·   OPEN SEAT':'   ·   FOCUS')):(invite?'O P E N   I N V I T A T I O N':'D A I L Y   F O C U S')
    text(label,600,119,'bold 31px '+mono,'#c4dfcd',655)
    let subtitle
    if (invite) {
      text('Study with me',600,257,'italic bold 112px Georgia,serif',cream,770)
      subtitle='Pull up a chair in Tea Time.'
    } else {
      const run=[]
      let width=0
      for(const ch of elapsed(ms)){
        if(ch===' '){width+=29;continue}
        const shape=glyph[ch],u=/\d/.test(ch)?15:9
        run.push({shape,u,x:width})
        width+=shape[0].length*u+16
      }
      width-=16
      const scale=Math.min(1,753/width)
      for(const {shape,u,x} of run)for(let j=0;j<shape.length;j++)for(let i=0;i<shape[j].length;i++){
        if(shape[j][i]==='0')continue
        const x0=Math.round(600+(x+i*u-width/2)*scale),x1=Math.round(600+(x+(i+1)*u-width/2)*scale)
        const y0=Math.round(282-(shape.length-j)*u*scale),y1=Math.round(282-(shape.length-j-1)*u*scale)
        r(x0,y0,x1-x0,y1-y0,u===15?cream:gold)
      }
      subtitle=[sessions?sessions+(sessions===1?' session':' sessions'):'',streak?streak+'-day streak':''].filter(Boolean).join('    ·    ')||'In the zone'
    }
    const room=floorNumber(stats.spentMs)
    const place=floorNumber(stats.rank)
    const details=[room?elapsed(room)+' here':'',subtitle,place?'#'+place+' daily':''].filter(Boolean)
    const gap=48,face='600 31px '+sans
    ctx.font=face
    const widths=details.map(item=>ctx.measureText(item).width)
    const extent=widths.reduce((a,b)=>a+b,0)+gap*(details.length-1)
    const fit=Math.min(1,1090/extent)
    let left=600-extent*fit/2
    details.forEach((item,index)=>{
      if(index)r(Math.round(left-gap*fit/2)-3,323,6,6,gold)
      const width=widths[index]*fit
      text(item,left+width/2,337,face,item===subtitle?cream:gold,width)
      left+=width+gap*fit
    })

    // Wood chalk rail and shaded floor.
    const floor=ctx.createLinearGradient(0,410,0,675)
    floor.addColorStop(0,'#2f5143');floor.addColorStop(1,'#142d29')
    r(0,395,1200,280,floor)
    r(0,390,1200,25,'#172c29');r(0,393,1200,15,'#82503c')
    r(0,393,1200,5,'#eab16c');r(0,398,1200,5,'#b37448')
    r(0,407,1200,3,'#532f2e');r(0,415,1200,7,'#12362e66')
    for(let i=0;i<8;i++)r(45+152*i,399,22+Math.floor(random()*72),2,'#f5a95885')
    r(72,369,78,21,'#1a2926');r(72,370,78,10,'#d1824c');r(77,367,68,5,'#f6c373')
    r(168,382,34,8,'#fff7dc');r(211,382,26,8,'#f5b486')
    r(1062,382,36,8,'#a6dbc2');r(1106,382,25,8,'#fff9df')
    for(let i=0;i<4;i++){
      const y=455+44*i
      r(0,y,1200,3,'#0d282634');r(0,y+3,1200,2,'#d8ffe408')
      for(let j=-1;j<4;j++)r(364*j+189*(i%2)+29,y+5,3,39,'#0d28262e')
    }
    // Render the room’s own 48x44 art on an integer grid. The surrounding
    // desks are decoration, not a claimed count of online members.
    const you=stats.avatar
    const others=[24,37,50,63,154]
    const activity=['laptop','book','laptop','empty','book']
    for(let i=0;i<5;i++){
      const center=i===2&&you
      ctx.save()
      ctx.translate(48+228*i,428)
      ctx.scale(4,4)
      drawMate(ctx,0,0,center?you.seed:others[i],center?you.activity:activity[i],0)
      ctx.restore()
    }
    // The room's own, same-origin pixel cat visits the vacant desk.
    const cat=globalThis.document?.getElementById('roomCat')?.querySelector?.('canvas')
    if(cat?.width===24&&cat.height===18&&ctx.drawImage){
      ctx.save();ctx.imageSmoothingEnabled=false;ctx.drawImage(cat,768,463,120,90);ctx.restore()
    }
    const tag=pixel(561,369,3)
    tag(1,0,24,14,ink);tag(0,1,26,12,ink);tag(9,14,8,1,ink);tag(10,15,6,1,ink)
    tag(11,16,4,1,ink);tag(12,17,2,1,ink)
    tag(2,1,22,12,gold);tag(1,2,24,10,gold);tag(10,13,6,1,gold);tag(11,14,4,1,gold);tag(12,15,2,1,gold)
    text('YOU',600,398,'bold 24px '+mono,ink,62)
    const footer=invite?host:'Join me   →   '+host
    text(footer,600,651,'500 26px '+mono,cream,1090)
    return canvas
  }
  globalThis.drawTiboCard=drawTiboCard
})()

let teaAvatar
function teaRememberSeat(layout){
 const activity=layout.seats[layout.you]
 if(activity==='book'||activity==='laptop')teaAvatar={seed:37+layout.you*13,activity}
}
// Only approved referrers and a valid whole number of minutes are read.
// Never copy the page query string, seat, chat text, account or local log into a link.
function teaArrivalSource(search) {
 if(!search||typeof URLSearchParams!=='function')return {via:'',minutes:null}
 const params=new URLSearchParams(search)
 const via=params.get('via'), m=params.get('min')
 const minutes=/^[1-9]\d{0,2}$/.test(m)&&Number(m)<=180?Number(m):null
 return {via:['invite','newtab','morning','evening','card'].includes(via)?via:'', minutes:['invite','morning','evening','card'].includes(via)?minutes:null}
}
function teaShortTime(ms){
 const sec=Math.floor(ms/1000),min=Math.floor(sec/60)
 if(!min)return sec?sec+'s':'0m'
 if(min<60)return min+'m'
 return Math.floor(min/60)+'h'+(min%60?' '+min%60+'m':'')
}
function teaInvitation(base,minutes,ms){
 const url=new URL(base)
 url.search='';url.hash='tea'
 url.searchParams.set('via','card')
 url.searchParams.set('min',String(minutes))
 const line=(ms>=1000?'I focused for '+teaShortTime(ms)+' on Tibo Time today. ':'Tea Time at Tibo Time. ')+'Join me for a '+minutes+'-minute focus session. 🍵'
 const post=new URL('https://x.com/intent/tweet')
 post.searchParams.set('text',line)
 post.searchParams.set('url',url.href)
 return {link:url.href,post:post.href,line}
}
function mountDaily(){
 const log=globalThis.TiboLog, by=id=>document.getElementById(id), dialog=by('dailyDialog')
 if(!dialog?.showModal||!dialog.addEventListener||!log)return
 const button=by('dailyEntry'),canvas=by('dailyArt'),hint=by('inviteNote'),fallback=by('inviteFallback')
 const entry='https://sidiment.github.io/Tibo-Clock/', short=teaShortTime
 const seen=typeof teaNewFeature==='function'?teaNewFeature('study-ranks-v1',button):null
 const panels={ttDay:'ttCard',ttHistory:'ttLog',ttRanks:'ttBoard',ttProfile:'ttAccount',ttYear:'ttReview'}
 const periods={today:'ttPeriodToday',yesterday:'ttPeriodYesterday',champions:'ttPeriodChampions',all:'ttPeriodAll'}
 const handle=by('ttHandle'),listed=by('ttListed'),claim=by('ttClaim')
 const status=by('ttStatus'),nameNote=by('ttNameNote'),rankNote=by('ttBoardNote')
 const simpleName='Use 3–20 letters, numbers or underscores.'
 const canLogin=()=>typeof ttGoogle==='function'&&ttGoogle()
 const press=(id,val)=>by(id).setAttribute('aria-pressed',String(val))
 const set=(id,s)=>{if(by(id).textContent!==s)by(id).textContent=s}
 const el=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n}
 const say=(target,text='',error=false)=>{target.textContent=text;target.toggleAttribute('data-error',error)}
 const pretty=(iso,weekday=false)=>new Date(iso+'T12:00Z').toLocaleDateString('en-US',
  weekday?{month:'short',day:'numeric',timeZone:'UTC'}:{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'})
 const rank=r=>Number.isSafeInteger(r)&&r>0?'#'+r:''
 let minutes=25,running=false,finished=false,record,invite,stats,png,revision=0
 let view='ttDay',previous=false,period='today',generation=0,checking=0,wait=0
 let lastRead=0,baseTime=0,settings=false,busy=false,signingOut=false,selected='',stamp='',info=''
 const refresh=()=>Promise.resolve(log.refresh?.()).catch(()=>{})
 // Keep seconds visible while time is advancing. Stable widths also keep
 // the nickname and the timer controls from jumping around every second.
 function precise(ms){
  const sec=Math.floor(ms/1000),min=Math.floor(sec/60)
  const pad=n=>String(n).padStart(2,'0')
  if(!min)return sec+'s'
  return (min>=60?Math.floor(min/60)+'h '+pad(min%60):min)+'m '+pad(sec%60)+'s'
 }
 function label(now=Date.now(),force=false){
  if(force||!lastRead||now-lastRead>=15000||now<lastRead){
   record=log.read(now)
   if(record.pendingName)record={...record,name:'Guest'}
   baseTime=record.todayMs;lastRead=now
  }
  const elapsed=running?precise(baseTime+Math.max(0,now-lastRead)):elapsedLabel(baseTime)
  const name=record.name||'',place=rank(record.rank)
  const room=record.days.at(-1).spent+(record.roomRunning?Math.max(0,now-lastRead):0)
  const title=(name?name+' · ':'')+precise(room)+' in room · '+elapsed+' focused today'+(place&&!focused()?' · '+place+' in room today':'')+
   (record.overall&&!focused()?' · '+rank(record.overall)+' all time':'')+' · My stats'
  if(button.title!==title){button.title=title;button.setAttribute('aria-label',title)}
  set('ttAlias',name)
  const userLabel=record.guest?'Sign in':'Account'
  set('ttUserLabel',userLabel)
  by('ttUser').setAttribute('aria-label',userLabel)
  by('ttUser').title=userLabel
  const showFocus=running||finished||focused()||by('cafe')?.classList?.contains?.('custom')
  set('dailyLabel',finished&&!name?'Share card':name?(showFocus?elapsed:roomClock(room)):'Today · '+elapsed)
  set('ttPlace',place)
  button.classList.toggle('ready',finished)
 }
 function identity(){
  const guest=record.guest!==false,local=record.localOnly
  const signing=guest&&view==='ttProfile',google=signing&&canLogin()
  set('dailyHeading',signing?'Sign in':view==='ttRanks'?'Leaderboard':record.name||'My desk')
  by('ttPersonal').hidden=signing||view==='ttRanks'
  by('ttPolicy').hidden=view!=='ttHistory'&&(view!=='ttProfile'||guest)
  by('ttDetails').hidden=signing||view==='ttRanks'||view==='ttYear'
  set('ttProfile',guest?'Sign in':'Account')
  by('ttProfile').hidden=view==='ttProfile'
  by('ttGuest').hidden=!guest
  by('ttSignIntro').hidden=by('ttGoogleSignIn').hidden=!google
  by('ttGoogleSignIn').inert=busy
  by('ttGoogleNotice').hidden=!signing||google
  by('ttStay').disabled=by('ttEnter').disabled=claim.disabled=busy
  by('ttCarry').hidden=!!local||!signing||(!google&&!by('ttLegacy').open)
  by('ttRename').hidden=guest
  by('ttLogout').hidden=guest
  if(guest){handle.value='';say(nameNote)}
  else if(!settings&&record.online!==false){handle.value=record.name;say(nameNote,simpleName)}
  const editable=record.online!==false||guest
  handle.disabled=busy||!editable;by('ttCommit').disabled=busy||!editable
  by('ttLogout').disabled=busy
  by('ttOpt').hidden=!!local
  listed.disabled=busy||!editable
  if(!busy)listed.checked=!!record.listed
  set('ttListing','Show my nickname, time in the room and focus time on public leaderboards')
  set('ttPrivacy',record.pendingName?'Connecting to your guest desk…':local?'Your time stays on this device. You can still read the public boards.':record.online===false?
   (guest?'Offline. This browser keeps your time.':'Waiting to sync your records…'):
   guest?'Guest history is tied to this browser. Verified totals are saved for rankings and your year in review.':'Only you can see your full history.')
  set('dailyStorage','How we count time · Midnight PT')
 }
 function draw(){
  const d=record.days.at(previous?-2:-1),date=d.date,day=previous?'yesterday':'today'
  const streak=previous?(record.yesterdayStreak||0):record.streak,place=previous?record.yesterdayRank:record.rank
  press('ttToday',!previous);press('ttYesterday',previous)
  set('ttDate',pretty(date,true)+' · PT')
  const key=[date,record.name,d.ms,d.spent,d.sessions,streak,place,minutes].join('/')
  if(key===stamp)return
  stamp=key
  const thisDraw=++revision
  stats={todayMs:d.ms,spentMs:d.spent||0,sessions:d.sessions,streak,dateLabel:pretty(date),date,
   avatar:teaAvatar,host:entry.replace(/^https:\/\//,''),name:record.name,rank:place}
  globalThis.drawTiboCard(canvas,stats)
  canvas.setAttribute('aria-label',[short(d.ms)+' focused '+day,record.name,stats.dateLabel,short(stats.spentMs)+' in the room',
   d.sessions+' completed sessions',streak+' day streak',rank(place)].filter(Boolean).join(', '))
  invite=teaInvitation(entry,minutes,d.ms)
  if(previous){
   invite.line=invite.line.replace('on Tibo Time today.','on Tibo Time yesterday.')
   const post=new URL(invite.post);post.searchParams.set('text',invite.line);invite.post=post.href
  }
  by('dailyPost').href=invite.post
  by('dailyPost').title=invite.line
  png=null
  const native=by('dailyNative')
  native.hidden=true
  if(navigator.share&&navigator.canShare&&globalThis.File&&canvas.toBlob)canvas.toBlob(blob=>{
   if(!blob||revision!==thisDraw)return
   png=new File([blob],'Tea-Time-'+date+'.png',{type:'image/png'})
   try{native.hidden=!navigator.canShare({files:[png]})}catch{}
  })
 }
 function resetHint(){
  fallback.value='';fallback.hidden=true
  hint.textContent='Save the PNG to attach it to your X post.'
 }
 async function copy(link,privateInvite=false){
  const version=revision
  try{
   await navigator.clipboard.writeText(link)
   if(version!==revision)return
   fallback.hidden=true;hint.textContent=privateInvite?'Invite copied. Send it privately to one friend.':'Link copied.'
  }catch{
   if(version!==revision)return
   hint.textContent=privateInvite?'Copy this private invitation.':'Copy this link.'
   fallback.value=link;fallback.hidden=false;fallback.focus();fallback.select()
  }
 }
 by('dailyCopy').onclick=()=>{
  let link
  try{link=teaPairLink(minutes)}catch{}
  if(!link){hint.textContent='Invitation unavailable. Try again in a moment.';return}
  return copy(link,true)
 }
 by('ttCopyCard').onclick=()=>{
  const link=typeof ttShareUrl==='function'?ttShareUrl(invite.link,stats):invite.link
  return copy(link)
 }
 by('dailySave').onclick=()=>{
  try{
   const a=document.createElement('a')
   a.download='Tea-Time-'+stats.date+'.png'
   a.href=canvas.toDataURL('image/png')
   document.body.append(a);a.click();a.remove()
   hint.textContent='Attach the PNG to your post to show your card.'
  }catch{hint.textContent='Save the picture directly from the card above.'}
 }
 by('dailyNative').onclick=async()=>{
  if(!png)return
  try{await navigator.share({files:[png],text:invite.line+' '+invite.link})}
  catch(e){if(e.name!=='AbortError')hint.textContent='Save the PNG and copy the link to share it.'}
 }
 function week(){
  const days=record.days.slice(-7),list=by('dailyWeek'),max=Math.max(60000,...days.map(d=>d.ms))
  set('dailySum',short(days.reduce((s,d)=>s+d.ms,0))+' focused')
  list.replaceChildren()
  for(const d of days){
   const cell=el('div',''),day=new Date(d.date+'T12:00Z').toLocaleDateString('en-US',{weekday:'short',timeZone:'UTC'})
   cell.setAttribute('role','listitem')
   cell.title=pretty(d.date)+' · '+short(d.ms)+' · '+d.sessions+' completed'
   cell.setAttribute('aria-label',cell.title)
   const box=el('span',''),bar=el('i',''),val=el('b',d.ms?short(d.ms):'–')
   box.append(bar)
   bar.style.height=(d.ms?Math.max(8,100*d.ms/max):0)+'%'
   cell.append(val,box,d===days.at(-1)?'Today':day)
   list.append(cell)
  }
 }
 function liveTotals(now=Date.now()){
  const today=record.days.at(-1),total=record.total||today
  const delta=Math.max(0,now-lastRead),rows=by('ttTotals').children
  // Patch the four live cells only. Rebuilding the whole calendar once
  // a second would steal focus from keyboard users and reset selection.
  for(const [index,key,active] of [[0,'spent',record.roomRunning],[1,'ms',running]]){
   if(!active||!rows[index])continue
   for(const [col,value] of [[1,today[key]],[2,total[key]]]){
    const cell=rows[index].children[col],text=precise((value||0)+delta)
    if(cell.textContent!==text)cell.textContent=text
   }
  }
 }
 function historyView(){
  const today=record.days.at(-1),total=record.total||today
  set('ttTotalTitle','All time')
  const table=by('ttTotals')
  table.replaceChildren()
  for(const [field,t,a] of [['In room',short(today.spent||0),short(total.spent||0)],
   ['Focused',elapsedLabel(today.ms),elapsedLabel(total.ms)],['Sessions',today.sessions,total.sessions],
   ['Room rank',rank(record.rank)||'—',rank(record.overall)||'—']]){
   const tr=el('tr',''),th=el('th',field)
   th.scope='row';tr.append(th,el('td',String(t)),el('td',String(a)));table.append(tr)
  }
  liveTotals()
  week()
  const map=by('ttMap'),days=record.days.slice(-91)
  set('ttStreak',record.streak+'-day streak')
  by('ttMapPanel').hidden=days.length!==91
  if(days.length!==91)return
  if(!days.some(d=>d.date===selected))selected=today.date
  const focused=map.contains?.(document.activeElement)
  function choose(i,move){
   if(!days[i])return
   selected=days[i].date
   const key=map.children[i]
   for(const cell of map.children){cell.tabIndex=cell===key?0:-1;cell.setAttribute('aria-pressed',String(cell===key))}
   set('ttMapNote',key.title)
   if(move)key.focus()
  }
  map.replaceChildren()
  days.forEach((d,i)=>{
   const cell=el('button','')
   cell.type='button';cell.title=pretty(d.date,true)+' · '+short(d.ms)+' focused'
   cell.setAttribute('aria-label',cell.title)
   cell.dataset.level=String(!d.ms?0:d.ms<25*60000?1:d.ms<3600000?2:d.ms<7200000?3:4)
   cell.onclick=()=>choose(i)
   cell.onkeydown=e=>{
    const delta={ArrowUp:-1,ArrowDown:1,ArrowLeft:-7,ArrowRight:7}[e.key]
    if(delta){e.preventDefault();choose(i+delta,true)}
   }
   map.append(cell)
  })
  choose(days.findIndex(d=>d.date===selected),focused)
 }
 let cursor=null,hallDate='',hallSeen=0,hallSerial=0,yearIndex=0
 const hallBadge=typeof teaNewFeature==='function'?teaNewFeature('room-leaderboard-v3',by('ttRanks')):null
 const journalDate=()=>record.days.at(-1).date
 // Today's guest list is separate from live presence. Use only the server's
 // authenticated "me" to mark a row, never a local guest number or chat name.
 const rail=by('ttRoomBoard'),roster=by('ttPeople'),viewport=by('ttScroll'),pinned=by('ttPinned')
 const more=by('ttMore'),sidebarStatus=by('ttSideHint'),sidebarRetry=by('ttSideRetry')
 const wide=globalThis.matchMedia?.('(min-width:1060px)')
 const focused=()=>document.body?.classList?.contains?.('focus')
 const sideVisible=()=>wide?.matches&&document.body?.classList?.contains?.('in-cafe')&&!focused()&&!document.hidden
 let sidePeriod='today',sideTicket=0,sideNext=null,sidePending=false,sideAt=0,sideOwner='',sideDay='',sideCount=0
 let lastTimerUpdate=0,sideReady=false,boardAt=0
 // The clocks use the server's remaining leases and keep ticking locally.
 // Sync positions about once a minute; slow down only automatic retries.
 const rankInterval=55000
 let rankFailures=0,rankRetryAt=0
 const rankDue=at=>Date.now()>=rankRetryAt&&(!at||Date.now()-at>=rankInterval)
 function rankResult(ok){
  rankFailures=ok?0:Math.min(3,rankFailures+1)
  rankRetryAt=ok?0:Date.now()+60000*2**(rankFailures-1)
 }
 const elapsedLabel=ms=>ms>0&&ms<1000?'<1s':Math.floor(ms/1000)%60?precise(ms):short(ms)
 function roomClock(ms){
  const secs=Math.max(0,Math.floor((ms||0)/1000))
  const pair=n=>String(n).padStart(2,'0')
  return (secs>=3600?Math.floor(secs/3600)+':'+pair(Math.floor(secs/60)%60):Math.floor(secs/60))+':'+pair(secs%60)
 }
 // Each snapshot has its own baseline, including pages retained on scroll.
 // Never extrapolate beyond the remaining server lease or timer deadline.
 const received=new WeakMap()
 function roomValues(row,at){
  const age=Math.max(0,at-(received.get(row)??at))
  const spent=(row.spent||0)+Math.min(age,row.roomLeft||0)
  const focus=(row.ms||0)+Math.min(age,row.focusLeft||0)
  return [roomClock(spent),roomClock(focus)]
 }
 function timeCells(row,tag){
  return roomValues(row,Date.now()).map((s,i)=>{
   const cell=el(tag,s)
   cell.className='ttTime '+(i?'ttFocusTime':'ttRoomTime')
   return cell
  })
 }
 function tickRow(node,now){
  const row=detailsByRow.get(node)
  if(!row||(!row.roomLeft&&!row.focusLeft))return
  const [spent,focus]=roomValues(row,now)
  const room=node.children[2],work=node.children[3]
  if(room.textContent!==spent)room.textContent=spent
  if(work.textContent!==focus)work.textContent=focus
 }
 function tickTimes(now){
  if(focused())return
  if(dialog.open&&view==='ttRanks'){
   if(period!=='today'&&period!=='all')return
   for(const tr of by('ttRows').children)tickRow(tr,now)
   if(!by('ttMine').hidden)tickRow(by('ttMine'),now)
  }else if(sideVisible()){
   for(const node of roster.children)tickRow(node,now)
   if(!pinned.hidden&&pinned.children.length)tickRow(pinned.children[0],now)
  }
 }
 function acceptPlace(which,me){
  if(!me||!record.listed||me.name!==record.name||record.localOnly)return
  log.place?.(which,me,journalDate())
  if(which==='today'){
   record.rank=me.rank
   set('ttPlace',rank(me.rank))
  }else if(which==='all')record.overall=me.rank
  else if(which==='yesterday')record.yesterdayRank=me.rank
 }
 // For a long list, renew one visible window plus the authenticated You
 // row. Preserve previously opened pages instead of snapping back to #1.
 const detailsByRow=new WeakMap()
 async function rankingPage(period,offset,container,scroller){
  const count=container.children.length
  const keep=!offset&&count>50&&scroller.scrollTop>0
  const start=keep?Math.max(0,Math.floor(scroller.scrollTop/(container.children[0].offsetHeight||42))-10):offset
  const result=await ttRequest({op:'board',metric:'room',period,offset:start})
  if(result?.ok&&Array.isArray(result.rows)){
   const at=Date.now()
   for(const row of result.rows)received.set(row,at)
   if(result.me)received.set(result.me,at)
  }
  if(!keep||!result?.ok||!Array.isArray(result.rows)||!Number.isSafeInteger(result.total))return result
  const rows=Array.from(container.children,node=>detailsByRow.get(node)).slice(0,result.total)
  const displaced=rows.splice(start,result.rows.length,...result.rows)
  // Moving between pages may displace a previously loaded participant.
  // Reuse the authoritative self row even when it crossed this boundary.
  if(result.me&&displaced.some(row=>row?.name===result.me.name))rows.push(result.me)
  const fresh=new Map(result.rows.map(r=>[r.name,r]))
  if(result.me)fresh.set(result.me.name,result.me)
  const names=new Set(),updated=[]
  for(const row of rows){
   if(!row||names.has(row.name))continue
   names.add(row.name)
   updated.push(fresh.get(row.name)||row)
  }
  updated.sort((a,b)=>b.spent-a.spent||a.name.localeCompare(b.name))
  return {...result,rows:updated,nextOffset:updated.length<result.total?updated.length:null}
 }
 function memberRow(row,mine){
  const item=el('div',''),position=el('span',row.rank?String(row.rank):'–')
  detailsByRow.set(item,row)
  item.className='ttStudent';item.setAttribute('role','listitem')
  item.toggleAttribute('data-unranked',!row.rank)
  position.dataset.rank=String(row.rank||0)
  if(!row.rank)position.setAttribute('aria-label','Unranked')
  const name=el('span',''),label=el('span',row.name)
  label.className='ttNick';label.title=row.name;name.append(label)
  if(mine){
   item.toggleAttribute('data-me',true)
   const you=el('span','You');you.className='ttYou';name.append(you)
  }
  item.append(position,name,...timeCells(row,'span'))
  return item
 }
 function clearSide(){
  sideTicket++;sidePending=false;sideNext=null;sideAt=0;sideCount=0
  pinned.hidden=true;pinned.replaceChildren()
  roster.replaceChildren();viewport.scrollTop=0
  sidebarRetry.hidden=more.hidden=true
  set('ttSize',sidePeriod==='today'?'Study room':'All time')
  say(sidebarStatus,'Loading…')
 }
 function setSidePeriod(value){
  sidePeriod=value
  press('ttSideToday',value==='today');press('ttSideAll',value==='all')
  clearSide()
 }
 async function loadSide(append=false){
  if(!sideVisible()||sidePending||typeof ttRequest!=='function')return
  const ticket=++sideTicket,offset=append?sideNext:0
  sidePending=true;sidebarRetry.hidden=true;more.disabled=true
  try{
   const result=await rankingPage(sidePeriod,offset,roster,viewport)
   if(ticket!==sideTicket||!sideVisible())return
   if(!result?.ok||!Array.isArray(result.rows))throw Error()
   const {rows,me}=result
   acceptPlace(sidePeriod,me)
   const count=Number.isSafeInteger(result.total)?result.total:rows.length
   set('ttSize',count+(count===1?' person':' people')+(sidePeriod==='today'?' today':' ranked'))
   const names=new Set(append?Array.from(roster.children,item=>item.dataset.name):[])
   const lines=[]
   for(const row of rows){
    if(names.has(row.name))continue
    names.add(row.name)
    const item=memberRow(row,row.name===me?.name)
    item.dataset.name=row.name
    lines.push(item)
   }
   if(append)roster.append(...lines)
   else roster.replaceChildren(...lines)
   // Sticky rows keep you visible above and below the scroll window.
   // When your own row is beyond this page, show it separately until loaded.
   pinned.hidden=!me||names.has(me.name)
   pinned.replaceChildren(...(pinned.hidden?[]:[memberRow(me,true)]))
   sideNext=result.nextOffset??null;more.hidden=sideNext===null
   sideAt=Date.now();sideCount=names.size;rankResult(true)
   const empty=sidePeriod==='all'?'No room time yet.':'No public visits yet.'
   say(sidebarStatus,!count?empty:!me&&(record.localOnly||!record.listed)?'Your activity is private.':'')
  }catch{
   if(ticket!==sideTicket)return
   sideAt=Date.now();rankResult(false)
   say(sidebarStatus,sideCount?'Showing the last update.':'Couldn’t load the list.',true)
   sidebarRetry.hidden=false
  }finally{
   if(ticket===sideTicket){sidePending=false;more.disabled=false}
  }
 }
 function syncSide(force=false){
  if(!sideVisible())return
  const day=journalDate(),owner=[record.name,record.guest,record.listed,record.localOnly].join('/')
  if(day!==sideDay||owner!==sideOwner){
   if(day!==sideDay)setSidePeriod('today')
   else clearSide()
   sideOwner=owner;sideDay=day;sideReady=false
  }
  // The member's first heartbeat must land before the initial Today read.
  if(!record.online&&!record.localOnly&&!sideReady){
   if(record.awaitingVisit||record.pendingName||navigator.onLine===false){
    if(navigator.onLine===false)say(sidebarStatus,'Offline. Waiting for a connection…')
    return
   }
  }
  if(!sideReady&&record.online){sideReady=true;force=true}
  // A pre-save read may still be in flight. Never let it overwrite the
  // response for a newer, confirmed timer update.
  if(force&&sidePending){sideTicket++;sidePending=false}
  if(force||rankDue(sideAt))void loadSide()
 }
 function roomMode(){
  const quiet=!!focused()
  label()
  rail.toggleAttribute('inert',quiet)
  rail.setAttribute('aria-hidden',String(quiet))
  if(quiet||!sideVisible()){
   sideTicket++;sidePending=false;sideAt=0
  }
  if(quiet){hallSerial++;return}
  if(record)syncSide()
  if(globalThis.location?.hostname)featured()
 }
 wide?.addEventListener?.('change',roomMode)
 if(typeof ResizeObserver==='function'&&by('station')){
  const player=by('station')
  new ResizeObserver(()=>{
   if(player.offsetHeight>0)rail.style.setProperty('--tt-audio-height',player.offsetHeight+'px')
  }).observe(player)
 }
 const chooseSide=key=>{
  if(key===sidePeriod)return
  hallBadge?.();setSidePeriod(key);void loadSide()
 }
 by('ttSideToday').onclick=()=>chooseSide('today')
 by('ttSideAll').onclick=()=>chooseSide('all')
 more.onclick=()=>loadSide(true)
 sidebarRetry.onclick=()=>loadSide(sideNext!==null&&sideCount>0)
 function feature(rows){
  const deck=by('ttFeatured'),prev=record.days.at(-2).date
  const items=rows.filter(x=>x.date&&x.name).slice(0,3).map(x=>{
   const title=x.date===prev?'Yesterday':pretty(x.date,true)
   const cell=el('span','')
   cell.append(el('span',title),el('b',x.name),el('span',roomClock(x.spent)))
   return cell
  })
  deck.replaceChildren(...items)
  by('ttHall').toggleAttribute('data-scores',!!items.length)
 }
 async function featured(force=false){
  if(focused()||typeof ttRequest!=='function'||!record?.days?.length)return
  const day=journalDate(),now=Date.now()
  if(!force&&day===hallDate&&now-hallSeen<900000)return
  if(day!==hallDate)feature([])
  hallDate=day;hallSeen=now
  const serial=++hallSerial
  try{
   const data=await ttRequest({op:'board',metric:'room',period:'champions',limit:3})
   if(serial!==hallSerial)return
   if(!data.ok)throw Error()
   feature(data.rows)
   if(!data.rows.length)hallSeen=now-600000
  }catch{if(serial===hallSerial)hallSeen=now-600000}
 }
 async function yearView(year){
  const today=journalDate(),current=Number(today.slice(0,4)),ticket=++generation
  yearIndex=year||Math.max(2026,current-(today.slice(5)<='01-07'?1:0))
  const box=by('ttYearBook'),note=by('ttYearStatus'),opts={year:yearIndex,today,name:record.name,onChange:yearView}
  const local=typeof ttLocalYear==='function'?ttLocalYear(yearIndex):record.days
  const drawYear=days=>ttRenderYear(box,{...opts,days})
  box.replaceChildren()
  if(record.guest||record.localOnly){say(note,'');drawYear(local);return}
  say(note,'Loading your year…')
  try{
   const reply=await ttRequest({op:'year',year:yearIndex})
   if(ticket!==generation||view!=='ttYear')return
   if(!reply.ok||!Array.isArray(reply.days))throw Error()
   say(note,'');drawYear([...local,...reply.days])
  }catch{
   if(ticket!==generation)return
   say(note,'Your full year couldn’t load. Reopen this tab to retry.',true)
  }
 }
 async function board(clear=true,earlier=false){
  if(focused())return
  const ticket=++generation,rowsEl=by('ttRows'),mine=by('ttMine'),retry=by('ttRetry'),list=by('ttLeaders')
  const hall=period==='champions',older=by('ttOlder')
  for(const [key,id] of Object.entries(periods))press(id,key===period)
  list.toggleAttribute('data-hall',hall)
  by('ttRoomCol')?.setAttribute('aria-sort',hall?'none':'descending')
  set('ttCol',hall?'Date':'Rank');set('ttWho',hall?'Winner':'Name')
  if(clear){
   rowsEl.replaceChildren();mine.replaceChildren();mine.hidden=true;list.scrollTop=0;list.hidden=true
   cursor=null;older.hidden=true
   say(rankNote,'Checking rankings…')
  }
  older.disabled=true;retry.hidden=true
  try{
   const page=hall?(earlier&&cursor?{before:cursor}:{}):{offset:earlier&&cursor?cursor:0}
   boardAt=Date.now()
   const result=hall?await ttRequest({op:'board',metric:'room',period,...page}):await rankingPage(period,page.offset,rowsEl,list)
   if(ticket!==generation||!dialog.open||view!=='ttRanks')return
   if(!result?.ok||!Array.isArray(result.rows))throw Error('No scores')
   boardAt=Date.now()
   if(!hall)rankResult(true)
   const {rows,me}=result
   acceptPlace(period,me)
   const lines=rows.map(row=>{
    const tr=el('tr',''),place=el('td','')
    if(hall)place.textContent=pretty(row.date)
    else{
     const badge=el('b',row.rank?String(row.rank):'–')
     badge.dataset.rank=String(row.rank||0);place.append(badge)
    }
    detailsByRow.set(tr,row)
    tr.toggleAttribute('data-me',row.name===me?.name)
    tr.append(place,el('td',row.name),...timeCells(row,'td'))
    return tr
   })
   if(earlier){rowsEl.append(...lines);lines[0]?.scrollIntoView?.({block:'nearest'})}
   else rowsEl.replaceChildren(...lines)
   if(hall&&!earlier){hallSerial++;feature(rows)}
   cursor=hall?result.nextBefore:result.nextOffset
   set('ttOlder',hall?'Earlier winners':'Show more');older.hidden=!cursor;older.disabled=false
   list.hidden=!rowsEl.children.length
   mine.hidden=!me
   if(me){
    detailsByRow.set(mine,me)
    mine.replaceChildren(el('b',rank(me.rank)||'–'),el('span',me.name+' · You'),...timeCells(me,'b'))
   }
   let note=rows.length?'Ranked by time in the room. Focus counts work timers.':'No room time yet.'
   if(hall)note=rows.length?'Most time in the room each day. Days end at midnight PT.':'The first winner appears after a day with public scores ends at midnight PT.'
   else if(record.localOnly||!record.listed)note+=' Your score is private.'
   else if(!me?.rank&&period==='today')note='Time in the room counts automatically. Your place will appear after sync.'
   if(!hall&&me&&period==='today'&&record.days.at(-1).spent-me.spent>60000)note+=' My stats can include offline time.'
   say(rankNote,note)
  }catch{
   if(ticket!==generation)return
   if(!hall)rankResult(false)
   older.disabled=false;say(rankNote,'Couldn’t load the leaderboard.',true);retry.hidden=false
  }
 }
 function display(now=Date.now()){
  label(now,true)
  if(hallDate&&hallDate!==journalDate()){announceYear();featured()}
  const progress=!!record.timerUpdate&&record.timerUpdate!==lastTimerUpdate
  lastTimerUpdate=record.timerUpdate||0
  const expanded=dialog.open&&view==='ttRanks'
  if(!expanded)syncSide(progress)
  else if(progress)sideAt=0
  if(!dialog.open)return
  const key=[record.guest,record.name,record.days.at(-1).date].join('/')
  const changed=info!==key
  const wasGuest=!by('ttGuest').hidden
  if(changed){settings=false;info=key;checking++;if(record.guest)claim.checked=false}
  identity()
  // A session may expire or change in another tab while Account stays open.
  if(view==='ttProfile'&&wasGuest!==record.guest){
   if(!record.guest)dismissGoogle()
   else if(!signingOut)prepareGoogle()
  }
  if(view==='ttDay')draw()
  if(view==='ttHistory')historyView()
  if(expanded){
   if(changed)board()
   else if(progress&&(period==='today'||period==='all'))board(false)
  }
  if(view==='ttYear'&&changed)yearView()
  if(changed&&!record.guest)clearKey()
 }
 function show(next){
  if(next!=='ttProfile'){clearKey();dismissGoogle();claim.checked=false}
  view=next;generation++;stamp='';checking++;settings=false;clearTimeout(wait)
  for(const [id,pane] of Object.entries(panels)){if(id!=='ttRanks')press(id,id===view);by(pane).hidden=id!==view}
  say(status);resetHint();label(Date.now(),true)
  info=[record.guest,record.name,record.days.at(-1).date].join('/')
  identity()
  if(view==='ttDay'){draw();week()}
  if(view==='ttHistory')historyView()
  if(view==='ttRanks')board()
  if(view==='ttYear'){annualDot?.();yearView()}
  if(view==='ttProfile'&&record.guest)prepareGoogle()
  dialog.scrollTop=0
 }
 for(const id of Object.keys(panels))by(id).onclick=()=>show(id===view&&id==='ttProfile'?'ttDay':id)
 for(const [key,id] of Object.entries(periods))by(id).onclick=()=>{period=key;board()}
 by('ttRetry').onclick=()=>board()
 by('ttToday').onclick=()=>{previous=false;resetHint();display()}
 by('ttYesterday').onclick=()=>{previous=true;resetHint();display()}
 function openPanel(which,tab='today'){
  if(which==='ttRanks'&&focused())return
  previous=false;period=tab;selected='';claim.checked=false
  if(which==='ttRanks')hallBadge?.()
  else seen?.()
  if(!dialog.open)dialog.showModal()
  show(which);dialog.scrollTop=0
  if(which!=='ttRanks')refresh()
 }
 button.onclick=()=>openPanel('ttHistory')
 by('ttUser').onclick=()=>openPanel('ttProfile')
 by('ttRanks').onclick=()=>openPanel('ttRanks',sideVisible()?sidePeriod:'today')
 by('ttHall').onclick=()=>openPanel('ttRanks','champions')
 by('ttMyStats').onclick=()=>show('ttHistory')
 by('ttOlder').onclick=()=>board(false,true)

 dialog.onkeydown=e=>{if(e.key==='Escape')e.stopPropagation()}
 by('dailyClose').onclick=()=>dialog.close()
 dialog.addEventListener('close',()=>{
  generation++;checking++;clearTimeout(wait);settings=false
  clearKey();by('ttYearBook').replaceChildren()
  dismissGoogle();by('ttDetails').open=false;claim.checked=false
  resetHint();label(Date.now(),true);syncSide()
 })
 // Check availability without touching the public name. Save still enforces uniqueness.
 const valid=s=>/^[A-Za-z0-9_]{3,20}$/.test(s)
 const taken='This name is taken. Try another.'
 handle.oninput=()=>{
  const value=handle.value,serial=++checking
  settings=true;clearTimeout(wait);say(status)
  if(!valid(value)){say(nameNote,simpleName,!!value);return}
  say(nameNote,'Checking name…')
  wait=setTimeout(async()=>{
   let res
   try{res=await ttRequest({op:'check',name:value})}catch{}
   if(serial!==checking||handle.value!==value)return
   if(!res?.ok){say(nameNote,'Couldn’t check this name. Try Save.');return}
   say(nameNote,res.available?'Name available.':taken,!res.available)
  },350)
 }
 async function change(fn){
  if(busy)return
  busy=true;checking++;clearTimeout(wait);identity();say(status,'Working…')
  try{await fn()}
  catch{say(status,'Couldn’t save that change. Try again.',true)}
  finally{
   busy=false;display()
   if(dialog.open&&view==='ttRanks')board()
  }
 }
 function edit(rename){
  const name=rename?handle.value:record.name,chosen=rename?!!record.listed:!!listed.checked
  if(!record.guest&&!valid(name)){say(nameNote,simpleName,true);return}
  return change(async()=>{
   const response=await ttRequest({op:'edit',listed:chosen,...(record.guest?{}:{name})})
   if(!response?.ok){
    if(rename&&response?.error==='taken'){say(nameNote,taken,true);say(status);return}
    throw Error('Save failed')
   }
   if(rename)settings=false
   await refresh();featured(true)
   say(status,rename?'Name saved.':chosen?'Your nickname, room time and focus time are public.':'You’re off the leaderboard.')
  })
 }
 by('ttRename').onsubmit=e=>{e.preventDefault();return edit(true)}
 listed.onchange=()=>edit(false)
 const dismissGoogle=()=>{if(typeof ttDismissGoogle==='function')ttDismissGoogle()}
 const prepareGoogle=()=>{
  if(canLogin()&&typeof ttPrepareGoogle==='function')void ttPrepareGoogle(signIn)
 }
 function clearKey(){
  by('ttKeyValue').value='';by('ttLegacy').open=false
 }
 by('ttLegacy').ontoggle=()=>{
  if(!by('ttLegacy').open)by('ttKeyValue').value=''
  if(dialog.open&&view==='ttProfile'&&record.guest)identity()
 }
 const carry=()=>!!claim.checked&&!record.localOnly&&!by('ttCarry').hidden
 by('ttKeyForm').onsubmit=e=>{
  e.preventDefault()
  if(!by('ttLegacy').open||!record.guest||view!=='ttProfile')return
  return change(async()=>{
   try{await ttKeyLogin('login',by('ttKeyValue').value,carry())}
   catch(e){say(status,e?.message||'Sign-in interrupted. Try again.',true);return}
   clearKey();dismissGoogle();await refresh();featured(true)
   if(dialog.open)show('ttHistory')
  })
 }
 by('ttStay').onclick=()=>show('ttHistory')
 function signIn(proof){
  if(!dialog.open||view!=='ttProfile'||!record.guest||!canLogin()||busy)return
  return change(async()=>{
   try{await ttLogin(carry(),proof)}
   catch(e){
    if(dialog.open&&view==='ttProfile'&&record.guest){
     say(status,e?.message||'Sign-in interrupted. Try again.',true)
     prepareGoogle()
    }
    return
   }
   dismissGoogle();await refresh();featured(true)
   if(!dialog.open)return
   show('ttProfile')
   if(!record.guest)say(status,'Signed in. Choose your name and whether to join the leaderboard.')
  })
 }
 by('ttLogout').onclick=()=>change(async()=>{
  signingOut=true
  try{await ttLogout()}finally{signingOut=false}
  if(dialog.open){show('ttHistory');say(status,'Signed out. You’re back at your guest desk.')}
 })
 const renew=()=>{
  if(document.hidden)return
  const expanded=dialog.open&&view==='ttRanks'
  const prior=lastTimerUpdate
  display()
  tickTimes(Date.now())
  featured()
  if(expanded&&lastTimerUpdate===prior&&period!=='champions'&&rankDue(boardAt))board(false)
  if(dialog.open&&!expanded)refresh()
 }
 document.addEventListener('visibilitychange',renew)
 window.addEventListener('ttchange',()=>{if(!document.hidden)display()})
 window.addEventListener('storage',e=>{
  if(!document.hidden&&e.key?.startsWith('tibo-time.')&&e.key.includes('streak'))display()
 })
 // Pacific dates can last 23 or 25 hours. Check for midnight and update
 // the visible report even if no work timer is running.
 const dateKey=new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'America/Los_Angeles'})
 function midnight(){
  const now=Date.now(),next=Date.parse(dateKey.format(now)+'T07:00:00Z')+86400000
  const at=dateKey.format(next)===dateKey.format(now)?next+3600000:next
  setTimeout(()=>{renew();midnight()},Math.max(150,at-now+60))
 }
 midnight();label()
 let annualDot
 function announceYear(){
  const today=record.days.at(-1).date,monthDay=today.slice(5)
  const season=monthDay>='12-25'||monthDay<='01-07'
  if(season&&typeof teaNewFeature==='function'){
   const year=Number(today.slice(0,4))-(monthDay<='01-07'?1:0)
   annualDot=teaNewFeature('year-in-review-'+year,by('ttYear'))
  }else by('ttYear').toggleAttribute('data-new',false)
 }
 announceYear()
 if(globalThis.location?.hostname)Promise.resolve().then(()=>{if(!focused())featured()})
 setInterval(()=>{
  if(document.hidden)return
  const now=Date.now()
  if(!running||dialog.open&&view==='ttHistory')label(now)
  tickTimes(now)
  if(dialog.open&&view==='ttHistory')liveTotals(now)
 },1000)
 // Seconds are rendered locally. Only visible boards need new positions.
 setInterval(()=>{
  if(document.hidden||focused())return
  if(dialog.open&&view==='ttRanks'){
   if((period==='today'||period==='all')&&rankDue(boardAt))board(false)
  }else if(!dialog.open)syncSide()
 },5000)
 setInterval(()=>{
  if(document.hidden)return
  if(hallDate&&Date.now()-hallSeen>=900000)featured()
  if(!dialog.open)syncSide()
  if(dialog.open&&view==='ttRanks'&&period==='yesterday'&&rankDue(boardAt))board(false)
  else if(dialog.open&&view!=='ttProfile')display()
  else if(!running)label(Date.now(),true)
 },60000)
 return {
  roomMode,
  sync(mode,deadline,done,workMinutes){
   const next=mode==='work'&&!!deadline
   const changed=running!==next
   const justFinished=mode==='work'&&done&&!finished
   running=next;finished=mode==='work'&&done;minutes=workMinutes
   if((changed||justFinished)&&dialog.open)display()
   else label(Date.now(),changed||justFinished)
  }
 }
}

if(typeof teaTakeInvite==='function')teaTakeInvite()
const teaSource=teaArrivalSource(location.search)
const teaJournal=mountDaily()
const regular=setupRegularClock()
const focusRoom=setupFocus(regular)
if(legacyRoom||(teaSource.minutes&&location.hash==='#tea'))focusRoom?.show(true)
const studyRoom=setupStudyRoom()
const ballotUI=setupBallot()
const alerts=setupAlerts()
let feedFailures=0,feedRetryAt=0
async function refresh(manual=false){
 if(busy)return
 busy=true
 const ids=new Set(data.posts.map(p=>p.id))
 const prior=latestScan()
 let success=false,backup=null
 attempts=[]
 try{
  workerCheck=0
  if(location.origin==='https://sidiment.github.io'&&(manual||Date.now()>=feedRetryAt)){
   try{
    const started=Date.now()
    const cloud=await requestFeed(cloudFeed,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(4500)})
    feedFailures=feedRetryAt=0
    regular?.receive(cloud.clock,started)
    ballotUI?.accept(cloud.poll,started)
    const t=Date.parse(cloud.worker?.checkedAt)
    const age=Date.now()-t
    if(age>=-60000&&age<300000&&!cloud.stale&&cloud.sources.some(s=>s.ok&&s.name!=='GitHub Pages')){
     absorb(cloud)
     workerCheck=t;attempts=cloud.sources;success=true
    }else if(Number.isFinite(t)&&age>=-60000)backup=cloud
   }catch(e){
    // Keep the Pages snapshot and alternate sources available throughout.
    feedFailures=Math.min(3,feedFailures+1)
    feedRetryAt=Date.now()+60000*2**feedFailures
    console.warn('Cloudflare unavailable',e)
   }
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
  online=success;checked=Date.now();busy=false;freshness()
  ballotUI?.missing()
  if(success)alerts.check(data,pred)
  regular?.draw()
  if(!data.posts.length){$('timer').textContent='Unavailable';$('evidence').textContent='Could not reach any sources. Retrying automatically.'}
  if(manual){
   const count=data.posts.filter(p=>!ids.has(p.id)).length
   const newer=latestScan()>prior
   toast(!success?'Live check unavailable. Keeping the saved feed.':count?count+' new post'+(count===1?'':'s')+'.':(newer?'No new posts.':'No newer data.')+(latestScan()?' Last source scan · '+stamp(latestScan()):''))
  }
 }
}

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
  box.innerHTML="\n<div class=\"ballot-head\"><h2 id=\"voteTitle\">Should Tibo press the button?<button id=\"aboutPoll\" aria-label=\"About this poll\"><svg aria-hidden=\"true\"><use href=\"#info\"/></svg></button></h2>\n<span id=\"voteTotal\" role=\"status\">Loading votes…</span><button id=\"voteMode\" disabled>See results</button></div>\n<div class=\"choices\">\n<button data-choice=\"now\" data-line=\"I’m out of tokens.\" aria-pressed=\"false\" disabled><svg class=\"pickIcon\" viewBox=\"0 0 16 16\" aria-hidden=\"true\" shape-rendering=\"crispEdges\"><use href=\"#vote-fire\"/></svg><span><b>Reset now</b><small>I’m out of tokens.</small></span><strong></strong></button>\n<button data-choice=\"wait\" data-line=\"One last prompt…\" aria-pressed=\"false\" disabled><svg class=\"pickIcon\" viewBox=\"0 0 16 16\" aria-hidden=\"true\" shape-rendering=\"crispEdges\"><use href=\"#vote-cup\"/></svg><span><b>Give me time</b><small>One last prompt…</small></span><strong></strong></button>\n<button data-choice=\"skip\" data-line=\"I’m good for now.\" aria-pressed=\"false\" disabled><svg class=\"pickIcon\" viewBox=\"0 0 16 16\" aria-hidden=\"true\" shape-rendering=\"crispEdges\"><use href=\"#vote-cat\"/></svg><span><b>Skip this one</b><small>I’m good for now.</small></span><strong></strong></button>\n</div>\n<div class=\"goal\" id=\"rounds\">\n<svg viewBox=\"0 0 17 17\" aria-hidden=\"true\" shape-rendering=\"crispEdges\"><path fill=\"#351d30\" d=\"M2 1h2v1h11v7H9v2H4v5H2zM0 15h6v2H0z\"/><path fill=\"#f85635\" d=\"M4 3h9v4H7v2H4z\"/><path fill=\"#ffbb4e\" d=\"M4 3h2v6H4z\"/></svg>\n<p id=\"goalText\"><b id=\"roundNo\"></b> · Closes at rollout or <b>1,000 votes</b>. <button id=\"roundLog\">Rounds &amp; resets <svg aria-hidden=\"true\"><use href=\"#arrow\"/></svg></button></p>\n<div class=\"goalMeter\"><progress id=\"goalProgress\" max=\"1000\" aria-label=\"Votes toward 1,000\"></progress><b id=\"goalCount\"></b></div>\n</div>\n"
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
 const inline=!!$('ttWatchPoll')&&typeof teaWatchTop==='function'
 const cafe=setupCafe(), presence=setupPresence(cafe)
 const toggle=$('roomLink'), stream=$('stream'),showFeed=$('feedButton')
 let phase=null,open=false,preview=location.hash==='#tea',showPosts=false
 // Count viewers on every page of the site, including background listeners.
 presence.setActive(true)
 cafe.watch?.(()=>{if(document.hidden)queueMicrotask(presence.update)})
 function switchView(){
  const active=phase==='coffee'||preview||(inline&&location.hash!=='#reset')
  if(open!==active){
   open=active
   if(!active&&typeof focusRoom!=='undefined')focusRoom?.show(false)
   if(active)showPosts=false
   $('hero').hidden=active
   cafe.setActive(active)
   document.body.classList.toggle('in-cafe',active)
   if(typeof teaJournal!=='undefined')teaJournal?.roomMode?.()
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
 if(preview||inline)switchView()
 return {
  set(next){
   const signalChanged=phase!==null&&next!==phase
   if(signalChanged&&((preview&&!inline)||(inline&&next==='coffee'&&location.hash==='#reset'))){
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
 const voice=typeof roomSpeech==='undefined'?null:roomSpeech
 const key='tibo.cafe.session.v1',prefix='tibo.cafe.lease.v1:',tab=crypto.randomUUID(),lease=prefix+tab
 let fallback={}
 const get=()=>{try{return JSON.parse(localStorage.getItem(key))||fallback}catch{return fallback}}
 const save=m=>{fallback=m;try{localStorage.setItem(key,JSON.stringify(m))}catch{}}
 const endpoint=new URL('/presence',cloudFeed)
 const post={method:'POST',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'}
 const room=$('cafe'),volume=$('cafeVolume'),mute=$('cafeMute')
 const listening=()=>$('station')?.hasAttribute?.('data-listening')||$('station')?.hasAttribute?.('data-yt-playing')||(room?.hasAttribute('data-ambient')||room?.hasAttribute('data-playing'))&&(volume?.value==null||+volume.value>0)
 const fresh=(at,ms)=>at<=Date.now()&&at>Date.now()-ms
 const known=n=>Number.isSafeInteger(n)&&n>=0
 let active=false,live=false,away=false,offline=navigator.onLine===false,busy=false
 let id,epoch=0,controller,watch,timer,departing
 let failures=0,retryAt=0
 const party=()=>typeof teaParty==='string'?teaParty:''
 let takeOver=!!party()
 if(typeof teaSetParty==='function')teaPartyChanged=()=>{
  takeOver=true
  if(!live)return
  epoch++;busy=false;controller?.abort();clearTimeout(timer)
  update()
 }
 function show(n,readers,buddy){
  if(!live||!known(n))return
  failures=retryAt=0
  cafe.setSeat?.(id)
  cafe.setOnline(n,known(readers)&&readers<=n?readers:null,buddy)
  clearTimeout(watch)
  watch=setTimeout(()=>{if(live)cafe.setOnline(null,null)},55000)
 }
 function schedule(ms){
  clearTimeout(timer)
  if(live)timer=setTimeout(update,Math.max(1,ms))
 }
 function renew(){
  try{localStorage.setItem(lease,String(Date.now()))}catch{}
 }
 // Leases are per document, while registration and displayed counts are per browser.
 function release(){
  let other=false
  try{
   localStorage.removeItem(lease)
   for(let i=localStorage.length-1;i>=0;i--){
    const k=localStorage.key(i)
    if(!k?.startsWith(prefix))continue
    if(fresh(Number(localStorage.getItem(k)),60000))other=true
    else localStorage.removeItem(k)
   }
  }catch{}
  return other
 }
 function leave(){
  live=false;epoch++;busy=false
  clearTimeout(timer);clearTimeout(watch)
  controller?.abort();controller=null
  const other=release(),memo=get()
  if(other){
   // Hand off a live stream without dropping the shared seat.
   if(memo.owner===tab)save({...memo,owner:null})
   return
  }
  if(memo.left)return
  const last=fresh(memo.at,60000)?memo.id:id
  if(!last)return
  save({id:last,at:Date.now(),left:true})
  if(!offline)departing=fetch(endpoint,{...post,keepalive:true,headers:{'Content-Type':'text/plain;charset=UTF-8'},
   body:JSON.stringify({id:last,leave:true}),signal:AbortSignal.timeout(5000)}).catch(()=>{})
 }
 async function update(){
  if(!active||away||offline||(document.hidden&&!listening())){
   if(live)leave()
   if(active&&offline)cafe.setOnline(null,null)
   return
  }
  if(!live){live=true;epoch++}
  renew()
  if(busy)return
  busy=true
  const session=epoch
  let overloaded=false
  async function beat(){
   if(departing){await departing;departing=null}
   if(!live||session!==epoch)return
   const memo=get(),now=Date.now()
   id=(!memo.left&&fresh(memo.at,60000)?memo.id:null)||id||crypto.randomUUID()
   // Share the cooldown as well as the seat across tabs. A timer or
   // visibility change must not turn a 503 into several registration loops.
   if(!takeOver){
    if(fresh(memo.at,180000)&&known(memo.failures)&&memo.retryAt<=now+120000){
     failures=Math.min(4,memo.failures)
     retryAt=memo.retryAt
    }
    if(retryAt>now&&retryAt<=now+120000){schedule(retryAt-now);return}
   }
   if(!takeOver&&memo.owner&&fresh(memo.at,40000)){
    if(known(memo.online)){
     show(memo.online,memo.readers)
     schedule(memo.at+40000-now)
     return
    }
    if(memo.owner!==tab&&fresh(memo.at,10000)){schedule(memo.at+10000-now);return}
   }
   controller?.abort()
   const link=controller=new AbortController()
   const timeout=setTimeout(()=>link.abort(),9000)
   const code=party()
   takeOver=false
   const ticket={id,at:now,owner:tab}
   save(ticket)
   let stream
   const accept=frame=>{
    if(!live||session!==epoch||link.signal.aborted)return
    if(!known(frame?.online))throw Error()
    const current=get()
    if(current.owner&&current.owner!==tab&&current.at>=now){link.abort();return}
    const {online,readers}=frame
    show(online,readers,code&&code===party()?frame.buddy:null)
    voice?.relay(frame.speech,frame.serverNow)
    save({...ticket,online,readers})
   }
   try{
    const result=await fetch(endpoint,{...post,headers:{'Content-Type':'application/json','Accept':'application/x-ndjson'},
     body:JSON.stringify({id,voice:voice?.subscribe()?true:undefined,party:code||undefined}),signal:link.signal})
    if(!result.ok){
     overloaded=result.status===429||result.status>=500
     throw Error()
    }
    if(!result.headers?.get('Content-Type')?.includes('application/x-ndjson')){
     accept(await result.json())
    }else{
     const reader=result.body.getReader(),decoder=new TextDecoder()
     let pending=''
     stream=async()=>{
      while(!link.signal.aborted){
       const part=await reader.read()
       if(part.done)return false
       pending+=decoder.decode(part.value,{stream:true})
       const lines=pending.split('\n')
       pending=lines.pop()
       if(pending.length>8192||lines.some(line=>line.length>8192))throw Error()
       let found=false
       for(const line of lines)if(line.trim()){accept(JSON.parse(line));found=true}
       if(found)return true
      }
      return false
     }
     if(!await stream())throw Error()
    }
   }catch(e){link.abort();throw e}
   finally{clearTimeout(timeout)}
   if(!live||session!==epoch)return
   schedule(now+40000-Date.now())
   // The lock protects registration only, not the 10-second stream frames.
   if(stream)(async()=>{try{while(await stream()){}}catch{}finally{link.abort()}})()
  }
  try{
   if(navigator.locks)await navigator.locks.request(key,beat)
   else await beat()
  }catch{
   if(live&&session===epoch){
    failures=Math.min(4,failures+1)
    const delay=overloaded?Math.min(120000,40000*2**(failures-1)):Math.min(120000,12000*2**(failures-1))
    retryAt=Date.now()+delay
    const memo=get()
    if(memo.owner===tab)save({...memo,retryAt,failures})
    clearTimeout(watch);cafe.setOnline(null,null);schedule(delay)
   }
  }finally{if(session===epoch)busy=false}
 }
 window.addEventListener('storage',e=>{
  if(!live||e.key!==key)return
  const memo=get()
  if(!memo.owner){update();return}
  if(fresh(memo.at,55000))show(memo.online,memo.readers)
 })
 document.addEventListener('visibilitychange',update)
 window.addEventListener('pagehide',()=>{away=true;update()})
 window.addEventListener('pageshow',()=>{away=false;update()})
 window.addEventListener('offline',()=>{offline=true;update()})
 window.addEventListener('online',()=>{offline=false;retryAt=0;update()})
 if(typeof MutationObserver!=='undefined'&&room){
  const observer=new MutationObserver(()=>{if(document.hidden)update()})
  observer.observe(room,{attributes:true,attributeFilter:['data-playing','data-ambient']})
  if(mute)observer.observe(mute,{attributes:true,attributeFilter:['data-muted']})
 }
 volume?.addEventListener?.('input',()=>{if(document.hidden)update()})
 return {setActive(on){if(active!==on){active=on;update()}},update}
}

// Tea Time's live station. Render the next phrase ahead of playback so the
// main thread's frame rate never controls the beat. All sounds are made here.
function teaInstruments(song='sunset',position=0){
 const night=song==='midnight', terrace=song==='terrace'
 const porch=song==='porch', drift=song==='drift', lantern=song==='lantern'
 const rate=24000, beat=porch?.84:drift?1.08:lantern?.72:night?.96:terrace?.64:.8, pi=Math.PI*2, rnd=Math.random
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
   if(voice==='felt'){
    // Close felt hammers, a slightly detuned string pair and a soft third partial.
    const env=(1-Math.exp(-t*49))*Math.exp(-t*(k>69?1.32:.97))
    return env*(.56*Math.sin(p)+.30*Math.sin(p*1.002)+.19*Math.sin(p*2.001)*Math.exp(-t*3)+
      .106*Math.sin(3.006*p)*Math.exp(-t*4)+.08*Math.sin(p*5.02)*Math.exp(-t*18))
   }
   if(voice==='deep'){
    const y=p+.086*Math.sin(pi*2.6*t)
    return (1-Math.exp(-t*38))*Math.exp(-t*.83)*(.84*Math.sin(y)+.15*Math.sin(2*y)+.068*Math.sin(3*y)*Math.exp(-3*t))
   }
   if(voice==='pick'||voice==='chop'){
    const lead=voice==='pick'
    const env=(1-Math.exp(-t*250))*Math.exp(-t*(lead?2.3:4.1))
    const z=p+.36*(1-Math.exp(-t*65))
    return env*(.69*Math.sin(z)+.26*Math.sin(z*2.001)*Math.exp(-t*2)+
      .13*Math.sin(z*3.005)*Math.exp(-t*6)+.093*Math.sin(z*5.001)*Math.exp(-t*13))
   }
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
 // A hand-swept brush and short muted rim. Reuse buffers across phrases.
 let slow=0,fast=0
 const brush=(night||lantern)&&make(.7,t=>{
  const w=rnd()*2-1;slow+=.08*(w-slow);fast+=.43*(w-fast)
  return (fast-slow)*Math.sin(Math.PI*t/.7)**2*(.84+.16*Math.sin(67*t))
 })
 const rim=(terrace||lantern)&&make(.13,t=>(1-Math.exp(-880*t))*(.59*Math.sin(pi*456*t)+
   .29*Math.sin(pi*762*t)+.12*(rnd()*2-1))*Math.exp(-43*t))
 // Gently detuned strings, soft pads, tines and a breathy reed. Each
 // pitched voice is rendered once, then reused across all later phrases.
 const sine=(porch||drift||lantern)&&make(4096/rate,t=>Math.sin(pi*t*rate/4096))
 function tone(k,v){
  const key=v+':'+k
  if(cache.has(key))return cache.get(key)
  // Seconds, attack rate, decay rate, tuning spread, paired string,
  // second and third partials, and the release rate of those partials.
  const [seconds,on,off,spread,pair,two,three,damp]={
   nylon:[2.38,174,1.63,1.0017,.16,.31,.14,3.6],
   thumb:[2.6,106,1.16,.9994,.10,.32,.085,2.7],
   cloud:[3.6,3.8,.43,1.0031,.38,.085,.044,.66],
   drop:[3.6,23,.82,1.0013,.21,.105,.16,1.9],
   root:[3.6,9,.63,1.0011,.14,.15,.053,.9],
   wood:[1.58,106,1.97,.9992,.11,.41,.153,3.25],
   tine:[2.26,73,1.78,1.0033,.20,.16,.22,5],
   reed:[1.66,19,1.3,1.001,.14,.18,.30,1.2]
  }[v]
  const a=new Float32Array(Math.round(seconds*rate))
  const step=440*Math.pow(2,(k-69)/12)*4096/rate
  const attack=Math.exp(-on/rate),decay=Math.exp(-off/rate),color=Math.exp(-damp/rate)
  let h=1,g=1,bright=1
  for(let i=0;i<a.length;i++){
   const p=i*step,body=sine[p&4095]*(1-pair)+sine[(p*spread)&4095]*pair
   const edge=two*sine[(2*p)&4095]+three*sine[(3.001*p)&4095]
   a[i]=.8*(1-h)*g*(body+edge*bright)
   h*=attack;g*=decay;bright*=color
  }
  cache.set(key,a)
  return a
 }
 // Each voicing has a separate bass note and a small pool for sparse answers.
 // Midnight: descending D minor ninth chords with an ascending answer.
 // The third phrase thins out before an altered dominant returns home.
 const bars=porch?[
  // Open A voicings, an alternating thumb, then a bass walk home.
  [45,[52,59,61,66],[69,71,73]], [44,[52,59,64,68],[71,68,64]],
  [42,[52,57,61,66],[69,66,64]], [38,[54,57,61,64],[66,69,73]],
  [37,[52,57,59,64],[73,71,69]], [35,[50,57,61,64],[66,62,64]],
  [40,[52,57,59,62],[69,71,66]], [40,[52,56,62,66],[68,66,64]],
  [37,[52,56,59,64],[64,68,71]], [42,[52,59,61,66],[69,68,66]],
  [35,[54,57,61,62],[66,64,62]], [40,[52,56,62,66],[64,68,71]],
  [38,[54,57,61,64],[73,69,66]], [37,[52,57,59,64],[71,69,64]],
  [35,[50,57,61,66],[62,64,66]], [40,[52,56,59,62],[71,68,64]]
 ]:drift?[
  // Floating add-nine chords. One sustained common tone threads each pair.
  [42,[52,57,61,68],[76,73,69]], [44,[51,59,64,68],[71,75,76]],
  [33,[52,56,61,71],[73,76,80]], [35,[54,59,63,73],[78,75,71]],
  [37,[52,56,59,68],[76,71,68]], [35,[54,59,63,73],[75,73,71]],
  [33,[52,56,61,71],[68,69,73]], [44,[52,59,64,66],[71,76,78]],
  [38,[54,57,61,64],[69,73,76]], [42,[50,57,61,64],[76,78,73]],
  [40,[52,59,61,66],[71,68,66]], [42,[52,57,61,68],[69,73,76]],
  [33,[52,56,61,68],[80,76,73]], [35,[54,59,63,68],[78,75,71]],
  [40,[52,57,59,66],[69,71,76]], [37,[52,56,59,64],[71,68,64]]
 ]:lantern?[
  // Major ninths and a borrowed minor fourth over a walking low line.
  [34,[53,57,60,62],[65,69,72,74]], [33,[53,55,60,64],[67,69,72,76]],
  [31,[53,57,58,62],[70,69,65,62]], [36,[52,58,62,69],[67,70,74,76]],
  [33,[55,59,60,64],[72,71,67,64]], [38,[54,58,60,64],[69,66,70,72]],
  [31,[53,58,60,62],[70,67,65,62]], [36,[53,58,62,67],[65,67,70,74]],
  [29,[52,55,57,60],[69,67,64,60]], [29,[51,55,56,60],[68,67,63,60]],
  [39,[50,55,58,65],[67,70,74,77]], [38,[53,57,58,62],[69,70,65,62]],
  [31,[53,57,58,62],[74,70,69,65]], [33,[49,55,58,65],[73,70,67,65]],
  [38,[53,57,60,64],[69,72,76,77]], [29,[51,57,62,67],[72,69,67,63]]
 ]:night?[
  [38,[53,57,60,64],[69,72,76]], [36,[52,55,59,62],[74,71,67]],
  [34,[50,53,57,60],[65,69,72]], [33,[49,55,58,64],[70,67,64]],
  [38,[53,60,64,69],[77,76,72]], [41,[52,57,60,67],[69,72,67]],
  [31,[50,53,57,58],[65,69,70]], [36,[52,58,62,67],[74,70,67]],
  [29,[48,52,55,57],[64,67,69]], [40,[50,55,59,62],[67,71,74]],
  [39,[51,55,58,62],[70,67,65]], [38,[53,57,60,64],[64,65,69]],
  [34,[53,57,60,62],[72,74,77]], [31,[53,58,62,65],[74,70,69]],
  [33,[50,55,58,64],[67,70,74]], [33,[49,55,58,64],[73,70,69]]
 ]:terrace?[
  // Terrace: an E-flat major turnaround. Short syncopated answers alternate
  // with long high notes, then a backdoor cadence leads into the second half.
  [39,[55,58,62,65],[67,70,74,72]], [36,[52,58,62,67],[76,74,70,67]],
  [41,[56,60,63,67],[72,68,67,65]], [34,[50,56,60,67],[62,65,68,72]],
  [43,[53,58,62,65],[70,74,77,74]], [36,[52,58,61,67],[73,70,67,64]],
  [32,[51,55,58,60],[63,67,70,72]], [37,[53,59,63,68],[68,71,75,77]],
  [39,[55,60,62,65],[79,77,74,70]], [38,[53,58,60,65],[77,74,72,70]],
  [36,[51,55,58,62],[67,70,74,75]], [35,[51,54,58,61],[73,70,66,63]],
  [34,[50,56,60,65],[65,68,72,74]], [39,[55,58,60,65],[70,67,65,63]],
  [41,[56,60,63,67],[68,72,75,77]], [34,[50,56,60,67],[74,72,68,65]]
 ]:[
  [36,[52,55,59,62],[67,71,74,76]], [40,[50,55,59,66],[66,69,71,74]],
  [33,[48,55,59,64],[64,67,71,72]], [31,[47,50,55,62],[62,66,67,71]],
  [29,[48,52,55,57],[64,67,69,72]], [33,[48,52,55,59],[67,71,72,76]],
  [38,[53,57,60,64],[64,65,69,72]], [31,[47,53,57,64],[62,65,69,71]],
  [36,[52,59,62,67],[64,67,71,74]], [35,[50,55,59,64],[64,67,71,74]],
  [33,[52,55,60,64],[67,69,72,76]], [31,[50,55,59,62],[62,67,71,74]],
  [29,[48,52,57,60],[64,67,69,72]], [40,[50,55,59,64],[64,66,67,71]],
  [38,[53,57,60,64],[65,69,72,76]], [31,[48,53,57,62],[62,65,67,69]]
 ]
 const duration=16*beat
 let index=4*Math.floor(position/duration)
 function phrase(){
  const a=new Float32Array(Math.round((duration+3.6)*rate))
  const mix=(wave,start,gain,hold=4)=>{
   gain*=porch?.84:drift?1.34:lantern?.92:1
   const from=Math.max(0,Math.round(start*rate)), length=Math.min(wave.length,Math.round(hold*rate),a.length-from)
   const fade=Math.min(Math.round(.065*rate),length>>2)
   for(let i=0;i<length;i++)a[from+i]+=wave[i]*gain*Math.min(1,(length-i)/fade)
  }
  for(let bar=0;bar<4;bar++){
   const m=index++%bars.length,[root,chord,accents]=bars[m],base=4*beat*bar
   const hit=(pos,delay=0)=>base+pos*beat+delay
   const cycle=Math.floor((index-1)/bars.length)%4
   if(porch){
    // Fingerpicked triplets with a different turn on alternate passes.
    const turn=(m+cycle)%4, shape=[[0,2,1,3,2,0],[1,3,2,0,2,1],[0,1,3,2,1,2],[1,2,3,0,2,3]][turn]
    mix(tone(root,'thumb'),hit(0),.235,2.24)
    mix(tone(chord[0]-12,'thumb'),hit(2,.008),.17,1.79)
    for(let j=0;j<shape.length;j++){
     const finger=shape[j],at=[1,2,4,7,8,10][j]/3
     if(j===5&&m%4===3)continue
     mix(tone(chord[finger],'nylon'),hit(at,.004+rnd()*.016),.129+rnd()*.019,1.84)
    }
    for(const [at,i] of (m%4===3?[[0,0],[1,1]]:turn<2?[[0,0],[1.67,1],[3,2]]:[[.66,1],[2,2],[3.66,0]])){
     const lead=tone(accents[i],'nylon')
     mix(lead,hit(at,.018),.154+rnd()*.014)
     mix(lead,hit(at,.36),.024,1.77)
    }
    continue
   }
   if(drift){
    // Long key releases cover the bar line with a new quiet answering swell.
    mix(tone(root,'root'),hit(0),.128,3.6)
    mix(tone(root,'root'),hit(2.23),.084,3.3)
    for(let j=0;j<4;j++){
     const pad=tone(chord[j],'cloud')
     mix(pad,hit(j*.117),.066,3.6)
     mix(pad,hit(2.11+(3-j)*.104),.054,3.59)
    }
    const shape=[[[.18,0],[1.72,1],[2.54,2]],[[1.2,0],[3.06,2]],[[.63,2],[2.43,0]],[[.06,1]]][(m+cycle)%4]
    for(const [at,i] of shape){
     const soft=tone(accents[i],'drop')
     mix(soft,hit(at,rnd()*.046),.103+rnd()*.017)
     mix(soft,hit(at,.81),.03,2.67)
     mix(soft,hit(at,1.62),.012,1.86)
    }
    continue
   }
   if(lantern){
    const lift=.61+rnd()*.033,open=m%4===3,turn=bars[(m+1)%bars.length][0]
    // Upright bass pickup leads to the next chord. Short off-beat comping.
    mix(tone(root,'wood'),hit(0),.268)
    mix(tone(root+7,'wood'),hit(2),.17,1.12)
    if(open||m%2===0)mix(tone(turn+(turn>=root?-1:1),'wood'),hit(3+lift),.122,.37)
    for(const at of (open?[lift,2.05]:m%2?[.04,1+lift,3.03]:[lift,2+lift])){
     for(let j=0;j<4;j++)mix(tone(chord[j],'tine'),hit(at,j*.01),.099-j*.006,at<1?.87:.55)
    }
    mix(kick,hit(0),.308)
    if(!open)mix(kick,hit(m%2?1+lift:2),.196)
    for(const at of [1,3]){
     mix(rim,hit(at,.019),.125)
     mix(brush,hit(at-.37),.093,.57)
    }
    const notes=[[[0,0],[lift,1],[1+lift,3],[3,2]],[[1,0],[1+lift,1],[2,2]],
     [[lift,3],[2,2],[2+lift,1]],[[0,2],[1,3]]][(m+cycle)%4]
    for(const [at,j] of notes){
     if(m%4===2&&cycle===2)break
     const line=tone(accents[j],'reed')
     mix(line,hit(at,.024+rnd()*.021),.111,open?1.26:.71)
     mix(line,hit(at,.38),.019,.82)
    }
    continue
   }
   if(night){
    const rest=m>=8&&m<=10
    // Sparse, rolled voicings alternate with one-note echoes in half time.
    for(let j=0;j<4;j++){
     const at=[0,.084,.24,.73][j]+(m%4===2?.28:0)
     mix(note(chord[j],'felt'),hit(at),.104-j*.008,3.54)
     if(j===2&&m%2===1)mix(note(chord[j],'felt'),hit(2.69),.039,1.4)
    }
    mix(note(root,'deep'),hit(.016),.214,3.26)
    if(m%4===3&&!rest)mix(note(bars[(m+1)%16][0]-1,'deep'),hit(3.34),.094,.54)
    if(!rest)mix(kick,hit(0),.243)
    if(m%4===2)mix(kick,hit(2.68),.159)
    if(!rest&&m!==15)mix(brush,hit(1.64),.095)
    if(m%2===0)mix(brush,hit(3.36),.041)
    const shapes=[[[.69,0],[1.34,1],[2,2]],[[1,0],[2.7,1]],[[.35,0],[1,1],[2.35,2]],[[.69,0],[1.66,1]]]
    const motif=shapes[(m+(cycle===2?2:0))%4]
    if(!(rest&&m===9)&&!(cycle===3&&m%4===3))for(const [pos,j] of motif){
     const n=accents[cycle===1&&m%2?2-j:j]
     const v=.114+rnd()*.021
     const tone=note(n,'felt')
     mix(tone,hit(pos,.02+rnd()*.018),v,2.25)
     mix(tone,hit(pos,.74),v*.18,1.68)
    }
    continue
   }
   if(terrace){
    const swing=.615+rnd()*.023
    const free=m===7||m===15
    // Offbeat guitar cuts, alternating strum direction and walking pickups.
    const strums=m%2?[swing,1.96,3+swing]:[0,1+swing,2+swing]
    for(const [j,pos] of strums.entries()){
     if(free&&j===2)continue
     for(let k=0;k<4;k++)mix(note(chord[k],'chop'),hit(pos,(j===1?3-k:k)*.013),
       (j?.081:.093)-k*.004,j===1?.26:.51)
    }
    mix(note(root,'bass'),hit(0,.007),.227,.89)
    mix(note(root+(m%4===1?12:7),'bass'),hit(2,.013),.166,.76)
    if(m%2||cycle===1)mix(note(bars[(m+1)%16][0]+(m%4===3?-1:1),'bass'),hit(3+swing),.142,.247)
    mix(kick,hit(0),.295)
    if(!free)mix(kick,hit(m%2?2+swing:2),.197)
    for(const pos of [1,3]){
     mix(rim,hit(pos,.025),.117)
     mix(snare,hit(pos,.019),.054)
    }
    for(let j=0;j<4;j++){
     if(j%2===0||!free)mix(hat,hit(j,.011),j%2?.029:.045)
     if(j%2||cycle===2)mix(hat,hit(j+swing),.024)
    }
    const hook=[[swing,1,1+swing,2.99],[0,1+swing,2],[1,1+swing,2,2+swing],[swing,2]]
    if(!(cycle===3&&m%4===0))for(const [j,pos] of hook[(m+(cycle===1?2:0))%4].entries()){
     const tone=note(accents[(cycle===2?3-j:j)],'pick')
     const v=(j===0?.15:.134)+rnd()*.017
     mix(tone,hit(pos,.011+rnd()*.01),v,.94)
     mix(tone,hit(pos,.33),v*.135,.51)
    }
    continue
   }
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
 return {phrase,rate,duration}
}

// Short stereo texture loops. One shared bed and a quieter side channel keep
// the low end centered and make the sound fold down cleanly on one speaker.
function teaAmbience(kind='dark',rate=24000){
 const rain=kind==='rain', sea=kind==='ocean', pink=kind==='balanced'
 const n=Math.round(28*rate), fade=Math.round(.56*rate), len=n+fade
 const tau=2*Math.PI, pole=hz=>1-Math.exp(-tau*hz/rate)
 const bass=pole(58),body=pole(225),wash=pole(855),air=pole(3020)
 const cut=pole(rain?92:sea?48:34),soft=pole(rain?2670:sea?2010:pink?2290:1430)
 const rnd=Math.random, wave=Math.sin
 function layer(side){
  const out=new Float32Array(len)
  let b=0,m=0,w=0,a=0,h=0,s=0,y=0,rumble=1,foam=1
  for(let i=0;i<len;i++){
   if((i&63)===0){
    const p=tau*i/n
    if(sea){
     // Four uneven arrivals, with the shallow wash trailing the deeper swell.
     const phase=4*p+.67*wave(p)+.34*wave(3*p)+(side?.35:0)
     rumble=.8+.28*wave(phase)+.09*wave(7*p)
     const crest=.5+.5*wave(phase-.85)
     foam=.2+1.45*crest*crest+.12*wave(9*p)
    }else if(rain)foam=.94+.09*wave(3*p)+.07*wave(7*p+(side?1:0))
   }
   const x=rnd()-.5
   b+=bass*(x-b);m+=body*(x-m);w+=wash*(x-w);a+=air*(x-a)
   const color=sea?rumble*(b+.28*m)+foam*(.14*w+.067*a):
    rain?foam*(.46*m+.33*w+.16*a):pink?b+.51*m+.26*w+.13*a:b
   h+=cut*(color-h)
   s+=soft*(color-h-s)
   y+=soft*(s-y)
   out[i]=y
  }
  if(rain){
   // Quiet showers of overlapping roof taps, rounded at both ends.
   for(let i=0;i<len;i+=1+Math.floor(rnd()*rate*.025)){
    const amp=.065+.45*rnd()**3, soften=pole(850+1650*rnd())
    const size=Math.round(rate*(.024+.041*rnd()))
    let p=0,q=0,r=0
    for(let j=0;j<size&&i+j<len;j++){
     const t=j/size,u=1-t
     p+=soften*(rnd()-.5-p)
     q+=soften*(p-q)
     r+=body*(q-r)
     out[i+j]+=amp*10*t*u*u*u*u*(q-r)
    }
   }
  }
  // Crossfade a tail into the beginning at constant power, preserving a
  // continuous waveform at the sample where the Web Audio loop wraps.
  for(let j=0;j<fade;j++){
   const u=j/(fade-1),theta=Math.PI*.5*u*u*(3-2*u)
   out[j]=out[n+j]*Math.cos(theta)+out[j]*wave(theta)
  }
  return out.subarray(0,n)
 }
 const l=layer(false),r=layer(true),spread=sea?.64:rain?.6:pink?.5:.4
 let sum=0
 for(let i=0;i<n;i++){
  const mid=l[i],side=spread*r[i]
  sum+=mid*mid+side*side
  l[i]=mid+side;r[i]=mid-side
 }
 const gain=.042/Math.sqrt(sum/n)
 for(let i=0;i<n;i++){l[i]*=gain;r[i]*=gain}
 return [l,r]
}

// One 48 × 44 café seat. The same seed keeps its sitter's appearance when they switch tasks.
function drawMate(ctx,x,y,seed,activity,t=0){
 const ox=Math.round(x),oy=Math.round(y),empty=activity==='empty',book=activity==='book'
 const ink='#382038',wood='#99503f',edge='#693344',oak='#cd7142',sun='#ffb65a',gold='#ffda83',cream='#fff0c6'
 const r=(i,j,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(ox+i,oy+j,w,h)}
 const v=seed>>>0,frame=Math.floor(t*6)+v%153
 // Stable, independent palette choices even for consecutive desk numbers.
 let z=(Math.imul(v+143,2654435761)>>>0)
 const pick=a=>{z=(Math.imul(z,1664525)+1013904223)>>>0;return a[(z>>>8)%a.length]}
 const [cloth,shade,trim]=pick([
  ['#398d92','#345167','#8ddbaa'],['#eb6957','#9f3f4f','#ffac69'],
  ['#8d72bf','#55457e','#d3afeb'],['#4887cd','#385288','#8ad9ec'],
  ['#e69439','#a95642','#ffdf73'],['#95af54','#46654e','#ddeb8e'],
  ['#d96891','#98446c','#ffacc0']])
 const [skin,warm,blush]=pick([
  ['#ffe0a4','#e69163','#f28b75'],['#fac387','#c86953','#ef775a'],
  ['#ca7950','#8e4541','#d34f50'],['#a75d42','#77383c','#cd514d'],
  ['#ffdcaf','#e59871','#ff907e']])
 const [hair,dark,glow]=pick([
  ['#653344','#462339','#ab5251'],['#b14637','#732d3e','#ff9154'],
  ['#433351','#302239','#735478'],['#ea9c46','#a4503a','#ffdc7f'],
  ['#663f72','#452752','#b86c91'],['#783b31','#4b2532','#bc6740']])
 const cut=pick([0,1,2,3,4]),specs=pick([0,0,0,1]),plant=pick([0,1,0])
 const flip=pick([0,1]),smile=pick([0,1,1])
 const p=(i,j,w,h,c)=>r(flip?48-i-w:i,j,w,h,c)
 const tick=frame%24,blink=frame%31===2
 // A soft stepped shadow, chair legs and the three rails of a bentwood back.
 r(7,38,34,5,'#682b463b');r(2,39,5,3,'#682b463b');r(41,39,5,3,'#682b463b')
 p(8,16,23,3,ink);p(7,17,25,3,ink);p(8,17,23,2,oak);p(9,17,18,1,sun)
 for(const i of [7,14,21,28]){
  p(i,19,4,i===7||i===28?19:12,ink);p(i+1,19,2,i===7||i===28?18:11,wood);p(i+1,19,1,10,oak)
 }
 p(6,30,27,5,ink);p(7,31,25,3,wood);p(8,31,23,1,sun)
 if(!empty){
  for(const i of [14,23]){
   p(i,31,6,9,ink);p(i+1,34,4,4,'#4f4162');p(i+1,36,4,2,cream)
   p(i,38,8,3,ink);p(i+1,38,5,2,shade);p(i+4,38,3,2,cloth);p(i+1,39,2,1,trim);p(i+1,40,6,1,gold)
  }
  // Sleeves, striped pullover and a tiny scarf.
  p(12,21,17,10,ink);p(10,23,21,8,ink);p(11,24,19,6,shade)
  p(13,22,15,6,cloth);p(15,25,13,1,trim);p(17,21,10,2,shade);p(18,22,8,1,trim)
  const bob=book?(tick>=19?1:0):frame%16<4?1:0
  const a=(i,j,w,h,c)=>p(i,j+bob,w,h,c)
  // Bun or a high side ponytail behind the headphones.
  if(cut===1||cut===4){
   const u=cut===1?4:7,b=cut===1?8:2
   a(u+2,b,6,8,ink);a(u,b+2,10,4,ink);a(u+1,b+1,8,6,dark)
   a(u+2,b+1,6,4,hair);a(u+2,b+2,3,1,glow);a(u+6,b+4,3,2,trim)
   if(cut===1){a(4,13,5,8,ink);a(5,13,3,7,dark);a(5,15,1,4,hair);a(3,19,3,2,ink)}
  }
  if(cut===3){a(10,13,22,10,ink);a(11,15,20,7,dark);a(11,19,2,4,hair)}
  // Curved crown, nape and side locks.
  a(14,4,13,17,ink);a(11,6,18,14,ink);a(10,8,21,10,ink)
  a(12,7,17,12,dark);a(11,9,19,8,dark)
  a(15,5,11,6,hair);a(12,7,16,6,hair);a(11,9,19,3,hair)
  a(15,6,5,1,glow);a(13,7,3,1,glow);a(21,6,2,1,glow)
  // Face, nose and cheeks, turned a few pixels toward the desk.
  a(17,10,13,11,ink);a(19,19,9,3,ink)
  a(16,11,14,7,warm);a(17,12,12,8,warm);a(19,19,8,2,warm)
  a(18,12,12,6,skin);a(19,13,10,6,skin);a(20,18,7,2,skin)
  a(17,17,3,1,blush);a(28,17,2,1,blush)
  // Asymmetric fringe and hair clips.
  if(cut===0||cut===3){
   a(15,9,4,5,dark);a(18,9,5,3,dark);a(21,10,2,3,dark);a(24,9,3,3,dark);a(28,10,2,3,dark)
   a(16,9,2,4,hair);a(18,9,4,2,hair);a(24,9,2,2,hair)
   a(15,9,4,1,trim);a(16,8,2,3,gold)
  }else if(cut===2){
   for(const [i,j] of [[10,7],[14,5],[18,6],[22,5],[26,7],[28,9],[16,9],[21,8]]){
    a(i,j+1,5,3,dark);a(i+1,j,3,5,dark);a(i+1,j+1,3,2,hair);a(i+1,j+1,2,1,glow)
   }
  }else{
   a(15,9,9,3,dark);a(16,12,4,1,dark);a(18,9,8,2,hair)
   a(27,9,3,4,dark);a(27,9,2,2,hair);a(16,10,4,1,glow)
  }
  for(const i of [20,26]){
   if(specs){
    a(i-2,13,5,1,ink);a(i-2,17,5,1,ink);a(i-2,14,1,3,ink);a(i+2,14,1,3,ink)
   }
   if(blink)a(i,16,2,1,ink)
   else{a(i,14,2,3,ink);a(i,14,1,1,'#fffaf0')}
  }
  if(specs){a(22,14,3,1,ink);a(15,13,4,1,ink)}
  if(smile){a(22,18,1,1,ink);a(23,19,2,1,ink);a(25,18,1,1,ink)}
  else a(23,18,2,1,ink)
  // Leather headband, speaker cushions and glint.
  a(15,3,10,2,ink);a(12,4,4,2,ink);a(10,6,3,3,ink);a(9,8,2,5,ink)
  a(14,4,10,1,trim);a(12,5,3,1,cloth);a(11,6,1,3,cloth);a(25,4,2,1,ink)
  a(9,11,6,9,ink);a(8,12,8,7,ink);a(9,12,5,6,shade);a(9,13,4,5,cloth)
  a(10,12,3,1,trim);a(9,13,1,3,trim);a(11,14,2,2,cream);a(14,13,1,4,dark)
 }
 // Top bevel, wood grain, two legs, gilded apron.
 for(const i of [5,39]){
  r(i,32,4,10,ink);r(i+1,34,2,7,wood);r(i+1,35,1,5,oak);r(i+1,40,2,1,edge)
 }
 r(5,25,38,9,ink);r(3,27,42,6,ink);r(2,29,44,3,ink)
 r(6,26,36,4,oak);r(4,28,40,3,sun);r(3,29,42,2,sun)
 r(7,26,27,1,sun);r(4,31,40,1,wood);r(6,32,36,1,edge);r(3,30,42,1,gold)
 r(6,28,5,1,oak);r(24,29,7,1,oak);r(34,27,6,1,wood)
 r(7,31,1,1,sun);r(40,31,1,1,sun)
 if(empty)return
 const tap=book?+(frame%29===1):+(frame%3===1)
 p(10,24+tap,7,4,ink);p(11,24+tap,5,3,cloth);p(12,24+tap,3,1,trim)
 p(14,25+tap,5,3,ink);p(14,25+tap,4,2,skin)
 p(29,24,4,4,ink);p(29,24,3,3,cloth)
 if(book){
  // Bent paper on a cloth binding with a ribbon.
  p(15,26,18,5,ink);p(16,25,16,5,shade);p(16,24,7,5,ink);p(25,24,7,5,ink)
  p(16,25,7,4,cream);p(25,25,7,4,cream);p(23,26,2,4,gold)
  for(const i of [17,26]){p(i,26,5,1,'#ba8059');p(i,28,3,1,'#dbab76')}
  p(24,29,1,3,'#d74844')
  if(frame%29<3){p(26,23,2,5,gold);p(25,24,2,5,cream)}
 }else{
  p(16,28,19,2,ink);p(17,28,16,1,'#a991a3')
  p(19,21,15,8,ink);p(20,20,13,2,ink);p(20,21,13,7,'#91647b')
  p(20,21,12,6,'#e4b7a6');p(21,21,11,1,cream);p(20,22,1,5,'#ffe0ac')
  p(25,23,1,1,shade);p(27,23,1,1,shade);p(25,24,3,1,cloth);p(26,25,1,1,shade)
 }
 // A potted succulent or steaming mug on the far side.
 p(35,28,7,1,oak)
 if(plant){
  p(36,24,6,4,ink);p(37,25,4,2,'#cc5540');p(37,25,1,2,'#ff9751')
  p(35,23,8,2,ink);p(36,23,6,1,'#ffbb6f')
  p(37,19,3,4,'#365449');p(38,19,1,3,'#9cca5a');p(35,21,3,2,'#639955')
  p(40,20,2,3,'#34795c');p(41,20,2,1,'#bcda6a')
 }else{
  p(40,24,3,3,ink);p(41,25,1,1,gold);p(35,23,6,5,ink);p(36,24,4,3,cream)
  p(36,23,4,1,cream);p(36,24,4,1,wood);p(39,25,1,2,'#df9d6a')
  const steam=Math.floor(frame/4)%4
  p(37,21-steam,1,2,'#fff6d6bc');p(38,19-steam,1,2,'#fff6d69c')
 }
}

// A 60 px reading-room wall. All scenery is painted in the same integer pixel grid as the desks.
function drawWall(ctx,w){
 const r=(x,y,a,b,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,a,b)}
 const mid=w>>1,side=Math.round(w*.213),l=side+4,h=mid-l,R=w-l
 const ink='#382038',plum='#52263d',edge='#743343',wood='#a84d3e',oak='#d87346',honey='#ffaf5a',gold='#ffdc88',milk='#fff0ba'
 let seed=4384
 const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed>>>8)%n}
 const dot=(cx,cy,k,c)=>{
  for(let dy=-k;dy<=k;dy++){
   const a=Math.round(Math.sqrt(k*k-dy*dy))
   r(cx-a,cy+dy,2*a+1,1,c)
  }
 }
 // Chestnut wainscot, recessed panels, low afternoon light.
 r(0,0,w,60,edge);r(0,46,w,12,wood)
 for(let i=0;i<w-12;i+=12){
  r(i,50,1,8,edge);r(i+1,50,1,8,oak);r(i+4,53,1,2,'#b85c40')
 }
 r(0,57,w,1,oak);r(0,58,w,2,plum)
 // The bay, from the far hills to the water below the sill.
 r(l-4,0,2*h+8,51,ink)
 for(const [y,height,c] of [[2,5,'#c4709a'],[7,4,'#db7e9b'],[11,5,'#ed8d96'],[16,4,'#ff9a90'],[20,5,'#ffaf89'],[25,5,'#ffc084'],[30,5,'#ffcd90'],[35,3,'#ee8990'],[38,3,'#da758c'],[41,6,'#ab6085']])r(l,y,2*h,height,c)
 const sx=mid-Math.round(h*.28)
 dot(sx,22,15,'#ffbf794a');dot(sx,22,11,'#ffce7375');dot(sx,22,8,'#ffe376ac')
 dot(sx,22,6,'#fff2a7');dot(sx,22,5,'#fffac9')
 for(const [x,y,a] of [[l+4,17,18],[sx-22,25,11],[mid+2,14,14],[R-23,9,15],[l+14,10,9],[mid+10,20,7]]){
  r(x,y,a,1,'#ffe39a');r(x+3,y-1,a-5,1,'#ffc689');r(x+6,y-2,Math.min(4,a-5),1,'#ffdd9e')
  r(x+2,y+1,4,1,'#ffbd87')
 }
 for(const [x,y] of [[sx+7,12],[sx+13,9],[sx-11,14]]){
  r(x,y,2,1,'#984064');r(x+2,y+1,1,1,'#984064');r(x+3,y,2,1,'#984064')
 }
 for(let i=0;i<2*h;i++){
  const shore=1-Math.sin(Math.PI*i/(2*h))
  const ridge=Math.max(0,Math.round(1+shore*9+1.45*Math.sin(i*.18)+.8*Math.sin(i*.4)))
  if(ridge)r(l+i,35-ridge,1,ridge,'#c37091')
  const front=Math.max(0,Math.round(shore*8+1.4*Math.cos(i*.23)))
  if(front)r(l+i,36-front,1,front,'#92547f')
  if(front>3)r(l+i,38-front,1,front-2,'#71406c')
 }
 for(let i=0;i<h;i++){
  r(l+rand(2*h-6),36+rand(9),1+rand(6),1,['#feac8f','#f38b88','#ffc988','#aa628c'][i%4])
 }
 for(let j=0;j<10;j++){
  const k=3+rand(4)
  r(sx-k+rand(4)-2,35+j,2*k,1,j<4?'#ffd482':'#ffb879')
  r(sx+rand(7)-5,35+j,1+rand(6),1,'#fff1a4')
 }
 // Twin bridge towers, sagging main cables, vertical suspenders, sloping deck.
 const near=mid+Math.round(h*.47),far=mid-1,start=far-18
 const road=x=>34-Math.round((x-start)*7/(near+17-start))
 for(const [a,b,u,v,sag] of [[start,far,34,24,2],[far,near,24,12,8],[near,R-1,12,23,5]]){
  for(let i=a;i<b;i++){
   const f=(i-a)/(b-a),j=Math.round(u+(v-u)*f+sag*4*f*(1-f))
   if((i-a)%3===0&&road(i)>j)r(i,j,1,road(i)-j,'#c75860')
   r(i,j,1,1,'#ac3957')
  }
 }
 for(let i=start;i<R;i++){
  const j=road(i)
  r(i,j,1,1,'#ee674d');r(i,j+1,1,1,'#8e3756')
  if((i-start)%6===0)r(i,j,1,1,gold)
 }
 for(const [cx,y,b,thick] of [[far,23,2,1],[near,11,3,2]]){
  for(const i of [cx-b,cx+b]){
   r(i,y,thick,38-y,'#963348');r(i,y,1,36-y,thick===1?'#b84154':'#d74943');r(i,y,1,1,honey)
  }
  for(let j=y+1;j<35;j+=thick===1?4:6){
   r(cx-b+1,j,b*2-1,2,'#a03a51');r(cx-b+1,j,b*2-1,1,'#d64e43')
  }
  r(cx-b-1,37,2*b+thick+2,2,'#723f66')
 }
 // Sunlit window frame and sill.
 for(const i of [l-3,l+Math.round(h*.28),R-Math.round(h*.27)-2,R]){
  r(i,2,3,46,plum);r(i,2,1,46,wood);r(i+2,2,1,46,'#d46746')
 }
 r(l-3,3,2*h+6,1,wood);r(l-3,4,2*h+6,1,'#6a264177')
 r(l-4,46,2*h+8,5,ink);r(l-4,46,2*h+8,1,gold);r(l-3,47,2*h+6,1,oak)
 r(l-3,48,2*h+6,1,wood);r(l-2,51,2*h+4,1,'#81343d')
 // Bookcases with painted cloth spines, stacked volumes and brass catches.
 const spines=['#e5944b','#a3454c','#807397','#779279','#b75d52','#c98d62','#55858b','#d4a46a','#9d647b']
 for(const x of [0,w-side]){
  r(x,0,side,59,ink);r(x+1,3,side-2,55,wood)
  for(const i of [x+2,x+side-4]){r(i,4,1,53,oak);r(i+1,5,1,52,edge)}
  const inside=side-10
  for(let j=0;j<3;j++){
   const top=5+14*j,base=top+11
   r(x+5,top,inside,11,plum);r(x+5,top,inside,2,ink)
   for(let i=x+6;i<x+side-7;){
    const left=x+side-6-i
    if(left>=9&&rand(7)===1){
     const count=2+rand(2)
     for(let k=0;k<count;k++){
      const a=i+rand(2)
      r(a,base-2-k*2,8,2,spines[rand(9)]);r(a+1,base-1-k*2,6,1,'#edbb87')
     }
     i+=10
    }else{
     const a=Math.min(left,2+rand(3)),height=6+rand(5)
     r(i,base-height,a,height,spines[rand(9)]);r(i,base-height,1,height,'#ffd08a3b')
     if(a>2)r(i,base-height+2,a-1,1,'#ffda8aaf')
     if(rand(3)===0)r(i,base-2,a,1,edge)
     i+=a+(rand(4)===0?2:1)
    }
   }
   r(x+3,base,side-6,1,oak);r(x+5,base+1,inside,1,edge);r(x+4,base+2,inside+2,1,ink)
  }
  r(x+4,47,side-8,11,edge)
  for(const i of [x+5,x+(side>>1)+1]){
   const a=(side>>1)-6
   r(i,48,a,9,wood);r(i+1,49,a-2,7,edge);r(i+1,50,a-3,6,'#913e39')
   r(i+2,49,a-4,1,oak)
  }
  for(const i of [x+(side>>1)-4,x+(side>>1)+2]){r(i,51,2,2,ink);r(i,51,2,1,honey)}
 }
 r(0,0,w,3,plum);r(0,2,w,1,oak)
 // Trailing ivy, pendant lanterns and reflected lamplight.
 for(const i of [3,side-8,w-side+4,w-11]){
  for(let j=0;j<3;j++){
   const length=4+rand(9),x=i+3*j
   r(x,0,1,length,'#345048')
   for(let k=1;k<length;k+=3){
    const z=x+(k%2?-1:0)
    r(z,k,2,2,'#487655');r(z,k,2,1,'#91a452')
   }
  }
 }
 for(const i of [l+7,R-8]){
  dot(i,16,10,'#ffd46c24');dot(i,16,7,'#ffdc622f')
  r(i,0,1,12,ink);r(i-1,10,3,3,plum);r(i-3,12,7,2,ink);r(i-5,14,11,3,ink)
  r(i-2,12,5,3,wood);r(i-3,13,7,2,oak);r(i-4,14,9,1,honey);r(i-4,16,9,1,gold)
  r(i-2,17,5,1,honey);r(i-1,17,3,2,milk)
 }
 // Copper planter by the warm glass.
 const pot=R-9
 r(pot-3,40,7,6,ink);r(pot-4,40,9,2,plum);r(pot-3,40,7,1,honey)
 r(pot-2,42,5,3,wood);r(pot-2,42,2,3,oak);r(pot,33,1,7,'#426043')
 for(const [i,j] of [[-4,35],[1,33],[1,37],[-5,32],[-2,30]]){
  r(pot+i,j+1,4,2,'#315450');r(pot+i+1,j,2,4,'#4e825f');r(pot+i,j,2,1,'#c2c863')
 }
 // Ginger cat naps on the sill, curled tail under chin.
 const cat=l+Math.round(h*.28)+5
 r(cat+1,45,18,1,plum);r(cat+2,40,14,5,plum);r(cat+4,39,8,2,plum)
 r(cat+3,41,11,4,'#dc653e');r(cat+4,40,8,3,'#f4974a');r(cat+5,40,5,1,honey)
 for(const i of [5,8])r(cat+i,40,1,2,'#b9473e')
 r(cat+11,39,7,6,plum);r(cat+11,37,2,3,plum);r(cat+16,37,2,3,plum)
 r(cat+12,39,5,5,honey);r(cat+11,41,7,3,'#ffae5c')
 r(cat+11,42,2,1,ink);r(cat+16,42,2,1,ink);r(cat+14,43,1,1,edge)
 r(cat+3,44,10,1,gold);r(cat+1,43,4,2,'#e8723d');r(cat+12,44,5,1,milk)
}

function drawFloor(ctx,w,row,last){
 const r=(x,y,width,height,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,width,height)}
 let seed=(row+3)*7031
 const rand=m=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed/4294967296*m)}
 const honey=['#d48259','#cf7958','#da875d','#d2845e','#c97356']
 const h=48
 r(0,0,w,h,'#a9584d')
 for(let y=0;y<h;y+=8){
  for(let x=-rand(40);x<w;){
   const size=41+rand(24)
   r(x,y,size-1,7,honey[rand(honey.length)])
   r(x,y,size-1,1,'#e99a66')
   for(let i=0;i<5;i++)r(x+rand(size-13),y+1+rand(5),2+rand(10),1,i%2?'#a355432e':'#ffe08938')
   r(x+1,y+2,1,1,'#9c52477d');r(x+size-3,y+5,1,1,'#9c52477d')
   x+=size
  }
 }
 // Amber light from the window falls across successive rows of floorboards.
 for(let y=0;y<h;y++){
  const depth=row*h+y,dx=Math.floor(depth*.56),a=Math.max(0,.32-depth*.0022)
  if(a>0){
   const span=Math.floor(w*.135)
   for(let j=-2;j<2;j++)r(w/2+span*j-dx+1,y,span-3,1,'rgba(255,224,131,'+a+')')
  }
 }
 if(row===0){r(0,0,w,5,'#7e37444a');r(0,0,w,2,'#7936486e')}
 for(let x=0;x<5;x++){r(x,0,1,h,'#58243e23');r(w-x-1,0,1,h,'#58243e23')}
 // Ferns and terracotta pots frame the open aisles.
 function fern(x,y,flip){
  const p=(a,b,c,d,col)=>r(x+(flip?1-a-c:a),y+b,c,d,col)
  const ink='#4f3040',leaf='#426350',lit='#80a454'
  p(-7,0,15,2,'#7834466e')
  p(-4,-7,9,8,ink);p(-3,-5,7,5,'#ab4a3e');p(-2,-4,3,4,'#de7651')
  p(-5,-8,11,4,ink);p(-4,-7,9,2,'#f8884d');p(-3,-7,5,1,'#ffd375')
  p(0,-20,1,13,ink)
  for(const [a,b,f] of [[0,-24,1],[-4,-20,-1],[4,-17,1],[-5,-15,-1],[3,-12,1],[-2,-11,-1]]){
   p(a-2,b,5,6,ink);p(a-3,b+1,7,4,ink);p(a-2,b+1,5,3,leaf);p(a-1,b+4,3,2,leaf)
   p(a-1,b,3,2,lit);p(a-f,b,2,1,'#c0c963');p(a-1,b+3,2,1,'#598352')
  }
 }
 if(row%2===0)fern(9,34,false)
 if(row%2===1||row===0)fern(w-10,29,true)
 if(last){r(0,46,w,1,'#b15d47');r(0,47,w,1,'#823f42')}
}

// Keep an independent, anonymous arrival order for each responsive layout.
// One live room owns one makeSeating() instance. No IDs or seats leave the page.
function makeSeating(){
 const layouts=new Map()
 return function seat(online,readers,cols,seed,ownBook,buddy){
  const n=Number.isSafeInteger(online)&&online>0?Math.min(online,100000):0
  let state=layouts.get(cols)
  if(!state||n&&state.seed!==String(seed??'')){
   const key=String(seed??'')
   let h=2166136261
   for(const c of key)h=Math.imul(h^c.charCodeAt(0),16777619)
   const random=()=>{
    h=(Math.imul(h,1664525)+1013904223)>>>0
    return h/4294967296
   }
   state={seed:key,random,order:[],free:[],books:[],capacity:0}
   layouts.set(cols,state)
  }
  const {random,order:arrivals,free,books}=state
  let order=arrivals
  const expand=()=>{
   const end=state.capacity+4*cols
   while(state.capacity<end)free.push(state.capacity++)
  }
  if(!state.capacity)expand()
  // Draw without replacement. The first guest is always you. Keep the queue
  // on departures or a lost connection so returning counts restore that prefix.
  while(order.length<n){
   const k=Math.floor(random()*free.length)
   order.push(free[k])
   free[k]=free[free.length-1]
   free.pop()
   books.push(random()<.5)
   if(order.length*5>=state.capacity*4)expand()
  }
  const seats=new Array(state.capacity).fill('empty')
  const rows=state.capacity/cols
  if(!n)return {rows,seats,you:-1,order:[]}
  const paired=!!seed&&n>1&&cols>1&&typeof buddy?.book==='boolean'
  if(paired){
   order=arrivals.slice(0,n)
   const neighbor=order[0]+(order[0]%cols===cols-1?-1:1)
   const swap=order.indexOf(neighbor)
   if(swap>0)order[swap]=order[1]
   order[1]=neighbor
  }
  const valid=Number.isSafeInteger(readers)&&readers>=0&&readers<=online
  const total=n===online?readers:Math.round(readers*n/online)
  let count=0
  for(let j=0;j<n;j++){
   const book=j===0&&typeof ownBook==='boolean'?ownBook:j===1&&paired?buddy.book:books[j]
   seats[order[j]]=book?'book':'laptop'
   if(book)count++
  }
  // Match the live aggregate from the back of the queue, preserving your
  // activity unless it conflicts with an all-books or all-laptops room.
  if(valid&&total!==count){
   const from=count>total?'book':'laptop',to=count>total?'laptop':'book'
   let delta=Math.abs(count-total)
   for(let j=n-1;j>=0&&delta;j--){
    const i=order[j]
    if(seats[i]===from){seats[i]=to;delta--}
   }
  }
  const layout={rows,seats,you:order[0],order:order.slice(0,n)}
  if(paired){layout.friend=order[1];layout.friendVoice=buddy.speaker}
  return layout
 }
}
// Preferences persist. The countdown can survive a reload of this tab only.
function setupPomodoro(onChange){
 const byId=id=>document.getElementById(id)
 const play=byId('pomoPlay'),reset=byId('pomoRestart')
 const work=byId('pomoWork'),rest=byId('pomoBreak')
 const time=byId('pomoTime'),hint=byId('pomoHint'),bar=byId('pomoProgress')
 const edit=byId('editDuration'),dialog=byId('durationDialog'),form=byId('durationForm')
 const input=byId('minutes'),cancel=byId('durationCancel'),title=byId('durationTitle'),error=byId('durationError')
 const key=m=>'tibo-time.pomodoro.'+m+'.v1'
 function parse(value){
  const text=String(value??'').trim()
  return /^\d{1,3}$/.test(text)&&+text>=1&&+text<=180?+text:null
 }
 function load(m,fallback){
  try{return parse(localStorage.getItem(key(m)))??fallback}catch{return fallback}
 }
 const invited=typeof teaSource!=='undefined'&&location.hash==='#tea'&&teaSource.minutes
 const durations={work:invited||load('work',25),break:load('break',5)}
 let freshInvite=!!invited
 const two=n=>String(n).padStart(2,'0')
 let mode='work',left=durations.work*60000,deadline=null,wake=null,paused=false,editing=null
 const field=byId('pomoCustom'),notice=byId('timerNotice'),nextButton=byId('pomoNext'),dismissButton=byId('pomoDismiss')
 const originalTitle=document.title
 const indicator=byId('timerChoice')
 const seen=typeof teaNewFeature==='function'?teaNewFeature('timer-presets-v1',indicator,field?.parentElement):null
 if(seen)indicator?.addEventListener?.('click',seen)
 let announced=false,draft=false,invalid=false
 function hideNotice(){
  if(notice)notice.hidden=true
  if(announced&&document.title==='Time’s up! · Tibo Time')document.title=originalTitle
 }
 function completion(done){
  if(!done){
   if(announced)hideNotice()
   announced=false
   return
  }
  if(announced||!notice)return
  announced=true
  const next=mode==='work'?'break':'work'
  byId('timerSummary').textContent=durations[mode]+' min '+(mode==='work'?'focus':'break')+' complete'
  nextButton.textContent='Start '+durations[next]+'m '+(next==='work'?'focus':'break')
  notice.hidden=false
  document.title='Time’s up! · Tibo Time'
 }
 if(dismissButton)dismissButton.onclick=hideNotice
 if(nextButton)nextButton.onclick=()=>{
  if(left!==0||deadline!==null)return
  if(byId('timerPanel')?.getAttribute?.('aria-hidden')==='true')byId('timerChoice')?.click?.()
  play.onclick()
 }
 // Two overlapping ceramic notes. The audio clock can reach the deadline even when
 // the browser throttles JS callbacks in a background tab.
 const chimeOption=byId('timerChime'),tryChime=byId('tryChime')
 const soundPref='tibo-time.timer-chime.v1'
 let chimeOn=true,alarm=null,audio=null,previewStop=null
 try{chimeOn=localStorage.getItem(soundPref)!=='off'}catch{}
 // Keep the timer on the same output as the room. Never fall back to the
 // default speaker if explicit output selection fails or is in progress.
 let held=false,sink='',routing=null,armRev=0,previewRev=0
 const taps=new Set()
 function context(){
  if(held)return null
  const AC=window.AudioContext||window.webkitAudioContext
  if(!AC)return null
  if(!audio||audio.state==='closed'){
   audio=new AC()
   const ctx=audio
   ctx.addEventListener?.('statechange',()=>{
    if(audio!==ctx||held||ctx.state!=='running'||!alarm||deadline===null)return
    // When an audio device slept, reconcile against the wall clock.
    if(deadline<=Date.now())refresh()
    else if(Math.abs(alarm.at-ctx.currentTime-(deadline-Date.now())/1000)>.25)arm()
   })
  }
  if(audio.state!=='running')audio.resume()?.catch(()=>{})
  return audio
 }
 function withOutput(ready,unavailable=()=>{}){
  try{
   const ctx=context()
   if(!ctx){unavailable();return}
   if(!sink||(ctx.sinkId===sink&&!routing)){ready(ctx);return}
   if(!ctx.setSinkId){unavailable();return}
   if(!routing||routing.ctx!==ctx){
    const pending={ctx,promise:Promise.resolve(ctx.setSinkId(sink))}
    routing=pending
    const done=()=>{if(routing===pending)routing=null}
    pending.promise.then(done,done)
   }
   routing.promise.then(()=>{
    if(audio!==ctx||held)return
    if(ctx.sinkId!==undefined&&ctx.sinkId!==sink){unavailable();return}
    ready(ctx)
   }).catch(()=>{if(audio===ctx&&!held)unavailable()})
  }catch{unavailable()}
 }
 function tap(ctx,at){
  const mix=ctx.createGain()
  mix.connect(ctx.destination)
  const parts=[]
  function stop(){
   if(!taps.delete(stop))return
   mix.disconnect()
   for(const o of parts){try{o.stop()}catch{}}
  }
  taps.add(stop)
  for(const [hz,level,decay,offset] of [[659,.097,2.1,0],[1321,.019,1.1,0],[881,.104,2.5,.46],[1764,.016,1.15,.46]]){
   const start=at+offset
   const o=ctx.createOscillator(),v=ctx.createGain()
   o.type='sine';o.frequency.value=hz
   v.gain.setValueAtTime(0,start)
   v.gain.linearRampToValueAtTime(level,start+.028)
   v.gain.exponentialRampToValueAtTime(.00001,start+decay)
   o.connect(v);v.connect(mix);o.start(start);o.stop(start+decay+.015)
   parts.push(o)
  }
  let active=parts.length
  for(const part of parts)part.onended=()=>{if(!--active&&taps.delete(stop))mix.disconnect()}
  return stop
 }
 function disarm(){
  armRev++
  const pending=alarm;alarm=null
  try{pending?.stop()}catch{}
 }
 function arm(){
  disarm()
  if(!chimeOn||held||deadline===null||deadline<=Date.now())return
  const rev=armRev
  withOutput(ctx=>{
   if(rev!==armRev||deadline===null||deadline<=Date.now()||!chimeOn)return
   const at=ctx.currentTime+Math.max(.01,(deadline-Date.now())/1000)
   alarm={ctx,at,stop:tap(ctx,at)}
  })
 }
 function finishSound(){
  const due=alarm
  // Held or unresolved output at zero is a visual-only completion.
  if(!due||held){disarm();return}
  if(due.ctx.state==='running'&&due.ctx.currentTime>=due.at-.12){alarm=null;return}
  disarm()
  if(chimeOn&&Date.now()-deadline<30000)try{
   const ctx=context()
   if(ctx&&ctx===due.ctx&&(!sink||sink===ctx.sinkId)){
    const stop=tap(ctx,ctx.currentTime+.025)
    setTimeout(stop,3500)
   }
  }catch{}
 }
 function silence(){
  disarm()
  previewRev++
  previewStop=null
  // Includes ringing tails and previews even after the deadline passed.
  for(const stop of taps)stop()
 }
 window.addEventListener?.('tea-output-route',e=>{
  const next=e.detail
  if(typeof next?.held!=='boolean'||typeof next.sink!=='string')return
  if(held===next.held&&sink===next.sink)return
  silence()
  held=next.held;sink=next.sink
  const old=audio
  audio=routing=null
  try{old?.close?.()?.catch?.(()=>{})}catch{}
  if(!held&&deadline!==null&&deadline>Date.now())arm()
 })
 if(tryChime)tryChime.onclick=()=>{
  previewStop?.()
  const rev=++previewRev
  if(held){error.textContent='Reconnect your audio output to preview.';return}
  if(input.getAttribute?.('aria-invalid')!=='true')error.textContent=''
  withOutput(ctx=>{
   if(rev===previewRev)previewStop=tap(ctx,ctx.currentTime+.025)
  },()=>{if(rev===previewRev)error.textContent='Sound is unavailable on this output.'})
 }
 const remaining=now=>Math.max(0,Math.min(durations[mode]*60000,deadline-now))
 function refresh(){
  clearTimeout(wake)
  wake=null
  const minutes=durations[mode]
  if(deadline!==null){
   left=remaining(Date.now())
   if(!left){finishSound();deadline=null}
  }
  const seconds=Math.ceil(left/1000),running=deadline!==null,done=left===0
  const digits=two(Math.floor(seconds/60))+':'+two(seconds%60)
  const action=draft&&!invalid&&field.value.trim()?'Start':done?(mode==='work'?'Start break':'Start work'):running?'Pause':paused?'Resume':'Start'
  const note=invalid?'Enter 1–180 whole minutes.':draft?'Press Enter or tap away to set minutes.':freshInvite&&mode==='work'?'Start when you’re ready.':done?(mode==='work'?'Work session complete.':'Break complete.'):''
  if(time.textContent!==digits)time.textContent=digits
  if(hint.textContent!==note)hint.textContent=note
  if(play.textContent!==action)play.textContent=action
  play.setAttribute('aria-label',action)
  const preset=minutes===(mode==='work'?25:5)
  work.setAttribute('aria-pressed',String(mode==='work'&&preset))
  rest.setAttribute('aria-pressed',String(mode==='break'&&preset))
  if(field){
   field.setAttribute('aria-label','Custom '+(mode==='work'?'focus':'break')+' minutes, 1 to 180')
   if(!draft&&document.activeElement!==field)field.value=preset?'':String(minutes)
  }
  completion(done)
  edit.setAttribute('aria-label',digits+' · Edit '+mode+' duration')
  if(bar)bar.style.transform='scaleX('+(1-left/(minutes*60000))+')'
  // While hidden, a single callback settles the completed session.
  if(running)wake=setTimeout(refresh,document.hidden?left:(left-1)%1000+1)
  try{
   globalThis.TiboLog?.step(mode,deadline)
   if(typeof teaInviteMinutes!=='undefined')teaInviteMinutes=durations.work
   if(typeof teaJournal!=='undefined')teaJournal?.sync(mode,deadline,done,durations.work)
  }catch{}
  if(typeof siteUsage!=='undefined')siteUsage?.timer(mode,deadline)
  onChange?.({digits,action,mode,running,done,minutes})
 }
 function dismiss(){
  editing=null
  if(dialog.open)dialog.close()
 }
 function choose(next){
  draft=invalid=false
  field?.setAttribute('aria-invalid','false')
  disarm()
  dismiss()
  mode=next
  left=durations[mode]*60000
  deadline=null
  paused=false
  refresh()
 }
 play.onclick=()=>{
  seen?.()
  if(invalid&&deadline===null){field?.focus();return}
  const now=Date.now()
  if(deadline!==null){
   // If a delayed Pause lands after zero, never start the next session.
   left=remaining(now)
   if(left)disarm();else finishSound()
   deadline=null
   paused=left>0
   try{globalThis.TiboLog?.step(mode,null,now)}catch{}
  }else{
   if(!left){
    dismiss()
    mode=mode==='work'?'break':'work'
    left=durations[mode]*60000
   }
   paused=false
   deadline=now+left
   freshInvite=false
   try{globalThis.TiboLog?.step(mode,deadline,now)}catch{}
   arm()
  }
  refresh()
 }
 reset.setAttribute('aria-label','Reset timer')
 reset.onclick=()=>choose(mode)
 // Presets are absolute, including repeated taps while paused or running.
 function setMinutes(next,value){
  seen?.()
  freshInvite=false
  durations[next]=value
  try{localStorage.setItem(key(next),String(value))}catch{}
  choose(next)
 }
 work.onclick=()=>setMinutes('work',25)
 rest.onclick=()=>setMinutes('break',5)
 if(field){
  const abandon=()=>{
   draft=invalid=false
   field.setAttribute('aria-invalid','false')
   field.value=durations[mode]===(mode==='work'?25:5)?'':String(durations[mode])
   refresh()
  }
  const commit=e=>{
   if(!draft)return true
   if(!field.value.trim()){abandon();return true}
   const n=parse(field.value)
   invalid=n===null
   field.setAttribute('aria-invalid',String(invalid))
   if(invalid){refresh();return false}
   if(e?.isTrusted&&typeof siteUsage!=='undefined')siteUsage?.timerSave()
   setMinutes(mode,n)
   field.value=n===(mode==='work'?25:5)?'':String(n)
   return true
  }
  field.onfocus=()=>{seen?.();field.select?.()}
  field.oninput=()=>{
   draft=true
   invalid=!!field.value.trim()&&parse(field.value)===null
   field.setAttribute('aria-invalid',String(invalid))
   refresh()
  }
  field.onkeydown=e=>{
   if(e.key==='Escape'){
    e.stopPropagation();e.preventDefault()
    abandon();field.blur()
   }else if(e.key==='Enter'){
    e.preventDefault()
    if(commit(e))field.blur()
   }
  }
  field.onblur=e=>{
   if([work,rest,reset,edit,nextButton].includes(e.relatedTarget))abandon()
   else commit(e)
  }
 }
 function clearError(){
  error.textContent=''
  input.setAttribute('aria-invalid','false')
 }
 edit.onclick=()=>{
  if(dialog.open)return
  editing=mode
  if(chimeOption)chimeOption.checked=chimeOn
  title.textContent=mode==='work'?'Work duration':'Break duration'
  input.value=String(durations[mode])
  clearError()
  dialog.showModal()
  input.focus()
  try{input.select?.()}catch{}
 }
 input.oninput=clearError
 form.noValidate=true
 form.onsubmit=e=>{
  e.preventDefault()
  if(!dialog.open||editing!==mode)return
  const value=parse(input.value)
  if(value===null){
   error.textContent='Enter a whole number from 1 to 180 minutes.'
   input.setAttribute('aria-invalid','true')
   input.focus()
   return
  }
  if(e.isTrusted&&typeof siteUsage!=='undefined')siteUsage?.timerSave()
  if(chimeOption&&chimeOption.checked!==chimeOn){
   chimeOn=chimeOption.checked
   try{localStorage.setItem(soundPref,chimeOn?'on':'off')}catch{}
   if(chimeOn&&deadline>Date.now())arm();else silence()
  }
  if(value===durations[mode]){dismiss();refresh();return}
  freshInvite=false
  durations[mode]=value
  try{localStorage.setItem(key(mode),String(value))}catch{}
  choose(mode)
 }
 cancel.onclick=dialog.oncancel=e=>{
  e?.preventDefault()
  dismiss()
  refresh()
 }
 // Native close can arrive after the dialog was already opened again.
 dialog.onclose=()=>{if(!dialog.open&&editing!==null){editing=null;refresh()}}
 dialog.onkeydown=e=>{if(e.key==='Escape')e.stopPropagation()}
 function returnToClock(){
  if(!document.hidden&&!held&&chimeOn&&deadline!==null&&audio?.state!=='running'){
   try{if(audio?.state==='closed')arm();else context()}catch{}
  }
  refresh()
 }
 document.addEventListener('visibilitychange',returnToClock)
 document.defaultView?.addEventListener('pageshow',returnToClock)
 // Never start a timer from a copied URL, a duplicate tab or a new visit.
 // The deadline drives the clock. Session storage never grants public time.
 const checkpoint=key('reload')
 window.addEventListener?.('pagehide',()=>{
  try{
   const store=window.sessionStorage
   if(!paused&&deadline===null){store.removeItem(checkpoint);return}
   store.setItem(checkpoint,JSON.stringify({
    at:Date.now(),mode,minutes:durations[mode],deadline,left,checkOutput:held||!!sink,
    visible:indicator?.getAttribute('aria-pressed')==='true',
    focus:document.body?.classList?.contains('focus')===true
   }))
  }catch{}
 })
 let restored=null
 try{
  const store=window.sessionStorage,raw=store.getItem(checkpoint)
  store.removeItem(checkpoint)
  if(raw&&window.performance?.getEntriesByType?.('navigation')?.[0]?.type==='reload'){
   const item=JSON.parse(raw),now=Date.now(),age=now-item.at
   const ms=item.minutes*60000,stopped=item.deadline===null
   const remain=stopped?item.left:item.deadline-item.at
   if(Number.isSafeInteger(item.at)&&age>=0&&age<=300000&&['work','break'].includes(item.mode)&&
    parse(item.minutes)===item.minutes&&Number.isSafeInteger(remain)&&remain>0&&remain<=ms&&
    (stopped||Number.isSafeInteger(item.deadline))){
    restored=item
    mode=item.mode;durations[mode]=item.minutes;freshInvite=false
    paused=stopped;deadline=item.deadline;left=remain
    held=item.checkOutput===true
    if(!stopped&&deadline>now)arm()
   }
  }
 }catch{}
 refresh()
 return {refresh,restored}
}

// The three top clock choices share a display area. Running a timer never
// mutates the personal Codex reset, the sync file, or the public poll.
function setupFocus(clock){
 const body=document.body,control=$('startFocus'),light=$('dayNight'),backdrop=$('scenery'),board=$('cafe')
 const pick=$('timerChoice'),panel=$('timerPanel'),choices=$('windowOptions')
 if(!control?.querySelector||!pick||!choices?.querySelectorAll||!panel)return null
 const buttons=[...choices.querySelectorAll('[data-window]')]
 let focused=false,manualTimer=false,day=false,scenery=false
 const eventChoice=$('eventChoice')
 let event=null,preferEvent=false
 const label=(node,text)=>{node.title=text;node.setAttribute('aria-label',text)}
 function expose(id,visible){
  const el=$(id)
  el.toggleAttribute('inert',!visible)
  el.setAttribute('aria-hidden',String(!visible))
 }
 function select(){
  const showing=manualTimer||focused
  const active=!!event&&preferEvent&&!showing
  if(eventChoice?.id==='eventChoice'){
   eventChoice.hidden=!event
   eventChoice.setAttribute('aria-pressed',String(active))
   $('eventPanel').hidden=!active
   $('regularPanel').hidden=active
   board.toggleAttribute('data-event',active)
   $('cafeTitle').textContent=active?'Tibo Time':'Tea Time'
  }
  board.classList.toggle('custom',showing)
  pick.setAttribute('aria-pressed',String(showing))
  const selected=clock?.selection?.()
  for(const b of buttons)b.setAttribute('aria-pressed',String(!showing&&!active&&b.dataset.window===selected))
  expose('regularPanel',!showing&&!active)
  expose('timerPanel',showing)
 }
 // A fresh timing post can take the top spot once. Never take it back
 // from someone who picked their own clock for this round.
 function presentEvent(model){
  if(eventChoice?.id!=='eventChoice')return
  const changed=model?.round!==event?.round
  if(model?.sixtySeven!==event?.sixtySeven)board.toggleAttribute('data-sixty-seven',!!model?.sixtySeven)
  if(model){
   if(model.digits!==event?.digits){
    $('eventDigits').innerHTML=pixels(model.digits)
    $('eventDigits').setAttribute('aria-label',model.digits)
   }
   if(model.label!==event?.label)$('eventLabel').textContent=model.label
   if(model.note!==event?.note)$('eventNote').textContent=model.note
   if(changed||event?.id!==model.id)$('eventInfo').href='https://x.com/thsottiaux/status/'+encodeURIComponent(model.id)
  }
  event=model
  if(changed){preferEvent=!!model;select()}
 }
 function show(on){
  if(focused===on)return
  const keep=manualTimer&&!matchMedia('(prefers-reduced-motion: reduce)').matches
  focused=on
  if(!on&&$('durationDialog').open)$('durationDialog').close()
  body.classList.toggle('focus',on)
  roomSpeech.focus(on)
  if(typeof teaJournal!=='undefined')teaJournal?.roomMode?.()
  control.setAttribute('aria-pressed',String(on))
  control.querySelector('span').textContent=on?'Exit focus':'Focus mode'
  control.title=on?'Exit focus':'Focus mode'
  for(const id of ['studyTools','focusBoard','deskBrand'])expose(id,on)
  for(const id of ['regularTools','normalCopy','normalBrand'])expose(id,!on)
  board.setAttribute('aria-labelledby',on?'deskBrand':'cafeTitle')
  select()
  if(keep)panel.animate?.([{opacity:.1},{opacity:1}],{duration:440,easing:'ease-out'})
  if(!on&&document.activeElement?.closest?.('[inert]'))control.focus({preventScroll:true})
 }
 control.onclick=()=>show(!focused)
 pick.onclick=()=>{manualTimer=true;select()}
 if(eventChoice)eventChoice.onclick=()=>{manualTimer=false;preferEvent=true;select()}
 for(const b of buttons)b.addEventListener('click',()=>{manualTimer=false;preferEvent=false;select()})
 $('focusEstimate').onclick=()=>{clock?.cycle?.();select()}
 light.onclick=()=>{
  day=!day;body.classList.toggle('day',day)
  label(light,day?'Dark mode':'Light mode')
 }
 backdrop.onclick=()=>{
  scenery=!scenery;body.classList.toggle('scenery',scenery)
  backdrop.setAttribute('aria-pressed',String(scenery))
  label(backdrop,scenery?'Hide classroom background':'Show classroom background')
 }
 document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||e.defaultPrevented||$('dailyDialog')?.open||!focused||$('dialog')?.open||$('durationDialog').open||e.target?.closest?.('#station'))return
  if(e.isTrusted&&typeof siteUsage!=='undefined')siteUsage?.exit()
  control.focus({preventScroll:true});show(false)
 })
 const timer=setupPomodoro(({running,mode,done})=>{
  panel.classList.toggle('resting',mode==='break')
  panel.classList.toggle('running',running)
  pick.classList.toggle('activeTimer',running)
  board.classList.toggle('finished',done)
 })
 if(timer?.restored?.visible)manualTimer=true
 select()
 if(timer?.restored?.focus)show(true)
 return {show,active:()=>focused,presentEvent}
}

// The floor and the original 48x44 characters occupy three canvases per row.
// A background crossfade does not move anyone or generate a new seat plan.
// The server supplies an ephemeral key only while a seat is speaking.
// Remember the guest's position in our own occupancy order, never their ID.
function makeSpeechLayer(floor,queue){
 const live=new Map(),slots=new Map(),seen=new Set(),muted=new Set()
 let cutoff=-Infinity,timer=0,dirty=false,lastLayout=null,lastWidth=0
 const quiet=()=>document.hidden||document.body?.classList?.contains?.('focus')
 function forget(key){
  live.get(key)?.node?.remove()
  live.delete(key)
  dirty=true
 }
 function schedule(){
  clearTimeout(timer)
  const now=Date.now()
  let next=Infinity
  for(const [key,item] of live){
   if(item.end<=now)forget(key)
   else next=Math.min(next,item.end)
  }
  if(live.size)timer=setTimeout(schedule,Math.max(1,next-now))
  if(dirty&&live.size)queue()
 }
 function clear(){
  cutoff=Date.now()
  clearTimeout(timer)
  for(const key of live.keys())forget(key)
 }
 function mute(name,on){
  if(!on){if(name)muted.delete(name);else muted.clear();return}
  muted.add(name)
  for(const [key,m] of live)if(m.name===name)forget(key)
  schedule()
 }
 function update(speech,serverNow){
  if(quiet()){clear();return}
  if(!Array.isArray(speech)||!Number.isSafeInteger(serverNow))return
  const now=Date.now()
  for(const m of speech){
   if(!Number.isSafeInteger(m?.id)||m.id<=0||!Number.isSafeInteger(m.at)||
      typeof m.name!=='string'||!m.name||m.name.length>64||typeof m.text!=='string'||!m.text||m.text.length>360||
      typeof m.speaker!=='string'||!m.speaker||m.speaker.length>128||typeof m.mine!=='boolean'||seen.has(m.id))continue
   seen.add(m.id)
   if(seen.size>128)seen.delete(seen.values().next().value)
   const age=serverNow-m.at
   if(age<0||age>=18000||now-age<cutoff||muted.has(m.name))continue
   const key=m.mine?'':m.speaker
   if(live.get(key)?.id>=m.id)continue
   forget(key)
   live.set(key,{id:m.id,text:m.text,name:m.name,end:now+Math.min(8000,18000-age)})
  }
  schedule()
 }
 function place(layout,cols,width,w,step){
  if(!live.size)return
  if(quiet()){clear();return}
  if(!dirty&&lastLayout===layout&&width===lastWidth)return
  dirty=false;lastLayout=layout;lastWidth=width
  const order=layout.order||[],now=Date.now(),reserved=new Map(),boxes=[]
  const matched=layout.friend!=null
  const occupied=i=>i>0&&(!matched||i!==1)&&i<order.length&&order[i]!==layout.you&&layout.seats[order[i]]!=='empty'
  for(const [key,slot] of slots){
   if(!occupied(slot.i)||slot.until<=now||key===layout.friendVoice)slots.delete(key)
   else reserved.set(slot.i,key)
  }
  // Newest speaks first when neighbors would otherwise overlap.
  for(const [key,m] of [...live].sort((a,b)=>b[1].id-a[1].id)){
   if(m.end<=now){forget(key);continue}
   const paired=matched&&key&&key===layout.friendVoice
   let i=paired?1:slots.get(key)?.i||0
   if(key&&!i){
    // Reuse a remembered slot only when no other occupied desk is free.
    let spare=0
    for(i=1;i<order.length;i++){
     if(!occupied(i))continue
     if(!reserved.has(i))break
     if(!spare&&!live.has(reserved.get(i)))spare=i
    }
    if(i===order.length&&spare){i=spare;slots.delete(reserved.get(i))}
   }
   const seat=key?order[i]:layout.you
   if(layout.you<0||order[0]!==layout.you||key&&!paired&&!occupied(i)||layout.seats[seat]==='empty'){
    m.node?.remove();m.node=null;continue
   }
   if(key&&!paired){slots.set(key,{i,until:m.end+52000});reserved.set(i,key)}
   let el=m.node
   if(!el){
    el=document.createElement('div')
    el.className='seatSpeech'+(key?'':' ownSpeech')
    const who=document.createElement('strong'),body=document.createElement('span')
    who.textContent=m.name;body.textContent=m.text;body.dir='auto'
    el.title=m.name+' · '+m.text
    el.append(who,body);floor.append(el);m.node=el
   }
   const x=Math.round(width*(42+52*(seat%cols))/w)
   const y=Math.round((Math.floor(seat/cols)+.05)*step)-(key&&!paired?9:30)
   el.hidden=false
   el.style.maxWidth=Math.min(220,Math.max(132,Math.floor(width*.44)))+'px'
   const bw=el.offsetWidth,bh=el.offsetHeight
   const lo=Math.max(6,x-bw+16),hi=Math.min(width-bw-6,x-16)
   const clamp=t=>Math.round(Math.max(lo,Math.min(hi,t)))
   const options=[clamp(x-bw/2),...boxes.flatMap(b=>[clamp(b.left-bw-8),clamp(b.right+8)])]
   const left=options.find(l=>boxes.every(b=>l+bw+6<=b.left||l>=b.right+6||y+10<=b.top||y-bh>=b.bottom+10))
   if(left==null){el.hidden=true;continue}
   boxes.push({left,right:left+bw,top:y-bh,bottom:y})
   el.style.left=left+'px';el.style.top=(y-bh)+'px'
   el.style.setProperty('--tip',(x-left-2)+'px')
  }
 }
 return {update,clear,place,mute}
}

// A sock-footed tuxedo cat. Coordinates use the same 52 x 48 grid as the desks.
function makeRoomCat(reduce){
 const button=$('roomCat'),canvas=button?.querySelector?.('canvas')
 if(!canvas?.getContext)return null
 const ctx=canvas.getContext('2d'),status=$('roomCatStatus')
 const seen=typeof teaNewFeature==='function'?teaNewFeature('room-cat-v1',button):null
 let x=68,y=56,scale=0,n=0,lanes=0,width=0,view=true,active=false,focus=false,hover=false
 let frame=0,wait=0,pose='',flip=false,keyboard=false
 const running=()=>active&&scale&&view&&!document.hidden
 const stop=()=>{cancelAnimationFrame(frame);clearTimeout(wait);frame=wait=0}
 function position(jump=0){
  // Use an integral CSS pixel for movement and no document layout reads.
  button.style.transform='translate('+Math.round(x*scale)+'px,'+Math.round((y-jump)*scale)+'px) translate(-50%,-50%)'
 }
 function paint(mood,step=0){
  const state=mood+step+flip
  if(state===pose&&button.dataset.mood===mood)return
  pose=state
  button.dataset.mood=mood
  const asleep=mood==='sleep',walk=mood==='trot',grump=mood==='huff',happy=mood==='love'
  const ink='#2b2034',blue='#47415b',shine='#64607b',milk='#fff4d7',peach='#ff9990'
  const p=(i,j,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(flip?24-i-w:i,j,w,h)}
  ctx.clearRect(0,0,24,18)
  p(4,15,17,2,'#44183158');p(2,15,21,1,'#4418313c')
  const dy=asleep?4:walk&&step%2?-1:0
  const b=(i,j,w,h,c)=>p(i,j+dy,w,h,c)
  // White-tipped crooked tail, rounded body, alternating socks and neckerchief.
  if(!asleep){
   const lift=step%2
   p(2,7+lift,3,6-lift,ink);p(1,4+lift,3,6,ink);p(2,3+lift,2,1,ink)
   p(2,4+lift,1,3,milk);p(3,10,3,3,ink)
  }
  b(5,8,12,6,ink);b(4,10,14,4,ink);b(6,7,8,2,ink)
  b(5,10,9,3,blue);b(6,9,7,2,blue);b(7,8,4,1,shine)
  b(12,10,5,4,milk);b(12,11,5,2,'#ea5345');b(14,12,2,2,'#ffd964')
  if(!asleep){
   for(let k=0;k<2;k++){
    const swing=walk?[0,1,0,-1][step]*(k?1:-1):0
    const fx=6+8*k+swing,fy=walk&&((step+2*k)%4===1)?12:13
    p(fx,fy,5,3,ink);p(fx+1,fy+1,3,1,milk)
   }
  }else{
   p(4,13,16,3,ink);p(3,11,4,5,ink);p(4,12,2,3,blue)
   p(5,14,7,1,blue);p(10,14,3,1,milk);p(15,14,4,1,milk)
  }
  // Triangular ears, a blaze, two amber eyes, one pink nose.
  b(11,4,11,7,ink);b(10,6,13,4,ink);b(12,10,9,2,ink)
  for(let j=0;j<2;j++){
   const i=11+j*8
   b(i,grump?3:1,3,4,ink);b(i+(j?-1:1),3,3,2,ink)
   b(i+1,grump?4:3,1,2,peach)
  }
  b(12,5,9,4,blue);b(13,4,4,1,shine);b(16,7,1,3,milk)
  for(const i of [13,19]){
   if(asleep||happy||grump){
    b(i-1,7,3,1,ink);if(happy)b(i,6,1,1,milk)
    if(grump)b(i+(i<16?-1:1),6,1,1,'#ffc268')
   }else{b(i-1,6,2,3,'#ffc568');b(i,6,1,2,ink);b(i-1,6,1,1,milk)}
  }
  b(13,9,7,1,milk);b(14,10,5,1,milk);b(16,9,1,1,peach)
  b(10,9,2,1,'#b9a690');b(21,9,2,1,'#b9a690')
 }
 function nap(){
  x=16;y=56;flip=false;position();paint('sleep')
 }
 function glide(tx,ty,speed,finish){
  const sx=x,sy=y,ms=Math.max(220,1000*Math.hypot(tx-x,ty-y)/speed)
  if(tx!==sx)flip=tx<sx
  let start
  function tick(now){
   if(!running())return
   start??=now
   const t=Math.min(1,(now-start)/ms)
   x=sx+(tx-sx)*t;y=sy+(ty-sy)*t
   position();paint('trot',Math.floor((now-start)/(speed>70?72:110))%4)
   if(t===1){frame=0;finish()}else frame=requestAnimationFrame(tick)
  }
  frame=requestAnimationFrame(tick)
 }
 function rest(sleep=false){
  paint(sleep?'sleep':'sit')
  if(!running()||focus||reduce.matches||hover||keyboard)return
  wait=setTimeout(()=>{
   wait=0
   const edge=x===16||x===width-16
   const climb=edge&&lanes>1&&Math.random()<.38
   const dir=x<=16?1:x>=width-16?-1:Math.random()<.5?-1:1
   const dest=climb?x:Math.max(16,Math.min(width-16,x+52*dir*(1+Math.floor(Math.random()*n))))
   const destY=climb?(y===56?104:56):y
   glide(dest,destY,Math.random()<.38?112:49,()=>rest(Math.random()<.31))
  },sleep?12000+Math.random()*12500:2800+Math.random()*6400)
 }
 function reconcile(){
  stop()
  if(!scale)return
  if(focus){
   if(!running()||reduce.matches||x===16&&y===56)return nap()
   // Reach an outer aisle before changing rows, so the cat never runs through a desk.
   const home=()=>glide(16,56,148,nap)
   if(y>56&&y<104&&x!==16)glide(x,56,148,home)
   else if(y!==56&&x!==16)glide(16,y,148,home)
   else home()
   return
  }
  x=16+52*Math.max(0,Math.min(n,Math.round((x-16)/52)))
  y=lanes>1&&y>80?104:56
  position();rest()
 }
 function theme(){
  const next=document.body.classList.contains('focus')
  if(next===focus)return
  focus=next;reconcile()
 }
 if(typeof MutationObserver==='function')new MutationObserver(theme).observe(document.body,{attributes:true,attributeFilter:['class']})
 if(typeof IntersectionObserver==='function'){
  new IntersectionObserver(entries=>{
   const next=entries[entries.length-1].isIntersecting
   if(next!==view){view=next;reconcile()}
  }).observe(button)
 }
 document.addEventListener('visibilitychange',reconcile)
 reduce.addEventListener?.('change',reconcile)
 button.onpointerenter=e=>{if(e.pointerType==='mouse'&&!focus){hover=true;if(pose.startsWith('trot')){stop();position();paint('sit')}else if(pose.startsWith('sit')||pose.startsWith('sleep'))stop()}}
 button.onpointerleave=()=>{if(hover){hover=false;if(!focus&&!frame&&!wait)reconcile()}}
 button.onfocus=()=>{if(button.matches?.(':focus-visible')){keyboard=true;if(!focus)reconcile()}}
 button.onblur=()=>{if(keyboard){keyboard=false;if(!focus)reconcile()}}
 button.onclick=()=>{
  if(!running())return
  stop();seen?.()
  if(focus){
   nap();button.dataset.mood='love';status.textContent='The cat is fast asleep.'
   wait=setTimeout(()=>{button.dataset.mood='sleep'},1300)
   return
  }
  const fussy=Math.random()<.2
  paint(fussy?'huff':'love')
  status.textContent=fussy?'A tiny, grumpy meow!':'The cat is purring.'
  window.dispatchEvent(new Event('tea-cat-pet'))
  if(!reduce.matches){
   let start
   function hop(now){
    start??=now
    const t=Math.min(1,(now-start)/420)
    position((fussy?3:6)*4*t*(1-t))
    if(t<1)frame=requestAnimationFrame(hop)
    else frame=0
   }
   frame=requestAnimationFrame(hop)
  }
  wait=setTimeout(reconcile,1450)
 }
 return {
  active(on){active=on;reconcile()},
  place(cssWidth,w,cols,rows){
   if(width===w&&scale===cssWidth/w&&lanes===Math.min(rows-1,2))return
   width=w;scale=cssWidth/w;n=cols;lanes=Math.min(rows-1,2)
   button.style.setProperty('--cat-w',Math.round(Math.max(38,Math.min(79,24*scale)))+'px')
   x=Math.min(x,w-16)
   button.hidden=false;focus=document.body.classList.contains('focus');reconcile()
  }
 }
}

function setupSeats(){
 const zone=$('studyZone'),wall=$('studyWall'),floor=$('studyFloor'),flag=$('youTag')
 if(!zone||!wall?.getContext||!floor||!flag)return null
 const occupancy=$('occupancy'),friend=$('friendTag')
 let buddy=null
 const reduce=matchMedia('(prefers-reduced-motion: reduce)'),plan=makeSeating()
 let count=null,readers=null,open=false,seed='',ownBook,layout,cols=0,w=0,clock=0,pending=0,revision=0,placedWidth=0,placedRevision=-1
 const visible=new Map()
 const cat=typeof makeRoomCat==='function'?makeRoomCat(reduce):null
 const speech=makeSpeechLayer(floor,queue)
 roomSpeech.attach(speech)
 function paint(row,el,t){
  const ctx=el.ink.getContext('2d')
  ctx.clearRect(0,0,w,48)
  for(let c=0;c<cols;c++){
   const i=row*cols+c
   if(layout.seats[i]==='empty')continue
   drawMate(ctx,18+c*52,1,37+i*13,layout.seats[i],t)
  }
 }
 function animate(){
  if(document.hidden||!open||!layout||reduce.matches)return
  const t=performance.now()/1000
  for(const [i,el] of visible)if(el.busy&&el.inView)paint(i,el,t)
 }
 function pause(){
  clearInterval(clock);clock=0
  if(pending&&typeof cancelAnimationFrame==='function'){cancelAnimationFrame(pending);pending=0}
 }
 function clear(){
  pause()
  placedWidth=0
  flag.hidden=true
  if(friend)friend.hidden=true
  for(const el of visible.values())el.remove()
  visible.clear()
 }
 function render(){
  pending=0
  if(!open||document.hidden){pause();return}
  const width=zone.clientWidth
  if(!width){pause();return}
  const next=width>=850?6:width>=690?5:width>=490?4:3
  if(cols!==next){
   clear();layout=null;cols=next;w=cols*52+32
   wall.width=w;wall.height=60
   drawWall(wall.getContext('2d'),w)
  }
  if(!layout){layout=plan(count,readers,cols,seed,ownBook,buddy);revision++}
  const step=width*48/w
  if(placedWidth!==width||placedRevision!==revision){
   placedWidth=width;placedRevision=revision
   floor.style.height=Math.round(step*layout.rows)+'px'
   flag.hidden=layout.you<0||!seed
   if(typeof teaRememberSeat==='function'&&!flag.hidden)teaRememberSeat(layout)
   if(friend){
    friend.hidden=layout.friend==null
    if(!friend.hidden){
     friend.style.left=width*(42+52*(layout.friend%cols))/w+'px'
     friend.style.top=Math.round((Math.floor(layout.friend/cols)+.05)*step)+'px'
    }
   }
   if(!flag.hidden){
    const c=layout.you%cols,j=Math.floor(layout.you/cols)
    flag.style.left=width*(42+52*c)/w+'px'
    flag.style.top=Math.round(j*step+step*.05)+'px'
   }
  }
  cat?.place(width,w,cols,layout.rows)
  speech.place(layout,cols,width,w,step)
  // Overscan by the wall's height so collapse never leaves a gap.
  const top=floor.getBoundingClientRect().top
  const first=Math.max(0,Math.floor(-top/step)-3)
  const end=Math.min(layout.rows,Math.ceil((innerHeight-top)/step)+3)
  for(const [i,el] of visible)if(i<first||i>=end){el.remove();visible.delete(i)}
  for(let i=first;i<end;i++){
   let el=visible.get(i)
   if(!el){
    el=document.createElement('div');el.className='seatRow';el.setAttribute?.('aria-hidden','true')
    const bg=document.createElement('canvas'),ink=document.createElement('canvas')
    bg.className='wood';ink.className='mates'
    bg.width=ink.width=w;bg.height=ink.height=48
    drawFloor(bg.getContext('2d'),w,i,false)
    el.vacancies=document.createElement('canvas')
    el.vacancies.className='emptySeats';el.vacancies.width=w;el.vacancies.height=48
    el.ink=ink;el.append(bg,el.vacancies,ink);visible.set(i,el);floor.append(el)
   }
   const y=Math.round(step*i)
   if(el.y!==y||el.step!==step){
    el.y=y;el.step=step;el.style.top=y+'px';el.style.height=Math.round(step*(i+1))-y+'px'
   }
   el.inView=top+y<innerHeight&&top+y+step>0
   if(el.revision!==revision){
    const group=layout.seats.slice(i*cols,i*cols+cols)
    const vacancies=group.map(task=>task==='empty').join('')
    if(vacancies!==el.mask){
     const empty=el.vacancies.getContext('2d')
     empty.clearRect(0,0,w,48)
     for(let c=0;c<cols;c++)if(group[c]==='empty')drawMate(empty,18+c*52,1,37+(i*cols+c)*13,'empty',0)
     el.mask=vacancies
    }
    const tasks=group.join(',')
    if(el.tasks!==tasks){
     el.busy=group.some(task=>task!=='empty')
     paint(i,el,reduce.matches?0:performance.now()/1000)
     el.tasks=tasks
    }
    el.revision=revision
   }
  }
  if(!reduce.matches&&count&&[...visible.values()].some(el=>el.busy&&el.inView)){
   if(!clock)clock=setInterval(animate,350)
  }else{clearInterval(clock);clock=0}
 }
 function queue(){if(open&&!document.hidden&&!pending)pending=requestAnimationFrame(render)}
 window.addEventListener('scroll',queue,{passive:true});window.addEventListener('resize',queue)
 if(typeof ResizeObserver==='function')new ResizeObserver(queue).observe(zone)
 reduce.addEventListener?.('change',queue)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();else queue()})
 function label(){
  const line=count==null?'Reconnecting':count.toLocaleString('en-US')+' online'
  if(occupancy)occupancy.textContent=line
  zone.setAttribute('aria-label','Study room · '+line+(count&&seed?' · Your seat is marked YOU':'')+(buddy?' · Friend seated beside you':''))
 }
 label()
 return {
  setActive(on){open=!!on;cat?.active(open);roomSpeech.active(open);zone.hidden=!open;if(open)queue();else clear()},
  async setSeat(id){
   if(!id||seed===id)return
   roomSpeech.seat(id)
   seed=id;ownBook=undefined;buddy=null;layout=null;label();queue()
   // Same visual choice as the service. This never leaves the device.
   try{
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('cafe:'+id.toLowerCase()))
    if(seed!==id)return
    const prefix=new Uint8Array(bytes)[0]>>2
    ownBook=prefix<26||prefix>=52&&prefix<=57
    layout=null;queue()
   }catch{}
  },
  setOnline(n,r,guest){
   if(!Number.isSafeInteger(n)||n<0)n=null
   if(n===null||!Number.isSafeInteger(r)||r<0||r>n)r=null
   const next=seed&&n>=2&&typeof guest?.book==='boolean'?{book:guest.book,
    speaker:typeof guest.speaker==='string'&&guest.speaker.length<=128?guest.speaker:undefined}:null
   const changed=n!==count||!!buddy!==!!next
   if(!changed&&r===readers&&buddy?.book===next?.book&&buddy?.speaker===next?.speaker)return
   buddy=next
   count=n;readers=r;layout=null
   if(changed)label()
   queue()
  }
 }
}

function setupCafe(){
 const box=$('cafe'),count=$('cafeCount'),btn=$('cafePlay'),status=$('cafeStatus'),slider=$('cafeVolume'),mute=$('cafeMute')
 const seats=typeof setupSeats==='function'?setupSeats():null
 const select=$('cafeTrack'),skip=$('cafeNext'),apple=$('cafeApple')
 const groups={lofi:['sunset','midnight','terrace','porch','drift','lantern'],noise:['dark','balanced','rain','ocean']}
 const modes={lofi:$('cafeLofi'),noise:$('cafeNoise')}
 const tracksSeen=typeof teaNewFeature==='function'?teaNewFeature('lofi-pack-v1',$('cafeTrackMenu')):null
 if(tracksSeen){
  select.addEventListener?.('click',tracksSeen)
  select.addEventListener?.('keydown',e=>{if([' ','Enter','ArrowDown','ArrowUp'].includes(e.key))tracksSeen()})
 }
 const key='tibo-time.radio.'
 function read(k){try{return localStorage.getItem(key+k)}catch{return null}}
 function save(k,v){try{localStorage.setItem(key+k,String(v))}catch{}}
 const toggle=$('musicToggle'),station=$('station'),hide=$('musicMin')
 let inRoom=false,expanded=false,watch
 const active=true
 let roomBed
 const inUse=()=>expanded||playing||!!roomBed?.active
 function expand(next){
  expanded=next
  toggle.hidden=next
  toggle.setAttribute('aria-expanded',String(next))
  station.toggleAttribute('data-open',next)
  watch?.(inUse())
 }
 // Shared preferences identify a track, never permission to start a new tab.
 // A one-use checkpoint applies only to an actual reload of this tab.
 const checkpoint=key+'reload.v1'
 const navigation=window.performance?.getEntriesByType?.('navigation')?.[0]?.type
 function reloading(){
  try{
   const store=window.sessionStorage,raw=store.getItem(checkpoint)
   store.removeItem(checkpoint)
   if(navigation!=='reload'||!raw)return
   const data=JSON.parse(raw),age=Date.now()-data.at
   if(!(age>=0&&age<=300000)||!['lofi','noise'].includes(data.mode)||
      !groups[data.mode].includes(data.track))return
   return data
  }catch{}
 }
 const priorMix=reloading()
 const percent=v=>Number.isFinite(v)&&v>=0&&v<=100
 let paused=priorMix?priorMix.radio!==true:!!navigation||read('paused')!=='false'
 let playing=false,last=percent(priorMix?.last)&&priorMix.last>0?priorMix.last:30
 let mode=priorMix?.mode||(read('mode')==='noise'?'noise':'lofi')
 let restoreDock=priorMix?.inRoom===true
 let seek=Number.isFinite(priorMix?.position)&&priorMix.position>=0?priorMix.position:0,startedAt=0
 const current={}
 for(const [name,tracks] of Object.entries(groups)){
  const prior=read(name)
  current[name]=tracks.includes(prior)?prior:tracks[0]
 }
 if(priorMix)current[mode]=priorMix.track
 let ctx,master,bank,channel,filter,sources=[],timer,next=0,generation=0
 let song,sound,ambience
 function ramp(node,value,sec=.06){
  node.gain.cancelScheduledValues(ctx.currentTime)
  node.gain.setTargetAtTime(value,ctx.currentTime,sec)
 }
 function volume(n){
  roomBed?.volume(n)
  slider.value=String(n)
  if(n>0)last=n
  if(master)ramp(master,n/100)
  mute.toggleAttribute('data-muted',n===0)
  mute.title=n?'Mute':'Unmute'
  mute.setAttribute('aria-label',mute.title)
 }
 function paint(value,msg){
  playing=value
  const retry=!value&&recoverable&&!paused
  station.toggleAttribute('data-audio-retry',retry)
  const what=mode==='lofi'?'Lo-fi':'Sounds'
  select.value=current[mode]
  toggle.querySelector('span').textContent=retry?'Resume':what
  toggle.setAttribute('aria-label',(retry?'Resume ':value?'Open player · ':'Play ')+what)
  toggle.toggleAttribute('data-playing',value)
  watch?.(inUse())
  box.toggleAttribute('data-playing',value)
  $('station')?.toggleAttribute?.('data-playing',value)
  for(const [m,b] of Object.entries(modes))b.setAttribute('aria-pressed',String(mode===m))
  btn.title=(retry?'Resume ':value?'Pause ':'Play ')+what
  btn.setAttribute('aria-label',btn.title)
  status.textContent=msg||(select.selectedOptions?.[0]?.textContent||what)+(value?' playing':' paused')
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
  recoverable=false
  cancelRecovery()
  const ticket=++generation
  release();paint(false)
  if(ctx)setTimeout(()=>{if(generation===ticket&&!playing)ctx.suspend().catch(()=>{})},320)
 }
 function add(a,time,loop=false,offset=0){
  const samples=Array.isArray(a)?a:[a]
  const b=ctx.createBuffer(samples.length,samples[0].length,loop?24000:bank.rate)
  samples.forEach((wave,i)=>b.copyToChannel(wave,i))
  const src=ctx.createBufferSource();src.buffer=b;src.loop=loop
  src.connect(channel);sources.push(src)
  src.onended=()=>{src.disconnect();sources=sources.filter(s=>s!==src)}
  src.start(time,offset)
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
  release()
  channel=ctx.createGain();channel.gain.value=0
  channel.connect(mode==='lofi'?filter:master)
  if(mode==='noise'){
   if(sound!==current.noise){ambience=teaAmbience(current.noise,24000);sound=current.noise}
   ramp(channel,1.18,.11)
   startedAt=ctx.currentTime-seek
   add(ambience,ctx.currentTime,true,seek%(ambience[0].length/24000))
  }else{
   if(song!==current.lofi){bank=teaInstruments(current.lofi,seek);song=current.lofi}
   const a=bank.phrase()
   ramp(channel,.94,.11)
   next=ctx.currentTime+.04
   // The generator schedules several phrases ahead. Save audible time, not the queue tail.
   startedAt=next-seek
   const offset=seek%bank.duration
   add(a,next,false,offset);next+=bank.duration-offset
   if(next<ctx.currentTime+5){add(bank.phrase(),next);next+=bank.duration}
   timer=setInterval(fill,4000)
  }
  seek=0
  recoverable=true
  paint(true)
 }
 // Recover only a stream that was already running before the interruption.
 // A blocked first visit, explicit pause or switch to an embed stays quiet.
 let recoverable=false,waiting=false,wakeTimer,checkTimer,outlet,routed=false
 function cancelRecovery(){
  waiting=false
  clearTimeout(wakeTimer);clearTimeout(checkTimer)
 }
 function discardContext(){
  const old=ctx
  if(!old)return
  old.onstatechange=null
  release()
  try{master.disconnect();old.close?.().catch(()=>{})}catch{}
  ctx=master=filter=outlet=null;playing=routed=false
 }
 function connected(){
  if(paused||audioRoute.held||!routed||ctx?.state!=='running')return
  waiting=false;clearTimeout(wakeTimer)
  if(!channel)start()
  else{
   if(!playing)paint(true)
   // The scheduler may have been frozen beyond its lookahead while locked.
   if(mode==='lofi'&&next<ctx.currentTime)fill()
  }
 }
 function play(rebuilt=false){
  if(paused||audioRoute.held)return
  cancelRecovery()
  const ticket=++generation
  try{
   if(ctx?.state==='closed')discardContext()
   if(!ctx){
    ctx=new (window.AudioContext||window.webkitAudioContext)()
    master=ctx.createGain();master.gain.value=+slider.value/100
    const limiter=ctx.createDynamicsCompressor()
    limiter.threshold.value=-9;limiter.ratio.value=4;limiter.release.value=.28
    master.connect(limiter);outlet=limiter
    filter=ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=5900;filter.Q.value=.45
    filter.connect(master)
    const owner=ctx
    owner.addEventListener?.('sinkchange',()=>{
     if(owner===ctx&&routed&&audioRoute.sink&&owner.sinkId!==audioRoute.sink)audioRoute.lost()
    })
    ctx.onstatechange=()=>{
     if(ctx!==owner||paused||audioRoute.held||!routed)return
     if(owner.state==='running')connected()
     else if(recoverable&&!waiting)play()
    }
   }
   const owner=ctx,valid=()=>ticket===generation&&owner===ctx&&!paused
   function retry(){
    if(!valid()||!waiting)return
    waiting=false;clearTimeout(wakeTimer)
    paint(false,recoverable?'Press play to resume':'Press play to start')
   }
   function ready(){
    if(!valid())return
    if(owner.state!=='running'){retry();return}
    connected()
    // Some mobile audio engines report "running" after unlock while the
    // render clock is stuck. Probe once per wake, never poll the output.
    const at=owner.currentTime
    checkTimer=setTimeout(()=>{
     if(!valid()||!playing||owner.state!=='running'||owner.currentTime>at)return
     discardContext()
     if(rebuilt)paint(false,'Press play to resume')
     else play(true)
    },900)
   }
   function attach(){
    if(!valid()||audioRoute.held)return
    if(!routed){outlet.connect(owner.destination);routed=true}
    if(owner.state==='running'){ready();return}
    if(!recoverable)paint(false,'Press play to start')
    waiting=true
    wakeTimer=setTimeout(retry,1800)
    owner.resume().then(ready,retry)
   }
   const target=audioRoute.sink
   if(typeof owner.setSinkId==='function'&&(owner.sinkId||'')!==target){
    waiting=true
    owner.setSinkId(target).then(attach,()=>{if(valid())audioRoute.failed()})
   }else attach()
  }catch{
   cancelRecovery();discardContext()
   paint(false,recoverable?'Press play to resume':'Audio unavailable')
   if(!recoverable)toast('Audio unavailable in this browser.')
  }
 }
 function wakeRadio(){
  if(document.hidden)return
  // A frozen page may miss the devicechange event while the screen is off.
  audioRoute.check()
  if(audioRoute.held||!recoverable||paused||waiting)return
  play()
 }
 window.addEventListener('pageshow',wakeRadio)
 window.addEventListener('focus',wakeRadio)
 document.addEventListener('visibilitychange',wakeRadio)
 document.addEventListener('resume',wakeRadio)
 // Keep device details in this tab only. No microphone or camera access.
 // A changed default or an unidentifiable output needs an explicit Resume.
 const audioRoute=(()=>{
  const devices=window.navigator?.mediaDevices,output=$('teaOutput')
  const selectable=typeof devices?.selectAudioOutput==='function'&&
   typeof (window.AudioContext||window.webkitAudioContext)?.prototype?.setSinkId==='function'
  // Never resume on speakers when a selected or disconnected output needs confirmation.
  // Store only the need to recheck, not a device ID or a headphone name.
  let verifyOutput=!!(priorMix?.held||priorMix?.pinned)
  let prior=null,held=verifyOutput,sink='',revision=0,debounce,notified=false
  const observers=new Set()
  const seen=selectable&&output&&typeof teaNewFeature==='function'?teaNewFeature('output-v1',output):null
  async function scan(){
   try{
    const list=(await devices.enumerateDevices()).filter(d=>d.kind==='audiooutput')
    const main=list.find(d=>d.deviceId==='default')||list[0]
    const stable=id=>id&&!['default','communications'].includes(id)?id:''
    const key=stable(main?.groupId)||stable(main?.label)||stable(main?.deviceId)
    return {key,ids:list.map(d=>d.deviceId)}
   }catch{return null}
  }
  function remember(){
   const rev=++revision
   clearTimeout(debounce)
   if(devices?.enumerateDevices)scan().then(info=>{if(rev===revision)prior=info})
  }
  function notify(on){
   held=on
   if(!on)notified=false
   if(output){
    output.toggleAttribute('data-held',on)
    output.title=on?'Reconnect audio output':'Choose audio output'
    output.setAttribute('aria-label',output.title)
   }
   for(const fn of observers){try{fn({held,sink})}catch{}}
  }
  async function chooseOutput(){
   if(!selectable)return
   seen?.()
   try{
    const choice=await devices.selectAudioOutput(sink?{deviceId:sink}:{})
    if(!choice?.deviceId)return
    if(!held)notify(true)
    verifyOutput=false
    sink=choice.deviceId==='default'?'':choice.deviceId
    remember();notify(false)
   }catch(e){if(e?.name!=='NotAllowedError'&&e?.name!=='AbortError')toast('Choose an output in your device settings.')}
  }
  if(output){
   output.hidden=!selectable
   output.onclick=chooseOutput
  }
  async function check(rev){
   if(verifyOutput||!held&&!sink&&!prior?.key)return
   const now=await scan()
   if(rev!==revision)return
   const match=sink?now?.ids.includes(sink):prior?.key&&now?.key===prior.key&&
    now.ids.length>=prior.ids.length
   if(match){
    prior=now
    if(held)notify(false)
    return
   }
   if(!held&&now)notify(true)
   if(held&&!document.hidden&&recoverable&&!paused&&!notified){
    notified=true
    toast(sink?'Reconnect your headphones or choose an output.':'Audio paused. Check your output, then tap Resume.')
   }
  }
  function changed(){
   // Disconnect before awaiting the list so a fallback to speakers cannot
   // continue playing while we negotiate the new output.
   if(!held)notify(true)
   const rev=++revision
   clearTimeout(debounce)
   debounce=setTimeout(()=>check(rev),280)
  }
  devices?.addEventListener?.('devicechange',changed)
  if(devices?.addEventListener)remember()
  return {
   get held(){return held},get sink(){return sink},get pinned(){return !!sink||verifyOutput&&priorMix?.pinned===true},
   accept(){
    if(!held)return true
    if(sink||verifyOutput&&priorMix?.pinned&&selectable){chooseOutput();return false}
    verifyOutput=false;remember();notify(false);return true
   },
   watch(fn){observers.add(fn);fn({held,sink});return ()=>observers.delete(fn)},
   failed(){if(!held)notify(true);toast('Check your audio output and try again.')},
   lost:changed,check(){check(revision)}
  }
 })()
 audioRoute.watch(({held})=>{
  if(held){
   ++generation;cancelRecovery()
   if(outlet)outlet.disconnect()
   routed=false
   if(ctx?.state==='running')ctx.suspend().catch(()=>{})
   if(recoverable&&!paused)paint(false,'Check your audio output and press play to resume')
  }else if(recoverable&&!paused)play()
 })
 // A quiet reading room. Separate bus for the switch, shared mute, volume and device guard.
 function roomSounds(){
  const sw=$('roomSound'),name=$('roomSoundName')
  if(!sw||!name)return null
  const seen=typeof teaNewFeature==='function'?teaNewFeature('study-room-v1',sw):null
  const AC=window.AudioContext||window.webkitAudioContext
  let engine,bus,loop,buffer,pending=false,active=false,wanted=false,epoch=0
  let lastPet=-Infinity,level=+slider.value||0,timeout
  const tau=Math.PI*2, rand=Math.random
  function show(){
   active=!!(wanted&&loop&&engine?.state==='running'&&!audioRoute.held)
   const retry=wanted&&!active&&!pending
   name.textContent=retry?'Resume':'Ambient'
   sw.setAttribute('aria-checked',String(active))
   sw.setAttribute('aria-label',retry?'Resume classroom ambience':'Classroom ambience')
   sw.toggleAttribute('data-retry',retry)
   sw.title=retry?'Check your output, then resume':'Classroom ambience · pages and soft typing'
   station.toggleAttribute('data-ambient',active)
   box.toggleAttribute('data-ambient',active)
   toggle.toggleAttribute('data-ambient',active)
   if(paused&&priorMix?.ambient){
    toggle.querySelector('span').textContent=retry?'Resume':active?'Ambient':mode==='lofi'?'Lo-fi':'Sounds'
    toggle.setAttribute('aria-label',retry?'Resume classroom ambience':active?'Open player · Ambient':btn.title)
   }
   watch?.(inUse())
  }
  function gain(){
   if(!bus||!engine||engine.state==='closed')return
   const t=engine.currentTime
   bus.gain.cancelScheduledValues(t)
   bus.gain.setTargetAtTime(level/100,t,.035)
  }
  // Crossfaded stereo air with distant keyboards and the occasional turn of a page.
  // No metronome or regular repeating beat. Only allocate samples on first use.
  function classroom(ac){
   const hz=22050, n=hz*37, pad=Math.round(.42*hz)
   const b=ac.createBuffer(2,n,hz)
   const l=b.getChannelData(0),r=b.getChannelData(1)
   let floor=0, air=0, pressure=0, left=0, right=0
   for(let i=0;i<n+pad;i++){
    const x=rand()-.5
    floor+=.044*(x-floor);air+=.22*(x-air);pressure+=.019*(floor-pressure)
    left+=.15*(rand()-.5-left);right+=.15*(rand()-.5-right)
    const bed=.24*(floor-pressure)+.041*(air-floor)
    const a=bed+.026*left, d=bed+.026*right
    if(i<n){l[i]=a;r[i]=d}
    else{
     const j=i-n,t=j/pad*Math.PI/2
     l[j]=a*Math.cos(t)+l[j]*Math.sin(t)
     r[j]=d*Math.cos(t)+r[j]*Math.sin(t)
    }
   }
   function moment(at,duration,pan,sample){
    const start=Math.floor(at*hz), size=Math.floor(duration*hz)
    for(let k=0;k<size;k++){
     const i=(start+k)%n,v=sample(k/hz,k/size)
     l[i]+=v*(1-pan);r[i]+=v*(1+pan)
    }
   }
   for(const t of [1.35,9.1,23.2,32.8]){
    const pan=rand()*.64-.32
    let a=0,d=0
    moment(t,.56+rand()*.24,pan,(s,u)=>{
     a+=.59*(rand()-.5-a);d+=.28*(a-d)
     const curl=Math.exp(-Math.pow((u-.26)*6,2))+.52*Math.exp(-Math.pow((u-.64)*8,2))
     return .22*(a-d)*curl*(.82+.13*Math.sin(81*s)+.05*Math.cos(147*s))
    })
   }
   for(const t of [4.4,12.4,17.1,26.2,29.7,35.2]){
    const pan=rand()*.72-.36, count=3+Math.floor(rand()*7)
    let at=t
    for(let k=0;k<count;k++){
     const h=370+rand()*180,v=.022+rand()*.022
     let tap=0
     moment(at,.09,pan,(s,u)=>{
      tap+=.38*(rand()-.5-tap)
      return v*Math.min(1,s*1100)*Math.exp(-65*s)*(1-u)*(Math.sin(tau*h*s)+.42*Math.sin(tau*h*2.6*s)+tap*3.2)
     })
     at+=.078+rand()**2*.28
    }
   }
   return b
  }
  function cut(quick=true){
   epoch++;clearTimeout(timeout);pending=false
   const owner=engine,old=bus,source=loop
   bus=loop=null
   if(old&&owner){
    try{
     if(quick)old.disconnect()
     else old.gain.setTargetAtTime(0,owner.currentTime,.024)
     source?.stop(owner.currentTime+(quick?0:.14))
    }catch{}
    setTimeout(()=>{try{old.disconnect()}catch{}
     if(engine===owner&&!loop&&!pending)owner.suspend?.().catch(()=>{})
    },quick?0:175)
   }
   show()
  }
  function off(){wanted=false;cut(false)}
  const acBlocked=ac=>ac?.state==='suspended'||ac?.state==='interrupted'
  async function run(){
   if(!wanted||audioRoute.held||pending)return
   if(engine?.state==='running'&&loop){show();return}
   const id=++epoch
   pending=true;show()
   const valid=()=>id===epoch&&wanted&&!audioRoute.held
   try{
    if(!engine||engine.state==='closed'){
     engine=new AC()
     const owner=engine
     owner.onstatechange=()=>{
      if(owner!==engine||!wanted||pending||audioRoute.held)return
      if(owner.state==='closed'){cut();return}
      show()
      if(!active&&owner.state==='interrupted')run()
     }
    }
    const ac=engine
    timeout=setTimeout(()=>{if(valid()&&pending)cut()},2000)
    const sink=audioRoute.sink
    if((ac.sinkId||'')!==sink){await ac.setSinkId(sink);if(!valid())return}
    if(ac.state!=='running')await ac.resume()
    if(!valid())return
    if(ac.state!=='running'){cut();return}
    if(!loop){
     buffer||=classroom(ac)
     bus=ac.createGain();bus.gain.value=0;bus.connect(ac.destination)
     loop=ac.createBufferSource()
     loop.buffer=buffer;loop.loop=true;loop.connect(bus)
     gain();loop.start()
    }
    pending=false;clearTimeout(timeout);show()
   }catch{
    if(!valid())return
    if(priorMix?.ambient&&acBlocked(engine)){cut();return}
    wanted=false;cut()
    toast('Classroom sound unavailable. Check your audio output.')
   }
  }
  function pet(){
   if(!active||!bus||level===0||audioRoute.held||document.hidden||document.body.classList.contains('focus'))return
   const now=Date.now()
   if(now-lastPet<2000)return
   lastPet=now
   // Short closed-mouth mrrp. A soft, slightly raspy falling chirp on a pet.
   const hz=22050,b=engine.createBuffer(1,Math.floor(hz*.34),hz),ch=b.getChannelData(0)
   let phase=0,fuzz=0
   const base=225+rand()*28
   for(let i=0;i<ch.length;i++){
    const u=i/ch.length,t=i/hz
    phase+=tau*(base+82*Math.sin(Math.PI*u*1.45)+5*Math.sin(151*t))/hz
    fuzz+=.34*(rand()-.5-fuzz)
    const hum=Math.sin(phase)+.48*Math.sin(2*phase)+.27*Math.sin(3*phase)+.16*Math.sin(4*phase)
    ch[i]=.038*(hum+.54*fuzz)*Math.sin(Math.PI*u)**1.4*(.82+.18*Math.cos(tau*23*t))
   }
   const cat=engine.createBufferSource();cat.buffer=b;cat.connect(bus)
   cat.onended=()=>cat.disconnect();cat.start()
  }
  sw.onclick=()=>{
   seen?.()
   if(pending&&priorMix?.ambient&&acBlocked(engine)){cut();run();return}
   if(active||pending){off();return}
   if(audioRoute.held&&!audioRoute.accept())return
   wanted=true;run()
  }
  window.addEventListener('tea-cat-pet',pet)
  const wake=()=>{if(wanted&&!document.hidden&&!audioRoute.held)run()}
  window.addEventListener('pageshow',wake)
  window.addEventListener('focus',wake)
  document.addEventListener('visibilitychange',wake)
  audioRoute.watch(({held})=>{if(held)cut();else if(wanted)run()})
  return {off,get active(){return active},get wanted(){return wanted},
   restore(){wanted=true;if(audioRoute.held||document.hidden)show();else run()},
   retry(){if(wanted&&!active&&!audioRoute.held){if(pending)cut();run()}},
   volume(value){level=value;gain()}}
 }
 audioRoute.watch(({held,sink})=>{
  if(typeof CustomEvent==='function')window.dispatchEvent?.(new CustomEvent('tea-output-route',{detail:{held,sink}}))
 })
 roomBed=roomSounds()
 const saved=percent(priorMix?.volume)?priorMix.volume:Number(read('volume')??30)
 volume(percent(saved)?saved:30)
 recoverable=priorMix?.radio===true
 paint(false)
 slider.oninput=()=>{volume(+slider.value);save('volume',slider.value)}
 mute.onclick=()=>{volume(+slider.value===0?last:0);save('volume',slider.value)}
 btn.onclick=()=>{
  if(!active)return
  if(!playing&&audioRoute.held){
   if(!audioRoute.accept()||playing)return
  }
  if(!playing)roomBed?.retry()
  paused=playing;save('paused',paused)
  if(paused)stop();else play()
 }
 function choose(m,track=current[m]){
  if(!groups[m]?.includes(track)||playing&&mode===m&&current[m]===track)return
  if(m==='lofi'&&['porch','drift','lantern'].includes(track))tracksSeen?.()
  if(audioRoute.held&&!audioRoute.accept())return
  if(mode!==m||track!==current[m])seek=0
  mode=m;current[mode]=track;paused=false
  save('mode',mode);save(mode,track);save('paused',false)
  release();paint(false);play()
 }
 for(const [m,b] of Object.entries(modes))b.onclick=()=>choose(m)
 select.onchange=()=>choose(groups.lofi.includes(select.value)?'lofi':'noise',select.value)
 skip.onclick=()=>{
  const tracks=groups[mode]
  choose(mode,tracks[(tracks.indexOf(current[mode])+1)%tracks.length])
 }
 const device=window.navigator||{}
 const platform=device.userAgentData?.platform||device.platform||device.userAgent||''
 const mac=/Mac/i.test(platform)&&!(device.maxTouchPoints>1)
 const mobile=/iPhone|iPod|iPad/i.test(platform)||/Mac/i.test(platform)&&device.maxTouchPoints>1
 apple.hidden=!(mac||mobile)
 apple.onclick=()=>{
  const desktop='<p><b>Mac</b> · In System Settings, choose Accessibility → Audio. Turn on Background Sounds and choose a sound.</p>'+
   (mac?'<p><a href="x-apple.systempreferences:com.apple.Accessibility-Settings.extension?Audio">Open Audio settings ↗</a></p>':'')
  const phone='<p><b>iPhone and iPad</b> · Open Control Center. Touch and hold Background Sounds, then tap it to play. If it’s missing, add it with Add a Control.</p>'
  dialog('Apple Background Sounds',(mac?desktop+phone:phone)+
   '<small>Pause the web player first if you want only the device sound. '+ext('https://support.apple.com/en-us/109346','Apple Support')+'</small>')
 }
 const hint=show=>count.setAttribute('aria-expanded',String(show))
 count.onclick=()=>hint(count.getAttribute('aria-expanded')!=='true')
 count.onblur=()=>hint(false)
 count.onkeydown=e=>{if(e.key==='Escape')hint(false)}
 toggle.onclick=()=>{
  expand(true)
  if(paused&&roomBed?.wanted){
   if(!audioRoute.held||audioRoute.accept())roomBed.retry()
   $('roomSound').focus({preventScroll:true});return
  }
  if(!playing)roomBed?.retry()
  if(!playing&&audioRoute.held&&!audioRoute.accept())return
  if(!playing){paused=false;save('paused',false);play()}
  btn.focus({preventScroll:true})
 }
 let linkSeat=''
 const links=typeof setupTeaLinks==='function'?setupTeaLinks({station,expand,pauseLocal(){roomBed?.off();paused=true;seek=0;stop()}}):null
 function rememberMix(){
  try{
   const radio=recoverable&&!paused,ambient=!!roomBed?.wanted
   const position=radio?(channel?Math.max(0,ctx.currentTime-startedAt):seek):0
   window.sessionStorage.setItem(checkpoint,JSON.stringify({
    at:Date.now(),inRoom,expanded,radio,ambient,position,mode,track:current[mode],
    volume:+slider.value,last,held:audioRoute.held,pinned:audioRoute.pinned
   }))
  }catch{}
 }
 window.addEventListener('pagehide',rememberMix)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)rememberMix()})
 if(priorMix){
  expand(priorMix.expanded===true)
  if(priorMix.ambient===true)roomBed?.restore()
  if(!paused&&!document.hidden)play()
 }
 hide.onclick=()=>{hint(false);if(links?.minimize())return;links?.close();expand(false);toggle.focus({preventScroll:true})}
 station.onkeydown=e=>{if(e.key==='Escape'&&e.target!==select){if(station.hasAttribute?.('data-link'))$('linkBack').click();else hide.onclick()}}
 return {
  watch(fn){watch=fn},inUse,
  setActive(on){
   seats?.setActive(on)
   box.hidden=!on
   if(on)regular?.draw()
   if(inRoom===!!on)return
   inRoom=!!on
   if(!on){
    hint(false)
    if(links?.minimize())return
    links?.close()
   }
   expand(!!on&&(!restoreDock||priorMix.expanded===true))
   restoreDock=false
   if(on&&!paused&&!playing&&!waiting&&!priorMix)play()
  },
  setSeat(id){linkSeat=id;seats?.setSeat?.(id)},
  setOnline(n,readers,buddy){
   if(n!=null)links?.presence(linkSeat,buddy)
   seats?.setOnline(n,readers,buddy)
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
   if(a?.inferred||!['at','by','around'].includes(pred?.mode)||a?.status!=='forecast'||!fresh(Date.parse(p.at)))return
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
// Local counters only. One randomly chosen group among 4,096 per Pacific day.
// Never read text, field values, seat IDs, ballots, chat aliases or URLs.
function setupUsage(){
 const toggle=$('usageOpt')
 if(!toggle||typeof MutationObserver!=='function'||typeof document.hasFocus!=='function')return null
 const pref='tibo-time.usage-off.v1',bucketKey='tibo-time.stats.group.v1'
 const H=3600000,epoch=t=>Math.floor(t/H)
 const pacific=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'})
 const buckets=new Map(),pending=new Map()
 const policy=()=>navigator.globalPrivacyControl===true||
   [navigator.doNotTrack,navigator.msDoNotTrack,window.doNotTrack].some(v=>/^(1|yes)$/i.test(v))
 let unavailable=false
 function blocked(){try{return unavailable||policy()||localStorage.getItem(pref)==='1'}catch{unavailable=true;return true}}
 function group(hour){
  const day=pacific.format(hour*H)
  if(buckets.has(day))return buckets.get(day)
  let number=null
  try{
   const stored=(localStorage.getItem(bucketKey)||'').split('|')
   if(stored[0]===day&&/^\d{1,4}$/.test(stored[1])&&+stored[1]<4096)number=+stored[1]
   else{
    number=crypto.getRandomValues(new Uint16Array(1))[0]&4095
    if(day===pacific.format(Date.now()))localStorage.setItem(bucketKey,day+'|'+number)
   }
  }catch{}
  if(buckets.size>=3)buckets.delete(buckets.keys().next().value)
  buckets.set(day,number)
  return number
 }
 let converted=false
 let enabled=false,away=false,opened=false,section='',seen=false,playing=false,focusing=false,chat=false
 let linkVisible=false,pairedListening=false,ambient=false,feedback=false
 let mark=Date.now(),idle=mark+90000,cycle=0,period=0,timerUntil=0,session=''
 const visible=()=>!away&&!document.hidden&&!document.prerendering
 const cafe=()=>document.body.classList.contains('in-cafe')
 const view=()=>cafe()?'tea':'vote'
 function add(key,amount=1,where=view(),hour=epoch(Date.now())){
  if(!enabled||amount<=0)return
  const index=hour+where
  if(!pending.has(index))pending.set(index,{section:where,hour,counts:{}})
  const totals=pending.get(index).counts
  totals[key]=(totals[key]||0)+amount
 }
 function sample(wake=false){
  if(!enabled)return
  const now=Date.now()
  // Intersect elapsed time with each UTC hour, the idle cutoff and timer expiry.
  // A background player may remain running even when the page has lost focus.
  if(section&&!away){
   for(let t=Math.max(mark,(epoch(now)-24)*H);t<now;){
    const hour=epoch(t),until=Math.min(now,(hour+1)*H)
    const active=seen?Math.min(until,idle)-t:0
    if(active>0){
     add('active_s',active/1000,section,hour)
     if(focusing)add('focus_s',active/1000,section,hour)
     if(feedback)add('feedback_s',active/1000,section,hour)
     if(chat)add('chat_s',active/1000,section,hour)
    }
    if(linkVisible&&seen)add('link_s',(until-t)/1000,section,hour)
    if(ambient)add('ambient_s',(until-t)/1000,section,hour)
    if(pairedListening)add('listen_s',(until-t)/1000,section,hour)
    if(playing)add('playback_s',(until-t)/1000,section,hour)
    if(timerUntil>t)add(session,(Math.min(until,timerUntil)-t)/1000,'tea',hour)
    t=until
   }
  }
  mark=now
  if(wake)idle=now+90000
  seen=visible()&&document.hasFocus()
  playing=$('cafe').hasAttribute('data-playing')
  linkVisible=$('station')?.hasAttribute?.('data-screen')
  ambient=$('station')?.hasAttribute?.('data-ambient')
  pairedListening=$('station')?.hasAttribute?.('data-listening')
  focusing=document.body.classList.contains('focus')
  feedback=!$('chat').hidden&&$('chat').hasAttribute('data-feedback')
  chat=!$('chat').hidden&&!feedback
  if(section||cafe()||!$('poll').hidden)section=view()
 }
 function clear(){
  enabled=false;cycle++;pending.clear();buckets.clear();clearInterval(period)
  seen=playing=false;section=''
  try{localStorage.removeItem(bucketKey)}catch{}
 }
 function flush(){
  if(!enabled)return
  if(blocked()){configure();return}
  sample()
  const hour=epoch(Date.now()),frames=[]
  for(const [index,b] of pending){
   if(b.hour<hour-24||b.hour>hour){pending.delete(index);continue}
   const counts={}
   for(const [k,n]of Object.entries(b.counts)){
    const whole=b.hour===hour?Math.floor(n):Math.round(n)
    if(whole>0)counts[k]=Math.min(whole,k.endsWith('_s')?3600:500)
    b.counts[k]=n-whole
   }
   if(b.hour!==hour)pending.delete(index)
   if(Object.keys(counts).length)frames.push({hour:b.hour,section:b.section,bucket:group(b.hour),counts})
  }
  while(frames.length){
   const batches=frames.splice(0,8)
   try{fetch(new URL('/usage',cloudFeed),{method:'POST',credentials:'omit',referrerPolicy:'no-referrer',
    keepalive:true,redirect:'error',headers:{'Content-Type':'text/plain;charset=UTF-8'},
    body:JSON.stringify({batches})}).catch(()=>{})}catch{}
  }
 }
 function checkReady(){
  if(!enabled)return
  sample()
  if(!opened&&visible()&&section){
   opened=true;add('page_open')
   if(typeof teaSource!=='undefined'&&teaSource.via)add('from_'+teaSource.via,1,'tea')
   flush()
  }
 }
 function configure(){
  const on=!blocked()
  toggle.disabled=policy()||unavailable
  toggle.textContent=unavailable?'Usage stats off · Storage unavailable':toggle.disabled?'Usage stats off · Browser setting':on?'Usage stats on · Turn off':'Usage stats off · Turn on'
  if(!on){clear();return}
  if(enabled)return
  enabled=true;cycle++;mark=Date.now();sample(true)
  requestAnimationFrame(checkReady)
  period=setInterval(flush,120000)
 }
 toggle.onclick=()=>{
  if(policy())return configure()
  try{localStorage.setItem(pref,enabled?'1':'0')}catch{unavailable=true}
  configure()
 }
 window.addEventListener('storage',e=>{if(e.key===pref||e.key===null)configure()})
 const actions=new Map(Object.entries({
  dailyEntry:'log_open',dailyCopy:'invite_copy',inviteSeat:'invite_copy',focusInviteSeat:'invite_copy',
  dailyPost:'share_x',dailySave:'card_save',dailyNative:'card_share',tryChime:'try_chime',
  listenHelp:'listen_help',guideOpen:'listen_guide_open',teaLink:'link_open',linkPlay:'link_play',linkExpand:'link_expand',linkStop:'link_stop',linkOriginal:'link_out',listenCopy:'listen_copy',
  listenJoin:'listen_join',listenDismiss:'listen_hide',
  sync:'refresh',alerts:'alerts',myWindow:'set_reset',regularInfo:'set_reset',syncUsage:'sync_usage',
  timerChoice:'timer_open',editDuration:'timer_edit',pomoRestart:'timer_reset',cafeLofi:'lofi',cafeNoise:'sounds',cafeNext:'track',
  pomoWork:'timer_work',pomoBreak:'timer_break',scenery:'background',dayNight:'theme',roomTheme:'theme',focusEstimate:'focus_switch',
  roomCat:'cat_pet',demoChat:'chat_idea',teaOutput:'output_pick',pomoNext:'timer_next',pomoDismiss:'timer_dismiss',
  closeChat:'chat_close',unmuteGuests:'chat_unmute',cafeMute:'mute',musicMin:'player_close',cafeApple:'apple_sounds',cafeCount:'online_info',
  alertEnable:'alert_enable',alertOff:'alert_disable',alertTest:'alert_test',more:'post_more',sources:'sources',fresh:'sources',
  visitors:'visitors',why:'reset_info',reason:'reset_info',meme:'meme',roomLink:'room_switch',pickReset:'sync_pick',
  getHelper:'sync_helper',unlinkReset:'sync_disconnect',useShared:'reset_shared'
 }))
 // Count only real controls, before their handlers toggle the app state.
 document.addEventListener('click',e=>{
  if(!enabled||!visible()||!e.isTrusted)return
  sample(true)
  const b=e.target.closest?.('button,a,summary')
  if(!b||b.disabled)return
  const id=b.id,k=actions.get(id)
  if(k){add(k);if(id==='pomoNext')add('timer_start');if(id==='demoChat'&&!feedback)add('feedback_open')}
  else if(id==='linkBack')add($('station').hasAttribute('data-screen')?'link_min':'link_return')
  else if(id==='listenTogether')add($('station').hasAttribute('data-listening')?'listen_leave':'listen_start')
  else if(id==='feedButton')add($('stream').hidden?'posts':'posts_close')
  else if(id==='startFocus')add(focusing?'focus_exit':'focus_enter')
  else if(id==='pomoPlay')add($('timerPanel').classList.contains('running')?'timer_pause':'timer_start')
  else if(id==='roomSound')add(ambient?'ambient_off':'ambient_on')
  else if(id==='cafePlay')add(playing?'music_pause':'music_play')
  else if(id==='musicToggle'){add('player_open');if(!playing)add('music_play')}
  else if(id==='feedbackTab'&&!feedback)add('feedback_open')
  else if(id==='chatTab'&&feedback)add('chat_open')
  else if(id==='bubble'||id==='focusBubble')add((chat||feedback)?'chat_close':'chat_open')
  else if(b.matches('a.creator'))add('follow')
  else if(b.matches('#messages .byline button'))add('chat_mute')
  else if(b.matches('#list button.item'))add('post_detail')
  else if(b.matches('#stream a,#hero a,#detail a.original,#ttWatchPoll .ttWatchSource,#eventInfo'))add('post_source')
  else if(b.matches('#windowOptions [data-window="fiveHour"]'))add('reset_5h')
  else if(b.matches('#windowOptions [data-window="weekly"]'))add('reset_weekly')
  else if(b.matches('#poll button[data-choice],#ttWatchPoll .choices button,#ttTimePoll button'))add('poll_vote',1,'vote')
  else if(b.matches('#poll [data-vote="got"]'))add('got_mine',1,'vote')
  else if(b.matches('#poll [data-vote="waiting"]'))add('still_waiting',1,'vote')
  else if(id==='aboutPoll'||id==='ttWatchInfo')add('poll_info',1,'vote')
  else if(id==='voteMode'||b.matches('#poll summary'))add('poll_results',1,'vote')
  else if(id==='roundLog'||id==='olderRounds'||b.matches('#poll .round-history'))add('poll_history',1,'vote')
  else if(b.matches('#tabs button')&&['all','reset','promo','event'].includes(b.dataset.tab))add('filter_'+b.dataset.tab)
 },true)
 document.addEventListener('change',e=>{
  if(!enabled||!visible()||!e.isTrusted)return
  if(e.target===$('cafeTrack')){
   sample(true);add('track')
   const choice=e.target.selectedIndex
   if(Number.isInteger(choice)&&choice>=0&&choice<6)add(['pick_sunset','pick_midnight','pick_terrace','pick_porch','pick_drift','pick_lantern'][choice])
  }
  if(e.target===$('cafeVolume')){sample(true);add('volume')}
 },true)
 for(const type of ['pointerdown','keydown','wheel','touchstart','pointermove'])document.addEventListener(type,e=>{
  if(enabled&&visible()&&e.isTrusted&&Date.now()>idle-89000)sample(true)
 },{capture:true,passive:true})
 const observer=new MutationObserver(checkReady)
 if($('station'))observer.observe($('station'),{attributes:true,attributeFilter:['data-screen','data-listening','data-ambient']})
 for(const [target,field] of [[document.body,'class'],[$('cafe'),'data-playing'],[$('chat'),'hidden'],[$('poll'),'hidden']])
  observer.observe(target,{attributes:true,attributeFilter:target===$('chat')?[field,'data-feedback']:[field]})
 window.addEventListener('focus',()=>sample(true))
 window.addEventListener('blur',()=>sample())
 function resume(){configure();sample(visible());checkReady()}
 document.addEventListener('visibilitychange',()=>{resume();flush()})
 window.addEventListener('pagehide',()=>{sample();away=true;flush()})
 window.addEventListener('pageshow',()=>{away=false;mark=Date.now();resume()})
 $('usagePrivacy').hidden=false
 configure()
 return {
  allowed:()=>enabled&&!blocked(),
  exit(){if(enabled&&visible())add('focus_exit')},
  timerSave(){if(enabled&&visible())add('timer_save')},
  resetSave(){if(enabled&&visible())add('reset_save')},
  timer(mode,deadline){
   if((deadline||0)===timerUntil)return
   if(enabled&&timerUntil&&Date.now()>=timerUntil&&session==='timer_s')add('work_done',1,'tea')
   if(enabled&&opened&&deadline&&mode==='work'&&!converted&&typeof teaSource!=='undefined'&&teaSource.via){
    add(teaSource.via+'_start',1,'tea');converted=true
   }
   sample();timerUntil=deadline||0;session=mode==='work'?'timer_s':'break_s'
  },
  feedbackSubmission(){
   if(!enabled||!visible())return
   const ticket=cycle,where=view()
   return ()=>{if(enabled&&cycle===ticket)add('feedback_send',1,where)}
  },
  submission(){
   if(!enabled||!visible())return
   const ticket=cycle,where=view()
   return ()=>{if(enabled&&cycle===ticket)add('chat_send',1,where)}
  }
 }
}

var siteUsage
if(production)try{siteUsage=setupUsage()}catch{}
async function visitorCount(register=false){
 if(!siteUsage?.allowed())register=false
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
   for(const b of choices)b.setAttribute('aria-pressed',String(!room.hasAttribute?.('data-event')&&!room.classList?.contains('custom')&&b.dataset.window===mode))
   const label=$('regularLabel')
   label.textContent=target?(active?'Codex reset':personal?'My reset':'Reset estimate')+' · '+(target-now()>86400000?rowFmt.format(target):new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(target)):active?(status==='Synced'?'No reset time for this window':status):'Waiting for a reset sample'
   $('myWindow').hidden=!!active
   label.title=target?stamp(target):''
   $('myWindow').textContent=personal?'Edit my time':'Set my time'
  }
  const hours=target?Math.floor(Math.max(0,target-now())/3600000):0
  const days=Math.floor(hours/24),rest=hours%24
  const words=[days?days+(days===1?' day':' days'):'',rest?rest+(rest===1?' hour':' hours'):''].filter(Boolean).join(' ')||'under 1 hour'
  const message=target?'Reset in '+words:'No reset estimate'
  const windowLabel=mode==='weekly'?'Weekly':'5h'
  if($('focusReset')&&$('focusReset').textContent!==message)$('focusReset').textContent=message
  if($('focusWindow')&&$('focusWindow').textContent!==windowLabel)$('focusWindow').textContent=windowLabel
  if(!target){
   if(digits!=='empty'){
    digits='empty';face.setAttribute('data-digits','--:--:--');face.textContent='— — : — — : — —';face.setAttribute('aria-label','No estimate available')
   }
   if(!active&&!busy&&!document.hidden)sync()
   return
  }
  const remaining=Math.max(0,Math.ceil((target-now())/1000))
  const time=[Math.floor(remaining/3600),Math.floor(remaining/60)%60,remaining%60].map(pad).join(':')
  if(digits!==time){
   digits=time
   face.setAttribute('data-digits',time)
   if(mode==='weekly'&&!personal){
    if(face.textContent!==words)face.textContent=words
   }else face.innerHTML=pixels(time)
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
   if(e.isTrusted&&typeof siteUsage!=='undefined')siteUsage?.resetSave()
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
 return {receive,draw,selection:()=>mode,cycle(){mode=mode==='weekly'?'fiveHour':'weekly';save();draw()}}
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

// The chat has its own ephemeral identity. No votes, clock data or visitor IDs
// are attached. Only the panel reads history. The floor uses live messages.
function setupTeaChat(){
 const speechBus=typeof roomSpeech==='undefined'?null:roomSpeech
 const panel=$('chat'),bubbles=[$('bubble'),$('focusBubble')]
 if(!panel||!bubbles.every(Boolean))return
 const chatSeen=typeof teaNewFeature==='function'?teaNewFeature('chat-feedback-v1',...bubbles):null
 // Private feedback uses its own draft, endpoint and retry key. It never calls
 // the chat writer or carries an alias, seat, pairing code or activity token.
 const roomTab=$('chatTab'),privateTab=$('feedbackTab'),form=$('feedbackForm')
 const feedback=$('feedbackText'),submit=$('feedbackSend'),notice=$('feedbackStatus')
 const feedbackSeen=typeof teaNewFeature==='function'?teaNewFeature('private-feedback-v1',privateTab):null
 let privateMode=false,pending=false,nonce='',previous='',message='',outcome='',availableAt=0,countdown
 const privateActive=()=>privateMode&&!panel.hidden&&!document.hidden
 function writeState(){
  clearTimeout(countdown)
  if(!privateActive())return
  const text=feedback.value.trim(),size=[...text].length,wait=Math.ceil((availableAt-Date.now())/1000)
  const invalid=size>1000?'Use up to 1,000 characters.':
   text&&(!/[^\s\p{Cf}\p{M}]/u.test(text)||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\p{Cs}]/u.test(text))?'Use plain text.':''
  feedback.readOnly=pending
  feedback.setAttribute('aria-invalid',String(!!invalid))
  $('feedbackCount').textContent=size+'/1000'
  submit.disabled=pending||!size||!!invalid||wait>0
  submit.textContent=pending?'Sending…':'Send feedback'
  notice.textContent=invalid||(pending?'':wait>0?'Try again in '+wait+'s.':message)
  notice.toggleAttribute('data-error',!!invalid||outcome==='error')
  notice.toggleAttribute('data-sent',outcome==='sent'&&!invalid)
  if(wait>0)countdown=setTimeout(writeState,Math.min(1000,Math.max(1,availableAt-Date.now()+5)))
 }
 feedback.oninput=()=>{message=outcome='';writeState()}
 form.onsubmit=async e=>{
  e.preventDefault()
  if(!privateActive()||pending)return
  writeState()
  if(submit.disabled)return
  const text=feedback.value.trim()
  if(!nonce||text!==previous){
   nonce=globalThis.crypto?.randomUUID?.()||''
   previous=text
  }
  if(!nonce){message='Open Tibo Time in a secure browser.';outcome='error';writeState();return}
  const confirmFeedback=e.isTrusted&&typeof siteUsage!=='undefined'?siteUsage?.feedbackSubmission?.():null
  const task=new AbortController(),timeout=setTimeout(()=>task.abort(),12000)
  pending=true;message=outcome='';writeState()
  try{
   const res=await fetch(new URL('/feedback',cloudFeed),{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text,nonce}),
    credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:task.signal
   })
   const result=await res.json()
   if((res.status===200||res.status===201)&&result?.ok===true){
    nonce=previous=''
    if(feedback.value.trim()===text)feedback.value=''
    message='Sent privately to Toby. Thank you!';outcome='sent'
    try{confirmFeedback?.()}catch{}
   }else if(res.status===429){
    availableAt=Date.now()+Math.max(1000,Math.min(3600000,Number(result?.retryAfterMs)||30000))
    outcome='error'
   }else if(res.status===400||res.status===413){
    message='Use up to 1,000 characters of plain text.';outcome='error'
   }else throw Error('Not confirmed')
  }catch{
   message='Delivery unconfirmed. Try again.';outcome='error'
  }finally{
   clearTimeout(timeout);pending=false;writeState()
  }
 }
 function selectMode(next){
  if(privateMode!==next){
   stop()
   clearTimeout(countdown)
   privateMode=next
  }
  panel.toggleAttribute('data-feedback',next)
  roomTab.setAttribute('aria-pressed',String(!next))
  privateTab.setAttribute('aria-pressed',String(next))
  $('chatRoom').hidden=next;form.hidden=!next
  if(next)feedbackSeen?.()
  else token||=globalThis.crypto?.randomUUID?.()||''
  resume()
 }
 function switchTo(next){
  selectMode(next)
  if(matchMedia('(pointer: fine)').matches)(next?feedback:input).focus({preventScroll:true})
 }
 roomTab.onclick=()=>switchTo(false)
 privateTab.onclick=()=>switchTo(true)
 const demo=$('demoChat')
 if(demo)demo.onclick=()=>{if(panel.hidden)toggle(true,true,true);else switchTo(true)}
 const input=$('note'),list=$('messages'),body=$('chatBody'),send=$('send')
 const muted=new Set(),ttl=30*60*1000
 let token='',name='',records=[],signature='',offset=0,ready=0
 let poll=0,expiry=0,alarm=0,reading=null,sending=false,connected=false,failed=0,error=''
 const active=()=>!privateMode&&!panel.hidden&&!document.hidden
 function state(){
  clearTimeout(alarm)
  if(!active())return
  const raw=input.value.trim(),n=[...raw].length,wait=Math.max(0,ready-Date.now())
  const invalid=n>180?'Please shorten your note.':
   raw&&(!/[^\s\p{Cf}\p{M}]/u.test(raw)||/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(raw.replaceAll('\u200d',''))||/<[A-Za-z/!?]/.test(raw))?'Use plain text on one line.':''
  send.disabled=!n||!!invalid||!!wait||sending||!token||!connected
  $('remaining').textContent=n+'/180'
  $('hint').classList.toggle('over',!!(invalid||error))
  $('chatStatus').textContent=invalid||error||(sending?'Sending…':failed?'Reconnecting…':
   !token?'Read only in this browser':!connected?'Connecting…':
   wait?'Send again in '+Math.ceil(wait/1000)+'s':'Public in room · up to 30 min')
  if(wait)alarm=setTimeout(state,Math.min(1000,wait+5))
 }
 function draw(force=false){
  clearTimeout(expiry)
  if(!active())return
  const now=Date.now()+offset
  records=records.filter(m=>m.at+ttl>now)
  const rows=records.filter(m=>!muted.has(m.name))
  if(records.length)expiry=setTimeout(()=>draw(),Math.max(5,Math.min(...records.map(m=>m.at))+ttl-now+5))
  $('unmuteGuests').hidden=!muted.size
  $('myName').textContent=name?'You · '+name:'Anonymous guest'
  $('emptyChat').hidden=!!rows.length
  $('chatWelcome').textContent=failed?'Trying to reconnect…':!connected?'Connecting…':records.length?'Guests muted':'Say hi to the room'
  $('chatDescription').textContent=failed?'Chat is unavailable. We’ll try again shortly.':records.length?'Unmute guests to see their messages.':'Public reset guesses help estimate timing. Choose Feedback to write privately to Toby.'
  const next=name+'|'+rows.map(m=>m.id).join(',')
  if(!force&&signature===next)return
  const toEnd=force||!list.children.length||body.scrollHeight-body.scrollTop-body.clientHeight<44
  signature=next
  list.replaceChildren()
  for(const m of rows){
   const article=document.createElement('article'),head=document.createElement('div')
   const user=document.createElement('strong'),time=document.createElement('time'),text=document.createElement('p')
   const own=m.name===name
   head.className='byline'
   user.textContent=m.name+(own?' · You':'')
   user.classList.toggle('me',own)
   time.textContent=new Date(m.at).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})
   head.append(user,time)
   if(!own){
    const mute=document.createElement('button')
    mute.textContent='Mute';mute.type='button'
    mute.setAttribute('aria-label','Mute '+m.name)
    mute.onclick=()=>{muted.add(m.name);speechBus?.mute(m.name,true);draw();$('unmuteGuests').focus({preventScroll:true})}
    head.append(mute)
   }
   text.textContent=m.text;text.dir='auto'
   article.append(head,text);list.append(article)
  }
  if(toEnd)body.scrollTop=body.scrollHeight
 }
 function cancelRead(){
  clearTimeout(poll)
  reading?.abort()
  reading=null
 }
 function stop(){
  cancelRead();clearTimeout(expiry);clearTimeout(alarm)
  records=[];signature='';list.replaceChildren();connected=false
 }
 // The server returns the entire 40-message tail after a send or read. Never
 // retry a write automatically, even if the response was lost.
 async function sync(text,confirmSend){
  if(!active()||sending)return
  const post=text!==undefined
  cancelRead()
  const task=new AbortController()
  if(post){sending=true;error='';state()}else reading=task
  const timeout=setTimeout(()=>task.abort(),9000)
  try{
   const options={credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',redirect:'error',signal:task.signal}
   if(post)Object.assign(options,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,text:text.trim(),...speechBus?.address()})})
   const res=await fetch(new URL('/chat',cloudFeed),options),data=await res.json()
   if(!post&&reading!==task)return
   if(post&&res.status===429){
    ready=Date.now()+Math.min(60000,Math.max(1000,Number(data.retryAfterMs)||4000))
    return
   }
   if(post&&res.status===400){error='Use one line of plain text.';return}
   if(!res.ok||!Number.isSafeInteger(data.serverNow)||!Array.isArray(data.messages)||
    !data.messages.every(m=>Number.isSafeInteger(m?.id)&&Number.isSafeInteger(m.at)&&typeof m.name==='string'&&typeof m.text==='string')||
    (post&&typeof data.name!=='string'))throw Error('Chat unavailable')
   if(post){
    confirmSend?.()
    name=data.name
    if(data.voice?.mine===true) speechBus?.relay([data.voice],data.serverNow)
    if(input.value===text)input.value=''
    ready=Date.now()+4000
   }
   if(active()){
    offset=data.serverNow-Date.now()
    records=data.messages.slice(-40);failed=0;connected=true
    draw(post)
   }
  }catch{
   if(!post&&reading!==task)return
   if(post)error='Send unconfirmed. Check before retrying.'
   failed=Math.min(4,failed+1)
   connected=false
   draw()
  }finally{
   clearTimeout(timeout)
   if(post)sending=false
   else if(reading!==task)return
   else reading=null
   if(active()){
    state()
    const delay=failed?Math.min(120000,8000*2**(failed-1)):15000
    poll=setTimeout(()=>sync(),delay+Math.round(Math.random()*1000))
   }
  }
 }
 function fit(){
  if(panel.hidden||document.hidden)return
  const viewport=window.visualViewport,h=viewport?.height||window.innerHeight
  panel.style.setProperty('--chatH',h+'px')
  panel.style.setProperty('--chatY',(viewport?.offsetTop||0)+'px')
  panel.classList.toggle('short',h<420)
 }
 function resume(){
  if(privateMode){fit();writeState();return}
  if(!active()){stop();return}
  fit();draw();state()
  if(!reading&&!sending)sync()
 }
 function toggle(on,restore=true,toPrivate=false){
  if(on===!panel.hidden)return
  panel.hidden=!on
  if(on)chatSeen?.()
  for(const bubble of bubbles){
   bubble.setAttribute('aria-expanded',String(on))
   bubble.setAttribute('aria-label',on?'Hide anonymous chat':'Open anonymous chat')
  }
  const handle=on?'addEventListener':'removeEventListener'
  for(const event of ['resize','scroll'])window.visualViewport?.[handle](event,fit)
  document[handle]('visibilitychange',resume)
  window[handle]('pagehide',stop)
  window[handle]('pageshow',resume)
  if(on){
   failed=0
   switchTo(toPrivate)
   if(!matchMedia('(pointer: fine)').matches)$('closeChat').focus({preventScroll:true})
  }else{
   clearTimeout(countdown)
   stop()
   if(restore)bubbles[document.body.classList.contains('focus')?1:0].focus({preventScroll:true})
  }
 }
 speechBus?.onFocus(()=>toggle(false,false))
 for(const bubble of bubbles)bubble.onclick=()=>toggle(panel.hidden)
 $('closeChat').onclick=()=>toggle(false)
 panel.onkeydown=e=>{
  if(e.key==='Escape'&&!e.isComposing){e.preventDefault();e.stopPropagation();toggle(false)}
 }
 $('unmuteGuests').onclick=()=>{muted.clear();speechBus?.mute(null,false);draw(true);input.focus({preventScroll:true})}
 input.oninput=()=>{error='';state()}
 $('post').onsubmit=e=>{
  e.preventDefault()
  if(!active())return
  state()
  if(send.disabled)return
  sync(input.value,e.isTrusted&&typeof siteUsage!=='undefined'?siteUsage?.submission():null)
  input.focus({preventScroll:true})
 }
}
setupTeaChat()

// Public media links only. No HTML, custom iframe sources, redirects or network I/O.
// Construct both destinations from an allowlisted provider and validated path parts.
function teaParseMedia(value){
 if(typeof value!=='string'||value.length>4096)return null
 let s=value.trim()
 // Bilibili's Share button can copy a title alongside its one URL.
 const share=/^[^<>]*?[\s】：](https:\/\/(?:(?:www|m)\.)?bilibili\.com\/video\/[^\s<>]+)$/i.exec(s)
 if(share&&!s.slice(0,-share[1].length).includes('://'))s=share[1]
 if(!/^https:\/\/[a-z0-9.-]+\//i.test(s)||/[\s\\<>"\x00-\x1f\x7f]/.test(s))return null
 const path=s.split(/[?#]/,1)[0]
 if(/\/(?:\.|%2e){1,2}(?:\/|$)|%2f|%5c/i.test(path))return null
 let u
 try{u=new URL(s)}catch{return null}
 if(u.protocol!=='https:'||u.port||u.username||u.password)return null
 const host=u.hostname,p=u.pathname.replace(/\/$/,''),q=u.searchParams
 const item=(kind,label,url,embed)=>({kind,label,url,embed})
 const time=raw=>{
  if(!raw||raw.length>20)return 0
  const hms=/^(?:(\d{1,3})h)?(?:(\d{1,5})m)?(?:(\d{1,6})s?)?$/.exec(raw)
  if(!hms)return 0
  const n=Number(hms[1]||0)*3600+Number(hms[2]||0)*60+Number(hms[3]||0)
  return n>0&&n<=604800?n:0
 }
 if(['www.youtube.com','youtube.com','m.youtube.com','music.youtube.com','youtu.be','www.youtube-nocookie.com'].includes(host)){
  const short=host==='youtu.be',embedOnly=host==='www.youtube-nocookie.com'
  if(embedOnly&&!p.startsWith('/embed/'))return null
  const playlist=!short&&['/playlist','/embed','/embed/videoseries'].includes(p)
  const id=short?p.slice(1):p==='/watch'?q.get('v'):/^\/(?:shorts|live|embed)\/([a-zA-Z0-9_-]+)$/.exec(p)?.[1]
  const video=playlist?'':id
  if(!playlist&&(!video||!/^[a-zA-Z0-9_-]{11}$/.test(video)))return null
  const raw=q.get('list'),list=raw&&/^[a-zA-Z0-9_-]{10,128}$/.test(raw)?raw:''
  if(!video&&!list)return null
  const start=time(q.get('t')||q.get('start')||(/^#t=([^&]+)/.exec(u.hash)?.[1]))
  const web=new URL(video?'https://www.youtube.com/watch':'https://www.youtube.com/playlist')
  const player=new URL('https://www.youtube.com/embed'+(video?'/'+video:''))
  if(video)web.searchParams.set('v',video)
  if(list){
   web.searchParams.set('list',list)
   player.searchParams.set('listType','playlist')
   player.searchParams.set('list',list)
  }
  if(start){web.searchParams.set('t',start+'s');player.searchParams.set('start',String(start))}
  for(const [key,val] of [['controls','1'],['playsinline','1'],['autoplay','0'],['enablejsapi','1']])player.searchParams.set(key,val)
  const result=item('youtube','YouTube',web.href,player.href)
  if(video)result.video=video
  if(list)result.list=list
  if(start)result.start=start
  return result
 }
 if(['www.bilibili.com','m.bilibili.com','bilibili.com','player.bilibili.com'].includes(host)){
  let id
  if(host==='player.bilibili.com'&&p==='/player.html'){
   if(q.has('episodeId')||q.has('seasonId'))return null
   id=q.get('bvid')||('av'+q.get('aid'))
  }else if(host!=='player.bilibili.com')id=/^\/video\/([^/]+)$/.exec(p)?.[1]
  if(!id||! /^(?:BV[A-Za-z0-9]{10}|av[1-9][0-9]{0,15})$/.test(id))return null
  const web=new URL('https://www.bilibili.com/video/'+id+'/')
  const player=new URL('https://player.bilibili.com/player.html')
  if(id.startsWith('BV'))player.searchParams.set('bvid',id)
  else player.searchParams.set('aid',id.slice(2))
  const page=q.get('p'),start=time(q.get('t'))
  if(page&&/^[1-9][0-9]{0,4}$/.test(page)){web.searchParams.set('p',page);player.searchParams.set('p',page)}
  if(start){web.searchParams.set('t',String(start));player.searchParams.set('t',String(start))}
  player.searchParams.set('autoplay','0')
  player.searchParams.set('danmaku','0')
  const result=item('bilibili','Bilibili',web.href,player.href)
  if(start)result.start=start
  return result
 }
 if(host==='open.spotify.com'){
  const m=/^\/(?:intl-[a-z]{2}(?:-[A-Za-z]{2})?\/)?(?:embed\/)?((?:track|playlist|album|episode|show)\/[A-Za-z0-9]{22})$/.exec(p)
  return m?item('spotify','Spotify','https://open.spotify.com/'+m[1],'https://open.spotify.com/embed/'+m[1]):null
 }
 if(['soundcloud.com','www.soundcloud.com','m.soundcloud.com'].includes(host)){
  const m=/^\/([a-zA-Z0-9_-]{1,100})\/(?:sets\/)?[a-zA-Z0-9_-]{1,160}$/.exec(p)
  if(!m||/^(?:discover|you|stream|search|charts|stations|settings|upload|pages|go|login|oauth|connect)$/i.test(m[1])||p.endsWith('/sets'))return null
  const url='https://soundcloud.com'+p
  return item('soundcloud','SoundCloud',url,'https://w.soundcloud.com/player/?url='+encodeURIComponent(url)+'&auto_play=false&show_comments=false')
 }
 if(host==='music.apple.com'||host==='embed.music.apple.com'){
  const m=/^\/([a-zA-Z]{2})\/(album|song|playlist)\/(?:([^/]{1,900})\/)?([^/]+)$/.exec(p)
  if(!m)return null
  const [,region,kind,title,id]=m
  if(kind==='playlist'?!/^pl\.[a-zA-Z0-9_-]{5,128}$/.test(id):!/^[1-9]\d{0,15}$/.test(id))return null
  let slug=''
  if(title){
   try{slug=decodeURIComponent(title)}catch{return null}
   if(/[\x00-\x1f\x7f\/\\<>"?#%]/.test(slug)||slug.length>240)return null
   slug=encodeURIComponent(slug).replace(/'/g,'%27')+'/'
  }
  let dest='/'+region.toLowerCase()+'/'+kind+'/'+slug+id
  const song=q.get('i')
  if(kind==='album'&&song&&/^[1-9]\d{0,15}$/.test(song))dest+='?i='+song
  return item('apple','Apple Music','https://music.apple.com'+dest,'https://embed.music.apple.com'+dest)
 }
 if(host==='vimeo.com'||host==='www.vimeo.com'||host==='player.vimeo.com'){
  const id=(host==='player.vimeo.com'?/^\/video\/([1-9]\d{0,11})$/:/^\/([1-9]\d{0,11})$/).exec(p)?.[1]
  if(!id||q.has('h'))return null
  return item('vimeo','Vimeo','https://vimeo.com/'+id,'https://player.vimeo.com/video/'+id+'?autoplay=0&dnt=1')
 }
 return null
}

// Only the path code is sent for optional short-link resolution.
function teaBiliCode(value){
 if(typeof value!=='string'||value.length>4096)return ''
 const s=value.trim()
 const m=/(?:^|[\s】：])https:\/\/b23\.tv\/([a-zA-Z0-9]{4,24})\/?(?:\?[A-Za-z0-9._%&=+-]+)?$/i.exec(s)
 if(!m||s.slice(0,m.index).includes('://')||/[<>\\"]/.test(s))return ''
 return m[1]
}

// A two-seat listening session uses the same short-lived admission as the desks.
// No media URL is sent to the room until the host chooses Listen together.
function teaListenSession(ui){
 let seat='',pair=false,role='',group='',rev=0,timer,posting=false,dirty=false,failed=0
 let sent,stopSignal,ignored=false,available=false,joining=false
 const interval=delay=>{clearTimeout(timer);if(role)timer=setTimeout(pulse,delay)}
 const origin=new URL('/listen',cloudFeed)
 async function call(id,party,state,signal){
  const r=await fetch(origin,{method:'POST',credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',redirect:'error',
   headers:{'Content-Type':'application/json'},body:JSON.stringify({id,party,state}),signal:signal||AbortSignal.timeout(7000)})
  if(!r.ok)throw Object.assign(Error('Listen unavailable'),{status:r.status})
  return r.json()
 }
 function clear(send=true){
  const id=seat,p=group,host=role==='host'
  clearTimeout(timer);rev++;role=group='';dirty=posting=joining=false;sent=null;failed=0
  stopSignal?.abort()
  if(send&&host&&id&&p)call(id,p,null).catch(()=>{})
  ignored=available
  ui.mode('',pair);ui.offer(false)
 }
 function describe(body){
  const state=body?.state,media=state&&teaParseMedia(state.url)
  if(!media||!Number.isFinite(state.position)||!Number.isFinite(state.at)||!Number.isFinite(body.now))return null
  return {media,position:state.position+(state.playing?Math.max(0,Math.min(95000,body.now-state.at))/1000:0),
   playing:state.playing===true,index:state.index||0,at:state.at,received:Date.now()}
 }
 async function pulse(){
  if(!role||posting)return
  if(!seat||group!==teaParty){clear(false);return}
  const turn=rev,host=role==='host'
  posting=true;dirty=false
  const update=host?ui.snapshot():undefined
  if(host&&!update){clear();return}
  const abort=stopSignal=new AbortController(),timeout=setTimeout(()=>abort.abort(),7200)
  let delay=host?26000:4000
  try{
   const body=await call(seat,group,update,abort.signal)
   if(rev!==turn)return
   if(group!==teaParty){clear(false);return}
   failed=0
   if(host){
    if(!body.mine)throw Object.assign(Error('Busy'),{status:409})
    sent={...update,local:Date.now()}
    ui.mode(role,body.paired)
   }else{
    const next=describe(body)
    if(!next||body.mine||!body.paired){clear(false);ui.note('Your friend stopped sharing. You can keep listening.');return}
    ui.follow(next)
   }
  }catch(error){
   if(rev!==turn)return
   if(error.status===409||error.status===400||++failed>=4){
    clear(false)
    ui.note(error.status===409?'Your friend is already sharing. Join their session instead.':'Couldn’t connect. Reopen your seat invite and try again.')
    if(error.status===409){ignored=false;ui.offer(true)}
    return
   }
   delay=failed*1300
   if(failed>1)ui.note('Reconnecting to your friend…')
  }finally{
   clearTimeout(timeout)
   if(rev===turn){posting=false;interval(dirty?200:delay)}
  }
 }
 function changed(){
  if(role!=='host')return
  if(posting){dirty=true;return}
  interval(260)
 }
 async function join(){
  if(joining||role||!seat||!teaParty)return
  joining=true
  const turn=rev,id=seat,p=teaParty
  try{
   const body=await call(id,p)
   if(turn!==rev||seat!==id||teaParty!==p)return
   const next=describe(body)
   if(!next||body.mine||!body.paired)throw Error()
   role='guest';group=teaParty;failed=0
   ui.offer(false)
   ui.follow(next,true);ui.mode(role,true)
   interval(4000)
  }catch{
   if(turn!==rev||seat!==id||teaParty!==p)return
   clear(false);ui.failed('Your friend’s session is unavailable.')
  }finally{if(turn===rev)joining=false}
 }
 document.addEventListener('visibilitychange',()=>{
  if(!document.hidden&&role)interval(500)
 })
 return {
  changed,join,leave:clear,
  hideOffer(){ignored=true;ui.offer(false)},
  host(){
   if(role||joining)return
   if(!seat||!teaParty){ui.note('Waiting for your seat. Try again in a moment.');return}
   role='host';group=teaParty;failed=0
   ui.offer(false);ui.mode(role,pair,true)
   pulse()
  },
  // Some YouTube seeks do not change the player state. Publish only a
  // meaningful deviation from the last running clock, never a 1 Hz heartbeat.
  checkSeek(){
   if(role!=='host'||posting||!sent)return
   const state=ui.snapshot()
   if(!state||state.url!==sent.url)return
   const expected=sent.position+(sent.playing?(Date.now()-sent.local)/1000:0)
   if(state.index!==sent.index||Math.abs(state.position-expected)>3)changed()
  },
  role:()=>role,
  presence(id,peer){
   if(id&&seat&&id!==seat&&role)clear(false)
   if(id)seat=id
   if(!id)return
   const changedPair=pair!==!!peer
   pair=!!peer
   if(group&&group!==teaParty){clear(false);return}
   if(!peer?.listening)ignored=false
   available=!!peer?.listening
   ui.offer(available&&!ignored&&!role)
   if(role==='host'&&changedPair&&sent)ui.mode(role,pair)
   if(role==='guest'&&!pair)interval(250)
  }
 }
}

let teaYTReady
function teaYouTubeAPI(){
 if(window.YT?.Player)return Promise.resolve(window.YT)
 if(teaYTReady)return teaYTReady
 teaYTReady=new Promise((resolve,reject)=>{
  const s=document.createElement('script')
  let timer
  function fail(){clearTimeout(timer);s.remove();teaYTReady=null;reject(Error('Player API unavailable'))}
  timer=setTimeout(fail,14000)
  s.src='https://www.youtube.com/iframe_api'
  s.referrerPolicy='strict-origin-when-cross-origin'
  s.onerror=fail
  const old=window.onYouTubeIframeAPIReady
  window.onYouTubeIframeAPIReady=()=>{
   clearTimeout(timer)
   if(window.YT?.Player)resolve(window.YT)
   else fail()
   try{old?.()}catch{}
  }
  document.head.append(s)
 })
 return teaYTReady
}

// Attach to the user's existing YouTube embed. Only an accepted invitation
// calls follow(). The official controls stay available throughout.
function teaLinkYT(frame,media,events){
 let player,ready=false,dead=false,blocked=false,waiting=null,reported='',audible=false
 let lastSeek=-Infinity,lastPlay=-Infinity,lastSwitch=-Infinity,lastIndex=-1,failed=false,cue=''
 const note=text=>{if(!dead)events.note(text)}
 function playing(on){
  if(on===audible)return
  audible=on;events.playing(on)
 }
 function fail(){
  if(dead||failed)return
  failed=true;ready=false;waiting=null;playing(false)
  note('YouTube sync is unavailable. Try the player controls or open the link on YouTube.')
 }
 function read(){
  if(dead||!ready||!player)return null
  try{
   const state=player.getPlayerState(),pos=player.getCurrentTime()
   const i=media.list?player.getPlaylistIndex?.():0
   return {state,index:Number.isSafeInteger(i)&&i>=0?i:0,
    position:Number.isFinite(pos)&&pos>=0?pos:0}
  }catch{return null}
 }
 function snapshot(){
  const s=read()
  return s?{playing:s.state===1,index:s.index,position:s.position}:null
 }
 function apply(){
  if(!waiting||blocked||failed||dead)return
  const s=read()
  if(!s)return
  const next=waiting,now=Date.now()
  waiting=null
  const age=Number.isFinite(next.received)?Math.max(0,now-next.received):0
  if(age>95000)return
  if(s.state===3){waiting=next;return}
  const position=next.position+(next.playing?age/1000:0)
  try{
   const playlist=media.list&&player.getPlaylist?.()
   // A different item or an out-of-range clock can be an interstitial.
   // Leave it alone and wait for another regular host update.
   const expected=media.list?playlist?.[s.index]:media.video
   const current=player.getVideoUrl?.()
   if(current&&expected){
    const id=/[?&]v=([a-zA-Z0-9_-]{11})(?:&|#|$)/.exec(current)?.[1]
    if(id&&id!==expected)return
   }
   if(media.list&&next.index!==s.index){
    if(playlist?.length&&next.index>=playlist.length)return
    if(now-lastSwitch<6000&&next.index===lastIndex){waiting=next;return}
    lastSwitch=now;lastIndex=next.index
    if(next.playing){
     waiting=next
     player.playVideoAt(next.index)
    }else{
     player.cuePlaylist({listType:'playlist',list:media.list,index:next.index,startSeconds:position})
    }
    return
   }
   const duration=player.getDuration?.()
   if(duration>0&&position>duration+1)return
   const drift=Math.abs(position-s.position)
   if(!next.playing&&s.state===1)player.pauseVideo()
   // seekTo can start a cued player. Never request it while waiting paused.
   if(!next.playing&&s.state!==1&&s.state!==2){
    const key=s.index+':'+Math.floor(position)
    if(drift>.75&&key!==cue&&now-lastSeek>=6000){
     cue=key;lastSeek=now
     if(media.list)player.cuePlaylist({listType:'playlist',list:media.list,index:s.index,startSeconds:position})
     else if(media.video)player.cueVideoById?.({videoId:media.video,startSeconds:position})
    }
    return
   }
   if(next.playing&&s.state===0&&duration>0&&position>=duration-1)return
   if(drift>(next.playing?3:.75)&&now-lastSeek>=6000){
    lastSeek=now
    player.seekTo(position,true)
   }
   if(next.playing&&s.state!==1&&now-lastPlay>=6000){
    lastPlay=now
    player.playVideo()
   }
  }catch{fail()}
 }
 function follow(next){
  if(dead||failed||!next||!Number.isFinite(next.position)||next.position<0||
     next.position>31536000||!Number.isSafeInteger(next.index)||next.index<0||next.index>100000||
     typeof next.playing!=='boolean'||next.media?.url&&next.media.url!==media.url)return
  waiting=next
  apply()
 }
 function stateChange(e){
  if(dead||failed||!ready)return
  const state=e.data
  playing(state===1)
  if(![0,1,2,5].includes(state))return
  if(state===1){blocked=false;cue=''}
  const key=state+':'+read()?.index
  if(key!==reported){reported=key;events.changed()}
  if(state===1&&waiting)apply()
 }
 function destroy(){
  if(dead)return
  dead=true;waiting=null;ready=false;playing(false)
  try{player?.destroy()}catch{}
  player=null
 }
 teaYouTubeAPI().then(YT=>{
  if(dead)return
  player=new YT.Player(frame,{events:{
   onReady(e){
    if(dead||failed)return
    player=e?.target||player;ready=true
    playing(read()?.state===1)
    apply()
   },
   onStateChange:stateChange,
   onError:fail,
   onAutoplayBlocked(){
    if(dead||failed||blocked)return
    blocked=true;playing(false)
    note('Press Play in the YouTube player to join your friend.')
   }
  }})
 }).catch(fail)
 return {destroy,snapshot,follow}
}

// Use a new key when a feature ships. Each dot clears only on first use.
function teaNewFeature(name,...buttons){
 const key='tibo-time.new.'+name
 const paint=v=>buttons.forEach(b=>b?.toggleAttribute?.('data-new',v))
 let seen=false
 try{seen=localStorage.getItem(key)==='1'}catch{}
 const refresh=()=>paint(!seen)
 refresh()
 window.addEventListener('storage',e=>{if(e.key===key&&e.newValue==='1'){seen=true;refresh()}})
 const dismiss=()=>{seen=true;refresh();try{localStorage.setItem(key,'1')}catch{}}
 dismiss.refresh=refresh
 return dismiss
}

// Only change the palette. Timers, seats and the media player stay mounted.
function setupRoomTheme(){
 const button=$('roomTheme'),root=document.documentElement
 if(!button||!root?.dataset)return
 const key='tibo-time.room-theme',system=window.matchMedia?.('(prefers-color-scheme: dark)')
 const meta=document.querySelector('meta[name="theme-color"]')
 const seen=teaNewFeature('room-theme-v1',button)
 let choice
 try{choice=localStorage.getItem(key)}catch{}
 function paint(){
  const dark=choice==='dark'||(choice!=='light'&&!!system?.matches)
  root.dataset.theme=dark?'dark':'light'
  button.setAttribute('aria-pressed',String(dark))
  button.title=dark?'Switch to light mode':'Switch to dark mode'
  if(meta)meta.content=dark?'#12121b':'#fcfaf7'
 }
 button.onclick=()=>{
  choice=root.dataset.theme==='dark'?'light':'dark'
  paint()
  seen()
  try{localStorage.setItem(key,choice)}catch{}
 }
 system?.addEventListener?.('change',paint)
 window.addEventListener('storage',e=>{
  if(e.key===key||e.key===null){choice=e.newValue;paint()}
 })
 paint()
}
setupRoomTheme()

function setupTeaLinks({station,expand,pauseLocal}){
 const entry=$('teaLink'),panel=$('linkPanel')
 if(!entry||!panel?.querySelector||!document.createElement)return null
 const form=$('linkForm'),input=$('linkInput'),play=$('linkPlay'),back=$('linkBack')
 const restore=$('linkExpand'),end=$('linkStop'),backLabel=$('linkBackLabel')
 const collapseSeen=teaNewFeature('minimize-v1',back)
 const together=$('listenTogether'),copy=$('listenCopy'),offer=$('listenOffer')
 const frameBox=$('linkFrame'),original=$('linkOriginal'),actions=together.parentElement
 const seen=teaNewFeature('links-v1',entry,$('musicToggle')),tried=teaNewFeature('listen-v1',together)
 const note=text=>{$('linkNote').textContent=text}
 const help='YouTube, Bilibili, Spotify, Apple Music, SoundCloud or Vimeo'
 let media,yt,check,started=0,request=0,paired=false,preparing=false
 // Keep the same document, provider controls and seat clock alive while collapsed.
 function size(mini){
  const active=!!media
  mini=active&&mini
  station.toggleAttribute('data-mini',mini)
  back.hidden=mini
  restore.hidden=!mini
  end.hidden=!active
  backLabel.textContent=active?'Minimize':'Radio'
  back.title=active?'Minimize and keep playing':'Back to radio'
  back.setAttribute('aria-label',back.title)
  if(active){
   $('miniSource').textContent=media.label
   restore.title='Expand '+media.label+' player'
   restore.setAttribute('aria-label',restore.title)
  }
  if(!active)back.removeAttribute('data-new')
  station.scrollTop=0
 }
 function minimize(){
  if(!media)return false
  if(!station.hasAttribute('data-mini')){
   collapseSeen()
   request++;play.disabled=false
   size(true)
   restore.focus({preventScroll:true})
  }
  return true
 }
 function open(focus=true){
  seen()
  expand(true)
  station.toggleAttribute('data-link',true)
  entry.setAttribute('aria-expanded','true')
  panel.hidden=false
  size(false)
  if(!media)note(help)
  if(focus){input.focus({preventScroll:true});input.select()}
 }
 function dispose(){
  clearInterval(check)
  yt?.destroy();yt=null
  station.removeAttribute('data-yt-playing')
  frameBox.replaceChildren()
 }
 function close(){
  if(panel.hidden)return
  request++;play.disabled=false
  session.leave()
  dispose()
  panel.hidden=actions.hidden=frameBox.hidden=original.hidden=true
  station.removeAttribute('data-link')
  station.removeAttribute('data-screen')
  entry.setAttribute('aria-expanded','false')
  original.removeAttribute('href')
  media=null
  size(false)
 }
 function description(role){
  if(!media)return help
  if(!role&&media.kind==='youtube')return 'Press Play in YouTube to start.'
  if(!role)return media.kind==='bilibili'?'Friends join at an estimated time. Pause separately.':''
  if(media.kind==='youtube')return role==='host'?'You control playback.':'Following your friend. Press Play if needed.'
  if(media.kind==='bilibili')return 'Shared start time. Play and pause separately.'
  return 'Same link, separate playback controls.'
 }
 function mode(role,pair,pending=false){
  paired=pair;preparing=pending
  together.textContent=role==='guest'?'Leave session':role==='host'?'Stop sharing':'Listen together'
  together.title=role==='guest'?'Keep listening on your own':role==='host'?'Stop sharing with your friend':'Copy an invite for one friend'
  copy.hidden=role!=='host'
  station.toggleAttribute('data-listening',!!role)
  note(pending?'Starting session…':role==='host'&&!pair?'Waiting for a friend to join.':description(role))
 }
 function mount(next,sync){
  dispose();pauseLocal()
  media=next
  const url=new URL(media.embed)
  const pos=sync?.position??media.start??0
  if(media.kind==='youtube'){
   const origin=window.origin||location.origin
   if(/^https?:\/\//.test(origin))url.searchParams.set('origin',origin)
   if(pos)url.searchParams.set('start',String(Math.floor(pos)))
   // Use the native play button. No scripted start for the local viewer.
   url.searchParams.set('autoplay','0')
  }else if(media.kind==='bilibili'){
   if(pos)url.searchParams.set('t',String(Math.floor(pos)))
   url.searchParams.set('autoplay','1')
  }else if(media.kind==='vimeo')url.searchParams.set('autoplay','1')
  else if(media.kind==='soundcloud')url.searchParams.set('auto_play','true')
  original.href=media.url
  original.textContent=media.label+' ↗'
  original.hidden=actions.hidden=frameBox.hidden=false
  station.toggleAttribute('data-screen',true)
  frameBox.dataset.kind=media.kind
  const mini=station.hasAttribute('data-mini')
  size(mini)
  if(!mini)collapseSeen.refresh()
  const frame=document.createElement('iframe')
  frame.title=media.label+' player'
  frame.allow='autoplay; encrypted-media; fullscreen; picture-in-picture'
  frame.allowFullscreen=true
  frame.referrerPolicy='strict-origin-when-cross-origin'
  frame.src=url.href
  frameBox.replaceChildren(frame)
  started=Date.now()-pos*1000
  input.value=media.url
  input.scrollLeft=0
  input.blur()
  mode(session.role(),paired,preparing)
  if(media.kind==='youtube'){
   yt=teaLinkYT(frame,media,{changed:session.changed,note,playing:on=>{
    station.toggleAttribute('data-yt-playing',on)
    if(on&&!session.role())note('')
   }})
   check=setInterval(session.checkSeek,2000)
  }
  session.changed()
 }
 const session=teaListenSession({
  snapshot(){
   if(!media)return null
   const state=yt?.snapshot()
   const bili=media.kind==='bilibili'
   return {url:media.url,...(state||{index:0,playing:bili,position:bili?Math.max(0,(Date.now()-started)/1000):media.start||0})}
  },
  mode,note,failed:toast,
  offer:on=>{offer.hidden=!on},
  follow(next,first){
   if(first){request++;play.disabled=false;open(false);tried()}
   if(first||next.media.url!==media?.url)mount(next.media,next)
   yt?.follow(next)
  }
 })
 function failure(text){
  note(text)
  input.focus({preventScroll:true})
  input.select()
 }
 form.onsubmit=async e=>{
  e.preventDefault()
  const value=input.value.trim(),turn=++request
  let next=teaParseMedia(value)
  const code=!next&&teaBiliCode(value)
  if(code){
   play.disabled=true;note('Opening Bilibili…')
   try{
    const result=await fetch(new URL('/resolve-bili',cloudFeed),{method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({code}),redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(6500)})
    const resolved=result.ok&&teaParseMedia((await result.json()).url)
    if(resolved?.kind==='bilibili')next=resolved
   }catch{}
   if(request!==turn)return
   play.disabled=false
   if(!next)return failure('Couldn’t open the short link. Paste the full bilibili.com video link.')
  }
  if(!next){
   if(!media){
    original.hidden=true
    try{
     const web=new URL(value)
     if(/^https:\/\//i.test(value)&&!web.username&&!web.password&&web.protocol==='https:'){
      original.href=web.href;original.textContent='Open original ↗';original.hidden=false
     }
    }catch{}
   }
   return failure('Try a public video or playlist from YouTube, Bilibili, Spotify, Apple Music, SoundCloud or Vimeo.')
  }
  if(session.role()==='guest')session.leave()
  mount(next)
 }
 input.oninput=()=>{
  request++;play.disabled=false
  if(!media){original.hidden=true;note(help)}
 }
 async function invite(url){
  try{
   await navigator.clipboard.writeText(url)
   toast('Invite copied. Send it to one friend.')
  }catch{
   if(!session.role())return
   dialog('Listen together','<p>Share this link with one friend.</p><input id="listenLink" readonly aria-label="Listening invitation">')
   const field=$('listenLink')
   field.value=url;field.focus();field.select()
  }
 }
 together.onclick=()=>{
  if(!media)return
  tried()
  if(session.role()){session.leave();return}
  const url=teaPairLink(teaInviteMinutes)
  // The Bilibili clock starts at mount. Sharing never restarts playback.
  session.host()
  if(session.role()==='host')invite(url)
 }
 copy.onclick=()=>invite(teaPairLink(teaInviteMinutes))
 $('listenJoin').onclick=()=>session.join()
 $('listenDismiss').onclick=session.hideOffer
 entry.onclick=()=>open()
 end.onclick=()=>{close();entry.focus({preventScroll:true})}
 back.onclick=()=>{if(!minimize())end.onclick()}
 restore.onclick=()=>{size(false);back.focus({preventScroll:true})}
 return {open,close,minimize,presence:session.presence}
}

if(typeof ttInbound!=='undefined'&&ttInbound)ttShowShared(ttInbound)

// Reset watch UI
// Verified bulletin for Pages during the Dec 30 D1 outage. Never simulate votes.
function teaDec31Notice(now){
 const at='2026-12-31T04:13:28.992Z',start=Date.parse('2026-12-31T08:00Z'),end=Date.parse('2026-12-31T22:10:14.680Z')
 if(now<Date.parse(at)||now>=end)return null
 const source={id:'2138488687654748540',at,text:'I had already scheduled another one. See you tomorrow.'}
 return {readOnly:true,signal:{kind:'event',round:'event-2138427656140116438-2026-12-30',
  source,notBefore:start,closesAt:end,reason:'Tibo scheduled another reset without giving an hour.'},
  windows:{tomorrow:[start,end]},allowed:[],history:[],counts:{},total:null,forecast:{chatCounts:{}}}
}
// Each prompt uses the four stable positions in a ballot. A timing
// announcement gets a separate round and its votes never adjust the clock.
function teaWatchPrompt(s,windows,now){
 if(s.kind==='weekly')return ['Reset this week?','Mon–Tue','Wed–Thu','Fri–Sun','Not this week']
 if(s.questionKind==='announced'&&s.confirmedAt)return ['Will yours be on time?','Early surprise','Right on time','Fashionably late','Just here for tea']
 const next=now>=windows.tomorrow[0]
 const tomorrow=!next&&(s.questionKind==='tomorrow'||s.notBefore>now&&s.notBefore<windows.tomorrow[1])
 const title=tomorrow?'Tomorrow?':next?'Is today the day?':s.notBefore>=windows.tomorrow[1]?'When’s the reset?':
  ({anytime:'When should Tibo press it?',soon:'How soon is “soon”?',day:'Is today the day?'})[s.questionKind]||'When’s the reset?'
 return [title,next?'Yesterday':'Today',next?'Today':tomorrow?'Yep, tomorrow':'Tomorrow',
  next?'After today':tomorrow?'Later than that':'Later','No clue, just tea']
}
// An explicit time always takes precedence over a popular guess.
function teaWatchTop(data,now){
 const s=data?.signal,f=data?.forecast
 if(s?.kind!=='event'||!s.source||!(s.closesAt>now))return null
 const when=t=>{
  teaWatchTop.fmt??=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
  return teaWatchTop.fmt.format(t)+' PT'
 }
 const slots=teaTomorrowSlots(data,now)
 let target=0,label='Reset watch',note='No reset time confirmed'
 if(s.confirmedAt>now){
  target=s.confirmedAt
  label=f.label
  note=when(target)
 }else if(s.approximateAt>now){
  target=s.approximateAt
  label='Tibo’s estimate'
  note='Around '+when(target)
 }else if(s.source.id==='2138488687654748540'&&!slots?.evening&&!data.timePoll?.total){
  target=s.notBefore>now?s.notBefore:0
  label=target?'Dec 31 starts in':'Dec 31 · Reset watch'
  note='Reset scheduled · Hour unknown'
 }else if(slots?.show){
  target=slots.target
  if(target){
   label=slots.day+' · '+slots.time
   note=(slots.leader?slots.share+'% picked '+slots.time:slots.fallback)+' · Unconfirmed'
  }else if(slots.evening){
   label='Dec 31 · Reset watch'
   note=slots.fallback+' · Unconfirmed'
  }
 }else if(f?.estimateAt>now&&(f.basis==='votes'||f.basis==='chat')){
  target=f.estimateAt
  label=(f.basis==='chat'?'Chat guess':'Poll guess')+' · '+f.label
  note='Window opens '+when(target)+' · Unconfirmed'
 }else if(s.notBefore>now){
  target=s.notBefore
  label=s.notBefore===data.windows.tomorrow[0]?'Tomorrow? · Until midnight PT':'Window opens '+when(target)
 }
 const left=Math.max(0,Math.ceil((target-now)/1000))
 const digits=left?[Math.floor(left/3600),Math.floor(left/60%60),left%60].map(n=>String(n).padStart(2,'0')).join(':'):'ANYTIME'
 return {round:s.round,id:s.source.id,digits,label,note,sixtySeven:!!slots?.evening}
}
// The server only offers this second ballot for a specific post.
// Date votes never become time votes, even when the calendar rolls over.
function teaTomorrowSlots(data,now){
 const s=data.signal,p=data.timePoll
 if(!p||s.kind!=='event'||s.confirmedAt||s.approximateAt||s.closesAt<=now)return null
 const [start,end]=data.windows.tomorrow
 const {noonAt,fourAt,counts,total,closesAt}=p
 // The evening round is separate from the noon/4 PM vote. Only a unique,
 // unexpired winning hour can set the clock. Never invent a time for Other.
 if(p.round==='time67-2138509638547222619-2026-12-30'){
  const {sixAt,sevenAt}=p
  if(!['event-2138509638547222619-2026-12-30','event-2138427656140116438-2026-12-30'].includes(s.round)||
   start!==Date.parse('2026-12-31T08:00Z')||sixAt!==start+18*3600000||sevenAt!==start+19*3600000||
   closesAt!==sixAt||sevenAt>=Math.min(end,s.closesAt)||
   ![counts?.six,counts?.seven,counts?.other,total].every(n=>Number.isSafeInteger(n)&&n>=0)||
   total!==counts.six+counts.seven+counts.other)return null
  const highest=Math.max(counts.six,counts.seven,counts.other)
  const tied=['six','seven','other'].filter(key=>counts[key]===highest)
  const winner=tied.length===1?tied[0]:null
  const winningAt=winner==='six'?sixAt:winner==='seven'?sevenAt:0
  const target=winningAt>now?winningAt:0
  const time=winner==='six'?'6 PM PT':winner==='seven'?'7 PM PT':'Other time'
  const fallback=winner==='other'?'Other time leads':winner?time+' has passed':total?'Time vote tied':
   now>=closesAt?'No winning time':'Vote for a time below'
  return {evening:true,day:now<start?'Tomorrow?':'Today?',show:true,target,time,winner,
   leader:target?winner:null,share:total?Math.round(100*highest/total):0,fallback,closed:now>=closesAt,
   choices:[['six','6 PM PT'],['seven','7 PM PT'],['other','Other time']],
   options:now>=closesAt?'Time vote closed':'6 PM, 7 PM or another time'}
 }
 if(!(start<noonAt&&noonAt<fourAt&&fourAt<end&&closesAt===noonAt)||
  ![counts?.noon,counts?.four,total].every(n=>Number.isSafeInteger(n)&&n>=0)||total!==counts.noon+counts.four)return null
 const winner=counts.noon===counts.four?null:counts.noon>counts.four?'noon':'four'
 const target=now>=fourAt?0:now>=noonAt||winner==='four'?fourAt:noonAt
 const leader=target&&winner&&target===p[winner+'At']?winner:null
 const fallback=now>=noonAt?'Next guess':total?'Tie · Earlier guess':'First guess'
 const time=target===noonAt?'12 PM PT':target?'4 PM PT':''
 return {day:now<start?'Tomorrow?':'Today?',show:total>0||!data.forecast.estimateAt||data.forecast.estimateAt===start,
  choices:[['noon','12 PM PT'],['four','4 PM PT']],
  target,time,winner,leader,fallback,share:leader?Math.round(counts[leader]/total*100):0,
  closed:now>=closesAt,options:now<noonAt?'12 PM or 4 PM PT':now<fourAt?'4 PM PT':'Both guesses have passed'}
}
function teaWatchView(data,now){
 const {signal:s,forecast:f,allowed,windows,counts}=data
 const weekly=s.kind==='weekly',confirmed=!!s.confirmedAt,closed=s.closesAt<=now
 const [heading,...labels]=teaWatchPrompt(s,windows,now)
 const options=['today','tomorrow','later','unsure'].map((key,index)=>{
  const end=windows[key]?.[1]
  const enabled=!closed&&allowed.includes(key)&&(confirmed||end==null||end>Math.max(s.notBefore||0,now))
  return {key,label:labels[index],enabled,count:counts[key],show:enabled||counts[key]>0}
 })
 const slots=teaTomorrowSlots(data,now)
 const left=Math.max(0,Math.ceil(((slots?.show?slots.target:s.confirmedAt||f.estimateAt||0)-now)/1000))
 const pad=n=>String(n).padStart(2,'0')
 const time=left>=86400?Math.floor(left/86400)+'d '+Math.floor(left/3600%24)+'h':
  [Math.floor(left/3600),Math.floor(left/60%60),left%60].map(pad).join(':')
 const chat=options.reduce((n,{key})=>n+(f.chatCounts[key]||0),0)
 const estimated=!closed&&!confirmed&&((f.basis==='votes'&&data.total>0)||(f.basis==='chat'&&chat>0))
 const minutes=Math.ceil(left/60)
 const wait=minutes<60?minutes+'m':Math.floor(minutes/60)+'h'+(minutes%60?' '+minutes%60+'m':'')
 const windowText=slots?.show?'':left?' · window starts in '+wait:''
 const detail=estimated?(f.basis==='chat'?'Chat guess':'Poll leader')+' · '+f.label+windowText:''
 const badge=confirmed?(left?time:'Reset time'):heading==='Tomorrow?'?'Tomorrow?':weekly?'Weekly poll':'Reset poll'
 return {heading,badge,options,chat,detail,time,closed,confirmed,slots}
}
// Keep the ballot on the room page. Changing the question never opens a
// dialog or moves focus. The separate rollout recap stays below the desks.
function teaWatchCards(view,v){
 const s=view.signal
 const lines=s.kind==='weekly'?['Off to a good start.','Midweek rescue.','Weekend plans saved.','See you Monday.']:
  v.confirmed?['Ahead of schedule.','Like clockwork.','Still watching.','I can wait.']:
  ['I’m out of tokens.','One more sleep.','One last prompt…','Just here for tea.']
 if(!v.confirmed&&s.kind!=='weekly'&&v.options[1].label==='Today')lines[1]='Today’s the day.'
 if(v.slots)lines[1]=v.slots.options
 const cards=v.options.filter(o=>o.show)
 const art=cards.length===4?['fire','button','cup','cat']:cards.length===3?['fire','cup','cat']:['fire','cat']
 return cards.map((o,i)=>{
  const icon=art[i]||'cat'
  const index=v.options.indexOf(o)
  return {...o,icon,label:o.label==='No clue, just tea'?'No clue':o.label,line:lines[index]}
 })
}
;(()=>{
 if(typeof document==='undefined'||typeof window==='undefined'||!document.getElementById||typeof cloudFeed==='undefined')return
 const panel=document.getElementById('ttWatchPoll')
 if(!panel?.querySelector||!document.body?.classList||!document.createElement)return
 const endpoint=new URL('/watch',cloudFeed),prefix='tibo-time.watch.'
 const memory=new Map()
 function read(key){try{return localStorage.getItem(prefix+key)||memory.get(key)}catch{return memory.get(key)}}
 function save(key,value){memory.set(key,value);try{localStorage.setItem(prefix+key,value)}catch{}}
 const get=selector=>panel.querySelector(selector)
 const status=get('.ttWatchStatus'),retry=get('.ttWatchRetry'),box=get('.choices')
 const info=get('#ttWatchInfo'),details=get('#ttWatchDetails'),swap=get('.ttWatchSwitch')
 const seen=typeof teaNewFeature==='function'?teaNewFeature('reset-watch-v1',info):null
 const timeBox=get('#ttTimePoll'),timeTitle=get('.ttTimeTitle')
 const timeButtons=[get('#ttSix'),get('#ttSeven'),get('#ttOther')]
 let timeSeen,timePhase,timeFeature
 const pt=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
 const stamp=at=>pt.format(new Date(at))+' PT'
 const votes=n=>n.toLocaleString('en-US')+(n===1?' vote':' votes')
 const rows=new Map()
 for(const key of ['today','tomorrow','later','unsure']){
  const btn=document.createElement('button')
  btn.type='button';btn.hidden=true
  btn.innerHTML='<svg class="pickIcon" viewBox="0 0 16 16" aria-hidden="true" shape-rendering="crispEdges"><use width="16" height="16"/></svg><span><b></b><small></small></span><strong></strong>'
  btn.addEventListener('click',()=>request(key))
  box.append(btn);rows.set(key,{btn,key})
 }
 let data,offset=0,busy=false,poll,tick,lastRead=0,weeklyOpen=false,failures=0,retryAt=0
 let lastVerified=0
 const current=()=>weeklyOpen&&data?.weekly||data
 const now=()=>Date.now()+offset
 const visible=()=>!document.hidden&&document.body.classList.contains('in-cafe')&&!document.body.classList.contains('focus')
 function markSeen(){
  seen?.()
  if(data?.signal.source)save('event',String(data.signal.source.id))
  info.removeAttribute('data-new')
 }
 function expand(on){
  details.hidden=!on
  info.setAttribute('aria-expanded',String(on))
 }
 info.onclick=()=>{markSeen();expand(details.hidden)}
 swap.onclick=()=>{
  if(busy||!data?.weekly)return
  markSeen();weeklyOpen=!weeklyOpen;expand(false);render();schedule()
 }
 function updateHero(){
  const model=teaWatchTop(data,now())
  panel.hidden=!model
  if(typeof focusRoom!=='undefined')focusRoom?.presentEvent?.(model)
  return !!model
 }
 function drawTimes(view,slots){
  timeBox.hidden=!slots
  if(!slots)return
  const p=view.timePoll,selected=read(slots.evening?'choice.time67':'choice.time')
  timeBox.setAttribute('data-size',String(slots.choices.length))
  timePhase=slots.day+slots.options
  timeTitle.textContent=slots.closed?'Time vote closed':slots.day==='Tomorrow?'?'What time tomorrow?':'What time today?'
  const feature=slots.evening?'time-poll-67-v1':'time-poll-v1'
  if(timeFeature!==feature&&typeof teaNewFeature==='function'){
   timeFeature=feature
   timeSeen=teaNewFeature(feature,timeTitle)
  }
  if(slots.closed||selected?.startsWith(p.round+'/'))timeSeen?.()
  for(const [index,b] of timeButtons.entries()){
   b.hidden=index>=slots.choices.length
   if(b.hidden){b.onclick=null;continue}
   const [key,hour]=slots.choices[index]
   b.querySelector('span').textContent=hour
   b.onclick=()=>request(key)
   const n=p.counts[key],pct=p.total?Math.round(100*n/p.total):0
   const selectedHere=n>0&&selected===p.round+'/'+key
   b.disabled=busy||slots.closed
   b.setAttribute('aria-pressed',String(selectedHere))
   if(key===slots.winner)b.setAttribute('data-leading','')
   else b.removeAttribute('data-leading')
   b.style.setProperty('--share',pct+'%')
   b.querySelector('small').textContent=p.total?n+' · '+pct+'%':slots.evening?'0 votes':'0'
   b.setAttribute('aria-label',hour+' · '+votes(n)+(p.total?' · '+pct+'%':''))
   b.title=hour+' · '+votes(n)+(selectedHere?' · Your pick':'')
  }
  get('.ttTimeStatus').textContent=p.total&&!slots.winner?'Tied':slots.evening?'':votes(p.total)
 }
 function render(){
  if(!updateHero())return
  const view=current()
  const {signal:s,total,forecast,history}=view
  const v=teaWatchView(view,now()),cards=teaWatchCards(view,v)
  const readOnly=!!view.readOnly,scheduled=s.source?.id==='2138488687654748540'
  const dec31=scheduled||s.source?.id==='2138509638547222619'
  const evening=!!v.slots?.evening
  const displayedTotal=evening?view.timePoll.total:total
  info.hidden=readOnly
  box.hidden=readOnly||evening
  if(readOnly)expand(false)
  drawTimes(view,v.slots)
  swap.hidden=!data.weekly
  swap.disabled=busy
  swap.textContent=weeklyOpen?'← Tibo’s poll':'Weekly poll →'
  get('#ttWatchTitle').textContent=dec31?'Dec 31 reset':v.heading
  const source=s.source,link=get('.ttWatchSource')
  link.hidden=!source
  if(source){
   get('q').textContent=scheduled?'I had already scheduled another one. See you tomorrow.':source.text
   link.href='https://x.com/thsottiaux/status/'+encodeURIComponent(source.id)
   link.title='@thsottiaux · '+stamp(source.at)+'\n'+source.text
   get('time').dateTime=source.at
   get('time').textContent=stamp(source.at)
  }
  get('.ttWatchClock').hidden=!v.confirmed
  if(v.confirmed){
   get('.ttWatchClock strong').textContent=v.time
   get('.ttWatchClock span').textContent=forecast.label+' · '+stamp(s.confirmedAt)
  }
  const selected=read('choice.'+s.kind)
  const saved=cards.some(o=>o.count>0&&selected===s.round+'/'+o.key)
  panel.classList.toggle('results',displayedTotal>0)
  box.setAttribute('data-size',String(cards.length))
  for(const row of rows.values())if(!cards.some(o=>o.key===row.key))row.btn.hidden=true
  for(const {key,label,icon,line,enabled,count} of cards){
   const {btn}=rows.get(key),pct=total?Math.round(count/total*100):0
   btn.hidden=evening;btn.disabled=evening||!enabled||busy
   btn.setAttribute('data-art',icon)
   btn.setAttribute('aria-pressed',String(count>0&&selected===s.round+'/'+key))
   btn.setAttribute('aria-label',label+(total?' · '+votes(count)+' · '+pct+'%':''))
   btn.style.setProperty('--share',pct+'%')
   btn.querySelector('use').setAttribute('href','#vote-'+icon)
   btn.querySelector('b').textContent=label
   btn.querySelector('small').textContent=total?votes(count):line
   btn.querySelector('strong').textContent=total?pct+'%':''
   btn.title=label+' · '+votes(count)
  }
  get('.ttWatchMeta').textContent=readOnly?'Voting paused':votes(displayedTotal)+(v.closed||v.slots?.closed?' · Closed':'')
  get('.ttWatchEstimate').textContent=evening?'Community guess · '+(v.slots.closed?'Time unconfirmed':'Voting closes at 6 PM PT'):
   dec31&&!v.confirmed?'Tibo scheduled another reset. No exact time yet.':v.detail
  get('.ttWatchChat').textContent=!evening&&v.chat?'Public chat · '+v.chat+(v.chat===1?' guess':' guesses')+' in 30 min':''
  const about=get('#ttWatchDetails p')
  about.textContent=source?'@thsottiaux · '+stamp(source.at)+'\n“'+source.text+'”\n\n':''
  if(evening){
   about.textContent+='Pick 6 PM PT, 7 PM PT or Other time on December 31. One vote per browser. Change your pick until 6 PM PT. A leading hour sets the estimated countdown. A tie, Other time or a past guess shows ANYTIME. Tibo hasn’t confirmed an hour.'+
    '\n\nEarlier date poll · '+votes(total)+'. Those votes are separate.'
  }else{
   about.textContent+=s.reason+' '+(v.confirmed?'Votes do not change the countdown. ':
    'The leading guess sets the estimated window. With a tie or no votes, two or more people in public chat can tip the estimate. ')+
    'One vote per browser. '+(saved?'Tap another choice to change yours. ':'You can change your vote. ')+'Poll ends '+stamp(s.closesAt)+'.'
   if(v.slots)about.textContent+='\n\nThe time vote is separate. Pick noon or 4 PM Pacific on December 31. You can change your pick until noon PT. The leading time sets the countdown. A tie shows the earlier guess. Once noon passes, the next guess is 4 PM. Neither time is confirmed by Tibo.'
  }
  get('#ttWatchDetails div').textContent=history.slice(0,3).map(h=>(h.kind==='weekly'?'Week of ':'Event · ')+h.round.slice(-10)+' · '+votes(h.total)).join('\n')
 }
 function schedule(){
  clearTimeout(poll);clearInterval(tick)
  if(!visible())return
  const delay=data?.signal.kind==='event'?30000:60000
  const deadline=Math.min(data?.signal.closesAt||Infinity,current()?.signal.closesAt||Infinity)-now()
  const wait=retryAt-Date.now()
  poll=setTimeout(()=>request(),wait>0?wait:deadline>0?Math.min(deadline+100,delay):delay)
  if(data?.signal.kind==='event'&&data.signal.closesAt>now())tick=setInterval(()=>{
   if(!updateHero()){clearInterval(tick);return}
   const slots=teaTomorrowSlots(current(),now())
   if(slots&&slots.day+slots.options!==timePhase)render()
   if(current()?.signal.confirmedAt)get('.ttWatchClock strong').textContent=teaWatchView(current(),now()).time
  },1000)
 }
 async function request(choice){
  if(busy||!visible())return
  const ballot=current()
  const timing=['noon','four','six','seven','other'].includes(choice)
  if(choice){
   if(!ballot||ballot.readOnly||data.signal.closesAt<=now())return
   if(timing){
    const slots=teaTomorrowSlots(ballot,now())
    if(!slots||slots.closed||!slots.choices.some(([key])=>key===choice))return
    timeSeen?.()
   }else{
    const view=teaWatchView(ballot,now())
    if(view.slots?.evening||!view.options.some(o=>o.key===choice&&o.enabled))return
   }
  }
  const round=timing?ballot.timePoll.round:ballot?.signal.round
  clearTimeout(poll)
  busy=true;retry.hidden=true;lastRead=Date.now()
  if(choice){markSeen();status.textContent='Saving…';render()}
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000)
  try{
   const options={cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal}
   if(choice){
    const id=read('voter')||crypto.randomUUID()
    save('voter',id)
    Object.assign(options,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,round,choice})})
   }
   const res=await fetch(endpoint,options)
   if(res.status===409&&choice){
    status.textContent='The poll changed. Please choose again.'
    busy=false
    return await request()
   }
   const next=await res.json()
   if(!res.ok||!next.ok||!Number.isFinite(next.now))throw Error()
   if(next.signal===null||next.signal?.kind==='weekly'){
    lastVerified=next.now
    failures=retryAt=0
    data=null;weeklyOpen=false;expand(false);status.textContent=''
    return
   }
   if(!next.signal?.source||!next.allowed||!next.windows)throw Error()
   lastVerified=next.now
   teaWatchView(next,next.now)
   if(next.weekly)teaWatchView(next.weekly,next.now)
   if(!next.weekly)weeklyOpen=false
   if(next.signal.round!==data?.signal.round){weeklyOpen=false;expand(false)}
   data=next;offset=data.now-Date.now()
   failures=retryAt=0
   if(choice)save('choice.'+(timing?(round.startsWith('time67-')?'time67':'time'):ballot.signal.kind),round+'/'+choice)
   if(!status.textContent.startsWith('The poll changed')||choice)status.textContent=''
   if(data.signal.source&&read('event')!==String(data.signal.source.id))info.setAttribute('data-new','')
  }catch{
   // Only reads retry automatically. A vote always needs an explicit tap.
   failures=Math.min(3,failures+1)
   retryAt=Date.now()+60000*2**(failures-1)
   const bulletin=teaDec31Notice(now())
   if(bulletin&&lastVerified<Date.parse(bulletin.signal.source.at)&&!data?.signal?.confirmedAt){
    data=bulletin;weeklyOpen=false
   }
   status.textContent=choice?'Vote not saved. Please try again.':data?.readOnly?'':data?'Showing the last update.':'The poll is unavailable.'
   retry.hidden=!!choice
  }finally{clearTimeout(timeout);busy=false;render();schedule()}
 }
 retry.onclick=()=>request()
 window.addEventListener('storage',e=>{if(e.key===prefix+'event')info.removeAttribute('data-new');if(e.key?.startsWith(prefix+'choice.'))render()})
 function resume(){
  if(visible())render()
  if(visible()&&Date.now()>=retryAt&&(!lastRead||Date.now()-lastRead>=30000))request()
  else schedule()
 }
 document.addEventListener('visibilitychange',resume)
 if(typeof MutationObserver!=='undefined')new MutationObserver(resume).observe(document.body,{attributes:true,attributeFilter:['class']})
 resume()
})()

// Personal yearbook. Dates arrive as Pacific calendar days. No account or
// room data is loaded by this view, and the postcard never leaves the device.
function ttYearSummary(year,days,today){
 const months=Array(12).fill(0), dates=new Map()
 const value=n=>Number.isSafeInteger(n)&&n>0?n:0
 for(const row of days||[]){
  const d=row?.date
  if(typeof d!=='string'||!/^\d{4}-\d\d-\d\d$/.test(d)||!d.startsWith(year+'-')||d>today)continue
  const t=Date.parse(d+'T00:00Z')
  if(!Number.isFinite(t)||new Date(t).toISOString().slice(0,10)!==d)continue
  // Overlapping local and synced daily snapshots must not count twice.
  const prev=dates.get(d)||{}
  const max=k=>Math.max(value(row[k]),value(prev[k]))
  dates.set(d,{date:d,t,ms:max('ms'),spent:max('spent'),sessions:max('sessions')})
 }
 let ms=0,spent=0,sessions=0,active=0,best=null,streak=0,longest=0,last
 for(const d of [...dates.values()].sort((a,b)=>a.t-b.t)){
  ms+=d.ms;spent+=d.spent;sessions+=d.sessions
  if(!d.ms)continue
  active++;months[Number(d.date.slice(5,7))-1]+=d.ms
  if(!best||d.ms>best.ms)best=d
  if(d.ms>=60000){
   streak=d.t-last===86400000?streak+1:1
   longest=Math.max(longest,streak)
   last=d.t
  }
 }
 const festive=today>=year+'-12-25'&&today<=(Number(year)+1)+'-01-07'
 return {year,ms,spent,sessions,months,active,best,longest,festive}
}

function ttRenderYear(container,{year,days,name,today,onChange}){
 const current=Number(today.slice(0,4))
 year=Number(year)
 const data=ttYearSummary(year,days,today),who=String(name||'Guest').slice(0,20)
 const make=(tag,txt='')=>{const el=document.createElement(tag);el.textContent=txt;return el}
 const time=n=>n>0&&n<1000?'<1s':teaShortTime(n)
 const best=data.best?new Date(data.best.t).toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'}):''
 const detail=best?'Best day · '+best+' · '+time(data.best.ms):
  current===year?'Start a work timer to record your first focus day.':'No focus time recorded for '+year+'.'
 const streak=data.longest?'Longest streak · '+data.longest+(data.longest===1?' day':' days'):''
 const row=make('div'),switcher=make('div'),save=make('button','Save PNG'),caption=make('div')
 row.className='ttRecapTools';switcher.setAttribute('role','group');switcher.setAttribute('aria-label','Review year')
 // The study room launched in 2026. Keep all later editions within reach.
 for(let y=current;y>=2026;y--){
  const b=make('button',String(y));b.type='button'
  b.setAttribute('aria-pressed',String(y===year))
  b.onclick=()=>{if(y!==year)onChange(y)}
  switcher.append(b)
 }
 save.type='button';save.setAttribute('aria-label','Save '+year+' recap as PNG')
 const asOf=new Date(today+'T00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'})
 row.append(current>2026?switcher:make('strong','Through '+asOf),save)
 const byMonth=data.months.map((ms,i)=>ms?('Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[i]+' '+time(ms)):'').filter(Boolean).join(', ')
 const card=make('canvas'),label=[who,year+' in focus',time(data.ms)+' focused',data.active+(data.active===1?' focus day':' focus days'),
  data.sessions+(data.sessions===1?' completed session':' completed sessions'),time(data.spent)+' in the room',detail,streak,byMonth].filter(Boolean).join(', ')
 card.width=1080;card.height=810;card.setAttribute('role','img');card.setAttribute('aria-label',label)
 caption.className='ttRecapHint';caption.setAttribute('role','status')
 caption.textContent=streak||(best?'One minute of focus starts your streak.':detail)
 const ctx=card.getContext('2d')
 if(!ctx){
  save.hidden=true;caption.textContent=label;container.replaceChildren(row,caption);return
 }
 save.onclick=()=>{
  try{
   const link=make('a')
   link.download='Tibo-Time-'+year+'.png';link.href=card.toDataURL('image/png')
   document.body.append(link);link.click();link.remove()
  }catch{caption.textContent='Couldn’t save the image. Try a screenshot instead.'}
 }
 const cream='#fff5d6',gold='#ffd785',sage='#bddeca',ink='#183a33',paper='#ffefca'
 const ui='system-ui, -apple-system, "Segoe UI", sans-serif',mono='ui-monospace, Menlo, Consolas, monospace'
 const box=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h)}
 const text=(value,x,y,font,color,width,align='left')=>{
  ctx.font=font;ctx.fillStyle=color;ctx.textAlign=align;ctx.fillText(String(value),x,y,width)
 }
 const star=(x,y,u,c)=>{
  box(x-3*u,y-u,7*u,u,c);box(x,y-4*u,u,7*u,c);box(x-u,y-2*u,3*u,3*u,c)
 }
 // Green slate, a tea cup and a book pile for the classroom cat.
 const glow=ctx.createRadialGradient(839,236,0,839,236,750)
 glow.addColorStop(0,data.festive?'#437461':'#37695a');glow.addColorStop(1,ink)
 box(0,0,1080,383,glow)
 for(const [x,y,u,c] of [[682,158,4,sage],[988,199,6,gold],[804,115,3,cream],[657,262,2,gold],[935,131,2,sage]])star(x,y,u,c)
 if(data.festive){
  for(let i=0;i<21;i++){
   const x=661+i%7*57+(i*13%33),y=89+Math.floor(i/7)*62+(i*23%53)
   box(x,y,7,7,[cream,gold,'#ffa68d'][i%3])
  }
 }
 box(56,48,41,22,cream);box(62,70,29,5,cream);box(97,51,11,4,cream);box(104,55,5,9,cream)
 box(97,64,11,4,cream);box(62,52,29,5,'#ac613d');box(77,57,10,9,gold)
 for(const x of [67,81]){box(x-4,36,4,7,sage);box(x,29,4,7,sage)}
 text('Tibo Time',128,72,'bold 41px '+ui,cream,324)
 text(year+' in focus',1026,72,'bold 40px '+mono,gold,518,'right')
 text(who,55,170,'bold 49px '+mono,sage,576)
 text(time(data.ms),47,296,'800 132px '+ui,cream,600)
 text('of focus time',55,353,'500 40px '+ui,sage,556)
 function book(x,y,width,color,edge){
  box(x-6,y-6,width+12,52,'#2d2435');box(x,y,width,40,color)
  box(x+6,y+7,width-12,5,edge);box(x+19,y,7,40,edge);box(x+width-26,y,7,40,edge)
  box(x+width/2-38,y+18,76,7,edge)
 }
 book(682,338,330,'#b55d40','#ffb96c')
 book(708,286,290,'#377c79','#a8dbc6')
 const cat=document.getElementById('roomCat')?.querySelector?.('canvas')
 if(cat?.width===24&&cat.height===18&&ctx.drawImage){
  ctx.imageSmoothingEnabled=false;ctx.drawImage(cat,728,122,240,180)
 }else{
  // The cat's canvas may not be ready before the room has opened.
  box(815,136,76,143,ink);box(827,146,52,133,gold)
  box(842,219,23,60,'#d98257');star(852,184,5,cream)
 }
 box(0,383,1080,12,'#d48450');box(0,383,1080,4,'#ffca79')
 box(0,395,1080,415,paper)
 const stats=[[data.active,'Focus days'],[data.sessions,'Sessions'],[time(data.spent),'Room time']]
 stats.forEach(([value,title],i)=>{
  if(i)box(i*330+45,437,3,105,'#daca9e')
  text(value,210+330*i,486,'bold 63px '+ui,ink,304,'center')
  text(title,210+330*i,540,'500 40px '+ui,'#496454',295,'center')
 })
 // One book spine per month. Height reflects actual focus time, relative to the busiest month.
 const top=Math.max(...data.months)
 data.months.forEach((ms,i)=>{
  const x=56+82*i,h=ms?Math.max(9,Math.round(ms/top*92)):4
  box(x,665-h,65,h,!ms?'#d8cba7':ms===top?'#c8623a':'#43816b')
  if(h>24)box(x,672-h,65,5,ms===top?'#ffba63':'#a1ce95')
  text('JFMAMJJASOND'[i],x+32,711,'bold 37px '+mono,ink,65,'center')
 })
 box(0,739,1080,71,ink)
 text(best?'Best day  ·  '+best+'  ·  '+time(data.best.ms):'No focus days yet',540,787,'600 37px '+ui,cream,990,'center')
 container.replaceChildren(row,card,caption)
}
