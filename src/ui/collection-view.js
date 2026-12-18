import {marked} from 'marked'
import purify from 'dompurify'
import {resolveHref,loadRoute,isRoute} from '../stac.js'
import {passageDate} from '../dates.js'
import {reader,atCollectionTitle} from './reader.js'
import {actionBar} from './asset-actions.js'
import {collectionLink} from './navigation.js'
import {isPlainClick} from './dom.js'

const sanitizeOptions={USE_PROFILES:{html:true},FORBID_TAGS:['style','form','input','button'],FORBID_ATTR:['style','id','class','srcset']}

// Render Markdown text, such as a description, resolving its links against base.
function markdownPart(text,base){
  // A template is inert: images load only after their URLs are resolved and they are marked lazy.
  const template=document.createElement('template')
  template.innerHTML=purify.sanitize(marked.parse(text),sanitizeOptions)
  for(const img of template.content.querySelectorAll('img')){
    try{
      img.loading='lazy'
      img.src=img.dataset.asset=resolveHref(img.getAttribute('src'),base)
    }catch{img.replaceWith('Image unavailable')}
  }
  for(const a of template.content.querySelectorAll('a[href]')){
    let url
    try{url=new URL(a.getAttribute('href'),base||location.href)}catch{a.removeAttribute('href');continue}
    if(/^https?:$/.test(url.protocol))a.href=url
    else a.removeAttribute('href')
  }
  const part=document.createElement('div')
  part.append(template.content)
  return part
}

const isEmpty=value=>value==null||value===''

// Nested values become one row per leaf, keyed by its path, such as providers[0].name.
// A list of plain values stays one row.
function flatten(entries,prefix=''){
  return entries.flatMap(([key,value])=>{
    if(isEmpty(value))return []
    if(value instanceof Node||typeof value!=='object')return [[prefix+key,value]]
    if(Array.isArray(value)){
      if(value.every(v=>isEmpty(v)||typeof v!=='object')){
        const values=value.filter(v=>!isEmpty(v))
        return values.length?[[prefix+key,values.join(', ')]]:[]
      }
      return flatten(value.map((v,i)=>['['+i+']',v]),prefix+key)
    }
    return flatten(Object.entries(value),prefix+key+'.')
  })
}

// A collapsed list of metadata fields, shown beside a title. The summary counts the top-level fields.
function propertyList(fields){
  const entries=Object.entries(fields).filter(([,value])=>!isEmpty(value))
  const rows=flatten(entries)
  if(!rows.length)return []
  const details=document.createElement('details'),summary=document.createElement('summary'),list=document.createElement('dl')
  details.className='properties'
  summary.textContent='Metadata · '+entries.length
  for(const [key,value] of rows){
    const term=document.createElement('dt'),definition=document.createElement('dd')
    term.textContent=key
    if(value instanceof Node)definition.append(value)
    else definition.textContent=String(value)
    list.append(term,definition)
  }
  details.append(summary,list)
  return [details]
}

const omit=(doc,keys)=>Object.fromEntries(Object.entries(doc).filter(([key])=>!keys.includes(key)))

// Link relations the viewer follows or draws itself. Metadata lists the others.
const followed=new Set(['self','root','parent','child','item','items','collection','data','next','prev','preview'])

// Links and assets the story does not show, as a list of links for Metadata.
function linkList(refs,name){
  const list=document.createElement('ul')
  for(const ref of refs){
    if(!/^https?:$/.test(new URL(ref.href).protocol))continue
    const entry=document.createElement('li'),a=document.createElement('a')
    a.href=ref.href
    a.target='_blank'
    a.rel='noopener'
    a.textContent=name(ref)
    entry.append(a)
    if(ref.type)entry.append(' · '+ref.type.split(';')[0])
    list.append(entry)
  }
  return list.children.length?list:null
}
const assetName=asset=>asset.title||asset.key
const linkName=link=>link.title?link.rel+' · '+link.title:link.rel
// Values the story does not render, for Metadata: images, routes, dates, extents and links it follows are shown elsewhere.
const unrendered=(fields,assets,links)=>({
  ...fields,
  assets:linkList(assets.filter(asset=>asset.kind!=='image'&&!isRoute(asset)),assetName),
  links:linkList(links.filter(link=>!followed.has(link.rel)),linkName)
})

