let monthIndex, lastZone

function styleCalendar() {
  if (document.getElementById('cal-style')) return
  const sheet = document.createElement('style')
  sheet.id = 'cal-style'
  sheet.textContent = `
    #calendar {display:grid;grid-template-columns:repeat(7,minmax(0,1fr));justify-items:center;align-items:center;row-gap:4px;margin:15px 0 14px;font-variant-numeric:tabular-nums}
    #calendar>span {font-size:12px;color:#897e81;line-height:26px;font-weight:500}
    #calendar>button {position:relative;border:0;border-radius:9px;background:transparent;color:#281f2d;font-family:inherit;font-size:13px;font-weight:500;line-height:1;padding:0;width:min(32px,100%);height:32px;display:grid;place-items:center;cursor:pointer}
    #calendar>button:hover {background:#f6f1eb}
    #calendar>button.seen,.legend span:first-child i {background:#ffe3d4;color:#893f29}
    #calendar>button.seen::after,.legend span:first-child i::after {content:"";position:absolute;bottom:3px;left:50%;transform:translateX(-50%);width:4px;height:4px;border-radius:50%;background:#ed704e}
    #calendar>button.today {background:#302835;color:white;font-weight:650}
    #calendar>button.forecast,.legend span:last-child i {border:2px dotted #ef7d3b;box-sizing:border-box}
    #calendar>button:focus-visible {outline:2px solid #b14c24;outline-offset:1px}
    .legend {display:flex;justify-content:center;align-items:center;gap:19px;font-size:12px;color:#776c70}
    .legend span {display:inline-flex;align-items:center;gap:6px}
    .legend i {display:inline-block;position:relative;width:14px;height:14px;border-radius:4px}
    .legend span:first-child i::after {bottom:5px}
  `
  document.head.append(sheet)
}

export function calendar(feed, prediction, zone, onSelect) {
  styleCalendar()
  const el = id => document.getElementById(id)
  const now = Date.now()
  const format = new Intl.DateTimeFormat('sv-SE', {
    timeZone: zone, year:'numeric', month:'2-digit', day:'2-digit'
  })
  const today = format.format(now)
  if (zone !== lastZone) monthIndex = undefined
  lastZone = zone
  const view = monthIndex ?? Number(today.slice(0,4)) * 12 + Number(today.slice(5,7)) - 1
  const year = Math.floor(view / 12)
  const month = view % 12
  const rerender = offset => {
    monthIndex = offset ? view + offset : undefined
    calendar(feed, prediction, zone, onSelect)
  }
  el('month').textContent = `${year} 年 ${month + 1} 月`
  el('back').onclick = () => rerender(-1)
  el('next').onclick = () => rerender(1)
  el('month').onclick = () => rerender(0)

  const seen = new Map()
  for (const o of feed.observations ?? []) {
    const at = Date.parse(o.at)
    if (!Number.isFinite(at) || at > now) continue
    const day = format.format(at)
    if (!seen.has(day)) seen.set(day, new Set())
    seen.get(day).add(o.id)
  }
  const forecast = prediction?.target > now ? format.format(prediction.target) : null
  const grid = el('calendar')
  const focused = grid.contains(document.activeElement) && document.activeElement?.dataset.day
  const cells = Array.from('日一二三四五六', letter => {
    const label = document.createElement('span')
    label.textContent = letter
    return label
  })
  const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  for (let d = 1; d <= length; d++) {
    const date = new Date(Date.UTC(year, month, d))
    const day = date.toISOString().slice(0,10)
    const ids = new Set(seen.get(day))
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = d
    button.dataset.day = day
    if (d === 1) button.style.gridColumnStart = date.getUTCDay() + 1
    const label = [day]
    if (today === day) {
      button.classList.add('today')
      button.setAttribute('aria-current', 'date')
      label.push('今天')
    }
    if (ids.size) {
      button.classList.add('seen')
      label.push('观测到重置')
    }
    if (forecast === day) {
      button.classList.add('forecast')
      label.push('预估重置')
      if (prediction.post?.id) ids.add(prediction.post.id)
    }
    button.title = label.join(' · ')
    button.setAttribute('aria-label', button.title)
    button.onclick = () => onSelect(day, [...ids])
    cells.push(button)
  }
  grid.replaceChildren(...cells)
  if (focused) cells.find(c => c.dataset.day === focused)?.focus({preventScroll:true})
}
