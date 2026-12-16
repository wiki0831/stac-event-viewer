import {eventColor} from './colors.js'
import {isPlainClick} from './dom.js'

const configured=import.meta.env.VITE_STAC_CATALOG||document.querySelector('meta[name="stac-catalog"]').content
export const catalogURL=()=>new URL(new URLSearchParams(location.search).get('catalog')||configured,document.baseURI)
export function storyLink(story,event,point){
  const params=new URLSearchParams(location.search)
  for(const key of ['view','collections','items','story','event','point','photo'])params.delete(key)
  if(story)params.set('story',story.id)
  if(event)params.set('event',event.id)
  if(Number.isInteger(point))params.set('point',point)
  return location.pathname+(params.size?'?'+params:'')
}

export function currentStory(stories){
  const url=new URL(location.href)
  const params=url.searchParams
  // Upgrade old bookmarks without adding an extra browser history entry.
  if(params.has('moment')){
    if(!params.has('event'))params.set('event',params.get('moment'))
    params.delete('moment')
    history.replaceState(history.state,'',url)
  }
  const id=params.get('story')
  if(!id)return
  return stories.find(s=>s.id===id)||
    stories.find(s=>s.markdown?.key===id&&(!params.has('collections')||s.url===params.get('collections')))
}

export function setupNavigation(render){
  const template=document.querySelector('#collection-nav-links')
  for(const nav of document.querySelectorAll('.collection-nav')){
    nav.replaceChildren(template.content.cloneNode(true))
  }
  // jump=true scrolls to the linked passage even when the collection is already open.
  const visit=(path,jump=false)=>{
    history.pushState(null,'',path)
    render(jump)
  }
  document.addEventListener('click',event=>{
    const link=event.target.closest('[data-archive], .collection-nav a[href]')
    if(!link||event.defaultPrevented||!isPlainClick(event))return
    event.preventDefault()
    visit(link.pathname+link.search)
  })
  document.querySelector('.event-picker select').onchange=event=>visit(event.target.value)
  window.addEventListener('popstate',render)
  return visit
}

export function updateNavigation(stories,current){
  const index=current?stories.findIndex(s=>s.id===current.id):-1
  for(const nav of document.querySelectorAll('.collection-nav')){
    nav.hidden=!current
    if(current)updateCollectionNav(nav,stories[index-1],stories[index+1])
  }
}

export function updatePicker(container,stories,current,assets){
  container.hidden=!current&&!assets
  if(container.hidden)return
  const picker=container.querySelector('select')
  const title=current?.title??'All'
  function destination(story){
    const path=storyLink(story)
    if(!assets)return path
    const url=new URL(path,location.href)
    url.searchParams.set('view','Asset')
    return url.pathname+url.search
  }
  container.classList.toggle('all',!current)
  container.style.setProperty('--event-color',current?eventColor(current):'')
  container.querySelector('strong').textContent=title
  picker.title=title
  picker.disabled=!stories.length
  const options=stories.map(story=>new Option(story.title,destination(story)))
  if(assets)options.unshift(new Option('All',destination()))
  picker.replaceChildren(...options)
  picker.value=destination(current)
}

function updateCollectionNav(nav,previous,next){
  for(const [rel,target] of [['prev',previous],['next',next]]){
    const link=nav.querySelector(`[rel="${rel}"]`)
    if(target){
      link.href=storyLink(target)
      link.title=target.title
      link.removeAttribute('aria-disabled')
    }else{
      link.removeAttribute('href')
      link.removeAttribute('title')
      link.setAttribute('aria-disabled','true')
    }
  }
}
