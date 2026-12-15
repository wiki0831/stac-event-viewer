import {eventColor} from './colors.js'

const configured=import.meta.env.VITE_STAC_CATALOG||document.querySelector('meta[name="stac-catalog"]').content
export const catalogURL=()=>new URL(new URLSearchParams(location.search).get('catalog')||configured,document.baseURI)
function viewerLink(item){
  const params=new URLSearchParams(location.search)
  for(const key of ['view','items','story','moment','photo'])params.delete(key)
  if(item?.narrative)params.set('story',item.id)
  else if(item)params.set('items',item.events[0])
  return location.pathname+(params.size?'?'+params:'')
}
export const eventLink=viewerLink

export function currentEvent(items){
  const url=new URL(location.href)
  const params=url.searchParams
  if(params.has('items'))return items.find(item=>!item.narrative&&item.events[0]===params.get('items'))
  const item=items.find(item=>item.id===params.get('story'))
  // Upgrade old story=event-… bookmarks while retaining the view and photo.
  if(item&&!item.narrative){
    params.delete('story')
    params.set('items',item.events[0])
    history.replaceState(history.state,'',url)
  }
  return item
}

export function setupNavigation(render){
  const visit=path=>{
    history.pushState(null,'',path)
    render()
  }
  document.addEventListener('click',event=>{
    const link=event.target.closest('[data-archive], #event-nav a[href], #event-footer a[href]')
    if(!link||event.defaultPrevented||event.button||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return
    event.preventDefault()
    visit(link.pathname+link.search)
  })
  document.querySelector('#event-nav select').onchange=event=>visit(event.target.value)
  window.addEventListener('popstate',render)
  return visit
}

export function updateNavigation(nav,footer,items,current){
  nav.hidden=footer.hidden=!current
  if(!current)return
  nav.style.setProperty('--event-color',eventColor(current))
  const picker=nav.querySelector('select')
  picker.replaceChildren(...items.map(item=>new Option(item.title,eventLink(item))))
  picker.value=eventLink(current)
  nav.querySelector('strong').textContent=current.title
  picker.title=current.title

  const index=items.indexOf(current)
  for(const [rel,target] of [['prev',items[index-1]],['next',items[index+1]]]){
    for(const container of [nav,footer]){
      const link=container.querySelector('[rel="'+rel+'"]')
      if(target){
        link.href=eventLink(target)
        link.title=target.title
        link.removeAttribute('aria-disabled')
      }else{
        link.removeAttribute('href')
        link.removeAttribute('title')
        link.setAttribute('aria-disabled','true')
      }
    }
  }
}
