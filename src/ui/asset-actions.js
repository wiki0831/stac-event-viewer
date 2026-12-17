import {icon} from './icons.js'
import {isPlainClick} from './dom.js'

// One action on an asset image: a link when it has an href, otherwise a button. A plain click
// on a link runs onclick in its place; other clicks, such as into a new tab, follow the link.
export function assetAction({kind,label,href,onclick,title,ariaLabel}){
  const action=document.createElement(href?'a':'button'),text=document.createElement('span')
  text.textContent=label
  action.innerHTML=icon(kind)
  action.append(text)
  if(title)action.title=title
  if(ariaLabel)action.setAttribute('aria-label',ariaLabel)
  if(href){
    action.href=href
    action.onclick=e=>{
      if(!isPlainClick(e))return
      e.preventDefault()
      onclick()
    }
  }else action.onclick=onclick
  return action
}

// The bar of actions along the bottom of an asset image: its tile in the Asset view, or the
// image in a story. gallery.css styles it.
export function actionBar(actions){
  const bar=document.createElement('div')
  bar.className='print-actions'
  bar.append(...actions.map(assetAction))
  return bar
}
