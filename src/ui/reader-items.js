import {marked} from 'marked'
import {resolveHref} from '../stac.js'
import {momentsFor} from './events.js'

// Ordinary Markdown links can point at a STAC Item or an individual GeoJSON
// feature. Only decorate targets already discovered through the catalog.
function narrative(story,targets,images){
  const ids=new Set(story.events)
  const blocks=[]
  let chunk=''
  function flush(){
    if(chunk.trim())blocks.push({kind:'markdown',chunk})
    chunk=''
  }
  for(const token of marked.lexer(story.body)){
    const inline=token.type==='paragraph'&&token.tokens.length===1&&token.tokens[0]
    if(inline?.href){
      let href
      try{href=resolveHref(inline.href,story.url)}catch{}
      const target=inline.type==='link'&&targets.get(href)
      const image=inline.type==='image'&&images.get(href)
      if(target||image){
        flush()
        if(target){
          ids.add(target.event.id)
          blocks.push({kind:'moment',...target})
        }else{
          if(image.event)ids.add(image.event)
          blocks.push({kind:'photo',asset:image})
        }
        continue
      }
    }
    chunk+=token.raw
  }
  flush()
  return {...story,events:[...ids],blocks,narrative:true}
}

export function readerItems(data){
  const events=new Map(data.events.map(e=>[e.id,e]))
  const images=new Map(data.photos.map(p=>[p.href,p]))
  const targets=new Map()
  for(const event of data.events){
    targets.set(event.url,{event})
    for(const stop of event.locations)targets.set(stop.url,{event,stop})
  }
  const stories=data.stories.map(s=>narrative(s,targets,images))
  const linked=new Set(stories.flatMap(s=>s.events))
  const itemMarkdown=new Set(data.stories.flatMap(s=>s.events))
  const storyIds=new Set(stories.map(s=>s.id))
  const standalone=data.events.filter(e=>!linked.has(e.id)||(data.includeLinked&&!itemMarkdown.has(e.id))).map(e=>{
    let id='event-'+e.id
    while(storyIds.has(id))id='event-'+id
    const blocks=[]
    if(e.properties.description)blocks.push({kind:'markdown',chunk:e.properties.description})
    for(const asset of e.photos)blocks.push({kind:'photo',asset})
    return {id,title:e.title,events:[e.id],url:e.url,collection:e.collection,blocks}
  })
  return [...stories,...standalone].map(s=>{
    const related=s.events.map(id=>events.get(id)).filter(Boolean)
    const coversCollection=s.narrative&&related.length&&
      related.length===s.collection?.items.size&&related.every(e=>s.collection.items.has(e.url))
    const coverage=coversCollection?s.collection.interval:null
    const start=coverage?.[0]||related.map(e=>e.start).filter(Boolean).sort()[0]
    const end=coverage?.[1]||related.map(e=>e.end).filter(Boolean).sort().at(-1)
    const blocks=s.blocks
    if(!blocks.some(b=>b.kind==='moment')){
      for(const event of related)for(const stop of event.locations){
        blocks.push({kind:'moment',event,stop})
        if(stop.properties?.description)blocks.push({kind:'markdown',chunk:stop.properties.description})
      }
    }
    for(const event of related)for(const route of event.routes)
      blocks.push({kind:'route',asset:{...route,title:route.title||event.title}})
    const keys=new Set()
    const entries=blocks.filter(b=>b.kind==='moment').map(block=>{
      const {event,stop}=block
      const p=stop?.properties||{}
      let key=String(stop?.id??event.id)
      while(keys.has(key))key+='_'
      keys.add(key)
      block.key=key
      return {id:key,title:p.title||event.title,datetime:p.datetime,
        start_datetime:p.start_datetime||p.datetime||event.start,
        end_datetime:p.end_datetime||p.datetime||p.start_datetime||event.end,
        geometry:stop?stop.geometry:event.geometry}
    })
    const geometries=related.map(e=>e.geometry).filter(Boolean)
    const geometry=geometries.length>1?{type:'GeometryCollection',geometries}:geometries[0]
    return {id:s.id,title:s.title,events:s.events,collection:data.collection||s.collection,narrative:!!s.narrative,
      item:related.length===1?related[0]:undefined,
      color:related.length===1?related[0].properties.color:undefined,
      summary:Boolean(data.includeLinked&&s.narrative&&related.some(e=>!itemMarkdown.has(e.id))),
      blocks,url:s.url,md:s.url,geometry,moments:momentsFor(entries),
      start:start?.slice(0,10),end:end?.slice(0,10)}
  })
}
