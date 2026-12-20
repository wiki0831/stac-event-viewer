import {datePins} from './date-pins.js'
import {applyColor,displayColor} from './colors.js'
import {passageDate,period,today} from '../dates.js'

// Use integer calendar months so partial dates retain their original precision.
const month=(s,end=false)=>Number(s.slice(0,4))*12+(s.length>=7?Number(s.slice(5,7))-1:end?11:0)
const monthFormat=new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'short',year:'numeric'})
const label=m=>monthFormat.format(Date.UTC(1970,m-1970*12,1))
// Days since 1970, so the overview keeps each date's day. A partial date covers its whole month or year.
const DAY=864e5
function day(s,end=false){
  const y=Number(s.slice(0,4)),m=s.length>=7?Number(s.slice(5,7))-1:0
  if(s.length>=10)return Date.UTC(y,m,Number(s.slice(8,10)))/DAY
  return end?Date.UTC(y,s.length>=7?m+1:12,1)/DAY-1:Date.UTC(y,m,1)/DAY
}
const dayFormat=new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'})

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
  let output=host.querySelector('output')
  range.min=min
  range.max=max
  range.setAttribute('aria-label',label)
  if(scrollable){
    // A collection's timeline is the rail alone. The ruler labels the selected passage's date,
    // and the reader already names it.
    host.querySelector('.clock').remove()
    output=null
    const viewport=document.createElement('div')
    viewport.className='item-scroll'
    rail.replaceWith(viewport)
    viewport.append(rail)
  }
  function display(date,description,position){
    if(output)output.textContent=date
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
    const {isInterval,title}=feature.properties
    const pin=document.createElement('button')
    pin.className=isInterval?'interval-pin':'point-pin'
    pin.append(document.createElement('span'))
    pin.title=dates[i]+' · '+title
    pin.setAttribute('aria-label',isInterval?'Date range: '+pin.title:pin.title)
    pin.style.left=position(i)*100+'%'
    pin.onclick=()=>jump(feature.id)
    band.append(pin)
    return pin
  })
  let current=-1,railWidth=0,widths=new Map(),labels=[],covered=[]
  // The selected passage's full date. It hides the ruler labels it overlaps.
  const selectedLabel=document.createElement('span')
  selectedLabel.className='current'
  function reveal(){
    const pin=pins[current]
    if(!pin)return
    const x=pin.offsetLeft,inset=pin.offsetWidth/2+4
    const left=viewport.scrollLeft,width=viewport.clientWidth
    if(x<left+inset || x>left+width-inset)viewport.scrollLeft=x-width/2
  }
  function place(i,text){
    const size=widths.get(text)
    const left=Math.max(0,Math.min(railWidth-size,position(i)*railWidth-size/2))
    return {left,right:left+size}
  }
  // Measure every candidate label together, once per width, before placing any.
  function resize(){
    railWidth=rail.clientWidth
    const spacing=railWidth/passages.length
    rail.style.setProperty('--step',spacing+'px')
    const ticks=[],samples=new Map()
    function sample(text){
      if(samples.has(text))return
      const span=document.createElement('span')
      span.textContent=text
      samples.set(text,span)
    }
    passages.forEach(({properties:{start,isInterval}},i)=>{
      // Every passage's full date is measured, so the selected one can always be labelled.
      sample(dates[i])
      if(!start)return
      const short=start.length===4?start:label(month(start))
      const full=isInterval?dates[i]:short
      ticks.push({i,short,full})
      sample(short)
      sample(full)
    })
    ruler.replaceChildren(...samples.values())
    widths=new Map()
    for(const [text,span] of samples)widths.set(text,span.offsetWidth)
    labels=[]
    let last='',right=-Infinity
    for(const {i,short,full} of ticks){
      const text=widths.get(full)+8>spacing?short:full
      if(text===last)continue
      const label=place(i,text)
      if(label.left<right+8)continue
      label.tick=document.createElement('span')
      label.tick.textContent=text
      label.tick.style.left=label.left+'px'
      labels.push(label)
      right=label.right
      last=text
    }
    covered=[]
    ruler.replaceChildren(...labels.map(label=>label.tick),selectedLabel)
    cancelAnimationFrame(frame)
    paint()
  }
  // Labels are in order and never overlap, so the ones the selected date covers are adjacent.
  // Uses the widths measured by resize, so selecting a passage reads no layout.
  function labelSelected(){
    for(const label of covered)label.tick.hidden=false
    covered=[]
    if(current<0||!widths.size)return
    const text=dates[current]
    const {left,right}=place(current,text)
    selectedLabel.textContent=text
    selectedLabel.style.left=left+'px'
    let low=0,high=labels.length
    while(low<high){
      const mid=(low+high)>>1
      if(labels[mid].right+8<=left)low=mid+1
      else high=mid
    }
    for(let i=low;i<labels.length&&labels[i].left<right+8;i++){
      labels[i].tick.hidden=true
      covered.push(labels[i])
    }
  }
  // The reader selects passages while it scrolls. Moving the cursor and labels needs layout,
  // so do it once per frame, reading positions before writing, instead of in the scroll handler.
  let frame=0
  function paint(){
    frame=0
    reveal()
    range.value=current
    display(dates[current],pins[current].title,position(current)*100+'%')
    labelSelected()
  }
  function selectPassage(feature){
    const index=indices.get(feature)
    if(index===current)return
    pins[current]?.removeAttribute('aria-current')
    current=index
    pins[index].setAttribute('aria-current','true')
    frame||=requestAnimationFrame(paint)
  }
  range.oninput=()=>selectPassage(passages[+range.value])
  range.onchange=()=>jump(passages[current].id)
  selectPassage(passages[0])
  const stop=watchWidth(viewport,resize)
  return {selectPassage,disconnect(){
    cancelAnimationFrame(frame)
    stop()
  }}
}

