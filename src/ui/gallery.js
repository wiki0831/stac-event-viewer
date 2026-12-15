import '../styles/gallery.css'
import {eventLink} from './navigation.js'

export function setupGallery({photos},items,render){
  const $=s=>document.querySelector(s)
  const gallery=$('#gallery'),main=$('main'),grid=$('#photos')
  const dialog=$('#gallery dialog'),mapTab=$('#viewer-tab'),galleryTab=$('#gallery-tab')
  const dialogImage=dialog.querySelector('img')
  let index=0,readerY=0,galleryY=0
  const caption=p=>p.caption||p.title||p.alt||p.id
  const destinations=new Map()
  for(const item of items){
    for(const {kind,asset} of item.blocks){
      if(kind!=='photo')continue
      const links=destinations.get(asset.id)||new Map()
      links.set(item.id,{item,inline:true})
      destinations.set(asset.id,links)
    }
    for(const p of photos){
      if(!p.event || !item.events.includes(p.event))continue
      const links=destinations.get(p.id)||new Map()
      if(!links.has(item.id))links.set(item.id,{item,inline:false})
      destinations.set(p.id,links)
    }
  }
  function storyLink(p,{item,inline}){
    const a=document.createElement('a')
    a.href=eventLink(item)+(inline?'&photo='+encodeURIComponent(p.id):'')
    a.textContent=item.title
    a.onclick=e=>{
      if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return
      e.preventDefault()
      navigate(a.href,true)
    }
    return a
  }
  const linksFor=p=>[...(destinations.get(p.id)?.values()||[])].sort((a,b)=>Number(b.inline)-Number(a.inline))
  const navigate=(url,jump=false)=>{
    history.pushState(null,'',url)
    render(jump)
  }
  history.scrollRestoration='manual'
  for(const tab of [mapTab,galleryTab]){
    tab.onclick=e=>{
      if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return
      e.preventDefault()
      if(!tab.hasAttribute('aria-current'))navigate(tab.href)
    }
  }
  $('#reader-gallery').onclick=()=>galleryTab.click()
  dialogImage.onerror=()=>dialog.classList.add('unavailable')
  function show(i){
    index=(i+photos.length)%photos.length
    const p=photos[index]
    dialog.classList.remove('unavailable')
    dialogImage.alt=p.alt||caption(p)
    dialogImage.src=p.href
    dialog.querySelector('p').textContent=caption(p)
    $('#photo-stories').replaceChildren(...linksFor(p).map(target=>storyLink(p,target)))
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
    const target=linksFor(p)[0]
    const tile=document.createElement('div'),img=new Image()
    tile.className='print'
    const open=target?storyLink(p,target):document.createElement('button')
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
    open.title=target?'Read '+target.item.title:caption(p)
    open.setAttribute('aria-label',target?'Read '+target.item.title+' — '+caption(p):caption(p))
    if(!target)open.onclick=()=>show(i)
    tile.append(open)
    if(target){
      const expand=document.createElement('button')
      expand.innerHTML='<svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 8V2h6m4 0h6v6M2 12v6h6m4 0h6v-6"/></svg>'
      expand.title='Enlarge asset'
      expand.setAttribute('aria-label','Enlarge '+caption(p))
      expand.onclick=()=>show(i)
      tile.append(expand)
    }
    return tile
  }
  function draw(){
    grid.replaceChildren(...photos.map(tileFor))
    $('#count').textContent=photos.length+' '+(photos.length===1?'asset':'assets')
    if(!photos.length)grid.textContent='No assets to display.'
  }
  function sync(sameReader){
    const url=new URL(location.href)
    const active=['Asset','Gallery'].includes(url.searchParams.get('view'))
    const wasGallery=!gallery.hidden
    if(!wasGallery && active)readerY=scrollY
    if(wasGallery && !active)galleryY=scrollY
    if(dialog.open)dialog.close()
    $('#reader-gallery').hidden=!url.searchParams.has('story')&&!url.searchParams.has('items')
    gallery.hidden=!active
    main.hidden=active
    url.searchParams.delete('view')
    for(const link of document.querySelectorAll('[data-archive]'))link.href=eventLink()
    mapTab.href=url
    url.searchParams.set('view','Asset')
    galleryTab.href=url
    const [current,other]=active?[galleryTab,mapTab]:[mapTab,galleryTab]
    current.setAttribute('aria-current','page')
    other.removeAttribute('aria-current')
    if(active){
      draw()
      scrollTo(0,galleryY)
      return true
    }
    if(wasGallery && sameReader){
      window.dispatchEvent(new Event('resize'))
      scrollTo(0,readerY)
      return true
    }
    return false
  }
  return {sync}
}
