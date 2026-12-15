import {timelineSort} from './timeline-sort.js'
import {applyColor,eventColor} from './colors.js'
import {datePins} from './date-pins.js'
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
  const pins=datePins(rail.querySelector('.bands'),moments,f=>jump(f.id),event)
  rail.style.minWidth=moments.length*44+'px'
  const positions=new Map(moments.map((f,i)=>[f,(i+.5)/moments.length]))
  let current=moments[0]
  function reveal(){
    const x=positions.get(current)*rail.clientWidth
    const left=viewport.scrollLeft
    if(x<left+20 || x>left+viewport.clientWidth-20)
      viewport.scrollLeft=x-viewport.clientWidth/2
  }
  function resize(){
    pins.draw(f=>positions.get(f))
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
    pins.select(feature)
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

export function timeline(host, items, selected, open, jump, sorts=[]) {
  if(selected?.moments?.length)return eventTimeline(host,selected,jump)
  function addUndated(container){
    for(const d of items.filter(item=>!item.start)){
      const button=document.createElement('button')
      button.textContent=d.title+' · Undated'
      button.onclick=()=>open(d)
      container.append(button)
    }
  }
  const spans = items.filter(d => d.start).map(d => ({
    d, from:month(d.start), to:month(d.end || d.start, true)
  }))
  if (!spans.length) {
    host.textContent = items.length ? 'Dates pending' : 'No dated items'
    if(!selected)addUndated(host)
    return
  }
  const archive = selected ? [] : items.filter(event=>!event.summary).flatMap(event=>{
    const dated=event.moments.filter(f=>f.properties.start)
    if(dated.length)return dated.map(f=>({...f,event}))
    if(!event.start)return []
    // An Item date opens the Item directly, without a synthetic passage.
    return [{event,properties:{title:event.title,start:event.start,end:event.end||event.start}}]
  })
  const fullMin = Math.floor(Math.min(...spans.map(s => s.from), ...archive.map(f=>month(f.properties.start)))/12)*12
  const fullMax = Math.floor(Math.max(...spans.map(s => s.to), ...archive.map(f=>month(f.properties.end,true)))/12)*12+11
  const min=fullMin, max=fullMax, length=max-min+1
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
  let markers
  if(archive.length){
    const pins=document.createElement('div')
    pins.className='bands moment-pins'
    bands.before(pins)
    markers=datePins(pins,archive,feature=>open(feature.event,feature.id))
  }
  function position(feature){
    const start=feature.properties.start
    if(start.length!==10)return month(start)+.5
    const when=new Date(start)
    const days=new Date(Date.UTC(when.getUTCFullYear(),when.getUTCMonth()+1,0)).getUTCDate()
    return month(start)+(when.getUTCDate()-.5)/days
  }
  function drawPins(){
    markers?.draw(feature=>(position(feature)-min)/length)
  }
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
  let sortDetail
  function drawRows(){
    bands.replaceChildren()
    for(const {d,from,to} of spans){
      const button=document.createElement('button')
      button.className='event-bar'
      applyColor(button,eventColor(d))
      const title=document.createElement('span')
      title.textContent=d.title
      const dates=document.createElement('small')
      dates.textContent=[period(d),sortDetail?.(d)].filter(Boolean).join(' · ')
      const track=document.createElement('span')
      track.className='duration'
      track.setAttribute('aria-hidden','true')
      button.append(title,dates,track)
      button.title=d.title
      button.style.setProperty('--from',percent(from))
      button.style.setProperty('--to',percent(to+1))
      button.onclick=()=>open(d)
      button.classList.toggle('selected',d===selected)
      bands.append(button)
    }
    if(!selected)addUndated(bands)
  }
  if(!selected && sorts.length){
    sortDetail=timelineSort(host,spans,sorts,()=>{
      drawRows()
      bands.scrollTop=0
      update()
    })
  }
  scale()
  drawRows()
  if(markers){
    drawPins()
    const observer=new ResizeObserver(drawPins)
    observer.observe(rail)
    range.disconnect=()=>observer.disconnect()
  }
  const active = () => spans.filter(s => s.from<=+range.value && s.to>=+range.value)
  function update() {
    rail.querySelector('i').hidden = false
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
  range.value = selected?.start ? month(selected.start) : Math.min(...spans.map(s=>s.from))
  range.oninput = update
  if (selected && !selected.start) {
    output.textContent = 'Undated'
    range.setAttribute('aria-valuetext','Dates pending')
    rail.querySelector('i').hidden = true
  } else update()
  return range
}