function passageMarker(passage){
  const marker=document.createElement('div')
  const date=passageDate(passage)
  marker.dataset.passage=passage.id
  marker.dataset.date=date
  marker.textContent=date+' · '+passage.properties.title
  return marker
}

// Asset hrefs are already absolute.
// A story image carries the Asset view's actions, as its tile there does: Asset shows it among
// the Collection's assets, View opens it in the preview over the story. Each keeps a link, so a
// click into a new tab opens the Asset view.
function assetActions(asset,map,view){
  const name=asset.alt||asset.title||asset.key||''
  return actionBar([
    {kind:'grid',label:'Asset',href:map.assetLink(asset,false),ariaLabel:'Show among assets: '+name,onclick:()=>map.showAsset(asset)},
    {kind:'enlarge',label:'View',href:map.assetLink(asset,true),ariaLabel:'View '+name,onclick:()=>view(asset)}
  ])
}
// The image and its actions in holder. Until the image loads the holder has no width, so the
// actions wait for it rather than squeeze into a sliver.
function withActions(holder,img,asset,map,view){
  holder.className='story-asset'
  holder.dataset.asset=asset.href
  holder.append(img,assetActions(asset,map,view))
  const loaded=()=>holder.classList.add('loaded')
  if(img.complete&&img.naturalWidth)loaded()
  else img.addEventListener('load',loaded,{once:true})
  return holder
}

function assetFigure(asset,map,view){
  const img=new Image()
  img.alt=asset.alt??asset.title??asset.key??''
  img.loading='lazy'
  img.src=asset.href
  return withActions(document.createElement('figure'),img,asset,map,view)
}

function routeFigure(asset,title,focusRoute){
  const figure=document.createElement('figure'),button=document.createElement('button')
  button.textContent='↗ '+title
  button.route={url:asset.href,asset:{...asset,title}}
  button.onclick=()=>focusRoute(button,true)
  figure.append(button)
  return figure
}

// List the Collection's Items in reading order, since the timeline shows only their dates.
// Selecting one jumps to its passage, so the timeline and map follow.
function itemIndex(article,passagesById,words,jump){
  const markers=[...article.querySelectorAll('[data-passage]')]
  const hasItems=markers.length>=2
  const index=document.createElement(hasItems?'details':'div')
  index.className='item-index'
  const time=document.createElement('span')
  time.className='read-time'
  time.textContent=Math.max(1,Math.ceil(words/220))+' min read'
  if(!hasItems){
    index.append(time)
    return index
  }
  const summary=document.createElement('summary')
  summary.append(markers.length+' items · ',time)
  const list=document.createElement('ol')
  for(const marker of markers){
    const id=marker.dataset.passage
    const entry=document.createElement('li'),button=document.createElement('button')
    button.textContent=passagesById.get(id).properties.title
    button.onclick=()=>{
      index.open=false
      marker.tabIndex=-1
      marker.focus({preventScroll:true})
      jump(id)
    }
    entry.append(button)
    list.append(entry)
  }
  index.append(summary,list)
  return index
}

