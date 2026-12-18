import {markerColors} from './colors.js'
import {isRoute,visualCOG} from '../stac.js'
import {collectionLink} from './navigation.js'
import {$,isPlainClick} from './dom.js'

// The map, its status line and its Follow control.
const box=$('#map'),controls=$('#controls'),follow=$('#follow'),status=$('#status')
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)')
const empty={type:'FeatureCollection',features:[]}
// scripts/test.js reads this live binding through main.js.
export let map
let Marker,ready,popup,deferredFit,pendingFit,pointFocus,collection,extent,shown,generation=0
let items=[],collections=[],visit=()=>{},jump=()=>{}
const counts=[]

const pointsOf=geometry=>geometry?.type==='MultiPoint'?geometry.coordinates:
  geometry?.type==='Point'?[geometry.coordinates]:[]

function pointIndex(geometry,coordinates){
  if(!coordinates)return -1
  return pointsOf(geometry).findIndex(p=>p[0]===coordinates[0]&&p[1]===coordinates[1])
}

const locations=d=>d.passages.filter(f=>f.geometry)

// The Collection's spatial extent as a polygon, for a Collection with no located Items.
function extentBox(d){
  const b=d.source.doc.extent?.spatial?.bbox?.[0]
  if(b?.length!==4&&b?.length!==6)return
  const [w,s,e,n]=b.length===6?[b[0],b[1],b[3],b[4]]:b
  if(![w,s,e,n].every(Number.isFinite))return
  return {type:'Polygon',coordinates:[[[w,s],[e,s],[e,n],[w,n],[w,s]]]}
}

// items: catalog Items for the overview. collections: the catalog's Collections; those whose Items
// the overview skips show their extent. visit(href) opens a link, jump(id) selects a passage.
export function setupMap(options){
  ({items,collections=[],visit,jump}=options)
}

function resize(){
  if(!map||!box.offsetHeight)return
  const canvas=map.getCanvas()
  if(canvas.clientWidth!==box.clientWidth||canvas.clientHeight!==box.clientHeight){
    // Resizing clears the canvas. Redraw now so the cleared frame is never painted.
    map.resize().redraw()
  }
  if(deferredFit){
    fit(deferredFit)
    deferredFit=null
  }
}
new ResizeObserver(resize).observe(box)

// Keep page scrolling over the pinned map. Trackpad pinches arrive as Ctrl+wheel.
box.addEventListener('wheel',e=>{
  if(collection && !e.ctrlKey)e.stopPropagation()
},{capture:true,passive:true})

// Follow is a toggle button. Moving the map by hand releases it.
const setFollowing=on=>follow.setAttribute('aria-pressed',String(on))
export const following=()=>follow.getAttribute('aria-pressed')==='true'

// Following again returns to the passage being read, or to the whole collection at its title.
follow.onclick=()=>{
  if(following())return setFollowing(false)
  setFollowing(true)
  if(shown)showPassage(shown,true)
  else if(map&&extent)fit(extent)
}

function openPopup(lib,lngLat,choices){
  popup?.remove()
  const links=document.createElement('nav')
  links.className='map-choices'
  links.setAttribute('aria-label','Items at this location')
  for(const {collection,item,href} of choices){
    const link=document.createElement('a')
    link.textContent=item.title+' · '+collection.title
    link.href=href
    link.onclick=e=>{
      if(!isPlainClick(e))return
      e.preventDefault()
      visit(link.href)
    }
    links.append(link)
  }
  popup=new lib.Popup({offset:12}).setLngLat(lngLat).setDOMContent(links).addTo(map)
}

// The library and its styles download together. main.js starts this while the catalog loads.
let library
export const loadLibrary=()=>library??=Promise.all([import('maplibre-gl'),import('maplibre-gl/dist/maplibre-gl.css')])
  .then(([{default:lib}])=>lib)
  .catch(error=>{library=null;throw error})

// deck.gl and the COG reader load with the first visual GeoTIFF, not with the map.
// A COG reprojects on the GPU. EPSG codes proj4 does not ship, such as 2193, are fetched from epsg.io once.
let imageryCode,overlay,imageryHref=null
const imageryLibrary=()=>imageryCode??=Promise.all([import('@deck.gl/mapbox'),import('@developmentseed/deck.gl-geotiff')])
  .catch(error=>{imageryCode=null;throw error})

