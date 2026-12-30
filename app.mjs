import {forecast} from './forecast.mjs'
import {calendar} from './calendar.mjs'
import {analyze} from './engine.mjs'
import {quick} from './quick.mjs'

const $=id=>document.getElementById(id)
const esc=s=>String(s??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]))
const icon=n=>'<svg aria-hidden="true"><use href="#'+n+'"/></svg>'
const ext=(u,t)=>'<a target="_blank" rel="noopener noreferrer" href="'+esc(u)+'">'+esc(t)+icon('out')+'</a>'
const original=(p,label='查看原帖')=>ext('https://x.com/'+encodeURIComponent(p.author||'thsottiaux')+'/status/'+encodeURIComponent(p.id),label)
let data,pred,tab='all',limit=8,dayFilter,lastTime='',busy=false,oldTimer,notified='',timerToast
const zones=new Map([['America/Los_Angeles','美西时间'],['Asia/Shanghai','北京时间'],['America/New_York','美东时间'],['UTC','UTC']])
const local=Intl.DateTimeFormat().resolvedOptions().timeZone
if(!zones.has(local))zones.set(local,'本地时间')
let zone=localStorage.zoneTibo||local
if(!zones.has(zone))zone=local
zones.forEach((label,id)=>$('zone').add(new Option(label,id)))
$('zone').value=zone
$('zone').onchange=()=>{zone=localStorage.zoneTibo=$('zone').value;dayFilter=null;render()}
function time(at,short=false){
  const opt={timeZone:zone,month:'numeric',day:'numeric',hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit'}
  if(!short)opt.timeZoneName='short'
  const f=new Intl.DateTimeFormat('en-US',opt)
  const p=Object.fromEntries(f.formatToParts(new Date(at)).map(p=>[p.type,p.value]))
  return p.month+'月'+p.day+'日 '+p.hour+':'+p.minute+(short?'':':'+p.second+' '+p.timeZoneName)
}
function toast(s){$('toast').textContent=s;$('toast').hidden=false;clearTimeout(timerToast);timerToast=setTimeout(()=>$('toast').hidden=true,3600)}
function modal(title,html){
  $('detail').innerHTML='<h2>'+esc(title)+'</h2>'+html
  $('dialog').showModal();$('dialog').scrollTop=0
}
$('close').onclick=()=>$('dialog').close()
$('dialog').onclick=e=>{if(e.target===$('dialog')&&e.clientX<$('dialog').getBoundingClientRect().left)$('dialog').close()}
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
  digits[c].split(' ').forEach((row,y)=>{
   const bits=parseInt(row,16).toString(2).padStart(8,'0')
   for(const run of bits.matchAll(/1+/g))d+='M'+(x+run.index)+' '+y+'h'+run[0].length+'v1h-'+run[0].length+'z'
  })
  x+=9.2
 }
 return '<svg viewBox="0 0 '+(x-1.2)+' 10" preserveAspectRatio="none" aria-hidden="true"><path d="'+d+'"/></svg>'
}
const pad=v=>String(v).padStart(2,'0')
function tick(){
 if(!pred)return
 const n=Math.ceil((pred.target-Date.now())/1000)
 const text=n>0?[Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(pad).join(':'):'等待确认'
 if(text!==lastTime){
  lastTime=text
  $('timer').innerHTML=n>0?pixels(text):text
  $('timer').setAttribute('aria-label',text)
 }
 if(n<=0&&oldTimer>0){
  alertUser(pred.mode==='window'?'预告日已结束，等待确认。':'预估时间已到，请查看账户实际用量。')
  render();refresh()
 }
 oldTimer=n
 if(n>0&&n<=600&&notified!==String(pred.target)&&localStorage.tiboAlert==='yes'){
  notified=String(pred.target);alertUser((pred.mode==='window'?'预告日剩余约 ':'距预计重置时间还有约 ')+Math.ceil(n/60)+' 分钟。')
 }
}
function alertUser(body){
 if(localStorage.tiboAlert!=='yes')return
 toast(body)
 try{if(Notification.permission==='granted')new Notification('Tibo Time',{body,icon:'tibo.jpg'})}catch{}
}
function alertLabel(){$('notify').querySelector('span').textContent=localStorage.tiboAlert==='yes'?'已开启':'提醒我'}
alertLabel()
$('notify').onclick=()=>{
 const on=localStorage.tiboAlert==='yes'
 modal('重置提醒','<p>保持此网页打开，倒计时剩余 10 分钟、计时结束或出现新预告时会收到提醒。关闭网页后提醒会暂停。</p><button class="dark" id="opt">'+(on?'关闭提醒':'开启提醒')+'</button>')
 $('opt').onclick=async()=>{
  let ok=false
  if(!on&&'Notification'in window)try{ok=await Notification.requestPermission()==='granted'}catch{}
  localStorage.tiboAlert=on?'no':'yes';notified='';alertLabel();$('dialog').close()
  toast(on?'提醒已关闭':ok?'已开启通知，请保持网页打开':'已开启页内提醒，请保持网页打开')
 }
}
function quote(p,label){
 if(!p)return ''
 return '<h3>'+esc(label)+' '+(p.id?original(p,'@'+(p.author||'thsottiaux')):'')+'</h3><div class="words" lang="en">'+esc(p.text||p.summary||'原文暂不可用')+'</div>'
}
const explain=p=>'<div class="explain">'+icon('spark')+'<div>'+esc(p.analysis.reason)+'</div></div>'
function showPost(p){
 const observed=data.observations.find(o=>o.id===p.id)
 modal('动态详情', '<small>'+time(p.at)+' · '+esc(p.source)+'</small>'+
  quote(p.root,'会话起点')+quote(p.parent,'回复对象')+
  (p.isReply&&!p.parent?'<small>未获取到被回复的内容 '+(p.parentId?original({author:p.replyTo||'i',id:p.parentId},'前往 X'):'')+'</small>':'')+
  quote(p,p.text?'Tibo 原文':'中文摘要')+explain(p)+
  (observed?'<p>部分账户观测到重置于 '+time(observed.at)+'</p>':'')+
  '<small>'+(p.scores?'MobileBERT 已分析语境，结合原文及时间规则归类。':'依据已核对的原文或文本规则归类。')+'</small>'+original(p))
}
$('why').onclick=$('badge').onclick=()=>{
 modal('预测依据',(pred.prior?quote(pred.prior,'先前预告')+'<small>'+time(pred.prior.at)+'</small>':'')+'<p>'+esc(pred.reason)+'</p>'+ (pred.post?quote(pred.post,'依据帖子')+'<small>'+time(pred.post.at)+'</small>'+explain(pred.post)+'<p><button id="thread">查看完整对话 '+icon('arrow')+'</button></p>':'')+
 (pred.sample.length?'<h3>参考的历史观测</h3>'+pred.sample.map(o=>'<div>'+original(o,time(o.at))+'</div>').join(''):'')+
 '<small>观测来自 codex-reset.com 的部分账户。倒计时不代表个人额度的滚动重置或到账承诺。</small>')
 if($('thread'))$('thread').onclick=()=>showPost(pred.post)
}
const badge='<svg style="width:16px;height:16px" viewBox="0 0 20 20"><path fill="#2697ec" stroke="none" d="M10 0l3 2 3.5.4 1 3.5L20 10l-2.4 3.6-1 3.6-4 .6L10 20l-3-2.2-3.5-.6-1-3.6L0 10l2.5-4 1-3.6L7 2z"/><path stroke="white" d="m6 10 3 3 5-6"/></svg>'
function listing(){
 for(const b of $('tabs').children){b.classList.toggle('active',b.dataset.tab===tab);b.setAttribute('aria-pressed',b.dataset.tab===tab)}
 let q=$('query').value.trim().toLowerCase()
 const found=data.posts.filter(p=>(tab==='all'||tab===p.analysis.category)&&(!dayFilter||dayFilter.ids.includes(p.id))&&
  [p.text,p.summary,p.analysis.reason,p.parent?.text,p.root?.text,p.replyTo].join(' ').toLowerCase().includes(q))
 const first=found.find(p=>p.id===pred.post?.id&&pred.mode!=='history'&&pred.target>Date.now())
 if(first)found.unshift(...found.splice(found.indexOf(first),1))
 $('filter').innerHTML=dayFilter?'<button>'+dayFilter.day+' · 清除日期筛选 ×</button>':''
 $('filter').onclick=()=>{dayFilter=null;listing()}
 $('list').innerHTML=found.slice(0,limit).map(p=>{
  const a=p.analysis
  const tag=p===first?(pred.mode==='window'?'重置信号':'重置预告'):data.observations.some(o=>o.id===p.id)?'已观测':({reset:'重置讨论',event:'活动',promo:'促销',other:'动态'})[a.category]
  const body=p.text||p.summary
  return '<article class="post"><div class="meta"><img src="tibo.jpg" alt=""><b>Tibo '+badge+'</b><span class="who">@thsottiaux</span> · '+time(p.at)+'<div class="space"></div><span class="tag '+a.category+'">'+tag+'</span></div>'+
  '<p>'+(!p.text?'摘要 · ':'')+esc(body.slice(0,290))+(body.length>290?'…':'')+'</p>'+ (p.text?explain(p):'')+
  '<div class="actions"><button data-id="'+p.id+'">'+(p.isReply?'查看对话':'查看分析')+icon('arrow')+'</button>'+original(p,'在 X 查看')+'</div></article>'
 }).join('')||'<div class="empty">'+(dayFilter&&dayFilter.ids.length?dayFilter.ids.map(id=>original({id},'在 X 查看相关记录')).join(' '):'没有符合条件的动态')+'</div>'
 $('more').hidden=found.length<=limit
}
$('list').onclick=e=>{const id=e.target.closest('button')?.dataset.id;if(id)showPost(data.posts.find(p=>p.id===id))}
$('more').onclick=()=>{limit+=10;listing()}
$('tabs').onclick=e=>{if(e.target.dataset.tab){tab=e.target.dataset.tab;limit=8;dayFilter=null;listing()}}
$('search').onclick=()=>{$('query').hidden=!$('query').hidden;if($('query').hidden){$('query').value='';listing()}else $('query').focus()}
$('query').oninput=()=>{limit=8;listing()}
function freshness(){
 if(!data)return
 const stamp=Math.max(0,...data.sources.filter(s=>s.ok&&s.at).map(s=>Date.parse(s.at)))
 const age=Math.max(0,Math.floor((Date.now()-stamp)/60000))
 $('fresh').textContent=stamp?(age<1?'刚刚同步':age<60?age+' 分钟前同步':age<1440?Math.floor(age/60)+' 小时前同步':'更新延迟'):'同步时间未知'
 $('sync').classList.toggle('stale',age>30)
}
function render(){
 if(!data)return
 $('zoneName').textContent=zones.get(zone)
 pred=forecast(data)
 const live=pred.target>Date.now()
 $('badge').querySelector('span').textContent=({window:'AI 推测',day:'AI 预估',history:'历史估算',none:'等待消息',at:'Tibo 预告',by:'最晚时间',around:'大致时间'})[pred.mode]
 $('heading').textContent=live?'距下次 Codex 重置':'Codex 重置动态'
 $('eta').textContent=pred.target?(live?(pred.mode==='by'?'预告截止 ':'预计 '):'预估时间已过 · ')+time(pred.target):'等待新的重置预告'
 const w=pred.mode==='window'
 $('hero').classList.toggle('window',w)
 $('windowNote').hidden=!w
 $('originTime').textContent=w?time(pred.post.at):''
 if(w){
  $('heading').textContent=live?'Codex 随时可能重置':'预告日已结束'
  $('eta').innerHTML=original(pred.post,'“'+pred.post.text+'”')
 }
 $('last').textContent=data.observations.length?time(data.observations[0].at):'暂无记录'
 oldTimer=null;tick();freshness();listing()
 calendar(data,pred,zone,(day,ids)=>{dayFilter={day,ids};tab='all';$('query').value='';listing();$('tabs').scrollIntoView({behavior:'smooth',block:'start'})})
}
const merge=(old,arr)=>{
 const map=new Map(old.map(p=>[p.id,p]))
 for(const p of arr){
  if(!/^\d{15,19}$/.test(p.id))continue
  const prev=map.get(p.id),combined={...prev,...p}
  if(prev?.text&&!p.text)combined.text=prev.text
  if(!p.scores&&prev?.text!==p.text)delete combined.scores
  map.set(p.id,combined)
 }
 return [...map.values()].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))
}
function absorb(d){
 if(!data)data={posts:[],observations:[],sources:[]}
 data.posts=merge(data.posts,d.posts)
 data.observations=merge(data.observations,d.observations)
 data.posts.forEach(p=>p.analysis=analyze(p))
 if(d.updatedAt){data.updatedAt=d.updatedAt;data.model=d.model;data.sources=d.sources}
 else for(const s of d.sources.filter(s=>s.ok)){
  const prior=data.sources.find(o=>o.name===s.name)
  if(!prior)data.sources.push(s)
  else if(!prior.ok||Date.parse(s.at)>Date.parse(prior.at))Object.assign(prior,s)
 }
 render()
}
async function refresh(manual=false){
 if(busy)return
 busy=true;$('sync').classList.add('busy')
 const before=pred?.post?.id
 let loaded=false
 try{
  const response=await fetch('./feed.json?t='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(9000)})
  if(response.ok){absorb(await response.json());loaded=true}
 }catch(e){console.warn('Snapshot',e)}
 try{
  const fresh=await quick(data?.posts||[])
  if(fresh.sources.some(s=>s.ok)){absorb(fresh);loaded=true}
 }catch(e){console.warn('Live sources',e)}
 if(!data)$('eta').textContent='无法读取数据，请点击顶部刷新'
 if(before&&pred?.post?.id!==before&&pred?.post?.analysis.status==='forecast')alertUser('Tibo 发布了一条新的重置预告。')
 if(manual)toast(loaded?'已检查最新记录':'网络不可用，保留上次记录')
 busy=false;$('sync').classList.remove('busy')
}
$('sources').onclick=()=>modal('数据来源与更新','<p>追踪 '+ext('https://x.com/thsottiaux/with_replies','Tibo 的 X 动态')+'。公开索引可能延迟或漏掉回复。页面每 2 分钟检查一次。</p>'+
 '<p>'+ext('https://codex-reset.com/api/feed','Codex Reset')+' · '+ext('https://github.com/PengZoneLab/thsottiaux-Tibo-x-monitor','PengZoneLab')+' · '+ext('https://docs.fxembed.com/','FxEmbed')+'</p>'+
 (data?.sources||[]).map(s=>'<small>'+esc(s.name)+' · '+(s.ok?(s.at?time(s.at):'已读取，源站未提供更新时间'):'本轮不可用')+'</small>').join('')+
 '<p>MobileBERT 分别分析会话主题和 Tibo 本人的表态。明确预告优先，网友提问和未经确认的回复不触发倒计时。</p><small>'+
 (data?.model?'模型已分析 '+data.posts.filter(p=>p.scores).length+' 条，未分析的动态使用文本规则。':'当前使用原文核对和文本规则，等待模型同步。')+'</small>')
$('sync').onclick=()=>refresh(true)
setInterval(tick,1000);setInterval(freshness,30000)
setInterval(()=>{if(!document.hidden||localStorage.tiboAlert==='yes')refresh()},120000)
document.addEventListener('visibilitychange',()=>{if(!document.hidden){tick();refresh()}})
refresh()
