import { chromium } from 'playwright'
import { createServer } from 'vite'
import assert from 'node:assert/strict'

const server = await createServer({ server: { host: '127.0.0.1', port: 0 } })
await server.listen()
let browser
try {
  browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage()
  page.setDefaultTimeout(7000)
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  await page.route('https://tile.openstreetmap.org/**', (r) => r.abort())
  const base=server.resolvedUrls.local[0]
  const remote='https://example.org/nested/root.json'
  const docs={
    '/nested/root.json':{type:'Catalog',title:'Field notes',links:[
      {rel:'child',href:'../group.json'},{rel:'child',href:'../other.json'},{rel:'child',href:remote},{rel:'child',href:'missing.json'}]},
    '/other.json':{type:'Collection',id:'other',links:[{rel:'item',href:'/another/a.json'}]},
    '/another/a.json':{type:'Feature',id:'a',properties:{},assets:{
      notes:{href:'../notes/field.md',type:'text/markdown'},
      stops:{href:'/stops.geojson',roles:['annotations']}}},
    '/notes/field.md':'Other observation',
    '/group.json':{type:'Collection',id:'observations',links:[
      {rel:'item',href:'./records/a.json'},{rel:'item',href:'https://example.org/records/b.json'}],
      assets:{essay:{href:'notes/essay.md',type:'text/markdown',title:'Essay'}}},
    '/records/a.json':{type:'Feature',id:'a',geometry:null,properties:{datetime:'2020-01-01T00:00:00Z',quality:0},
      assets:{data:{href:'scene.tif',type:'image/tiff; application=geotiff',roles:['visual']},
        preview:{href:'preview.png',type:'image/png',roles:['thumbnail']},
        track:{title:'River walk',href:'../track.geojson',roles:['track']},stops:{href:'/stops.geojson',roles:['annotations']}}},
    '/records/b.json':{type:'Feature',id:'b',properties:{quality:false}},
    '/notes/essay.md':'Independent text [Source](../source.html)',
    '/track.geojson':{type:'LineString',coordinates:[[0,0],[1,1]]},
    '/stops.geojson':{type:'Feature',id:'one',geometry:{type:'Point',coordinates:[1,1]},properties:{title:'First stop'}}
  }
  await page.route('https://example.org/**',route=>{
    const doc=docs[new URL(route.request().url()).pathname]
    return route.fulfill({status:doc?200:404,headers:{'access-control-allow-origin':'*'},
      ...(typeof doc==='string'?{body:doc,contentType:'text/markdown'}:{json:doc||{}})})
  })
  await page.goto(base+'?catalog='+encodeURIComponent(remote))
  await page.waitForSelector('#collections')
  assert.equal(await page.locator('#collections option').count(),3)
  assert.equal(await page.locator('#warnings').textContent(),'1 linked resources unavailable')
  await page.selectOption('#collections','https://example.org/other.json')
  await page.getByText('a · Undated').click()
  await page.waitForSelector('[data-moment]')
  assert.match(await page.locator('article').innerText(),/Other observation/)
  await page.selectOption('#collections','https://example.org/group.json')
  await page.getByText('Essay · Undated').click()
  await page.waitForSelector('article a')
  assert.equal(await page.locator('.read-time').count(),1)
  assert.equal(await page.locator('article a').getAttribute('href'),'https://example.org/source.html')
  assert.equal(new URL(page.url()).searchParams.get('catalog'),remote)
  await page.click('#gallery-tab')
  assert.equal(await page.locator('#count').textContent(),'1 asset')
  await page.selectOption('#collections','https://example.org/other.json')
  assert.equal(await page.locator('#count').textContent(),'0 assets')
  await page.selectOption('#collections','')
  assert.equal(await page.locator('#count').textContent(),'1 asset')
  await page.click('#viewer-tab')
  await page.selectOption('#collections','https://example.org/group.json')
  await page.locator('.event-bar').click()
  await page.waitForSelector('[data-moment]')
  assert.equal(new URL(page.url()).searchParams.get('items'),'a')
  assert.equal(new URL(page.url()).searchParams.has('story'),false)
  await page.locator('figure button').click()
  await page.waitForFunction(()=>document.querySelector('#status').textContent==='River walk')
  // Plain Items with equal dates share one timeline pin, without story anchors.
  docs['/plain.json']={type:'Catalog',id:'plain',links:['a','b'].map(id=>({rel:'item',href:id+'.json'}))}
  for(const [id,x] of [['a',1],['b',2]]){
    docs['/'+id+'.json']={type:'Feature',id,properties:{datetime:'2024-05-02T00:00:00Z'},
      geometry:{type:'Polygon',coordinates:[[[x,0],[x+1,0],[x+1,1],[x,1],[x,0]]]}}
  }
  await page.goto(base+'?catalog=https://example.org/plain.json')
  await page.waitForSelector('.moment-pins button')
  await page.waitForFunction(()=>Number(document.querySelector('#map').dataset.visibleEvents)>0)
  const markers=await page.evaluate(async()=>{
    const {map}=await import(document.querySelector('script[src*="main.js"]').src)
    return map.queryRenderedFeatures({layers:['moment-point']}).map(f=>f.properties.event)
  })
  assert.equal(markers.length,0)
  for(const width of [1200,760,390]){
    await page.setViewportSize({width,height:840})
    await page.selectOption('.clock select','title-desc')
    assert.equal(await page.locator('.event-bar span').first().textContent(),'b')
    assert(await page.evaluate(()=>document.querySelector('.event-bar').getBoundingClientRect().top>=
      document.querySelector('.clock select').getBoundingClientRect().bottom))
    await page.selectOption('.clock select','title')
    assert.equal(await page.locator('.event-bar span').first().textContent(),'a')
  }
  await page.click('.moment-pins button')
  assert.equal(await page.locator('.moment-list section button').count(),2)
  await page.locator('.moment-list section button').first().click()
  await page.waitForSelector('article',{state:'attached'})
  assert.equal(await page.locator('article').textContent(),'')
  assert.equal(await page.locator('.read-time').count(),0)
  assert.equal(await page.locator('#event-footer [data-archive]').textContent(),'Overview')
  await page.goto(base+'?catalog='+encodeURIComponent('https://example.org/plain.json')+'&story=event-a')
  await page.waitForSelector('#detail h2')
  assert.equal(new URL(page.url()).searchParams.get('items'),'a')
  assert.equal(new URL(page.url()).searchParams.has('story'),false)
  await page.reload()
  await page.waitForSelector('#detail h2')
  assert.equal(await page.locator('#detail h2').textContent(),'a')
  assert.deepEqual(errors, [])
  console.log('Static STAC, collection, map, reader and asset checks passed')
} finally {
  await browser?.close()
  await server.close()
}
