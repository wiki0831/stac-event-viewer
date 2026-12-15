export function resolveHref(path,base){
  if(typeof path!=='string'||!path.trim())throw Error('Missing href')
  const url=new URL(path,base)
  if(!/^https?:$/.test(url.protocol))throw Error('Unsupported URL')
  return url.href
}

export async function read(url,json=true){
  const response=await fetch(url)
  if(!response.ok||response.headers.get('content-type')?.includes('text/html'))
    throw Error('Could not read '+url)
  return json?response.json():response.text()
}

async function batches(rows,fn){
  const results=[]
  for(let i=0;i<rows.length;i+=12)
    results.push(...await Promise.all(rows.slice(i,i+12).map(fn)))
  return results
}

function kind(asset){
  const type=asset.type?.split(';')[0].trim().toLowerCase()
  const path=new URL(asset.href).pathname.toLowerCase()
  if(type==='text/markdown'||/\.md$/.test(path))return 'markdown'
  // Raster data such as GeoTIFF can be huge and cannot be displayed by an img element.
  if(/^image\/(jpeg|jpg|png|webp|gif|avif|svg\+xml|bmp)$/.test(type)||
    /\.(jpg|jpeg|webp|png|gif|avif|svg|bmp)$/.test(path))return 'image'
  if(type==='application/gpx+xml'||path.endsWith('.gpx'))return 'gpx'
  if(type==='application/geo+json'||path.endsWith('.geojson')||
    asset.roles?.some(r=>['track','route','annotations'].includes(r)))return 'geojson'
}

function uniqueId(used,id,scope){
  let key=id
  if(used.has(key))key=scope+' / '+id
  while(used.has(key))key+='_'
  used.add(key)
  return key
}

// Traverse downward once per URL. Parent, root and self links are backreferences.
async function traverse(entry,warnings){
  const collections=[]
  const queue=[],visited=new Set(),documents=[]
  function enqueue(path,base,collection){
    const url=new URL(resolveHref(path,base))
    url.hash=''
    if(visited.has(url.href))return
    visited.add(url.href)
    queue.push({url:url.href,collection})
  }
  enqueue(String(entry))
  while(queue.length){
    const nodes=await batches(queue.splice(0),async node=>{
      try{
        const response=await fetch(node.url)
        if(!response.ok)throw Error(response.status)
        const doc=await response.json()
        if(!['Catalog','Collection','Feature'].includes(doc.type))throw Error('Unknown STAC type')
        return {...node,url:response.url||node.url,doc}
      }catch(error){
        if(!documents.length)throw error
        warnings.push(node.url)
      }
    })
    for(const node of nodes.filter(Boolean)){
      const {doc,url}=node
      if(doc.type==='Collection'){
        const colors=doc.summaries?.color
        node.collection={url,id:doc.id,title:doc.title||doc.id,items:new Set(),
          bbox:doc.extent?.spatial?.bbox?.[0],
          interval:doc.extent?.temporal?.interval?.[0],
          color:Array.isArray(colors)&&colors.length===1?colors[0]:undefined}
        collections.push(node.collection)
      }
      documents.push(node)
      for(const link of doc.links||[]){
        if(!['child','item'].includes(link.rel))continue
        try{
          enqueue(link.href,url,node.collection)
          if(link.rel==='item')node.collection?.items.add(resolveHref(link.href,url))
        }catch{warnings.push(url)}
      }
    }
  }

  return {collections,documents}
}

function indexDocuments(documents,collections,warnings){
  const assets=[],events=[],ids=new Set()
  for(const {doc,url,collection} of documents){
    let owner=collection,event
    if(doc.type==='Feature'){
      const parent=doc.links?.find(l=>l.rel==='collection')
      if(parent){
        try{owner=collections.find(c=>c.url===resolveHref(parent.href,url))||owner}
        catch{warnings.push(url)}
      }
      owner=collections.find(c=>c.id===doc.collection)||owner
      const p=doc.properties||{}
      const start=p.datetime||p.start_datetime
      const end=p.datetime||p.end_datetime||start
      event={
        id:uniqueId(ids,doc.id,owner?.id||url),sourceId:doc.id,collection:owner,url,
        doc,title:p.title||doc.id,properties:p,geometry:doc.geometry,
        start:typeof start==='string'&&Number.isFinite(Date.parse(start))?start:undefined,
        end:typeof end==='string'&&Number.isFinite(Date.parse(end))?end:undefined,
        locations:[],routes:[],photos:[]
      }
      events.push(event)
    }
    for(const [key,asset] of Object.entries(doc.assets||{})){
      try{
        const href=resolveHref(asset.href,url)
        const a={...asset,href,key}
        assets.push({a,event,owner,kind:kind(a)})
      }catch{warnings.push(url)}
    }
  }
  return {assets,events}
}

export async function loadCatalog(entry){
  const warnings=[],photos=[],stories=[]
  const photoIds=new Set(),storyIds=new Set()
  const {collections,documents}=await traverse(entry,warnings)
  const {assets,events}=indexDocuments(documents,collections,warnings)
  const loaded=await batches(assets,async ({a,kind})=>{
    try{
      if(kind==='markdown')return await read(a.href,false)
      if(kind==='geojson'&&!a.roles?.some(r=>['track','route'].includes(r)))return await read(a.href)
    }catch{warnings.push(a.href)}
  })
  for(const [i,{a,event,owner,kind}] of assets.entries()){
    const data=loaded[i]
    if(kind==='image'){
      if(a.roles?.includes('thumbnail')&&assets.some(other=>other.kind==='image'&&other.event===event&&
        other.owner===owner&&!other.a.roles?.includes('thumbnail')))continue
      const sourceId=a.key
      const photo={...a,sourceId,id:uniqueId(photoIds,sourceId,event?.id||a.href),
        event:event?.id,collection:owner,type:a.type?.startsWith('image/')?a.type:'image/*',caption:a.description}
      photos.push(photo)
      event?.photos.push(photo)
    }else if(kind==='markdown'&&data!==undefined){
      stories.push({id:uniqueId(storyIds,a.key,owner?.id||a.href),title:a.title||event?.title||a.key,
        body:data,url:a.href,collection:owner,events:event?[event.id]:[]})
    }else if(event&&(kind==='geojson'||kind==='gpx')){
      const features=Array.isArray(data?.features)?data.features:
        data?.type==='Feature'?[data]:data?[{type:'Feature',geometry:data}]:[]
      if(kind==='gpx'||a.roles?.some(r=>['track','route'].includes(r))||
        (!a.roles?.includes('annotations')&&features.length&&features.every(f=>/LineString$/.test(f?.geometry?.type))))
        event.routes.push({...a,type:kind==='gpx'?'application/gpx+xml':'application/geo+json',data})
      else features.forEach((f,index)=>{
        if(f)event.locations.push({...f,url:a.href+(data?.type==='FeatureCollection'?'#/features/'+index:'')})
      })
    }
  }
  return {root:documents[0].doc,collections,events,stories,photos,warnings}
}
