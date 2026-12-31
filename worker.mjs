// Tibo Time — Cloudflare Worker. Binding: DB (D1). Cron: */2 * * * *.
// Only cron updates the feed. The poll uses separately namespaced D1 keys.
const host = 'https://sidiment.github.io'
const urls = [
  'https://codex-reset.com/api/feed',
  'https://raw.githubusercontent.com/PengZoneLab/thsottiaux-Tibo-x-monitor/master/latest.md',
  host+'/Tibo-Clock/feed.json'
]
const account = 'thsottiaux'
const validID = s => typeof s==='string' && /^[1-9]\d{14,18}$/.test(s)
const handle = s => typeof s==='string' && /^\w{1,15}$/.test(s) ? s : ''
const clean = s => typeof s==='string' ? s.trim().slice(0,25000) : ''
const iso = ms => ms>0 && ms<=Date.now()+60000 ? new Date(ms).toISOString() : null
const list = v => Array.isArray(v) ? v : []
const newest = (a,b) => a.at<b.at ? 1 : a.at>b.at ? -1 : 0
const validScores = s => [s?.relevance,s?.announced].every(n=>Number.isFinite(n)&&n>=0&&n<=1)
// semantic.py removes URLs before inference. Preserve the text for display.
const scoreText = s => s?.replace(/https?:\/\/\S+/g,' ').replace(/\s+/g,' ').trim()
const input = p => JSON.stringify([scoreText(p.text),p.parent?.id,p.parent?.author,scoreText(p.parent?.text),p.root?.id,p.root?.author,scoreText(p.root?.text)])

function asPost(p,source) {
  if (!validID(p?.id)) return
  const at = iso(Number(BigInt(p.id)>>22n)+1288834974657)
  const text = clean(p.text), summary = source==='pages' && clean(p.summary)
  if (!at || !(text||summary)) return
  const out = {id:p.id,at,text,source:source==='pages'?clean(p.source).slice(0,70)||'GitHub Pages':source}
  if (summary) out.summary=summary
  if (p.isReply || p.is_reply) out.isReply=true
  const to = handle(p.replyTo || p.replying_to)
  if (to) out.replyTo=to
  for (const k of ['parent','root']) {
    const ref = p[k+'Id'] || p[k]?.id || (k==='parent'?p.in_reply_to_tweet_id:p.conversation_id)
    if (!validID(ref) || BigInt(ref)>=BigInt(p.id)) continue
    out[k+'Id']=ref
    if (k==='parent') out.isReply=true
    const c = p[k]
    if (c?.id===ref && handle(c.author) && clean(c.text))
      out[k]={id:ref,author:c.author,text:clean(c.text)}
  }
  if (source==='pages' && text && validScores(p.scores) && input(out)===input(p))
    out.scores={relevance:p.scores.relevance,announced:p.scores.announced}
  return out
}

