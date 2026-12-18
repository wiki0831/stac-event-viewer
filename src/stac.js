import {isHexColor} from './ui/colors.js'
import {passageFeatures} from './dates.js'

export function resolveHref(path,base){
  if(typeof path!=='string'||!path.trim())throw Error('Missing href')
  const url=new URL(path,base)
  if(!/^https?:$/.test(url.protocol))throw Error('Unsupported URL')
  return url.href
}

async function fetchOK(url){
  const response=await fetch(url)
  if(!response.ok||response.headers.get('content-type')?.includes('text/html'))
    throw Error('Could not read '+url)
  return response
}

async function read(url,json=true){
  const response=await fetchOK(url)
  return json?response.json():response.text()
}

// Run task over list with at most limit tasks in flight, so one slow request does not stall a batch.
async function pool(list,limit,task){
  let next=0
  const worker=async()=>{while(next<list.length)await task(list[next++])}
  await Promise.all(Array.from({length:Math.min(limit,list.length)},worker))
}

function kind(asset){
  const type=asset.type?.split(';')[0].trim().toLowerCase()
  const path=new URL(asset.href).pathname.toLowerCase()
  if(/^image\/(jpeg|jpg|png|webp|gif|avif|svg\+xml|bmp)$/.test(type)||
    !type&&/\.(jpg|jpeg|webp|png|gif|avif|svg|bmp)$/.test(path))return 'image'
  if(type==='application/gpx+xml'||!type&&path.endsWith('.gpx'))return 'gpx'
  if(type==='application/geo+json'||!type&&path.endsWith('.geojson'))return 'geojson'
}

// GPX and GeoJSON assets draw on the map, identified by their media type or file extension.
export const isRoute=asset=>asset.kind==='gpx'||asset.kind==='geojson'

// An Item's ready-to-view color GeoTIFF: an asset with role or key "visual". The map draws it
// while the Item is read. Analytic, elevation and mask rasters need color scaling, so they are not drawn.
const isTIFF=a=>a.type?/^image\/tiff\b/i.test(a.type):/\.tiff?$/i.test(new URL(a.href).pathname)
export const visualCOG=item=>item?.assets.find(a=>isTIFF(a)&&(a.roles?.includes('visual')||a.key==='visual'))

// Records in an ItemCollection or a collections list resolve links relative to the page
// that holds them. A record without a self link is keyed by its page and id.
function record(doc,base){
  function absolute(ref){
    try{return {...ref,href:resolveHref(ref.href,base)}}catch{return null}
  }
  const links=(doc.links||[]).map(absolute).filter(Boolean)
  const assets=Object.entries(doc.assets||{}).flatMap(([key,value])=>{
    const asset=absolute(value)
    return asset?[{...asset,key,kind:kind(asset)}]:[]
  })
  return {doc,links,assets,url:links.find(l=>l.rel==='self')?.href||base}
}

async function documentAt(url){
  const response=await fetchOK(url)
  return record(await response.json(),response.url||url)
}

const isJSON=link=>!link.type||/^application\/(geo\+)?json\b/.test(link.type)
// Follow rel="next" pages of an ItemCollection or collections list, up to a limit.
const maxPages=100

// A Collection's rel="items" link (an ItemCollection, as in STAC API and OGC API Features)
// and a Catalog's rel="data" link (a collections list, as in STAC API) carry many records in
// one response. rel="item" and rel="child" links name records individually.
async function bundled(link,items,warnings,requests){
  const records=new Map()
  const pages=new Set()
  let href=link.href
  while(href&&!pages.has(href)){
    pages.add(href)
    if(pages.size>maxPages){
      warnings.push(href)
      break
    }
    if(!requests.has(href))requests.set(href,read(href))
    let data
    try{data=await requests.get(href)}catch{
      // Keep the pages already read. Individual links still load what is missing.
      warnings.push(href)
      break
    }
    const list=items?data?.features:data?.collections
    if(!Array.isArray(list))break
    for(const doc of list){
      if(doc?.type!==(items?'Feature':'Collection'))continue
      const row=record(doc,href)
      if(row.url===href)row.url=href+'#'+encodeURIComponent(doc.id)
      if(!records.has(row.url))records.set(row.url,row)
    }
    const next=(data.links||[]).find(l=>l.rel==='next'&&(!l.method||l.method==='GET'))
    try{href=next&&resolveHref(next.href,href)}catch{href=null}
  }
  return records
}

