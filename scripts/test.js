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
      assets:{data:{href:'scene.tif',type:'image/tiff; application=geotiff',roles:['visual'],
          bands:[{name:'cover',nodata:0,'classification:classes':[{value:1,title:'Forest',color_hint:'1F8D49'}]}]},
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
  const metadata=page.locator('.item-details')
  assert.equal(await metadata.getByText('data',{exact:true}).getAttribute('href'),'https://example.org/records/scene.tif')
  assert.equal(await metadata.getByText('View JSON ↗').getAttribute('href'),'https://example.org/records/a.json')
  await metadata.getByText('Band 1 · cover').click()
  await metadata.getByText('Classes (1)').click()
  assert(await metadata.getByText('Forest').isVisible())
  assert(await metadata.getByText('0',{exact:true}).count()>=2)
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
  await checkPreviewFallback(page,base,docs)
  await checkMapPreview(page,base,docs)
  await checkLongTitle(page,base,docs)
  assert.deepEqual(errors, [])
  console.log('Static STAC, collection, map, reader and asset checks passed')
} finally {
  await browser?.close()
  await server.close()
}

async function checkPreviewFallback(page,base,docs){
  docs['/photos.json']={type:'Catalog',id:'photos',links:[
    {rel:'item',href:'/broken-photo.json'},{rel:'item',href:'/working-photo.json'}]}
  for(const [id,href] of [['broken','/missing.png'],['working','/working.png']]){
    docs['/'+id+'-photo.json']={type:'Feature',id,properties:{datetime:'2024-01-01T00:00:00Z'},
      assets:{preview:{href,type:'image/png',title:id+' preview'}}}
  }
  await page.route('https://example.org/working.png',route=>route.fulfill({
    contentType:'image/png',headers:{'access-control-allow-origin':'*'},
    body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aX8AAAAASUVORK5CYII=','base64')
  }))
  await page.setViewportSize({width:1390,height:1115})
  await page.goto(base+'?catalog=https://example.org/photos.json')
  await page.waitForSelector('body.archive')
  await page.click('#gallery-tab')
  const fallback=page.locator('#photos .preview-unavailable')
  await fallback.waitFor()
  const gap=await page.evaluate(()=>document.querySelector(".gallery-heading").getBoundingClientRect().top-
    document.querySelector("header").getBoundingClientRect().bottom)
  assert.equal(gap,32)
  assert.equal(await fallback.textContent(),'Preview unavailable')
  for(const width of [1200,390,320]){
    await page.setViewportSize({width,height:840})
    const box=await fallback.boundingBox()
    assert(box.width>=70&&box.height>=70)
    assert(await fallback.evaluate(el=>el.scrollWidth<=el.clientWidth&&el.scrollHeight<=el.clientHeight))
  }
  await page.getByRole('button',{name:'Enlarge broken preview'}).click()
  const unavailable=page.locator('#gallery dialog .preview-unavailable')
  await unavailable.waitFor()
  assert.equal(await page.locator('#gallery dialog img').isVisible(),false)
  await page.click('#next')
  await page.waitForFunction(()=>{
    const img=document.querySelector('#gallery dialog img')
    return img.getClientRects().length>0&&img.complete&&img.naturalWidth>0
  })
  assert.equal(await unavailable.isVisible(),false)
  await page.click('#previous')
  await unavailable.waitFor()
  await page.locator('#gallery dialog form button').click()
}

async function checkLongTitle(page,base,docs){
  const longTitle='S1A_IW_SL1__1_SH_20141031T095929_20141031T100002_003072_003842'
  docs['/long-title.json']={type:'Feature',id:longTitle,properties:{datetime:'2014-10-31T00:00:00Z'}}
  await page.goto(base+'?catalog=https://example.org/long-title.json&items='+encodeURIComponent(longTitle))
  await page.waitForSelector('#detail h2')
  await page.evaluate(()=>document.fonts.ready)
  for(const width of [1200,760,390]){
    await page.setViewportSize({width,height:840})
    const heading=await page.locator('#detail h2').evaluate(el=>{
      const range=document.createRange()
      range.selectNodeContents(el)
      return {text:el.textContent,width:el.clientWidth,scrollWidth:el.scrollWidth,lines:range.getClientRects().length}
    })
    assert.equal(heading.text,longTitle)
    assert(heading.scrollWidth<=heading.width+1)
    assert(heading.lines>1)
  }
}

async function checkMapPreview(page,base,docs){
  docs['/years.json']={type:'Collection',id:'years',links:['a','b'].map(id=>({rel:'item',href:id+'.json'})),
    extent:{spatial:{bbox:[[0,0,1,1]]}},
    assets:{thumbnail:{href:'working.png',description:'a rendered in 2024',roles:['thumbnail']}}}
  await page.goto(base+'?catalog=https://example.org/years.json&items=a')
  const toggle=page.locator('#preview-controls input[type=checkbox]')
  await page.waitForFunction(async()=>{
    const {map}=await import(document.querySelector('script[src*="main.js"]').src)
    return map?.getSource('asset-preview')?.getCanvas().width===1
  })
  assert(await toggle.isChecked())
  await page.getByLabel('Preview opacity').fill('40')
  const opacity=()=>page.evaluate(async()=>{
    const {map}=await import(document.querySelector('script[src*="main.js"]').src)
    return map.getLayer('asset-preview')&&map.getPaintProperty('asset-preview','raster-opacity')
  })
  assert.equal(await opacity(),.4)
  await toggle.uncheck()
  assert.equal(await opacity(),undefined)
  await toggle.check()
  await page.locator('#event-footer').getByText(/Next/).click()
  await page.waitForFunction(()=>document.querySelector('#detail h2')?.textContent==='b')
  assert.equal(await toggle.isChecked(),false)
  assert.equal(await opacity(),undefined)
  docs['/years.json'].extent.spatial.bbox=[[0,0,2,1]]
  const loaded=page.waitForResponse('https://example.org/working.png')
  await page.goto(base+'?catalog=https://example.org/years.json&items=a')
  await (await loaded).finished()
  await toggle.waitFor({state:'detached'})
  assert.equal(await opacity(),undefined)
  docs['/radar.json']={...docs['/a.json'],bbox:[-53.661625,69.582458,-45.827332,71.715393],
    properties:{constellation:'sentinel-1','sar:product_type':'SLC'},
    assets:{thumbnail:{href:'working.png',roles:['thumbnail']}}}
  await page.goto(base+'?catalog=https://example.org/radar.json&items=a')
  await page.waitForSelector('article img')
  await page.waitForFunction(()=>document.querySelector('#map').dataset.visibleEvents!==undefined)
  await page.waitForFunction(()=>document.querySelector('article img').naturalWidth>0)
  const ratio=await page.locator('article img').evaluate(img=>img.clientWidth/img.clientHeight)
  assert(Math.abs(ratio-1.216)<.01)
  assert.equal(await opacity(),.85)
}
