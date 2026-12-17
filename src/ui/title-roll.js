// A title too long for its one row rolls sideways to show the rest: it holds on its first
// characters, scrolls to the end, pauses, and slides back. A swipe or drag moves it by hand;
// after one it pauses briefly, then rolls on from there. With reduced motion it moves only by
// hand. element holds the text in a single child span; site.css keeps it on one row.
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)')
// Pauses in ms, speeds in px per second.
const hold=2500,endPause=1000,swipePause=1200,speed=45,backSpeed=360

export function rollOverflow(element){
  let distance=0,offset=0,forward=true,until=0,last=0,frame=0,drag=null,dragged=false
  const place=()=>{element.firstElementChild.style.transform=offset?`translateX(${-offset}px)`:''}
  function tick(now){
    frame=requestAnimationFrame(tick)
    const step=last?(now-last)/1000:0
    last=now
    if(drag||now<until)return
    if(forward){
      offset=Math.min(distance,offset+speed*step)
      if(offset===distance){forward=false;until=now+endPause}
    }else{
      offset=Math.max(0,offset-backSpeed*step)
      if(!offset){forward=true;until=now+hold}
    }
    place()
  }
  function start(pause){
    until=performance.now()+pause
    last=0
    if(!frame&&!reduceMotion.matches)frame=requestAnimationFrame(tick)
  }
  // The row's width changes with the window. The text's changes when the display font
  // replaces its fallback, which on iOS is much wider, so the text is observed as well.
  const sizes=new ResizeObserver(update)
  sizes.observe(element)
  let observed
  function update(){
    cancelAnimationFrame(frame)
    frame=distance=offset=0
    forward=true
    element.classList.remove('rolling')
    const text=element.firstElementChild
    if(!text)return
    if(text!==observed){
      if(observed)sizes.unobserve(observed)
      sizes.observe(observed=text)
    }
    place()
    // Roll only until the last character reaches the row's right edge.
    distance=Math.max(0,text.offsetWidth-element.clientWidth)
    if(distance<=1)return distance=0
    element.classList.add('rolling')
    start(hold)
  }
  element.addEventListener('pointerdown',e=>{
    if(!distance||!e.isPrimary||e.button)return
    drag={x:e.clientX,offset}
    dragged=false
  })
  element.addEventListener('pointermove',e=>{
    if(!drag)return
    const dx=e.clientX-drag.x
    // A finger drifts during a tap, so only a clear sideways move drags.
    if(!dragged&&Math.abs(dx)<6)return
    if(!dragged){
      dragged=true
      try{element.setPointerCapture(e.pointerId)}catch{}
    }
    offset=Math.max(0,Math.min(distance,drag.offset-dx))
    place()
  })
  function release(){
    if(!drag)return
    drag=null
    forward=offset<distance
    start(swipePause)
  }
  element.addEventListener('pointerup',release)
  element.addEventListener('pointercancel',release)
  // The title is a link: a drag is not a click on it, nor a link to drag elsewhere.
  element.addEventListener('click',e=>{
    if(!dragged)return
    dragged=false
    e.preventDefault()
    e.stopImmediatePropagation()
  },true)
  element.addEventListener('dragstart',e=>e.preventDefault())
  reduceMotion.addEventListener('change',update)
  return update
}
