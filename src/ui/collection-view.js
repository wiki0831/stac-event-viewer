import {marked} from 'marked'
import purify from 'dompurify'
import {resolveHref,loadRoute,isRoute} from '../stac.js'
import {passageDate} from '../dates.js'
import {reader,atCollectionTitle} from './reader.js'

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

// A collapsed list of metadata fields, shown beside a title. Nested values show as JSON.
function propertyList(fields){
  const entries=Object.entries(fields).filter(([,value])=>value!=null&&value!=='')
  if(!entries.length)return []
  const details=document.createElement('details'),summary=document.createElement('summary'),list=document.createElement('dl')
  details.className='properties'
  summary.textContent='Details · '+entries.length
  for(const [key,value] of entries){
    const term=document.createElement('dt'),definition=document.createElement('dd')
    term.textContent=key
    if(typeof value==='object'){
      const pre=document.createElement('pre')
      pre.textContent=JSON.stringify(value,null,1)
      definition.append(pre)
    }else definition.textContent=String(value)
    list.append(term,definition)
  }
  details.append(summary,list)
  return [details]
}

const omit=(doc,keys)=>Object.fromEntries(Object.entries(doc).filter(([key])=>!keys.includes(key)))

function passageMarker(passage){
  const marker=document.createElement('div')
  const date=passageDate(passage)
  marker.dataset.passage=passage.id
  marker.dataset.date=date
  marker.textContent=date+' · '+passage.properties.title
  return marker
}

// Asset hrefs are already absolute.
function assetFigure(asset){
  const figure=document.createElement('figure'),img=new Image()
  figure.dataset.asset=asset.href
  img.alt=asset.alt??asset.title??asset.key??''
  img.loading='lazy'
  img.src=asset.href
  figure.append(img)
  return figure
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
  function section(markdown,base,assets=[]){
    const part=markdown?text(markdown,base):null
    const inline=new Set(Array.from(part?.querySelectorAll('img[data-asset]')??[],img=>img.dataset.asset))
    const figures=assets.filter(asset=>!inline.has(asset.href)).map(assetFigure)
    return {part,nodes:part?[...figures,part]:figures}
  }
  // The Collection's description and its own images introduce the Items.
  article.append(...propertyList(omit(d.source.doc,['type','id','stac_version','title','description','links','assets'])),
    ...section(d.source.doc.description,d.url,imageAssets.get(undefined)).nodes)
  for(const item of d.items){
    const marker=passageMarker(passagesById.get(item.id))
    const {part,nodes}=section(item.description,item.url,imageAssets.get(item))
    // A description that opens with its own heading names the Item, so the marker needs only the date.
    if(part?.firstElementChild?.matches('h2,h3'))marker.textContent=marker.dataset.date
    const routes=item.assets.filter(isRoute).map(asset=>routeFigure(asset,asset.title||item.title,focusRoute))
    article.append(marker,...propertyList(omit(item.properties,['title','description'])),...nodes,...routes)
  }
  if(d.passages.length)article.prepend(itemIndex(article,passagesById,words,id=>reading.jump(id)))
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
