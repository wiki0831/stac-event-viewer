import './styles/site.css'
import {loadCatalog,CollectionLimitError} from './stac.js'
import {period} from './dates.js'
import {$} from './ui/dom.js'
import {icon} from './ui/icons.js'
import {mapDivider} from './ui/map-divider.js'
import {timelineSort} from './ui/timeline-sort.js'
import {timeline} from './ui/timeline.js'
import {setupGallery} from './ui/gallery.js'
import {catalogURL,setupNavigation,currentCollection,currentRoute,collectionLink,updateNavigation} from './ui/navigation.js'
import * as mapView from './ui/map-view.js'

// scripts/test.js imports the live map binding.
export {map} from './ui/map-view.js'

const panel=$('#panel'),results=$('#results'),header=$('header'),warnings=$('#warnings'),detail=$('#detail')
const timelineHost=$('#timeline'),collectionTitle=$('#collection-title'),readerView=$('main')
// Catalog state.
let catalog,collections=[],items=[],gallery,sorter,visit
// Set when the first Collection loads, with the Markdown parser and sanitizer it needs.
let renderCollection
const cache=new Map()
// View state. version invalidates a render that a newer one has replaced.
let selected,reading,dial,version=0,requestId=0,archiveScroll=0,lastScroll=0

new ResizeObserver(()=>{
  panel.style.setProperty('--header-height',header.getBoundingClientRect().height+'px')
}).observe(header,{box:'border-box'})
const timelineRows=()=>timelineHost.querySelector('.collection-rows')||timelineHost
const syncDivider=mapDivider(panel,$('#map'),$('#controls'),$('#map-divider'))

function showCatalog(collection){
  const title=collection.title?.trim()||collection.id||'STAC Collection Viewer'
  document.title=title
  collectionTitle.textContent=title
  collectionTitle.title=collection.description||''
  $('meta[name="description"]').content=collection.description||''
}

async function load(){
  results.textContent='Loading collections…'
  catalog=await loadCatalog(catalogURL())
  collections=catalog.collections
  items=catalog.items
  sorter=timelineSort(collections,()=>{
    gallery.updateLinks()
    updateNavigation(collections,selected)
  })
  showCatalog(catalog.root)
  gallery=setupGallery(collections,(path,jump)=>visit(path,jump))
  mapView.setupMap({items,visit:href=>visit(href),jump:id=>reading?.jump(id)})
}

function showPassage(passage,explicit){
  dial?.selectPassage(passage)
  mapView.showPassage(passage,explicit)
}

const mapCallbacks={
  ready:mapView.mapReady,
  following:mapView.following,
  showPassage,
  showWholeCollection:mapView.showWholeCollection,
  showRoute:mapView.showRoute,
}

function showTimeline(){
  dial=timeline(timelineHost,{collections,selected,items,sorter,
    open:(collection,item)=>visit(collectionLink(collection,item)),
    jump:id=>reading?.jump(id)})
  if(!selected)timelineRows().scrollTop=archiveScroll
}

function showDetail(d){
  detail.replaceChildren()
  if(!d)return
  const heading=document.createElement('h2')
  heading.textContent=d.title
  const dates=document.createElement('span')
  dates.className='dates'
  dates.innerHTML=icon('date')
  dates.append(period(d))
  detail.append(heading,dates)
}

function updatePanel(){
  if(!selected||readerView.hidden)return
  // Clamp Safari's rubber-band scrolling and ignore small direction changes.
  const position=Math.max(0,Math.min(window.scrollY,document.documentElement.scrollHeight-innerHeight))
  const pastTitle=detail.getBoundingClientRect().bottom<=timelineHost.getBoundingClientRect().bottom
  if(!pastTitle || position===0 || Math.abs(position-lastScroll)>=8){
    panel.classList.toggle('reading',Boolean(pastTitle && position>lastScroll))
    lastScroll=position
  }
  reading?.track()
}
window.addEventListener('scroll',updatePanel,{passive:true})

