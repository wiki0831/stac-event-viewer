import {marked} from 'marked'
import {resolveHref,storyData} from '../stac.js'
import {eventsFor} from './events.js'

export async function loadStory(story){
  const {body,events,photos,routes,targets,warnings}=await storyData(story)
  const md=story.markdown?.href||story.url
  const images=new Map(photos.map(p=>[p.href,p]))
  const itemByPassage=new Map()
  const blocks=[],entries=[],used=new Set(),placed=new Set(),passages=new Map()
  let chunk=''
  function flush(){
    if(chunk.trim())blocks.push({kind:'markdown',chunk})
    chunk=''
  }
  function addEvent({event,stop}){
    placed.add(event)
    let id=stop?.id!=null?event.id+'#'+stop.id:event.id
    while(used.has(id))id+='_'
    used.add(id)
    // Match the archive's ::event IDs, including event-id#feature-id.
    itemByPassage.set(id,event.id)
    passages.set(id,id)
    if(stop?.id!=null&&!passages.has(String(stop.id)))passages.set(String(stop.id),id)
    if(!passages.has(event.id)||!stop)passages.set(event.id,id)
    const p=stop?.properties||{}
    entries.push({id,title:p.title||event.title,geometry:stop?stop.geometry:event.geometry,
      start_datetime:p.datetime||p.start_datetime||event.start,
      end_datetime:p.datetime||p.end_datetime||event.end})
    blocks.push({kind:'event',key:id})
  }
  // Only isolated links become stops. Inline links remain part of the prose.
  for(const token of marked.lexer(body)){
    const inline=token.type==='paragraph'&&token.tokens.length===1&&token.tokens[0]
    if(inline?.href){
      let href
      try{href=resolveHref(inline.href,md)}catch{}
      const target=inline.type==='link'&&targets.get(href)
      if(target){
        flush()
        addEvent(target)
        continue
      }
      if(inline.type==='image'&&href){
        flush()
        const asset=images.get(href)||{href,id:href}
        asset.alt=inline.text
        if(!images.has(href)){
          photos.push(asset)
          images.set(href,asset)
        }
        blocks.push({kind:'photo',asset})
        continue
      }
    }
    chunk+=token.raw
  }
  flush()
  for(const event of events)if(!placed.has(event))addEvent({event})
  for(const asset of routes)blocks.push({kind:'route',asset})
  return {...story,md,blocks,passages,itemByPassage,events:eventsFor(entries),photos,warnings}
}
