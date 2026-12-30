// Run from a GitHub Actions checkout. Never mark a failed collection as fresh.
import { spawnSync } from 'node:child_process'
import { readFile, writeFile, rename, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { collect } from './ingest.mjs'
import { analyze } from './engine.mjs'

const feedPath = fileURLToPath(new URL('./feed.json', import.meta.url))
const byDate = (a, b) => Date.parse(b.at) - Date.parse(a.at)
const valid = s => [s?.relevance, s?.announced].every(n => Number.isFinite(n) && n >= 0 && n <= 1)
const key = p => JSON.stringify([p.text, p.parent?.id, p.parent?.author, p.parent?.text,
  p.root?.id, p.root?.author, p.root?.text])

async function hydrate() {
  if (!process.env.LIVE_URL) return {}
  const url = new URL(process.env.LIVE_URL)
  url.searchParams.set('check', String(Date.now()))
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) })
  if (response.status === 404) return {} // First deployment.
  if (!response.ok) throw Error('Could not retrieve previous feed: HTTP ' + response.status)
  const feed = await response.json()
  if (!Array.isArray(feed?.posts) || !feed.posts.length) throw Error('Invalid previous feed')
  return feed
}

function merge(...lists) {
  const indexed = new Map()
  for (const post of lists.flat()) {
    if (!post?.id || !Number.isFinite(Date.parse(post.at))) throw Error('Invalid feed item')
    const id = String(post.id)
    const prev = indexed.get(id)
    const merged = {...prev, ...post, id}
    if (!post.text?.trim() && prev?.text) merged.text = prev.text
    if (!post.summary && prev?.summary) merged.summary = prev.summary
    for (const field of ['parent', 'root']) {
      const ref = merged[field + 'Id']
      if (ref && merged[field]?.id && merged[field].id !== ref) delete merged[field]
    }
    // Reuse a score only if the model would see identical text and context.
    delete merged.scores
    for (const old of [post, prev]) {
      if (valid(old?.scores) && key(old) === key(merged)) {
        merged.scores = old.scores
        break
      }
    }
    delete merged.analysis
    indexed.set(id, merged)
  }
  return [...indexed.values()].sort(byDate)
}

function infer(posts) {
  const todo = posts.filter(p => p.text?.trim() && !valid(p.scores)).slice(0, 80)
  if (!todo.length) return 0
  const script = fileURLToPath(new URL('./semantic.py', import.meta.url))
  const result = spawnSync('python3', [script], {
    input: JSON.stringify(todo), encoding: 'utf8', timeout: 100000,
    maxBuffer: 2_000_000, stdio: ['pipe','pipe','inherit']
  })
  if (result.error) throw result.error
  if (result.status !== 0) throw Error('NLI failed: ' + (result.signal || result.status))
  const scores = JSON.parse(result.stdout)
  for (const p of todo) {
    if (!valid(scores[p.id])) throw Error('Invalid NLI output for ' + p.id)
    p.scores = scores[p.id]
  }
  return todo.length
}

const local = JSON.parse(await readFile(feedPath, 'utf8'))
const live = await hydrate()
const previous = merge(local.posts, live.posts ?? [])
const summaries = new Map(local.posts.filter(p=>p.summary).map(p=>[p.id,p.summary]))
for (const p of previous) if (summaries.has(p.id)) p.summary = summaries.get(p.id)
const fresh = await collect(previous)
if (!fresh.sources.some(s => s.ok)) {
  if (live.posts?.length) throw Error('No fresh source. Keeping published feed.')
  if (!previous.length) throw Error('No available feed')
  console.warn('::warning::No fresh source. Using local feed with its original timestamp.')
  process.exit(0)
}
const posts = merge(previous, fresh.posts)
if (!posts.length) throw Error('Refusing to publish an empty feed')
const observations = merge(local.observations ?? [], live.observations ?? [], fresh.observations ?? [])
let inferred = 0
try {
  inferred = infer(posts)
} catch (error) {
  console.warn('::warning::NLI unavailable. Retrying unscored posts on the next refresh.', error.message)
}
const pending = posts.filter(p => p.text?.trim() && !valid(p.scores)).length
const model = { name: 'Xenova/mobilebert-uncased-mnli', degraded: pending > 0, pending, inferred }
for (const p of posts) p.analysis = analyze(p)
const output = JSON.stringify({ updatedAt: new Date().toISOString(), sources: fresh.sources,
  observations, posts, model }, null, 2) + '\n'
// Atomic replace on the same filesystem. Errors leave the previous file intact.
const tmp = feedPath + '.' + process.pid + '.tmp'
try {
  await writeFile(tmp, output, { flag: 'wx' })
  await rename(tmp, feedPath)
} finally {
  await rm(tmp, { force: true })
}
console.log(JSON.stringify({ posts: posts.length, inferred, sources: fresh.sources }))
