import '../styles/gallery.css'
import {routeLink,currentRoute,updatePicker} from './navigation.js'
import {$,isPlainClick} from './dom.js'
import {icon} from './icons.js'
import {drawMiniMap} from './mini-map.js'
import {period} from '../dates.js'

export function setupGallery(collections,navigate){
  const gallery=$('#gallery'),main=$('main'),grid=$('#photos')
  const dialog=$('#gallery dialog'),collectionsTab=$('#viewer-tab'),galleryTab=$('#gallery-tab')
  const dialogImage=dialog.querySelector('.asset-view img'),mini=dialog.querySelector('.asset-mini'),place=dialog.querySelector('.asset-location')
  let index=0,readerY=0,galleryY=0
  // Untitled assets fall back to their file name, not the whole URL.
  const fileName=href=>{
    try{return decodeURIComponent(new URL(href).pathname.split('/').pop())||href}catch{return href}
  }
  const caption=p=>p.caption||p.title||p.alt||fileName(p.href)
  let photos=[]
  function galleryPhotos(collection){
    const images=new Map()
    for(const source of collection?[collection]:collections){
      for(const photo of source.photos){
        if(!images.has(photo.href))images.set(photo.href,{...photo,links:[]})
        images.get(photo.href).links.push({collection:source,item:photo.item})
      }
    }
    return [...images.values()]
  }
  function photoLink(p,{collection,item}=p.links[0]){
    const a=document.createElement('a')
    a.href=routeLink({collection,item,photo:p.id})
    a.textContent=collection.title
    a.onclick=e=>{
      if(!isPlainClick(e))return
      e.preventDefault()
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
  // Lock page scrolling with a class: a :has() rule on body makes Safari recheck styles often.
  // Closing drops the full-size photo, so it does not stay decoded in memory.
  dialog.addEventListener('close',()=>{
    document.documentElement.classList.remove('viewing-asset')
    dialogImage.removeAttribute('src')
  })
  function show(i){
    index=(i+photos.length)%photos.length
    const p=photos[index]
    dialog.classList.remove('unavailable')
    dialogImage.alt=p.alt||caption(p)
    dialogImage.src=p.href
    dialog.querySelector('.asset-title').textContent=caption(p)
    $('#photo-collections').replaceChildren(...p.links.map(link=>{
      const a=photoLink(p,link)
      a.textContent='Read in '+link.collection.title
      return a
    }))
    dialog.querySelector('nav span').textContent=(index+1)+' / '+photos.length
    if(!dialog.open){
      document.documentElement.classList.add('viewing-asset')
      dialog.showModal()
    }
    showPlace(p)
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
  $('#previous').onclick=()=>show(index-1)
  $('#next').onclick=()=>show(index+1)
  dialog.onkeydown=e=>{
    if(e.key==='ArrowLeft')show(index-1)
    if(e.key==='ArrowRight')show(index+1)
  }
  function tileFor(p,i){
    const tile=document.createElement('div'),img=new Image()
    tile.className='print'
    // The photo and the Enlarge button open the preview. Read opens the passage.
    const view=document.createElement('button')
    view.className='print-view'
    view.setAttribute('aria-label','Enlarge '+caption(p))
    view.onclick=()=>show(i)
    img.alt=p.alt||caption(p)
    img.decoding='async'
    img.onload=()=>{
      if(img.naturalHeight)tile.style.setProperty('--ratio',img.naturalWidth/img.naturalHeight)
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
    img.dataset.src=p.thumbnail||p.href
    view.append(img)
    nearby.observe(tile)
    const {collection}=p.links[0]
    const read=photoLink(p)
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
    grid.replaceChildren(...photos.map(tileFor))
    if(!photos.length)grid.textContent='No assets to display.'
  }
  function updateLinks(){
    const overview=routeLink()
    for(const link of document.querySelectorAll('[data-archive]'))link.href=overview
    collectionsTab.href=overview
    if(galleryTab.hasAttribute('aria-disabled'))galleryTab.removeAttribute('href')
    else galleryTab.href=routeLink({collection:currentRoute().collection,assets:true})
  }
  function sync(collection,sameReader){
    const active=currentRoute().assets
    const hasPhotos=collection?collection.photos.length:collections.some(s=>s.photos.length)
    if(active||hasPhotos)galleryTab.removeAttribute('aria-disabled')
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
      photos=galleryPhotos(collection)
      draw()
      scrollTo(0,galleryY)
      return true
    }
    if(wasGallery){
      nearby.disconnect()
      grid.replaceChildren()
      photos=[]
      dialogImage.removeAttribute('src')
      $('#photo-collections').replaceChildren()
    }
    if(wasGallery && sameReader){
      scrollTo(0,readerY)
      return true
    }
    return false
  }
  return {sync,updateLinks}
}
