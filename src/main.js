import {mapDivider} from './ui/map-divider.js'
import {timelineSort} from './ui/timeline-sort.js'
import {catalogURL,setupNavigation,currentStory,storyLink,updateNavigation} from './ui/navigation.js'
import {markerColors} from './ui/colors.js'
import {period,eventDate,reader,scrollToPassage,atCollectionTitle} from './ui/events.js'
import {timeline} from './ui/timeline.js'
import {loadCatalog,read,resolveHref,CollectionLimitError} from './stac.js'
import {icon} from './ui/icons.js'
import './styles/site.css'
import {marked} from 'marked'
import purify from 'dompurify'
import {gpx} from '@tmcw/togeojson'
import {setupGallery} from './ui/gallery.js'
import {loadStory} from './ui/reader-items.js'
import {$,isPlainClick} from './ui/dom.js'

const panel=$('#panel'),results=$('#results'),header=$('header'),mapBox=$('#map')
const follow=$('#follow'),status=$('#status'),warnings=$('#warnings'),detail=$('#detail')
const timelineHost=$('#timeline'),allStops=$('#all-stops'),collectionTitle=$('#collection-title')
const readerView=$('main'),controls=$('#controls')
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)')
const empty={type:'FeatureCollection',features:[]}
// Catalog state.
let stories=[],events=[],problem='',gallery,sorter,visit
const cache=new Map()
// View state. version invalidates async work from a previous render.
let selected,reading,dial,observer,version=0,requestId=0,archiveScroll=0,lastScroll=0
// Map state.
let map,Marker,ready,storyPopup,deferredFit,pendingFit,pointFocus
const counts=[]
const pointsOf=geometry=>geometry?.type==='MultiPoint'?geometry.coordinates:
  geometry?.type==='Point'?[geometry.coordinates]:[]
new ResizeObserver(()=>{
 panel.style.setProperty('--header-height',header.getBoundingClientRect().height+'px')
}).observe(header,{box:'border-box'})
const timelineRows=()=>timelineHost.querySelector('.event-rows')||timelineHost
function resizeMap(){
 if(!map||!mapBox.offsetHeight)return
 const canvas=map.getCanvas()
 if(canvas.clientWidth!==mapBox.clientWidth||canvas.clientHeight!==mapBox.clientHeight){
   // Resizing clears the canvas. Redraw now so the cleared frame is never painted.
   map.resize().redraw()
 }
 if(deferredFit){
   fit(deferredFit)
   deferredFit=null
 }
}
new ResizeObserver(resizeMap).observe(mapBox)
const syncDivider=mapDivider(panel,mapBox,controls,$('#map-divider'))
// Keep page scrolling over the pinned map. Trackpad pinches arrive as Ctrl+wheel.
mapBox.addEventListener('wheel',event=>{
 if(selected && !event.ctrlKey)event.stopPropagation()
},{capture:true,passive:true})

function showCollection(collection){
 const title=collection.title?.trim()||collection.id||'STAC Collection Viewer'
 const description=collection.description||''
 document.title=title
 collectionTitle.textContent=title
 $('meta[name="description"]').content=description
}

