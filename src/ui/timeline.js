import {datePins} from './date-pins.js'
import {applyColor,displayColor} from './colors.js'
import {passageDate,period,today} from '../dates.js'

// Use integer calendar months so partial dates retain their original precision.
const month=(s,end=false)=>Number(s.slice(0,4))*12+(s.length>=7?Number(s.slice(5,7))-1:end?11:0)
const monthFormat=new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'short',year:'numeric'})
const label=m=>monthFormat.format(Date.UTC(1970,m-1970*12,1))

// Vertical divider drags change the rail height but not its scale. Returns a disconnect function.
function watchWidth(element,draw){
  let lastWidth
  function update(){
    const width=element.clientWidth
    if(!width||width===lastWidth)return
    lastWidth=width
    draw(width)
  }
  const observer=new ResizeObserver(update)
  observer.observe(element)
  update()
  return ()=>observer.disconnect()
}

function timelineFrame(host,{min,max,label,scrollable=false}){
  host.innerHTML=`<div class="clock"><span>Timeline</span><output></output></div>
    <div class="rail">
      <div class="ruler"></div>
      <input type="range">
      <div class="bands item-pins"></div><i aria-hidden="true"></i>
    </div>`
  const rail=host.querySelector('.rail')
  const range=rail.querySelector('input')
  const cursor=rail.querySelector('i')
  const output=host.querySelector('output')
  range.min=min
  range.max=max
  range.setAttribute('aria-label',label)
  let heading
  if(scrollable){
    // Inside a collection, name the selected passage next to its date.
    heading=document.createElement('strong')
    heading.className='passage-title'
    host.querySelector('.clock').append(heading)
    const viewport=document.createElement('div')
    viewport.className='item-scroll'
    rail.replaceWith(viewport)
    viewport.append(rail)
  }
  function display(date,description,position,title){
    output.textContent=date
    if(heading){
      heading.textContent=title
      heading.title=title
    }
    range.setAttribute('aria-valuetext',description)
    cursor.style.left=position
  }
  return {rail,range,display,ruler:rail.querySelector('.ruler'),band:rail.querySelector('.item-pins')}
}

// Passage order keeps stops with overlapping or approximate dates independently selectable.
function passageTimeline(host,collection,jump){
  const passages=collection.passages
  const {rail,range,ruler,band,display}=timelineFrame(host,{
    min:0,max:passages.length-1,label:'Collection item',scrollable:true
  })
  const viewport=rail.parentElement
  const hasIntervals=passages.some(f=>f.properties.isInterval)
  rail.classList.toggle('has-intervals',hasIntervals)
  rail.style.setProperty('--items',passages.length)
  const indices=new Map(passages.map((feature,i)=>[feature,i]))
  const position=i=>(i+.5)/passages.length
  const dates=passages.map(passageDate)
  applyColor(band,displayColor(collection))
  const pins=passages.map((feature,i)=>{
    const pin=document.createElement('button')
    if(feature.properties.isInterval){
      pin.className='interval-pin'
      pin.append(document.createElement('span'))
    }else pin.textContent='◆'
    pin.title=dates[i]+' · '+feature.properties.title
    pin.setAttribute('aria-label',feature.properties.isInterval?'Date range: '+pin.title:pin.title)
    pin.style.left=position(i)*100+'%'
    pin.onclick=()=>jump(feature.id)
    band.append(pin)
    return pin
  })
  let current=-1
  function reveal(){
    const pin=pins[current]
    if(!pin)return
    const x=pin.offsetLeft,inset=pin.offsetWidth/2+4
    const left=viewport.scrollLeft,width=viewport.clientWidth
    if(x<left+inset || x>left+width-inset)viewport.scrollLeft=x-width/2
  }
  function resize(){
    const width=rail.clientWidth
    const spacing=width/passages.length
    rail.style.setProperty('--step',spacing+'px')
    // Measure candidate labels together before changing any positions.
    const ticks=[]
    const samples=new Map()
    function sample(text){
      if(samples.has(text))return
      const span=document.createElement('span')
      span.textContent=text
      samples.set(text,span)
    }
    passages.forEach(({properties:{start,isInterval}},i)=>{
      if(!start)return
      const short=start.length===4?start:label(month(start))
      const full=isInterval?dates[i]:short
      ticks.push({i,short,full})
      sample(short)
      sample(full)
    })
    ruler.replaceChildren(...samples.values())
    const widths=new Map()
    for(const [text,span] of samples)widths.set(text,span.offsetWidth)
    const visible=[]
    let last='',right=-Infinity
    for(const {i,short,full} of ticks){
      const text=widths.get(full)+8>spacing?short:full
      if(text===last)continue
      const size=widths.get(text)
      const left=Math.max(0,Math.min(width-size,position(i)*width-size/2))
      if(left<right+8)continue
      const tick=document.createElement('span')
      tick.textContent=text
      tick.style.left=left+'px'
      visible.push(tick)
      right=left+size
      last=text
    }
    ruler.replaceChildren(...visible)
    reveal()
  }
  function selectPassage(feature){
    const index=indices.get(feature)
    if(index===current)return
    pins[current]?.removeAttribute('aria-current')
    current=index
    range.value=index
    display(dates[index],pins[index].title,position(index)*100+'%',feature.properties.title)
    pins[index].setAttribute('aria-current','true')
    reveal()
  }
  range.oninput=()=>selectPassage(passages[+range.value])
  range.onchange=()=>jump(passages[current].id)
  const disconnect=watchWidth(viewport,resize)
  selectPassage(passages[0])
  return {selectPassage,disconnect}
}

