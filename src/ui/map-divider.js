const storageKey='stac-event-viewer:map-divider'

function restoreView(value,min,max){
  const size=value?.size
  return {
    size:Number.isFinite(size)&&size>=min&&size<=max?size:null,
    collapsed:value?.collapsed===true
  }
}

// Both views use the same gestures but remember their sizes independently.
export function mapDivider(panel,map,controls,bar){
  let saved
  try{
    saved=JSON.parse(sessionStorage.getItem(storageKey))
  }catch{ /* Use defaults if storage is unavailable or invalid. */ }
  // The overview stores a flex share, the reader stores a pixel height.
  const styles=getComputedStyle(panel)
  const minimum=parseFloat(styles.getPropertyValue('--map-min'))
  const timelineMin=parseFloat(styles.getPropertyValue('--timeline-min'))
  const overview=restoreView(saved?.overview,0,1)
  const reader=restoreView(saved?.reader,minimum,Infinity)
  function save(){
    try{
      sessionStorage.setItem(storageKey,JSON.stringify({overview,reader}))
    }catch{ /* The controls still work in memory when storage is blocked. */ }
  }
  let view=overview,drag
  function maximum(){
    if(view===reader)return parseFloat(getComputedStyle(map).maxHeight)
    return Math.max(minimum,panel.clientHeight-bar.offsetHeight-timelineMin)
  }
  function describe(){
    const height=map.offsetHeight
    bar.setAttribute('aria-valuemax',Math.max(height,maximum()))
    bar.setAttribute('aria-valuenow',height)
    bar.setAttribute('aria-valuetext',height?height+' pixels':'Map hidden')
    bar.title=height?'Drag to resize or tap to hide map':'Drag down or tap to show map'
  }
  function apply(){
    const {size}=view
    controls.hidden=map.hidden=view.collapsed
    panel.classList.toggle('resized',view===overview&&(view.collapsed||size!==null))
    if(view===overview){
      panel.style.setProperty('--split',view.collapsed?0:size??0)
    }else{
      if(size>0)map.style.setProperty('--reader-height',size+'px')
      else map.style.removeProperty('--reader-height')
    }
  }
  function resize(height){
    const max=drag?.maximum??maximum()
    const pixels=Math.min(max,Math.max(minimum,height))
    view.collapsed=height<minimum/2
    if(view.collapsed){
      if(drag)view.size=drag.initial
    }else if(view===reader){
      view.size=pixels
    }else{
      view.size=(pixels-minimum)/Math.max(1,max-minimum)
    }
    apply()
  }
  function toggle(){
    view.collapsed=!view.collapsed
    apply()
  }
  bar.onpointerdown=e=>{
    if(e.button!==0||!e.isPrimary)return
    // Capture fails if the pointer is already gone. The tap still counts.
    try{bar.setPointerCapture(e.pointerId)}catch{}
    drag={id:e.pointerId,y:e.clientY,height:map.offsetHeight,maximum:maximum(),initial:view.size,moved:false}
  }
  bar.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return
    const delta=e.clientY-drag.y
    // A finger drifts during a tap, so it must move further than a mouse before it drags.
    if(Math.abs(delta)<(e.pointerType==='mouse'?4:10)&&!drag.moved)return
    drag.moved=true
    resize(drag.height+delta)
  }
  bar.onpointerup=e=>{
    if(drag?.id!==e.pointerId)return
    if(!drag.moved)toggle()
    swallowNextClick()
  }
  // Toggling or dragging moves the bar out from under the finger. Safari sends the tap's
  // click to whatever is there afterwards, such as a map marker, a timeline pin or the
  // Collections link, so drop that one click.
  function swallowNextClick(){
    const swallow=event=>{
      event.preventDefault()
      event.stopPropagation()
    }
    window.addEventListener('click',swallow,{capture:true,once:true})
    setTimeout(()=>window.removeEventListener('click',swallow,{capture:true}),400)
  }
  bar.onlostpointercapture=()=>{
    drag=null
    save()
  }
  bar.onkeydown=e=>{
    const height=map.offsetHeight
    switch(e.key){
      case 'Home': if(height)toggle(); break
      case 'End': resize(maximum()); break
      case 'ArrowUp': resize(height<=minimum?0:height-32); break
      case 'ArrowDown': resize(height?height+32:minimum); break
      case 'Enter': case ' ': toggle(); break
      default:return
    }
    save()
    e.preventDefault()
  }
  const observer=new ResizeObserver(describe)
  observer.observe(map)
  observer.observe(panel)
  return isReader=>{
    view=isReader?reader:overview
    apply()
  }
}
