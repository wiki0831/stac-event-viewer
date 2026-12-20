import {today as currentDate} from '../dates.js'
import {query} from './navigation.js'

function dateValue(value){
  const time=Date.parse(value)
  return Number.isFinite(time)?time:null
}

export function timelineSort(collections,updateLinks){
  const original=collections.slice()
  const options=new Map([['','Catalog order'],['-start','Start · newest'],['start','Start · oldest'],
    ['end','End · earliest'],['-end','End · latest'],['-duration','Duration · longest'],
    ['duration','Duration · shortest']])
  const today=currentDate()
  function value(collection,field){
    const interval=collection.source.doc.extent?.temporal?.interval?.[0]
    switch(field){
      case 'start':return dateValue(interval?.[0])
      case 'end':return interval?.[1]===null&&collection.start ? Infinity : dateValue(interval?.[1])
      case 'duration':{
        const end=collection.end===null?today:collection.end
        if(!collection.start||!end)return null
        return (Date.parse(end)-Date.parse(collection.start))/86400000
      }
    }
  }
  let active='',keys=[]
  function apply(sortby){
    const parts=sortby?sortby.split(',').map(s=>s.trim().replace(/^\+/,'')):[]
    const next=parts.every(p=>p&&options.has(p))?parts.join(','):''
    if(active===next)return
    active=next
    keys=active?active.split(',').map(key=>({field:key.replace(/^-/,''),
      direction:key.startsWith('-')?-1:1})):[]
    collections.splice(0,collections.length,...original)
    if(!keys.length)return
    collections.sort((a,b)=>{
      for(const {field,direction} of keys){
        const x=value(a,field),y=value(b,field)
        if(x==null||y==null){
          if(x==null&&y==null)continue
          return x==null?1:-1
        }
        const order=x-y
        if(order)return direction*order
      }
      return 0
    })
  }
  function mount(host,onChange){
    const select=document.createElement('select')
    select.setAttribute('aria-label','Sort timeline by')
    for(const [key,label] of options)select.add(new Option(label,key))
    if(!options.has(active))select.add(new Option(active,active))
    select.value=active
    select.onchange=()=>{
      apply(select.value)
      const url=new URL(location.href)
      if(active)url.searchParams.set('sortby',active)
      else url.searchParams.delete('sortby')
      history.replaceState(history.state,'',url.pathname+query(url.searchParams))
      updateLinks()
      onChange()
    }
    host.append(select)
  }
  function detail(collection){
    if(keys[0]?.field!=='duration')return ''
    const days=value(collection,'duration')
    return days==null?'':days+(days===1?' day':' days')
  }
  return {apply,mount,detail}
}
