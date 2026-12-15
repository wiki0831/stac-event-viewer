const id='asset-preview'
const preview=p=>p.roles?.some(r=>['thumbnail','overview','visual'].includes(r))||
  /^(thumbnail|preview|overview|visual)$/i.test(p.key)

const rad=Math.PI/180
const mercator=lat=>Math.asinh(Math.tan(lat*rad))

// Sentinel-1 SLC quicklooks are sampled in radar coordinates. Approximate
// their display proportions using the same projected extent as the map.
export function radarRatio(item,photo){
  const p=item?.properties
  if(p?.constellation!=='sentinel-1'||p['sar:product_type']!=='SLC'||
    photo.event!==item.id||!photo.roles?.includes('thumbnail'))return
  const box=item.doc.bbox
  if(box?.length!==4||!box.every(Number.isFinite))return
  const [west,south,east,north]=box
  if(west>=east||south>=north||south<=-85||north>=85)return
  return (east-west)*rad/(mercator(north)-mercator(south))
}

// Resample north-up geographic previews into the Mercator map's vertical scale.
function project(image,west,south,east,north,radar){
  // A sensor quicklook may be in acquisition order, unrelated to the map axes.
  const ratio=image.naturalWidth/image.naturalHeight
  const geographic=(east-west)/(north-south)
  if(!radar&&Math.abs(ratio/geographic-1)>.05)return null
  const canvas=document.createElement('canvas')
  canvas.width=image.naturalWidth
  canvas.height=image.naturalHeight
  const ctx=canvas.getContext('2d')
  const top=mercator(north),step=(mercator(south)-top)/canvas.height
  for(let y=0;y<canvas.height;y++){
    const lat=Math.atan(Math.sinh(top+(y+.5)*step))/rad
    const row=Math.floor((north-lat)/(north-south)*canvas.height)
    ctx.drawImage(image,0,row,canvas.width,1,0,y,canvas.width,1)
  }
  return canvas
}

export function mapPreview(map,item,photos,bounds){
  const {collection,doc}=item
  const local=item.photos.filter(preview)
  const choices=local.length?local:photos.filter(p=>collection&&p.collection===collection&&!p.event&&preview(p))
  if(!choices.length||!['Polygon','MultiPolygon'].includes(doc.geometry?.type))return
  const box=(local.length?doc.bbox:collection.bbox)||bounds(doc.geometry)
  const [west,south]=box,[east,north]=box.slice(box.length/2)
  if(![west,south,east,north].every(Number.isFinite)||west>=east||south>=north||south<=-90||north>=90)return
  const coordinates=[[west,north],[east,north],[east,south],[west,south]]
  const control=document.createElement('div')
  control.id='preview-controls'
  control.innerHTML='<label><input type="checkbox"><span></span></label><select aria-label="Map preview"></select><input type="range" aria-label="Preview opacity" value="85"><small role="status"></small>'
  const [toggle,opacity]=control.querySelectorAll('input')
  const label=control.querySelector('span'),picker=control.querySelector('select'),status=control.querySelector('small')
  choices.forEach((p,i)=>picker.add(new Option(p.title||p.key,i)))
  picker.hidden=choices.length===1
  document.querySelector('#controls').append(control)
  let image
  function clear(){
    if(image)image.onload=image.onerror=null
    if(map.getLayer(id)){
      map.removeLayer(id)
      map.removeSource(id)
      map.setPaintProperty('moment-area','fill-opacity',.2)
      map.setPaintProperty('moment-line','line-opacity',1)
    }
  }
  function update(){
    clear()
    status.textContent=''
    opacity.hidden=!toggle.checked
    if(!toggle.checked)return
    image=new Image()
    image.crossOrigin='anonymous'
    image.onerror=()=>{
      status.textContent='Preview unavailable'
      toggle.checked=false
      opacity.hidden=true
    }
    image.onload=()=>{
      const canvas=project(image,west,south,east,north,radarRatio(item,choices[picker.value]))
      if(!canvas){
        toggle.checked=false
        opacity.hidden=true
        if(choices.length===1)control.remove()
        else status.textContent='Preview does not fit map bounds'
        return
      }
      map.addSource(id,{type:'canvas',canvas,coordinates,animate:false})
      map.addLayer({id,type:'raster',source:id,paint:{'raster-opacity':opacity.value/100,'raster-fade-duration':0}},'line')
      map.setPaintProperty('moment-area','fill-opacity',0)
      map.setPaintProperty('moment-line','line-opacity',0)
    }
    image.src=choices[picker.value].href
  }
  function choose(){
    const p=choices[picker.value]
    const year=(p.description||p.title||'').match(/(?:19|20)\d{2}/)?.[0]
    label.textContent=radarRatio(item,p)?'Approx. preview':local.length?'Preview':['Collection preview',year].filter(Boolean).join(' · ')
    label.title=p.description||p.title||p.key
    toggle.checked=Boolean(local.length||p.description?.split(/\s+/).includes(item.sourceId))
    update()
  }
  opacity.oninput=()=>{if(map.getLayer(id))map.setPaintProperty(id,'raster-opacity',opacity.value/100)}
  toggle.onchange=update
  picker.onchange=choose
  choose()
  return ()=>{clear();control.remove()}
}
