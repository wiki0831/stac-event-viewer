import {eventColor} from './colors.js'

function duration(d){
  if(!d.end)return null
  const [year,month,day]=d.end.slice(0,10).split('-').map(Number)
  const last=day?Date.UTC(year,month-1,day):Date.UTC(year,month||12,0)
  return (last-Date.parse(d.start.slice(0,10)))/86400000
}

function color(d){
  const hex=eventColor(d)
  const [r,g,b]=hex.slice(1).match(/../g).map(v=>parseInt(v,16))
  const max=Math.max(r,g,b),delta=max-Math.min(r,g,b)
  if(delta<20)return max/256-1
  const hue=max===r?(g-b)/delta:max===g?2+(b-r)/delta:4+(r-g)/delta
  return (hue+6.5)%6
}

const operations={
  duration,
  color
}

function fieldValue(d,path){
  return path.split('.').reduce((value,key)=>value?.[key],d)
}

export function validateTimelineSorts(sorts){
  if(!Array.isArray(sorts))throw Error('Timeline sorts must be an array.')
  const ids=new Set()
  for(const sort of sorts){
    if(!sort||typeof sort.id!=='string'||!sort.id||ids.has(sort.id)||
      typeof sort.label!=='string'||!sort.label||
      !['asc','desc',undefined].includes(sort.direction)||
      (typeof sort.field==='string')===(typeof sort.operation==='string')||
      (typeof sort.field==='string'&&!sort.field)||
      (sort.operation!==undefined&&!Object.hasOwn(operations,sort.operation))||
      (sort.suffix!==undefined&&typeof sort.suffix!=='string')){
      throw Error('Invalid timeline sort definition.')
    }
    ids.add(sort.id)
  }
}

export function timelineSort(host,spans,sorts,refresh){
  validateTimelineSorts(sorts)
  if(!sorts.length)return ()=>''

  const select=document.createElement('select')
  select.setAttribute('aria-label','Sort timeline by')
  for(const {id,label} of sorts)select.add(new Option(label,id))
  select.value=sorts.some(sort=>sort.id===host.dataset.sort)?host.dataset.sort:sorts[0].id
  host.querySelector('.clock').append(select)

  const definition=()=>sorts.find(sort=>sort.id===select.value)
  const valueFor=(sort,d)=>sort.field?fieldValue(d,sort.field):operations[sort.operation](d)
  function sort(){
    const config=definition(),direction=config.direction==='desc'?-1:1
    spans.sort(({d:a},{d:b})=>{
      if(a.summary!==b.summary)return a.summary?-1:1
      const x=valueFor(config,a),y=valueFor(config,b)
      const order=x==null||y==null?Number(x==null)-Number(y==null):
        direction*(x<y?-1:x>y?1:0)
      return order||a.start.localeCompare(b.start)||a.title.localeCompare(b.title)
    })
  }
  sort()
  select.onchange=()=>{
    host.dataset.sort=select.value
    sort()
    refresh()
  }
  return d=>{
    const config=definition(),value=valueFor(config,d)
    if(config.operation==='duration'&&value===1&&config.suffix===' days')return '1 day'
    return value==null||!config.suffix?'':value+config.suffix
  }
}