// Draw one COG under the outlines and markers, or clear the imagery when asset is missing.
async function showImagery(asset){
  const href=asset?.href??null
  if(href===imageryHref)return
  imageryHref=href
  if(!href){
    overlay?.setProps({layers:[]})
    return
  }
  try{
    const [{MapboxOverlay},{COGLayer}]=await imageryLibrary()
    if(imageryHref!==href||!map)return
    if(!overlay){
      overlay=new MapboxOverlay({interleaved:true,layers:[],onError:error=>{
        console.error(error)
        status.textContent='Imagery unavailable'
      }})
      map.addControl(overlay)
    }
    overlay.setProps({layers:[new COGLayer({id:'imagery',source:href,beforeId:'track-area'})]})
  }catch(error){
    console.error(error)
    if(imageryHref===href)status.textContent='Imagery unavailable'
  }
}

// The muted OpenStreetMap base shared by the main map and the asset locator.
const tileSource={
  type:'raster',tileSize:256,maxzoom:19,
  tiles:['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
  attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
}
const baseLayers=theme=>[
  {id:'paper',type:'background',paint:{'background-color':theme.getPropertyValue('--map-background').trim()}},
  // The reader fades the tiles further. Switch at once: the default 300ms transition shows full color first.
  {id:'tiles',type:'raster',source:'tiles',paint:{
    'raster-saturation':-0.57,'raster-contrast':-0.06,
    'raster-saturation-transition':{duration:0},'raster-opacity-transition':{duration:0}}},
]

async function init(){
  const lib=await loadLibrary()
  const theme=getComputedStyle(box)
  const routeColor=theme.getPropertyValue('--route-color').trim()
  map=new lib.Map({container:box,trackResize:false,attributionControl:{compact:false},center:[0,18],zoom:1,style:{version:8,sources:{
    tiles:tileSource,
    items:{type:'geojson',data:empty},tracks:{type:'geojson',data:empty}},layers:[
    ...baseLayers(theme),
    {id:'track-area',type:'fill',source:'tracks',filter:['==','$type','Polygon'],paint:{'fill-color':routeColor,'fill-opacity':0.15}},
    {id:'line',type:'line',source:'tracks',filter:['!=','$type','Point'],paint:{'line-width':5,'line-color':routeColor}},
    // Imagery Items are outlined only, so the fill doesn't tint the picture. The clear fill still takes clicks.
    {id:'item-area',source:'items',type:'fill',filter:['==','$type','Polygon'],paint:{'fill-color':['get','color'],'fill-opacity':['case',['has','imagery'],0,0.2]}},
    {id:'item-line',source:'items',type:'line',filter:['!=','$type','Point'],paint:{'line-width':4,'line-color':['get','color']}},
    {id:'item-point',source:'items',type:'circle',filter:['==','$type','Point'],paint:{
      'circle-color':['get','color'],
      'circle-stroke-color':['get','outline'],'circle-stroke-width':3,
      'circle-radius':9}},
    {id:'points',type:'circle',source:'tracks',filter:['==','$type','Point'],paint:{'circle-radius':7,'circle-color':routeColor}},
    // The fill is the center dot. The stroke supplies the collection color.
    {id:'active-item',source:'items',type:'circle',filter:['==','ref',''],paint:{
      'circle-radius':5,'circle-color':['get','outline'],
      'circle-stroke-width':11,'circle-stroke-color':['get','color']}}
  ]}})
  Marker=lib.Marker
  map.addControl(new lib.NavigationControl({showCompass:false}))
  map.on('click',e=>{
    const hits=map.queryRenderedFeatures(e.point,{layers:['item-point','item-line','item-area']})
    // Overlapping circles can return several points from the same Item.
    const distance=f=>f.geometry.type==='Point'?map.project(f.geometry.coordinates).dist(e.point):Infinity
    hits.sort((a,b)=>distance(a)-distance(b))
    const [hit]=hits
    if(!hit)return
    if(!collection){
      const box=hits.find(f=>f.properties.extent)
      if(box&&!hits.some(f=>f.properties.ref)){
        const target=collections.find(c=>c.url===box.properties.extent)
        if(target)visit(collectionLink(target))
        return
      }
      const nearest=new Map()
      for(const {properties:{ref,point}} of hits){
        if(!nearest.has(ref))nearest.set(ref,point)
      }
      const choices=items.filter(item=>nearest.has(item.url)).flatMap(item=>
        item.collections.map(collection=>({collection,item,href:collectionLink(collection,item,nearest.get(item.url))})))
      if(choices.length===1)visit(choices[0].href)
      else if(choices.length)openPopup(lib,e.lngLat,choices)
      return
    }
    const active=$('[data-passage][aria-current]')?.dataset.passage
    const target=hits.find(f=>f.properties.ref!==active&&distance(f)===distance(hit))||hit
    const {ref,point}=target.properties
    const passage=collection.passages.find(f=>f.id===ref)
    if(!passage)return
    const coordinates=passage.geometry.type==='MultiPoint'?passage.geometry.coordinates[point]:null
    pointFocus=coordinates?{id:ref,coordinates}:null
    history.replaceState(history.state,'',collectionLink(collection,passage,point))
    jump(ref)
  })
  map.on('movestart',e=>{if(e.originalEvent)setFollowing(false)})
  await new Promise(resolve=>map.once('style.load',resolve))
}

// Resolves once the map can draw. A failed load is cleared so the next view retries it.
export const mapReady=()=>ready??=init().catch(error=>{ready=null;throw error})

function draw(data,focus=true){
  map.getSource('tracks').setData(data)
  if(focus)fit(data)
}

function bounds(data){
  // Update the extremes in place. Long GPX tracks can have many thousands of points.
  let west=Infinity,south=Infinity,east=-Infinity,north=-Infinity
  function extend(o){
    if(Array.isArray(o)){
      if(typeof o[0]==='number'){
        if(o[0]<west)west=o[0]
        if(o[0]>east)east=o[0]
        if(o[1]<south)south=o[1]
        if(o[1]>north)north=o[1]
      }else for(const child of o)extend(child)
    }else if(o)extend(o.geometry||o.coordinates||o.features||o.geometries)
  }
  extend(data)
  return [west,south,east,north]
}

function mapFeatures(d){
  return locations(d).flatMap(location=>{
    const properties={...markerColors(d),ref:location.id}
    if(visualCOG(d.items.find(item=>item.id===location.id)))properties.imagery=true
    const geometry=location.geometry
    if(geometry.type!=='MultiPoint')return [{type:'Feature',geometry,properties}]
    return geometry.coordinates.map((coordinates,point)=>({
      type:'Feature',geometry:{type:'Point',coordinates},properties:{...properties,point}
    }))
  })
}

function fit(data){
  if(box.hidden){deferredFit=data;return}
  // Points alone stop at a regional zoom, so close stops do not zoom to street level.
  // Areas and lines can zoom in until they fill the map.
  const outline=g=>g.type==='GeometryCollection'?g.geometries.some(outline):
    ['Polygon','MultiPolygon','LineString','MultiLineString'].includes(g.type)
  const maxZoom=outline(data)?18:collection?8:13
  if(data.type==='Point'){
    // Glide like fitBounds does, zooming out on the way when the next point is far.
    if(reducedMotion.matches)map.jumpTo({center:data.coordinates,zoom:maxZoom})
    else map.flyTo({center:data.coordinates,zoom:maxZoom,maxDuration:1600})
    return
  }
  const area=bounds(data)
  const inset=Math.min(58,Math.floor(box.clientHeight*.34))
  const padding=collection?{top:inset,bottom:32,left:32,right:32}:{top:20,bottom:38,left:24,right:24}
  if(data.type==='MultiPoint'){
    // Keep the points clear of the location controls, on either side, and of the zoom buttons.
    if(controls.clientWidth<box.clientWidth/2){
      const onRight=controls.offsetLeft>box.clientWidth/2
      padding.left=onRight?32:controls.offsetLeft+controls.offsetWidth+20
      padding.right=onRight?box.clientWidth-controls.offsetLeft+20:60
      padding.top=27
      padding.bottom=30
    }else padding.top=controls.offsetTop+controls.offsetHeight+30
  }
  if(area.every(Number.isFinite))map.fitBounds(area,{padding,maxZoom,duration:reducedMotion.matches?0:650})
}

function overview(){
  map.setFilter('active-item',['==','ref',''])
  const features=[],places=new Map()
  for(const item of items){
    const geometry=item.geometry
    if(!geometry)continue
    const properties={...markerColors(item.collections[0]),ref:item.url}
    if(visualCOG(item))properties.imagery=true
    const points=pointsOf(geometry)
    if(!points.length)features.push({type:'Feature',geometry,properties})
    for(const [index,coordinates] of points.entries()){
      const key=coordinates.slice(0,2).join(',')
      if(!places.has(key))places.set(key,{coordinates,urls:new Set()})
      const {urls}=places.get(key)
      if(urls.has(item.url))continue
      urls.add(item.url)
      features.push({type:'Feature',geometry:{type:'Point',coordinates},
        properties:geometry.type==='MultiPoint'?{...properties,point:index}:properties})
    }
  }
  for(const d of collections){
    const geometry=!d.inOverview&&extentBox(d)
    if(geometry)features.push({type:'Feature',geometry,properties:{...markerColors(d),extent:d.url}})
  }
  for(const {coordinates,urls} of places.values()){
    if(urls.size<2)continue
    const element=document.createElement('span')
    element.className='item-count'
    element.textContent=urls.size
    counts.push(new Marker({element}).setLngLat(coordinates).addTo(map))
  }
  map.getSource('items').setData({...empty,features})
  draw(empty,false)
  if(features.length)fit({...empty,features})
  status.textContent=features.length?'':'No mapped items'
}

export const closePopup=()=>popup?.remove()

// Switch to a collection, or to the overview when d is undefined. Starts loading the map.
export function setCollection(d){
  generation++
  showImagery(null)
  cancelAnimationFrame(pendingFit)
  collection=d
  deferredFit=null
  pointFocus=null
  shown=null
  const stops=d?locations(d).map(f=>f.geometry):[]
  extent=stops.length>1?{type:'GeometryCollection',geometries:stops}:stops[0]||(d&&extentBox(d))
  follow.hidden=!d||(!stops.length&&!d.items.some(item=>item.assets.some(isRoute)))
  setFollowing(true)
  status.textContent=''
  mapReady()
}

// Draw the view chosen by setCollection, or the overview. Returns false if the map failed or the view changed meanwhile.
export async function drawView(){
  const current=generation
  try{
    await mapReady()
    if(current!==generation)return false
    for(const marker of counts.splice(0))marker.remove()
    // Switching views can change the map size before ResizeObserver runs.
    if(map.getCanvas().clientHeight!==box.clientHeight)resize()
    // Fade the base map further while reading, so the story and its route stand out.
    map.setPaintProperty('tiles','raster-saturation',collection?-0.85:-0.57)
    map.setPaintProperty('tiles','raster-opacity',collection?0.75:1)
    if(!collection){
      overview()
      return true
    }
    let features=mapFeatures(collection)
    if(!features.length&&extent)features=[{type:'Feature',geometry:extent,properties:markerColors(collection)}]
    map.setFilter('active-item',['==','ref',''])
    map.getSource('items').setData({...empty,features})
    draw(empty,false)
    status.textContent=features.length?'':'Location pending'
    if(extent)fit(extent)
    return true
  }catch(e){
    console.error(e)
    status.textContent='Map unavailable'
    return false
  }
}

// Highlight one point of a MultiPoint item, as chosen by a link or a map click.
export function focusPoint(id,coordinates){
  pointFocus={id,coordinates}
}

export function showPassage(passage,explicit){
  shown=passage
  if(!map?.getSource('items'))return
  const imagery=visualCOG(collection?.items.find(item=>item.id===passage.id))
  showImagery(imagery)
  if(pointFocus?.id!==passage.id)pointFocus=null
  // Over imagery, an outline's corners would hide the picture, so only points are marked.
  const filter=imagery?['all',['==','ref',passage.id],['==','$type','Point']]:['==','ref',passage.id]
  const index=passage.geometry?.type==='MultiPoint'?pointIndex(passage.geometry,pointFocus?.coordinates):-1
  map.setFilter('active-item',index>=0?['all',filter,['==','point',index]]:filter)
  // The timeline names the passage. The status line is for map messages only.
  status.textContent=''
  cancelAnimationFrame(pendingFit)
  if(!passage.geometry || (!explicit && !following()))return
  const geometry=pointFocus?{type:'Point',coordinates:pointFocus.coordinates}:passage.geometry
  pendingFit=requestAnimationFrame(()=>fit(geometry))
}

// The reader scrolled back to the collection title.
export function showWholeCollection(){
  cancelAnimationFrame(pendingFit)
  pointFocus=null
  shown=null
  if(!map?.getSource('items'))return
  showImagery(null)
  map.setFilter('active-item',['==','ref',''])
  if(!extent||!following())return
  draw(empty,false)
  status.textContent=''
  fit(extent)
}

export function showRoute(data,{manual,title}){
  draw(data,manual||!pointFocus)
  status.textContent=title||'Route selected'
}
