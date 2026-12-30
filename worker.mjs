// Tibo Time — Cloudflare Worker. Binding: DB (D1). Cron: */2 * * * *.
// All upstream URLs are fixed. The public API reads snapshots; cron owns updates.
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
const input = p => JSON.stringify([p.text,p.parent?.id,p.parent?.author,p.parent?.text,p.root?.id,p.root?.author,p.root?.text])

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

async function upstream(i) {
  const name=['codex-reset.com','PengZoneLab','GitHub Pages'][i]
  try {
    const res=await fetch(urls[i],{redirect:'error',signal:AbortSignal.timeout(7000),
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

// One indexed lookup per public read. Archives and both snapshots commit together.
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
  await db.batch(writes)
}

const headers={'Access-Control-Allow-Origin':host,'Access-Control-Allow-Methods':'GET, HEAD, OPTIONS',
  'Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff','Cache-Control':'no-store'}
export default {
  async scheduled(event,env) { await sync(env.DB) },
  async fetch(request,env) {
    const path=new URL(request.url).pathname
    const reply=(status,value)=>new Response(request.method==='HEAD'?null:value,{status,headers})
    if (path!=='/feed.json' && path!=='/health') return reply(404,'{"error":"Not found"}')
    if (request.method==='OPTIONS') return reply(204,null)
    if (!['GET','HEAD'].includes(request.method)) return reply(405,'{"error":"Read only"}')
    if (!env.DB) return reply(503,'{"error":"DB binding unavailable"}')
    try {
      const key=path==='/health'?'health':'feed'
      let body=await read(env.DB,key)
      if (!body) {
        await sync(env.DB)
        body=await read(env.DB,key)
      }
      return body?reply(200,body):reply(503,'{"error":"Initializing"}')
    } catch { return reply(503,'{"error":"Storage unavailable"}') }
  }
}
