const storageKey='stac-event-viewer:map-divider'

function restoreView(value,min,max){
  const size=value?.size
  return {
    size:Number.isFinite(size)&&size>=min&&size<=max?size:null,
    collapsed:value?.collapsed===true
  }
}

// Both views use the same gestures but remember their sizes independently.
export function mapDivider(panel,map,controls,bar,pin){
  let saved
  try{
    saved=JSON.parse(sessionStorage.getItem(storageKey))
  }catch{ /* Use defaults if storage is unavailable or invalid. */ }
  // The overview stores a flex share, the reader stores a pixel height.
  const overview=restoreView(saved?.overview,0,1)
  const reader=restoreView(saved?.reader,120,Infinity)
  pin.checked=reader.size!==null||saved?.pinned===true
  function save(){
    try{
      sessionStorage.setItem(storageKey,JSON.stringify({overview,reader,pinned:pin.checked}))
    }catch{ /* The controls still work in memory when storage is blocked. */ }
  }
  let view=overview,drag
  const maximum=()=>Math.max(120,view===reader?Math.round(innerHeight*.55):panel.clientHeight-bar.offsetHeight-200)
  function describe(){
    if(bar.hidden)return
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
    describe()
  }
  function resize(height){
    const max=maximum()
    const pixels=Math.min(max,Math.max(120,height))
    view.collapsed=height<60
    if(view.collapsed){
      if(drag){
        view.size=drag.initial
        pin.checked=drag.pinned
      }
    }else if(view===reader){
      pin.checked=true
      view.size=pixels
    }else{
      view.size=(pixels-120)/Math.max(1,max-120)
    }
    apply()
  }
  function toggle(){
    view.collapsed=!view.collapsed
    apply()
  }
  pin.addEventListener('change',()=>{
    reader.size=null
    apply()
    save()
  })
  bar.onpointerdown=e=>{
    if(e.button!==0||!e.isPrimary)return
    bar.setPointerCapture(e.pointerId)
    drag={id:e.pointerId,y:e.clientY,height:map.offsetHeight,initial:view.size,pinned:pin.checked,moved:false}
  }
  bar.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return
    const delta=e.clientY-drag.y
    if(Math.abs(delta)<4&&!drag.moved)return
    drag.moved=true
    resize(drag.height+delta)
  }
  bar.onpointerup=e=>{
    if(drag?.id===e.pointerId&&!drag.moved)toggle()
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
      case 'ArrowUp': resize(height<=120?0:height-32); break
      case 'ArrowDown': resize(height?height+32:120); break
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
