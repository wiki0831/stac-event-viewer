// Fall back to a consistent palette for catalogs without a single display color.
const palette=['#c2cca1','#e39968','#83bac4','#e8ba61','#bb9cc9','#68a482',
  '#b45948','#7893bf','#e9cb9d','#689794','#d48e9e','#a7afcf']
export const isHexColor=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)

export function eventColor(event){
  for(const color of [event?.color,event?.collection?.color])
    if(isHexColor(color))return color
  const identity=event?.collection?.id||event?.id||''
  let hash=0
  for(const char of identity)hash=(31*hash+char.codePointAt(0))>>>0
  return palette[hash%palette.length]
}

function isLight(color){
  const [r,g,b]=color.slice(1).match(/../g).map(hex=>{
    const c=parseInt(hex,16)/255
    return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4
  })
  const luminance=0.2126*r+0.7152*g+0.0722*b
  return luminance>0.179
}

export function markerColors(event){
  const color=eventColor(event)
  return {color,outline:isLight(color)?'#232820':'#fff6de'}
}

export function applyColor(element,color){
  element.style.setProperty('--tape',color)
  element.style.setProperty('--label-text',isLight(color)?'#000':'#fff')
}
