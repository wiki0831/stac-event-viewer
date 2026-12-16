const date=s=>s?new Date(s.slice(0,10)).toLocaleDateString('en-US',{year:'numeric',month:s.length>4?'short':undefined,day:s.length===10?'numeric':undefined,timeZone:'UTC'}):''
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
  return events.flatMap(({id,title,geometry=null,...time})=>{
    const from=time.start_datetime||time.datetime,to=time.end_datetime||time.datetime
    if(!(Date.parse(from)<=Date.parse(to)))return [{type:'Feature',id,geometry,properties:{title}}]
    let start=from.slice(0,10),end=to.slice(0,10)
    // Display whole calendar intervals without implying exact days.
    if(from.endsWith('-01T00:00:00Z') && new Date(Date.parse(to)+1000).toISOString().endsWith('-01T00:00:00.000Z')){
      const length=start.endsWith('-01-01') && end.endsWith('-12-31')?4:7
      start=start.slice(0,length)
      end=end.slice(0,length)
    }
    const isInterval=Date.parse(to)>Date.parse(from)
    return [{type:'Feature',id,geometry,properties:{title,start,end,isInterval}}]
  })
}

export function eventDate({properties:p}){
  if(!p.start)return 'Undated'
  const start=date(p.start),end=date(p.end)
  if(end!==start && p.start.length===7 && p.end.length===7 &&
     p.start.slice(0,4)===p.end.slice(0,4))return start.slice(0,3)+'–'+end
  return end===start?start:start+' – '+end
}

function readerInset(){
  return document.querySelector('header').offsetHeight+document.querySelector('#panel').offsetHeight
}
export function scrollToPassage(element){
  window.scrollBy(0,element.getBoundingClientRect().top-readerInset()-24)
}

// Keep reading order independent of event chronology.
export function reader(article,events,activate,showCollection){
  const anchors=Array.from(article.querySelectorAll('[data-event]'))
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
    const feature=events.find(f=>f.id===anchor.dataset.event)
    activate(feature,explicit)
  }
  function jump(id){
    const anchor=anchors.find(a=>a.dataset.event===id)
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
      // A shrinking map can clamp a deep link to the new bottom of a short story.
      if(jumpY>scrollY && scrollY+innerHeight>=document.documentElement.scrollHeight-1){
        jumpY=scrollY
        return
      }
      release()
    }
    if(atCollectionTitle()){
      if(current){
        current.removeAttribute('aria-current')
        current=null
        showCollection()
      }
      return
    }
    if(!current && article.getBoundingClientRect().top>=innerHeight)return
    const atEnd=scrollY+innerHeight>=document.documentElement.scrollHeight-1
    const line=Math.max(innerHeight*.44,readerInset()+36)
    const active=atEnd?anchors.at(-1):anchors.filter(a=>a.getBoundingClientRect().top<=line).at(-1)
    select(active||anchors[0])
  }
  return {jump,jumpPhoto,track,disconnect:release}
}

export function atCollectionTitle(){
  return scrollY<=0 || document.querySelector('#detail').getBoundingClientRect().top>=readerInset()
}