async function* children(parent,items,warnings,requests=new Map()){
  const links=parent.links.filter(l=>l.rel===(items?'item':'child'))
  const bundle=parent.links.find(l=>l.rel===(items?'items':'data')&&isJSON(l))
  const records=bundle?await bundled(bundle,items,warnings,requests):new Map()
  const urls=[...new Set([...links.map(l=>l.href),...records.keys()])]
  async function fetchRow(url){
    if(records.has(url))return records.get(url)
    if(!requests.has(url))requests.set(url,documentAt(url))
    try{return await requests.get(url)}catch{warnings.push(url)}
  }
  // Keep up to 8 requests in flight and yield rows in link order, so one slow document
  // does not hold back the next batch. A consumer that stops at the collection limit
  // leaves at most 8 requests behind instead of crawling the remaining links.
  const inFlight=urls.slice(0,8).map(fetchRow)
  for(let i=0;i<urls.length;i++){
    if(i+8<urls.length)inFlight.push(fetchRow(urls[i+8]))
    const row=await inFlight[i]
    if(row)yield row
  }
}

// An optional display color from the Collection document: a top-level "color", or one
// unambiguous metadata color such as "display:color" or {"category":{"color":…}}.
function collectionColor(doc){
  if(isHexColor(doc.color))return doc.color
  const colors=new Set()
  for(const [key,value] of Object.entries(doc)){
    const color=key.endsWith(':color')?value:value?.color
    if(isHexColor(color))colors.add(color.toLowerCase())
  }
  if(colors.size===1)return colors.values().next().value
}

// Discovery stops after this many Collections. Each costs at least one request.
export const maxCollections=500
// The overview loads Items listed one link per request only up to this many requests in all.
// Larger Collections show their extent until opened. A rel="items" bundle is one request.
const overviewItemRequests=200
const hasBundle=collection=>collection.source.links.some(l=>l.rel==='items'&&isJSON(l))

// Thumbnail assets (role or key "thumbnail") are not image assets of their own. Each one serves
// the asset whose key it starts with, or the only asset when there is just one of each.
function withThumbnails(assets){
  const images=assets.filter(a=>a.kind==='image')
  const isThumbnail=a=>a.roles?.includes('thumbnail')||a.key==='thumbnail'
  const thumbnails=images.filter(isThumbnail),primary=images.filter(a=>!isThumbnail(a))
  return primary.map(asset=>{
    const thumbnail=thumbnails.find(t=>t.key.startsWith(asset.key))||
      (primary.length===1&&thumbnails.length===1?thumbnails[0]:null)
    return thumbnail?{...asset,thumbnail:thumbnail.href}:asset
  })
}

