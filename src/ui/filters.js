export function filterCatalog(data,visit){
  const picker=document.getElementById('collections')
  const params=new URLSearchParams(location.search)
  const options=data.collections.map(c=>new Option(c.title,c.url))
  const unassigned=[...data.events,...data.stories,...data.photos].some(row=>!row.collection)
  if(options.length>1||unassigned)options.unshift(new Option('All collections',''))
  picker.replaceChildren(...options)
  picker.hidden=!data.collections.length
  const requested=params.get('collections')
  if(requested&&options.some(o=>o.value===requested))picker.value=requested
  picker.onchange=()=>{
    const query=new URLSearchParams(location.search)
    for(const key of ['items','story','moment','photo'])query.delete(key)
    if(picker.value)query.set('collections',picker.value)
    else query.delete('collections')
    visit(location.pathname+(query.size?'?'+query:''))
  }

  const collection=data.collections.find(c=>c.url===picker.value)
  const events=data.events.filter(e=>!collection||e.collection===collection||collection.items.has(e.url))
  const ids=new Set(events.map(e=>e.id))
  return {
    events,collection,
    stories:data.stories.filter(s=>!collection||s.collection===collection),
    photos:data.photos.filter(p=>!collection||p.collection===collection||ids.has(p.event)),
    includeLinked:Boolean(collection)||params.has('items')
  }
}
