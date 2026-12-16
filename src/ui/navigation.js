import {displayColor} from './colors.js'
import {isPlainClick} from './dom.js'

// The app's root path: '/' in development, '/<repo>/' on a GitHub Pages project site.
const base=import.meta.env.BASE_URL
const appRoot=new URL(base,location.origin)
const configured=import.meta.env.VITE_STAC_CATALOG||document.querySelector('meta[name="stac-catalog"]').content
// Resolve against the app root, not the page, so nested paths find the same catalog.
export const catalogURL=()=>new URL(new URLSearchParams(location.search).get('catalog')||configured,appRoot)

// Paths follow the STAC API: /collections/{id}/items/{id}, and /assets for a gallery.
//   /                               all Collections
//   /assets                         every Collection's assets
//   /collections/{id}               one Collection
//   /collections/{id}/items/{id}    a passage, with ?point=n for one point of a MultiPoint
//   /collections/{id}/assets        one Collection's assets
// ?catalog, ?sortby and ?photo stay in the query.
export function currentRoute(){
  const route={collection:null,item:null,assets:false}
  if(!location.pathname.startsWith(base))return route
  let parts
  try{parts=location.pathname.slice(base.length).split('/').filter(Boolean).map(decodeURIComponent)}
  catch{return route}
  let i=0
  if(parts[i]==='collections'&&parts[i+1]){
    route.collection=parts[i+1]
    i+=2
    if(parts[i]==='items'&&parts[i+1]){
      route.item=parts[i+1]
      i+=2
    }
  }
  route.assets=parts[i]==='assets'
  return route
}

const routeParams=['view','collections','items','collection','item','point','photo','story','event','moment']
const idOf=value=>typeof value==='string'?value:value?.id

function pathFor(collection,item,assets){
  const segments=[]
  if(collection)segments.push('collections',collection)
  if(collection&&item)segments.push('items',item)
  if(assets)segments.push('assets')
  return base+segments.map(encodeURIComponent).join('/')
}

// Link to a view. collection and item are objects with an id, or ids.
export function routeLink({collection,item,point,assets=false,photo}={}){
  const params=new URLSearchParams(location.search)
  for(const key of routeParams)params.delete(key)
  if(Number.isInteger(point))params.set('point',point)
  if(photo)params.set('photo',photo)
  return pathFor(idOf(collection),idOf(item),assets)+(params.size?'?'+params:'')
}

// Link to a Collection, optionally at an Item or passage and one point of a MultiPoint geometry.
export const collectionLink=(collection,item,point)=>routeLink({collection,item,point})

// Rewrite links from earlier versions, which kept the view in the query:
// ?collection=…&item=…, ?story=…&event=…, ?moment=… and ?view=Asset.
function upgradeLegacyLink(){
  const params=new URLSearchParams(location.search)
  const legacy=['collection','item','story','event','moment','view']
  if(!legacy.some(key=>params.has(key)))return
  const route=currentRoute()
  const collection=params.get('collection')??params.get('story')??route.collection
  const item=params.get('item')??params.get('event')??params.get('moment')??route.item
  const assets=['Asset','Gallery'].includes(params.get('view'))||route.assets
  for(const key of legacy)params.delete(key)
  // Without an extra browser history entry.
  history.replaceState(history.state,'',pathFor(collection,item,assets)+(params.size?'?'+params:''))
}

export function currentCollection(collections){
  const id=currentRoute().collection
  if(!id)return
  // ?collections=<url> picks between Collections whose Markdown shares a legacy key.
  const params=new URLSearchParams(location.search)
  return collections.find(c=>c.id===id)||
    collections.find(c=>c.markdown?.key===id&&(!params.has('collections')||c.url===params.get('collections')))
}

export function setupNavigation(render){
  upgradeLegacyLink()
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

// The picker is always shown. All opens the overview, or every Collection's assets.
export function updatePicker(container,collections,current,assets){
  container.hidden=false
  const picker=container.querySelector('select')
  const title=current?.title??'All'
  function destination(collection){
    return routeLink({collection,assets})
  }
  container.classList.toggle('all',!current)
  container.style.setProperty('--collection-color',current?displayColor(current):'')
  container.querySelector('strong').textContent=title
  picker.title=title
  picker.disabled=!collections.length
  const options=collections.map(collection=>new Option(collection.title,destination(collection)))
  options.unshift(new Option('All',destination()))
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
