// Reuse formatters for the three date precisions used by the catalog.
const formatter=options=>new Intl.DateTimeFormat('en-US',{timeZone:'UTC',year:'numeric',...options})
const year=formatter({}),month=formatter({month:'short'}),day=formatter({month:'short',day:'numeric'})
export const today=()=>new Date().toISOString().slice(0,10)

function date(value){
  if(!value)return ''
  const format=value.length===10?day:value.length>4?month:year
  const time=Date.parse(value.slice(0,10))
  return Number.isFinite(time)?format.format(time):''
}
export function period({start,end,passages}){
  if(!start)return 'Dates pending'
  // Preserve the precision of a matching passage when coverage spans a full month.
  const first=passages?.[0]?.properties,last=passages?.at(-1)?.properties
  const label=(day,partial)=>date(partial && day?.startsWith(partial)?partial:day)
  const from=label(start,first?.start),to=label(end,last?.end||last?.start)
  if(end===null)return from+' – Present'
  return to && to!==from?from+' – '+to:from
}

// Build a GeoJSON Feature with display dates for each reader passage.
export function passageFeatures(entries){
  return entries.map(({id,title,geometry=null,...time})=>{
    const from=time.start_datetime||time.datetime,to=time.end_datetime||time.datetime
    const startTime=Date.parse(from),endTime=Date.parse(to)
    if(!(startTime<=endTime))return {type:'Feature',id,geometry,properties:{title}}
    let start=from.slice(0,10),end=to.slice(0,10)
    // Display whole calendar intervals without implying exact days.
    if(from.endsWith('-01T00:00:00Z') && new Date(endTime+1000).toISOString().endsWith('-01T00:00:00.000Z')){
      const length=start.endsWith('-01-01') && end.endsWith('-12-31')?4:7
      start=start.slice(0,length)
      end=end.slice(0,length)
    }
    const isInterval=endTime>startTime
    return {type:'Feature',id,geometry,properties:{title,start,end,isInterval}}
  })
}

export function passageDate({properties:p}){
  if(!p.start)return 'Undated'
  const start=date(p.start),end=date(p.end)
  if(end!==start && p.start.length===7 && p.end.length===7 &&
     p.start.slice(0,4)===p.end.slice(0,4))return start.slice(0,3)+'–'+end
  return end===start?start:start+' – '+end
}