// Render a loaded collection into host and track the passage being read.
// The map callbacks: ready() resolves when routes can be drawn, following() reads the Follow
// control, showPassage(feature,explicit), showWholeCollection() and showRoute(data,{manual,title}).
// assetLink(asset,view) links a story image into the Asset view and showAsset(asset) goes there.
// viewAssets(assets,index) opens the preview over the story.
export function renderCollection(d,host,map){
  const article=document.createElement('article')
  const passagesById=new Map(d.passages.map(passage=>[passage.id,passage]))
  let words=0,latest,disposed=false
  function text(markdown,base){
    const part=markdownPart(markdown,base)
    words+=part.textContent.match(/\S+/g)?.length||0
    return part
  }
  const imageAssets=new Map()
  for(const asset of d.imageAssets){
    if(!imageAssets.has(asset.item))imageAssets.set(asset.item,[])
    imageAssets.get(asset.item).push(asset)
  }
  // An image asset the description shows inline appears only there. The others go above the description.
  const assetsByHref=new Map(d.imageAssets.map(asset=>[asset.href,asset]))
  // View steps through the story's images in the order they appear.
  function view(asset){
    const hrefs=[...new Set([...article.querySelectorAll('.story-asset')].map(el=>el.dataset.asset))]
    map.viewAssets(hrefs.map(href=>{
      const asset=assetsByHref.get(href)
      return {...asset,links:[{collection:d,item:asset.item}]}
    }),Math.max(0,hrefs.indexOf(asset.href)))
  }
  function section(markdown,base,assets=[]){
    const part=markdown?text(markdown,base):null
    const inlineImages=Array.from(part?.querySelectorAll('img[data-asset]')??[])
    // An image the description shows that is one of the catalog's assets gets the actions too.
    for(const img of inlineImages){
      const asset=assetsByHref.get(img.dataset.asset)
      if(!asset)continue
      const wrap=document.createElement('span')
      img.replaceWith(wrap)
      withActions(wrap,img,asset,map,view)
    }
    const inline=new Set(inlineImages.map(img=>img.dataset.asset))
    const figures=assets.filter(asset=>!inline.has(asset.href)).map(asset=>assetFigure(asset,map,view))
    return {part,nodes:part?[...figures,part]:figures}
  }
  // The Collection's description and its own images introduce the Items.
  // The Collection's Metadata sits under its title and dates, as an Item's does under its marker.
  const metadata=propertyList(unrendered(
    omit(d.source.doc,['type','id','stac_version','title','description','links','assets','extent','color']),
    d.source.assets,d.source.links))
  article.append(...section(d.source.doc.description,d.url,imageAssets.get(undefined)).nodes)
  for(const item of d.items){
    const marker=passageMarker(passagesById.get(item.id))
    const {part,nodes}=section(item.description,item.url,imageAssets.get(item))
    // A description that opens with its own heading names the Item, so the marker needs only the date.
    // The Item's title, in the marker or that heading, links to the Item.
    const heading=part?.firstElementChild?.matches('h2,h3')?part.firstElementChild:null
    // A heading that holds a link of its own cannot hold another, so the date links instead.
    if(heading?.querySelector('a'))marker.replaceChildren(itemLink(item.id,[marker.dataset.date]))
    else if(heading){
      marker.textContent=marker.dataset.date
      heading.replaceChildren(itemLink(item.id,[...heading.childNodes]))
    }else marker.replaceChildren(marker.dataset.date+' · ',itemLink(item.id,[item.title]))
    const routes=item.assets.filter(isRoute).map(asset=>routeFigure(asset,asset.title||item.title,focusRoute))
    const fields={...omit(item.properties,['title','description','datetime','start_datetime','end_datetime']),
      ...omit(item.doc,['type','stac_version','id','geometry','bbox','properties','links','assets','collection'])}
    article.append(marker,...propertyList(unrendered(fields,item.assets,item.links)),...nodes,...routes)
  }
  // A plain click jumps to the passage, so the timeline and map follow. Other clicks open the link.
  function itemLink(id,contents){
    const link=document.createElement('a')
    link.className='item-link'
    link.href=collectionLink(d,id)
    link.append(...contents)
    link.onclick=e=>{
      if(!isPlainClick(e))return
      e.preventDefault()
      reading.jump(id)
    }
    return link
  }
  if(d.passages.length)article.prepend(itemIndex(article,passagesById,words,id=>reading.jump(id)))
  article.prepend(...metadata)
  host.replaceChildren(article)
  const reading=reader(article,passagesById,map.showPassage,()=>{
    latest=null
    map.showWholeCollection()
  })
  article.addEventListener('error',e=>{if(e.target.tagName==='IMG')e.target.replaceWith('Image unavailable')},true)

  async function focusRoute(button,manual=false){
    if(!manual&&(atCollectionTitle()||!map.following()))return
    latest=button
    try{
      await map.ready()
      // Share an in-flight load with clicks and later visits to this passage.
      button.route.pending??=loadRoute(button.route)
      const data=await button.route.pending
      if(disposed||latest!==button||(!manual&&!map.following()))return
      map.showRoute(data,{manual,title:button.route.asset.title})
    }catch(e){
      button.route.pending=null
      console.error(e)
      button.textContent='Route unavailable'
    }
  }
  let observer
  const routeButtons=article.querySelectorAll('figure button')
  if(routeButtons.length){
    observer=new IntersectionObserver(entries=>{
      for(const entry of entries)if(entry.isIntersecting)focusRoute(entry.target)
    },{rootMargin:'-30% 0px -10%'})
    routeButtons.forEach(button=>observer.observe(button))
  }
  return {
    ...reading,
    disconnect(){
      disposed=true
      observer?.disconnect()
      reading.disconnect()
    }
  }
}
