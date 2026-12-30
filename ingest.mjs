// Node 24 / browsers. Treat public archives as fallbacks, never as verified decisions.
const ACCOUNT = 'thsottiaux'
const ARCHIVE = 'https://raw.githubusercontent.com/PengZoneLab/thsottiaux-Tibo-x-monitor/master/'
const FX = 'https://api.fxtwitter.com/2'
const DAY = 86400000
const clean = s => typeof s === 'string' ? s.replace(/\0/g, '').trim().slice(0, 25000) : ''
const handle = s => /^@?\w{1,15}$/.test(clean(s)) ? clean(s).replace(/^@/, '') : ''
const idOf = s => typeof s === 'string' && /^[1-9]\d{14,18}$/.test(s) ? s : ''
const array = v => Array.isArray(v) ? v : []
const iso = t => Number.isFinite(t) && t > 0 && t <= Date.now() + 60_000 ? new Date(t).toISOString() : null
const at = id => idOf(id) && iso(Number(BigInt(id) >> 22n) + 1288834974657)
const isTibo = s => handle(s).toLowerCase() === ACCOUNT
const urlParts = url => clean(url).match(/^https:\/\/(?:www\.)?(?:x|twitter)\.com\/(\w{1,15})\/status\/(\d{15,19})(?:[/?#].*)?$/i)
const priority = ['PengZoneLab', 'codex-reset.com', 'FxEmbed', 'X API']

async function get(url, token, plain = false) {
  const headers = typeof window === 'undefined' ? {'User-Agent':'Tibo-Clock/1.0 (+https://github.com/Sidiment/Tibo-Clock)'} : {}
  if (token) headers.Authorization = 'Bearer ' + token
  const r = await fetch(url, {headers, redirect:'error', credentials:'omit', cache:'no-store', signal:AbortSignal.timeout(9500)})
  if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), {status:r.status})
  const body = await r.text()
  if (body.length > 6_000_000) throw new Error('Large response')
  return plain ? body : JSON.parse(body)
}

function context(id, author, text) {
  if (idOf(id) && handle(author) && clean(text)) return {id, author:handle(author), text:clean(text)}
}

function post(id, text, source, meta = {}) {
  if (!at(id) || !clean(text)) return null
  const p = {id, at:at(id), text:clean(text), source}
  if (meta.isReply || meta.parentId || meta.parent) p.isReply = true
  else if (meta.isReply === false) p.isReply = false
  if (handle(meta.replyTo)) p.replyTo = handle(meta.replyTo)
  for (const field of ['parent','root']) {
    const key = field + 'Id'
    const ref = idOf(meta[key]) || idOf(meta[field]?.id)
    if (ref && BigInt(ref) < BigInt(id)) {
      p[key] = ref
      if (meta[field]?.id === ref) p[field] = meta[field]
    }
  }
  for (const key of ['kind','lane']) if (/^[a-z_]{1,40}$/i.test(clean(meta[key]))) p[key] = meta[key]
  return p
}

async function radar() {
  const data = await get('https://codex-reset.com/api/feed')
  if (!isTibo(data?.profile?.handle)) throw new Error('Unexpected profile')
  const list = [...array(data.tweets), ...array(data.radar_context),
    ...array(data.events).filter(e => e?.source === 'live' && e.text)]
  const posts = list.map(t => {
    const link = urlParts(t?.url)
    // Exclude editorial summaries, account observations, and non-Tibo posts.
    if (!link || !isTibo(link[1]) || link[2] !== t.id) return null
    return post(t.id, t.text, 'codex-reset.com', {
      isReply:t.is_reply, replyTo:t.replying_to, parentId:t.in_reply_to_tweet_id,
      rootId:t.conversation_id, kind:t.kind, lane:t.tibo_lane
    })
  }).filter(Boolean)
  // Independent observations are not posts, and the observer's timestamp
  // describes their own account. Keep both evidence streams separate.
  const observed = new Map()
  for (const e of array(data.events)) {
    if (e?.scope !== 'global' || e.type !== 'reset' || e.observation_result !== 'reset_observed') continue
    const link = urlParts(e.url)
    if (!link || !isTibo(link[1]) || !at(link[2]) || (e.id && e.id !== link[2])) continue
    const stamp = clean(e.observed_at)
    const timestamp = iso(Date.parse(stamp))
    if (timestamp && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(stamp) &&
        new Date(stamp.slice(0,10)).toISOString().slice(0,10) === stamp.slice(0,10) &&
        Date.parse(stamp) <= Date.now()) {
      observed.set(link[2], {id:link[2], at:timestamp})
    }
  }
  const observations = [...observed.values()].sort((a,b) => b.at.localeCompare(a.at))
  return {posts, observations, at:iso(Date.parse(data.fetched_at)), stale:data.stale === true}
}

function readMarkdown(doc) {
  // Only parse labeled entries, not search results, summaries, or scan history.
  const blocks = doc.replace(/\r/g,'').split(/^[ \t]*(?:[-*] )?\*\*Time:?\*\*:?\s*/gm).slice(1)
  const posts = []
  for (const block of blocks) {
    const fields = Object.create(null)
    for (const m of block.matchAll(/^[ \t]*(?:[-*] )?\*\*(Content|His words|Original post|Link|Original link):?\*\*:?[ \t]*([\s\S]*?)(?=\n[ \t]*(?:[-*] )?\*\*|\n#|(?![\s\S]))/gmi)) {
      fields[m[1].toLowerCase()] ??= m[2].trim()
    }
    const link = value => urlParts(value?.match(/https:\/\/(?:x|twitter)\.com\/\w+\/status\/\d+/i)?.[0])
    const own = link(fields.link)
    if (!own || !isTibo(own[1])) continue
    const other = link(fields['original link'])
    const quoted = fields['original post']?.match(/^@(\w{1,15})\s*[-—–:]\s*([\s\S]+)/)
    const parent = other && other[1].toLowerCase() === quoted?.[1].toLowerCase()
      ? context(other[2], other[1], quoted[2]) : undefined
    const entry = post(own[2], fields.content || fields['his words'], 'PengZoneLab', {
      isReply:!!fields['his words'] || !!fields['original post'], replyTo:other?.[1] || quoted?.[1],
      parentId:other?.[2], parent
    })
    if (entry) posts.push(entry)
  }
  return posts
}

async function archive(latestOnly = false) {
  const days = [0,1].map(n => new Date(Date.now() + 8*3600000 - DAY*n).toISOString().slice(0,10))
  const paths = latestOnly ? ['latest.md'] : ['latest.md', ...days.map(d => 'logs/' + d + '.md')]
  const docs = await Promise.all(paths.map(path => get(ARCHIVE + path, null, true).catch(() => '')))
  const scan = docs[0].match(/Scan time\D{0,16}(\d{4}-\d\d-\d\d) (\d\d:\d\d) Beijing/i)
  const at = scan ? iso(Date.parse(scan[1]+'T'+scan[2]+':00+08:00')) : null
  return {posts:docs.flatMap(readMarkdown), at, stale:!at || Date.now() - Date.parse(at) > 4*3600000}
}

function fxPost(t) {
  if (!isTibo(t?.author?.screen_name)) return null
  const reply = t.replying_to
  const quote = t.quote
  return post(t.id, t.text, 'FxEmbed', {
    isReply:!!reply?.status, replyTo:reply?.screen_name, parentId:reply?.status, rootId:t.conversation_id,
    root:!reply && quote ? context(quote.id, quote.author?.screen_name, quote.text) : undefined
  })
}

async function fx() {
  const data = await get(FX + '/profile/' + ACCOUNT + '/statuses?count=50&with_replies=1')
  const posts = array(data?.results).map(fxPost).filter(Boolean)
  return {posts, at:null}
}

async function official(previous, token) {
  const api = 'https://api.x.com/2/users/'
  const account = (await get(api + 'by/username/' + ACCOUNT, token)).data
  if (!isTibo(account?.username) || !/^\d{1,20}$/.test(account?.id)) throw new Error('Unexpected profile')
  const latest = previous.filter(p => p?.source === 'X API' && at(p.id)).map(p => p.id).sort((a,b)=>Number(BigInt(b)-BigInt(a)))[0]
  const load = async modern => {
    const noun = modern ? 'post' : 'tweet'
    const params = new URLSearchParams({
      max_results:'100',
      [noun+'.fields']:'created_at,conversation_id,author_id,in_reply_to_user_id,referenced_'+noun+'s,note_'+noun,
      expansions:modern ? 'author_id,in_reply_to_user_id,referenced_posts' : 'author_id,in_reply_to_user_id,referenced_tweets.id,referenced_tweets.id.author_id',
      'user.fields':'username'
    })
    if (latest) params.set('since_id',latest)
    return get(api + account.id + '/tweets?' + params, token)
  }
  // X deployments may use either post.fields or the original tweet.fields.
  const data = await load(false).catch(e => { if (e.status === 400) return load(true); throw e })
  const users = new Map(array(data.includes?.users).map(u => [u.id,u.username]))
  users.set(account.id,ACCOUNT)
  const textOf = t => t.note_post?.text || t.note_tweet?.text || t.text
  const refs = new Map(array(data.includes?.posts || data.includes?.tweets).map(t =>
    [t.id, context(t.id,users.get(t.author_id),textOf(t))]))
  const posts = array(data.data).filter(t => t.author_id === account.id).map(t => {
    const links = array(t.referenced_posts || t.referenced_tweets)
    const reply = links.find(r => r.type === 'replied_to')
    const quote = links.find(r => r.type === 'quoted')
    const rootId = reply ? t.conversation_id : quote?.id
    return post(t.id, textOf(t), 'X API', {
      isReply:!!reply, parentId:reply?.id, replyTo:users.get(t.in_reply_to_user_id),
      parent:refs.get(reply?.id), rootId, root:refs.get(rootId)
    })
  }).filter(Boolean)
  return {posts, at:new Date().toISOString(), empty:data.meta?.result_count === 0}
}

function combine(a, b) {
  if (!a) return b
  const [first, last] = priority.indexOf(a.source) > priority.indexOf(b.source) ? [b,a] : [a,b]
  const merged = {...first, ...last}
  for (const field of ['parent','root']) {
    const id = merged[field+'Id']
    if (id && merged[field]?.id && merged[field].id !== id) delete merged[field]
  }
  return merged
}

// Resolve conversation IDs in a bounded pass. A missing reply is never invented.
async function enrich(posts, previous, localOnly) {
  // A short radar_context item usually has no metadata indicating whether
  // it's a reply. Try the individual permalink before treating it as isolated.
  const unknown = localOnly ? [] : posts.filter(p => p.isReply === undefined && !p.parent && !p.root &&
    p.source === 'codex-reset.com' && Date.now() - Date.parse(p.at) < DAY).slice(0,2)
  await Promise.allSettled(unknown.map(async p => {
    const item = fxPost((await get(FX+'/status/'+p.id)).status)
    if (item?.id === p.id) Object.assign(p,item)
  }))
  const known = new Map()
  for (const p of [...previous,...posts]) {
    if (!p) continue
    for (const item of [p.parent,p.root]) if (item?.id && item?.text) known.set(item.id,item)
    if (p.text) known.set(p.id,context(p.id,ACCOUNT,p.text))
  }
  const pending = new Set()
  for (const p of posts) {
    for (const key of ['parentId','rootId']) {
      const id = p[key]
      if (!localOnly && id && !known.has(id) && Date.now() - Date.parse(p.at) < 3*DAY && pending.size < 8 - unknown.length) pending.add(id)
    }
  }
  const ids = [...pending]
  for (let i=0; i<ids.length; i+=4) {
    const limited = await Promise.all(ids.slice(i,i+4).map(async id => {
      try {
        const data = await get(FX+'/status/'+id)
        const t = data?.status
        if (t?.id === id) known.set(id,context(id,t.author?.screen_name,t.text))
      } catch (e) { return e.status === 429 || e.name === 'TimeoutError' }
    }))
    if (limited.some(Boolean)) break
  }
  for (const p of posts) {
    const parent = known.get(p.parentId)
    if (parent && (!p.replyTo || parent.author?.toLowerCase() === p.replyTo.toLowerCase())) {
      p.parent = parent
      p.replyTo = parent.author
    }
    if (p.rootId !== p.parentId && known.has(p.rootId)) p.root = known.get(p.rootId)
    if (p.root?.id && p.root.id === p.parent?.id) delete p.root
  }
}

export async function collect(previous = [], latestOnly = false) {
  const jobs = [['codex-reset.com',radar], ['PengZoneLab',() => archive(latestOnly)]]
  if (!latestOnly) {
    jobs.push(['FxEmbed',fx])
    const token = typeof process === 'undefined' ? null : process.env?.X_BEARER_TOKEN
    if (token) jobs.push(['X API',() => official(previous,token)])
  }
  const records = await Promise.allSettled(jobs.map(([,read]) => read()))
  const incoming = new Map()
  const sources = records.map((result,i) => {
    const {posts=[],at=null,stale=false,empty=false} = result.value || {}
    for (const p of posts) incoming.set(p.id,combine(incoming.get(p.id),p))
    const count = new Set(posts.map(p => p.id)).size
    return {name:jobs[i][0], ok:!stale && (count > 0 || empty), at, count}
  })
  const prior = new Map(previous.filter(Boolean).map(p => [p.id,p]))
  const posts = [...incoming.values()].sort((a,b) => b.at.localeCompare(a.at)).slice(0,120)
  for (const p of posts) {
    const old = prior.get(p.id)
    if (!old) continue
    if (old.text && priority.indexOf(old.source) > priority.indexOf(p.source)) {
      p.text = old.text
      p.source = old.source
    }
    for (const field of ['parent','root']) {
      const key = field + 'Id'
      const id = idOf(old[key]) || idOf(old[field]?.id)
      if (!p[key] && id) p[key] = id
      if (old[field]?.text && (!id || p[key] === id)) p[field] = old[field]
    }
    if (old.isReply || p.parentId) p.isReply = true
    else if (old.isReply === false) p.isReply ??= false
    if (!p.replyTo && handle(old.replyTo)) p.replyTo = handle(old.replyTo)
  }
  await enrich(posts,previous,latestOnly)
  return {posts, sources, observations:records[0].value?.observations || []}
}
