import {marked} from 'marked'
import purify from 'dompurify'
import {resolveHref,loadRoute} from '../stac.js'
import {passageDate} from '../dates.js'
import {reader,atCollectionTitle} from './reader.js'

const sanitizeOptions={USE_PROFILES:{html:true},FORBID_TAGS:['style','form','input','button'],FORBID_ATTR:['style','id','class','srcset']}

function markdownPart(tokens,base){
  // A template is inert: images load only after their URLs are resolved and they are marked lazy.
  const template=document.createElement('template')
  template.innerHTML=purify.sanitize(marked.parser(tokens),sanitizeOptions)
  for(const img of template.content.querySelectorAll('img')){
    try{img.loading='lazy';img.src=resolveHref(img.getAttribute('src'),base)}catch{img.replaceWith('Image unavailable')}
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

function passageMarker(passage,key){
  const marker=document.createElement('div')
  const date=passageDate(passage)
  marker.dataset.passage=key
  marker.dataset.date=date
  marker.textContent=date+' · '+passage.properties.title
  return marker
}

function assetFigure(kind,asset,base,focusRoute){
  const figure=document.createElement('figure')
  try{
    const url=resolveHref(asset.href,base)
    if(kind==='route'){
      const button=document.createElement('button')
      button.textContent='↗ '+(asset.title||'Show route')
      button.route={url,asset}
      button.onclick=()=>focusRoute(button,true)
      figure.append(button)
    }else{
      const img=new Image()
      figure.dataset.photo=asset.id
      img.alt=asset.alt??asset.title??asset.key??''
      img.loading='lazy'
      img.src=url
      figure.append(img)
    }
  }catch{figure.textContent='Asset unavailable'}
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
  for(const {kind,asset,key,tokens} of d.blocks){
    if(kind==='markdown'){
      const part=markdownPart(tokens,d.md)
      words+=part.textContent.match(/\S+/g)?.length||0
      article.append(part)
    }else if(kind==='passage'){
      const passage=passagesById.get(key)
      if(passage)article.append(passageMarker(passage,key))
    }else{
      article.append(assetFigure(kind,asset,d.url,focusRoute))
    }
  }
  // A passage that opens with its own heading only needs the date in its marker.
  for(const heading of article.querySelectorAll('[data-passage] + div > :is(h2,h3):first-child')){
    const marker=heading.parentElement.previousElementSibling
    marker.textContent=marker.dataset.date
  }
  if(d.markdown||d.passages.length>=2)article.prepend(itemIndex(article,passagesById,words,id=>reading.jump(id)))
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