export async function loadCatalog(entry){
  const root=await documentAt(resolveHref(String(entry)))
  const collections=[],warnings=[],seen=new Set(),ids=new Set(),requests=new Map()
  let truncated=false
  async function discover(row){
    if(seen.has(row.url))return
    seen.add(row.url)
    const {doc,links,assets,url}=row
    if(doc.type==='Collection'){
      if(collections.length>=maxCollections){
        truncated=true
        return
      }
      const [from,to]=doc.extent?.temporal?.interval?.[0]||[]
      const id=ids.has(doc.id)?url:doc.id||url
      ids.add(id)
      const preview=links.find(l=>l.rel==='preview'&&kind(l)==='image')||assets.find(a=>a.kind==='image')
      collections.push({
        id,color:collectionColor(doc),title:doc.title||doc.id,url,source:row,preview,
        start:from?.slice(0,10),end:to===null ? null : to?.slice(0,10),
        items:[],passages:[]
      })
    }
    if(doc.type==='Catalog'||doc.type==='Collection'){
      for await(const child of children(row,false,warnings,requests)){
        await discover(child)
        if(truncated)break
      }
    }
  }
  await discover(root)

  // Index published images from metadata without fetching images or Markdown.
  function indexImageAssets(collection){
    const images=new Map()
    function add(asset,item){
      if(!images.has(asset.href))images.set(asset.href,{...asset,id:asset.href,caption:asset.description,item})
    }
    for(const item of collection.items)for(const asset of withThumbnails(item.assets))add(asset,item)
    for(const asset of withThumbnails(collection.source.assets))add(asset)
    if(collection.preview)add(collection.preview)
    collection.imageAssets=[...images.values()].sort((a,b)=>
      Number(b.href===collection.preview?.href)-Number(a.href===collection.preview?.href))
  }
  collections.forEach(indexImageAssets)

  // In catalog order, mark the Collections whose Items the overview can afford to load.
  let budget=overviewItemRequests
  for(const collection of collections){
    const {links}=collection.source
    const cost=hasBundle(collection)?0:links.filter(l=>l.rel==='item').length
    collection.inOverview=cost<=budget
    if(collection.inOverview)budget-=cost
  }

  // Items load on demand: a Collection page needs only its own Items. Each Item is one
  // passage of the Collection's reader, in the Collection's Item link order: the archive
  // lists them as the story tells them, which need not be chronological.
  const loading=new Map()
  function loadItems(collection){
    if(!loading.has(collection))loading.set(collection,(async()=>{
      const items=[]
      for await(const row of children(collection.source,true,warnings,requests)){
        if(row.doc.type!=='Feature')continue
        const {doc,url,assets,links}=row
        const p=doc.properties||{}
        items.push({id:String(doc.id),url,doc,assets,links,title:p.title||doc.id,description:p.description,properties:p,
          geometry:doc.geometry,start:p.datetime||p.start_datetime,end:p.datetime||p.end_datetime||p.start_datetime})
      }
      collection.items=items
      collection.passages=passageFeatures(items.map(item=>({id:item.id,title:item.title,
        geometry:item.geometry,from:item.start,to:item.end})))
      indexImageAssets(collection)
    })().catch(error=>{
      loading.delete(collection)
      throw error
    }))
    return loading.get(collection)
  }

  // The overview needs every Item it loads. Each one lists the Collections it belongs to.
  // items is filled in place so callers can keep a reference to it. loadAllItems resolves once
  // bundled Collections are in. moreItems() is then the load of individually linked Items,
  // or null when there is none left.
  const items=[]
  let allItems,pending=null
  function collect(){
    // Keep catalog order independent of the order in which bundles finish.
    const byURL=new Map()
    for(const collection of collections.filter(c=>c.inOverview))for(const item of collection.items){
      if(!byURL.has(item.url))byURL.set(item.url,{...item,collections:[]})
      byURL.get(item.url).collections.push(collection)
    }
    items.splice(0,items.length,...byURL.values())
  }
  function loadAllItems(){
    return allItems??=(async()=>{
      const overview=collections.filter(c=>c.inOverview)
      await pool(overview.filter(hasBundle),6,loadItems)
      collect()
      const linked=overview.filter(c=>!hasBundle(c))
      if(linked.length)pending=pool(linked,6,loadItems).finally(()=>{
        collect()
        pending=null
      }).catch(error=>{
        allItems=null
        throw error
      })
      return items
    })().catch(error=>{
      allItems=null
      throw error
    })
  }
  return {root:root.doc,collections,items,warnings,truncated,loadItems,loadAllItems,moreItems:()=>pending}
}

const position=p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[1])<=90
const positions=(list,depth)=>Array.isArray(list)&&list.length>0&&
  list.every(p=>depth?positions(p,depth-1):position(p))

// Accept any GeoJSON geometry, Feature or FeatureCollection with drawable coordinates.
function validGeoJSON(data){
  switch(data?.type){
  case 'FeatureCollection':return Array.isArray(data.features)&&data.features.length>0&&data.features.every(validGeoJSON)
  case 'Feature':return validGeoJSON(data.geometry)
  case 'GeometryCollection':return Array.isArray(data.geometries)&&data.geometries.length>0&&data.geometries.every(validGeoJSON)
  case 'Point':return position(data.coordinates)
  case 'MultiPoint':case 'LineString':return positions(data.coordinates,0)
  case 'MultiLineString':case 'Polygon':return positions(data.coordinates,1)
  case 'MultiPolygon':return positions(data.coordinates,2)
  default:return false
  }
}

export async function loadRoute({asset,url}){
  const xml=asset.kind==='gpx'
  const body=await read(url,!xml)
  // The GPX converter loads only for GPX assets.
  const data=xml?(await import('@tmcw/togeojson')).gpx(new DOMParser().parseFromString(body,'application/xml')):body
  if(!validGeoJSON(data))throw Error('Invalid GeoJSON')
  return data
}
