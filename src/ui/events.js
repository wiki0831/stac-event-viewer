// Reuse formatters for the three date precisions used by the catalog.
const formatter=options=>new Intl.DateTimeFormat('en-US',{timeZone:'UTC',year:'numeric',...options})
const year=formatter({}),month=formatter({month:'short'}),day=formatter({month:'short',day:'numeric'})
function date(value){
  if(!value)return ''
  const format=value.length===10?day:value.length>4?month:year
  const time=Date.parse(value.slice(0,10))
  return Number.isFinite(time)?format.format(time):''
}
export function period({start,end,events}){
  if(!start)return 'Dates pending'
  // Preserve the precision of a matching event when coverage spans a full month.
  const first=events?.[0]?.properties,last=events?.at(-1)?.properties
  const label=(day,partial)=>date(partial && day?.startsWith(partial)?partial:day)
  const from=label(start,first?.start),to=label(end,last?.end||last?.start)
  if(end===null)return from+' – Present'
  return to && to!==from?from+' – '+to:from
}

export function eventsFor(events){
  return events.map(({id,title,geometry=null,...time})=>{
    const from=time.start_datetime||time.datetime,to=time.end_datetime||time.datetime
    const startTime=Date.parse(from),endTime=Date.parse(to)
    if(!(startTime<=endTime))return {type:'Feature',id,geometry,properties:{title}}
    let start=from.slice(0,10),end=to.slice(0,10)
    // Display whole calendar intervals without implying exact days.
    if(from.endsWith('-01T00:00:00Z') && new Date(endTime+1000).toISOString().endsWith('-01T00:00:00.000Z')){
      const length=start.endsWith('-01-01') && end.endsWith('-12-31')?4:7
      start=start.slice(0,length)
      end=end.slice(0,length)
    }
    const isInterval=endTime>startTime
    return {type:'Feature',id,geometry,properties:{title,start,end,isInterval}}
  })
}

export function eventDate({properties:p}){
  if(!p.start)return 'Undated'
  const start=date(p.start),end=date(p.end)
  if(end!==start && p.start.length===7 && p.end.length===7 &&
     p.start.slice(0,4)===p.end.slice(0,4))return start.slice(0,3)+'–'+end
  return end===start?start:start+' – '+end
}

// Scroll tracking runs on every frame, so look up the fixed page elements once.
let header,panel,detail
function readerInset(){
  header??=document.querySelector('header')
  panel??=document.querySelector('#panel')
  return header.offsetHeight+panel.offsetHeight
}
export function scrollToPassage(element){
  window.scrollBy(0,element.getBoundingClientRect().top-readerInset()-24)
}

// Keep reading order independent of event chronology.
export function reader(article,eventsById,activate,showCollection){
  const anchors=Array.from(article.querySelectorAll('[data-event]'))
  const anchorsById=new Map(anchors.map(anchor=>[anchor.dataset.event,anchor]))
  let current, jumpY, target
  // Lazy photos above a deep link can expand after the initial scroll.
  // Keep the target aligned only while the reader stays at that scroll position.
  const layout=new ResizeObserver(()=>{
    if(jumpY===undefined||scrollY!==jumpY||!article.isConnected)return
    scrollToPassage(target)
    jumpY=scrollY
  })
  function release(){
    jumpY=undefined
    layout.disconnect()
  }
  function select(anchor,explicit=false){
    if(!anchor || (anchor===current && !explicit))return
    current?.removeAttribute('aria-current')
    current=anchor
    current.setAttribute('aria-current','true')
    const feature=eventsById.get(anchor.dataset.event)
    activate(feature,explicit)
  }
  function jump(id){
    const anchor=anchorsById.get(id)
    if(!anchor)return
    select(anchor,true)
    align(anchor)
  }
  function jumpPhoto(id){
    const photo=Array.from(article.querySelectorAll('[data-photo]')).find(el=>el.dataset.photo===id)
    if(!photo)return
    const preceding=anchors.filter(a=>a.compareDocumentPosition(photo)&Node.DOCUMENT_POSITION_FOLLOWING)
    select(preceding.at(-1)||anchors[0],true)
    photo.tabIndex=-1
    photo.focus({preventScroll:true})
    align(photo)
    return true
  }
  function align(element){
    target=element
    scrollToPassage(target)
    jumpY=scrollY
    layout.observe(article)
  }
  function track(){
    if(jumpY!==undefined){
      if(scrollY===jumpY)return
      // A layout change can clamp a deep link to the new bottom of a short story.
      if(jumpY>scrollY && scrollY+innerHeight>=document.documentElement.scrollHeight-1){
        jumpY=scrollY
        return
      }
      release()
    }
    const inset=readerInset()
    if(atCollectionTitle(inset)){
      if(current){
        current.removeAttribute('aria-current')
        current=null
        showCollection()
      }
      return
    }
    if(!current && article.getBoundingClientRect().top>=innerHeight)return
    const atEnd=scrollY+innerHeight>=document.documentElement.scrollHeight-1
    if(atEnd)return select(anchors.at(-1))
    const line=Math.max(innerHeight*.44,inset+36)
    // Anchors are in document order. Read live positions so lazy images can shift them.
    let low=0,high=anchors.length
    while(low<high){
      const mid=Math.floor((low+high)/2)
      if(anchors[mid].getBoundingClientRect().top<=line)low=mid+1
      else high=mid
    }
    select(anchors[Math.max(0,low-1)])
  }
  return {jump,jumpPhoto,track,disconnect:release}
}

export function atCollectionTitle(inset=readerInset()){
  detail??=document.querySelector('#detail')
  return scrollY<=0 || detail.getBoundingClientRect().top>=inset
}