function radar(d) {
  if (d?.profile?.handle!==account) throw Error('Profile mismatch')
  const linked = p => validID(p?.id) && clean(p.url).split(/[?#]/)[0]==='https://x.com/'+account+'/status/'+p.id
  const events = list(d.events).filter(linked)
  const posts = [...list(d.tweets),...list(d.radar_context),...events.filter(e=>e.source==='live'&&e.text)]
    .filter(linked).slice(0,120).map(p=>asPost(p,'codex-reset.com')).filter(Boolean)
  const observations = events.filter(e=>e.scope==='global'&&e.type==='reset'&&e.observation_result==='reset_observed')
    .map(e=>({id:e.id,at:e.observed_at}))
  return {at:iso(Date.parse(d.fetched_at)),posts,observations,stale:!!d.stale}
}

function archive(md) {
  const scan=md.match(/Scan time\D{0,16}(\d{4}-\d\d-\d\d) (\d\d:\d\d) Beijing/i)
  const at=scan && iso(Date.parse(scan[1]+'T'+scan[2]+':00+08:00'))
  const posts=[]
  const link=s=>s?.match(/https:\/\/(?:x|twitter)\.com\/(\w{1,15})\/status\/(\d{15,19})/i)
  for(const block of md.replace(/\r/g,'').split(/^[ \t]*(?:[-*] )?\*\*Time:?\*\*:?\s*/gm).slice(1,61)) {
    const fields=Object.create(null)
    for(const m of block.matchAll(/^[ \t]*(?:[-*] )?\*\*(Content|His words|Original post|Link|Original link):?\*\*:?[ \t]*([\s\S]*?)(?=\n[ \t]*(?:[-*] )?\*\*|\n#|(?![\s\S]))/gmi))
      fields[m[1].toLowerCase()] ??= m[2].trim()
    const own=link(fields.link)
    if (own?.[1].toLowerCase()!==account) continue
    const other=link(fields['original link'])
    const quoted=fields['original post']?.match(/^@(\w{1,15})\s*[-—–:]\s*([\s\S]+)/)
    const p=asPost({id:own[2],text:fields.content||fields['his words'],isReply:!!fields['his words']||!!quoted,
      replyTo:other?.[1]||quoted?.[1],parentId:other?.[2],
      parent:other && quoted && other[1].toLowerCase()===quoted[1].toLowerCase()
        ? {id:other[2],author:other[1],text:quoted[2]} : undefined},'PengZoneLab')
    if (p) posts.push(p)
  }
  return {at,posts}
}

function pages(d) {
  const posts=list(d?.posts).slice(0,200).map(p=>asPost(p,'pages')).filter(Boolean)
  return {posts,at:iso(Date.parse(d.updatedAt)),observations:list(d.observations).slice(0,150)}
}

async function upstream(i,timeout=7000) {
  const name=['codex-reset.com','PengZoneLab','GitHub Pages'][i]
  try {
    const res=await fetch(urls[i],{redirect:'error',signal:AbortSignal.timeout(timeout),
      headers:{'User-Agent':'Tibo-Time/1.0 (+https://github.com/Sidiment/Tibo-Clock)'}})
    if (!res.ok) throw Error('Source unavailable')
    const body=await res.text()
    if (body.length > [800000,250000,1600000][i]) throw Error('Source too large')
    const data=i===1?archive(body):i===0?radar(JSON.parse(body)):pages(JSON.parse(body))
    const count=data.posts.length
    const ok=!!(count && !data.stale && data.at && Date.now()-Date.parse(data.at)<[1800000,14400000,14400000][i])
    return {...data,status:{name,at:data.at||null,count,ok}}
  } catch {
    return {posts:[],status:{name,at:null,count:0,ok:false}}
  }
}

function build(old,sources,checkedAt) {
  const posts=new Map(list(old.posts).map(p=>[p.id,p]))
  const observations=new Map(list(old.observations).map(o=>[o.id,o]))
  const modelPosts=new Map(sources[2].posts.map(p=>[p.id,p]))
  const changed=new Set()
  const ranks={'PengZoneLab':1,'codex-reset.com':2,FxEmbed:3}
  for (const source of [sources[2],sources[1],sources[0]]) {
    for (const p of source.posts) {
      const prev=posts.get(p.id)
      const item={...prev,...p}
      // A delayed model snapshot cannot replace newer upstream text.
      if (prev?.text && (!p.text || source===sources[2] || (ranks[prev.source]||0)>(ranks[p.source]||0))) {
        item.text=prev.text
        item.source=prev.source
      }
      for (const k of ['parent','root']) {
        const ref=item[k+'Id']
        if (ref && item[k] && ref!==item[k].id) delete item[k]
        if (source===sources[2] && prev?.[k]?.text && prev[k].id===ref) item[k]=prev[k]
      }
      changed.add(p.id)
      posts.set(p.id,item)
    }
    for (const o of list(source.observations)) {
      if (!validID(o?.id) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(o.at)) continue
      const at=iso(Date.parse(o.at))
      if (at && (source!==sources[2] || !observations.has(o.id))) observations.set(o.id,{id:o.id,at})
    }
  }
  const prior=new Map(list(old.posts).map(p=>[p.id,p]))
  for (const id of changed) {
    const p=posts.get(id)
    for (const k of ['parent','root']) {
      const ref=posts.get(p[k+'Id'])
      if (ref?.text && (k==='root'||!p.replyTo||p.replyTo.toLowerCase()===account))
        p[k]={id:ref.id,author:account,text:ref.text}
    }
    if (p.root && p.root.id===p.parent?.id) delete p.root
    delete p.scores
    for (const candidate of [modelPosts.get(id),prior.get(id)]) {
      if (candidate?.scores && input(candidate)===input(p)) {p.scores=candidate.scores;break}
    }
  }
  const rows=[]
  for (const id of changed) {
    const value=JSON.stringify(posts.get(id))
    if (JSON.stringify(prior.get(id))!==value) rows.push(['p'+id,value])
  }
  const prevTimes=new Map(list(old.observations).map(o=>[o.id,o.at]))
  for (const o of observations.values()) if (prevTimes.get(o.id)!==o.at) rows.push(['o'+o.id,JSON.stringify(o)])
  const statuses=sources.map(s=>s.status)
  const live=statuses[0].ok||statuses[1].ok
  const updatedAt=[old.updatedAt,...statuses.map(s=>s.at)].filter(Boolean).sort().pop()||null
  const recent=[]
  let budget=520000
  // D1 has a 2 MB row limit. Older records stay in per-ID archive rows.
  for (const p of [...posts.values()].sort(newest).slice(0,240)) {
    budget-=JSON.stringify(p).length
    if (budget<0) break
    recent.push(p)
  }
  const sample=[...observations.values()].sort(newest).slice(0,150)
  const pending=recent.filter(p=>p.text&&!p.scores).length
  const scored=recent.filter(p=>p.scores).length
  const model={name:'Xenova/mobilebert-uncased-mnli',scored,pending,degraded:pending>0}
  const worker={checkedAt,lastGoodAt:live?checkedAt:old.worker?.lastGoodAt||null,
    newestPostAt:recent[0]?.at||null,posts:recent.length,observations:sample.length,scored,pending}
  const feed={updatedAt,checkedAt,stale:!live,sources:statuses,posts:recent,observations:sample,model,worker}
  const health={ok:live,updatedAt,...worker,sources:statuses}
  return {feed,health,rows}
}

// Archives and both snapshots commit together.
const sql='CREATE TABLE IF NOT EXISTS tibo_time (k TEXT PRIMARY KEY, v TEXT NOT NULL)'
async function read(db,k) {
  try {
    return (await db.prepare('SELECT v FROM tibo_time WHERE k=?').bind(k).first())?.v
  } catch(e) {
    if (!String(e).includes('no such table')) throw e
    await db.prepare(sql).run()
  }
}

async function sync(db) {
  await settle(db)
  const saved=await read(db,'feed')
  const now=Date.now()
  const claim=await db.prepare("INSERT INTO tibo_time(k,v) VALUES('lease',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v WHERE tibo_time.v < ?")
    .bind(String(now),String(now-70000)).run()
  if (!claim.meta.changes) return
  const sources=await Promise.all([upstream(0),upstream(1),upstream(2)])
  const result=build(saved?JSON.parse(saved):{},sources,new Date().toISOString())
  const writes=[]
  let chunk=[],size=0
  function flush() {
    if (!chunk.length) return
    writes.push(db.prepare("INSERT INTO tibo_time(k,v) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?) WHERE 1 ON CONFLICT(k) DO UPDATE SET v=excluded.v WHERE tibo_time.v<>excluded.v").bind(JSON.stringify(chunk)))
    chunk=[];size=0
  }
  for (const row of result.rows) {
    if (size+row[1].length>230000) flush()
    chunk.push(row);size+=row[1].length
  }
  flush()
  for (const key of ['feed','health'])
    writes.push(db.prepare('INSERT OR REPLACE INTO tibo_time(k,v) VALUES(?,?)').bind(key,JSON.stringify(result[key])))
  appendResetLog(db,writes,result.feed)
  await lifecycle(db,writes,result.feed)
  await db.batch(writes)
}

const headers={'Access-Control-Allow-Origin':host,'Access-Control-Allow-Methods':'GET, HEAD, OPTIONS',
  'Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff','Cache-Control':'no-store'}

const poll='reset-v1'
const choices=['now','wait','skip']
// BEGIN GENERATED SIGNALS
const signals=(()=>{
// Editorial readings of ambiguous posts. Times refer to the target, not delivery.
const curated = new Map([
  ['2138086935554113935', ['reset','forecast','Tibo says the reset is rolling out and should reach accounts by 6 PM PST on Dec 29. Individual accounts can update earlier.',{target:'2026-12-30T02:00:00.000Z',timing:'by',rollout:true}]],
  ['2125299248782778588', ['promo','banked','Business users get a banked reset. The Fast mode offer runs through Dec 31, 2026 for eligible users.']],
  ['2138064766333804799', ['reset','discussion','After yesterday’s announcement, this could hint at an imminent reset. Tibo gave no exact time.']],
  ['2138024890246799435', ['other','other','Tibo wants a grocery version of the bookshelf index.']],
  ['2137980066672112019', ['event','other','Tibo asks what to improve in the new year.']],
  ['2137718503365054966', ['other','other','Tokenization, retries and tool calls affect the cost of a finished task.']],
  ['2137716780995125550', ['other','other','Tibo weighs in on how to compare model costs.']],
  ['2137714741552595054', ['reset','forecast','Tibo promised another reset on Dec 29 Pacific time, with no exact hour.',{day:'2026-12-29'}]],
  ['2137685978311720999', ['reset','forecast','Tibo announced a reset by 4 PM PT on Dec 28.',{target:'2026-12-29T00:00:00.000Z',timing:'by'}]],
  ['2137338978378641753', ['reset','discussion','Tibo said he pressed a button at 4 PM and expected a 10–15 minute delay. He didn’t say which button.']],
  ['2137032230476333092', ['other','other','Holiday GPU demand came up, with no mention of a reset.']],
  ['2136996318010884315', ['other','other','Tibo joked about a username without announcing a change to limits.']],
  ['2136995950824673692', ['reset','forecast','Tibo confirmed the Plus delay was over and promised another reset by 4 PM PT the next day.',{target:'2026-12-28T00:00:00.000Z',timing:'by'}]],
  ['2136713824992731588', ['reset','discussion','Tibo floated a few days of daily resets without setting a schedule.']],
  ['2136595292728484104', ['reset','forecast','Tibo promised a second holiday reset by 4 PM PT on Dec 26.',{target:'2026-12-27T00:00:00.000Z',timing:'by'}]],
  ['2136547424890200433', ['reset','forecast','Tibo announced a Christmas reset by 1 PM PT on Dec 25.',{target:'2026-12-25T21:00:00.000Z',timing:'by'}]],
  ['2135894450614550969', ['other','other','The reset button was an example in a sound generation demo.']],
  ['2134413765903069224', ['reset','discussion','Tibo said usage was back to 100% but didn’t specify which plans.']],
  ['2134162240869916889', ['reset','forecast','Tibo promised a reset by 4 PM PT the next day.',{target:'2026-12-20T00:00:00.000Z',timing:'by'}]]
])
const LA = 'America/Los_Angeles'
const format = new Intl.DateTimeFormat('en-CA',{timeZone:LA,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
function local(ms) {
  const p = Object.fromEntries(format.formatToParts(ms).map(t=>[t.type,t.value]))
  return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute
}
function clock(s, at) {
  s = s.replace(/\bpacific(?: standard| daylight)?(?: time)?\b/ig,'PT')
  const stamp = Date.parse(at)
  if (!Number.isFinite(stamp)) return {}
  const today = local(stamp).slice(0,10)
  const midnight = Date.parse(today+'T00:00Z')
  const explicit = s.match(/\b(20\d\d-\d\d-\d\d)\b/)
  const named = s.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?(?:,? (20\d\d))?\b/i)
  const weekday = s.match(/\b(sun|mon|tue|wed|thu|fri|sat)(?:day|sday|nesday|rsday|urday)\b/i)
  let day
  if (explicit) day = explicit[1]
  else if (named) {
    const month = 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(named[1].toLowerCase()) / 3 + 1
    const year = named[3] || Number(today.slice(0,4)) + (month < Number(today.slice(5,7)) ? 1:0)
    day = year+'-'+String(month).padStart(2,'0')+'-'+named[2].padStart(2,'0')
  } else if (/\btomorrow\b|明天/i.test(s)) day = new Date(midnight+86400000).toISOString().slice(0,10)
  else if (/\b(today|tonight)\b|今天/i.test(s)) day = today
  else if (weekday && !/\bnext\b/i.test(s)) {
    const distance = ('sunmontuewedthufrisat'.indexOf(weekday[1].toLowerCase())/3-new Date(midnight).getUTCDay()+7)%7
    day = new Date(midnight+distance*86400000).toISOString().slice(0,10)
  }
  if (day && (isNaN(Date.parse(day)) || new Date(day).toISOString().slice(0,10)!==day)) return {}
  const m = s.match(/\b(by|before|at|around|about|roughly|approximately)?\s*\b(\d{1,2})(?::([0-5]\d))?\s*(am|pm)?\s*(pst|pdt|pt|utc|gmt)\b/i)
  if (!m || (!m[4] && !m[3]) || (m[4] && (+m[2]>12 || +m[2]===0)) || +m[2]>23) return day ? {day} : {}
  const hour = m[4] ? +m[2]%12 + (/pm/i.test(m[4])?12:0) : +m[2]
  const utc = /utc|gmt/i.test(m[5])
  if (utc && !explicit && !named) return {}
  const wall = (day || today)+'T'+String(hour).padStart(2,'0')+':'+(m[3] || '00')
  const time = Date.parse(wall+'Z')
  const candidates = utc ? [time] : [7,8].map(h=>time+h*3600000).filter(t=>local(t)===wall)
  if (candidates.length!==1 || (!day && candidates[0]<stamp)) return day ? {day} : {}
  const timing = /by|before/i.test(m[1]) ? 'by' : /around|about|roughly|approximately/i.test(m[1]) ? 'around' : 'at'
  return {target:new Date(candidates[0]).toISOString(),timing}
}
function result(category,status,reason,extra) {
  return {category,status,reason,...extra}
}
const reset = /\bresets?\b|\bresetting\b|重置/i
const quota = /\b(usage|limits?|quota|allowance|credits?|codex|chatgpt)\b|额度/i
// A standalone hour can complete a recent, explicit reset day. The hour
// comes from Tibo, but the connection between the two posts is an estimate.
function followupTime(post,feed) {
  if (!Array.isArray(feed?.posts) || !/^(?:at\s+)?(?:0?[1-9]|1[0-2])(?::[0-5]\d)?\s*[ap]m\s*(?:p[sd]?t|pacific(?: time)?)[.!]?$/i.test(post.text?.trim()||'')) return
  const fromTibo = p => !p.author || /^@?thsottiaux$/i.test(p.author)
  if (!fromTibo(post) || post.isReply || post.replyTo || post.parent || post.parentId || post.root || post.rootId && post.rootId!==post.id) return
  const at=Date.parse(post.at), when=clock(post.text,post.at)
  if (!when.target || Date.parse(when.target)<=at) return
  const prior=feed.posts.filter(p=>p&&fromTibo(p)&&Date.parse(p.at)<at&&Date.parse(p.at)>=at-36*3600000)
    .sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))
  for(const p of prior){
    const text=(p.text||'').trim()
    if ([p.parent,p.root].some(q=>reset.test(q?.text||'')) &&
        /^(?:@\w+\s+)*(?:not today|done|already happened|called off|cancell?ed|postponed|delayed)[! .]*$/i.test(text))return
    if (!reset.test(text) && !curated.has(String(p.id))) continue
    if (!/^(?:(?:codex\s+)?reset\s+(?:today|tomorrow)|(?:today|tomorrow)\s*(?:=|:|is)?\s*(?:codex\s+)?reset)[!.]?$/i.test(text)) {
      const a=analyze(p)
      if (a.status==='forecast'||a.status==='confirmed'||/\b(cancell?ed|delayed|postponed|call(?:ed|ing)? off|won['’]t|can['’]t|not|no|done|already)\b/i.test(text)) return
      continue
    }
    const date=clock(text,p.at).day
    if(date!==local(at).slice(0,10)||feed.observations?.some(o=>Date.parse(o?.at)>=Date.parse(p.at)&&Date.parse(o?.at)<=at))return
    return result('reset','forecast','Tibo posted a time after naming the reset day. The reset connection is inferred.',{...when,inferred:true,priorId:p.id})
  }
}
function analyze(post,feed=undefined) {
  const fixed = curated.get(String(post.id))
  if (fixed) return result(...fixed)
  const followup=followupTime(post,feed)
  if(followup)return followup
  const own = (post.text || '').replace(/https?:\/\/\S+|@\w+/g,' ').replace(/’/g,"'").replace(/\s+/g,' ').trim()
  const s = own || post.summary || ''
  const context = [post.parent?.text,post.root?.text].filter(Boolean).join(' ')
  const thread = reset.test(context) && !/password|factory reset/i.test(context)
  const hints = post.scores || {}
  const topic = hints.relevance >= .82 && (hints.announced >= .65 || quota.test(s) || !!post.isReply)
  const discussion = reason => result('reset','discussion',reason)
  const unrelated = /\b(password|factory|device|git|computer|router|browser|clock|timer|account settings|game|button sound)\b/i.test(s) && !quota.test(s)
  // Short rollout notices can quote an earlier signal without repeating “reset”.
  const inResetThread = [post.parentId,post.rootId,post.parent?.id,post.root?.id]
    .some(id=>id && curated.get(String(id))?.[0]==='reset')
  const resetReply=inResetThread||[post.parent,post.root].some(p=>
    p?.author?.toLowerCase()==='thsottiaux' && reset.test(p.text) && quota.test(p.text) && !/password|manual|banked|local|factory/i.test(p.text))
  if(resetReply && /^(?:(?:at|by|around|before) )?\d{1,2}(?::\d\d)?\s*(?:am|pm)?\s*(?:pst|pdt|pt|pacific(?: time)?)(?: it is| works)?[!.]*$/i.test(own)){
    const when=clock(own,post.at)
    if(when.target)return result('reset','forecast','Tibo supplied a time in a reset conversation.',when)
  }
  if (!unrelated && (resetReply || (reset.test(own) && quota.test(own))) &&
      /\b(?:will be propagated|will finish rolling out|will have rolled out|will reach everyone)\s+by\b/i.test(own) &&
      !/\?|^RT\b|["“”]|\b(?:if|not|no|maybe|might|could|hope|unlikely|delayed|cancelled|canceled|banked|manual)\b/i.test(own)) {
    const when = clock(own,post.at)
    if (when.timing==='by' && Date.parse(when.target)>Date.parse(post.at))
      return result('reset','forecast','Tibo gave a rollout deadline. Individual accounts may update earlier.',{...when,rollout:true})
  }
  if(!unrelated && /^(?:the )?(?:codex |usage |rate )?(?:limits? |quota )?reset (?:is )?(?:rolling out|going out|underway)(?: now)?[!.]*$/i.test(own))
    return result('reset','confirmed','Tibo says the reset rollout has begun. Check your own usage.')
  if (reset.test(s) && !unrelated) {
    if (!own || /^RT\b/i.test(own)) return discussion('A summary or repost alone can’t confirm a new reset.')
    if (/\b(cancel(?:led|ed|ling|ing)?|called off|postponed?|delayed|scratch that|nevermind|never mind|won't happen|won't be|no longer|not happening|no reset|false alarm|just kidding|joking|kidding|jk)\b/i.test(own))
      return discussion('Tibo flagged a possible change of plans. Timing is uncertain.')
    if (/\b(banked|bank|manual|redeem|claim|save for later)\b/i.test(s)) {
      if (/\b(deposited|online|added|available|granted|credited|can now|sent|gave|giving|landed)\b/i.test(s) && !/\b(not|no|if|might|maybe)\b|\?/i.test(s))
        return result('reset','banked','Check your account for a reset you can use later.')
      return discussion('The post discusses manual resets and gives no automatic reset time.')
    }
    const claim = own.split(/(?<=[.!?])\s+/).filter(line=>reset.test(line) &&
      !/\?|\b(no|not|never|without|won't|don't|didn't|can't|isn't|haven't|hasn't|aren't|if|unless|wish|hope|maybe|might|could|should we|how about|would|rumou?r|unlikely|cancelled|canceled|delayed|yesterday|last week|last night)\b|["“”]/i.test(line))
    for (const line of claim) {
      // Anchor relative notices to the tweet ID's timestamp, never to refresh time.
      const duration = line.match(/\b(?:reset|resets)(?: (?:is|will|land|lands|landing|happen|happening|coming|arrive|arriving|again|drop|dropping|going|out|be|live|everyone|for|all|users))* (in|within) (the next )?(?:(about|around|roughly) )?(\d{1,3}|an?|one|two|three|half an?)?\s*(minutes?|mins?|hours?|hrs?)\b/i)
      if (duration && !/\b(?:personal|my|your|each|every|normally|usually)\b/i.test(line)) {
        const [_,pre,next,approx,num,unit] = duration
        const amount = !num && next ? 1 : ({a:1,an:1,one:1,two:2,three:3,'half an':0.5,'half a':0.5})[num?.toLowerCase()] || Number(num)
        const ms = amount * (/^h/i.test(unit)?3600000:60000)
        if (ms>0 && ms<=86400000 && Number.isFinite(Date.parse(post.at))) {
          const timing = next || /within/i.test(pre) ? 'by' : approx ? 'around' : 'at'
          return result('reset','forecast',timing==='by'?'Tibo gave a window. The countdown ends at its latest possible time.':'The timer starts from the original post time and uses Tibo’s stated interval.',{timing,target:new Date(Date.parse(post.at)+ms).toISOString()})
        }
      }
      if (/^(?:it'?s |ok(?:ay)?[,. ]+)?time (?:for (?:a |another )?|to )reset[.! ]*$/i.test(line))
        return result('reset','imminent','Tibo hinted that a reset is imminent without specifying a time.')
      if (/^(?:(?:the |next )?(?:codex |usage |limits? )?reset(?: is| will be)? (?:at|by|before|around|today|tomorrow|tonight)\b)/i.test(line) ||
          /\b(?:(?:i|we)(?:'ll| will| are going to|'re going to) (?:\w+ ){0,3}(?:a |another )?reset|(?:usage |rate )?limits? will (?:be )?reset|reset (?:is |will be )?(?:lands?|landing|coming|scheduled|happening|will land|will happen|will go live|going out|goes live)|(?:^|another |next |a )reset (?:tomorrow|today|tonight|by|at|before|around))\b/i.test(line)) {
        const when = clock(line,post.at)
        return result('reset','forecast',when.target ? 'Tibo announced a reset time. Check your account for delivery.' :
          when.day ? 'Tibo gave a date but no exact time.' : 'Tibo announced a reset without specifying when.',when)
      }
    }
    if (claim.some(line=>/\b(?:(?:we|i)(?: have|'ve| just| have just|'ve just) reset|(?:limits?|usage) (?:have |has |were |was |now |just )(?:now |just )?(?:been )?reset|reset (?:has |is |just )?(?:landed|done|completed|live|rolled out|finished|went out))\b/i.test(line)))
      return result('reset','confirmed','Tibo says the reset landed. Check your usage page.')
    if (claim.length && topic && hints.announced>=0.85)
      return discussion('The model flagged a possible reset announcement. No reliable time was found.')
    return discussion('Tibo mentioned a reset without announcing a new one.')
  }
  if (/\b(promo\w*|discount\w*|giveaway|coupon\w*|free (month|trial|credits?)|gift(?:ing|ed)?|\d+[x×] (?:usage|limits?)|double (?:usage|limits?))\b|\d+% off|优惠|促销|赠送/i.test(s))
    return result('promo','other','See the post for offer details and eligibility.')
  if (/\b(hackathon|meetup|livestream|webinar|devday|workshop|challenge|contest|join us|register|ama|event)\b|活动|报名/i.test(s))
    return result('event','other','See the post for event details and how to join.')
  if (!unrelated && thread) return discussion('The thread mentions a reset. Tibo’s reply gives no schedule.')
  if (hints.model==='Codex CLI') {
    if (!unrelated && hints.category==='reset') return discussion('Codex found a possible reset discussion in the conversation.')
    if (['event','promo'].includes(hints.category)) return result(hints.category,'other','Codex flagged this post. Check the original for details.')
  }
  if (!unrelated && topic) return discussion('AI flagged a possible reset discussion. Tibo made no clear commitment.')
  return result('other','other','No clear reset, offer or event announcement.')
}



const minute = 60000
const day = 1440 * minute
const pt = new Intl.DateTimeFormat('en-US', {
  timeZone:'America/Los_Angeles', hourCycle:'h23', year:'numeric', month:'2-digit',
  day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit'
})

function wall(ms) {
  const p = Object.fromEntries(pt.formatToParts(ms).map(x => [x.type, x.value]))
  return { date:p.year+'-'+p.month+'-'+p.day, seconds:+p.hour*3600 + +p.minute*60 + +p.second }
}

// A nonexistent or repeated local time during a DST transition is ambiguous.
function instant(date, mins) {
  const utc = Date.parse(date+'T00:00:00Z') + mins*minute
  if (!Number.isFinite(utc) || mins >= 1440) return 0
  const valid = [7,8].map(offset=>utc+offset*3600000).filter(ms=>{
    const time = wall(ms)
    return time.date === date && time.seconds === mins*60
  })
  return valid.length === 1 ? valid[0] : 0
}

function cancelled(p) {
  if (/^(cancelled|canceled|postponed|delayed)$/.test(p.analysis.status)) return true
  const s = (p.text || '').replace(/’/g,"'").trim()
  if (/^RT\b|\?|\b(?:not|never|isn't) (?:cancel\w*|delayed|postponed)\b/i.test(s)) return false
  if (/\b(banked|manual|password|factory|device|router)\b/i.test(s)) return false
  return /\b(?:no (?:more |new |global )?resets?|(?:won't|will not|can't) (?:be |do |ship |a |another )*reset|resets?[^.!?]{0,50}\b(?:cancelled|canceled|postponed|delayed|called off|won't happen|not happening)|(?:cancell?ed|postponed|delayed|cancelling|canceling|called off) (?:the |today's |tomorrow's |this )*reset)\b|取消重置|重置已取消|重置推迟/i.test(s)
}

function imminent(p) {
  if (p.analysis.status === 'imminent') return true
  if (p.analysis.status !== 'discussion' || p.analysis.category !== 'reset') return false
  const text = (p.text || '').trim()
  if (/^RT\b|\?|["“”]|\b(?:banked|manual|if|not|never|might|could|maybe|no|kidding|tomorrow|yesterday)\b/i.test(text)) return false
  return /\breset (?:is |will be )?(?:imminent|incoming|soon|any ?time now|about to (?:happen|land))\b|\babout to reset\b|即将重置|马上重置/i.test(text)
}

function hintFor(p, prior) {
  if (p.id === '2138064766333804799') return true
  if (p.isReply && ![p.parentId,p.rootId,p.parent?.id,p.root?.id].includes(prior.id)) return false
  return /^(?:when (?:is|would be) a good time|any ?time now|are you ready for (?:a |the )?reset)[?.! ]*$/i.test((p.text || '').trim())
}

const none = (reason,post) => ({target:0, mode:'none', reason, post, sample:[]})
const ascending = (a,b) => a-b
const newest = (a,b) => Date.parse(b.at)-Date.parse(a.at)

function forecast(feed, now = Date.now()) {
  const past = item => item && Date.parse(item.at) > 0 && Date.parse(item.at) <= now
  const posts = (feed?.posts || []).filter(past).sort(newest).map(p =>
    p.analysis ? p : {...p,analysis:analyze(p,feed)})
  const seen = new Set(), times = new Set()
  const observations = (feed?.observations || []).filter(past).sort(newest).filter(o=>{
    const ms = Date.parse(o.at)
    if (!o.id || seen.has(o.id) || times.has(ms)) return false
    seen.add(o.id)
    times.add(ms)
    return true
  })
  const observed = Date.parse(observations[0]?.at) || 0
  const post = posts.find(p => ['forecast','confirmed'].includes(p.analysis.status) || cancelled(p) || imminent(p))
  const announced = Date.parse(post?.at) || 0
  // A single account receiving the reset does not end a stated rollout window.
  const rolling = post?.analysis.rollout && now < Date.parse(post.analysis.target)
  if (post && (announced > observed || rolling)) {
    const a = post.analysis
    if (cancelled(post)) return none('Tibo canceled or postponed the reset. Waiting for a new announcement.',post)
    if (a.status === 'forecast' || imminent(post)) {
      const target = Date.parse(a.target)
      if (Number.isFinite(target)) {
        const mode = ['by','around'].includes(a.timing) ? a.timing : 'at'
        const reason = {by:'Tibo gave a deadline. The reset may happen earlier.',around:'Tibo gave an approximate time. The reset may happen earlier or later.',at:'Tibo announced this time. Check your usage page to see if your limits have reset.'}[mode]
        return {target,mode,reason: a.rollout || a.inferred ? a.reason : reason,post,sample:[]}
      }
      if (!a.day) {
        const until = announced + day
        if (now >= until) return none('More than 24 hours have passed without a reset confirmation.',post)
        if (/\b(?:next (?:week|month|year)|in \d+ (?:days?|weeks?|months?)|someday)\b/i.test(post.text || ''))
          return none('Tibo mentioned a future reset without specifying a date.',post)
        return {target:0,mode:'anytime',until,post,sample:[],
          reason:'Tibo signaled a reset without naming a time. This alert stays up for 24 hours unless new information arrives.'}
      }
      const start = instant(a.day,0)
      if (!start) return none('The date is unclear. Check the original post.',post)
      const tomorrow = new Date(Date.parse(a.day+'T00:00:00Z')+day).toISOString().slice(0,10)
      const until = instant(tomorrow,0)
      if (now >= until) return none('The announced day has ended in Pacific time. We haven’t seen confirmation of a reset.',post)
      if (now >= start) {
        const hint = posts.find(p=>Date.parse(p.at)>announced && Date.parse(p.at)>=start && hintFor(p,post))
        return {target:0,mode:'anytime',until,post:hint || post,prior:hint ? post : undefined,sample:[],
          reason:hint ? 'Tibo announced a reset for today, then asked about timing. It could happen anytime. No exact time is confirmed.' :
            'Tibo announced a reset for today, Pacific time. It could happen anytime.'}
      }
      // Freeze the sample at announcement time, even after the estimate passes.
      const sample = observations.filter(o => Date.parse(o.at) >= announced-60*day).slice(0,8)
      if (!sample.length) return none('Tibo gave a date only. No reset observations were available in the previous 60 days.',post)
      const seconds = sample.map(o=>wall(Date.parse(o.at)).seconds).sort(ascending)
      const rank = Math.ceil(sample.length*0.75)
      const estimate = instant(a.day,Math.round(seconds[rank-1]/60))
      if (!estimate) return none('The estimated Pacific time is ambiguous. Waiting for more information.',post)
      return {target:estimate,mode:'day',until:start,post,sample,
        reason:'Tibo gave a date only. This estimate uses the 75th percentile of the last '+sample.length+' observed reset times in the prior 60 days, rounded to the nearest minute in Pacific time.'}
    }
  }
  const sample = observations.slice(0,8)
  if (sample.length < 2) return none('No new time announced. We need at least two observed resets to estimate the next one.')
  const gaps = sample.slice(1).map((o,i)=>Date.parse(sample[i].at)-Date.parse(o.at)).sort(ascending)
  const median = (gaps[Math.floor(gaps.length/2)] + gaps[Math.floor((gaps.length-1)/2)]) / 2
  return {target:Math.max(observed,announced)+median, mode:'history',sample,
    post:announced > observed ? post : undefined,
    reason:'No new time announced. This low-confidence estimate adds the median of the last '+gaps.length+' reset intervals to the latest observed or confirmed reset.'}
}

return {analyze,forecast,cancelled,imminent,instant}
})()
// END GENERATED SIGNALS
const reactions=['got','waiting']
const prefix='poll:'+poll+':'
const firstStart='2026-12-30T01:16:45.000Z'
const historyPrefix=prefix+'history:'
const roundKey=n=>historyPrefix+String(n).padStart(16,'0')
const lifeKey=prefix+'lifecycle'
const firstState={phase:'celebrate',phaseUntil:Date.parse('2026-12-30T02:20:00Z'),
  reactionPoll:'rollout-2138086935554113935',last:Date.parse('2026-12-30T01:37:03.827Z')}
const firstDeadline=Date.parse('2026-12-30T02:00:00Z')
// This live event has an announced closing time, including on existing D1 installs.
const closesAt=s=>s.phase==='celebrate'&&s.reactionPoll===firstState.reactionPoll?firstState.phaseUntil:s.phaseUntil
const reportsFrom=state=>state.reportsFrom??(state.reactionPoll===firstState.reactionPoll?firstDeadline:0)
const lifeSQL=`(SELECT v FROM tibo_time WHERE k='${lifeKey}')`
const roundSQL=`COALESCE((SELECT CAST(v AS INTEGER) FROM tibo_time WHERE k='${prefix}round'),1)`
const archiveKeySQL=`'${historyPrefix}'||printf('%016d',${roundSQL})`
const startSQL=`COALESCE((SELECT v FROM tibo_time WHERE k='${prefix}opened'),'${firstStart}')`
const reactionSQL=`('poll:' || json_extract(${lifeSQL},'$.reactionPoll') || ':')`
function histogramSQL(name,prefix) {
  const minuteSQL=`(${reactionSQL}||'${prefix}:')`
  return `(SELECT json_group_array(json_array(ms,n)) FROM (
  SELECT CAST(substr(k,length(${minuteSQL})+1) AS INTEGER) AS ms, CAST(v AS INTEGER) AS n
  FROM tibo_time WHERE k>=${minuteSQL} AND k<${minuteSQL}||'~'
    AND CAST(v AS INTEGER)>0 ORDER BY k)) AS ${name}`
}
const heatSQL=histogramSQL('heat','minute')+','+histogramSQL('prayers','prayer')
const counters=choices.map(c=>"COALESCE((SELECT CAST(v AS INTEGER) FROM tibo_time WHERE k='"+prefix+c+"'),0) AS n_"+c).join(',')
const roundColumns=`${roundSQL} AS generation,${startSQL} AS started,${counters}`
const columns=`${roundColumns},${lifeSQL} AS life,
  (SELECT v FROM tibo_time WHERE k=${archiveKeySQL}) AS settled,${heatSQL},`+
  reactions.map(c=>`COALESCE((SELECT CAST(v AS INTEGER) FROM tibo_time WHERE k=${reactionSQL}||'${c}'),0) AS n_${c}`).join(',')
const historySQL=`(SELECT json_group_array(json(v)) FROM (SELECT v FROM tibo_time
  WHERE k>='${historyPrefix}' AND k<? ORDER BY k DESC LIMIT 10)) AS history`
const endHistory=historyPrefix+'~'
const totals='SELECT '+columns+','+historySQL
function archiveRound(db,reason,at,guard='1') {
  return db.prepare(`INSERT OR IGNORE INTO tibo_time(k,v)
    SELECT ${archiveKeySQL},json_object('round',generation,'total',n_now+n_wait+n_skip,
      'counts',json_object('now',n_now,'wait',n_wait,'skip',n_skip),
      'reason',?,'startAt',started,'at',?)
    FROM (SELECT ${roundColumns}) WHERE ${guard}`).bind(reason,at)
}
function advance(db,at,guard='1'){
  return [
    db.prepare(`DELETE FROM tibo_time WHERE k IN ('${prefix}now','${prefix}wait','${prefix}skip') AND (${guard})`),
    db.prepare(`INSERT OR REPLACE INTO tibo_time(k,v) SELECT '${prefix}opened',? WHERE ${guard}`).bind(at),
    db.prepare(`INSERT OR REPLACE INTO tibo_time(k,v) SELECT '${prefix}round',${roundSQL}+1 WHERE ${guard}`)
  ]
}
// Seed exactly once on the original installation, without replacing its archive or reactions.
const initialized=new WeakSet()
async function settle(db) {
  if (initialized.has(db)) return
  await withSchema(db,()=>db.batch([
    archiveRound(db,'rollout',new Date().toISOString(),`${roundSQL}=1 AND ${lifeSQL} IS NULL`),
    db.prepare('INSERT OR IGNORE INTO tibo_time(k,v) VALUES(?,?)').bind(lifeKey,JSON.stringify(firstState))
  ]))
  initialized.add(db)
}
function currentPhase(state,now=Date.now()) {
  const end=closesAt(state)
  return end && now>=end?'coffee':state.phase
}
function aggregate(row) {
  const state=JSON.parse(row.life)
  const phase=currentPhase(state)
  const r=row.settled?JSON.parse(row.settled):null
  const counts=r?.counts||{now:+row.n_now,wait:+row.n_wait,skip:+row.n_skip}
  return {poll,round:+row.generation,counts,total:counts.now+counts.wait+counts.skip,
    roundStartedAt:r?.startAt||row.started,history:JSON.parse(row.history||'[]'),
    closed:phase!=='vote',phase,phaseUntil:phase==='coffee'?0:closesAt(state),
    reportsFrom:reportsFrom(state),reactionPoll:state.reactionPoll,heat:JSON.parse(row.heat||'[]'),prayers:JSON.parse(row.prayers||'[]'),
    reactions:{got:Number(row.n_got),waiting:Number(row.n_waiting)}}
}
// Only chronological, actionable signals change state. History estimates never do.
async function lifecycle(db,writes,feed) {
  const state=JSON.parse(await read(db,lifeKey))
  const now=Date.now(), isoNow=new Date(now).toISOString()
  const previous=JSON.stringify(state)
  state.phaseUntil=closesAt(state)
  const events=[]
  for (const p of list(feed.posts)) {
    const time=Date.parse(p.at)
    if (!(time>state.last && time<=now)) continue
    const post={...p,analysis:signals.analyze(p,feed)}
    const a=post.analysis
    if(a.category!=='reset') continue
    if(signals.cancelled(post))events.push({time,kind:'cancel'})
    else if(a.rollout||a.status==='confirmed'){
      events.push({time,kind:'land',id:p.id,target:a.rollout?Date.parse(a.target):0})
    }else if(a.status==='forecast'||signals.imminent(post)){
      const pred=signals.forecast({posts:[post],observations:[]},time)
      let until=pred.target||pred.until
      if(a.day){
        const next=new Date(Date.parse(a.day+'T00:00:00Z')+86400000).toISOString().slice(0,10)
        until=signals.instant(next,0)
      }
      if(until>time)events.push({time,kind:'vote',until})
    }
  }
  for(const o of list(feed.observations)){
    const time=Date.parse(o.at)
    if(time>state.last && time<=now && validID(o.id))events.push({time,kind:'land',id:o.id})
  }
  let open=false,close=''
  const archive=reason=>{
    if(!open&&!close)close=reason
    open=false
  }
  const expire=t=>{
    if(state.phase==='coffee'||currentPhase(state,t)!=='coffee')return
    if(state.phase==='vote')archive('expired')
    state.phase='coffee'
    state.phaseUntil=0
  }
  for(const e of events.sort((a,b)=>a.time-b.time)){
    expire(e.time)
    state.last=e.time
    if(e.kind==='land'&&'rollout-'+e.id===firstState.reactionPoll&&e.time>=firstState.phaseUntil)continue
    if(e.kind==='vote'){
      if(state.phase!=='vote')open=true
      Object.assign(state,{phase:'vote',phaseUntil:e.until,reactionPoll:'',reportsFrom:0})
    }else if(e.kind==='cancel'){
      if(state.phase==='vote')archive('cancelled')
      state.phase='coffee'
      state.phaseUntil=0
    }else{
      if(state.phase==='vote')archive('rollout')
      if(state.phase!=='celebrate'){state.reactionPoll='rollout-'+e.id;state.reportsFrom=0}
      if(e.target)state.reportsFrom=e.target
      const latest=Math.max(e.time,e.target||0)+1800000
      state.phaseUntil=state.phase==='celebrate'?Math.max(state.phaseUntil,latest):latest
      state.phase='celebrate'
      state.phaseUntil=closesAt(state)
    }
  }
  expire(now)
  if(close)writes.push(archiveRound(db,close,isoNow))
  if(open)writes.push(...advance(db,isoNow))
  if(JSON.stringify(state)!==previous)writes.push(db.prepare('UPDATE tibo_time SET v=? WHERE k=?').bind(JSON.stringify(state),lifeKey))
}
async function withSchema(db,run) {
  try { return await run() }
  catch (e) {
    if (!String(e).includes('no such table')) throw e
    await db.prepare(sql).run()
    return run()
  }
}
// Only feed.observations holds sample-account resets. Never log a forecast.
// Capture votes inside the feed transaction. Detection may trail the reset.
const resetLogRange = "k >= 'reset-log:' AND k < 'reset-log;'"
const resetLogSQL = `(SELECT json_group_array(json(v)) FROM (
  SELECT v FROM tibo_time WHERE ${resetLogRange}
  ORDER BY json_extract(v,'$.at') DESC,k DESC
))`
function appendResetLog(db,writes,feed) {
  const now=Date.now(), seen=new Set(), resets=[]
  for (const o of feed.observations || []) {
    if (!validID(o?.id) || seen.has(o.id) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(o.at)) continue
    const ms=Date.parse(o.at)
    if (!(ms>=Date.parse('2026-12-30T01:16:45.000Z') && ms<=now)) continue
    const at=new Date(ms).toISOString()
    if (at.slice(0,10)!==o.at.slice(0,10)) continue
    seen.add(o.id)
    resets.push({id:o.id,at})
  }
  // Oldest first so that a batch with several new observations chains correctly.
  resets.sort((a,b)=>a.at<b.at?-1:a.at>b.at?1:0)
  const insert=`INSERT OR IGNORE INTO tibo_time(k,v)
    SELECT ?,json_object('id',?,'at',?,
      'detectedAt',strftime('%Y-%m-%dT%H:%M:%fZ','now'),
      'round',generation,'total',n_now+n_wait+n_skip,
      'counts',json_object('now',n_now,'wait',n_wait,'skip',n_skip),
      'allVotes',COALESCE((SELECT SUM(json_extract(v,'$.total')) FROM tibo_time
        WHERE k>='${historyPrefix}' AND k<${archiveKeySQL}),0)+n_now+n_wait+n_skip,
      'priorAt',COALESCE((SELECT MAX(json_extract(v,'$.at')) FROM tibo_time
        WHERE ${resetLogRange} AND json_extract(v,'$.at') < ?),?))
    FROM (SELECT ${roundSQL} AS generation,${counters})
    WHERE NOT EXISTS (SELECT 1 FROM tibo_time WHERE k=?)`
  for (let i=Math.max(0,resets.length-3);i<resets.length;i++) {
    const {id,at}=resets[i], key='reset-log:'+id
    const anchor=resets[i-1]?.at || '2026-12-30T00:08:58.273Z'
    writes.push(db.prepare(insert).bind(key,id,at,at,anchor,key))
  }
}
async function getResetLog(db) {
  const row=await withSchema(db,()=>db.prepare('SELECT '+resetLogSQL+' AS resets').first())
  return JSON.parse(row.resets)
}

// A shared reference clock. This is a projection from the last sample,
// independent of personal allowances, polls, alerts and announcement detection.
function regularClock(feed,serverNow=Date.now()){
  let anchor=null
  for(const o of list(feed?.observations)){
    const time=Date.parse(o?.at)
    if(validID(o?.id)&&time>0&&time<=serverNow&&time>anchor)anchor=time
  }
  const next=hours=>{
    const span=hours*3600000
    return anchor?anchor+(1+Math.floor((serverNow-anchor)/span))*span:null
  }
  return {serverNow,anchor,windows:{fiveHour:next(5),weekly:next(168)}}
}
async function readFeed(db) {
  const row=await withSchema(db,()=>db.prepare("SELECT v,"+columns+","+historySQL+" FROM tibo_time WHERE k='feed'").bind(endHistory).first())
  if (!row?.v) return
  const clock=regularClock(JSON.parse(row.v))
  return row.v.slice(0,-1)+',"poll":'+JSON.stringify(aggregate(row))+',"clock":'+JSON.stringify(clock)+'}'
}
async function cast(db,item) {
  const {id,vote}=item
  const voting=item.poll===poll
  const round=item.round??1
  const scope=voting?(round===1?poll:poll+':'+round):item.poll
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(scope+':'+id.toLowerCase()))
  const key='ballot:'+scope+':'+btoa(String.fromCharCode(...new Uint8Array(digest)))
  const counter=voting?prefix:'poll:'+scope+':'
  const now=Date.now()
  // Values interpolated here have strict decimal / integer checks in ballot().
  const gate=scope===firstState.reactionPoll&&now>=firstState.phaseUntil?'0 AND ':''
  const validPhase=gate+`(json_extract(${lifeSQL},'$.phase')='${voting?'vote':'celebrate'}'
    AND json_extract(${lifeSQL},'$.phaseUntil')>${now} AND `+
    (voting?`${roundSQL}=${round}`:`json_extract(${lifeSQL},'$.reactionPoll')='${scope}'`)+')'
  // A retry of the latest waiting batch must not undo a subsequent "Got mine".
  // Only one receipt per anonymous ballot, never an event log of individual taps.
  const receipt=vote==='waiting' && item.nonce?.toLowerCase()
  const guard=receipt?validPhase+` AND NOT EXISTS (SELECT 1 FROM tibo_time
    WHERE k='${key}:receipt' AND v='${receipt}')`:validPhase
  const writes=[db.prepare(`SELECT ${validPhase} AS accepted`)]
  const minuteKey=key+':minute'
  const threshold=`COALESCE(json_extract(${lifeSQL},'$.reportsFrom'),${scope===firstState.reactionPoll?firstDeadline:0})`
  // Once the clock crosses zero the early mark stays yellow. Release just the
  // browser's live selection on its next tap, inside this same transaction.
  if(!voting)writes.push(db.prepare(`UPDATE tibo_time SET v='early'
    WHERE k=? AND v='got' AND ${guard} AND ${now}>=${threshold}
    AND EXISTS(SELECT 1 FROM tibo_time WHERE k=? AND v < ? || ${threshold})`)
    .bind(key,minuteKey,counter+'minute:'))
  writes.push(
    db.prepare(`UPDATE tibo_time SET v=v-1 WHERE k=? || (SELECT v FROM tibo_time WHERE k=? AND v<>?) AND ${guard}`)
      .bind(counter,key,vote),
    db.prepare(`INSERT INTO tibo_time(k,v) SELECT ?,'1' WHERE ${guard}
      AND NOT EXISTS (SELECT 1 FROM tibo_time WHERE k=? AND v=?) ON CONFLICT(k) DO UPDATE SET v=v+1`)
      .bind(counter+vote,key,vote)
  )
  if(!voting){
    const bucket=counter+'minute:'
    const minute=Math.floor(now/60000)*60000
    const bucketSQL=`? || CASE WHEN ${threshold} BETWEEN ${minute} AND ${now} THEN ${threshold} ELSE ${minute} END`
    if(vote==='got')writes.push(
      db.prepare(`INSERT INTO tibo_time(k,v) SELECT ${bucketSQL},'1' WHERE ${guard}
        AND NOT EXISTS (SELECT 1 FROM tibo_time WHERE k=? AND v='got')
        ON CONFLICT(k) DO UPDATE SET v=v+1`).bind(bucket,key),
      db.prepare(`INSERT INTO tibo_time(k,v) SELECT ?,${bucketSQL} WHERE ${guard}
        AND NOT EXISTS (SELECT 1 FROM tibo_time WHERE k=? AND v='got')
        ON CONFLICT(k) DO UPDATE SET v=excluded.v`).bind(minuteKey,bucket,key)
    )
    else writes.push(
      db.prepare(`UPDATE tibo_time SET v=v-1 WHERE k=(SELECT v FROM tibo_time WHERE k=?)
        AND EXISTS(SELECT 1 FROM tibo_time WHERE k=? AND v='got') AND ${guard}`).bind(minuteKey,key),
      db.prepare(`DELETE FROM tibo_time WHERE k=? AND ${guard}`).bind(minuteKey),
      db.prepare(`INSERT INTO tibo_time(k,v) SELECT ?,? WHERE ${guard}
        ON CONFLICT(k) DO UPDATE SET v=v+excluded.v`)
        .bind(counter+'prayer:'+(Math.floor(now/60000)*60000),item.taps??1)
    )
  }
  writes.push(db.prepare(`INSERT INTO tibo_time(k,v) SELECT ?,? WHERE ${guard}
    ON CONFLICT(k) DO UPDATE SET v=excluded.v WHERE v<>excluded.v`).bind(key,vote))
  if(receipt)writes.push(db.prepare(`INSERT OR REPLACE INTO tibo_time(k,v) SELECT ?,? WHERE ${guard}`)
    .bind(key+':receipt',receipt))
  if(voting){
    const at=new Date(now).toISOString()
    const done=`${guard} AND EXISTS(SELECT 1 FROM tibo_time WHERE k=${archiveKeySQL})`
    writes.push(archiveRound(db,'threshold',at,guard+' AND n_now+n_wait+n_skip=1000'),...advance(db,at,done))
  }
  writes.push(db.prepare(totals).bind(endHistory))
  const results=await db.batch(writes)
  const accepted=!!results[0].results[0].accepted,value=aggregate(results.at(-1).results[0])
  if(accepted&&vote==='got')value.recordedAt=now
  return {accepted,value}
}
async function ballot(request) {
  if (!request.body || Number(request.headers.get('Content-Length'))>512) return null
  const reader=request.body.getReader(), buf=new Uint8Array(512)
  let size=0
  for (;;) {
    const {value,done}=await reader.read()
    if (done) break
    if (size+value.length>buf.length) {await reader.cancel();return null}
    buf.set(value,size)
    size+=value.length
  }
  const item=JSON.parse(new TextDecoder().decode(buf.subarray(0,size)))
  const allowed=item?.poll===poll?choices:typeof item?.poll==='string'&&/^rollout-[1-9]\d{14,18}$/.test(item.poll)?reactions:[]
  const uuid=s=>typeof s==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s)
  if (!allowed.includes(item?.vote) || !uuid(item.id) ||
      (item.nonce!==undefined && !uuid(item.nonce)) ||
      (item.round!==undefined && (!Number.isSafeInteger(item.round) || item.round<1)) ||
      (item.taps!==undefined && (!Number.isInteger(item.taps) || item.taps<1 || item.taps>15))) return null
  return item
}
export default {
  async scheduled(event,env) { await Promise.all([sync(env.DB),expirePresence(env.DB),teaChat.sweep(env.DB),expireUsage(env.DB),ttExpireScores(env.DB).catch(()=>{}),teaWatchSweep(env.DB).catch(()=>{}),ttAuth.expire(env.DB).catch(()=>{}),runTeaDaily(event,env).catch(()=>console.warn("Daily brief unavailable"))]) },
  async fetch(request,env,ctx) {
    const path=new URL(request.url).pathname
    if(path==='/watch')return teaWatchApi(request,env)
    if(path==='/study')return ttAuth.api(request,env.DB,env.GOOGLE_CLIENT_ID)
    if(path==='/feedback')return receiveFeedback(request,env.DB)
    if(path==='/insights'||path==='/insights/setup'||path==='/insights/feedback')return ownerReport(request,env.DB,path)
    if(path==='/usage')return usage(request,env.DB)
    if(path==='/chat')return teaChat.fetch(request,env.DB)
    if(path==='/presence')return presence(request,env.DB)
    if(path==='/listen'||path==='/resolve-bili')return teaListen(request,env.DB,path)
    const isPoll=path==='/poll'
    const responseHeaders=isPoll?{...headers,'Access-Control-Allow-Methods':'GET, HEAD, POST, OPTIONS',
      'Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600'}:headers
    const reply=(status,value)=>new Response(request.method==='HEAD'?null:value,{status,headers:responseHeaders})
    if (!isPoll && path!=='/feed.json' && path!=='/health' && path!=='/clock') return reply(404,'{"error":"Not found"}')
    if (isPoll && ['POST','OPTIONS'].includes(request.method) && request.headers.get('Origin')!==host)
      return reply(403,'{"error":"Origin not allowed"}')
    if (request.method==='OPTIONS') return reply(204,null)
    if (!['GET','HEAD'].includes(request.method) && !(isPoll && request.method==='POST')) return reply(405,'{"error":"Method not allowed"}')
    if (!env.DB) return reply(503,'{"error":"DB binding unavailable"}')
    try {
      if(path==='/clock'){
        const feed=JSON.parse(await read(env.DB,'feed')||'{}')
        return reply(200,JSON.stringify(regularClock(feed)))
      }
      await settle(env.DB)
      if (isPoll) {
        if (request.method==='POST') {
          if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='application/json')
            return reply(415,'{"error":"Expected JSON"}')
          const item=await ballot(request).catch(()=>null)
          if (!item) return reply(400,'{"error":"Invalid ballot"}')
          const result=await cast(env.DB,item)
          return reply(result.accepted?200:409,JSON.stringify(result.value))
        }
        if(new URL(request.url).searchParams.get('resets')==='1')
          return reply(200,JSON.stringify({resets:await getResetLog(env.DB)}))
        const before=new URL(request.url).searchParams.get('before')
        if (before!==null && (!/^[1-9]\d{0,15}$/.test(before) || !Number.isSafeInteger(+before)))
          return reply(400,'{"error":"Invalid round"}')
        const row=await withSchema(env.DB,()=>env.DB.prepare(totals).bind(before===null?endHistory:roundKey(+before)).first())
        return reply(200,JSON.stringify(aggregate(row)))
      }
      const key=path==='/health'?'health':'feed'
      const load=()=>key==='feed'?readFeed(env.DB):read(env.DB,key)
      let body=await load()
      if (!body) {
        await sync(env.DB)
        body=await load()
      }
      // If a cron tick is missed, allow a single background catch-up.
      // Normal reads do no extra work and the same D1 lease guards all writers.
      if(body && key==='feed' && ctx?.waitUntil &&
         Date.now()-Date.parse(JSON.parse(body).checkedAt)>190000)
        ctx.waitUntil(sync(env.DB))
      return body?reply(200,body):reply(503,'{"error":"Initializing"}')
    } catch { return reply(503,'{"error":"Storage unavailable"}') }
  }
}

// GET /presence reads the room. POST JSON {id:<browser UUIDv4>} renews a
// 60-second seat. Counts only unless a POST explicitly sets voice:true.
// Optional party is a 128-bit invitation in lowercase hex. Only a matching
// participant receives their neighbor's artwork and current public bubble.
// A voice frame also contains serverNow and up to five 18-second bubbles.
// POST Accept: application/x-ndjson streams this shape at 0,10,20,30 seconds.
// POST JSON or text/plain {id,leave:true} releases that seat and returns 204.
// Only a short-lived, independent digest and heartbeat time are stored. The
// first Base64 digit gives each seat stable artwork, never inferred behavior.
const presenceTable='CREATE TABLE IF NOT EXISTS tibo_presence (id TEXT PRIMARY KEY, seen INTEGER NOT NULL)'
const activeWindow=60000
// One short-lived anonymous membership per seat. The invite itself stays
// out of storage and responses. Leaving or sweeping a seat drops its link.
const buddyTable=`CREATE TABLE IF NOT EXISTS tibo_buddy (
 seat TEXT PRIMARY KEY REFERENCES tibo_presence(id) ON DELETE CASCADE,
 party TEXT NOT NULL, joined INTEGER NOT NULL, seen INTEGER NOT NULL
)`
const buddyIndex='CREATE INDEX IF NOT EXISTS tibo_buddy_group ON tibo_buddy(party,joined)'
function joinBuddy(db,{seat,group},now){
 return db.prepare(`INSERT INTO tibo_buddy(seat,party,joined,seen)
  SELECT id,?,?,seen FROM tibo_presence WHERE id=?
  ON CONFLICT(seat) DO UPDATE SET party=excluded.party,seen=excluded.seen,
   joined=CASE WHEN party<>excluded.party OR seen<=? THEN excluded.joined ELSE joined END
  WHERE joined<=excluded.joined AND (party<>excluded.party OR seen<excluded.seen)`)
  .bind(group,now,seat,now-activeWindow)
}
const seatFigures=`COUNT(*) AS online,
 COALESCE(SUM(substr(id,1,1) GLOB '[A-Z0-5]'),0) AS readers
 FROM tibo_presence WHERE seen>?`
const seatTotals='SELECT '+seatFigures
// One short-lived aggregate per D1 binding, per Worker isolate. Only plain
// public values may enter the cache. Never retain requests or response bodies.
const seatReads=new WeakMap(),streamReads=new WeakMap()
async function publicSample(cache,db,key,now,load,ttl=4000){
 const old=cache.get(db)
 if(old&&old.key===key&&old.at<=now&&now<old.until){
  const sample=await old.promise
  if(now<sample.until)return sample.value
 }
 const entry={key,at:now,until:now+ttl,promise:load()}
 cache.set(db,entry)
 try{
  const sample=await entry.promise
  entry.until=Math.min(entry.until,sample.until)
  return sample.value
 }catch(e){
  if(cache.get(db)===entry)cache.delete(db)
  throw e
 }
}
// Share a short-lived room total across all open player streams. The count
// query runs only when the saved sample has aged out.
async function roomCount(db,viewer,party){
 const now=Date.now()
 let own
 const totals=await publicSample(streamReads,db,'stream',now,async()=>{
  const {sampleAt,...frame}=await withSchema(db,()=>teaChat.sample(db,viewer,[
   db.prepare(`INSERT INTO tibo_time(k,v)
     SELECT 'room:count',(SELECT json_object('at',?,'online',online,'readers',readers) FROM (${seatTotals}))
     WHERE NOT EXISTS(SELECT 1 FROM tibo_time WHERE k='room:count'
       AND json_extract(v,'$.at')>? AND json_type(v,'$.readers')='integer')
     ON CONFLICT(k) DO UPDATE SET v=excluded.v`)
     .bind(now,now-activeWindow,now-4000),
   db.prepare("SELECT json_extract(v,'$.at') AS sampleAt,json_extract(v,'$.online') AS online,json_extract(v,'$.readers') AS readers FROM tibo_time WHERE k='room:count'")
  ],party))
  own=frame
  // Preserve the existing D1 sample deadline, even if another isolate wrote it.
  return {value:{online:frame.online,readers:frame.readers},until:sampleAt+4000}
 })
 if(own)return own
 if(!viewer&&!party)return totals
 // Resolve speech and neighbors freshly for this viewer, in their own batch.
 return teaChat.sample(db,viewer,[db.prepare('SELECT ? AS online,? AS readers').bind(totals.online,totals.readers)],party)
}
// Reuse each heartbeat for the next three updates. A disconnected stream never
// renews the visitor's presence and does not require another client poll.
function roomStream(db,initial,h,viewer,party){
 let timer,cancelled=false
 const encoder=new TextEncoder()
 const body=new ReadableStream({
  start(controller){
   let left=4
   function send(frame){
    if(cancelled)return
    controller.enqueue(encoder.encode(JSON.stringify({...frame,windowSeconds:activeWindow/1000})+'\n'))
    if(--left===0){controller.close();return}
    timer=setTimeout(async()=>{
     if(cancelled)return
     try{send(await roomCount(db,viewer,party))}
     catch{if(!cancelled)controller.close()}
    },10000)
   }
   send(initial)
  },
  cancel(){cancelled=true;clearTimeout(timer)}
 })
 return new Response(body,{headers:{...h,'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store, no-transform'}})
}
async function presence(request,db){
 const h={...headers,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600'}
 const send=(status,data)=>new Response(data==null?null:JSON.stringify(data),{status,headers:h})
 const post=request.method==='POST'
 if((post||request.method==='OPTIONS')&&request.headers.get('Origin')!==host)return send(403,{error:'Origin not allowed'})
 if(request.method==='OPTIONS')return send(204,null)
 if(!post&&request.method!=='GET')return send(405,{error:'Method not allowed'})
 if(!db)return send(503,{error:'Unavailable'})
 const now=Date.now(), since=now-activeWindow
 try{
  let hash=null,viewer=null,party=null
  if(post){
   const type=request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()
   if(!['application/json','text/plain'].includes(type)||!request.body)return send(400,{error:'Expected browser ID'})
   const reader=request.body.getReader()
   let bytes='', size=0
   for(;;){
    const {done,value}=await reader.read()
    if(done)break
    size+=value.length
    if(size>128){await reader.cancel();return send(413,{error:'Too large'})}
    bytes+=new TextDecoder().decode(value)
   }
   let body
   try{body=JSON.parse(bytes)}catch{}
   const id=body?.id
   if(typeof id!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id))
    return send(400,{error:'Expected browser ID'})
   const leave=body.leave===true
   if(leave?Object.keys(body).length!==2:type!=='application/json'||body.leave!==undefined)
    return send(400,{error:'Invalid presence request'})
   if(body.activity!==undefined&&!['book','laptop'].includes(body.activity))
    return send(400,{error:'Invalid activity'})
   if(body.voice!==undefined&&typeof body.voice!=='boolean')return send(400,{error:'Invalid voice option'})
   if(body.party!==undefined&&(typeof body.party!=='string'||!/^[0-9a-f]{32}$/.test(body.party)))
    return send(400,{error:'Invalid invitation'})
   hash=await seatDigest(id)
   if(body.party)party={group:await seatDigest('party:'+body.party),seat:hash}
   if(body.voice===true)viewer=hash
   if(leave){
    try{await db.prepare('DELETE FROM tibo_presence WHERE id=?').bind(hash).run()}
    catch(e){if(!String(e).includes('no such table'))throw e}
    seatReads.delete(db)
    return send(204,null)
   }
  }
  const query=async()=>{
   if(!post)return publicSample(seatReads,db,'room',now,async()=>{
    // A precise GET must drop a seat at 60 seconds, even inside a cache window.
    const {online,readers,oldest}=await teaChat.sample(db,null,[
     db.prepare('SELECT MIN(seen) AS oldest,'+seatFigures).bind(since)
    ],null)
    return {value:{online,readers},until:oldest==null?now+4000:oldest+activeWindow}
   })
   const statements=[]
   if(hash)statements.push(db.prepare(`INSERT INTO tibo_presence(id,seen) VALUES(?,?)
    ON CONFLICT(id) DO UPDATE SET seen=excluded.seen WHERE tibo_presence.seen<?`)
    .bind(hash,now,now-15000))
   if(party)statements.push(joinBuddy(db,party,now),
    db.prepare('DELETE FROM tibo_listen WHERE seat=? AND (party<>? OR joined<>(SELECT joined FROM tibo_buddy WHERE seat=?))')
      .bind(hash,party.group,hash))
   statements.push(db.prepare(seatTotals).bind(since))
   return teaChat.sample(db,viewer,statements,party)
  }
  let totals
  try{totals=await query()}catch(e){
   if(!String(e).includes('no such table'))throw e
   await db.prepare(presenceTable).run()
   if(party)await db.batch([db.prepare(buddyTable),db.prepare(buddyIndex),db.prepare(listenTable)])
   totals=await query()
  }
  if(post)seatReads.delete(db)
  if(post&&request.headers.get('Accept')==='application/x-ndjson')return roomStream(db,totals,h,viewer,party)
  return send(200,{...totals,windowSeconds:activeWindow/1000})
 }catch{return send(503,{error:'Presence temporarily unavailable'})}
}
async function expirePresence(db){
 try{await db.prepare('DELETE FROM tibo_presence WHERE seen<=?').bind(Date.now()-activeWindow).run()}
 catch(e){if(!String(e).includes('no such table'))console.warn('Presence cleanup delayed')}
 try{await db.prepare('DELETE FROM tibo_listen WHERE at<=?').bind(Date.now()-listenLife).run()}
 catch(e){if(!String(e).includes('no such table'))console.warn('Listening cleanup delayed')}
}

async function seatDigest(id){
 const raw=new TextEncoder().encode('cafe:'+id.toLowerCase())
 return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',raw))))
}

// Anonymous Tea chat. Each visit gets an independent in-memory UUIDv4.
// GET /chat?after=<last message id> | POST /chat JSON {token,text,seat?}.
// Successful replies: {messages:[{id,name,text,at}], serverNow, name?, voice?}.
// Times are Unix ms. POST returns the sender's public name. Messages are ordered
// by ascending ID. The client should expire its view using serverNow as well.
const teaChat=(()=>{
const origin=host
const ttl=30*60*1000, cooldown=4000, burst=8, limit=40
const schema=`CREATE TABLE IF NOT EXISTS tibo_chat (
 id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT NOT NULL,
 name TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL
)`
const headers={
 'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, POST, OPTIONS',
 'Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600',
 'Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff',
 'Cache-Control':'no-store','Vary':'Origin'
}
const reply=(status,value,more)=>new Response(value==null?null:JSON.stringify(value),{status,headers:{...headers,...more}})
const fail=(status,error)=>reply(status,{error})
const missing=error=>String(error).includes('no such table: tibo_chat')
const purge=(db,now)=>db.prepare('DELETE FROM tibo_chat WHERE at<=?').bind(now-ttl)
// One short-lived pointer per talking seat. Neither the chat log nor ordinary
// room responses contain any seat key. Leaving a seat removes its pointer.
const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s)
const speakingFor=18000
const voiceTable=`CREATE TABLE IF NOT EXISTS tibo_voice (
 seat TEXT PRIMARY KEY REFERENCES tibo_presence(id) ON DELETE CASCADE,
 speaker TEXT NOT NULL, message INTEGER NOT NULL REFERENCES tibo_chat(id) ON DELETE CASCADE, at INTEGER NOT NULL
)`
const clearVoices=(db,now)=>db.prepare('DELETE FROM tibo_voice WHERE at<=?').bind(now-speakingFor)
async function withVoiceTables(db,attempt){
 try{return await attempt()}catch(e){
  if(!missing(e)&&!String(e).includes('no such table: tibo_voice'))throw e
  await db.batch([db.prepare(presenceTable),db.prepare(schema),db.prepare(voiceTable)])
  return attempt()
 }
}
// The room reads counts and current voices together on the existing heartbeat.
// Never place viewer-specific fields or chat text into the shared count cache.
// Resolve the first two live arrivals in the same snapshot as the room.
// A third visitor sees the ordinary room. No lookup can return the caller.
function neighbor(db,{seat,group},voice,now){
 const sql=`${listenPair}
  SELECT substr(q.seat,1,1) GLOB '[A-Z0-5]' AS book,
   EXISTS(SELECT 1 FROM tibo_listen WHERE seat=q.seat AND joined=q.joined AND party=? AND at>?) AS listening
   ${voice?',(SELECT speaker FROM tibo_voice WHERE seat=q.seat AND at>?) AS speaker':''}
  FROM pair q WHERE q.seat<>? AND EXISTS(SELECT 1 FROM pair WHERE seat=?)`
 const since=now-activeWindow
 return db.prepare(sql).bind(group,since,group,now-listenLife,...(voice?[now-speakingFor]:[]),seat,seat)
}
async function sample(db,viewer,queries,party){
 function unpack(results,speech){
  const totals=results[queries.length-1].results[0]
  if(!party)return totals
  const peer=results[queries.length].results[0]
  const buddy=peer&&totals.online>=2?{book:!!peer.book}:null
  if(buddy&&peer.listening)buddy.listening=true
  if(buddy&&peer.speaker&&speech?.some(m=>m.speaker===peer.speaker&&!m.mine))buddy.speaker=peer.speaker
  return {...totals,buddy}
 }
 if(viewer){
  const serverNow=Date.now()
  try{
   const results=await withVoiceTables(db,()=>db.batch([...queries,
    ...(party?[neighbor(db,party,true,serverNow)]:[]),
    db.prepare(`SELECT c.id,c.name,c.text,c.at,v.speaker,v.seat=? AS mine
     FROM tibo_voice v JOIN tibo_chat c ON c.id=v.message
     JOIN tibo_presence p ON p.id=v.seat
     WHERE v.at>? AND p.seen>? ORDER BY c.id DESC LIMIT 5`)
     .bind(viewer,serverNow-speakingFor,serverNow-activeWindow)
   ]))
   const speech=results.at(-1).results.map(m=>({...m,mine:!!m.mine}))
   return {...unpack(results,speech),serverNow,speech}
  }catch{
   // A failed D1 batch rolls back the heartbeat too. Retry counts alone.
   return {...await sample(db,null,queries,party),serverNow,speech:[]}
  }
 }
 return unpack(await db.batch(party?[...queries,neighbor(db,party,false,Date.now())]:queries))
}
async function announce(db,id,message){
 try{
  const raw=new TextEncoder().encode('tibo-time:speaker:v1:'+id.toLowerCase())
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',raw))
  const speaker=btoa(String.fromCharCode(...digest.subarray(0,16))).replaceAll('+','-').replaceAll('/','_').slice(0,22)
  const seat=await seatDigest(id),now=Date.now()
  if(!message||message.at<=now-speakingFor)return
  // A delayed response from a second tab must not replace a newer message.
  const result=await withVoiceTables(db,()=>db.batch([
   clearVoices(db,now),
   db.prepare(`INSERT INTO tibo_voice(seat,speaker,message,at)
    SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM tibo_presence WHERE id=? AND seen>?)
    ON CONFLICT(seat) DO UPDATE SET message=excluded.message,at=excluded.at
    WHERE excluded.message>tibo_voice.message RETURNING message`)
    .bind(seat,speaker,message.id,message.at,seat,now-activeWindow)
  ]))
  if(result[1].results?.length)return {...message,speaker,mine:true}
 }catch{} // Optional enhancement. Chat is authoritative.
}

// Call from a periodic scheduled event to sweep during idle periods too.
async function sweepChat(db){
 try{await purge(db,Date.now()).run()}catch(e){if(!missing(e))console.warn('Chat cleanup delayed')}
 try{await clearVoices(db,Date.now()).run()}catch(e){if(!String(e).includes('no such table: tibo_voice'))console.warn('Speech cleanup delayed')}
}

async function identity(token){
 // Only a domain-separated digest is retained for the lifetime of a message.
 const raw=new TextEncoder().encode('tibo-time:chat:v1:'+token.toLowerCase())
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',raw))
 const colors='Mint Plum Cedar Honey Maple Indigo Moss Amber Coral Lime Peach Willow Rose Blue Jade Silver'.split(' ')
 const animals='Otter Panda Shiba Gecko Robin Owl Cat Fox Koala Hare Finch Fawn Wren Duck Tiger Badger'.split(' ')
 const name=colors[bytes[0]>>4]+' '+animals[bytes[0]&15]+' '+String((bytes[1]*256+bytes[2])%10000).padStart(4,'0')
 return {name,actor:btoa(String.fromCharCode(...bytes.subarray(3)))}
}
async function input(request){
 // Bounded even for chunked JSON including escaped surrogate pairs.
 const reader=request.body.getReader(), raw=new Uint8Array(3072)
 let size=0
 for(;;){
  const {value,done}=await reader.read()
  if(done)break
  if(size+value.length>raw.length){await reader.cancel();return null}
  raw.set(value,size);size+=value.length
 }
 const item=JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:false}).decode(raw.subarray(0,size)))
 if(!item||typeof item.text!=='string'||!uuid(item.token)||
  (item.seat!==undefined&&(!uuid(item.seat)||item.seat.toLowerCase()===item.token.toLowerCase()))||
  Object.keys(item).some(key=>!['token','text','seat'].includes(key)))return null
 const text=item.text.normalize('NFC')
 // ZWJ can join emoji. Reject control, bidi and other invisible formatting,
 // markup and empty strings. Neither raw markup nor an HTML renderer is needed.
 if([...item.text].length>180||[...text].length>180||
    /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(text.replaceAll('\u200d',''))||
    !/[^\s\p{Cf}\p{M}]/u.test(text)||/<[A-Za-z/!?]/.test(text)||
    text.toLowerCase().includes(item.token.toLowerCase())||
    (item.seat&&text.toLowerCase().includes(item.seat.toLowerCase())))return null
 return {text:text.trim(),token:item.token,seat:item.seat}
}

async function chat(request,db){
 const url=new URL(request.url), method=request.method
 if(url.pathname!=='/chat')return fail(404,'Not found')
 if(request.headers.get('Origin')!==origin)return fail(403,'Origin not allowed')
 if(method==='OPTIONS')return reply(204)
 const post=method==='POST'
 if(!post&&method!=='GET')return fail(405,'Method not allowed')
 const cursor=url.searchParams.get('after')||'0'
 if([...url.searchParams.keys()].some(key=>post||key!=='after')||url.searchParams.getAll('after').length>1||
    !/^(0|[1-9]\d{0,15})$/.test(cursor)||!Number.isSafeInteger(+cursor))return fail(400,'Invalid cursor')
 if(!db)return fail(503,'Chat unavailable')
 try{
  let sender,text,seat
  if(post){
   if(request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='application/json')return fail(415,'Expected JSON')
   if(!request.body||Number(request.headers.get('Content-Length'))>3072)return fail(400,'Invalid message')
   const data=await input(request).catch(()=>null)
   if(!data)return fail(400,'Send one line of plain text up to 180 characters.')
   sender=await identity(data.token)
   seat=data.seat
   text=data.text
  }
  const now=Date.now()
  const batch=()=>{
   // A normal read is a single SELECT. Expiration is enforced even between
   // cron ticks or if cleanup is delayed. Every post also removes stale rows.
   const statements=[]
   if(post){
    statements.push(purge(db,now))
    // Both checks and the write run in ONE D1 batch transaction. Eight
    // messages per four seconds room-wide means the 40-row tail always
    // preserves all entries needed for per-token and global cooldowns.
    const gate=`SELECT max(
     coalesce((SELECT MAX(at) FROM tibo_chat WHERE actor=?),-${cooldown}),
     coalesce((SELECT at FROM tibo_chat ORDER BY at DESC LIMIT 1 OFFSET ${burst-1}),-${cooldown})
    )+${cooldown} AS ready`
    statements.push(db.prepare(gate).bind(sender.actor),
     db.prepare(`INSERT INTO tibo_chat(actor,name,text,at)
      SELECT ?,?,?,? WHERE (${gate})<=?`).bind(sender.actor,sender.name,text,now,sender.actor,now),
     db.prepare(`DELETE FROM tibo_chat WHERE id<=
      (SELECT id FROM tibo_chat ORDER BY id DESC LIMIT 1 OFFSET ${limit})`))
   }
   statements.push(db.prepare('SELECT id,name,text,at FROM tibo_chat WHERE id>? AND at>? ORDER BY id').bind(+cursor,now-ttl))
   return db.batch(statements)
  }
  let rows
  try{rows=await batch()}catch(e){
   if(!missing(e))throw e
   await db.prepare(schema).run()
   rows=await batch()
  }
  if(post){
   const retryAfterMs=rows[1].results[0].ready-now
   if(retryAfterMs>0)return reply(429,{error:'Slow down',retryAfterMs},{'Retry-After':String(Math.ceil(retryAfterMs/1000))})
  }
  const messages=rows.at(-1).results
  // The accepted message was the final insert in this atomic batch. A failed
  // bubble must never make a successful send look like an unsent message.
  const voice=seat?await announce(db,seat,messages.at(-1)):undefined
  return reply(200,{messages,serverNow:now,name:sender?.name,voice})
 }catch{return fail(503,'Chat unavailable')}
}

return {fetch:chat,sweep:sweepChat,sample}
})()

// Analytics is write-only over HTTP. The private D1 report returns aggregates.
// A 12-bit Pacific-day tally bucket collides by design. No account, chat,
// presence or voting identifiers are used. -1 denotes an unavailable bucket.
const usageKeys=new Set('feedback_open feedback_send feedback_s ambient_on ambient_off ambient_s cat_pet chat_idea output_pick timer_next timer_dismiss link_open link_play link_return link_min link_expand link_stop link_out listen_start listen_copy listen_join listen_leave listen_hide link_s listen_s pick_sunset pick_midnight pick_terrace pick_porch pick_drift pick_lantern listen_help listen_guide_open log_open invite_copy share_x card_save card_share work_done try_chime from_newtab newtab_start from_invite invite_start from_card card_start from_morning morning_start from_evening evening_start active_s playback_s refresh posts post_detail reset_5h reset_weekly set_reset sync_usage focus_enter focus_exit timer_open timer_start timer_pause timer_reset timer_edit music_play music_pause lofi sounds track chat_open chat_send follow page_open focus_s chat_s poll_vote got_mine still_waiting alerts timer_s break_s timer_work timer_break timer_save background theme focus_switch chat_close chat_mute chat_unmute mute volume player_open player_close apple_sounds online_info alert_enable alert_disable alert_test posts_close filter_all filter_reset filter_promo filter_event post_more post_source sources visitors reset_info meme poll_info poll_history poll_results room_switch sync_pick sync_helper sync_disconnect reset_save reset_shared'.split(' '))
const usageHour=3600000, usageLimit=16384
const pacificDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'})
const usageTable=`CREATE TABLE IF NOT EXISTS tibo_usage_hour (
 day TEXT NOT NULL, hour INTEGER NOT NULL, section TEXT NOT NULL,
 bucket INTEGER NOT NULL, counts TEXT NOT NULL,
 PRIMARY KEY(day,hour,section,bucket)
)`
// Hour is the UTC epoch hour. A daily summary has hour=-1. Occupied bucket
// counts are raw, so the owner can apply the same estimate at either grain.
const usageView=`CREATE VIEW IF NOT EXISTS tibo_usage_report AS
WITH e AS (
 SELECT t.day,t.hour,t.section,t.bucket,m.key AS k,m.value AS n
 FROM tibo_usage_hour t,json_each(json_set(t.counts,'$.any',0)) m
), a AS (
 SELECT day,hour,section,k,SUM(n) AS total,NULLIF(COUNT(DISTINCT NULLIF(bucket,-1)),0) AS occupied
 FROM e GROUP BY day,hour,section,k
 UNION ALL
 SELECT day,-1,section,k,SUM(n),NULLIF(COUNT(DISTINCT NULLIF(bucket,-1)),0)
 FROM e GROUP BY day,section,k
)
SELECT day,hour,section,json_group_object(k,total) FILTER (WHERE k<>'any') AS counts,
 json_group_object(k,occupied) AS users FROM a GROUP BY day,hour,section`
const usageWrite=`INSERT INTO tibo_usage_hour(day,hour,section,bucket,counts) VALUES(?,?,?,?,?)
 ON CONFLICT(day,hour,section,bucket) DO UPDATE SET counts=(
  SELECT json_group_object(k,n) FROM (
   SELECT key AS k,SUM(value) AS n FROM (
    SELECT key,value FROM json_each(tibo_usage_hour.counts)
    UNION ALL SELECT key,value FROM json_each(excluded.counts)
   ) GROUP BY key
  )
 )`
async function expireUsage(db){
 const now=Date.now()
 if(new Date(now).getUTCMinutes()>=5)return
 // Subtract calendar days from the Pacific date, including across DST.
 const oldest=new Date(Date.parse(pacificDate.format(now)+'T00:00:00Z')-29*86400000).toISOString().slice(0,10)
 try{await db.prepare('DELETE FROM tibo_usage_hour WHERE day<?').bind(oldest).run()}
 catch(e){if(!String(e).includes('no such table: tibo_usage_hour'))console.warn('Usage cleanup delayed')}
}
function usageRows(data,now){
 if(!Array.isArray(data?.batches)||!data.batches.length||data.batches.length>8||Object.keys(data).length!==1)throw Error()
 const seen=new Set()
 return data.batches.map(item=>{
  const {hour,section,bucket=null,counts}=item
  if(!Number.isSafeInteger(hour)||hour<Math.floor(now/usageHour)-24||hour>Math.floor((now+300000)/usageHour)||
     (section!=='tea'&&section!=='vote')||bucket!==null&&(!Number.isInteger(bucket)||bucket<0||bucket>4095)||
     Object.keys(item).some(k=>!['hour','section','bucket','counts'].includes(k))||
     !counts||typeof counts!=='object'||Array.isArray(counts))throw Error()
  const key=hour+section,entries=Object.entries(counts)
  if(seen.has(key)||!entries.length||entries.some(([k,n])=>!usageKeys.has(k)||!Number.isSafeInteger(n)||n<1||n>(k.endsWith('_s')?3600:500)))throw Error()
  seen.add(key)
  return [pacificDate.format(hour*usageHour),hour,section,bucket??-1,JSON.stringify(counts)]
 })
}
async function usage(request,db){
 const reply=status=>new Response(null,{status,headers:{...headers,'Access-Control-Allow-Methods':'POST, OPTIONS',
  'Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600','Vary':'Origin'}})
 if(request.headers.get('Origin')!==host)return reply(403)
 if(new URL(request.url).search)return reply(400)
 if(request.method==='OPTIONS')return reply(204)
 if(request.method!=='POST')return reply(405)
 if(request.headers.get('Sec-GPC')==='1'||request.headers.get('DNT')==='1')return reply(204)
 const mime=request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()
 if(!['application/json','text/plain'].includes(mime))return reply(415)
 if(!db)return reply(503)
 if(!request.body)return reply(400)
 if(Number(request.headers.get('Content-Length'))>usageLimit)return reply(413)
 let rows
 try{
  const reader=request.body.getReader(),buf=new Uint8Array(usageLimit)
  let len=0
  for(;;){
   const {done,value}=await reader.read()
   if(done)break
   if(len+value.length>buf.length){await reader.cancel();return reply(413)}
   buf.set(value,len);len+=value.length
  }
  rows=usageRows(JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:false}).decode(buf.subarray(0,len))),Date.now())
 }catch{return reply(400)}
 // All rows in a request commit together. Retry only a missing-table failure.
 const write=()=>db.batch(rows.map(row=>db.prepare(usageWrite).bind(...row)))
 try{
  try{await write()}catch(e){
   if(!String(e).includes('no such table: tibo_usage_hour'))throw e
   await db.batch([db.prepare(usageTable),db.prepare(usageView)])
   await write()
  }
  return reply(204)
 }catch{return reply(503)}
}

// Owner reporting. The D1 console is the only enrollment channel. Only a
// digest of a short-lived random browser secret is registered by the owner.
// The public repository contains neither the template nor the enrollment.
async function ownerReport(request,db,path){
 const h={'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store, max-age=0','Vary':'Cookie',
  'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
  'Cross-Origin-Resource-Policy':'same-origin','Cross-Origin-Opener-Policy':'same-origin',
  'X-Robots-Tag':'noindex, nofollow, noarchive',
  'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; connect-src 'none'"}
 const send=(status,body,extra={})=>new Response(body,{status,headers:{...h,...extra}})
 const shell=body=>'<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Tibo Time · Private</title><style>body{background:#fcf8f3;color:#301e30;font:16px/1.55 system-ui;max-width:610px;margin:14vh auto;padding:20px}code{display:block;padding:20px;background:#233d36;color:#fff;border-radius:14px;word-break:break-all;user-select:all}a{color:#22654f}</style><strong>Tibo Time</strong>'+body+'</html>'
 const denied=()=>send(403,shell('<h1>Private report</h1><p>Open this link in the browser registered by the owner.</p>'))
 if(request.method!=='GET'&&path!=='/insights/feedback')return send(405,'',{Allow:'GET'})
 if(!db||new URL(request.url).protocol!=='https:')return denied()
 const key='__Host-teatimeOwnerV1'
 const hex=data=>Array.from(new Uint8Array(data),n=>n.toString(16).padStart(2,'0')).join('')
 const hash=value=>crypto.subtle.digest('SHA-256',new TextEncoder().encode('tibo-time:insights:v1:'+value)).then(hex)
 const cookie=(request.headers.get('cookie')||'').split(';').map(s=>s.trim()).find(x=>x.startsWith(key+'='))?.slice(key.length+1)
 const digest=/^[a-f0-9]{64}$/.test(cookie||'')?await hash(cookie):null
 const setup=path==='/insights/setup'
 if(!digest&&!setup)return denied()
 try{
  const registered=await read(db,'insights:owner:v1')
  if(setup){
   if(registered)return registered===digest?send(303,'',{Location:'/insights'}):denied()
   const token=digest?cookie:hex(crypto.getRandomValues(new Uint8Array(32)))
   return send(200,shell('<h1>Browser registration</h1><p>This fingerprint does not provide report access. Only the Cloudflare account owner can register a browser in D1.</p><code>'+await hash(token)+'</code><p><a href="/insights">Check access</a></p>'),digest?{}:{'Set-Cookie':key+'='+token+'; Max-Age=2592000; Secure; HttpOnly; SameSite=Lax; Path=/'})
  }
  if(!digest||registered!==digest)return denied()
  if(path==='/insights/feedback')return await ownerFeedback(request,db)
  h['Content-Security-Policy']=h['Content-Security-Policy'].replace("connect-src 'none'","connect-src 'self'")
  const template=await read(db,'insights:template:v1')
  const mark='const seed=[];const capturedAt=0'
  if(!template?.includes(mark))return send(503,shell('<h1>Preparing the report</h1><p>Reload in a moment.</p>'))
  const q='SELECT day,hour,section,counts,users FROM tibo_usage_report ORDER BY day DESC,hour,section'
  const {results}=await db.prepare(q).all()
  const rows=JSON.stringify(results).replaceAll('<','\\u003c')
  const prepared=template.replace('const metricLabels={','const metricLabels={'+"\"log_open\": \"Focus log opens\", \"invite_copy\": \"Copy invite taps\", \"share_x\": \"X drafts opened\", \"card_save\": \"PNG taps\", \"card_share\": \"Share sheet taps\", \"work_done\": \"Work timers completed\", \"try_chime\": \"Chime previews\", \"from_newtab\": \"New tab visits\", \"newtab_start\": \"New tab work starts\", \"from_invite\": \"Invite visits\", \"invite_start\": \"Invite work starts\", \"from_card\": \"Shared card visits\", \"card_start\": \"Shared card work starts\", \"from_morning\": \"Morning X visits\", \"morning_start\": \"Morning X work starts\", \"from_evening\": \"Evening X visits\", \"evening_start\": \"Evening X work starts\",")
  const report=await teaBriefReport(prepared.replace('const metricLabels={','const metricLabels={'+"\"feedback_open\": \"Feedback opens\", \"feedback_send\": \"Feedback sent\", \"feedback_s\": \"Feedback open time\","+"\"ambient_on\": \"Classroom sound on\", \"ambient_off\": \"Classroom sound off\", \"ambient_s\": \"Classroom sound time\", \"cat_pet\": \"Cat pets\", \"chat_idea\": \"Open chat for feedback\", \"output_pick\": \"Audio output taps\", \"timer_next\": \"Start next session\", \"timer_dismiss\": \"Dismiss timer alert\","+"\"link_open\": \"Open link player\", \"link_play\": \"Open player taps\", \"link_return\": \"Return to radio\", \"link_min\": \"Minimize player\", \"link_expand\": \"Expand player\", \"link_stop\": \"Stop external player\", \"link_out\": \"Open original\", \"listen_start\": \"Share listening taps\", \"listen_copy\": \"Copy listening invite\", \"listen_join\": \"Join listening taps\", \"listen_leave\": \"Leave listening\", \"listen_hide\": \"Dismiss listening invite\", \"link_s\": \"External player open time\", \"listen_s\": \"Listening session time\", \"pick_sunset\": \"Sunset selections\", \"pick_midnight\": \"Midnight selections\", \"pick_terrace\": \"Terrace selections\", \"pick_porch\": \"Porch selections\", \"pick_drift\": \"Drift selections\", \"pick_lantern\": \"Lantern selections\", \"listen_help\": \"Listening guide taps\", \"listen_guide_open\": \"Open player from guide\","),db,results)
  return send(200,teaInbox(report).replace(mark,()=> 'const seed='+rows+';const capturedAt='+Date.now()))
 }catch{return send(503,shell('<h1>Report unavailable</h1><p>Reload in a moment.</p>'))}
}

// Briefs are visible inside the existing owner report only. No publishing
// credentials, public endpoint, tracker identifiers or automatic X requests.
const briefClock=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',hourCycle:'h23',hour:'2-digit',minute:'2-digit'})
function teaBriefText(day,slot,counts){
 const pick=options=>options[Math.floor(Date.parse(day+'T12:00:00Z')/86400000)%options.length]
 const when=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'America/Los_Angeles'}).format(new Date(day+'T12:00:00Z'))
 const url='https://sidiment.github.io/Tibo-Clock/?via='+slot+'&min=25#tea'
 if(slot==='morning')return pick([
  'Good morning, builders ☕ What are you shipping today? Grab a seat for 25 minutes at Tibo Time.',
  'One small fix before the inbox takes over? Join the morning crew for 25 minutes at Tibo Time.',
  'Pick a task, pour some tea, press Start. The Tibo Time study room is open for a 25-minute sprint.',
  'Morning roll call at Tibo Time 🍵 Bring one stubborn bug and sit with us for 25 minutes.',
  'What would you love to finish before lunch? Take a seat at Tibo Time and give it 25 minutes.',
  'Headphones on. One tab. One tiny goal. Spend the first 25 minutes of your day with us at Tibo Time.',
  'A quiet desk and a little lo-fi. Who’s up for a 25-minute focus session at Tibo Time?'
 ])+'\n\n'+url
 const n=k=>Number.isSafeInteger(counts?.[k])&&counts[k]>0?counts[k]:0
 const minutes=Math.floor(n('timer_s')/60),views=n('page_open'),done=n('work_done')
 const time=(minutes>=60?Math.floor(minutes/60)+'h ':'')+(minutes%60?minutes%60+'m':'')
 const lines=[]
 if(views)lines.push(views.toLocaleString('en-US')+' room visit'+(views===1?'':'s'))
 if(minutes)lines.push(time.trim()+' on focus timers')
 if(done)lines.push(done.toLocaleString('en-US')+' completed session'+(done===1?'':'s'))
 if(!lines.length)return ''
 return 'Tibo Time · '+when+' so far (PT)\n'+lines.join(' · ')+'\n\n'+pick([
  'What did you ship today?', 'See you at the next desk tomorrow ☕', 'Thanks for sharing the room today.',
  'One last sprint before calling it a day?', 'What finally clicked for you today?',
  'Bring a friend for the next session 🍵', 'Time to save your work and stretch.'
 ])+'\n'+url
}
function briefKey(day,slot){return 'tea:brief:v1:'+day+':'+slot}
async function runTeaDaily(event,env){
 const at=event?.scheduledTime
 if(!env?.DB||!Number.isSafeInteger(at))return
 const clock=briefClock.format(at),slot=clock==='08:00'?'morning':clock==='19:00'?'evening':''
 if(!slot)return
 const db=env.DB,day=pacificDate.format(at)
 let counts={}
 if(slot==='evening'){
  // Sum complete local hours collected before the evening cutoff.
  counts=await db.prepare(`SELECT SUM(json_extract(counts,'$.page_open')) AS page_open,
   SUM(json_extract(counts,'$.timer_s')) AS timer_s,SUM(json_extract(counts,'$.work_done')) AS work_done
   FROM tibo_usage_hour WHERE day=? AND section='tea' AND hour<?`).bind(day,Math.floor(at/3600000)).first()
 }
 const text=teaBriefText(day,slot,counts)
 if(!text)return
 const cutoff=pacificDate.format(at-8*86400000)
 await db.batch([
  db.prepare('INSERT OR IGNORE INTO tibo_time(k,v) VALUES(?,?)').bind(briefKey(day,slot),text),
  db.prepare("DELETE FROM tibo_time WHERE k>=? AND k<?").bind('tea:brief:v1:','tea:brief:v1:'+cutoff)
 ])
}
async function teaBriefReport(template,db,results){
 if(!template.includes('<div id="tiles">'))return template
 try{
  const now=Date.now(),day=pacificDate.format(now)
  const row=results.find(x=>x.day===day&&x.section==='tea'&&Number(x.hour)===-1)
  const counts=row?JSON.parse(row.counts):{}
  const html=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
  const sections=await Promise.all(['morning','evening'].map(async slot=>{
   const saved=await read(db,briefKey(day,slot))
   const text=saved||teaBriefText(day,slot,counts),am=slot==='morning'
   const heading=am?'Morning · 8 AM':'Evening · 7 PM'
   const label=saved?'Saved draft':am?'Preview':'Live preview'
   return '<div style="flex:1 1 300px;min-width:0"><h2 style="font-size:16px">'+heading+'</h2>'+
    (text?'<p style="margin:4px 0 10px">'+label+'</p><textarea aria-label="'+slot+' draft" id="brief-'+slot+'" maxlength="280" style="display:block;resize:vertical;background:var(--paper);width:100%;border:1px solid var(--line);border-radius:10px;padding:12px;font:14px/1.45 system-ui" rows="7">'+html(text)+'</textarea>'+
    '<div class="line" style="margin-top:10px"><button class="solid" data-brief="'+slot+'">Open in X ↗</button><button class="outline" data-copybrief="'+slot+'">Copy</button></div>':'<p style="margin-top:10px">Waiting for Tea Time activity from today.</p>')+'</div>'
  }))
  const block='<details class="card" id="drafts" style="margin-bottom:16px;padding:15px 19px"><summary style="font-weight:650;cursor:pointer">X drafts · '+day+' PT</summary><div style="display:flex;gap:20px;flex-wrap:wrap;margin:15px 0">'+sections.join('')+'</div><p>Private drafts only. Tea Time totals include reporting browsers through the indicated time. Visits count page opens. Overlapping timers may count separately. Edits last until refresh. Review and post in X.</p></details>'
  const controls=`<script>
  (()=>{
   const panel=document.getElementById('drafts')
   if(location.hash==='#drafts')panel.open=true
   for(const b of panel.querySelectorAll('[data-brief],[data-copybrief]'))b.onclick=async()=>{
    const field=document.getElementById('brief-'+(b.dataset.brief||b.dataset.copybrief))
    const text=field.value.trim()
    if(!text){field.focus();return}
    if(b.dataset.brief){window.open('https://x.com/intent/tweet?text='+encodeURIComponent(text),'_blank','noopener,noreferrer');return}
    try{await navigator.clipboard.writeText(text);b.textContent='Copied';setTimeout(()=>{b.textContent='Copy'},2000)}
    catch{field.focus();field.select();b.textContent='Select & copy'}
   }
  })()
  </script>`
  return template.replace('<div id="tiles">',()=>block+'<div id="tiles">')
   .replace("$('current').hidden=archive","$('drafts').hidden=section!=='tea';$('current').hidden=archive")
   .replace('</body>',()=>controls+'</body>')
 }catch{return template}
}

// One media clock per invitation. A heartbeat can reveal an offer, never
// a URL. Only the two live seats can open the clock or start hosting it.
const listenLife=95000
const listenTable=`CREATE TABLE IF NOT EXISTS tibo_listen (
 party TEXT PRIMARY KEY, seat TEXT UNIQUE NOT NULL REFERENCES tibo_buddy(seat) ON DELETE CASCADE,
 joined INTEGER NOT NULL, media TEXT NOT NULL, at INTEGER NOT NULL
)`
const listenPair=`WITH pair AS (
 SELECT b.seat,b.joined FROM tibo_buddy b JOIN tibo_presence p ON p.id=b.seat
 WHERE b.party=? AND p.seen>? AND p.seen=b.seen ORDER BY b.joined,b.rowid LIMIT 2
)`
function teaListenState(value){
 if(!value||typeof value.url!=='string'||typeof value.playing!=='boolean'||
    !Number.isFinite(value.position)||value.position<0||!Number.isSafeInteger(value.index)||value.index<0||
    Object.keys(value).length!==4)return null
 const media=teaParseMedia(value.url)
 if(!media)return null
 return {url:media.url,position:value.position,playing:value.playing,index:value.index}
}
// Read one redirect header from the fixed short-link service. No user URL,
// cookies or host headers are forwarded and the destination is never fetched.
async function teaResolveBili(code){
 const response=await fetch('https://b23.tv/'+code,{method:'HEAD',redirect:'manual',signal:AbortSignal.timeout(4500)})
 const location=response.headers.get('Location')||''
 if(![301,302,303,307,308].includes(response.status)||
    !/^https:\/\/(?:(?:www|m)\.)?bilibili\.com\//i.test(location))return null
 const parsed=teaParseMedia(location)
 if(!parsed||!/^https:\/\/(?:(?:www|m)\.)?bilibili\.com\//i.test(parsed.url))return null
 return parsed.url
}
async function teaListen(request,db,path){
 const h={...headers,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type',
  'Access-Control-Max-Age':'600','Vary':'Origin'}
 const send=(status,data)=>new Response(data==null?null:JSON.stringify(data),{status,headers:h})
 const fail=(status,error)=>send(status,{error})
 if(request.headers.get('Origin')!==host)return fail(403,'Origin not allowed')
 if(request.method==='OPTIONS')return send(204,null)
 if(request.method!=='POST')return fail(405,'POST required')
 if(new URL(request.url).search)return fail(400,'Invalid request')
 if(request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='application/json')
  return fail(415,'Expected JSON')
 if(!request.body)return fail(400,'Missing request')
 let body
 try{
  const reader=request.body.getReader(), bytes=new Uint8Array(4096)
  let size=0
  for(;;){
   const {done,value}=await reader.read()
   if(done)break
   if(size+value.length>bytes.length){await reader.cancel();return fail(413,'Too large')}
   bytes.set(value,size);size+=value.length
  }
  body=JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:false}).decode(bytes.subarray(0,size)))
  if(!body||typeof body!=='object'||Array.isArray(body))throw Error()
 }catch{return fail(400,'Invalid request')}
 if(path==='/resolve-bili'){
  const {code}=body
  if(Object.keys(body).length!==1||typeof code!=='string'||!/^[A-Za-z0-9]{1,64}$/.test(code)||
     teaBiliCode('https://b23.tv/'+code)!==code)return fail(400,'Invalid short link')
  try{
   const url=await teaResolveBili(code)
   return url?send(200,{url}):fail(422,'Use a full Bilibili video link')
  }catch{return fail(502,'Short link unavailable')}
 }
 const {id,party,state}=body
 if(typeof id!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id)||
    typeof party!=='string'||!/^[a-f0-9]{32}$/.test(party)||
    Object.keys(body).some(k=>!['id','party','state'].includes(k)))return fail(400,'Invalid seat')
 if(!db)return fail(503,'Unavailable')
 const now=Date.now(),cutoff=now-listenLife
 try{
  const media=state==null?null:teaListenState(state)
  if(state!=null&&!media)return fail(400,'Invalid playback state')
  const group=await seatDigest('party:'+party),seat=await seatDigest(id)
  const sql=(q,...args)=>db.prepare(listenPair+' '+q).bind(group,now-activeWindow,...args)
  // D1 runs the conditional write and resulting read in one transaction.
  // A guest never displaces an active host, even on simultaneous starts.
  const batch=[]
  if(state===null)batch.push(sql(`DELETE FROM tibo_listen
   WHERE party=? AND seat=? AND at<=? AND EXISTS(SELECT 1 FROM pair WHERE seat=?)`,group,seat,now,seat))
  else if(media)batch.push(sql(`INSERT INTO tibo_listen(party,seat,joined,media,at)
   SELECT ?,seat,joined,?,? FROM pair WHERE seat=?
   ON CONFLICT(party) DO UPDATE SET seat=excluded.seat,joined=excluded.joined,media=excluded.media,at=excluded.at
   WHERE at<=excluded.at AND (seat=excluded.seat OR at<=? OR NOT EXISTS(
    SELECT 1 FROM pair WHERE seat=tibo_listen.seat AND joined=tibo_listen.joined))`,
    group,JSON.stringify(media),now,seat,cutoff))
  batch.push(sql(`SELECT (SELECT COUNT(*) FROM pair)=2 AS paired,s.seat=me.seat AS mine,s.media,s.at
   FROM pair me LEFT JOIN tibo_listen s ON s.party=? AND s.at>?
   AND EXISTS(SELECT 1 FROM pair WHERE seat=s.seat AND joined=s.joined) WHERE me.seat=?`,group,cutoff,seat))
  const row=(await db.batch(batch)).at(-1).results[0]
  if(!row)return fail(403,'Join the invitation first')
  if(state!==undefined&&row.media&&!row.mine)return fail(409,'Your friend is hosting')
  if(media&&(!row.mine||row.at!==now))return fail(409,'Playback has changed')
  const current=row.media?teaListenState(JSON.parse(row.media)):null
  return send(200,{now,paired:!!row.paired,mine:!!row.mine,state:current?{...current,at:row.at}:null})
 }catch(e){
  if(String(e).includes('no such table'))return fail(403,'Join the invitation first')
  return fail(503,'Listening unavailable')
 }
}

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

// Private feedback is kept separately from public chat, room speech and metrics.
// There is no public read route. A one-time nonce only deduplicates retries.
const feedbackTable=`CREATE TABLE IF NOT EXISTS tibo_feedback (
 id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, text TEXT NOT NULL,
 nonce TEXT NOT NULL UNIQUE, opened INTEGER NOT NULL DEFAULT 0,
 handled INTEGER NOT NULL DEFAULT 0
)`
async function withInbox(db,fn){
 try{return await fn()}catch(e){
  if(!String(e).includes('no such table: tibo_feedback'))throw e
  await db.batch([db.prepare(feedbackTable),
   db.prepare('CREATE INDEX IF NOT EXISTS feedback_new ON tibo_feedback(id) WHERE opened=0'),
   db.prepare('CREATE INDEX IF NOT EXISTS feedback_arrival ON tibo_feedback(at)')])
  return fn()
 }
}
async function feedbackJSON(request,max){
 if(!request.body||Number(request.headers.get('Content-Length'))>max)return null
 const reader=request.body.getReader(),bytes=new Uint8Array(max)
 let n=0
 try{
  for(;;){
   const {value,done}=await reader.read()
   if(done)break
   if(n+value.length>max){await reader.cancel();return null}
   bytes.set(value,n);n+=value.length
  }
  const body=JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:false}).decode(bytes.subarray(0,n)))
  return body&&typeof body==='object'&&!Array.isArray(body)&&Object.keys(body).length===2?body:null
 }catch{return null}finally{reader.releaseLock()}
}
function feedbackIsJSON(req){
 return req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()==='application/json'
}
async function receiveFeedback(request,db){
 const origin=request.headers.get('origin'),url=new URL(request.url)
 const h={'Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff','Vary':'Origin',
  'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600'}
 const reply=(status,body={ok:false})=>new Response(status===204?null:JSON.stringify(body),{status,headers:h})
 if(url.protocol!=='https:'||origin!==host)return reply(403)
 h['Access-Control-Allow-Origin']=host
 if(request.method==='OPTIONS')return reply(204)
 if(request.method!=='POST')return reply(405)
 if(url.search)return reply(400)
 if(!feedbackIsJSON(request))return reply(415)
 const data=await feedbackJSON(request,12544)
 if(!data||typeof data.text!=='string'||typeof data.nonce!=='string'||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(data.nonce))return reply(400)
 const text=data.text.replace(/\r\n?/g,'\n').trim().normalize('NFC')
 if(!text||[...text].length>1000||!(/[^\s\p{Cf}\p{M}]/u.test(text))||
   /[\p{Cc}\p{Cf}\p{Cs}]/u.test(text.replace(/[\n\t\u200c\u200d]/g,'')))return reply(400)
 const nonce=data.nonce.toLowerCase(),at=Date.now()
 try{
  // Check room-wide capacity and insert in one transaction. Don't store an
  // address, fingerprint, chat token, seat, or username to enforce a limit.
  const result=await withInbox(db,()=>db.batch([
   db.prepare(`INSERT INTO tibo_feedback(at,text,nonce)
    SELECT ?,?,? WHERE (SELECT count(*) FROM tibo_feedback WHERE at>?)<20
    AND (SELECT count(*) FROM tibo_feedback WHERE at>?)<2000
    ON CONFLICT(nonce) DO NOTHING`).bind(at,text,nonce,at-60000,at-86400000),
   db.prepare('SELECT 1 AS saved FROM tibo_feedback WHERE nonce=?').bind(nonce)
  ]))
  if(!result[1].results.length)return reply(429,{ok:false,retryAfterMs:60000})
  return reply(200,{ok:true})
 }catch{return reply(503)}
}
// Called only after ownerReport verifies the existing registered browser.
async function ownerFeedback(request,db){
 const url=new URL(request.url),origin=request.headers.get('origin'),site=request.headers.get('sec-fetch-site')
 const h={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store, max-age=0','Vary':'Cookie, Origin',
  'X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive','Cross-Origin-Resource-Policy':'same-origin',
  'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"}
 const reply=(status,body=undefined)=>new Response(JSON.stringify(body??{ok:false}),{status,headers:h})
 if((origin&&origin!==url.origin)||(site&&site!=='same-origin'&&site!=='none'))return reply(403)
 const count=()=>db.prepare('SELECT count(*) AS unread FROM tibo_feedback WHERE opened=0')
 try{
  if(request.method==='GET'){
   if(url.search==='?count=1')return reply(200,{unread:(await withInbox(db,()=>count().first())).unread})
   if(url.search&&!/^\?before=[1-9]\d{0,15}$/.test(url.search))return reply(400)
   const before=Number(url.searchParams.get('before')||Number.MAX_SAFE_INTEGER)
   if(!Number.isSafeInteger(before)||before<1)return reply(400)
   const [counts,rows]=await withInbox(db,()=>db.batch([count(),
    db.prepare('SELECT id,at,text,opened,handled FROM tibo_feedback WHERE id<? ORDER BY id DESC LIMIT 31').bind(before)]))
   const items=rows.results.slice(0,30).map(({id,at,text,opened,handled})=>({id,at,text,read:!!opened,handled:!!handled}))
   return reply(200,{unread:counts.results[0].unread,items,more:rows.results.length>30})
  }
  if(request.method!=='POST')return reply(405)
  if(origin!==url.origin)return reply(403)
  if(url.search)return reply(400)
  if(!feedbackIsJSON(request))return reply(415)
  const op=await feedbackJSON(request,256)
  if(!op||!Number.isSafeInteger(op.id)||op.id<1||typeof op.action!=='string')return reply(400)
  const commands=new Map([
   ['read','UPDATE tibo_feedback SET opened=1 WHERE id=?'],
   ['handle','UPDATE tibo_feedback SET opened=1,handled=1 WHERE id=?'],
   ['reopen','UPDATE tibo_feedback SET opened=1,handled=0 WHERE id=?'],
   ['delete','DELETE FROM tibo_feedback WHERE id=?']
  ])
  if(!commands.has(op.action))return reply(400)
  const [changed,counts]=await withInbox(db,()=>db.batch([db.prepare(commands.get(op.action)+' RETURNING id').bind(op.id),count()]))
  if(!changed.results.length)return reply(404)
  return reply(200,{ok:true,unread:counts.results[0].unread})
 }catch{return reply(503)}
}

// Only mounted in the authenticated report. Closed views fetch counts only.
function teaInbox(report){
 if(!report.includes('</nav>')||!report.includes('</body>'))return report
 const css=`<style>
#fbOpen{margin-left:auto;padding-inline:8px;display:flex;align-items:center;gap:7px;color:var(--ink);font-size:14px}
#fbCount{color:#a53724;font-weight:700;font-size:13px}
#fbCount:before{content:"";display:inline-block;width:8px;height:8px;background:#e44037;margin-right:5px;border-radius:50%;vertical-align:1px}
#fbBox{width:min(590px,94vw);padding:0;max-height:88vh;max-height:88dvh;overscroll-behavior:contain}
#fbBox .fbBar{position:sticky;top:0;z-index:1;background:var(--card);border-bottom:1px solid var(--line);padding:18px 22px 12px}
#fbBox h2{font-size:21px}
#fbBox p{margin:4px 0 0}
#fbBox .spread{flex-wrap:wrap}
#fbBox button{min-height:34px}
#fbClose{font-size:23px;line-height:1;width:35px;border-radius:50%;background:var(--soft)}
#fbBox article{padding:15px 22px 11px;border-bottom:1px solid var(--line)}
#fbBox article[data-new]{background:#fff5ec}
#fbBox .fbText{white-space:pre-wrap;overflow-wrap:anywhere;font:15px/1.5 system-ui;padding:7px 0 4px}
#fbBox small{color:var(--faint);font-size:12px}
#fbBox strong{color:var(--mint)}
#fbBox [data-new] strong{color:#a53724}
#fbBox .fbActions{display:flex;gap:15px;flex-wrap:wrap;font-size:13px;color:var(--mint);font-weight:600}
#fbBox .fbActions button:hover{text-decoration:underline}
#fbBox .fbActions button:last-child{color:var(--coral);margin-left:auto}
#fbBox .fbNav{padding:12px 22px}
@media(max-width:460px){nav[aria-label="Report"] button{padding-inline:6px;font-size:13px}#fbBox .fbBar,#fbBox article,#fbBox .fbNav{padding-inline:15px}}
@media print{#fbBox,#fbOpen,#fbBox::backdrop{display:none!important}}
</style>`
 const trigger=`<button id="fbOpen" type="button" title="Feedback inbox" aria-haspopup="dialog" aria-controls="fbBox">Feedback <span id="fbCount" aria-live="polite" hidden></span></button>`
 const box=`<dialog id="fbBox" aria-labelledby="fbHeading">
 <div class="fbBar">
  <div class="spread"><h2 id="fbHeading">Feedback inbox</h2><button id="fbClose" aria-label="Close feedback" autofocus>×</button></div>
  <p>Only you can see these anonymous notes.</p>
  <p role="status" id="fbStatus"></p>
 </div>
 <div id="fbList"></div>
 <div class="spread fbNav"><button class="outline" id="fbReload">Refresh</button><button id="fbNext" class="outline" hidden>Load older</button></div>
</dialog>
<script>
(()=>{
 const by=id=>document.getElementById('fb'+id)
 const open=by('Open'),box=by('Box'),badge=by('Count'),status=by('Status'),list=by('List'),next=by('Next')
 let ticket=0,loading=false,writing=false,count=0,older=false,cursor=0,signature=''
 const stamp=new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeStyle:'short'})
 function tally(n){
  count=n
  badge.textContent=n?String(n):''
  badge.hidden=!n
  open.setAttribute('aria-label','Feedback inbox · '+n+' unread')
 }
 function detail(){status.textContent=list.childElementCount?count+' unread · Local time':'No feedback yet.'}
 function fail(){
  if(box.open)status.textContent='Could not update feedback. Refresh to try again.'
  else open.title='Feedback unavailable. Open to retry.'
 }
 async function request(path,data){
  const opts={mode:'same-origin',cache:'no-store',referrerPolicy:'same-origin',redirect:'error',signal:AbortSignal.timeout(12000)}
  if(data)Object.assign(opts,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
  const r=await fetch('/insights/feedback'+path,opts)
  if(!r.ok)throw Error()
  return r.json()
 }
 function clear(){
  ticket++
  loading=false
  list.replaceChildren()
  signature=''
  cursor=0
  older=false
  next.hidden=true
 }
 function row(m){
  const el=document.createElement('article')
  function add(parent,tag,text,cl){
   const node=document.createElement(tag)
   node.textContent=text
   if(cl)node.className=cl
   parent.append(node)
   return node
  }
  const meta=add(el,'div','','spread')
  const label=add(meta,'strong','')
  add(meta,'small',stamp.format(m.at))
  const text=add(el,'div',m.text,'fbText')
  text.dir='auto'
  const bar=add(el,'div','','fbActions')
  function action(title,verb){
   const button=add(bar,'button',title)
   button.onclick=async()=>{
    if(writing)return
    if(verb==='delete'&&!confirm('Delete this note permanently?'))return
    loading=false
    writing=true
    const id=++ticket
    button.disabled=true
    try{
     const reply=await request('',{id:m.id,action:verb})
     if(!reply.ok)throw Error()
     if(id!==ticket)return
     tally(reply.unread)
     signature='changed'
     if(verb==='delete'){
      el.remove()
      if(!list.childElementCount)older=false
      by('Reload').focus({preventScroll:true})
     }else{
      m.read=true
      if(verb!=='read')m.handled=verb==='handle'
      paint()
      bar.querySelector('button').focus({preventScroll:true})
     }
     detail()
    }catch{if(id===ticket)fail()}
    finally{
     writing=false
     button.disabled=false
     if(ticket!==id||!list.childElementCount)load()
    }
   }
  }
  function paint(){
   el.toggleAttribute('data-new',!m.read)
   label.textContent=m.handled?'Handled':m.read?'Read':'Unread'
   bar.replaceChildren()
   if(!m.read)action('Mark read','read')
   action(m.handled?'Reopen':'Mark handled',m.handled?'reopen':'handle')
   action('Delete','delete')
  }
  paint()
  return el
 }
 async function load(append=false){
  if(document.hidden||writing)return
  loading=true
  const id=++ticket,counts=!box.open
  try{
   const data=await request(counts?'?count=1':append?'?before='+cursor:'')
   if(id!==ticket)return
   tally(data.unread)
   open.title='Feedback inbox'
   if(counts)return
   const sig=data.items.map(m=>m.id+'-'+m.read+'-'+m.handled).join()
   if(!append&&sig===signature&&!older){detail();return}
   if(!append)list.replaceChildren()
   signature=sig
   older=append
   for(const m of data.items){list.append(row(m));cursor=m.id}
   next.hidden=!data.more
   detail()
  }catch{if(id===ticket)fail()}
  finally{if(id===ticket)loading=false}
 }
 function show(){
  if(box.open)return
  status.textContent='Loading feedback…'
  box.showModal()
  box.scrollTop=0
  load()
 }
 open.onclick=show
 by('Close').onclick=()=>box.close()
 box.onclose=()=>{
  clear()
  if(location.hash==='#feedback')history.replaceState(null,'',location.pathname+location.search)
 }
 next.onclick=()=>load(true)
 by('Reload').onclick=()=>{box.scrollTop=0;load()}
 function tick(){
  if(document.hidden||writing||loading)return
  if(!box.open||!older&&!box.scrollTop&&!list.contains(document.activeElement)){load();return}
  const id=++ticket
  request('?count=1').then(data=>{
   if(ticket===id){
    if(data.unread>count)status.textContent='New feedback. Refresh for the latest notes.'
    tally(data.unread)
   }
  }).catch(()=>{if(ticket===id)fail()})
 }
 setInterval(tick,30000)
 document.addEventListener('visibilitychange',tick)
 window.addEventListener('pagehide',clear)
 window.addEventListener('pageshow',e=>{if(e.persisted)load()})
 window.addEventListener('hashchange',()=>{if(location.hash==='#feedback')show()})
 if(location.hash==='#feedback')show()
 else tick()
})()
</script>`
 return report.replace("connect-src 'none'","connect-src 'self'")
  .replace('</head>',()=>css+'</head>').replace('</nav>',()=>trigger+'</nav>').replace('</body>',()=>box+'</body>')
}

// Tibo Time study ledger. Only the authenticated router supplies uid and guest.
// Update one hot row per heartbeat. Archive a date once, when the next day starts.
const {ttScores,ttExpireScores}=(()=>{
 const schema=[
  `CREATE TABLE IF NOT EXISTS tt_member(
   uid TEXT PRIMARY KEY, guest INTEGER NOT NULL, name TEXT NOT NULL UNIQUE COLLATE NOCASE,
   listed INTEGER NOT NULL, rev TEXT NOT NULL, day TEXT NOT NULL, at INTEGER NOT NULL,
   live TEXT NOT NULL DEFAULT '{}', ms INTEGER NOT NULL DEFAULT 0,
   spent INTEGER NOT NULL DEFAULT 0, sessions INTEGER NOT NULL DEFAULT 0,
   lifetime INTEGER NOT NULL DEFAULT 0, hours_ms INTEGER NOT NULL DEFAULT 0, completed INTEGER NOT NULL DEFAULT 0)`,
  'CREATE INDEX IF NOT EXISTS tt_member_day ON tt_member(day,listed)',
  'CREATE INDEX IF NOT EXISTS tt_member_accounts ON tt_member(uid) WHERE guest=0 AND listed=1',
  `CREATE TABLE IF NOT EXISTS tt_days(
   uid TEXT NOT NULL REFERENCES tt_member(uid) ON DELETE CASCADE, day TEXT NOT NULL,
   ms INTEGER NOT NULL, spent INTEGER NOT NULL, sessions INTEGER NOT NULL,
   PRIMARY KEY(uid,day)) WITHOUT ROWID`,
  'CREATE INDEX IF NOT EXISTS tt_days_day ON tt_days(day,ms)',
  'CREATE TABLE IF NOT EXISTS tt_alias(name TEXT PRIMARY KEY COLLATE NOCASE,uid TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS tt_serial(id INTEGER PRIMARY KEY, n INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS tt_expiring(uid TEXT PRIMARY KEY REFERENCES tt_member(uid) ON DELETE CASCADE, since TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS tt_member_public ON tt_member(uid) WHERE guest<>1 AND listed=1',
  'CREATE INDEX IF NOT EXISTS tt_member_temporary ON tt_member(uid,day) WHERE guest=1'
 ]
 const dayOf=t=>pacificDate.format(t)
 const shift=(day,n)=>new Date(Date.parse(day+'T00:00:00Z')+n*86400000).toISOString().slice(0,10)
 function midnight(day){
  const at=Date.parse(day+'T07:00:00Z')
  return dayOf(at)===day?at:at+3600000
 }
 const sql=(db,q,...args)=>db.prepare(q).bind(...args)
 const guestWords='sleepy matcha soft tiny quiet sunny cozy shy tired coding lazy misty mellow lucky happy fuzzy wise bold busy calm'.split(' ')
 const animal='cat fox duck panda otter frog cub owl hare seal pup finch koala bunny mouse bird bear'.split(' ')
 const guestPattern=new RegExp('^(?:'+guestWords.join('|')+')(?:'+animal.join('|')+')_[0-9]{4}$')
 const alias=s=>typeof s==='string'&&/^[A-Za-z0-9_]{3,20}$/.test(s)
 const fail=(status=400,error='invalid')=>({ok:false,status,error})
 const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s)
 const periods=['today','yesterday','week','all','champions']
 // Keep the original schema compatible during a rolling deploy. 0 is a signed
 // member, 1 is a seven-date guest, 2 is a guest who keeps a device history.
 const numbered=s=>/^tibo[0-9]+$/i.test(s)
 const nextLabel="(SELECT printf('tibo%03d',n) FROM tt_serial WHERE id=1)"
 const allocate=db=>db.prepare('INSERT INTO tt_serial(id,n) VALUES(1,1) ON CONFLICT(id) DO UPDATE SET n=n+1')
 const member=(db,uid)=>sql(db,'SELECT * FROM tt_member WHERE uid=?',uid)
 async function getMember(db,uid,guest,now,name,keep){
  let p=await member(db,uid).first()
  const today=dayOf(now)
  for(let n=0;n<6;n++){
   if(p&&!!p.guest!==guest)break
   if(p&&!(keep&&p.guest===1))return p
   const rev=crypto.randomUUID()
   // An atomic allocator keeps a number unique even for simultaneous arrivals.
   // Only the server can assign numbers. Legacy clients may retain animal names.
   const oldName=!keep&&guest&&n===0&&alias(name)&&guestPattern.test(name)
   const pack=[]
   if(!oldName)pack.push(allocate(db))
   if(!p){
    const label=oldName?'?':nextLabel,params=oldName?[name]:[]
    pack.push(sql(db,`INSERT INTO tt_member(uid,guest,name,listed,rev,day,at)
     SELECT ?,?,${label},?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM tt_alias WHERE name=${label}) ON CONFLICT DO NOTHING`,
     uid,guest?(keep?2:1):0,...params,+guest,rev,today,now,...params))
   }else{
    // Only today's verified counters carry into all-time totals. Keep older
    // dates under their original expiry, including a pending midnight split.
    const prior=p.rev
    const step=p.day<today?advance(p,{event:'leave',tab:''},now):{}
    pack.push(sql(db,`UPDATE OR IGNORE tt_member SET guest=2,name=${nextLabel},rev=?,day=?,at=?,live=?,
     ms=?,spent=?,sessions=?,lifetime=?,hours_ms=?,completed=?
     WHERE uid=? AND guest=1 AND rev=? AND NOT EXISTS(SELECT 1 FROM tt_alias WHERE name=${nextLabel})`,
     rev,p.day,p.at,p.live,p.ms,p.spent,p.sessions,p.ms,p.spent,p.sessions,uid,prior))
    if(step.closed)pack.push(archive(db,{uid,rev},step.closed))
    pack.push(sql(db,`INSERT OR IGNORE INTO tt_expiring(uid,since)
     SELECT uid,? FROM tt_member WHERE uid=? AND rev=?`,today,uid,rev))
   }
   pack.push(member(db,uid))
   p=(await db.batch(pack)).at(-1).results[0]
  }
  if(!p||!!p.guest!==guest||keep&&p.guest===1)throw Error('Profile unavailable')
  return p
 }
 async function edit(db,p,name,listed){
  const rev=crypto.randomUUID()
  const update=sql(db,`UPDATE tt_member SET name=?,listed=?,rev=? WHERE uid=?
   AND NOT EXISTS(SELECT 1 FROM tt_alias WHERE name=? AND uid<>?)
   AND NOT EXISTS(SELECT 1 FROM tt_member WHERE name=? AND uid<>?) RETURNING *`,
   name,+listed,rev,p.uid,name,p.uid,name,p.uid)
  const pack=[update]
  if(!p.guest)pack.push(sql(db,`INSERT OR IGNORE INTO tt_alias(name,uid) SELECT name,uid FROM tt_member WHERE uid=? AND rev=?`,p.uid,rev))
  return (await db.batch(pack))[0].results[0]
 }
 const grace=130000
 // Shared across Workers in D1. Only public, expired seats go into the
 // one-minute base. Never store tab keys, user IDs or private profiles.
 // Cross-region opt-outs, renames and guest merges invalidate it atomically.
 const roomLimit=2048
 const roomSchema=[
  'CREATE TABLE IF NOT EXISTS tt_room_base(id INTEGER PRIMARY KEY, day TEXT, stamp INTEGER, seats TEXT)',
  'CREATE INDEX IF NOT EXISTS tt_room_recent ON tt_member(at) WHERE listed=1',
  `CREATE TRIGGER IF NOT EXISTS tt_room_identity AFTER UPDATE OF listed,name,guest ON tt_member
   BEGIN DELETE FROM tt_room_base; END`,
  `CREATE TRIGGER IF NOT EXISTS tt_room_backfill AFTER INSERT ON tt_member
   WHEN NEW.listed=1 AND NEW.at<(SELECT stamp-${grace} FROM tt_room_base WHERE id=1)
   BEGIN DELETE FROM tt_room_base; END`,
  `CREATE TRIGGER IF NOT EXISTS tt_room_remove AFTER DELETE ON tt_member
   WHEN OLD.listed=1 BEGIN DELETE FROM tt_room_base; END`
 ]
 const nextBase=new WeakMap()
 async function warmRoom(db,now){
  const day=dayOf(now),last=nextBase.get(db)
  if(last&&last.day===day&&now>=last.at&&now<last.until)return
  // Only a real heartbeat can warm the cache. A board read never writes.
  // The guarded SELECT skips the entire aggregate on a cache hit.
  const warm=()=>sql(db,`INSERT OR REPLACE INTO tt_room_base(id,day,stamp,seats)
   SELECT 1,?,?,(SELECT json_group_array(json_array(name,spent,ms)) FROM
    (SELECT name,spent,ms FROM tt_member WHERE listed=1 AND day=? AND at<? AND ${visitSQL}
     ORDER BY spent DESC,name COLLATE NOCASE LIMIT ${roomLimit+1}))
   WHERE NOT EXISTS (SELECT 1 FROM tt_room_base WHERE id=1 AND day=? AND stamp>?)`,
   day,now,day,now-grace,day,now-60000).run()
  nextBase.set(db,{day,at:now,until:now+15000})
  try{
   try{await warm()}catch(e){
    if(!String(e).includes('no such table: tt_room_base'))throw e
    await db.batch(roomSchema.map(s=>db.prepare(s)))
    await warm()
   }
  }catch{
   // Never abort a timer event on a failed cache fill.
   console.warn('Room snapshot delayed')
  }
 }
 function validBeat(d){
  return uuid(d.tab)&&['tick','start','pause','finish','leave'].includes(d.event)&&
   (d.work===''||uuid(d.work))&&Number.isSafeInteger(d.left)&&d.left>=0&&d.left<=10800000&&
   (!d.left||d.work!=='')&&(d.event!=='start'||d.left>0)
 }
 const dayRow=p=>({date:p.day,ms:p.ms,spent:p.spent,sessions:p.sessions})
 // The first accepted tick counts immediately. Older leases only recorded tabs.
 // Reading a profile, changing a name or opening a board never marks a visit.
 const visited=live=>!!live.visited||Object.keys(live.tabs||{}).length>0
 const visitSQL="(spent>0 OR json_extract(live,'$.visited')=1 OR json_extract(live,'$.tabs')<>'{}')"
 const archive=(db,p,row)=>sql(db,`INSERT INTO tt_days(uid,day,ms,spent,sessions)
  SELECT uid,?,?,?,? FROM tt_member WHERE uid=? AND rev=?
  ON CONFLICT(uid,day) DO UPDATE SET ms=excluded.ms,spent=excluded.spent,sessions=excluded.sessions`,
  row.date,row.ms,row.spent,row.sessions,p.uid,p.rev)
 // The server owns time. Clients may start a bounded timer but cannot submit
 // elapsed totals. Union concurrent tab leases and stop at the timer deadline.
 function advance(p,d,now){
  const live=JSON.parse(p.live),tabs=live.tabs||{},prior=p.at,today=dayOf(now)
  const wasHere=visited(live)
  let through=prior,focus=prior,finish=0
  for(const [tab,v] of Object.entries(tabs)){
   if(now-prior<=grace){
    const end=Math.min(now,v.at+grace)
    through=Math.max(through,end)
    if(v.end){
     focus=Math.max(focus,Math.min(end,v.end))
     const done=v.end<=end||(tab===d.tab&&d.event==='finish'&&v.id===d.work&&v.end<=end+1500)
     if(done&&v.end>prior&&v.start>=(live.done||0)&&(!finish||v.end<finish))finish=Math.min(v.end,end)
    }
   }
   if(now-v.at>grace)delete tabs[tab]
  }
  if(finish)live.done=finish
  if(d.event==='leave')delete tabs[d.tab]
  else{
   const last=tabs[d.tab]
   if(!last&&Object.keys(tabs).length>=12)return false
   const run=d.work&&d.left&&d.event!=='pause'&&d.event!=='finish'
   tabs[d.tab]=run?(last&&last.id===d.work?{...last,at:now}:
    {at:now,start:now,end:now+d.left,id:d.work}):{at:now,end:0,id:d.work}
  }
  p.live=JSON.stringify({tabs,done:live.done||0,visited:d.event!=='leave'||(p.day===today&&wasHere)})
  p.at=now
  p.rev=crypto.randomUUID()
  function credit(from,to){
   const ms=Math.max(0,Math.min(to,focus)-from),spent=Math.max(0,Math.min(to,through)-from)
   const count=finish>from&&finish<=to?1:0
   p.ms+=ms;p.spent+=spent;p.sessions+=count
   if(p.guest!==1){p.lifetime+=ms;p.hours_ms+=spent;p.completed+=count}
  }
  let start=prior,closed=null
  if(today!==p.day){
   const border=midnight(today)
   credit(prior,border)
   if((p.spent||wasHere)&&(p.guest!==1||p.day>=shift(today,-6)))closed=dayRow(p)
   p.day=today;p.ms=p.spent=p.sessions=0
   start=border
  }
  credit(start,now)
  return {closed}
 }
 function store(db,p,old,roll,source=null){
  // Leave every indexed column out of steady-state heartbeat updates.
  const args=[p.live,p.rev,p.at,p.ms,p.spent,p.sessions,p.lifetime,p.hours_ms,p.completed]
  if(roll)args.push(p.day)
  args.push(p.uid,old)
  if(source)args.push(source.uid,source.rev)
  return sql(db,`UPDATE tt_member SET live=?,rev=?,at=?,ms=?,spent=?,sessions=?,
   lifetime=?,hours_ms=?,completed=?`+(roll?',day=?':'')+' WHERE uid=? AND rev=?'+
   (source?' AND EXISTS(SELECT 1 FROM tt_member WHERE uid=? AND rev=? AND guest<>0)':'')+' RETURNING rev',...args)
 }
 async function beat(db,p,d,now){
  for(let n=0;n<4;n++){
   if(!p||now<p.at)break
   const room=d.metric==='room',key=room?'spent':'ms'
   const old=p.rev,prev=p.at,before=p.day,hadScore=p[key]>0,step=advance(p,d,now)
   if(!step)return fail(429,'busy')
   const pack=[store(db,p,old,before!==p.day)]
   if(step.closed)pack.push(archive(db,p,step.closed))
   // Avoid a room-wide read every minute. Profiles/boards always get a
   // fresh rank. Both guests and accounts get one on transitions and every five minutes.
   const updateRank=p.listed&&p[key]&&(before!==p.day||d.event!=='tick'||!hadScore||Math.floor(prev/300000)!==Math.floor(now/300000))
   if(updateRank&&!room)pack.push(sql(db,'SELECT 1+COUNT(*) AS rank FROM tt_member WHERE day=? AND listed=1 AND ms>?',p.day,p.ms))
   const result=await db.batch(pack)
   if(result[0].results.length){
    if(room&&d.event==='tick')await warmRoom(db,now)
    const response={ok:true,name:p.name,listed:!!p.listed,guest:!!p.guest}
    if(!p.listed||!p[key])return {...response,rank:null}
    if(!updateRank)return response
    if(!room)return {...response,rank:result.at(-1).results[0]?.rank??null}
    try{return {...response,rank:(await roomBoard(db,p.uid,'today',now,0)).me?.rank??null}}
    catch{return response}
   }
   p=await member(db,p.uid).first()
  }
  return p&&now<p.at?{ok:true,name:p.name,listed:!!p.listed,guest:!!p.guest}:fail(409,'busy')
 }
 const history=(db,p,start)=>sql(db,'SELECT day AS date,ms,spent,sessions FROM tt_days WHERE uid=? AND day>=? AND spent>0 ORDER BY day',p.uid,start)
 // A claim takes records only from the server-verified guest identity. Use the
 // larger daily totals on overlapping dates rather than rewarding double use.
 async function claim(db,p,from,now){
  const today=dayOf(now)
  for(let n=0;n<4;n++){
   const guest=await member(db,from).first()
   // Sign-in can still succeed without a source. Only a committed move
   // permits the browser to clear its local guest journal.
   if(!guest||!guest.guest)return {member:p,claimed:false}
   const start=guest.guest===1?shift(today,-6):'0000-01-01'
   const old=p.rev,prior=dayRow(p),wasHere=visited(JSON.parse(p.live))
   for(const k of ['ms','spent','sessions'])p[k]=Math.max(p.day===today?p[k]:0,guest.day===today?guest[k]:0)
   p.day=today;p.rev=crypto.randomUUID()
   if(dayOf(p.at)!==today){p.at=now;p.live='{}'}
   if(guest.day===today&&visited(JSON.parse(guest.live)))p.live=JSON.stringify({...JSON.parse(p.live),visited:true})
   // A single bounded-size transaction works even for multiple years. The
   // first statement checks both revisions. Every later write depends on it.
   const pack=[store(db,p,old,true,guest)]
   if(prior.date<today&&(prior.spent||wasHere))pack.push(archive(db,p,prior))
   pack.push(sql(db,`INSERT INTO tt_days(uid,day,ms,spent,sessions)
    SELECT ?,day,ms,spent,sessions FROM (
     SELECT day,ms,spent,sessions FROM tt_days WHERE uid=?
     UNION ALL SELECT day,ms,spent,sessions FROM tt_member WHERE uid=? AND ${visitSQL}
    ) WHERE day>=? AND day<? AND EXISTS(SELECT 1 FROM tt_member WHERE uid=? AND rev=?)
    ON CONFLICT(uid,day) DO UPDATE SET ms=MAX(ms,excluded.ms),spent=MAX(spent,excluded.spent),
     sessions=MAX(sessions,excluded.sessions)`,p.uid,from,from,start,today,p.uid,p.rev))
   pack.push(sql(db,`DELETE FROM tt_member WHERE uid=? AND guest<>0 AND rev=?
    AND EXISTS(SELECT 1 FROM tt_member WHERE uid=? AND rev=?)`,from,guest.rev,p.uid,p.rev))
   pack.push(sql(db,`UPDATE tt_member SET (lifetime,hours_ms,completed)=(
    SELECT tt_member.ms+COALESCE(SUM(d.ms),0),tt_member.spent+COALESCE(SUM(d.spent),0),
     tt_member.sessions+COALESCE(SUM(d.sessions),0) FROM tt_days d WHERE d.uid=tt_member.uid)
    WHERE uid=? AND rev=? RETURNING *`,p.uid,p.rev))
   const updated=(await db.batch(pack)).at(-1).results[0]
   if(updated)return {member:updated,claimed:true}
   p=await member(db,p.uid).first()
  }
  return null
 }
 function validDay(d){
  if(typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d))return false
  const ms=Date.parse(d+'T00:00:00Z')
  return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===d
 }
 // Select at most a page of dates from each day index, then rank only those
 // dates. A returning visitor rolling over, hiding their name or claiming a
 // guest profile immediately updates the archive. Exact ties use board order.
 async function champions(db,today,before=today,limit=30,room=false){
  const key=room?'spent':'ms'
  if(!validDay(before)||!Number.isInteger(limit)||limit<1||limit>50)return fail()
  const cursor=before<today?before:today
  let rows=[]
  try{
   rows=(await sql(db,`WITH
    hot AS (SELECT DISTINCT day FROM tt_member WHERE day<? AND listed=1 AND ${key}>0 ORDER BY day DESC LIMIT ?),
    past AS (SELECT DISTINCT d.day FROM tt_days d JOIN tt_member m ON m.uid=d.uid
     WHERE d.day<? AND d.${key}>0 AND m.listed=1 ORDER BY d.day DESC LIMIT ?),
    dates AS (SELECT day FROM hot UNION SELECT day FROM past ORDER BY day DESC LIMIT ?),
    scores AS (
     SELECT day,name,ms,spent FROM tt_member WHERE day IN dates AND listed=1 AND ${key}>0
     UNION ALL SELECT d.day,m.name,d.ms,d.spent FROM tt_days d JOIN tt_member m ON m.uid=d.uid
     WHERE d.day IN dates AND m.listed=1 AND d.${key}>0),
    ranked AS (SELECT day,name,ms,spent,ROW_NUMBER() OVER(PARTITION BY day ORDER BY ${key} DESC,name COLLATE NOCASE) AS rank FROM scores)
    SELECT day AS date,name,ms,${room?'spent,':''}rank FROM ranked WHERE rank=1 ORDER BY day DESC`,
    cursor,limit+1,cursor,limit+1,limit+1).all()).results
  }catch(e){if(!/no such table: tt_(?:member|days)/.test(String(e)))throw e}
  return {ok:true,rows:rows.slice(0,limit),me:null,nextBefore:rows.length>limit?rows[limit-1].date:null}
 }
 // A year belongs exclusively to the authenticated subject. Read both the
 // current row and archived dates in one snapshot, even during a rollover.
 async function yearLog(db,uid,guest,year,today){
  if(!Number.isInteger(year)||year<2000||year>Number(today.slice(0,4)))return fail()
  const begin=year+'-01-01',end=year+'-12-31'
  let days=[]
  try{
   days=(await sql(db,`WITH owner AS (SELECT * FROM tt_member WHERE uid=? AND (guest<>0)=?)
    SELECT d.day AS date,d.ms,d.spent,d.sessions FROM tt_days d JOIN owner m ON m.uid=d.uid
     WHERE d.day BETWEEN ? AND ? AND d.day<m.day AND d.spent>0 AND (m.guest<>1 OR d.day>=?)
    UNION ALL SELECT day,ms,spent,sessions FROM owner WHERE day BETWEEN ? AND ? AND spent>0 AND (guest<>1 OR day>=?)
    ORDER BY date`,uid,+guest,begin,end,shift(today,-6),begin,end,shift(today,-6)).all()).results
  }catch(e){if(!/no such table: tt_(?:member|days)/.test(String(e)))throw e}
  return {ok:true,year,days}
 }
 // Only public aliases, aggregate time and short remaining leases leave
 // the server. Reads never enroll a participant or mutate the ledger.
 // A read-only projection of the same leases as advance(). The latest live
 // tab determines room time. Focus ends at the earlier of its deadline and
 // its lease expiry. Never sum parallel tabs or start a visit from a read.
 function roomScores(period,now){
  const today=dayOf(now),yesterday=shift(today,-1)
  const day=period==='yesterday'?yesterday:today
  let from=midnight(day),until=midnight(shift(day,1)),between='m.day=?',args=[day]
  let room='m.spent',focus='m.ms',include=visitSQL,history=''
  if(period==='today'&&now-from<grace){
   // Read just today's indexed rows outside the brief rollover window.
   // A visitor may be straddling midnight with no new beat yet. Count
   // just the part of that active lease belonging to the new Pacific day.
   between='(m.day=? OR (m.day=? AND m.at>=b.cutoff))'
   args.push(yesterday)
   room='CASE WHEN m.day=b.today THEN m.spent ELSE 0 END'
   focus='CASE WHEN m.day=b.today THEN m.ms ELSE 0 END'
   include='(m.day=b.today AND '+visitSQL+')'
  }else if(period==='yesterday'){
   history=` UNION ALL SELECT d.uid,m.name,d.spent,d.ms,0,0 FROM tt_days d JOIN tt_member m
    ON m.uid=d.uid WHERE d.day=? AND m.listed=1`
   args.push(yesterday)
  }else if(period==='all'){
   from=0;until=now+grace
   room='m.hours_ms';focus='m.lifetime';include='m.hours_ms>0'
   between='m.guest<>1 AND (m.hours_ms>0 OR m.at>=b.cutoff)'
   args=[]
  }else if(period==='week'){
   const first=shift(today,-((new Date(today+'T00:00Z').getUTCDay()+6)%7))
   from=midnight(first)
   room='(m.spent+COALESCE((SELECT SUM(d.spent) FROM tt_days d WHERE d.uid=m.uid AND d.day>=b.firstDay AND d.day<b.today),0))'
   focus='(m.ms+COALESCE((SELECT SUM(d.ms) FROM tt_days d WHERE d.uid=m.uid AND d.day>=b.firstDay AND d.day<b.today),0))'
   include='m.day>=b.firstDay AND '+visitSQL
   between='m.guest<>1 AND m.day BETWEEN ? AND ?'
   args=[first,today]
  }
  const first=period==='week'?args[0]:day
  const query=`WITH bounds AS (SELECT ? AS instant,? AS cutoff,? AS opening,? AS closing,? AS today,? AS firstDay),
   leases AS MATERIALIZED (
    SELECT m.uid,m.name,${room} AS saved,${focus} AS timed,${include} AS here,
     b.instant,MAX(m.at,b.opening) AS since,
     CASE WHEN m.at>=b.cutoff THEN MIN(b.closing,
      (SELECT MAX(json_extract(value,'$.at'))+${grace} FROM json_each(m.live,'$.tabs'))) END AS roomEnd,
     CASE WHEN m.at>=b.cutoff THEN MIN(b.closing,
      (SELECT MAX(MIN(json_extract(value,'$.at')+${grace},json_extract(value,'$.end')))
       FROM json_each(m.live,'$.tabs'))) END AS focusEnd
    FROM bounds b CROSS JOIN tt_member m WHERE m.listed=1 AND ${between}),
   scores AS (
    SELECT uid,name,saved+COALESCE(MAX(0,MIN(roomEnd,instant)-since),0) AS spent,
     timed+COALESCE(MAX(0,MIN(focusEnd,instant)-since),0) AS ms,
     COALESCE(MAX(0,roomEnd-instant),0) AS roomLeft,COALESCE(MAX(0,focusEnd-instant),0) AS focusLeft
    FROM leases WHERE here OR roomEnd>instant${history})`
  return {query,params:[now,now-grace,from,until,today,first,...args]}
 }
 // A single D1 batch sees the same base and live rows, even if another
 // Worker is handling a rename or a midnight rollover. Include every lease
 // which could have been live at the time of the snapshot. The base never
 // grants time. Project both clocks from the latest server state only.
 async function fastRoom(db,uid,period,now,offset){
  const today=dayOf(now),daily=period==='today'
  if(!daily&&period!=='all')return null
  const start=midnight(today),end=daily?midnight(shift(today,1)):now+grace
  if(daily&&now<start+grace)return null
  const self=sql(db,'SELECT name FROM tt_member WHERE uid=? AND listed=1',uid)
  const cap=roomLimit+1
  const fields="name,spent,ms,at,CASE WHEN at>=? THEN live END AS live"
  const whole=()=>db.batch([self,sql(db,daily?
   `SELECT ${fields} FROM tt_member WHERE day=? AND listed=1 AND ${visitSQL} LIMIT ${cap}`:
   `SELECT name,hours_ms AS spent,lifetime AS ms,at,CASE WHEN at>=? THEN live END AS live
    FROM tt_member WHERE guest<>1 AND listed=1 AND (hours_ms>0 OR at>=?) LIMIT ${cap}`,
   now-grace,daily?today:now-grace)])
  let batch
  if(daily){
   const valid='FROM tt_room_base WHERE id=1 AND day=? AND stamp BETWEEN ? AND ?'
   const args=[today,now-60000,now]
   try{
    batch=await db.batch([self,sql(db,`SELECT seats ${valid}`,...args),
     sql(db,`SELECT ${fields} FROM tt_member INDEXED BY tt_room_recent
      WHERE listed=1 AND at>=COALESCE((SELECT stamp-? ${valid}),?) AND day=? AND ${visitSQL}
      LIMIT ${cap}`,now-grace,grace,...args,start,today)])
   }catch(e){
    if(!/no such (?:table: tt_room_base|index: tt_room_recent)/.test(String(e)))throw e
   }
  }
  if(!batch)batch=await whole()
  const recent=batch.at(-1).results
  const base=batch.length===3?JSON.parse(batch[1].results[0]?.seats||'[]'):[]
  if(base.length>roomLimit||recent.length>roomLimit)return null
  const me=batch[0].results[0]?.name
  const scores=new Map()
  for(const [name,spent,ms] of base)scores.set(name,{name,spent,ms,roomLeft:0,focusLeft:0})
  for(const r of recent){
   let until=0,focus=0
   if(r.live)for(const tab of Object.values(JSON.parse(r.live).tabs||{})){
    const last=Math.min(end,tab.at+grace)
    until=Math.max(until,last)
    focus=Math.max(focus,Math.min(last,tab.end||0))
   }
   if(!daily&&!r.spent&&until<=now)continue
   const since=daily?Math.max(r.at,start):r.at
   scores.set(r.name,{name:r.name,spent:r.spent+Math.max(0,Math.min(until,now)-since),
    ms:r.ms+Math.max(0,Math.min(focus,now)-since),roomLeft:Math.max(0,until-now),focusLeft:Math.max(0,focus-now)})
  }
  // Nicknames are ASCII and unique under SQLite NOCASE. Preserve ties,
  // unranked arrivals and the caller's own row beyond the visible page.
  const ordered=[...scores.values()].sort((a,b)=>b.spent-a.spent||
    (a.name.toLowerCase()<b.name.toLowerCase()?-1:1))
  let rank=null
  for(let i=0;i<ordered.length;i++){
   if(!i||ordered[i-1].spent!==ordered[i].spent)rank=ordered[i].spent?i+1:null
   ordered[i].rank=rank
  }
  const total=ordered.length
  return {ok:true,rows:ordered.slice(offset,offset+50),me:scores.get(me)||null,total,nextOffset:offset+50<total?offset+50:null}
 }
 async function roomBoard(db,uid,period,now,offset){
  const limit=50
  let result
  try{
   const fast=await fastRoom(db,uid,period,now,offset)
   if(fast)return fast
   const {query,params}=roomScores(period,now)
   result=await sql(db,query+`,
    ranked AS (SELECT *,CASE WHEN spent>0 THEN RANK() OVER(ORDER BY spent DESC) END AS rank FROM scores),
    page AS (SELECT * FROM ranked ORDER BY spent DESC,name COLLATE NOCASE LIMIT ? OFFSET ?)
    SELECT name,spent,ms,rank,roomLeft,focusLeft,0 AS kind FROM page
    UNION ALL SELECT name,spent,ms,rank,roomLeft,focusLeft,1 FROM ranked WHERE uid=?
    UNION ALL SELECT NULL,NULL,NULL,COUNT(*),NULL,NULL,2 FROM ranked
    ORDER BY kind,spent DESC,name COLLATE NOCASE`,...params,limit,offset,uid).all()
  }catch(e){
   if(!/no such table: tt_(?:member|days)/.test(String(e)))throw e
   return {ok:true,rows:[],me:null,total:0,nextOffset:null}
  }
  const rows=[]
  let me=null,total=0
  for(const {name,spent,ms,rank,roomLeft,focusLeft,kind} of result.results){
   if(kind===2)total=rank
   else if(kind===1)me={name,spent,ms,rank,roomLeft,focusLeft}
   else rows.push({name,spent,ms,rank,roomLeft,focusLeft})
  }
  return {ok:true,rows,me,total,nextOffset:offset+limit<total?offset+limit:null}
 }
 async function board(db,uid,period,day,offset){
  let scores=`SELECT uid,name,ms FROM tt_member WHERE listed=1 AND day=? AND ${visitSQL}`,params=[day]
  if(period==='all'){
   scores='SELECT uid,name,lifetime AS ms FROM tt_member WHERE listed=1 AND guest<>1 AND lifetime>0'
   params=[]
  }else if(period==='yesterday'){
   // A date lives in exactly one place per person. Rollover is atomic.
   scores+=` UNION ALL SELECT d.uid,m.name,d.ms FROM tt_days d JOIN tt_member m
    ON m.uid=d.uid WHERE m.listed=1 AND d.day=?`
   const date=shift(day,-1)
   params=[date,date]
  }else if(period==='week'){
   // Start with active listed members, not a scan of all guest archives.
   const start=shift(day,-((new Date(day+'T00:00Z').getUTCDay()+6)%7))
   scores=`SELECT m.uid,m.name,m.ms+COALESCE(SUM(d.ms),0) AS ms FROM tt_member m
    LEFT JOIN tt_days d ON d.uid=m.uid AND d.day BETWEEN ? AND ?
    WHERE m.guest<>1 AND m.listed=1 AND m.day BETWEEN ? AND ? GROUP BY m.uid HAVING m.ms+COALESCE(SUM(d.ms),0)>0`
   params=[start,day,start,day]
  }
  // A single snapshot keeps the page, self row and count aligned, even for
  // someone outside the visible page. Zero focus is a visit, never a rank.
  const pageSize=50
  let result
  try{
   result=await sql(db,`WITH scores AS (${scores}),
    ranked AS (SELECT uid,name,ms,CASE WHEN ms>0 THEN RANK() OVER(ORDER BY ms DESC) END AS rank FROM scores),
    page AS (SELECT name,ms,rank FROM ranked ORDER BY ms DESC,name COLLATE NOCASE LIMIT ? OFFSET ?)
    SELECT name,ms,rank,0 AS kind FROM page
    UNION ALL SELECT name,ms,rank,1 FROM ranked WHERE uid=?
    UNION ALL SELECT NULL,NULL,COUNT(*),2 FROM ranked
    ORDER BY kind,ms DESC,name COLLATE NOCASE`,...params,pageSize,offset,uid).all()
  }catch(e){
   if(!/no such table: tt_(?:member|days)/.test(String(e)))throw e
   return {ok:true,rows:[],me:null,total:0,nextOffset:null}
  }
  const rows=[]
  let me=null,total=0
  for(const {name,ms,rank,kind} of result.results){
   if(kind===2)total=rank
   else if(kind===1)me={name,ms,rank}
   else rows.push({name,ms,rank})
  }
  return {ok:true,rows,me,total,nextOffset:offset+pageSize<total?offset+pageSize:null}
 }
 async function profile(db,p,now,room=false){
  const today=dayOf(now),yesterday=shift(today,-1),first=shift(today,p.guest===1?-6:-90)
  const days=(await history(db,p,first).all()).results.filter(row=>row.date<p.day)
  if(p.day>=first&&p.spent)days.push(dayRow(p))
  const key=room?'spent':'ms',overall=room?p.hours_ms:p.lifetime
  const mine=days.find(r=>r.date===today)?.[key]||0,last=days.find(r=>r.date===yesterday)?.[key]||0
  const pack=[]
  if(!room&&p.listed&&mine)pack.push(sql(db,'SELECT 1+COUNT(*) AS rank FROM tt_member WHERE listed=1 AND day=? AND ms>?',today,mine))
  if(!room&&p.listed&&last)pack.push(sql(db,`SELECT 1+COUNT(*) AS rank FROM (
   SELECT uid FROM tt_member WHERE listed=1 AND day=? AND ms>?
   UNION ALL SELECT d.uid FROM tt_days d JOIN tt_member m ON m.uid=d.uid WHERE m.listed=1 AND d.day=? AND d.ms>?)`,yesterday,last,yesterday,last))
  if(!room&&p.listed&&overall)pack.push(sql(db,'SELECT 1+COUNT(*) AS rank FROM tt_member WHERE guest<>1 AND listed=1 AND lifetime>?',p.lifetime))
  const ranks=room&&p.listed?await Promise.all([mine&&'today',last&&'yesterday',overall&&'all']
   .filter(Boolean).map(async period=>(await roomBoard(db,p.uid,period,now,0)).me?.rank??null)):
   pack.length?(await db.batch(pack)).map(r=>r.results[0]?.rank??null):[]
  const total=p.guest===1?days.reduce((t,d)=>({ms:t.ms+d.ms,spent:t.spent+d.spent,sessions:t.sessions+d.sessions}),{ms:0,spent:0,sessions:0}):
   {ms:p.lifetime,spent:p.hours_ms,sessions:p.completed}
  const active=new Set(days.filter(r=>r.ms>=60000).map(r=>r.date))
  let streak=0,cursor=active.has(today)?today:yesterday
  while(active.has(cursor)){streak++;cursor=shift(cursor,-1)}
  if(p.guest!==1&&cursor<first){
   const older=await sql(db,'SELECT day FROM tt_days WHERE uid=? AND day<? AND ms>=60000 ORDER BY day DESC',p.uid,first).all()
   for(const r of older.results){if(r.day!==cursor)break;streak++;cursor=shift(cursor,-1)}
  }
  return {ok:true,name:p.name,listed:!!p.listed,guest:!!p.guest,days,streak,total,
   rank:p.listed&&mine?ranks.shift():null,yesterdayRank:p.listed&&last?ranks.shift():null,overall:p.listed&&overall?ranks.shift():null}
 }
 async function ttScores(db,uid,guest,data,now=Date.now()){
  if(!uid||typeof guest!=='boolean'||!data||typeof data!=='object')return fail()
  const {op,name,listed,period='today',offset=0}=data,room=data.metric==='room'
  if(!['beat','profile','edit','check','board','claim','year'].includes(op)||
   op==='beat'&&!validBeat(data)||op==='board'&&(!periods.includes(period)||!Number.isSafeInteger(offset)||offset<0||offset>2147483647)||
   op==='edit'&&(typeof listed!=='boolean'||!guest&&!alias(name))||
   op==='check'&&!alias(name)||op==='claim'&&(!data.from||data.from===uid))return fail()
  if(guest&&(op==='check'||op==='claim'))return fail(403,'guest')
  if(op==='year')return yearLog(db,uid,guest,data.year,dayOf(now))
  if(op==='board'&&period==='champions')return champions(db,dayOf(now),data.before,data.limit,room)
  if(op==='board'&&room)return roomBoard(db,uid,period,now,offset)
  if(op==='board')return board(db,uid,period,dayOf(now),offset)
  const keep=guest&&data.keep===true
  let p
  try{p=await getMember(db,uid,guest,now,name,keep)}
  catch(e){
   if(!/no such table: tt_(?:member|serial|expiring)/.test(String(e)))throw e
   await db.batch(schema.map(s=>db.prepare(s)))
   p=await getMember(db,uid,guest,now,name,keep)
  }
  if(op==='beat')return beat(db,p,data,now)
  if((op==='edit'||op==='check')&&!guest&&numbered(name)&&p.name!==name)
   return op==='edit'?fail(409,'taken'):{ok:true,available:false}
  if(op==='check'){
   const taken=await sql(db,`SELECT 1 FROM tt_member WHERE name=? AND uid<>? UNION ALL SELECT 1 FROM tt_alias WHERE name=? AND uid<>? LIMIT 1`,name,uid,name,uid).first()
   return {ok:true,available:!taken}
  }
  if(op==='edit'){
   if(guest&&name!==undefined&&name!==p.name)return fail(403,'guest')
   p=await edit(db,p,guest?p.name:name,listed)
   if(!p)return fail(409,'taken')
  }
  if(op==='claim'){
   const move=await claim(db,p,data.from,now)
   if(!move)return fail(409,'busy')
   return {...await profile(db,move.member,now,room),claimed:move.claimed}
  }
  return profile(db,p,now,room)
 }
 async function ttExpireScores(db,now=Date.now()){
  if(new Date(now).getUTCMinutes()>=4)return
  try{
   const before=shift(dayOf(now),-6)
   await db.batch([
    sql(db,'DELETE FROM tt_days WHERE day<? AND uid IN (SELECT uid FROM tt_member WHERE guest=1)',before),
    sql(db,'DELETE FROM tt_member WHERE guest=1 AND day<?',before)
   ])
   // This table exists only after the first upgrade. Keep old clients'
   // cleanup independent, so an uninitialized table can't block it.
   await db.batch([
    sql(db,`DELETE FROM tt_days WHERE (uid,day) IN (
     SELECT d.uid,d.day FROM tt_expiring x JOIN tt_days d ON d.uid=x.uid WHERE d.day<x.since AND d.day<?)`,before),
    sql(db,'DELETE FROM tt_expiring WHERE since<=?',before)
   ])
  }catch(e){if(!String(e).includes('no such table'))console.warn('Study ledger cleanup delayed')}
 }
 return {ttScores,ttExpireScores}
})()

