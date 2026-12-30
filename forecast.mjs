import { analyze } from './engine.mjs'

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
  return /\b(?:no (?:more |new |global )?resets?|(?:won't|will not|can't) (?:be |do |ship |a |another )*reset|resets?[^.!?]{0,50}\b(?:cancelled|canceled|postponed|delayed)|(?:cancell?ed|postponed|delayed|cancelling|canceling) (?:the |today's |tomorrow's |this )*reset)\b|取消重置|重置已取消|重置推迟/i.test(s)
}

const none = (reason,post) => ({target:0, mode:'none', reason, post, sample:[]})
const ascending = (a,b) => a-b
const newest = (a,b) => Date.parse(b.at)-Date.parse(a.at)

export function forecast(feed, now = Date.now()) {
  const past = item => item && Date.parse(item.at) > 0 && Date.parse(item.at) <= now
  const posts = (feed?.posts || []).filter(past).sort(newest).map(p =>
    p.analysis ? p : {...p,analysis:analyze(p)})
  const seen = new Set(), times = new Set()
  const observations = (feed?.observations || []).filter(past).sort(newest).filter(o=>{
    const ms = Date.parse(o.at)
    if (!o.id || seen.has(o.id) || times.has(ms)) return false
    seen.add(o.id)
    times.add(ms)
    return true
  })
  const observed = Date.parse(observations[0]?.at) || 0
  const post = posts.find(p => ['forecast','confirmed'].includes(p.analysis.status) || cancelled(p))
  const announced = Date.parse(post?.at) || 0
  if (post && announced > observed) {
    const a = post.analysis
    if (cancelled(post)) return none('Tibo 已取消或推迟安排，等待新的预告。',post)
    if (a.status === 'forecast') {
      const target = Date.parse(a.target)
      if (Number.isFinite(target)) {
        const mode = ['by','around'].includes(a.timing) ? a.timing : 'at'
        const reason = {by:'原帖给出的是最晚时间，重置可能提前发生。',around:'原帖只给出了大致时间，实际重置可能提前或延后。',at:'时间来自 Tibo 的预告。是否到账请查看个人用量页。'}[mode]
        return {target,mode,reason,post,sample:[]}
      }
      if (!a.day) return none('Tibo 提到即将重置，尚未给出可确定的日期或时刻。',post)
      const hint = posts.find(p=>Date.parse(p.at)>announced && !p.isReply &&
        (p.id==='2138064766333804799' || /^(when (is|would be) a good time|any ?time now|are you ready for (a |the )?reset)[?.! ]*$/i.test(p.text||'')))
      if(hint && wall(Date.parse(hint.at)).date===a.day){
        const tomorrow=new Date(Date.parse(a.day+'T00:00:00Z')+day).toISOString().slice(0,10)
        return {target:instant(tomorrow,0)-1000,mode:'window',post:hint,prior:post,sample:[],
          reason:'Tibo 先预告次日重置，随后又问大家什么时候合适。综合两条动态，推测随时可能重置。倒计时显示预告日按美西时间还剩多久，未承诺在午夜或某个具体时刻到账。'}
      }
      // Freeze the sample at announcement time, even after the estimate passes.
      const sample = observations.filter(o => Date.parse(o.at) >= announced-60*day).slice(0,8)
      if (!sample.length) return none('Tibo 只给出日期。预告前 60 天内没有可用的重置观测记录。',post)
      const seconds = sample.map(o=>wall(Date.parse(o.at)).seconds).sort(ascending)
      const rank = Math.ceil(sample.length*0.75)
      const estimate = instant(a.day,Math.round(seconds[rank-1]/60))
      if (!estimate) return none('无法唯一确定该日期的美西时刻，等待更多信息。',post)
      return {target:estimate,mode:'day',post,sample,
        reason:'Tibo 只预告了日期。将预告前 60 天内最近 '+sample.length+' 次重置的美西观测时刻从早到晚排列，取第 '+rank+' 个（第 75 百分位），四舍五入到分钟。这个时刻仅供参考。'}
    }
  }
  const sample = observations.slice(0,8)
  if (sample.length < 2) return none('缺少明确预告，至少需要两次重置观测才能估算间隔。')
  const gaps = sample.slice(1).map((o,i)=>Date.parse(sample[i].at)-Date.parse(o.at)).sort(ascending)
  const median = (gaps[Math.floor(gaps.length/2)] + gaps[Math.floor((gaps.length-1)/2)]) / 2
  return {target:Math.max(observed,announced)+median, mode:'history',sample,
    post:announced > observed ? post : undefined,
    reason:'暂无新的时间预告。从最近一次重置确认或观测时间起，按最近 '+gaps.length+' 个重置间隔的中位数估算。历史间隔变化较大，可信度较低。'}
}
