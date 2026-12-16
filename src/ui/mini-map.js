import {markerColors} from './colors.js'

// A static square map for the asset viewer: OpenStreetMap tile images with the Item drawn
// on top in SVG. No map library or WebGL, so opening and closing the viewer stays cheap,
// and tiles the main map already loaded come from the browser cache.
const tileSize=256
const tileURL=(z,x,y)=>`https://tile.openstreetmap.org/${z}/${x}/${y}.png`
const svgNS='http://www.w3.org/2000/svg'

// Web Mercator: longitude and latitude to pixels in a world 256·2^z wide.
function project([lng,lat],z){
  const world=tileSize*2**z
  const sin=Math.sin(Math.max(-85.0511,Math.min(85.0511,lat))*Math.PI/180)
  return [(lng+180)/360*world,(0.5-Math.log((1+sin)/(1-sin))/(4*Math.PI))*world]
}

function positions(geometry){
  switch(geometry.type){
  case 'Point':return [geometry.coordinates]
  case 'MultiPoint':case 'LineString':return geometry.coordinates
  case 'MultiLineString':case 'Polygon':return geometry.coordinates.flat()
  case 'MultiPolygon':return geometry.coordinates.flat(2)
  default:return []
  }
}

// The highest zoom, up to max, at which the geometry fits inside the square with a margin.
function fitZoom(points,size,max){
  for(let z=max;z>0;z--){
    const pixels=points.map(p=>project(p,z))
    const xs=pixels.map(p=>p[0]),ys=pixels.map(p=>p[1])
    if(Math.max(...xs)-Math.min(...xs)<=size*0.7&&Math.max(...ys)-Math.min(...ys)<=size*0.7)return z
  }
  return 0
}

function shape(geometry,toPixel,colors){
  const path=lines=>lines.map(line=>'M'+line.map(p=>toPixel(p).map(n=>n.toFixed(1)).join(' ')).join('L')).join('')
  const element=document.createElementNS(svgNS,geometry.type.endsWith('Point')?'g':'path')
  if(geometry.type.endsWith('Point')){
    for(const p of positions(geometry)){
      const [x,y]=toPixel(p)
      const dot=document.createElementNS(svgNS,'circle')
      Object.entries({cx:x,cy:y,r:5,fill:colors.outline,stroke:colors.color,'stroke-width':4}).forEach(([k,v])=>dot.setAttribute(k,v))
      element.append(dot)
    }
    return element
  }
  const polygons=geometry.type==='Polygon'?[geometry.coordinates]:geometry.type==='MultiPolygon'?geometry.coordinates:null
  const lines=geometry.type==='LineString'?[geometry.coordinates]:geometry.type==='MultiLineString'?geometry.coordinates:polygons.flat()
  element.setAttribute('d',path(lines)+(polygons?'Z':''))
  element.setAttribute('fill',polygons?colors.color+'4d':'none')
  element.setAttribute('stroke',colors.color)
  element.setAttribute('stroke-width',3)
  return element
}

// Draw geometry in host, a square element. zoomed shows street level instead of the region.
export function drawMiniMap(host,geometry,collection,zoomed){
  const size=host.clientWidth
  const points=positions(geometry)
  if(!size||!points.length)return host.replaceChildren()
  const z=Math.min(zoomed?13:5,fitZoom(points,size,zoomed?13:5))
  const pixels=points.map(p=>project(p,z))
  const xs=pixels.map(p=>p[0]),ys=pixels.map(p=>p[1])
  const center=[(Math.min(...xs)+Math.max(...xs))/2,(Math.min(...ys)+Math.max(...ys))/2]
  const left=center[0]-size/2,top=center[1]-size/2
  const tiles=document.createElement('span')
  tiles.className='mini-tiles'
  const count=2**z
  for(let ty=Math.floor(top/tileSize);ty*tileSize<top+size;ty++){
    if(ty<0||ty>=count)continue
    for(let tx=Math.floor(left/tileSize);tx*tileSize<left+size;tx++){
      const img=new Image(tileSize,tileSize)
      img.alt=''
      img.decoding='async'
      img.src=tileURL(z,((tx%count)+count)%count,ty)
      img.style.transform=`translate(${tx*tileSize-left}px,${ty*tileSize-top}px)`
      tiles.append(img)
    }
  }
  const svg=document.createElementNS(svgNS,'svg')
  svg.setAttribute('viewBox',`0 0 ${size} ${size}`)
  svg.setAttribute('aria-hidden','true')
  svg.append(shape(geometry,p=>{const [x,y]=project(p,z);return [x-left,y-top]},markerColors(collection)))
  host.replaceChildren(tiles,svg)
}
