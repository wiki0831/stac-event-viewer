import {applyColor,eventColor} from './colors.js'
import {momentDate,period} from './events.js'
// Use integer calendar months so partial dates retain their original precision.
const month = (s, end = false) =>
  Number(s.slice(0, 4)) * 12 + (s.length >= 7 ? Number(s.slice(5, 7)) - 1 : end ? 11 : 0)
const label = m => new Date(Date.UTC(1970, m-1970*12, 1)).toLocaleDateString('en-US', {
  timeZone:'UTC', month:'short', year:'numeric'
})

// Event order keeps stops with overlapping or approximate dates independently selectable.
function eventTimeline(host,event,jump){
  const moments=event.moments
  host.innerHTML=`<div class="clock"><span>Moments</span><output></output></div>
    <div class="moment-scroll"><div class="rail">
      <div class="ruler"></div>
      <input type="range" aria-label="Event moment" min="0" max="${moments.length-1}">
      <div class="bands moment-pins"></div><i></i>
    </div></div>`
  const viewport=host.querySelector('.moment-scroll')
  const rail=viewport.firstElementChild
  const range=rail.querySelector('input')
  const ruler=rail.querySelector('.ruler')
  const output=host.querySelector('output')
  rail.style.minWidth=moments.length*44+'px'
  const positions=new Map(moments.map((f,i)=>[f,(i+.5)/moments.length]))
  const band=rail.querySelector('.moment-pins')
  applyColor(band,eventColor(event))
  const pins=moments.map(feature=>{
    const pin=document.createElement('button')
    pin.textContent='◆'
    pin.title=momentDate(feature)+' · '+feature.properties.title
    pin.setAttribute('aria-label',pin.title)
    pin.style.left=positions.get(feature)*100+'%'
    pin.onclick=()=>jump(feature.id)
    band.append(pin)
    return pin
  })
  let current=moments[0]
  function reveal(){
    const x=positions.get(current)*rail.clientWidth
    const left=viewport.scrollLeft
    if(x<left+20 || x>left+viewport.clientWidth-20)
      viewport.scrollLeft=x-viewport.clientWidth/2
  }
  function resize(){
    ruler.replaceChildren()
    const spacing=rail.clientWidth/moments.length
    ruler.style.setProperty('--step',spacing+'px')
    let last='',right=-Infinity
    for(const feature of moments){
      const date=feature.properties.start
      if(!date)continue
      const text=date.length===4?date:label(month(date))
      if(text===last)continue
      const tick=document.createElement('span')
      tick.textContent=text
      ruler.append(tick)
      const left=Math.max(0,Math.min(rail.clientWidth-tick.offsetWidth,positions.get(feature)*rail.clientWidth-tick.offsetWidth/2))
      if(left<right+8){tick.remove();continue}
      tick.style.left=left+'px'
      right=left+tick.offsetWidth
      last=text
    }
    reveal()
  }
  range.selectMoment=feature=>{
    current=feature
    range.value=moments.indexOf(feature)
    output.textContent=momentDate(feature)
    range.setAttribute('aria-valuetext',momentDate(feature)+' · '+feature.properties.title)
    rail.style.setProperty('--cursor',positions.get(feature)*100+'%')
    pins.forEach((pin,i)=>pin.setAttribute('aria-current',String(moments[i]===feature)))
    reveal()
  }
  range.oninput=()=>range.selectMoment(moments[+range.value])
  range.onchange=()=>jump(current.id)
  const observer=new ResizeObserver(resize)
  observer.observe(viewport)
  range.disconnect=()=>observer.disconnect()
  resize()
  range.selectMoment(current)
  return range
}

export function timeline(host, stories, selected, open, jump){
  if(selected){
    if(selected.moments.length)return eventTimeline(host,selected,jump)
    host.textContent=period(selected)
    return
  }
  function addUndated(container){
    for(const d of stories.filter(item=>!item.start)){
      const button=document.createElement('button')
      button.textContent=d.title+' · Undated'
      button.onclick=()=>open(d)
      container.append(button)
    }
  }
  const spans = stories.filter(d => d.start).map(d => ({
    d, from:month(d.start), to:month(d.end === null ? new Date().toISOString().slice(0,10) : d.end || d.start, true)
  }))
  if (!spans.length) {
    host.textContent = stories.length ? 'Stories' : ''
    addUndated(host)
    return
  }
  const min=Math.floor(Math.min(...spans.map(s=>s.from))/12)*12
  const max=Math.floor(Math.max(...spans.map(s=>s.to))/12)*12+11
  const length=max-min+1
  const percent = n => (n-min)*100/length+'%'
  host.innerHTML = `<div class="clock"><span>Timeline</span><output></output></div>
    <div class="rail"><div class="ruler"></div>
    <input type="range" aria-label="Timeline month" min="${min}" max="${max}">
    <div class="bands event-rows"></div><i></i></div>`
  const rail = host.querySelector('.rail')
  const range = host.querySelector('input')
  const output = host.querySelector('output')
  const ruler = host.querySelector('.ruler')
  const bands = host.querySelector('.bands')
  function scale(){
    const ticks=length===12?12:length/12
    const step=Math.max(1,Math.ceil(ticks*36/rail.clientWidth))
    rail.style.setProperty('--year',100/ticks+'%')
    ruler.replaceChildren()
    for(let i=0;i<ticks;i+=step){
      const tick=document.createElement('span')
      tick.style.left=i*100/ticks+'%'
      tick.textContent=length===12?label(min+i).slice(0,3):min/12+i
      ruler.append(tick)
    }
  }
  function drawRows(){
    bands.replaceChildren()
    for(const {d,from,to} of spans){
      const button=document.createElement('button')
      button.className='event-bar'
      applyColor(button,eventColor(d))
      const title=document.createElement('span')
      title.textContent=d.title
      const dates=document.createElement('small')
      dates.textContent=period(d)
      const track=document.createElement('span')
      track.className='duration'
      track.setAttribute('aria-hidden','true')
      button.append(title,dates,track)
      button.title=d.title
      button.style.setProperty('--from',percent(from))
      button.style.setProperty('--to',percent(to+1))
      button.onclick=()=>open(d)
      bands.append(button)
    }
    addUndated(bands)
  }
  scale()
  drawRows()
  const observer=new ResizeObserver(scale)
  observer.observe(rail)
  range.disconnect=()=>observer.disconnect()
  const active = () => spans.filter(s => s.from<=+range.value && s.to>=+range.value)
  function update() {
    const current = +range.value
    output.textContent = label(current)
    range.setAttribute('aria-valuetext', [label(current), ...active().map(s=>s.d.title)].join(', '))
    rail.style.setProperty('--cursor',percent(current+0.5))
    activeHighlight()
  }
  function activeHighlight(){
    Array.from(bands.querySelectorAll(".event-bar")).forEach((b,i)=>{
      b.classList.toggle('current',spans[i].from<=+range.value && spans[i].to>=+range.value)
    })
  }
  range.value=Math.min(...spans.map(s=>s.from))
  range.oninput=update
  update()
  return range
}