// Resolve /items/{id}?point=n to a passage, focusing one point of a MultiPoint Item.
function linkedPassage(d,params){
  const itemId=currentRoute().item
  const passageId=d.passageIds.get(itemId)
  const index=params.get('point')
  if(!passageId||!/^\d+$/.test(index ?? ''))return passageId
  const geometry=d.items.find(item=>item.id===itemId)?.geometry||d.passages.find(f=>f.id===passageId)?.geometry
  const coordinates=geometry?.type==='MultiPoint'&&geometry.coordinates[Number(index)]
  if(!coordinates)return passageId
  const matches=d.passages.filter(f=>d.itemByPassage.get(f.id)===itemId&&mapView.pointIndex(f.geometry,coordinates)>=0)
  const match=matches.find(f=>f.geometry.type==='Point')||matches[0]
  const id=match?.id||passageId
  mapView.focusPoint(id,coordinates)
  return id
}

const collectionModules=()=>[import('./collection.js'),import('./ui/collection-view.js')]

const problem=()=>catalog.warnings.length?'Some catalog resources could not be loaded.':''

async function loadSelected(request){
  const collection=currentCollection(collections)
  if(!collection)return
  if(!cache.has(collection)){
    warnings.textContent='Loading collection…'
    // The Markdown parser and sanitizer load with the first Collection, not with the overview.
    const loaded=Promise.all([...collectionModules(),catalog.loadItems(collection)])
    cache.set(collection,loaded.then(([{loadCollection},view])=>{
      renderCollection=view.renderCollection
      return loadCollection(collection)
    }).catch(error=>{
      cache.delete(collection)
      throw error
    }))
  }
  try{
    const d=await cache.get(collection)
    if(request===requestId)warnings.textContent=d.warnings.length?'Some collection assets could not be loaded.':''
    return d
  }catch(error){
    if(request!==requestId)return
    console.error(error)
    warnings.textContent='Could not load this collection. Select it again to retry.'
  }
}

// jump: scroll to the linked passage even when the Collection is already open.
async function render(jump=false){
  mapView.closePopup()
  const request=++requestId
  sorter.apply(new URLSearchParams(location.search).get('sortby'))
  warnings.textContent=problem()
  const d=await loadSelected(request)
  if(request!==requestId)return
  // The overview and the all-Collections gallery show every Item, so load them only here.
  if(!d){
    try{await catalog.loadAllItems()}catch(error){console.error(error)}
    if(request!==requestId)return
    warnings.textContent=problem()
  }
  document.title=d?d.title+' · '+collectionTitle.textContent:collectionTitle.textContent
  updateNavigation(collections,d)
  if(gallery.sync(d,jump!==true&&d===selected&&version>0))return
  if(!selected)archiveScroll=timelineRows().scrollTop
  const token=++version
  dial?.disconnect()
  reading?.disconnect()
  reading=dial=null
  selected=d
  mapView.setCollection(d)
  panel.classList.toggle('pinned',Boolean(d))
  document.body.classList.toggle('archive',!d)
  syncDivider(Boolean(d))
  showDetail(d)
  window.scrollTo(0,0)
  updatePanel()
  showTimeline()
  if(d){
    reading=renderCollection(d,results,mapCallbacks)
    const params=new URLSearchParams(location.search)
    const photo=params.get('photo')
    const passageId=linkedPassage(d,params)
    const found=photo&&reading.jumpPhoto(photo)
    if(!found&&passageId)reading.jump(passageId)
  }else results.textContent=collections.length?'':'No collections found.'
  if(!await mapView.drawView()||token!==version||!d)return
  reading?.track()
  const active=$('[data-passage][aria-current]')?.dataset.passage
  const current=active&&d.passages.find(f=>f.id===active)
  if(current)showPassage(current,false)
}

async function start(){
  // Download code the first view needs while the catalog loads, instead of after it.
  // Failures are ignored here: the real load retries and reports them. The Asset view has no map.
  const route=currentRoute()
  if(!route.assets)mapView.loadLibrary().catch(()=>{})
  if(route.collection)Promise.all(collectionModules()).catch(()=>{})
  try{await load()}catch(e){
    console.error(e)
    results.textContent=e instanceof CollectionLimitError?e.message:'Catalog unavailable.'
    panel.hidden=true
    return
  }
  visit=setupNavigation(render)
  render()
}
start()
