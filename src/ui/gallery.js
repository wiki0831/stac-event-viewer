import '../styles/gallery.css'
import {routeLink,currentRoute,updatePicker} from './navigation.js'
import {$,isPlainClick} from './dom.js'
import {actionBar} from './asset-actions.js'
import {caption} from './viewer.js'
import {icon} from './icons.js'

export function setupGallery(collections,navigate,viewer){
  const gallery=$('#gallery'),main=$('main'),grid=$('#asset-grid')
  const collectionsTab=$('#viewer-tab'),galleryTab=$('#gallery-tab')
  let readerY=0,galleryY=0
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
  history.scrollRestoration='manual'
  // The size slider scales the tiles. The choice is remembered across visits.
  const sizeControl=$('.asset-size'),size=sizeControl.querySelector('input')
  sizeControl.insertAdjacentHTML('afterbegin',icon('image'))
  sizeControl.insertAdjacentHTML('beforeend',icon('image'))
  const store=value=>{try{return value?localStorage.setItem('asset-size',value):localStorage.getItem('asset-size')}catch{}}
  // At the maximum each image fills the row.
  function setScale(){
    grid.style.setProperty('--scale',size.value)
    grid.classList.toggle('full',size.value===size.max)
  }
  size.value=store()||size.value
  setScale()
  // While the slider moves, tiles keep the images they have. Otherwise each step unloads tiles
  // that slide out of range and reloads them when they slide back. Release tidies up.
  let sizing=false
  size.oninput=()=>{
    sizing=true
    setScale()
  }
  size.onchange=()=>{
    sizing=false
    store(size.value)
    for(const tile of grid.children){
      nearby.unobserve(tile)
      nearby.observe(tile)
    }
  }
  for(const tab of [collectionsTab,galleryTab]){
    tab.onclick=e=>{
      if(!isPlainClick(e))return
      e.preventDefault()
      if(tab.href&&!tab.hasAttribute('aria-current'))navigate(tab.href)
    }
  }
  // The address names the open asset as reader links do: ?item={id}&asset={key}, on the
  // Asset view's own path. An asset without a key is named by its URL. The all-Collections
  // view adds ?collection={id}, since Collections can reuse Item ids and asset keys.
  // Closing clears them, unless a Read link has already left the Asset view.
  function markAddress(p){
    if(!currentRoute().assets)return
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
  // The grid's history entry remembers the asset and where its tile sat on screen,
  // so Back returns to that tile even if the layout changed meanwhile.
  function remember(p){
    const tile=grid.children[assets.indexOf(p)]
    history.replaceState({...history.state,readAsset:{href:p.href,top:tile?.getBoundingClientRect().top}},'')
  }
  const show=i=>viewer.open(assets,i,{mark:markAddress,onRead:remember})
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
    const {collection,item}=p.links[0],href=routeLink({collection,item,asset:p.key})
    const actions=actionBar([
      {kind:'read',label:'Read',href,title:'Read '+collection.title,ariaLabel:'Read '+collection.title+' — '+caption(p),
        onclick(){
          remember(p)
          navigate(href,true)
        }},
      {kind:'enlarge',label:'View',title:'View larger, with its location',ariaLabel:'Enlarge '+caption(p),onclick:()=>show(i)}
    ])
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
      else if(!sizing)img.removeAttribute('src')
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
    viewer.close()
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
    }
    if(wasGallery && sameReader){
      scrollTo(0,readerY)
      return true
    }
    return false
  }
  return {sync,updateLinks}
}