// A Collection with no Items still has a temporal extent. Draw it like a Collections view row:
// a duration tape on a whole-year scale, with its first and last month at its ends.
function extentTimeline(host,collection){
  const from=month(collection.start),to=month(collection.end===null?today():collection.end||collection.start,true)
  const min=Math.floor(from/12)*12,max=Math.floor(to/12)*12+11,length=max-min+1
  const percent=n=>n*100/length+'%'
  host.innerHTML=`<div class="item-scroll"><div class="rail extent-span">
    <div class="ruler"><span></span><span></span></div>
    <div class="duration"><span></span></div></div></div>`
  const rail=host.querySelector('.rail')
  applyColor(rail,displayColor(collection))
  rail.style.setProperty('--year',percent(12))
  rail.style.setProperty('--from',percent(from-min))
  rail.style.setProperty('--to',percent(to+1-min))
  const [first,last]=rail.querySelectorAll('.ruler span')
  first.textContent=label(from)
  first.style.left=percent(from-min)
  last.textContent=collection.end===null?'Present':label(to)
  last.style.right=percent(max-to)
}

// Draw the timeline for one Collection's passages, or for every Collection and Item.
// open(collection,item) opens a link and jump(id) selects a passage.
// Returns {selectPassage,disconnect}, or undefined when there is no rail.
export function timeline(host,{collections,selected,items,sorter,open,jump}){
  if(selected){
    if(selected.passages.length)return passageTimeline(host,selected,jump)
    if(selected.start)return extentTimeline(host,selected)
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
    d,from:day(d.start),to:day(d.end===null?today():d.end||d.start,true)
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
  const first=Math.min(...spans.map(s=>s.from),dated.length?day(dated[0].start):Infinity)
  const last=Math.max(...spans.map(s=>s.to),dated.length?day(dated.at(-1).start):-Infinity)
  // Fit up to a year of dates to whole months, so short events spread out. Longer spans use whole years.
  const start=new Date(first*DAY),end=new Date(last*DAY)
  const fy=start.getUTCFullYear(),fm=start.getUTCMonth(),ly=end.getUTCFullYear(),lm=end.getUTCMonth()
  const fit=(ly*12+lm)-(fy*12+fm)<12
  const min=Date.UTC(fy,fit?fm:0,1)/DAY
  const max=Date.UTC(ly,fit?lm+1:12,1)/DAY-1
  const length=max-min+1
  const percent=n=>(n-min)*100/length+'%'
  const ticks=[]
  for(let i=0;;i++){
    const at=Date.UTC(fy,fit?fm+i:12*i,1)/DAY
    if(at>max)break
    const m=new Date(at*DAY).getUTCMonth()
    ticks.push({at,text:fit?label(fy*12+fm+i).slice(0,i&&m?3:Infinity):String(fy+i)})
  }
  const {rail,range,ruler,band,display}=timelineFrame(host,{min,max,label:'Timeline day'})
  const bands=document.createElement('div')
  bands.className='bands collection-rows'
  band.after(bands)
  const drawPins=dated.length?datePins(band,dated,open):null
  if(!drawPins)band.remove()
  // Pin positions are fractions of the rail, so they do not change with its width.
  const positions=new Map(dated.map(item=>[item,(day(item.start)+.5-min)/length]))
  function scale(width){
    drawPins?.(item=>positions.get(item))
    // Gridlines repeat evenly, so in months they are approximate. The labels sit on the exact day.
    const step=Math.max(1,Math.ceil(ticks.length*(fit?64:36)/width))
    rail.style.setProperty('--year',100/ticks.length+'%')
    ruler.replaceChildren()
    for(let i=0;i<ticks.length;i+=step){
      const tick=document.createElement('span')
      tick.style.left=percent(ticks[i].at)
      tick.textContent=ticks[i].text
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
    const time=current*DAY
    const date=fit?dayFormat.format(time):monthFormat.format(time)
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
