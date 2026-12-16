import {displayColor} from './colors.js'
import {isPlainClick} from './dom.js'

const configured=import.meta.env.VITE_STAC_CATALOG||document.querySelector('meta[name="stac-catalog"]').content
export const catalogURL=()=>new URL(new URLSearchParams(location.search).get('catalog')||configured,document.baseURI)
// Earlier versions linked ?story=…&event=… (and before that ?moment=…).
const legacy=[['story','collection'],['event','item'],['moment','item']]
const linkParams=['view','collections','items','collection','item','point','photo',...legacy.map(([old])=>old)]

// Link to a Collection, optionally at an Item or passage and one point of a MultiPoint geometry.
export function collectionLink(collection,item,point){
  const params=new URLSearchParams(location.search)
  for(const key of linkParams)params.delete(key)
  if(collection)params.set('collection',collection.id)
  if(item)params.set('item',item.id)
  if(Number.isInteger(point))params.set('point',point)
  return location.pathname+(params.size?'?'+params:'')
}

export function currentCollection(collections){
  const url=new URL(location.href)
  const params=url.searchParams
  // Upgrade old bookmarks without adding an extra browser history entry.
  if(legacy.some(([old])=>params.has(old))){
    for(const [old,key] of legacy){
      if(params.has(old)&&!params.has(key))params.set(key,params.get(old))
      params.delete(old)
    }
    history.replaceState(history.state,'',url)
  }
  const id=params.get('collection')
  if(!id)return
  // ?collections=<url> picks between Collections whose Markdown shares a legacy key.
  return collections.find(c=>c.id===id)||
    collections.find(c=>c.markdown?.key===id&&(!params.has('collections')||c.url===params.get('collections')))
}

export function setupNavigation(render){
  const template=document.querySelector('#collection-nav-links')
  for(const nav of document.querySelectorAll('.collection-nav')){
    nav.replaceChildren(template.content.cloneNode(true))
  }
  // jump=true scrolls to the linked passage even when the collection is already open.
  const visit=(path,jump=false)=>{
    history.pushState(null,'',path)
    render(jump)
  }
  document.addEventListener('click',event=>{
    const link=event.target.closest('[data-archive], .collection-nav a[href]')
    if(!link||event.defaultPrevented||!isPlainClick(event))return
    event.preventDefault()
    visit(link.pathname+link.search)
  })
  document.querySelector('.collection-picker select').onchange=event=>visit(event.target.value)
  window.addEventListener('popstate',render)
  return visit
}

export function updateNavigation(collections,current){
  const index=current?collections.findIndex(c=>c.id===current.id):-1
  for(const nav of document.querySelectorAll('.collection-nav')){
    nav.hidden=!current
    if(current)updateCollectionNav(nav,collections[index-1],collections[index+1])
  }
}

export function updatePicker(container,collections,current,assets){
  container.hidden=!current&&!assets
  if(container.hidden)return
  const picker=container.querySelector('select')
  const title=current?.title??'All'
  function destination(collection){
    const path=collectionLink(collection)
    if(!assets)return path
    const url=new URL(path,location.href)
    url.searchParams.set('view','Asset')
    return url.pathname+url.search
  }
  container.classList.toggle('all',!current)
  container.style.setProperty('--collection-color',current?displayColor(current):'')
  container.querySelector('strong').textContent=title
  picker.title=title
  picker.disabled=!collections.length
  const options=collections.map(collection=>new Option(collection.title,destination(collection)))
  if(assets)options.unshift(new Option('All',destination()))
  picker.replaceChildren(...options)
  picker.value=destination(current)
}

function updateCollectionNav(nav,previous,next){
  for(const [rel,target] of [['prev',previous],['next',next]]){
    const link=nav.querySelector(`[rel="${rel}"]`)
    if(target){
      link.href=collectionLink(target)
      link.title=target.title
      link.removeAttribute('aria-disabled')
    }else{
      link.removeAttribute('href')
      link.removeAttribute('title')
      link.setAttribute('aria-disabled','true')
    }
  }
}