// Optional identity. The Worker configures the Web client ID. The browser learns it
// with the challenge. Never accept an audience supplied by the requester.
// No emails, names, photos, access tokens or raw Google identifiers in the database.
const ttAuth=(()=>{
 const webClient=id=>typeof id==='string'&&id.length<=256&&/^\d+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(id)
 const minute=60000,ttl=30*86400000
 const hex=bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')
 const enc=new TextEncoder()
 const digest=async s=>hex(await crypto.subtle.digest('SHA-256',enc.encode(s)))
 const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)))
 const valid=t=>typeof t==='string'&&/^[a-f0-9]{64}$/.test(t)
 const decode=s=>{
  if(!/^[a-zA-Z0-9_-]+$/.test(s))throw Error('Malformed token')
  return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),ch=>ch.charCodeAt(0))
 }
 const unpack=x=>JSON.parse(new TextDecoder().decode(decode(x)))
 const table='CREATE TABLE IF NOT EXISTS tt_login(hash TEXT PRIMARY KEY,subject TEXT NOT NULL,until INTEGER NOT NULL)'
 async function made(db,fn){
  try{return await fn()}catch(e){
   if(!String(e).includes('no such table: tt_login'))throw e
   await db.batch([db.prepare(table),db.prepare('CREATE INDEX IF NOT EXISTS tt_login_expiry ON tt_login(until)')])
   return fn()
  }
 }
 let fetched=0,keys=[],flight
 async function keyFor(kid,now){
  if(now-fetched>3600000||!keys.length||(!keys.some(k=>k.kid===kid)&&now-fetched>60000)){
   if(!flight)flight=(async()=>{
    const response=await fetch('https://www.googleapis.com/oauth2/v3/certs',{redirect:'error',signal:AbortSignal.timeout(7000)})
    if(!response.ok)throw Error('Identity temporarily unavailable')
    const doc=await response.json()
    if(!Array.isArray(doc.keys)||!doc.keys.length)throw Error('No signing keys')
    keys=doc.keys;fetched=now
   })().finally(()=>{flight=undefined})
   await flight
  }
  const match=keys.find(k=>k.kid===kid&&k.kty==='RSA'&&k.use==='sig'&&k.alg==='RS256')
  if(!match)return null
  return crypto.subtle.importKey('jwk',match,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify'])
 }
 async function verify(token,nonce,now,ttAudience){
  if(!ttAudience||!valid(nonce)||typeof token!=='string'||token.length>6500)return null
  const parts=token.split('.')
  if(parts.length!==3)return null
  let h,p,sig
  try{h=unpack(parts[0]);p=unpack(parts[1]);sig=decode(parts[2])}catch{return null}
  const sec=Math.floor(now/1000)
  if(!h||h.alg!=='RS256'||typeof h.kid!=='string'||!h.kid||h.crit||
     !p||p.nonce!==nonce||p.aud!==ttAudience||(p.azp&&p.azp!==ttAudience)||
     !['accounts.google.com','https://accounts.google.com'].includes(p.iss)||
     typeof p.sub!=='string'||!p.sub.length||p.sub.length>255||
     !Number.isSafeInteger(p.exp)||p.exp<=sec||!Number.isSafeInteger(p.iat)||p.iat>sec+60||p.iat<sec-610||
     (p.nbf!=null&&(!Number.isSafeInteger(p.nbf)||p.nbf>sec+60)))return null
  const key=await keyFor(h.kid,now)
  if(!key||!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,sig,enc.encode(parts[0]+'.'+parts[1])))return null
  return 'u'+await digest('tt-google-v1:'+p.sub)
 }
 const invalid=(status=400,error='invalid')=>({ok:false,status,error})
 async function route(db,d,auth,now,ttAudience){
  const logged=auth.startsWith('Bearer '),raw=auth.slice(logged?7:6)
  if(!valid(raw)||(!logged&&!auth.startsWith('Guest ')))return invalid(401,'session')
  const hash=await digest((logged?'tt-login:':'tt-guest:')+raw)
  const guest='g'+hash
  if(d.op==='challenge'&&!logged){
   if(!ttAudience)return invalid(503,'google-disabled')
   const nonce=random(),key=await digest('tt-challenge:'+nonce)
   await made(db,()=>db.prepare('INSERT INTO tt_login(hash,subject,until) VALUES(?,?,?)').bind(key,guest,now+10*minute).run())
   return {ok:true,nonce,clientId:ttAudience}
  }
  // A Tibo key is a randomly generated 160-bit sign-in secret. Only its
  // domain-separated digest identifies the account. It never becomes a session.
  if(d.op==='tibo'&&!logged){
   if(!['create','login'].includes(d.action)||typeof d.key!=='string'||
      !/^[0-9a-f]{40}$/.test(d.key)||typeof d.claim!=='boolean'||'uid' in d||'from' in d)return invalid()
   const uid='u'+await digest('tt-tibo-key-v1:'+d.key)
   if(d.action==='login'){
    let exists
    try{exists=await db.prepare('SELECT 1 FROM tt_member WHERE uid=? AND guest=0').bind(uid).first()}
    catch(e){if(!String(e).includes('no such table: tt_member'))throw e}
    if(!exists)return invalid(401,'key')
   }
   const account=await ttScores(db,uid,false,d.claim?{op:'claim',from:guest}:{op:'profile'},now)
   if(!account.ok)return account
   return startSession(db,uid,'claimed' in account&&account.claimed===true,now)
  }
  if(d.op==='google'&&!logged&&ttAudience){
   if(typeof d.claim!=='boolean'||!valid(d.nonce))return invalid()
   const key=await digest('tt-challenge:'+d.nonce)
   const uid=await verify(d.credential,d.nonce,now,ttAudience)
   if(!uid)return invalid(401,'verification')
   const proof=await made(db,()=>db.prepare('DELETE FROM tt_login WHERE hash=? AND subject=? AND until>? RETURNING subject').bind(key,guest,now).first())
   if(!proof)return invalid(401,'expired')
   const account=await ttScores(db,uid,false,d.claim?{op:'claim',from:guest}:{op:'profile'},now)
   if(!account.ok)return account
   return startSession(db,uid,'claimed' in account&&account.claimed===true,now)
  }
  if(logged&&d.op==='logout'){
   await made(db,()=>db.prepare('DELETE FROM tt_login WHERE hash=?').bind(hash).run())
   return {ok:true}
  }
  if(!['profile','beat','board','year','check','edit'].includes(d.op)||'from' in d||'uid' in d)return invalid()
  if(!logged)return ttScores(db,guest,true,d,now)
  const row=await made(db,()=>db.prepare('SELECT subject FROM tt_login WHERE hash=? AND until>?').bind(hash,now).first())
  if(!row||!/^u[a-f0-9]{64}$/.test(row.subject))return invalid(401,'session')
  return ttScores(db,row.subject,false,d,now)
 }
 async function startSession(db,uid,claimed,now){
  const session=random(),saved=await digest('tt-login:'+session)
  await made(db,()=>db.prepare('INSERT INTO tt_login(hash,subject,until) VALUES(?,?,?)').bind(saved,uid,now+ttl).run())
  return {ok:true,session,claimed}
 }
 async function api(request,db,clientId){
  const h={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','Vary':'Origin, Authorization',
   'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type, Authorization',
   'Access-Control-Max-Age':'1200','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex'}
  const reply=(status,body=undefined)=>new Response(status===204?null:JSON.stringify(body??{ok:false}),{status,headers:h})
  if(request.headers.get('Origin')!==host||!request.url.startsWith('https://'))return reply(403)
  h['Access-Control-Allow-Origin']=host
  if(request.method==='OPTIONS')return reply(204)
  if(request.method!=='POST')return reply(405)
  if(!feedbackIsJSON(request)||!request.body||new URL(request.url).search)return reply(400)
  const len=Number(request.headers.get('Content-Length'))
  if(len>8192)return reply(413)
  const reader=request.body.getReader(),bytes=new Uint8Array(8192)
  let data,n=0
  try{
   for(;;){
    const {value,done}=await reader.read()
    if(done)break
    if(n+value.length>bytes.length){await reader.cancel();return reply(413)}
    bytes.set(value,n);n+=value.length
   }
   data=JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:false}).decode(bytes.subarray(0,n)))
  }catch{return reply(400)}finally{reader.releaseLock()}
  if(!data||typeof data!=='object'||typeof data.op!=='string'||(n>1024&&data.op!=='google'))return reply(400)
  try{
   const out=await route(db,data,request.headers.get('Authorization')||'',Date.now(),webClient(clientId)?clientId:'')
   // Older browser tabs predate pagination and stringify null ranks.
   if(data.op==='board'&&data.metric!=='room'&&['today','yesterday'].includes(data.period)&&!('offset' in data)&&'rows' in out&&out.ok){
    for(const row of out.rows)if(row.rank===null)row.rank='–'
   }
   return reply('status' in out?out.status:(out.ok?200:400),out)
  }catch{return reply(503,{ok:false,error:'unavailable'})}
 }
 async function expire(db,now=Date.now()){
  if(new Date(now).getUTCMinutes()>=4)return
  await made(db,()=>db.prepare('DELETE FROM tt_login WHERE until<?').bind(now).run())
 }
 return {api,expire}
})()

