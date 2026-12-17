import '../styles/gallery.css'
import {routeLink,currentRoute,updatePicker} from './navigation.js'
import {$,isPlainClick} from './dom.js'
import {icon} from './icons.js'
import {drawMiniMap} from './mini-map.js'
import {period} from '../dates.js'

export function setupGallery(collections,navigate){
  const gallery=$('#gallery'),main=$('main'),grid=$('#asset-grid')
  const dialog=$('#gallery dialog'),collectionsTab=$('#viewer-tab'),galleryTab=$('#gallery-tab')
  const dialogImage=dialog.querySelector('.asset-view img'),mini=dialog.querySelector('.asset-mini'),place=dialog.querySelector('.asset-location')
  let index=0,readerY=0,galleryY=0
  // Untitled assets fall back to their file name, not the whole URL.
  const fileName=href=>{
    try{return decodeURIComponent(new URL(href).pathname.split('/').pop())||href}catch{return href}
  }
  const caption=p=>p.caption||p.title||p.alt||fileName(p.href)
  let assets=[]
  // Each image's aspect ratio, kept across redraws. A tile far from the screen never loads its
  // image again, so without this the grid would reflow and Back would land on other tiles.
  const ratios=new Map()
  function galleryAssets(collection){
    const images=new Map()
    for(const source of collection?[collection]:collections){
      for(const asset of source.imageAssets){
        if(!images.has(asset.href))images.set(asset.href,{...asset,links:[]})
        images.get(asset.href).links.push({collection:source,item:asset.item})
      }
    }
    return [...images.values()]
  }
  function assetLink(p,{collection,item}=p.links[0]){
    const a=document.createElement('a')
    a.href=routeLink({collection,item,asset:p.key})
    a.textContent=collection.title
    a.onclick=e=>{
      if(!isPlainClick(e))return
      e.preventDefault()
      // The grid's history entry remembers the asset and where its tile sat on screen,
      // so Back returns to that tile even if the layout changed meanwhile.
      const tile=grid.children[assets.indexOf(p)]
      history.replaceState({...history.state,readAsset:{href:p.href,top:tile?.getBoundingClientRect().top}},'')
      navigate(a.href,true)
    }
    return a
  }
  history.scrollRestoration='manual'
  for(const tab of [collectionsTab,galleryTab]){
    tab.onclick=e=>{
      if(!isPlainClick(e))return
      e.preventDefault()
      if(tab.href&&!tab.hasAttribute('aria-current'))navigate(tab.href)
    }
  }
  dialogImage.onerror=()=>dialog.classList.add('unavailable')
  // The preview opens with show(), not showModal(): as a fixed element at the top of the page,
  // not in the top layer, it is what Safari on iPhone reads to color its status bar.
  // So the page behind it is made inert here, and Escape closes it below.
  // Lock page scrolling with a class: a :has() rule on body makes Safari recheck styles often.
  // The theme color tints other browsers' bars to match.
  const themeColor=$('meta[name="theme-color"]'),pageColor=themeColor.content
  const behind=[$('header'),$('#warnings'),grid]
  function viewing(on){
    document.documentElement.classList.toggle('viewing-asset',on)
    for(const element of behind)element.inert=on
    themeColor.content=on?getComputedStyle(dialog).backgroundColor:pageColor
  }
  // Closing drops the full-size image, so it does not stay decoded in memory.
  dialog.addEventListener('close',()=>{
    viewing(false)
    dialogImage.removeAttribute('src')
    for(const img of sides)img.removeAttribute('src')
    finish=settle=null
    slideTo(0)
    pull(0)
    // A link followed from the preview has already changed the address.
    if(currentRoute().assets)markAddress(null)
  })
  // The address names the open asset as reader links do: ?item={id}&asset={key}, on the
  // Asset view's own path. An asset without a key is named by its URL. The all-Collections
  // view adds ?collection={id}, since Collections can reuse Item ids and asset keys.
  function markAddress(p){
    const params=new URLSearchParams(location.search)
    for(const key of ['collection','item','asset'])params.delete(key)
    const {collection,item}=p?.links[0]??{}
    if(collection&&!currentRoute().collection)params.set('collection',collection.id)
    if(item)params.set('item',item.id)
    if(p)params.set('asset',p.key||p.href)
    history.replaceState(history.state,'',location.pathname+(params.size?'?'+params:''))
  }
  function linkedIndex(params){
    const name=params.get('asset'),item=params.get('item'),collection=params.get('collection')
    return name?assets.findIndex(p=>(p.key===name||p.href===name)&&p.links.some(link=>
      (link.item?.id??null)===item&&(!collection||link.collection.id===collection))):-1
  }
  // keepSides leaves the neighbors alone while one of them is still on screen.
  function show(i,keepSides=false){
    index=(i+assets.length)%assets.length
    const p=assets[index]
    markAddress(p)
    dialog.classList.remove('unavailable')
    dialogImage.alt=p.alt||caption(p)
    dialogImage.src=p.href
    dialog.querySelector('.asset-title').textContent=caption(p)
    $('#asset-collections').replaceChildren(...p.links.map(link=>{
      const a=assetLink(p,link)
      a.textContent='Read in '+link.collection.title
      return a
    }))
    // Both numbers keep the same width, at least 3 digits, so the count never shifts.
    const digits=Math.max(3,String(assets.length).length),pad=n=>String(n).padStart(digits,'0')
    dialog.querySelector('nav span').textContent=pad(index+1)+' / '+pad(assets.length)
    if(!dialog.open){
      dialog.show()
      viewing(true)
    }
    showPlace(p)
    if(!keepSides)showSides()
  }
  // Mark the asset's Item on a small square map. Clicking it toggles street level.
  function showPlace(p){
    const link=p.links.find(link=>link.item?.geometry)
    const zoom=mini.querySelector('button')
    mini.hidden=place.hidden=!link
    if(!link)return zoom.replaceChildren()
    const {item,collection}=link
    // Label the asset like a reader passage: date · Item title.
    place.textContent=[item.start&&period({start:item.start.slice(0,10),end:item.end?.slice(0,10)}),item.title]
      .filter(Boolean).join(' · ')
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
    dialog.style.setProperty('--pull',Math.min(dy/innerHeight,1))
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
  dialog.addEventListener('touchstart',e=>{
    complete()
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
    }else if(!zoomed()&&onImage&&assets.length>1&&Math.abs(dx)>=48&&Math.abs(dx)>1.5*Math.abs(dy))step(-Math.sign(dx))
    else if(axis)snapBack()
  },{passive:true})
  $('#previous').onclick=()=>step(-1)
  $('#next').onclick=()=>step(1)
  dialog.onkeydown=e=>{
    if(e.key==='Escape')dialog.close()
    if(e.key==='ArrowLeft')step(-1)
    if(e.key==='ArrowRight')step(1)
  }
  function tileFor(p,i){
    const tile=document.createElement('div'),img=new Image()
    tile.className='print'
    // The image and the Enlarge button open the preview. Read opens the passage.
    const view=document.createElement('button')
    view.className='print-view'
    view.setAttribute('aria-label','Enlarge '+caption(p))
    view.onclick=()=>show(i)
    img.alt=p.alt||caption(p)
    img.decoding='async'
    const src=p.thumbnail||p.href
    if(ratios.has(src))tile.style.setProperty('--ratio',ratios.get(src))
    img.onload=()=>{
      if(!img.naturalHeight)return
      ratios.set(src,img.naturalWidth/img.naturalHeight)
      tile.style.setProperty('--ratio',ratios.get(src))
    }
    img.onerror=()=>{
      if(!img.getAttribute('src'))return
      const fallback=document.createElement('span')
      fallback.className='preview-unavailable'
      fallback.textContent='Preview unavailable'
      img.replaceWith(fallback)
    }
    // Tiles use the Item's thumbnail when the catalog has one, View shows the full asset.
    // The nearby observer sets src only while the tile is near the screen.
    img.dataset.src=src
    view.append(img)
    nearby.observe(tile)
    const {collection}=p.links[0]
    const read=assetLink(p)
    read.innerHTML=icon('read')+'<span>Read</span>'
    read.title='Read '+collection.title
    read.setAttribute('aria-label','Read '+collection.title+' — '+caption(p))
    const expand=document.createElement('button')
    expand.innerHTML=icon('enlarge')+'<span>View</span>'
    expand.title='View larger, with its location'
    expand.setAttribute('aria-label','Enlarge '+caption(p))
    expand.onclick=()=>show(i)
    const actions=document.createElement('div')
    actions.className='print-actions'
    actions.append(read,expand)
    tile.append(view,actions)
    return tile
  }
  // Only tiles within a screen of the view hold an image. Tiles further away drop it,
  // which cancels downloads scrolled past and frees decoded pixels.
  // A tile keeps its aspect ratio, so the layout does not move.
  const nearby=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      const img=target.querySelector('img')
      if(!img)continue
      if(isIntersecting){if(!img.getAttribute('src'))img.src=img.dataset.src}
      else img.removeAttribute('src')
    }
  },{rootMargin:'100% 0px'})
  function draw(){
    nearby.disconnect()
    grid.replaceChildren(...assets.map(tileFor))
    if(!assets.length)grid.textContent='No assets to display.'
  }
  function updateLinks(){
    const overview=routeLink()
    for(const link of document.querySelectorAll('[data-archive]'))link.href=overview
    collectionsTab.href=overview
    if(galleryTab.hasAttribute('aria-disabled'))galleryTab.removeAttribute('href')
    else galleryTab.href=routeLink({collection:currentRoute().collection,assets:true})
  }
  // Return to a tile: load its image first, then hold it at top px on screen while the tiles
  // around it load and change size, until the reader scrolls. The nearby observer loads those.
  let pinned
  function pin(tile,top){
    const img=tile.querySelector('img')
    if(img){
      img.fetchPriority='high'
      if(!img.getAttribute('src'))img.src=img.dataset.src
    }
    let y
    const align=()=>{
      scrollTo(0,scrollY+tile.getBoundingClientRect().top-top)
      y=scrollY
    }
    align()
    pinned=new ResizeObserver(()=>{
      if(scrollY!==y||gallery.hidden||!tile.isConnected)return pinned.disconnect()
      align()
    })
    pinned.observe(grid)
  }
  function sync(collection,sameReader){
    pinned?.disconnect()
    // Read the linked asset before closing the preview clears it from the address.
    const linked=new URLSearchParams(location.search)
    const active=currentRoute().assets
    const hasAssets=collection?collection.imageAssets.length:collections.some(s=>s.imageAssets.length)
    if(active||hasAssets)galleryTab.removeAttribute('aria-disabled')
    else galleryTab.setAttribute('aria-disabled','true')
    const wasGallery=!gallery.hidden
    if(!wasGallery && active)readerY=scrollY
    if(wasGallery && !active)galleryY=scrollY
    if(dialog.open)dialog.close()
    gallery.hidden=!active
    main.hidden=active
    updateLinks()
    const picker=$('.collection-picker')
    updatePicker(picker,collections,collection,active)
    const current=active?galleryTab:collection?picker:collectionsTab
    for(const control of [collectionsTab,galleryTab,picker]){
      if(control===current)control.setAttribute('aria-current','page')
      else control.removeAttribute('aria-current')
    }
    if(active){
      if(wasGallery)galleryY=0
      assets=galleryAssets(collection)
      draw()
      const read=history.state?.readAsset,tile=read&&grid.children[assets.findIndex(p=>p.href===read.href)]
      if(tile){
        pin(tile,Number.isFinite(read.top)?read.top:(innerHeight-tile.offsetHeight)/2)
        history.replaceState({...history.state,readAsset:undefined},'')
      }else scrollTo(0,galleryY)
      const i=linkedIndex(linked)
      if(i>=0)show(i)
      return true
    }
    if(wasGallery){
      nearby.disconnect()
      grid.replaceChildren()
      assets=[]
      dialogImage.removeAttribute('src')
      $('#asset-collections').replaceChildren()
    }
    if(wasGallery && sameReader){
      scrollTo(0,readerY)
      return true
    }
    return false
  }
  return {sync,updateLinks}
}
