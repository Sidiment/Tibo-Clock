// Editorial readings of ambiguous posts. Times refer to the target, not delivery.
const curated = new Map([
  ['2125299248782778588', ['promo','banked','Business 用户可获备用重置，符合条件的 Fast 模式优惠持续至 2026 年 12 月 31 日。']],
  ['2138064766333804799', ['reset','discussion','结合前一天“明天再重置”的预告，这句提问暗示随时可能重置。Tibo 还没给出确切时间。']],
  ['2138024890246799435', ['other','other','回复书架索引的例子，谈到购物场景。']],
  ['2137980066672112019', ['event','other','向用户征集新一年的产品改进建议。']],
  ['2137718503365054966', ['other','other','解释分词、重试和工具调用如何影响完成任务的实际成本。']],
  ['2137716780995125550', ['other','other','回应模型价格比较，话题是任务效率。']],
  ['2137714741552595054', ['reset','forecast','在前一次重置的讨论中明确说明天还会重置。按美西日期是 12 月 29 日，未给具体时刻。',{day:'2026-12-29'}]],
  ['2137685978311720999', ['reset','forecast','预告美西 12 月 28 日下午 4 点前重置。',{target:'2026-12-29T00:00:00.000Z',timing:'by'}]],
  ['2137338978378641753', ['reset','discussion','提到下午 4 点按下按钮和 10 至 15 分钟的延迟，没有明说按了什么。']],
  ['2137032230476333092', ['other','other','讨论假期 GPU 负载，未提重置。']],
  ['2136996318010884315', ['other','other','调侃对方的用户名，未发布新的额度消息。']],
  ['2136995950824673692', ['reset','forecast','确认此前 Plus 延迟已解决，并预告次日下午 4 点前再次重置。',{target:'2026-12-28T00:00:00.000Z',timing:'by'}]],
  ['2136713824992731588', ['reset','discussion','提出连续几天重置的想法，未给出逐日安排。']],
  ['2136595292728484104', ['reset','forecast','预告第二轮节日重置，美西 12 月 26 日下午 4 点前。',{target:'2026-12-27T00:00:00.000Z',timing:'by'}]],
  ['2136547424890200433', ['reset','forecast','预告美西 12 月 25 日下午 1 点前重置。',{target:'2026-12-25T21:00:00.000Z',timing:'by'}]],
  ['2135894450614550969', ['other','other','发布音效生成功能，重置按钮只是演示例子。']],
  ['2134413765903069224', ['reset','discussion','提到恢复至 100%，没有明确说明适用范围。']],
  ['2134162240869916889', ['reset','forecast','预告次日下午 4 点前重置。',{target:'2026-12-20T00:00:00.000Z',timing:'by'}]]
])
const LA = 'America/Los_Angeles'
const format = new Intl.DateTimeFormat('en-CA',{timeZone:LA,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
function local(ms) {
  const p = Object.fromEntries(format.formatToParts(ms).map(t=>[t.type,t.value]))
  return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute
}
function clock(s, at) {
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
export function analyze(post) {
  const fixed = curated.get(String(post.id))
  if (fixed) return result(...fixed)
  const own = (post.text || '').replace(/https?:\/\/\S+|@\w+/g,' ').replace(/’/g,"'").replace(/\s+/g,' ').trim()
  const s = own || post.summary || ''
  const context = [post.parent?.text,post.root?.text].filter(Boolean).join(' ')
  const thread = reset.test(context) && !/password|factory reset/i.test(context)
  const hints = post.scores || {}
  const topic = hints.relevance >= .82 && (hints.announced >= .65 || quota.test(s) || !!post.isReply)
  const discussion = reason => result('reset','discussion',reason)
  const unrelated = /\b(password|factory|device|git|computer|router|browser|clock|timer|account settings|game|button sound)\b/i.test(s) && !quota.test(s)
  if (reset.test(s) && !unrelated) {
    if (!own || /^RT\b/i.test(own)) return discussion('仅见摘要或转发，无法据此确认新安排。')
    if (/\b(cancel(?:led|ed|ling|ing)?|called off|postponed?|delayed|scratch that|nevermind|never mind|won't happen|won't be|no longer|not happening|no reset|false alarm|just kidding|joking|kidding|jk)\b/i.test(own))
      return discussion('原文提到取消、延期或保留意见，暂不据此安排倒计时。')
    if (/\b(banked|bank|manual|redeem|claim|save for later)\b/i.test(s)) {
      if (/\b(deposited|added|available|granted|credited|can now|sent|gave|giving|landed)\b/i.test(s) && !/\b(not|no|if|might|maybe)\b|\?/i.test(s))
        return result('reset','banked','提及可自行使用的重置机会，请到账户中核对。')
      return discussion('讨论储备或手动重置，不能判定自动重置时间。')
    }
    const claim = own.split(/(?<=[.!?])\s+/).filter(line=>reset.test(line) &&
      !/\?|\b(no|not|never|without|won't|don't|didn't|can't|isn't|haven't|hasn't|aren't|if|unless|wish|hope|maybe|might|could|should we|how about|would|rumou?r|unlikely|cancelled|canceled|delayed|yesterday|last week|last night)\b|["“”]/i.test(line))
    for (const line of claim) {
      if (/\b(?:(?:i|we)(?:'ll| will| are going to|'re going to) (?:\w+ ){0,3}(?:a |another )?reset|(?:usage |rate )?limits? will (?:be )?reset|reset (?:is |will be )?(?:lands?|landing|coming|scheduled|happening|will land|will happen|will go live|going out|goes live)|(?:^|another |next |a )reset (?:tomorrow|today|tonight|by|at|before|around))\b/i.test(line)) {
        const when = clock(line,post.at)
        return result('reset','forecast',when.target ? '原文明确预告重置时间，到账情况仍需核对。' :
          when.day ? '原文预告了重置日期，具体时刻待确认。' : '原文明确预告重置，尚无可确定的时间。',when)
      }
    }
    if (claim.some(line=>/\b(?:(?:we|i)(?: have|'ve| just| have just) reset|(?:limits?|usage) (?:have |has |were |was |now |just )(?:now |just )?(?:been )?reset|reset (?:has |is |just )?(?:landed|done|completed|live|rolled out|finished|went out))\b/i.test(line)))
      return result('reset','confirmed','Tibo 表示已重置，个人到账情况以用量页为准。')
    return discussion('提到了重置，但未确认新的重置安排。')
  }
  if (/\b(promo\w*|discount\w*|giveaway|coupon\w*|free (month|trial|credits?)|gift(?:ing|ed)?|\d+[x×] (?:usage|limits?)|double (?:usage|limits?))\b|\d+% off|优惠|促销|赠送/i.test(s))
    return result('promo','other','涉及订阅优惠或用量变化，适用条件详见原帖。')
  if (/\b(hackathon|meetup|livestream|webinar|devday|workshop|challenge|contest|join us|register|ama|event)\b|活动|报名/i.test(s))
    return result('event','other','涉及活动安排或参与方式，请核对原帖。')
  if (!unrelated && thread) return discussion('上文提及重置，Tibo 本条回复未明确宣布安排。')
  if (!unrelated && topic) return discussion('模型判断话题可能涉及用量重置，原文未给出明确承诺。')
  return result('other','other','未发现明确的重置、优惠或活动信息。')
}
