import {chromium} from 'playwright'
import {createServer} from 'vite'
import assert from 'node:assert/strict'

const server=await createServer({server:{host:'127.0.0.1',port:0}})
await server.listen()
let browser
try{
  browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
  const page=await browser.newPage()
  page.setDefaultTimeout(7000)
  const errors=[],requests=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('https://tile.openstreetmap.org/**',r=>r.abort())
  const base=server.resolvedUrls.local[0]+'?catalog=https://example.org/'
  const story=(id,title)=>({
    id,title,type:'Collection',
    links:[{rel:'self',href:id+'/collection.json'}],
    extent:{temporal:{interval:[['2020-01-01T00:00:00Z','2021-01-01T00:00:00Z']]},
      spatial:{bbox:[[10,20,12,24]]}},
    assets:{essay:{href:id+'/story.md',type:'text/markdown'}}
  })
  const first=story('north','Northbound'),second=story('south','Southbound')
  first.links.push({rel:'items',href:'north/items.geojson'},{rel:'item',href:'north/one.json'},
    {rel:'preview',href:'north/cover.png'})
  const docs={
    '/catalog.json':{type:'Catalog',title:'Field notes',links:[
      {rel:'data',href:'collections.json'},{rel:'child',href:'north/collection.json'},
      {rel:'child',href:'south/collection.json'}]},
    '/collections.json':{collections:[first,second,{type:'Collection',id:'no-story',links:[{rel:'self',href:'other.json'}]}]},
    '/north/story.md':'Field notes. [Source](../source.html)\n\n[Start](one.json)\n\n## First chapter\n\n![Cover](cover.png)\n\n[Stop](stops.geojson#/features/0)\n\n## Second chapter\n\n<script>window.unsafe=true</script>',
    '/north/items.geojson':{type:'FeatureCollection',features:[{
      type:'Feature',id:'one',links:[{rel:'self',href:'one.json'}],
      properties:{datetime:'2020-01-02T00:00:00Z',title:'First day'},
      geometry:{type:'Point',coordinates:[11,22]},
      assets:{cover:{href:'cover.png'},stops:{href:'stops.geojson'},route:{href:'route.geojson',roles:['track']}}
    }]},
    '/north/stops.geojson':{type:'FeatureCollection',features:[{type:'Feature',id:'stop',properties:{title:'A stop'},
      geometry:{type:'Point',coordinates:[10,23]}}]},
    '/north/route.geojson':{type:'LineString',coordinates:[[11,22],[10,23]]},
    '/south/story.md':'Another journey.'
  }
  await page.route('https://example.org/**',route=>{
    const path=new URL(route.request().url()).pathname
    requests.push(path)
    const doc=docs[path]
    const headers={'access-control-allow-origin':'*'}
    if(path==='/north/cover.png')return route.fulfill({headers,contentType:'image/png',
      body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aX8AAAAASUVORK5CYII=','base64')})
    return route.fulfill({headers,status:doc?200:404,...(typeof doc==='string'?{body:doc}:{json:doc||{}})})
  })
  await page.goto(base+'catalog.json')
  await page.waitForSelector('.event-bar')
  assert.deepEqual(requests,['/catalog.json','/collections.json'])
  assert.equal(await page.locator('.event-bar').count(),2)
  assert.equal(await page.locator('#collections,.collection-events,.clock select').count(),0)
  await page.waitForFunction(()=>Number(document.querySelector('#map').dataset.visibleEvents)>0)
  const point=await page.evaluate(async()=>{
    const {map}=await import(document.querySelector('script[src*="main.js"]').src)
    const features=map.getSource('moments')
    const data=await features.getData()
    return data.features.map(f=>f.geometry)
  })
  assert.deepEqual(point,[{type:'Point',coordinates:[11,22]},{type:'Point',coordinates:[11,22]}])
  await page.click('#map')
  await page.locator('.map-stories a').first().click()
  await page.waitForSelector('article')
  assert.equal(new URL(page.url()).searchParams.get('story'),'north')
  assert(!requests.includes('/south/story.md'))
  assert(!requests.includes('/north/one.json'))
  assert.equal(await page.locator('article a').first().getAttribute('href'),'https://example.org/source.html')
  assert.equal(await page.locator('article script,.item-details,#preview-controls').count(),0)
  assert.equal(await page.locator('[data-moment]').count(),2)
  assert.equal(await page.locator('.moment-pins button').count(),2)
  await page.locator('.moment-pins button').last().click()
  await page.waitForSelector('[data-moment="stop"][aria-current]')
  await page.locator('figure button').click()
  await page.waitForFunction(()=>document.querySelector('#status').textContent==='First day')
  await page.click('#gallery-tab')
  assert.equal(await page.locator('#count').textContent(),'1 asset')
  await page.locator('.print button').click()
  await page.waitForSelector('dialog[open]')
  await page.keyboard.press('Escape')
  await page.locator('.print a').click()
  await page.waitForSelector('article')
  assert.equal(requests.filter(p=>p.endsWith('story.md')).length,1)
  await page.locator('#event-footer [rel=next]').click()
  await page.getByText('Another journey.').waitFor()
  assert.equal(await page.locator('#detail h2').innerText(),'Southbound')
  assert(await page.locator('#gallery-tab').isHidden())
  await page.locator('#event-footer [rel=prev]').click()
  await page.waitForSelector('[data-moment]')
  await page.locator('#event-footer [data-archive]').click()
  await page.waitForSelector('.event-bar')
  await page.setViewportSize({width:390,height:840})
  await page.locator('.event-bar').first().click()
  await page.waitForSelector('article')
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  assert.equal(requests.filter(p=>p==='/north/story.md').length,1)
  await page.reload()
  await page.waitForSelector('article')
  assert.equal(await page.locator('#event-nav select').inputValue(),'/'+new URL(page.url()).search)
  // The reader also accepts unbundled static catalogs.
  docs['/plain.json']={type:'Catalog',links:[{rel:'child',href:'south/collection.json'}]}
  docs['/south/collection.json']={...second,links:[],assets:{essay:{href:'story.md'}}}
  await page.goto(base+'plain.json')
  await page.locator('.event-bar').click()
  await page.getByText('Another journey.').waitFor()
  docs['/catalog.json'].links=[{rel:'data',href:'collections.json'}]
  docs['/collections.json'].collections=Array.from({length:50},(_,i)=>story('s'+i,'Story '+i))
  await page.goto(base+'catalog.json')
  await page.waitForSelector('.event-bar')
  assert.equal(await page.locator('.event-bar').count(),50)
  docs['/collections.json'].collections.push(first)
  await page.reload()
  await page.getByText(/exceeds the limit of 50 collections/).waitFor()
  assert.deepEqual(errors,[])
  console.log('Story overview, reader, map, timeline, assets and catalog limits passed')
}finally{
  await browser?.close()
  await server.close()
}