async function load(){
 results.textContent='Loading collections…'
 const catalog=await loadCatalog(catalogURL())
 stories=catalog.stories
 sorter=timelineSort(stories,()=>{
   gallery.updateLinks()
   updateNavigation(stories,selected)
 })
 events=catalog.events
 showCollection(catalog.root)
 collectionTitle.title=catalog.root.description||''
 if(catalog.warnings.length)problem='Some catalog resources could not be loaded.'
 gallery=setupGallery(stories,(path,jump)=>visit(path,jump))
}
function locations(d){
 const mapped=d.events.filter(f=>f.geometry)
 return mapped.length?mapped:d.geometry?[d]:[]
}
// scripts/test.js imports the live map binding.
export {map}
async function init(){
 const {default:lib}=await import('maplibre-gl')
 await import('maplibre-gl/dist/maplibre-gl.css')
 const theme=getComputedStyle(mapBox)
 const routeColor=theme.getPropertyValue('--route-color').trim()
 map=new lib.Map({container:'map',trackResize:false,attributionControl:{compact:false},center:[0,18],zoom:1,style:{version:8,sources:{
 tiles:{
   type:'raster',tileSize:256,maxzoom:19,
   tiles:['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
   attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
 },
 events:{type:'geojson',data:empty},tracks:{type:'geojson',data:empty}},layers:[
 {id:'paper',type:'background',paint:{'background-color':theme.getPropertyValue('--map-background').trim()}},
 {id:'tiles',type:'raster',source:'tiles',paint:{'raster-saturation':-0.57,'raster-contrast':-0.06}},
 {id:'line',type:'line',source:'tracks',filter:['==','$type','LineString'],paint:{'line-width':5,'line-color':routeColor}},
 {id:'event-area',source:'events',type:'fill',filter:['==','$type','Polygon'],paint:{'fill-color':['get','color'],'fill-opacity':0.2}},
 {id:'event-line',source:'events',type:'line',filter:['!=','$type','Point'],paint:{'line-width':4,'line-color':['get','color']}},
 {id:'event-point',source:'events',type:'circle',filter:['==','$type','Point'],paint:{
   'circle-color':['get','color'],
   'circle-stroke-color':['get','outline'],'circle-stroke-width':3,
   'circle-radius':9}},
 {id:'points',type:'circle',source:'tracks',filter:['==','$type','Point'],paint:{'circle-radius':7,'circle-color':routeColor}},
 // The fill is the center dot. The stroke supplies the event color.
 {id:'active-event',source:'events',type:'circle',filter:['==','event',''],paint:{
   'circle-radius':5,'circle-color':['get','outline'],
   'circle-stroke-width':11,'circle-stroke-color':['get','color']}}
 ]}})
 Marker=lib.Marker
 map.addControl(new lib.NavigationControl({showCompass:false}))
 map.on('click',e=>{
   const hits=map.queryRenderedFeatures(e.point,{layers:['event-point','event-line','event-area']})
   // Overlapping circles can return several points from the same Item.
   const distance=f=>f.geometry.type==='Point'?map.project(f.geometry.coordinates).dist(e.point):Infinity
   hits.sort((a,b)=>distance(a)-distance(b))
   const [hit]=hits
   if(!hit)return
   if(!selected){
     const nearest=new Map()
     for(const {properties:{event,point}} of hits){
       if(!nearest.has(event))nearest.set(event,point)
     }
     const choices=events.filter(event=>nearest.has(event.url)).flatMap(event=>
       event.stories.map(story=>({story,event,href:storyLink(story,event,nearest.get(event.url))})))
     if(choices.length===1)visit(choices[0].href)
     else if(choices.length){
       storyPopup?.remove()
       const links=document.createElement('nav')
       links.className='map-stories'
       links.setAttribute('aria-label','Items at this location')
       for(const {story,event,href} of choices){
         const link=document.createElement('a')
         link.textContent=event.title+' · '+story.title
         link.href=href
         link.onclick=e=>{
           if(!isPlainClick(e))return
           e.preventDefault()
           visit(link.href)
         }
         links.append(link)
       }
       storyPopup=new lib.Popup({offset:12}).setLngLat(e.lngLat).setDOMContent(links).addTo(map)
     }
     return
   }
   const active=$('[data-event][aria-current]')?.dataset.event
   const target=hits.find(f=>f.properties.event!==active&&distance(f)===distance(hit))||hit
   const {event,point}=target.properties
   const feature=selected.events.find(f=>f.id===event)
   if(!feature)return
   const coordinates=feature.geometry.type==='MultiPoint'?feature.geometry.coordinates[point]:null
   pointFocus=coordinates?{id:event,coordinates}:null
   history.replaceState(history.state,'',storyLink(selected,feature,point))
   reading?.jump(event)
 })
 map.on('movestart',e=>{if(e.originalEvent)follow.checked=false})
 await new Promise(resolve=>map.once('style.load',resolve))
}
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
function mapFeatures(story){
 return locations(story).flatMap(location=>{
   const properties={...markerColors(story),event:location===story?undefined:location.id}
   const geometry=location.geometry
   if(geometry.type!=='MultiPoint')return [{type:'Feature',geometry,properties}]
   return geometry.coordinates.map((coordinates,point)=>({
     type:'Feature',geometry:{type:'Point',coordinates},properties:{...properties,point}
   }))
 })
}
function fit(data){
 if(mapBox.hidden){deferredFit=data;return}
 const maxZoom=['Polygon','MultiPolygon'].includes(data.type)?18:selected?5.5:13
 if(data.type==='Point'){
   map.jumpTo({center:data.coordinates,zoom:maxZoom})
   return
 }
 const box=bounds(data)
 const inset=Math.min(58,Math.floor(mapBox.clientHeight*.34))
 const padding=selected?{top:inset,bottom:32,left:32,right:32}:{top:20,bottom:38,left:24,right:24}
 if(data.type==='MultiPoint'){
   // Leave a clear area between the location controls and the zoom buttons.
   if(controls.clientWidth<mapBox.clientWidth/2){
     padding.left=controls.offsetLeft+controls.offsetWidth+20
     padding.right=60
     padding.top=27
     padding.bottom=30
   }else padding.top=controls.offsetTop+controls.offsetHeight+30
 }
 if(box.every(Number.isFinite))map.fitBounds(box,{padding,maxZoom,duration:reducedMotion.matches?0:650})
}
function overview(){
 if(!map?.getSource('tracks')||selected)return
 map.setFilter('active-event',['==','event',''])
 const features=[],places=new Map()
 for(const event of events){
   const geometry=event.geometry
   if(!geometry)continue
   const properties={...markerColors(event.stories[0]),event:event.url}
   const points=pointsOf(geometry)
   if(!points.length)features.push({type:'Feature',geometry,properties})
   for(const [index,coordinates] of points.entries()){
     const key=coordinates.slice(0,2).join(',')
     if(!places.has(key))places.set(key,{coordinates,urls:new Set()})
     const {urls}=places.get(key)
     if(urls.has(event.url))continue
     urls.add(event.url)
     features.push({type:'Feature',geometry:{type:'Point',coordinates},
       properties:geometry.type==='MultiPoint'?{...properties,point:index}:properties})
   }
 }
 for(const {coordinates,urls} of places.values()){
   if(urls.size<2)continue
   const element=document.createElement('span')
   element.className='event-count'
   element.textContent=urls.size
   counts.push(new Marker({element}).setLngLat(coordinates).addTo(map))
 }
 map.getSource('events').setData({...empty,features})
 draw(empty,false)
 if(features.length)fit({...empty,features})
 status.textContent=features.length?'':'No mapped items'
}
function pointIndex(geometry,coordinates){
 if(!coordinates)return -1
 return pointsOf(geometry).findIndex(p=>p[0]===coordinates[0]&&p[1]===coordinates[1])
}
function showEvent(feature,explicit){
 dial?.selectEvent(feature)
 if(!map?.getSource('events'))return
 const p=feature.properties
 if(pointFocus?.id!==feature.id)pointFocus=null
 const filter=['==','event',feature.id]
 const index=feature.geometry?.type==='MultiPoint'?pointIndex(feature.geometry,pointFocus?.coordinates):-1
 map.setFilter('active-event',index>=0?['all',filter,['==','point',index]]:filter)
 status.textContent=feature.geometry?p.title:''
 cancelAnimationFrame(pendingFit)
 if(!feature.geometry || (!explicit && !follow.checked))return
 const geometry=pointFocus?{type:'Point',coordinates:pointFocus.coordinates}:feature.geometry
 pendingFit=requestAnimationFrame(()=>fit(geometry))
}
function validRoute(data){
 const line=points=>Array.isArray(points)&&points.length>=2&&points.every(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[1])<=90)
 switch(data?.type){
 case 'FeatureCollection':return Array.isArray(data.features)&&data.features.length&&data.features.every(validRoute)
 case 'Feature':return validRoute(data.geometry)
 case 'LineString':return line(data.coordinates)
 case 'MultiLineString':return data.coordinates.length&&data.coordinates.every(line)
 default:return false
 }
}
async function loadRoute({asset,url}){
 const xml=asset.kind==='gpx'
 const body=asset.data??await read(url,!xml)
 const data=xml?gpx(new DOMParser().parseFromString(body,'application/xml')):body
 if(!validRoute(data))throw Error('Invalid route')
 return data
}

