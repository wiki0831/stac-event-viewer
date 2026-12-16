import {isHexColor} from './ui/colors.js'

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

export async function read(url,json=true){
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
  if(type==='text/markdown'||path.endsWith('.md'))return 'markdown'
  if(/^image\/(jpeg|jpg|png|webp|gif|avif|svg\+xml|bmp)$/.test(type)||
    /\.(jpg|jpeg|webp|png|gif|avif|svg|bmp)$/.test(path))return 'image'
  if(type==='application/gpx+xml'||path.endsWith('.gpx'))return 'gpx'
  if(type==='application/geo+json'||path.endsWith('.geojson')||
    asset.roles?.some(r=>['track','route','annotations'].includes(r)))return 'geojson'
}

// Bundled records resolve links relative to the bundle, including their self links.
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

async function* children(parent,items,warnings,requests=new Map()){
  const links=parent.links.filter(l=>l.rel===(items?'item':'child'))
  const bundle=parent.links.find(l=>l.rel===(items?'items':'data')&&
    new URL(l.href).pathname.endsWith(items?'/items.geojson':'/collections.json'))
  const records=new Map()
  if(bundle){
    try{
      if(!requests.has(bundle.href))requests.set(bundle.href,read(bundle.href))
      const data=await requests.get(bundle.href)
      for(const doc of (items?data.features:data.collections)){
        if(doc.type!==(items?'Feature':'Collection'))continue
        const row=record(doc,bundle.href)
        if(row.url!==bundle.href)records.set(row.url,row)
      }
    }catch{warnings.push(bundle.href)}
  }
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

export class CollectionLimitError extends Error {
  constructor(){super('This catalog exceeds the limit of 50 collections. Open a smaller catalog.')}
}

function collectionColor(doc){
  if(isHexColor(doc.color))return doc.color
  // Accept one unambiguous metadata color without assuming a domain schema.
  const colors=new Set()
  for(const [key,value] of Object.entries(doc)){
    const color=key.endsWith(':color')?value:value?.color
    if(isHexColor(color))colors.add(color.toLowerCase())
  }
  if(colors.size===1)return colors.values().next().value
}

// Thumbnail assets (role or key "thumbnail") are not photos of their own. Each one serves
// the photo whose key it starts with, or the only photo when there is just one of each.
function withThumbnails(assets){
  const images=assets.filter(a=>a.kind==='image')
  const isThumbnail=a=>a.roles?.includes('thumbnail')||a.key==='thumbnail'
  const thumbnails=images.filter(isThumbnail),photos=images.filter(a=>!isThumbnail(a))
  return photos.map(photo=>{
    const thumbnail=thumbnails.find(t=>t.key.startsWith(photo.key))||
      (photos.length===1&&thumbnails.length===1?thumbnails[0]:null)
    return thumbnail?{...photo,thumbnail:thumbnail.href}:photo
  })
}

export async function loadCatalog(entry){
  const root=await documentAt(resolveHref(String(entry)))
  const collections=[],warnings=[],seen=new Set(),ids=new Set(),requests=new Map()
  let count=0
  async function discover(row){
    if(seen.has(row.url))return
    seen.add(row.url)
    const {doc,links,assets,url}=row
    if(doc.type==='Collection'){
      if(++count>50)throw new CollectionLimitError()
      const markdown=assets.find(a=>a.kind==='markdown')
      const [from,to]=doc.extent?.temporal?.interval?.[0]||[]
      const id=ids.has(doc.id)?url:doc.id||url
      ids.add(id)
      const preview=links.find(l=>l.rel==='preview'&&kind(l)==='image')||assets.find(a=>a.kind==='image')
      collections.push({
        id,color:collectionColor(doc),title:doc.title||markdown?.title||doc.id,url,source:row,markdown,preview,
        start:from?.slice(0,10),end:to===null ? null : to?.slice(0,10),
        items:[],passages:[]
      })
    }
    if(doc.type==='Catalog'||doc.type==='Collection'){
      for await(const child of children(row,false,warnings,requests))await discover(child)
    }
  }
  await discover(root)

  // Index published images from metadata without fetching photos or Markdown.
  function indexPhotos(collection){
    const images=new Map()
    function add(asset,item){
      if(!images.has(asset.href))images.set(asset.href,{...asset,id:asset.href,caption:asset.description,item})
    }
    for(const item of collection.items)for(const asset of withThumbnails(item.assets))add(asset,item)
    for(const asset of withThumbnails(collection.source.assets))add(asset)
    if(collection.preview)add(collection.preview)
    collection.photos=[...images.values()].sort((a,b)=>
      Number(b.href===collection.preview?.href)-Number(a.href===collection.preview?.href))
  }
  collections.forEach(indexPhotos)

  // Items load on demand: a Collection page needs only its own Items.
  const loading=new Map()
  function loadItems(collection){
    if(!loading.has(collection))loading.set(collection,(async()=>{
      const items=[]
      for await(const row of children(collection.source,true,warnings,requests)){
        if(row.doc.type!=='Feature')continue
        const {doc,url,assets}=row
        const p=doc.properties||{}
        items.push({id:String(doc.id),url,assets,title:p.title||doc.id,geometry:doc.geometry,
          start:p.datetime||p.start_datetime,end:p.datetime||p.end_datetime||p.start_datetime})
      }
      collection.items=items
      indexPhotos(collection)
    })().catch(error=>{
      loading.delete(collection)
      throw error
    }))
    return loading.get(collection)
  }

  // The overview needs every Item. Each one lists the Collections it belongs to.
  // items is filled in place so callers can keep a reference to it.
  const items=[]
  let allItems
  function loadAllItems(){
    return allItems??=(async()=>{
      await pool(collections,6,loadItems)
      // Keep catalog order independent of the order in which bundles finish.
      const byURL=new Map()
      for(const collection of collections)for(const item of collection.items){
        if(!byURL.has(item.url))byURL.set(item.url,{...item,collections:[]})
        byURL.get(item.url).collections.push(collection)
      }
      items.push(...byURL.values())
      return items
    })().catch(error=>{
      allItems=null
      throw error
    })
  }
  return {root:root.doc,collections,items,warnings,loadItems,loadAllItems}
}

export async function collectionData(collection){
  const warnings=[]
  const text=collection.markdown ? read(collection.markdown.href,false) : collection.source.doc.description||''
  const items=collection.items,photos=collection.photos.map(p=>({...p})),routes=[],targets=new Map()
  // Fetch GeoJSON assets together, then apply them in catalog order.
  const jobs=items.flatMap(item=>item.assets.map(asset=>{
    const route=asset.kind==='gpx'||asset.roles?.some(r=>['track','route'].includes(r))
    const data=!route&&asset.kind==='geojson'?read(asset.href).catch(()=>null):undefined
    return {item,asset,route,data}
  }))
  const [body,...loaded]=await Promise.all([text,...jobs.map(job=>job.data)])
  for(const item of items)targets.set(item.url,{item})
  jobs.forEach(({item,asset,route},i)=>{
    if(route)return routes.push({...asset,title:asset.title||item.title})
    if(asset.kind!=='geojson')return
    const data=loaded[i]
    if(!data)return warnings.push(asset.href)
    const features=data.features||[data]
    if(features.length&&features.every(f=>/LineString$/.test(f.geometry?.type||f.type))){
      routes.push({...asset,title:asset.title||item.title,data})
    }else features.forEach((stop,i)=>{
      const href=asset.href+(data.features?'#/features/'+i:'')
      targets.set(href,{item,stop})
    })
  })
  return {body,items,photos,routes,targets,warnings}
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

export async function loadRoute({asset,url}){
  const xml=asset.kind==='gpx'
  const body=asset.data??await read(url,!xml)
  // The GPX converter loads only for GPX routes.
  const data=xml?(await import('@tmcw/togeojson')).gpx(new DOMParser().parseFromString(body,'application/xml')):body
  if(!validRoute(data))throw Error('Invalid route')
  return data
}
