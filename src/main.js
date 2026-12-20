import './styles/site.css'
import {loadCatalog,maxCollections,visualCOG} from './stac.js'
import {period} from './dates.js'
import {$} from './ui/dom.js'
import {icon} from './ui/icons.js'
import {mapDivider} from './ui/map-divider.js'
import {rollOverflow} from './ui/title-roll.js'
import {timelineSort} from './ui/timeline-sort.js'
import {timeline} from './ui/timeline.js'
import {setupGallery} from './ui/gallery.js'
import {setupViewer} from './ui/viewer.js'
import {catalogURL,setupNavigation,currentCollection,currentRoute,collectionLink,routeLink,updateNavigation,query} from './ui/navigation.js'
import * as mapView from './ui/map-view.js'

// scripts/test.js imports the live map binding.
export {map} from './ui/map-view.js'

const panel=$('#panel'),results=$('#results'),header=$('header'),warnings=$('#warnings'),detail=$('#detail')
const timelineHost=$('#timeline'),collectionTitle=$('#collection-title'),readerView=$('main')
// Catalog state.
let catalog,collections=[],items=[],gallery,viewer,sorter,visit
// Set when the first Collection loads, with the Markdown parser and sanitizer it needs for descriptions.
let renderCollection
// View state. version invalidates a render that a newer one has replaced.
let selected,reading,dial,version=0,requestId=0,archiveScroll=0,lastScroll=0

// The fixed header and reader panel leave room for themselves with these heights.
function syncHeights(){
  for(const [element,name] of [[header,'--header-height'],[panel,'--panel-height']]){
    document.documentElement.style.setProperty(name,element.getBoundingClientRect().height+'px')
  }
}
const heights=new ResizeObserver(syncHeights)
heights.observe(header,{box:'border-box'})
heights.observe(panel,{box:'border-box'})
const timelineRows=()=>timelineHost.querySelector('.collection-rows')||timelineHost
const syncDivider=mapDivider(panel,$('#map'),$('#controls'),$('#map-divider'))

const rollTitle=rollOverflow(collectionTitle)

function showCatalog(collection){
  const title=collection.title?.trim()||collection.id||'STAC Collection Viewer'
  document.title=title
  const text=document.createElement('span')
  text.textContent=title
  collectionTitle.replaceChildren(text)
  rollTitle()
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
  viewer=setupViewer((path,jump)=>visit(path,jump))
  gallery=setupGallery(collections,(path,jump)=>visit(path,jump),viewer)
  mapView.setupMap({items,collections,visit:href=>visit(href),jump:id=>reading?.jump(id)})
}

// Keep the address on the Item being read, without adding history entries.
// A link already on this Item keeps its query, such as ?point.
function syncPath(passage){
  const route=currentRoute()
  if(!selected||route.collection!==selected.id||route.item===(passage?.id??null))return
  history.replaceState(history.state,'',collectionLink(selected,passage))
}

function showPassage(passage,explicit){
  syncPath(passage)
  dial?.selectPassage(passage)
  mapView.showPassage(passage,explicit)
}

const mapCallbacks={
  ready:mapView.mapReady,
  following:mapView.following,
  showPassage,
  showWholeCollection(){
    syncPath(null)
    mapView.showWholeCollection()
  },
  showRoute:mapView.showRoute,
  // A story image links into the Collection's Asset view: to its tile, or with view, to the
  // preview, named as the Asset view names it.
  assetLink(asset,view){
    const url=new URL(routeLink({collection:selected,assets:true}),location.href)
    if(view){
      if(asset.item)url.searchParams.set('item',asset.item.id)
      url.searchParams.set('asset',asset.key||asset.href)
    }
    return url.pathname+query(url.searchParams)
  },
  // The Asset view reads readAsset from history state and scrolls to that tile.
  showAsset(asset){
    visit(mapCallbacks.assetLink(asset,false))
    history.replaceState({...history.state,readAsset:{href:asset.href}},'')
  },
  viewAssets:(assets,index)=>viewer.open(assets,index),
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
  const id=currentRoute().item
  const passage=d.passages.find(f=>f.id===id)
  if(!passage)return
  const {geometry}=passage,index=params.get('point')
  const coordinates=geometry?.type==='MultiPoint'&&/^\d+$/.test(index??'')&&geometry.coordinates[Number(index)]
  if(coordinates)mapView.focusPoint(id,coordinates)
  return id
}

