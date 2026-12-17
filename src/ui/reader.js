// Scroll tracking runs on every frame, so look up the fixed page elements once.
let header,panel,detail
// Matches site.css: on wide screens the panel sits beside the story, not above it.
const sideBySide=matchMedia('(min-width:1100px)')
function readerInset(){
  header??=document.querySelector('header')
  panel??=document.querySelector('#panel')
  return header.offsetHeight+(sideBySide.matches?0:panel.offsetHeight)
}
function scrollToPassage(element){
  window.scrollBy(0,element.getBoundingClientRect().top-readerInset()-24)
}

// Keep reading order independent of passage chronology.
export function reader(article,passagesById,activate,showCollection){
  const anchors=Array.from(article.querySelectorAll('[data-passage]'))
  const anchorsById=new Map(anchors.map(anchor=>[anchor.dataset.passage,anchor]))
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
    const feature=passagesById.get(anchor.dataset.passage)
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
    const preceding=anchors.findLast(a=>a.compareDocumentPosition(photo)&Node.DOCUMENT_POSITION_FOLLOWING)
    select(preceding||anchors[0],true)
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
      // A layout change can clamp a deep link to the new bottom of a short collection.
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