function renderStory(d,token,extent){
 const article=document.createElement('article')
 const eventsById=new Map(d.events.map(event=>[event.id,event]))
 let words=0
 for(const {kind,asset,key,chunk} of d.blocks){
 if(kind==='markdown'){
 // A template is inert: images load only after their URLs are resolved and they are marked lazy.
 const template=document.createElement('template')
 template.innerHTML=purify.sanitize(marked.parse(chunk),{USE_PROFILES:{html:true},FORBID_TAGS:['style','form','input','button'],FORBID_ATTR:['style','id','class','srcset']})
 for(const img of template.content.querySelectorAll('img')){
   try{img.loading='lazy';img.src=resolveHref(img.getAttribute('src'),d.md)}catch{img.replaceWith('Image unavailable')}
 }
 for(const a of template.content.querySelectorAll('a[href]')){
   let url;try{url=new URL(a.getAttribute('href'),d.md||location.href)}catch{a.removeAttribute('href');continue}
   if(/^https?:$/.test(url.protocol))a.href=url
   else a.removeAttribute('href')
 }
 const part=document.createElement('div')
 part.append(template.content)
 words+=part.textContent.match(/\S+/g)?.length||0
 article.append(part)
 continue
 }
 if(kind==='event'){
   const feature=eventsById.get(key)
   if(feature){
     const tag=document.createElement('div')
     tag.dataset.event=key
     const date=eventDate(feature)
     const title=feature.properties.title
     tag.textContent=date+' · '+title
     tag.dataset.date=date
     article.append(tag)
   }
   continue
 }
 const el=document.createElement('figure')
 article.append(el)
 try{
 const url=resolveHref(asset.href,d.url)
 if(kind==='photo'){
 const img=new Image()
 el.dataset.photo=asset.id
 img.alt=asset.alt??asset.title??asset.key??'';img.loading='lazy';img.src=url
 el.append(img)
 }else{
 const button=document.createElement('button')
 button.textContent='↗ '+(asset.title||'Show route')
 el.append(button)
 button.onclick=()=>focusRoute(button,true)
 button.route={url,asset}
 }
 }catch{el.textContent='Asset unavailable'}
 }
 // A passage that opens with its own heading only needs the date in its marker.
 for(const heading of article.querySelectorAll('[data-event] + div > :is(h2,h3):first-child')){
   const marker=heading.parentElement.previousElementSibling
   marker.textContent=marker.dataset.date
 }
 if(d.markdown){
   const headings=[...article.querySelectorAll('h2')]
   const hasChapters=headings.length>=2
   const index=document.createElement(hasChapters?'details':'div')
   index.className='chapters'
   const time=document.createElement('span')
   time.className='read-time'
   time.textContent=Math.max(1,Math.ceil(words/220))+' min read'
   if(hasChapters){
     const summary=document.createElement('summary')
     summary.append(headings.length+' chapters · ',time)
     index.append(summary)
     const list=document.createElement('ol')
     headings.forEach(h=>{
       const entry=document.createElement('li'),button=document.createElement('button')
       button.textContent=h.textContent
       button.onclick=()=>{
         index.open=false
         h.tabIndex=-1
         h.focus({preventScroll:true})
         const marker=h.parentElement.previousElementSibling
         if(!h.previousElementSibling && marker?.dataset.event)reading.jump(marker.dataset.event)
         else scrollToPassage(h)
       }
       entry.append(button)
       list.append(entry)
     })
     index.append(list)
   }else index.append(time)
   article.prepend(index)
 }
 results.replaceChildren(article)
 let latest
 reading=reader(article,eventsById,showEvent,()=>{
   latest=null
   cancelAnimationFrame(pendingFit)
   pointFocus=null
   if(!map?.getSource('events'))return
   map.setFilter('active-event',['==','event',''])
   if(!extent||!follow.checked)return
   draw(empty,false)
   status.textContent=''
   fit(extent)
 })
 article.addEventListener('error',e=>{if(e.target.tagName==='IMG')e.target.replaceWith('Image unavailable')},true)
 async function focusRoute(btn,manual=false){
   if(!manual&&(atCollectionTitle()||!follow.checked))return
   latest=btn
   try{
     await ready
     // Share an in-flight load with clicks and subsequent visits to this passage.
     btn.route.pending??=loadRoute(btn.route)
     const data=await btn.route.pending
     if(token!==version||latest!==btn||(!manual&&!follow.checked))return
     draw(data,manual||!pointFocus)
     status.textContent=btn.route.asset.title||'Route selected'
   }catch(e){
     btn.route.pending=null
     console.error(e)
     btn.textContent='Route unavailable'
   }
 }
 const routeButtons=article.querySelectorAll('figure button')
 if(routeButtons.length){
   observer=new IntersectionObserver(entries=>{
     for(const entry of entries)if(entry.isIntersecting)focusRoute(entry.target)
   },{rootMargin:'-30% 0px -10%'})
   routeButtons.forEach(button=>observer.observe(button))
 }
}
function showTimeline(){
 dial=timeline(timelineHost,stories,selected,(story,event)=>visit(storyLink(story,event)),id=>reading?.jump(id),events,sorter)
 if(!selected)timelineRows().scrollTop=archiveScroll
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
async function render(jumpToStory=false){
 storyPopup?.remove()
 const request=++requestId
 sorter.apply(new URLSearchParams(location.search).get('sortby'))
 const story=currentStory(stories)
 let d
 warnings.textContent=problem
 if(story){
   if(!cache.has(story)){
     warnings.textContent='Loading collection…'
     cache.set(story,loadStory(story).catch(error=>{
       cache.delete(story)
       throw error
     }))
   }
   try{
     d=await cache.get(story)
     if(request!==requestId)return
     warnings.textContent=d.warnings.length?'Some collection assets could not be loaded.':''
   }catch(error){
     if(request!==requestId)return
     console.error(error)
     warnings.textContent='Could not load this collection. Select it again to retry.'
   }
 }
 document.title=d?d.title+' · '+collectionTitle.textContent:collectionTitle.textContent
 updateNavigation(stories,d)
 if(gallery.sync(d,jumpToStory!==true&&d===selected&&version>0))return
 if(!selected)archiveScroll=timelineRows().scrollTop
 cancelAnimationFrame(pendingFit)
 const token=++version
 observer?.disconnect()
 observer=null
 dial?.disconnect?.()
 reading?.disconnect()
 reading=dial=null
 selected=d
 deferredFit=null
 pointFocus=null
 panel.classList.toggle('pinned',Boolean(d))
 document.body.classList.toggle('archive',!d)
 syncDivider(Boolean(d))
 detail.replaceChildren()
 if(d){
   const heading=document.createElement('h2')
   heading.textContent=d.title
   const dates=document.createElement('span')
   dates.className='dates'
   dates.innerHTML=icon('date')
   dates.append(period(d))
   detail.append(heading,dates)
 }
 const stops=d?locations(d).map(f=>f.geometry):[]
 const extent=stops.length>1?{type:'GeometryCollection',geometries:stops}:stops[0]
 allStops.hidden=!stops.length||!d?.events.length
 allStops.onclick=()=>{
   if(!map)return
   follow.checked=false
   fit(extent)
   status.textContent='All locations'
 }
 follow.parentElement.hidden=!d||(!d.blocks.some(b=>b.kind==='route')&&!d.events?.some(f=>f.geometry))
 follow.checked=true
 status.textContent=''
 window.scrollTo(0,0)
 updatePanel()
 // Clear a failed map load so the next render can retry it.
 ready??=init().catch(error=>{ready=null;throw error})
 showTimeline()
 if(d){
   renderStory(d,token,extent)
   const params=new URLSearchParams(location.search)
   const photo=params.get('photo')
   const itemId=params.get('event')
   let eventId=d.passages.get(itemId)
   if(eventId&&params.has('point')){
     const geometry=d.items.find(item=>item.id===itemId)?.geometry||d.events.find(f=>f.id===eventId)?.geometry
     const index=params.get('point')
     if(geometry?.type==='MultiPoint'&&/^\d+$/.test(index)){
       const coordinates=geometry.coordinates[Number(index)]
       if(coordinates){
         const matches=d.events.filter(f=>d.itemByPassage.get(f.id)===itemId&&pointIndex(f.geometry,coordinates)>=0)
         const match=matches.find(f=>f.geometry.type==='Point')||matches[0]
         eventId=match?.id||eventId
         pointFocus={id:eventId,coordinates}
       }
     }
   }
   const found=photo&&reading.jumpPhoto(photo)
   if(!found&&eventId)reading.jump(eventId)
 }else results.textContent=stories.length?'':'No collections found.'
 try{
   await ready
   if(token!==version)return
   for(const marker of counts.splice(0))marker.remove()
   // Switching views can change the map size before ResizeObserver runs.
   if(map.getCanvas().clientHeight!==mapBox.clientHeight)resizeMap()
   if(d){
     const features=mapFeatures(d)
     map.setFilter('active-event',['==','event',''])
     map.getSource('events').setData({...empty,features})
     draw(empty,false)
     status.textContent=d.geometry||features.length?'':'Location pending'
     if(extent)fit(extent)
     reading?.track()
     const current=d.events?.find(f=>f.id===$('[data-event][aria-current]')?.dataset.event)
     if(current)showEvent(current,false)
   }else overview()
 }catch(e){console.error(e);status.textContent='Map unavailable'}
}
async function start(){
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
