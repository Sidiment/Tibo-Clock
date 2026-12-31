import { analyze } from './engine.mjs?v=7'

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

export function forecast(feed, now = Date.now()) {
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
