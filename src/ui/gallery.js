import '../styles/gallery.css'
import {collectionLink,updatePicker} from './navigation.js'
import {$,isPlainClick} from './dom.js'

export function setupGallery(collections,navigate){
  const gallery=$('#gallery'),main=$('main'),grid=$('#photos')
  const dialog=$('#gallery dialog'),collectionsTab=$('#viewer-tab'),galleryTab=$('#gallery-tab')
  const dialogImage=dialog.querySelector('img')
  let index=0,readerY=0,galleryY=0
  const caption=p=>p.caption||p.title||p.alt||p.id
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
    a.href=collectionLink(collection,item)+'&photo='+encodeURIComponent(p.id)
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
  function show(i){
    index=(i+photos.length)%photos.length
    const p=photos[index]
    dialog.classList.remove('unavailable')
    dialogImage.alt=p.alt||caption(p)
    dialogImage.src=p.href
    dialog.querySelector('p').textContent=caption(p)
    $('#photo-collections').replaceChildren(...p.links.map(link=>photoLink(p,link)))
    dialog.querySelector('span').textContent=(index+1)+' / '+photos.length
    if(!dialog.open)dialog.showModal()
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
    const open=photoLink(p)
    img.alt=p.alt||caption(p)
    img.loading='lazy'
    img.decoding='async'
    img.onload=()=>{
      if(img.naturalHeight)tile.style.setProperty('--ratio',img.naturalWidth/img.naturalHeight)
    }
    img.onerror=()=>{
      const fallback=document.createElement('span')
      fallback.className='preview-unavailable'
      fallback.textContent='Preview unavailable'
      img.replaceWith(fallback)
    }
    img.src=p.href
    open.replaceChildren(img)
    const {collection}=p.links[0]
    open.title='Read '+collection.title
    open.setAttribute('aria-label','Read '+collection.title+' — '+caption(p))
    tile.append(open)
    const expand=document.createElement('button')
    expand.innerHTML='<svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 8V2h6m4 0h6v6M2 12v6h6m4 0h6v-6"/></svg>'
    expand.title='Enlarge asset'
    expand.setAttribute('aria-label','Enlarge '+caption(p))
    expand.onclick=()=>show(i)
    tile.append(expand)
    return tile
  }
  function draw(){
    grid.replaceChildren(...photos.map(tileFor))
    if(!photos.length)grid.textContent='No assets to display.'
  }
  function updateLinks(){
    const url=new URL(location.href)
    const overview=collectionLink()
    for(const link of document.querySelectorAll('[data-archive]'))link.href=overview
    collectionsTab.href=overview
    url.searchParams.set('view','Asset')
    if(galleryTab.hasAttribute('aria-disabled'))galleryTab.removeAttribute('href')
    else galleryTab.href=url
  }
  function sync(collection,sameReader){
    const url=new URL(location.href)
    const active=['Asset','Gallery'].includes(url.searchParams.get('view'))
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
