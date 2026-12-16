import {marked} from 'marked'
import {resolveHref,collectionData} from './stac.js'
import {passageFeatures} from './dates.js'

// Split a Collection's Markdown into reader blocks. Each Item, or each feature of an Item's
// GeoJSON asset, becomes a passage that the reader, timeline and map can select.
export async function loadCollection(collection){
  const {body,items,photos,routes,targets,warnings}=await collectionData(collection)
  const md=collection.markdown?.href||collection.url
  const images=new Map(photos.map(p=>[p.href,p]))
  // passageIds maps an Item ID, feature ID or passage ID to the passage that shows it.
  const itemByPassage=new Map(),passageIds=new Map()
  const blocks=[],entries=[],used=new Set(),placed=new Set()
  // Keep the lexed tokens: re-parsing each chunk's text would lose reference link
  // definitions that sit in another chunk, usually at the end of the file.
  let tokens=[]
  function flush(){
    if(tokens.some(token=>token.type!=='space'))blocks.push({kind:'markdown',tokens})
    tokens=[]
  }
  function addPassage({item,stop}){
    placed.add(item)
    let id=stop?.id!=null?item.id+'#'+stop.id:item.id
    while(used.has(id))id+='_'
    used.add(id)
    // Match the archive's ::event IDs, including item-id#feature-id.
    itemByPassage.set(id,item.id)
    passageIds.set(id,id)
    if(stop?.id!=null&&!passageIds.has(String(stop.id)))passageIds.set(String(stop.id),id)
    if(!passageIds.has(item.id)||!stop)passageIds.set(item.id,id)
    const p=stop?.properties||{}
    entries.push({id,title:p.title||item.title,geometry:stop?stop.geometry:item.geometry,
      from:p.datetime||p.start_datetime||item.start,
      to:p.datetime||p.end_datetime||item.end})
    blocks.push({kind:'passage',key:id})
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
        addPassage(target)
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
    tokens.push(token)
  }
  flush()
  for(const item of items)if(!placed.has(item))addPassage({item})
  for(const asset of routes)blocks.push({kind:'route',asset})
  return {...collection,md,blocks,passageIds,itemByPassage,passages:passageFeatures(entries),photos,warnings}
}
