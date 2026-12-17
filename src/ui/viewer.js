import '../styles/viewer.css'
import {routeLink} from './navigation.js'
import {$} from './dom.js'
import {assetAction} from './asset-actions.js'
import {drawMiniMap} from './mini-map.js'
import {period} from '../dates.js'

// Untitled assets fall back to their file name, not the whole URL.
const fileName=href=>{
  try{return decodeURIComponent(new URL(href).pathname.split('/').pop())||href}catch{return href}
}
export const caption=p=>p.caption||p.title||p.alt||fileName(p.href)

// The full-screen preview of image assets, opened over the Asset view or over a story.
// Each asset lists the places it belongs as links: [{collection,item}].
// open(assets,index,{mark,onRead}): mark(p) runs as each asset shows and mark(null) once the
// preview closes. onRead(p) runs before a Read link is followed with navigate(href,jump).
export function setupViewer(navigate){
  const dialog=$('#asset-viewer')
  const dialogImage=dialog.querySelector('.asset-view img'),mini=dialog.querySelector('.asset-mini')
  const place=dialog.querySelector('.asset-location'),eventName=dialog.querySelector('.asset-event')
  let assets=[],index=0,options={}
  dialogImage.onerror=()=>dialog.classList.add('unavailable')
  // Lock page scrolling with a class: a :has() rule on body makes Safari recheck styles often.
  const viewing=on=>document.documentElement.classList.toggle('viewing-asset',on)
  // Closing drops the full-size images, so they do not stay decoded in memory.
  // The close event comes a moment later, so skip it if the preview has opened again.
  dialog.addEventListener('close',()=>{
    if(dialog.open)return
    viewing(false)
    dialogImage.removeAttribute('src')
    for(const img of sides)img.removeAttribute('src')
    $('#asset-collections').replaceChildren()
    finish=settle=null
    clearTimeout(hint)
    hint=null
    slideTo(0)
    pull(0)
    options.mark?.(null)
  })
  // keepSides leaves the neighbors alone while one of them is still on screen.
  function show(i,keepSides=false){
    index=(i+assets.length)%assets.length
    const p=assets[index]
    options.mark?.(p)
    dialog.classList.remove('unavailable')
    dialogImage.alt=p.alt||caption(p)
    dialogImage.src=p.href
    // Read links match the tiles' Read button. An asset in several Collections names each one.
    $('#asset-collections').replaceChildren(...p.links.map(({collection,item})=>assetAction({
      kind:'read',
      label:'Read'+(p.links.length>1?' · '+collection.title:''),
      href:routeLink({collection,item,asset:p.key}),
      ariaLabel:'Read in '+collection.title,
      onclick(){
        options.onRead?.(p)
        navigate(routeLink({collection,item,asset:p.key}),true)
      }
    })))
    // Both numbers keep the same width, at least 3 digits, so the count never shifts.
    const digits=Math.max(3,String(assets.length).length),pad=n=>String(n).padStart(digits,'0')
    dialog.querySelector('.asset-count').textContent=pad(index+1)+' / '+pad(assets.length)
    dialog.classList.toggle('single',assets.length<2)
    if(!dialog.open){
      dialog.showModal()
      viewing(true)
      hintSwipe()
    }
    showPlace(p)
    if(!keepSides)showSides()
  }
  // Mark the asset's Item on a small square map. Clicking it toggles street level.
  function showPlace(p){
    // Label the asset with its Item: the date on one row, the title on the next.
    const named=p.links.find(link=>link.item)?.item
    place.textContent=named?.start?period({start:named.start.slice(0,10),end:named.end?.slice(0,10)}):''
    eventName.textContent=named?.title??''
    place.hidden=!place.textContent
    eventName.hidden=!eventName.textContent
    const link=p.links.find(link=>link.item?.geometry)
    const zoom=mini.querySelector('button')
    mini.hidden=!link
    if(!link)return zoom.replaceChildren()
    const {item,collection}=link
    let zoomed=false
    const draw=()=>{
      zoom.setAttribute('aria-pressed',String(zoomed))
      zoom.title=zoomed?'Show the region':'Zoom in to '+item.title
      zoom.setAttribute('aria-label',(zoomed?'Street map of ':'Map of ')+item.title)
      drawMiniMap(zoom,item.geometry,collection,zoomed)
    }
    zoom.onclick=()=>{
      zoomed=!zoomed
      draw()
    }
    draw()
  }
  // The previous and next images wait on either side, so a drag slides all three like a strip.
  // Releasing glides to the neighbor, which has already loaded, then swaps it in.
  const preview=dialog.querySelector('.asset-view')
  const gap=24,reduceMotion=matchMedia('(prefers-reduced-motion:reduce)')
  const sides=[-1,1].map(side=>{
    const img=new Image()
    img.className='asset-side'
    img.alt=''
    img.dataset.side=side
    preview.append(img)
    return img
  })
  const slides=[[dialogImage,0],[sides[0],-1],[sides[1],1]]
  function slideTo(dx,duration=0){
    for(const [img,side] of slides){
      img.style.transition=duration?`transform ${duration}ms cubic-bezier(.2,.8,.2,1)`:'none'
      img.style.transform=side||dx?`translateX(calc(${side*100}% + ${side*gap+dx}px))`:''
    }
  }
  // Start the neighbors beside the image, not on top of it.
  slideTo(0)
  function showSides(){
    sides.forEach((img,i)=>{
      const neighbor=assets.length>1&&assets[(index+(i?1:-1)+assets.length)%assets.length]
      if(!neighbor)img.removeAttribute('src')
      else if(img.getAttribute('src')!==neighbor.href)img.src=neighbor.href
    })
  }
  // finish completes a glide in progress, so quick steps never skip an asset. settle then
  // recenters once the new image can draw, so the neighbor on screen never blinks.
  let finish=null,settle=null
  const complete=()=>{
    finish?.()
    settle?.()
  }
  // dir is 1 for the next asset, -1 for the previous.
  function step(dir){
    complete()
    if(assets.length<2)return
    if(reduceMotion.matches)return show(index+dir)
    const duration=300
    slideTo(-dir*(preview.clientWidth+gap),duration)
    const timer=setTimeout(()=>finish?.(),duration)
    finish=()=>{
      clearTimeout(timer)
      finish=null
      show(index+dir,true)
      const done=settle=()=>{
        if(settle!==done)return
        settle=null
        slideTo(0)
        showSides()
      }
      dialogImage.decode().then(done,done)
    }
  }
  const snapBack=()=>slideTo(0,reduceMotion.matches?0:220)
  // Pulling down moves the whole preview with the finger, uncovering the page behind it.
  function pull(dy,duration=0){
    dialog.style.transition=duration?`transform ${duration}ms ease-out`:'none'
    dialog.style.transform=dy?`translateY(${dy}px)`:''
    if(!dy)dialog.style.opacity=''
  }
  // Closing continues the pull off screen and fades the preview out.
  function pullClose(dy){
    if(reduceMotion.matches)return dialog.close()
    pull(Math.max(dy,innerHeight*.6),220)
    dialog.style.transition+=',opacity 220ms ease-out'
    dialog.style.opacity=0
    setTimeout(()=>dialog.close(),220)
  }
  // Pinch zoom stays with the browser, and the inset map keeps its own taps. A drag follows
  // the direction it starts in: sideways on the image changes the asset, down anywhere closes.
  let start=null,axis=null,onImage=false
  const swipeOf=(touch,from)=>({dx:touch.clientX-from.clientX,dy:touch.clientY-from.clientY})
  const zoomed=()=>window.visualViewport?.scale>1
  // Touch screens change assets by swiping. Until the first swipe, opening the preview
  // nudges the image aside to show the next one's edge, then lets it settle back.
  const touch=matchMedia('(pointer:coarse)')
  const store=(value)=>{try{return value?localStorage.setItem('asset-swiped',value):localStorage.getItem('asset-swiped')}catch{}}
  let hint
  function hintSwipe(){
    if(!touch.matches||reduceMotion.matches||assets.length<2||store())return
    hint=setTimeout(()=>{
      slideTo(-56,400)
      hint=setTimeout(()=>{
        hint=null
        slideTo(0,400)
      },450)
    },600)
  }
  dialog.addEventListener('touchstart',e=>{
    complete()
    // A touch during the hint puts the image back at once.
    if(hint){
      clearTimeout(hint)
      hint=null
      slideTo(0)
    }
    axis=null
    onImage=preview.contains(e.target)
    start=e.touches.length===1&&!mini.contains(e.target)?e.touches[0]:null
  },{passive:true})
  dialog.addEventListener('touchmove',e=>{
    if(!start||e.touches.length!==1||zoomed())return
    const {dx,dy}=swipeOf(e.touches[0],start)
    if(!axis&&Math.hypot(dx,dy)>=8)axis=Math.abs(dx)>Math.abs(dy)?'x':'y'
    if(axis==='x'&&onImage&&assets.length>1)slideTo(dx)
    if(axis==='y')pull(Math.max(0,dy))
  },{passive:true})
  dialog.addEventListener('touchcancel',()=>{
    start=null
    snapBack()
    pull(0,200)
  })
  dialog.addEventListener('touchend',e=>{
    const from=start
    start=null
    if(!from||e.touches.length)return
    const {dx,dy}=swipeOf(e.changedTouches[0],from)
    // A touch that ends in one quick jump skips touchmove, so decide its direction here too.
    const direction=axis||(Math.abs(dx)>Math.abs(dy)?'x':'y')
    if(direction==='y'){
      if(!zoomed()&&dy>=100)pullClose(dy)
      else if(axis)pull(0,200)
    }else if(!zoomed()&&onImage&&assets.length>1&&Math.abs(dx)>=48&&Math.abs(dx)>1.5*Math.abs(dy)){
      store('1')
      step(-Math.sign(dx))
    }
    else if(axis)snapBack()
  },{passive:true})
  $('#previous').onclick=()=>step(-1)
  $('#next').onclick=()=>step(1)
  dialog.onkeydown=e=>{
    if(e.key==='ArrowLeft')step(-1)
    if(e.key==='ArrowRight')step(1)
  }
  return {
    // Opening while open swaps the list in place.
    open(list,i,opts={}){
      assets=list
      options=opts
      show(i)
    },
    close(){
      if(dialog.open)dialog.close()
    }
  }
}
