import {datePins} from './date-pins.js'
import {applyColor,eventColor} from './colors.js'
import {eventDate,period} from './events.js'
// Use integer calendar months so partial dates retain their original precision.
const month = (s, end = false) =>
  Number(s.slice(0, 4)) * 12 + (s.length >= 7 ? Number(s.slice(5, 7)) - 1 : end ? 11 : 0)
const label = m => new Date(Date.UTC(1970, m-1970*12, 1)).toLocaleDateString('en-US', {
  timeZone:'UTC', month:'short', year:'numeric'
})

function timelineFrame(host,{min,max,label,scrollable=false}){
  host.innerHTML=`<div class="clock"><span>Timeline</span><output></output></div>
    <div class="rail">
      <div class="ruler"></div>
      <input type="range">
      <div class="bands event-pins"></div><i aria-hidden="true"></i>
    </div>`
  const rail=host.querySelector('.rail')
  const range=rail.querySelector('input')
  range.min=min
  range.max=max
  range.setAttribute('aria-label',label)
  if(scrollable){
    const viewport=document.createElement('div')
    viewport.className='event-scroll'
    rail.replaceWith(viewport)
    viewport.append(rail)
  }
  function display(date,description,position){
    output.textContent=date
    range.setAttribute('aria-valuetext',description)
    rail.style.setProperty('--cursor',position)
  }
  const output=host.querySelector('output')
  return {rail,range,display,ruler:rail.querySelector('.ruler'),band:rail.querySelector('.event-pins')}
}

// Event order keeps stops with overlapping or approximate dates independently selectable.
function eventTimeline(host,story,jump){
  const events=story.events
  const {rail,range,ruler,band,display}=timelineFrame(host,{
    min:0,max:events.length-1,label:'Collection item',scrollable:true
  })
  const viewport=rail.parentElement
  const hasIntervals=events.some(f=>f.properties.isInterval)
  rail.style.minWidth=events.length*(hasIntervals?76:44)+'px'
  const positions=new Map(events.map((f,i)=>[f,(i+.5)/events.length]))
  applyColor(band,eventColor(story))
  const pins=events.map(feature=>{
    const pin=document.createElement('button')
    if(feature.properties.isInterval){
      pin.className='interval-pin'
      pin.append(document.createElement('span'))
    }else pin.textContent='◆'
    pin.title=eventDate(feature)+' · '+feature.properties.title
    pin.setAttribute('aria-label',feature.properties.isInterval?'Date range: '+pin.title:pin.title)
    pin.style.left=positions.get(feature)*100+'%'
    pin.onclick=()=>jump(feature.id)
    band.append(pin)
    return pin
  })
  let current=events[0]
  function reveal(){
    const x=positions.get(current)*rail.clientWidth
    const left=viewport.scrollLeft
    const inset=current.properties.isInterval?36:20
    if(x<left+inset || x>left+viewport.clientWidth-inset)
      viewport.scrollLeft=x-viewport.clientWidth/2
  }
  function resize(){
    ruler.replaceChildren()
    const spacing=rail.clientWidth/events.length
    rail.style.setProperty('--step',spacing+'px')
    let last='',right=-Infinity
    for(const feature of events){
      const date=feature.properties.start
      if(!date)continue
      const short=date.length===4?date:label(month(date))
      const tick=document.createElement('span')
      tick.textContent=feature.properties.isInterval?eventDate(feature):short
      ruler.append(tick)
      if(tick.offsetWidth+8>spacing)tick.textContent=short
      if(tick.textContent===last){tick.remove();continue}
      const left=Math.max(0,Math.min(rail.clientWidth-tick.offsetWidth,positions.get(feature)*rail.clientWidth-tick.offsetWidth/2))
      if(left<right+8){tick.remove();continue}
      tick.style.left=left+'px'
      right=left+tick.offsetWidth
      last=tick.textContent
    }
    reveal()
  }
  range.selectEvent=feature=>{
    current=feature
    range.value=events.indexOf(feature)
    const date=eventDate(feature)
    display(date,date+' · '+feature.properties.title,positions.get(feature)*100+'%')
    pins.forEach((pin,i)=>pin.setAttribute('aria-current',String(events[i]===feature)))
    reveal()
  }
  range.oninput=()=>range.selectEvent(events[+range.value])
  range.onchange=()=>jump(current.id)
  const observer=new ResizeObserver(resize)
  observer.observe(viewport)
  range.disconnect=()=>observer.disconnect()
  resize()
  range.selectEvent(current)
  return range
}

export function timeline(host, stories, selected, open, jump, events, sorter){
  if(selected){
    if(selected.events.length)return eventTimeline(host,selected,jump)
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
  const dated=events.filter(e=>Number.isFinite(Date.parse(e.start))).sort((a,b)=>a.start.localeCompare(b.start))
  if (!spans.length&&!dated.length) {
    host.textContent = stories.length ? 'Collections' : ''
    sorter.mount(host,()=>{
      host.querySelectorAll('button').forEach(b=>b.remove())
      addUndated(host)
    })
    addUndated(host)
    return
  }
  const months=dated.map(e=>month(e.start))
  const first=Math.min(...spans.map(s=>s.from),...months)
  const min=Math.floor(first/12)*12
  const max=Math.floor(Math.max(...spans.map(s=>s.to),...months)/12)*12+11
  const length=max-min+1
  const percent = n => (n-min)*100/length+'%'
  const {rail,range,ruler,band,display}=timelineFrame(host,{min,max,label:'Timeline month'})
  const bands=document.createElement('div')
  bands.className='bands event-rows'
  band.after(bands)
  const drawPins=dated.length?datePins(band,dated,open):null
  if(!drawPins)band.remove()
  function scale(){
    drawPins?.(event=>{
      const date=new Date(event.start)
      const days=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate()
      return (month(event.start)-min+(date.getUTCDate()-.5)/days)/length
    })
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
      dates.textContent=[period(d),sorter.detail(d)].filter(Boolean).join(' · ')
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
  sorter.mount(host.querySelector('.clock'),()=>{
    const positions=new Map(stories.map((s,i)=>[s,i]))
    spans.sort((a,b)=>positions.get(a.d)-positions.get(b.d))
    drawRows()
    bands.scrollTop=0
    update()
  })
  scale()
  drawRows()
  const observer=new ResizeObserver(scale)
  observer.observe(rail)
  range.disconnect=()=>observer.disconnect()
  const active = () => spans.filter(s => s.from<=+range.value && s.to>=+range.value)
  function update() {
    const current = +range.value
    const date=label(current)
    display(date,[date,...active().map(s=>s.d.title)].join(', '),percent(current+0.5))
    activeHighlight()
  }
  function activeHighlight(){
    Array.from(bands.querySelectorAll(".event-bar")).forEach((b,i)=>{
      b.classList.toggle('current',spans[i].from<=+range.value && spans[i].to>=+range.value)
    })
  }
  range.value=first
  range.oninput=update
  update()
  return range
}