// Draw the timeline for one Collection's passages, or for every Collection and Item.
// open(collection,item) opens a link and jump(id) selects a passage.
// Returns {selectPassage,disconnect}, or undefined when there is no rail.
export function timeline(host,{collections,selected,items,sorter,open,jump}){
  if(selected){
    if(selected.passages.length)return passageTimeline(host,selected,jump)
    host.textContent=period(selected)
    return
  }
  function addUndated(container){
    for(const d of collections.filter(item=>!item.start)){
      const button=document.createElement('button')
      button.textContent=d.title+' · Undated'
      button.onclick=()=>open(d)
      container.append(button)
    }
  }
  const spans=collections.filter(d=>d.start).map(d=>({
    d,from:month(d.start),to:month(d.end===null?today():d.end||d.start,true)
  }))
  const dated=items.filter(e=>Number.isFinite(Date.parse(e.start))).sort((a,b)=>a.start.localeCompare(b.start))
  if(!spans.length&&!dated.length){
    host.textContent=collections.length?'Collections':''
    sorter.mount(host,()=>{
      host.querySelectorAll('button').forEach(b=>b.remove())
      addUndated(host)
    })
    addUndated(host)
    return
  }
  const first=Math.min(...spans.map(s=>s.from),dated.length?month(dated[0].start):Infinity)
  const min=Math.floor(first/12)*12
  const max=Math.floor(Math.max(...spans.map(s=>s.to),dated.length?month(dated.at(-1).start):-Infinity)/12)*12+11
  const length=max-min+1
  const percent=n=>(n-min)*100/length+'%'
  const {rail,range,ruler,band,display}=timelineFrame(host,{min,max,label:'Timeline month'})
  const bands=document.createElement('div')
  bands.className='bands collection-rows'
  band.after(bands)
  const drawPins=dated.length?datePins(band,dated,open):null
  if(!drawPins)band.remove()
  // Pin positions are fractions of the rail, so they do not change with its width.
  const positions=new Map(dated.map(item=>{
    const date=new Date(item.start)
    const days=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate()
    return [item,(month(item.start)-min+(date.getUTCDate()-.5)/days)/length]
  }))
  function scale(width){
    drawPins?.(item=>positions.get(item))
    const ticks=length===12?12:length/12
    const step=Math.max(1,Math.ceil(ticks*36/width))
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
      button.className='collection-bar'
      applyColor(button,displayColor(d))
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
    const positions=new Map(collections.map((s,i)=>[s,i]))
    spans.sort((a,b)=>positions.get(a.d)-positions.get(b.d))
    drawRows()
    bands.scrollTop=0
    update()
  })
  const disconnect=watchWidth(rail,scale)
  drawRows()
  function update(){
    const current=+range.value
    const date=label(current)
    const titles=[date]
    spans.forEach(({from,to,d},i)=>{
      const active=from<=current&&to>=current
      bands.children[i].classList.toggle('current',active)
      if(active)titles.push(d.title)
    })
    display(date,titles.join(', '),percent(current+0.5))
  }
  range.value=first
  range.oninput=update
  update()
  return {disconnect}
}