// Reset watch engine. Treat day names as Pacific calendar dates, not 24h intervals.
function teaWatchDate(date,offset){
 return new Date(Date.parse(date+'T00:00Z')+offset*86400000).toISOString().slice(0,10)
}
function teaWatchMonday(now){
 const date=pacificDate.format(now)
 return teaWatchDate(date,-((new Date(date+'T00:00Z').getUTCDay()+6)%7))
}
function teaWatchWindows(signal,now){
 const week=signal.kind==='weekly'
 // Keep the vote attached to the date it meant when the post went up.
 const day=week?teaWatchMonday(now):pacificDate.format(Date.parse(signal.source.at))
 const at=n=>signals.instant(teaWatchDate(day,n),0)
 const start=at(0),mid=at(week?2:1),end=at(week?4:2)
 return {today:[start,mid],tomorrow:[mid,end],later:[end,week?at(7):null]}
}
// Verified Dec 30 follow-up. It refers to the same Dec 31 prediction,
// so change its evidence without changing either ballot's voter keys.
const dec31Update={
 id:'2138488687654748540',at:'2026-12-31T04:13:28.992Z',
 text:'I had already scheduled another one. See you tomorrow.',
 url:'https://x.com/thsottiaux/status/2138488687654748540'
}
const dec31Posted=Date.parse(dec31Update.at),dec31End=Date.parse('2027-01-01T08:00:00Z')
const dec31Active=now=>now>=dec31Posted&&now<dec31End
function teaWatchSignal(feed,now=Date.now()){
 const today=pacificDate.format(now),mon=teaWatchMonday(now)
 const fallback={round:'weekly-'+mon,kind:'weekly',questionKind:'weekly',source:null,notBefore:null,confirmedAt:null,
  reason:'Pick a reset window for this week. A new poll starts every Monday, Pacific time.',closesAt:signals.instant(teaWatchDate(mon,7),0)}
 const observed=(feed?.observations||[]).reduce((max,o)=>{
  const stamp=Date.parse(o?.at)
  return stamp<=now&&stamp>max?stamp:max
 },0)
 const posts=(feed?.posts||[]).filter(p=>p&&/^\d{1,20}$/.test(p.id)&&typeof p.text==='string'&&
  (!p.author||/^@?thsottiaux$/i.test(p.author))&&Date.parse(p.at)<=now&&Date.parse(p.at)>now-7*86400000)
  .sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))
 let candidate=null
 const clean=s=>(s||'').replace(/https?:\/\/\S+|@\w+/gi,' ').replace(/’/g,"'").replace(/\s+/g,' ').trim()
 const normalize=s=>clean(s).toLowerCase().replace(/[.!?, ]+$/,'')
 const topic=/\bresets?\b|\bresetting\b|重置/i
 const exclude=/\b(?:password|factory|router|device|banked|manual|redeem|claim|button sound|clock|timer|personal|computer|browser|game|git|timezone|settings|alarm|my (?:weekly|daily) limit)\b/i
 const goodTime=/\b(?:when (?:is|would be) a good time|any ?time(?: now)?|time (?:for (?:a |another )?|to )reset)\b/i
 const soon=/\b(?:soon|imminent|incoming|about to (?:reset|land|happen)|in (?:a |one |two |three |\d+ )(?:minutes?|hours?|mins?|hrs?))\b|即将重置|马上重置/i
 const dateHint=/\b(?:today|tomorrow|tonight|this week|next week|(?:sun|mon|tues|wednes|thurs|fri|satur)day)\b|今天|明天|今晚/i
 for(const p of posts){
  const stamp=Date.parse(p.at),day=pacificDate.format(stamp)
  if(p.id===dec31Update.id){
   if(!dec31Active(now)||Math.abs(stamp-dec31Posted)>=1000||observed>=dec31Posted)continue
   return candidate||{round:'event-2138427656140116438-2026-12-30',kind:'event',
    questionKind:day===today?'tomorrow':'day',source:dec31Update,
    notBefore:Date.parse('2026-12-31T08:00:00Z'),closesAt:dec31End,
    confirmedAt:null,approximateAt:null,
    reason:'Tibo says he scheduled another reset and hinted at Dec 31. No hour was announced.'}
  }
  const text=clean(p.text)
  const ancestors=[p.parent?.text,p.root?.text].filter(s=>typeof s==='string'&&s)
  if(!text||/^RT\b|^>|["“”]|^['‘].*['’]$/i.test(text)||exclude.test(text)||ancestors.some(s=>normalize(s)===normalize(text)))continue
  const a=signals.analyze(p,feed),target=Date.parse(a.target)
  if(stamp<=observed&&!(a.rollout&&target>now))continue
  const thread=ancestors.some(s=>topic.test(s)&&!exclude.test(s))
  // Inherited context applies only to short answers. An unrelated sentence in
  // the same thread, even with a high classifier score, isn't a reset hint.
  const answer=/^(?:(?:maybe|probably|perhaps|not|no|definitely|yes|ok|okay|coming|landing|happening|later|today|tonight|tomorrow|soon|any ?time|now|this week|next week|when (?:is|would be) a good time)\b[.?!, ]*)+$/i.test(text)
  const context=topic.test(text)||(thread&&answer)||(String(p.id)==='2138064766333804799'&&goodTime.test(text))
  const negative=context&&!text.includes('?')&&/\b(?:not (?:(?:happening|landing|coming) )?(?:today|tonight)|no (?:more |new )?resets? (?:for )?(?:today|tonight)|(?:won't|will not|not going to) (?:be |a |have (?:a )?)?reset (?:today|tonight))\b|今天不重置/i.test(text)
  if(!negative&&(a.status==='confirmed'||signals.cancelled({...p,analysis:a})||
   (thread&&/^(?:cancelled|canceled|postponed|delayed|done|already happened)[.! ]*$/i.test(text))))break
  const model=p.scores?.relevance>=.82&&p.scores?.announced>=.65&&
   /\b(?:codex|chatgpt)\b/i.test(text)&&/\b(?:limits?|quota|usage|allowance|credits?)\b/i.test(text)
  const scheduled=a.status==='forecast'&&(Number.isFinite(target)||a.day)
  const clue=goodTime.test(text)||soon.test(text)||dateHint.test(text)||signals.imminent({...p,analysis:a})
  if(!negative&&!scheduled&&!(clue&&(context||model)))continue
  if(!negative&&/\b(?:never|won't|not|no reset|kidding|joking|unrelated|yesterday|last week|already|last night)\b/i.test(text))continue
  const midnight=n=>signals.instant(teaWatchDate(day,n),0)
  const source={id:String(p.id),at:p.at,text:p.text,url:'https://x.com/thsottiaux/status/'+p.id}
  const questionKind=goodTime.test(text)?'anytime':/\btomorrow\b|明天/i.test(text)&&day===today?'tomorrow':
   dateHint.test(text)?'day':soon.test(text)?'soon':'fallback'
  const event={round:'event-'+p.id+'-'+day,kind:'event',questionKind,source,notBefore:null,confirmedAt:null,
   approximateAt:null,reason:'Tibo mentioned a possible reset. No time is confirmed.',closesAt:stamp+86400000}
  if(negative){
   event.questionKind=day===today?'tomorrow':'day'
   event.notBefore=midnight(1)
   event.closesAt=midnight(2)
   event.reason='Tibo ruled out '+day+' PT. No next reset time was announced.'
  }else if(scheduled&&Number.isFinite(target)){
   if(target<=now||target>stamp+7*86400000)break
   event.closesAt=target
   event.reason=a.reason
   if(a.timing==='around'||/\b(?:around|roughly|about|approximately|approx|aiming|hopefully|tentative|probably|likely|ish)\b|[~≈]/i.test(text)){
    event.approximateAt=target
    event.reason='Tibo gave an approximate time. It could be earlier or later.'
    if(event.questionKind==='fallback')event.questionKind='soon'
   }else{
    event.questionKind='announced'
    event.round='timed-'+p.id+'-'+day
    event.confirmedAt=target
    // The posted hour is fixed. Its connection to a reset may be inferred.
    if(a.inferred)Object.assign(event,{inferred:true,priorId:a.priorId})
    if(a.timing==='by')event.reason='Tibo gave a deadline. Individual accounts may reset earlier.'
   }
  }else if(scheduled&&a.day){
   const start=signals.instant(a.day,0)
   if(!start||start>stamp+7*86400000)break
   event.questionKind=a.day===teaWatchDate(today,1)?'tomorrow':'day'
   event.notBefore=start
   event.closesAt=signals.instant(teaWatchDate(a.day,1),0)
   event.reason='Tibo named '+a.day+' PT, without an exact time.'
  }else if(/\b(?:today|tonight)\b|今天|今晚/i.test(text)){
   event.closesAt=midnight(1)
  }
  if(event.closesAt<=now)break
  // Keep a credible announced time ahead of newer chatter. Explicit changes,
  // corrections, denials and completed resets terminate the old event.
  if(event.confirmedAt)return event
  if(negative||event.notBefore)return candidate||event
  candidate??=event
 }
 return candidate||fallback
}
// No names, quotes or long-lived chat trail. Resolve relative guesses at message time.
function teaWatchForecast(signal,counts,chatRows,now=Date.now()){
 const chatCounts={today:0,tomorrow:0,later:0,unsure:0},keys=Object.keys(chatCounts)
 const windows=teaWatchWindows(signal,now),week=signal.kind==='weekly'
 const allowed=k=>k==='unsure'||!windows[k][1]||windows[k][1]>Math.max(now,signal.notBefore||0)
 const seen=new Set(),starts=new Map()
 for(const row of [...(chatRows||[])].sort((a,b)=>b.at-a.at)){
  if(!row.actor||seen.has(row.actor)||typeof row.text!=='string'||!(row.at<=now&&row.at>now-1800000))continue
  if(signal.source&&row.at<Date.parse(signal.source.at))continue
  const s=row.text.toLowerCase().replace(/’/g,"'").trim()
  if(week&&/^(?:no (?:codex )?reset this week|(?:codex )?reset next week|下周重置|这周不重置)[.! ]*$/.test(s)){
   seen.add(row.actor)
   chatCounts.unsure++
   continue
  }
  if(/\?|https?:|\b(?:no|never|won't|not (?!sure)|don't|password|factory|alarm|timer)\b|不会|不是/.test(s))continue
  if(!/\bresets?\b|重置/.test(s)&&!/^(?:i (?:think|guess|bet) |maybe |probably |我猜|估计)?(?:today|tonight|tomorrow|tmrw|今天|明天|后天|今晚)[.! ]*$/.test(s))continue
  const choices=[/\b(?:today|tonight)\b|今天|今晚/,/\b(?:tomorrow|tmrw)\b|明天/,/\b(?:later this week|next week)\b|后天|下周/,/\b(?:unsure|not sure|no idea)\b|不确定/]
  const matches=keys.filter((k,i)=>choices[i].test(s))
  if(matches.length!==1)continue
  let k=matches[0]
  if(week&&(k==='unsure'||k==='later'&&!s.includes('后天')))continue
  if(k==='today'||k==='tomorrow'||s.includes('后天')){
   const date=teaWatchDate(pacificDate.format(row.at),k==='today'?0:k==='tomorrow'?1:2)
   if(!starts.has(date))starts.set(date,signals.instant(date,0))
   const start=starts.get(date)
   k=Object.keys(windows).find(key=>start>=windows[key][0]&&(!windows[key][1]||start<windows[key][1]))
  }
  seen.add(row.actor)
  if(k&&allowed(k))chatCounts[k]++
 }
 const out={estimateAt:null,estimateEnd:null,label:signal.notBefore>now&&signal.notBefore===windows.tomorrow[0]?'Tomorrow?':'No clear pick',chatCounts,basis:'none'}
 if(signal.closesAt<=now)return {...out,label:'Poll closed'}
 if(signal.inferred&&signal.confirmedAt>now)return {...out,estimateAt:signal.confirmedAt,label:'Reset estimate · Tibo’s post',basis:'context'}
 if(signal.confirmedAt>now)return {...out,estimateAt:signal.confirmedAt,label:/deadline/i.test(signal.reason)?'By Tibo’s deadline':'Tibo’s announced time',basis:'confirmed'}
 const eligible=keys.filter(allowed)
 const leaders=(values,eligible,min)=>{
  const top=Math.max(...eligible.map(k=>Number(values?.[k])||0))
  return top>=min?eligible.filter(k=>values?.[k]===top):[]
 }
 const votes=leaders(counts,eligible,1)
 const winners=votes.length===1?votes:leaders(chatCounts,votes.length?votes:eligible,2)
 if(winners.length!==1)return out
 const win=winners[0]
 out.basis=votes.length===1?'votes':'chat'
 const nextDay=now>=windows.tomorrow[0]
 out.label=week?({today:'Mon–Tue',tomorrow:'Wed–Thu',later:'Fri–Sun',unsure:'Not this week'})[win]:win==='unsure'?'Unsure':
  ({today:'Today?',tomorrow:nextDay?'Today?':'Tomorrow?',later:nextDay?'After today?':'Later?'})[win]
 if(win!=='unsure'){
  const [start,end]=windows[win]
  out.estimateAt=Math.max(start,signal.notBefore||0)
  out.estimateEnd=end
 }
 return out
}

// Reset watch service
// The prediction poll is independent from the old reset and rollout poll.
// D1 keeps a single choice per round-specific digest and durable aggregate rows.
const teaWatchKeys=['today','tomorrow','later','unsure']
const ballotSamples=new WeakMap()
// Each set of guesses gets its own round and voter digest. The Dec 30
// "Tomorrow = Reset" post names a day, never an hour.
const teaWatchTimeKeys=['noon','four']
const teaEveningKeys=['six','seven','other']
const teaEveningPost='2138509638547222619-2026-12-30'
const teaEveningRound='time67-'+teaEveningPost
const teaEveningPosted=Date.parse('2026-12-31T05:36:44.074Z')
function teaWatchTimePoll({signal,windows,now}){
 if(signal.confirmedAt||signal.approximateAt)return null
 const earlier=signal.round==='event-2138427656140116438-2026-12-30'
 if(!earlier&&signal.round!=='event-'+teaEveningPost)return null
 const day=pacificDate.format(windows.tomorrow[0])
 if(day!=='2026-12-31')return null
 // A stale feed can still point at the prior Dec 31 clue. Never reopen
 // its superseded time ballot or count a noon vote as a 6 PM vote.
 if(now>=teaEveningPosted){
  const sixAt=signals.instant(day,18*60),sevenAt=signals.instant(day,19*60)
  if(signal.closesAt<=sevenAt)return null
  return {round:teaEveningRound,sixAt,sevenAt,closesAt:sixAt}
 }
 if(!earlier)return null
 const noonAt=signals.instant(day,12*60),fourAt=signals.instant(day,16*60)
 if(signal.closesAt<=fourAt)return null
 return {round:'time-2138427656140116438-2026-12-30',noonAt,fourAt,closesAt:noonAt}
}
async function teaWatchSweep(db,now=Date.now()){
 if(!db||new Date(now).getUTCMinutes()>=2)return
 try{
  await db.prepare('DELETE FROM tt_watch_vote WHERE expires<=?').bind(now).run()
 }catch(e){if(!String(e).includes('no such table: tt_watch_vote'))throw e}
}
async function teaWatchBody(request){
 if(!request.body||Number(request.headers.get('Content-Length'))>512)return null
 const reader=request.body.getReader(),buf=new Uint8Array(512)
 try{
  let n=0
  for(;;){
   const {done,value}=await reader.read()
   if(done)break
   if(n+value.length>buf.length){await reader.cancel();return null}
   buf.set(value,n);n+=value.length
  }
  const item=JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:false}).decode(buf.subarray(0,n)))
  return item&&Object.keys(item).length===3&&typeof item.round==='string'&&item.round.length<=100&&
   (teaWatchKeys.includes(item.choice)||teaWatchTimeKeys.includes(item.choice)||teaEveningKeys.includes(item.choice))&&typeof item.id==='string'&&
   /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(item.id)?item:null
 }catch{return null}finally{reader.releaseLock()}
}
// During this event a D1 outage can still show the verified post and any
// newer public announcement. Reads only. Never queue, invent or accept votes.
const watchPublicUpdates=new WeakMap()
async function teaWatchReadOnly(env,feed){
 const at=Date.now()
 if(!dec31Active(at))return null
 const binding=env.DB||env
 const prior=watchPublicUpdates.get(binding)
 const source=await publicSample(watchPublicUpdates,binding,'updates',at,async()=>{
  const live=await upstream(0,1800)
  // A temporary source failure must not revive an already superseded hint.
  if(!live.status.ok&&prior&&prior.at<=at)return prior.promise
  return {value:{
   posts:live.posts.filter(p=>Date.parse(p.at)>dec31Posted),
   observations:list('observations' in live ? live.observations : []).filter(o=>Date.parse(o.at)>=dec31Posted)
  },until:dec31End}
 },30000)
 const now=Date.now()
 if(!dec31Active(now))return null
 const signal=teaWatchSignal({
  posts:[...source.posts,...list(feed?.posts).filter(p=>Date.parse(p.at)>dec31Posted),dec31Update],
  observations:[...source.observations,...list(feed?.observations)]
 },now)
 if(signal.kind!=='event')return {ok:true,readOnly:true,now,signal:null}
 // Older open tabs call total.toLocaleString(). Show an unknown count there,
 // while current clients hide the entire ballot when readOnly is true.
 return {ok:true,readOnly:true,now,signal,windows:teaWatchWindows(signal,now),allowed:[],
  forecast:teaWatchForecast(signal,{},[],now),counts:{},total:'—',history:[]}
}
async function teaWatchApi(request,env){
 const db=env.DB,method=request.method,origin=request.headers.get('origin')
 const h={'Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff',
  'Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Methods':'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'1200'}
 const reply=(status,body)=>new Response(status===204?null:JSON.stringify(body),{status,headers:h})
 const fail=(status,error)=>reply(status,{ok:false,error})
 if(origin!==host&&(origin!==null||method!=='GET'))return fail(403,'origin')
 h['Access-Control-Allow-Origin']=host
 if(method==='OPTIONS')return reply(204)
 if(method!=='GET'&&method!=='POST')return fail(405,'method')
 if(new URL(request.url).search)return fail(400,'query')
 const post=method==='POST'
 if(post&&!feedbackIsJSON(request))return fail(415,'json')
 const item=post?await teaWatchBody(request):null
 if(post&&!item)return fail(400,'ballot')
 let feed
 try{
  if(!db)throw Error('Storage unavailable')
  feed=JSON.parse(await read(db,'feed')||'{}')
  const now=Date.now()
  // The D1 feed may still be on the preceding reply during recovery.
  if(dec31Active(now)&&list(feed.posts).some(p=>p.id==='2138427656140116438')&&
     !feed.posts.some(p=>p.id===dec31Update.id))feed.posts.push(dec31Update)
  function poll(signal){
   const windows=teaWatchWindows(signal,now)
   // Announced polls use these four slots for early / on time / late / unsure.
   // Only the announced deadline applies, regardless of calendar windows.
   const timed=signal.questionKind==='announced'&&signal.confirmedAt>now
   const allowed=now>=signal.closesAt?[]:timed?teaWatchKeys:signal.confirmedAt!=null?[]:teaWatchKeys.filter(choice=>{
    if(choice==='unsure')return true
    const [,end]=windows[choice]
    return end==null||end>Math.max(now,signal.notBefore||0)
   })
   return {ok:true,now,signal,windows,allowed}
  }
  // Only a timing post opens voting. In a quiet room there is no ballot
  // to create, no chat to sample and no weekly vote to accept.
  const signal=teaWatchSignal(feed,now)
  if(signal.kind!=='event')return post?fail(409,'round-changed'):reply(200,{ok:true,now,signal:null})
  const primary=poll(signal),weekly=poll(teaWatchSignal({},now))
  const timePoll=teaWatchTimePoll(primary)
  const evening=timePoll?.round===teaEveningRound
  // Retire the date question for this edition, including in open older tabs.
  // Keep its real totals and the independently actionable weekly ballot.
  if(evening)primary.allowed=[]
  const timeKeys=evening?teaEveningKeys:teaWatchTimeKeys
  const rounds=[primary.signal.round,weekly.signal.round]
  if(timePoll)rounds.push(timePoll.round)
  const query=(sql,...args)=>db.prepare(sql).bind(...args)
  const statements=[]
  if(item){
   const timing=timePoll&&item.round===timePoll.round
   const target=timing?{signal:{...timePoll,kind:'time'},allowed:timeKeys}:
    item.round===weekly.signal.round?weekly:primary
   const {round,kind,closesAt}=target.signal
   if(item.round!==round||now>=closesAt||!target.allowed.includes(item.choice))return fail(409,'round-changed')
   // Reuse the fixed D1 slots only within the separate time round.
   // Map both the aggregate and the stored choice for atomic replacements.
   const choice=timing?teaWatchKeys[timeKeys.indexOf(item.choice)]:item.choice
   const voter=await seatDigest('watch:'+round+':'+item.id.toLowerCase())
   if(Date.now()>=closesAt)return fail(409,'round-changed')
   // The feed can change between reading and writing. Check its revision in
   // both statements in the same transaction, so stale choices cannot land.
   const guard="COALESCE((SELECT json_extract(v,'$.checkedAt') FROM tibo_time WHERE k='feed'),'')=?"
   const stamp=feed.checkedAt||''
   const delta=teaWatchKeys.map(key=>key+'='+key+'+excluded.'+key+
    "-COALESCE((SELECT choice='"+key+"' FROM tt_watch_vote WHERE round=excluded.round AND voter=?),0)").join(',')
   statements.push(query(`INSERT INTO tt_watch_round(round,kind,expires,touched,today,tomorrow,later,unsure)
    SELECT ?,?,?,?,?,?,?,? WHERE ${guard}
    ON CONFLICT(round) DO UPDATE SET ${delta},touched=excluded.touched,expires=excluded.expires
    RETURNING round`,round,kind,closesAt,now,...teaWatchKeys.map(k=>+(choice===k)),stamp,...teaWatchKeys.map(()=>voter)),
    query(`INSERT INTO tt_watch_vote(round,voter,choice,expires) SELECT ?,?,?,? WHERE ${guard}
     ON CONFLICT(round,voter) DO UPDATE SET choice=excluded.choice,expires=excluded.expires`,
     round,voter,choice,closesAt,stamp))
  }
  const slots=rounds.map(()=>'?').join(',')
  statements.push(query(`SELECT * FROM tt_watch_round WHERE round IN (${slots})`,...rounds),
   query(`SELECT * FROM tt_watch_round WHERE round NOT IN (${slots}) AND (kind='event' OR (kind='weekly' AND expires<=?))
    ORDER BY touched DESC,round DESC LIMIT 6`,...rounds,now))
  async function runBallot(){
   try{return await db.batch(statements)}
   catch(e){
    if(!String(e).includes('no such table: tt_watch_'))throw e
    await db.batch([
     db.prepare('CREATE TABLE IF NOT EXISTS tt_watch_round(round TEXT PRIMARY KEY,kind TEXT,expires INTEGER,touched INTEGER,today INTEGER,tomorrow INTEGER,later INTEGER,unsure INTEGER)'),
     db.prepare('CREATE INDEX IF NOT EXISTS tt_watch_recent ON tt_watch_round(touched)'),
     db.prepare('CREATE TABLE IF NOT EXISTS tt_watch_vote(round TEXT,voter TEXT,choice TEXT,expires INTEGER,PRIMARY KEY(round,voter))'),
     db.prepare('CREATE INDEX IF NOT EXISTS tt_watch_expiry ON tt_watch_vote(expires)')
    ])
    return db.batch(statements)
   }
  }
  const summarize=r=>{
   const counts=Object.fromEntries(teaWatchKeys.map(k=>[k,r[k]||0]))
   return {round:r.round,kind:r.kind,counts,total:teaWatchKeys.reduce((n,k)=>n+counts[k],0)}
  }
  // Share only aggregate tables. Recheck the feed, deadlines and chat on
  // each request. A write never uses or populates the read cache.
  const tables=rows=>({history:rows.at(-1).results.map(summarize),active:rows.at(-2).results})
  let countsByRound
  if(post){
   let rows
   try{rows=await runBallot()}finally{ballotSamples.delete(db)}
   if(!rows[0].results.length)return fail(409,'round-changed')
   countsByRound=tables(rows)
  }else{
   const key=[...rounds,feed.checkedAt,pacificDate.format(now)].join('/')
   countsByRound=await publicSample(ballotSamples,db,key,now,async()=>({
    value:tables(await runBallot()),until:Math.min(signal.closesAt,weekly.signal.closesAt)
   }))
  }
  const {history,active}=countsByRound
  // Only the public chat window, newest first. Private notes are never read.
  let chat=[]
  try{chat=(await query('SELECT actor,text,at FROM tibo_chat WHERE at>? AND at<=? ORDER BY id DESC LIMIT 40',now-1800000,now).all()).results}
  catch(e){if(!String(e).includes('no such table: tibo_chat'))throw e}
  function result(p){
   const {signal}=p
   const {counts,total}=summarize(active.find(r=>r.round===signal.round)||signal)
   const forecast=teaWatchForecast(signal,counts,signal.confirmedAt?[]:chat,now)
   return {...p,forecast,counts,total,history}
  }
  const response=result(primary)
  response.weekly=result(weekly)
  if(timePoll){
   const row=active.find(r=>r.round===timePoll.round)
   const counts=Object.fromEntries(timeKeys.map((key,i)=>[key,row?.[teaWatchKeys[i]]||0]))
   response.timePoll={...timePoll,counts,total:timeKeys.reduce((n,key)=>n+counts[key],0)}
  }
  return reply(200,response)
 }catch{
  if(!post){
   const fallback=await teaWatchReadOnly(env,feed).catch(()=>null)
   if(fallback)return reply(200,fallback)
  }
  return fail(503,'unavailable')
 }
}
