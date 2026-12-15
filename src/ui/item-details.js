import {resolveHref} from '../stac.js'
import '../styles/item-details.css'

function element(tag,text){
  const el=document.createElement(tag)
  if(text!=null)el.textContent=text
  return el
}

function link(label,href,base){
  const a=element('a',label)
  try{a.href=resolveHref(href,base)}
  catch{return element('span',href ? label+' · '+href : label)}
  return a
}

function disclosure(title,content){
  const details=element('details')
  details.append(element('summary',title),content)
  return details
}

function legend(classes){
  const list=element('dl')
  for(const c of classes){
    const title=element('dd',c.title||c.name||c.description)
    if(/^[a-f0-9]{6}$/i.test(c.color_hint)){
      const chip=element('span')
      chip.style.backgroundColor='#'+c.color_hint
      title.prepend(chip)
    }
    list.append(element('dt',c.value),title)
  }
  list.className='legend'
  return disclosure('Classes ('+classes.length+')',list)
}

function fields(values){
  const list=element('dl')
  for(const [key,value] of Object.entries(values)){
    if(value==null)continue
    const row=element('dd')
    if(key==='classification:classes'&&Array.isArray(value)&&value.every(c=>c?.value!=null)){
      row.append(legend(value))
    }else if(Array.isArray(value)&&value.every(v=>typeof v!=='object')){
      row.textContent=value.join(', ')
    }else if(typeof value==='object'){
      row.append(disclosure('View details',element('pre',JSON.stringify(value,null,2))))
    }else row.textContent=value
    list.append(element('dt',key),row)
  }
  return list
}

function assetRow(key,asset,url,compact){
  const {href,title,type,roles,description,...metadata}=asset
  const row=element('div')
  row.className='asset-row'
  const info=[title&&key,type,roles?.filter(role=>role!==key).join(', ')].filter(Boolean)
  row.append(link(title||key,href,url))
  if(info.length)row.append(element('small',info.join(' · ')))
  if(description){
    const text=element('p',description)
    row.append(compact?disclosure('Description',text):text)
  }
  for(const name of ['bands','raster:bands','eo:bands']){
    if(!Array.isArray(metadata[name]))continue
    metadata[name].forEach((band,i)=>{
      if(band)row.append(disclosure('Band '+(i+1)+(band.name?' · '+band.name:''),fields(band)))
    })
    delete metadata[name]
  }
  if(Object.keys(metadata).length)row.append(disclosure('Asset metadata',fields(metadata)))
  return row
}

export function itemDetails({doc,url,collection}){
  const panel=element('section')
  panel.className='item-details'
  const {title,description,...properties}=doc.properties||{}
  const assets=Object.entries(doc.assets||{})
  if(assets.length){
    panel.append(element('h3','Assets ('+assets.length+')'))
    for(const [key,asset] of assets)if(asset)panel.append(assetRow(key,asset,url,assets.length>1))
  }
  const heading=element('h3','Item metadata')
  heading.append(link('View JSON ↗',url,url))
  panel.append(heading,fields({
    'Item ID':doc.id,Collection:doc.collection||collection?.id,
    Geometry:doc.geometry?.type,'Bounding box':doc.bbox,'STAC version':doc.stac_version
  }))
  if(Object.keys(properties).length)panel.append(element('h3','Properties'),fields(properties))
  const links=element('ul')
  for(const l of doc.links||[]){
    const li=element('li')
    li.append(link(l.title||l.rel||l.href,l.href,url))
    if(l.title&&l.rel)li.append(' · '+l.rel)
    links.append(li)
  }
  for(const href of doc.stac_extensions||[]){
    const li=element('li','Extension · ')
    li.append(link(href,href,url))
    links.append(li)
  }
  if(links.childElementCount)panel.append(disclosure('Links and extensions ('+links.childElementCount+')',links))
  return panel
}