// Resolve ?asset={key} to the image it names in the linked Item, or in the Collection itself.
function linkedAsset(d,itemId,key){
  const asset=key&&d.imageAssets.find(a=>a.key===key&&a.item?.id===itemId)
  return asset&&results.querySelector(`[data-asset="${CSS.escape(asset.href)}"]`)
}

// The Markdown parser and sanitizer load with the first Collection, not with the overview.
// A failed load is cleared so the next visit retries it, as catalog.loadItems does.
let readerCode
const readerModule=()=>readerCode??=import('./ui/collection-view.js').catch(error=>{readerCode=null;throw error})

const problem=()=>[
  catalog.truncated&&`Showing the first ${maxCollections} collections.`,
  catalog.warnings.length&&'Some catalog resources could not be loaded.'
].filter(Boolean).join(' ')

async function loadSelected(request){
  const collection=currentCollection(collections)
  if(!collection)return
  // Both loads are memoized, so a Collection already loaded resolves before this can paint.
  warnings.textContent='Loading collection…'
  try{
    const [view]=await Promise.all([readerModule(),catalog.loadItems(collection)])
    renderCollection=view.renderCollection
    if(request===requestId)warnings.textContent=problem()
    return collection
  }catch(error){
    if(request!==requestId)return
    console.error(error)
    warnings.textContent='Could not load this collection. Select it again to retry.'
  }
}

// Redraw the overview's timeline and map with Items that arrived after it was drawn.
function refreshOverview(){
  warnings.textContent=problem()
  archiveScroll=timelineRows().scrollTop
  dial?.disconnect()
  showTimeline()
  mapView.drawView()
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
    try{
      await catalog.loadAllItems()
      // Individually linked Items can be slow. The overview draws now and adds them when they
      // arrive. The Asset view waits, so its grid does not change under the reader.
      const more=catalog.moreItems()
      if(more&&currentRoute().assets)await more
      else more?.then(()=>{if(request===requestId)refreshOverview()},error=>console.error(error))
    }catch(error){console.error(error)}
    if(request!==requestId)return
    warnings.textContent=problem()
  }
  document.title=d?d.title+' · '+collectionTitle.textContent:collectionTitle.textContent
  updateNavigation(collections,d)
  document.documentElement.classList.toggle('overview',!d&&!currentRoute().assets)
  // A Collection with GeoTIFF imagery starts with a larger map. Vector stories keep the default.
  document.documentElement.classList.toggle('imagery',Boolean(d?.items.some(visualCOG)))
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
  // Switching views resizes the header, as on phones where the overview shows the title and tabs.
  // The observer would update the heights only after the map has fitted to the old size.
  syncHeights()
  if(d){
    reading=renderCollection(d,results,mapCallbacks)
    const params=new URLSearchParams(location.search)
    const passageId=linkedPassage(d,params)
    const asset=linkedAsset(d,passageId,params.get('asset'))
    if(passageId||asset)reading.jump(passageId,asset)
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
  if(route.collection)readerModule().catch(()=>{})
  // The Asset view shows while the catalog loads, so the empty map never flashes.
  const assetView=$('#gallery')
  if(route.assets){
    readerView.hidden=true
    assetView.hidden=false
    $('#asset-grid').textContent='Loading assets…'
  }
  try{await load()}catch(e){
    console.error(e)
    readerView.hidden=false
    assetView.hidden=true
    results.textContent='Catalog unavailable.'
    panel.hidden=true
    return
  }
  visit=setupNavigation(render)
  render().finally(()=>panel.classList.remove('loading'))
}
start()
