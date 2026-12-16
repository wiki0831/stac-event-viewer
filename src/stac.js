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
  // Stop discovery at the collection limit without crawling the remaining links.
  const urls=[...new Set([...links.map(l=>l.href),...records.keys()])]
  for(let i=0;i<urls.length;i+=8){
    const rows=await Promise.all(urls.slice(i,i+8).map(async url=>{
      if(records.has(url))return records.get(url)
      if(!requests.has(url))requests.set(url,documentAt(url))
      try{return await requests.get(url)}catch{warnings.push(url)}
    }))
    for(const row of rows)if(row)yield row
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

export async function loadCatalog(entry){
  const root=await documentAt(resolveHref(String(entry)))
  const stories=[],warnings=[],seen=new Set(),ids=new Set(),requests=new Map()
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
      stories.push({
        id,color:collectionColor(doc),title:doc.title||markdown?.title||doc.id,url,source:row,markdown,preview,
        start:from?.slice(0,10),end:to===null ? null : to?.slice(0,10),
        items:[],events:[]
      })
    }
    if(doc.type==='Catalog'||doc.type==='Collection'){
      for await(const child of children(row,false,warnings,requests))await discover(child)
    }
  }
  await discover(root)
  // Keep catalog order independent of the order in which bundles finish.
  const byURL=new Map()
  for(let i=0;i<stories.length;i+=6){
    await Promise.all(stories.slice(i,i+6).map(async story=>{
      for await(const row of children(story.source,true,warnings,requests)){
        if(row.doc.type!=='Feature')continue
        const {doc,url,assets}=row
        const p=doc.properties||{}
        story.items.push({id:String(doc.id),url,assets,title:p.title||doc.id,geometry:doc.geometry,
          start:p.datetime||p.start_datetime,end:p.datetime||p.end_datetime||p.start_datetime})
      }
    }))
  }
  for(const story of stories)for(const event of story.items){
    if(!byURL.has(event.url))byURL.set(event.url,{...event,stories:[]})
    byURL.get(event.url).stories.push(story)
  }
  // Index published images from metadata without fetching photos or Markdown.
  for(const story of stories){
    const images=new Map()
    function add(asset,event){
      if(!images.has(asset.href))images.set(asset.href,{...asset,id:asset.href,caption:asset.description,event})
    }
    for(const item of story.items)for(const asset of item.assets){
      if(asset.kind==='image')add(asset,item)
    }
    for(const asset of story.source.assets)if(asset.kind==='image')add(asset)
    if(story.preview)add(story.preview)
    story.photos=[...images.values()].sort((a,b)=>
      Number(b.href===story.preview?.href)-Number(a.href===story.preview?.href))
  }
  return {root:root.doc,stories,events:[...byURL.values()],warnings}
}

export async function storyData(story){
  const warnings=[]
  const text=story.markdown ? read(story.markdown.href,false) : story.source.doc.description||''
  const events=story.items,photos=story.photos.map(p=>({...p})),routes=[],targets=new Map()
  // Fetch GeoJSON assets together, then apply them in catalog order.
  const jobs=events.flatMap(event=>event.assets.map(asset=>{
    const route=asset.kind==='gpx'||asset.roles?.some(r=>['track','route'].includes(r))
    const data=!route&&asset.kind==='geojson'?read(asset.href).catch(()=>null):undefined
    return {event,asset,route,data}
  }))
  const [body,...loaded]=await Promise.all([text,...jobs.map(job=>job.data)])
  for(const event of events)targets.set(event.url,{event})
  jobs.forEach(({event,asset,route},i)=>{
    if(route)return routes.push({...asset,title:asset.title||event.title})
    if(asset.kind!=='geojson')return
    const data=loaded[i]
    if(!data)return warnings.push(asset.href)
    const features=data.features||[data]
    if(features.length&&features.every(f=>/LineString$/.test(f.geometry?.type||f.type))){
      routes.push({...asset,title:asset.title||event.title,data})
    }else features.forEach((stop,i)=>{
      const href=asset.href+(data.features?'#/features/'+i:'')
      targets.set(href,{event,stop})
    })
  })
  return {body,events,photos,routes,targets,warnings}
}
