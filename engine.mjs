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
export function analyze(post,feed=undefined) {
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
