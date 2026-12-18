import {chromium} from 'playwright'
import {createServer} from 'vite'
import assert from 'node:assert/strict'

const server=await createServer({server:{host:'127.0.0.1',port:0}})
await server.listen()
let browser
try{
  browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
  const page=await browser.newPage()
  async function waitForMarkers(count){
    await page.evaluate(async()=>{
      window.viewer=await import(document.querySelector('script[src*="main.js"]').src)
    })
    await page.waitForFunction(expected=>{
      const {map}=window.viewer
      return map?.loaded()&&!map.isMoving()&&map.queryRenderedFeatures({
        layers:['item-point','item-line','item-area']
      }).length>=expected
    },count)
  }
  async function checkTimelineAlignment(){
    const title=await page.locator('#collection-title').boundingBox()
    // The overview's clock, or a collection's rail, which has no clock.
    const label=await page.locator('#timeline > :first-child').boundingBox()
    assert(Math.abs(title.x-label.x)<1,`Title at ${title.x}, timeline at ${label.x}`)
    const tabs=await page.locator('#tabs').boundingBox()
    const track=await page.locator('#timeline > .rail, #timeline > .item-scroll').boundingBox()
    const right=tabs.x+tabs.width
    const end=track.x+track.width
    assert(Math.abs(right-end)<1,`Tabs end at ${right}, timeline ends at ${end}`)
  }
  const timelineLayout=()=>page.locator('#timeline').evaluate(host=>
    ['.clock span','output','.ruler','.item-pins'].map(selector=>{
      const element=host.querySelector(selector)
      if(!element)return null
      const style=getComputedStyle(element)
      const bounds=element.getBoundingClientRect()
      return [style.fontSize,style.color,style.height,...(selector==='.ruler'?[bounds.right]:[])]
    }))
  const activeControl=()=>page.locator('.browse-controls [aria-current="page"]')
  async function checkCollectionNav(){
    assert(await activeControl().evaluate(el=>el.matches('.collection-picker')))
    assert.equal(await page.locator('#viewer-tab').innerText(),'Collection')
    const sticky=await page.evaluate(()=>{
      const previous=scrollY
      scrollTo(0,180)
      const header=document.querySelector('header').getBoundingClientRect()
      const panel=document.querySelector('#panel').getBoundingClientRect()
      const result={scrollY,top:header.top,gap:panel.top-header.bottom}
      scrollTo(0,previous)
      return result
    })
    assert(sticky.scrollY>0 && sticky.top===0 && Math.abs(sticky.gap)<1,JSON.stringify(sticky))
    // From 1100px the map and timeline sit beside the story, so the nav moves to the top of the story.
    const sideBySide=page.viewportSize().width>=1100
    const nav=sideBySide?'#collection-header':'#panel-nav'
    const [picker,mapTab,prev,overview,next]=await Promise.all(
      ['.collection-picker select','#viewer-tab',nav+' [rel=prev]',nav+' [data-archive]',nav+' [rel=next]'].map(selector=>
        page.locator(selector).boundingBox()))
    if(page.viewportSize().width>740){
      if(!sideBySide)await checkTimelineAlignment()
      const before=await mapHeight()
      await page.evaluate(()=>scrollTo(0,180))
      assert.equal(await mapHeight(),before)
      assert(picker.x>=0 && picker.x+picker.width<=mapTab.x)
      assert(Math.abs(picker.y-mapTab.y)<2)
      const bottoms=await page.evaluate(async()=>{
        await document.fonts.ready
        return ['#collection-title','.collection-picker','#tabs'].map(selector=>
          document.querySelector(selector).getBoundingClientRect().bottom)
      })
      assert(Math.max(...bottoms)-Math.min(...bottoms)<1,bottoms.join(', '))
    }else{
      assert(await page.locator('#tabs').isHidden())
      assert(await page.locator('#collection-title').isHidden())
      assert(picker.width>page.viewportSize().width*.9)
      const bars=await page.locator('.collection-nav').evaluateAll(navs=>navs.filter(nav=>nav.offsetParent).map(nav=>{
        const [prev,next]=[...nav.querySelectorAll('a[rel] > span')].map(s=>s.getBoundingClientRect())
        const center=nav.querySelector('[data-archive]').getBoundingClientRect()
        return {left:prev.left,right:innerWidth-next.right,center:center.left+center.width/2,height:nav.offsetHeight}
      }))
      for(const bar of bars){
        assert(Math.abs(bar.left-bar.right)<1)
        assert(Math.abs(bar.center-page.viewportSize().width/2)<1)
        assert.equal(bar.height,46)
      }
    }
    assert(prev.y===overview.y && overview.y===next.y)
    assert(prev.x<overview.x && overview.x<next.x)
    const footer=await page.locator('#collection-footer a').evaluateAll(links=>
      links.map(link=>link.getBoundingClientRect().x))
    for(const [i,link] of [prev,overview,next].entries()){
      assert(Math.abs(link.x-footer[i])<1,'Top and footer nav links should line up')
    }
  }
  page.setDefaultTimeout(12000)
  const errors=[],requests=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('https://tile.openstreetmap.org/**',r=>r.abort())
  const base=server.resolvedUrls.local[0]+'?catalog=https://example.org/'
  // A view path such as collections/north/items/one, opened with a catalog from example.org.
  const at=(path,catalog,query='')=>server.resolvedUrls.local[0]+path+'?catalog=https://example.org/'+catalog+query
  const path=()=>new URL(page.url()).pathname
  const collectionDoc=(id,title)=>({
    id,title,type:'Collection',
    links:[{rel:'self',href:id+'/collection.json'}],
    extent:{temporal:{interval:[['2020-01-01T00:00:00Z','2021-01-01T00:00:00Z']]},
      spatial:{bbox:[[10,20,12,24]]}},
    description:title+' notes.'
  })
  const first=collectionDoc('north','Northbound'),second=collectionDoc('south','Southbound')
  // A top-level color wins over metadata colors. One unambiguous metadata color is used.
  first.color='#3465ab'
  first.display={color:'#ffffff'}
  second.category={color:'#fa8702'}
  second.extent.temporal.interval=[['2020-05-01T00:00:00Z',null]]
  second.description='Another journey.'
  first.links.push({rel:'items',href:'collections/north/items',type:'application/geo+json'},{rel:'item',href:'north/one.json'},
    {rel:'preview',href:'north/cover.png'})
  second.links.push({rel:'items',href:'collections/south/items'})
  const docs={
    '/catalog.json':{type:'Catalog',title:'Field notes',links:[
      {rel:'data',href:'collections',type:'application/json'},{rel:'child',href:'north/collection.json'},
      {rel:'child',href:'south/collection.json'}]},
    '/collections':{collections:[first,second,{type:'Collection',id:'no-story',links:[{rel:'self',href:'other.json'}]}]},
    '/collections/north/items':{type:'FeatureCollection',features:[{
      type:'Feature',id:'one',links:[{rel:'self',href:'../../north/one.json'}],
      properties:{datetime:'2020-01-02T00:00:00Z',title:'First day',
        description:'## First chapter\n\nField notes. [Source](../source.html) and [notes][n].\n\n<script>window.unsafe=true</script>\n\n[n]: ../notes.html'},
      geometry:{type:'Point',coordinates:[11,22]},
      assets:{cover:{href:'../../north/cover.png'},thumb:{href:'../../north/cover-thumb.png',roles:['thumbnail']}}
    }],links:[{rel:'next',href:'items?page=2'}]},
    // The second page of an ItemCollection, found by its rel="next" link.
    '/collections/north/items?page=2':{type:'FeatureCollection',features:[{
      type:'Feature',id:'stop',links:[{rel:'self',href:'../../north/stop.json'}],
      properties:{title:'A stop',start_datetime:'2020-07-02T00:00:00Z',end_datetime:'2020-07-06T00:00:00Z',
        description:'## Second chapter\n\nAt the stop.'},
      geometry:{type:'Point',coordinates:[10,23]},
      assets:{route:{href:'../../north/route.geojson',type:'application/geo+json'}}
    }]},
    '/north/route.geojson':{type:'LineString',coordinates:[[11,22],[10,23]]},
    '/collections/south/items':{type:'FeatureCollection',features:[
      {type:'Feature',id:'two',properties:{datetime:'2020-01-02T00:00:00Z',title:'Second day'},
        links:[{rel:'self',href:'../../south/two.json'}],geometry:{type:'Point',coordinates:[11,22]}},
      // Without a self link, an Item is still read from the ItemCollection.
      {type:'Feature',id:'three',properties:{datetime:'2021-09-01T00:00:00Z',title:'No location'},
        links:[],geometry:null}
    ]},
  }
  // One Item belongs to two Collections. Count it once and offer both passages.
  docs['/collections/south/items'].features.push({...docs['/collections/north/items'].features[0],
    assets:{},links:[{rel:'self',href:'/north/one.json'}]})
  // A path in held waits for the promise stored there before it is served.
  const held=new Map()
  await page.route('https://example.org/**',async route=>{
    const url=new URL(route.request().url()),path=url.pathname+url.search
    requests.push(path)
    await held.get(path)
    const doc=docs[path]
    const headers={'access-control-allow-origin':'*'}
    if(/^\/north\/cover(-thumb)?\.png$/.test(path))return route.fulfill({headers,contentType:'image/png',
      body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aX8AAAAASUVORK5CYII=','base64')})
    return route.fulfill({headers,status:doc?200:404,...(typeof doc==='string'?{body:doc}:{json:doc||{}})})
  })
  const pickerSelect=page.getByLabel('Choose collection',{exact:true})
  await page.goto(base+'catalog.json')
  await page.waitForSelector('.collection-bar')
  // The overview's picker shows All.
  assert.equal(await page.locator('.collection-picker strong').innerText(),'All')
  assert.equal(await pickerSelect.locator('option:checked').innerText(),'All')
  assert.deepEqual(requests.sort(),['/catalog.json','/collections','/collections/north/items',
    '/collections/north/items?page=2','/collections/south/items'])
  assert.equal(await page.locator('.item-pins button').count(),3)
  await page.locator('.item-pins button').first().click()
  assert.equal(await page.locator('.item-list strong').first().innerText(),'2 items')
  assert.equal(await page.locator('.item-list section button').count(),3)
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.collection-bar').count(),2)
  const sort=page.getByLabel('Sort timeline by')
  const topTitle=()=>page.locator('.collection-bar span').first().innerText()
  assert.deepEqual(await sort.locator('option').evaluateAll(options=>options.map(o=>o.value)),
    ['','-start','start','end','-end','-duration','duration'])
  for(const [key,expected] of [['-start','Southbound'],['start','Northbound'],['end','Northbound'],
    ['-end','Southbound'],['-duration','Southbound'],['duration','Northbound'],['','Northbound']]){
    await sort.selectOption(key)
    assert.equal(await topTitle(),expected)
    if(key==='-end')assert.match(await page.locator('.collection-bar small').first().innerText(),/Present/i)
  }
  assert.equal(requests.length,5)
  await waitForMarkers(1)
  assert.deepEqual(await page.locator('.collection-bar').evaluateAll(bars=>
    bars.map(bar=>bar.style.getPropertyValue('--tape'))),['#3465ab','#fa8702'])
  const divider=page.getByRole('separator',{name:'Map height'})
  async function dragDivider(delta){
    const box=await divider.boundingBox()
    const x=box.x+box.width/2,y=box.y+box.height/2
    await page.mouse.move(x,y)
    await page.mouse.down()
    await page.mouse.move(x,y+delta,{steps:5})
    await page.mouse.up()
  }
  const mapHeight=()=>page.locator('#map').evaluate(el=>el.clientHeight)
  const initialHeight=await mapHeight()
  const firstPin=await page.locator('.item-pins button').first().elementHandle()
  await dragDivider(-100)
  assert(await firstPin.evaluate(pin=>pin.isConnected),'Height changes should preserve timeline markers')
  assert(Math.abs(await mapHeight()-initialHeight+100)<2)
  await dragDivider(-await mapHeight())
  assert(await page.locator('#map').isHidden())
  assert(await page.locator('#controls').isHidden())
  assert(await sort.isVisible())
  await dragDivider(160)
  assert(Math.abs(await mapHeight()-160)<2)
  await divider.press('End')
  await page.waitForFunction(()=>document.querySelector('#map canvas').clientHeight===document.querySelector('#map').clientHeight)
  const {point,colors}=await page.evaluate(async()=>{
    const {map}=await import(document.querySelector('script[src*="main.js"]').src)
    const features=map.getSource('items')
    const data=await features.getData()
    return {point:data.features.map(f=>f.geometry),colors:data.features.map(f=>f.properties.color)}
  })
  assert.deepEqual(colors,['#3465ab','#3465ab','#fa8702'])
  assert.deepEqual(point,[{type:'Point',coordinates:[11,22]},{type:'Point',coordinates:[10,23]},{type:'Point',coordinates:[11,22]}])
  const desktopLayout=await timelineLayout()
  await waitForMarkers(2)
  const marker=await page.evaluate(()=>window.viewer.map.project([11,22]))
  await page.locator('#map').click({position:marker})
  await page.locator('.map-choices a').first().click()
  await page.waitForSelector('article')
  // A collection's timeline is a slimmer rail alone, in the overview's type. The reader
  // names the passage, and the ruler labels its date.
  const readerLayout=await timelineLayout()
  for(const i of [2,3])assert.deepEqual(readerLayout[i].slice(0,2),desktopLayout[i].slice(0,2))
  assert(parseFloat(readerLayout[2][2])<parseFloat(desktopLayout[2][2]))
  assert.equal(await page.locator('#timeline .clock').count(),0)
  assert.equal(path(),'/collections/north/items/one')
  assert.equal(await page.locator('.collection-picker').evaluate(el=>el.style.getPropertyValue('--collection-color')),'#3465ab')
  await checkCollectionNav()
  assert.equal(requests.filter(p=>p==='/collections/north/items').length,1)
  assert(!requests.includes('/north/one.json'))
  assert.equal(await page.locator('article a:not(.print-actions a,.item-link)').first().getAttribute('href'),'https://example.org/source.html')
  // A reference link resolves even though its definition ends the file, after other passages.
  assert.equal(await page.locator('article a[href="https://example.org/notes.html"]').count(),1)
  assert.equal(await page.locator('article script').count(),0)
  assert.equal(await page.locator('[data-passage]').count(),2)
  // An image asset the description does not show goes above it, and a heading leaves the marker the date.
  assert.match(await page.locator('[data-passage="one"] + figure img').getAttribute('src'),/\/north\/cover\.png$/)
  // A story image's View previews it over the story, which stays on screen and in the address.
  // Asset shows it among the Collection's assets.
  const storyImage=page.locator('[data-passage="one"] + figure .print-actions a')
  await storyImage.last().click()
  await page.waitForSelector('#asset-viewer[open]')
  assert.equal(path(),'/collections/north/items/one')
  assert(await page.locator('main article').isVisible())
  assert.match(await page.locator('#asset-viewer .asset-view img').first().getAttribute('src'),/\/north\/cover\.png$/)
  await page.keyboard.press('Escape')
  await page.waitForSelector('#asset-viewer[open]',{state:'detached'})
  assert.equal(path(),'/collections/north/items/one')
  await storyImage.first().click()
  await page.waitForSelector('#asset-grid .print')
  assert.equal(path(),'/collections/north/assets')
  await page.goBack()
  await page.waitForSelector('main:not([hidden]) article')
  assert.equal(await page.locator('[data-passage="one"]').innerText(),'JAN 2, 2020')
  // The index names each Item, which the timeline shows only by date.
  assert.equal(await page.locator('.item-index summary').innerText(),'2 items · 1 min read')
  await page.locator('.item-index summary').click()
  assert.deepEqual(await page.locator('.item-index button').allInnerTexts(),['First day','A stop'])
  await page.locator('.item-index button').last().click()
  await page.waitForSelector('[data-passage="stop"][aria-current]')
  assert.equal(await page.locator('.item-index').getAttribute('open'),null)
  assert.equal(await page.locator('.item-pins .point-pin').count(),1)
  // An Item with a date range spans its dates, at least as wide as a pin.
  const stopPin=page.locator('.item-pins .interval-pin')
  assert.equal(await stopPin.count(),1)
  assert.equal(await stopPin.getAttribute('aria-label'),'Date range: Jul 2, 2020 – Jul 6, 2020 · A stop')
  const [pointBox,intervalBox]=await Promise.all([page.locator('.item-pins .point-pin').boundingBox(),stopPin.boundingBox()])
  assert(pointBox.x+pointBox.width<intervalBox.x && intervalBox.width>pointBox.width)
  // A pin in the open Collection scrolls the reader to its Item and describes it to screen readers.
  await stopPin.click()
  await page.waitForSelector('[data-passage="stop"][aria-current]')
  assert.equal(await stopPin.getAttribute('aria-current'),'true')
  assert.equal(await page.locator('#timeline input').getAttribute('aria-valuetext'),'Jul 2, 2020 – Jul 6, 2020 · A stop')
  // The ruler always labels the selected passage with its full date.
  assert.equal(await page.locator('.ruler .current').innerText(),'Jul 2, 2020 – Jul 6, 2020')
  // The address follows the Item being read, keeping the catalog in the query.
  assert.equal(path(),'/collections/north/items/stop')
  assert(new URL(page.url()).searchParams.has('catalog'))
  await page.locator('figure button').click()
  await page.waitForFunction(()=>document.querySelector('#status').textContent==='A stop')
  await page.locator('figure button').click()
  assert.equal(requests.filter(p=>p==='/north/route.geojson').length,1)
  await page.click('#gallery-tab')
  assert(await pickerSelect.isVisible())
  assert(await pickerSelect.isEnabled())
  assert.equal(await pickerSelect.locator('option:checked').innerText(),'Northbound')
  assert.equal(await activeControl().getAttribute('id'),'gallery-tab')
  assert.equal(await page.locator('#viewer-tab').innerText(),'Collection')
  assert.equal(await page.locator('#asset-grid .print').count(),1)
  // The tile shows the Item's thumbnail. View shows the full asset. The tile gets its src
  // from an IntersectionObserver callback, so wait for it.
  await page.waitForSelector('.print img[src]')
  assert.match(await page.locator('.print img').getAttribute('src'),/cover-thumb\.png$/)
  await page.locator('#asset-grid .print-actions button').click()
  await page.waitForSelector('dialog[open]')
  assert.match(await page.locator('.asset-view>img:not(.asset-side)').getAttribute('src'),/\/cover\.png$/)
  // A located asset shows its Item on a small map beside the preview.
  await page.locator('.asset-mini svg').waitFor()
  assert.equal(await page.locator('.asset-location').textContent(),'Jan 2, 2020')
  assert.equal(await page.locator('.asset-event').textContent(),'First day')
  await page.locator('.asset-mini button').click()
  assert.equal(await page.locator('.asset-mini button').getAttribute('aria-pressed'),'true')
  await page.keyboard.press('Escape')
  await page.locator('#asset-grid .print-actions a').click()
  await page.waitForSelector('article')
  assert(await pickerSelect.isEnabled())
  await page.locator('#collection-footer [rel=next]').click()
  await page.getByText('Another journey.').waitFor()
  assert.equal(await page.locator('#detail h2').innerText(),'Southbound')
  const assetTab=page.locator('#gallery-tab')
  assert(await page.locator('#viewer-tab').isVisible())
  assert(await assetTab.isVisible())
  assert.equal(await assetTab.getAttribute('aria-disabled'),'true')
  assert.equal(await assetTab.getAttribute('href'),null)
  await page.locator('#collection-footer [rel=prev]').click()
  await page.waitForSelector('[data-passage]')
  assert(await assetTab.isEnabled())
  assert.match(await assetTab.getAttribute('href'),/^\/collections\/[^/]+\/assets\?/)
  await page.click('#viewer-tab')
  assert.equal(await activeControl().getAttribute('id'),'viewer-tab')
  await page.waitForSelector('.collection-bar')
  assert.equal(await page.locator('#viewer-tab').innerText(),'Collection')
  await page.locator('.item-pins button').last().click()
  await page.waitForSelector('[data-passage="three"][aria-current]')
  assert.equal(path(),'/collections/south/items/three')
  await page.locator('#collection-footer [data-archive]').click()
  await page.waitForSelector('.collection-bar')
  await page.setViewportSize({width:390,height:840})
  assert(await pickerSelect.isVisible())
  assert(await page.locator('#collection-title').isVisible())
  assert(await page.locator('#tabs').isVisible())
  await sort.selectOption('start')
  const mobileLayout=await timelineLayout()
  await page.locator('.collection-bar').first().click()
  await page.waitForSelector('article')
  // On phones the ruler matches the overview's, and the pins keep their type at a smaller size.
  const phoneLayout=await timelineLayout()
  assert.deepEqual(phoneLayout[2],mobileLayout[2])
  assert.deepEqual(phoneLayout[3].slice(0,2),mobileLayout[3].slice(0,2))
  assert.equal(await page.locator('.ruler .current').innerText(),'Jan 2, 2020')
  // A collection opens on both locations. Scrolling starts following the first stop.
  const waitForCenter=lng=>page.waitForFunction(expected=>
    !window.viewer.map.isMoving()&&Math.abs(window.viewer.map.getCenter().lng-expected)<0.001,lng)
  const fullHeight=await mapHeight()
  for(let pass=0;pass<2;pass++){
    if(pass)await page.evaluate(()=>scrollTo(0,0))
    await page.locator('[data-passage][aria-current]').waitFor({state:'detached'})
    await waitForCenter(10.5)
    assert.equal(await mapHeight(),fullHeight)
    await page.evaluate(()=>scrollTo(0,100))
    await page.waitForSelector('[data-passage="one"][aria-current]')
    await waitForCenter(11)
    assert.equal(await mapHeight(),fullHeight)
  }
  assert(await divider.isVisible())
  assert.equal((await divider.boundingBox()).height,18)
  await dragDivider(60)
  const customHeight=await mapHeight()
  assert(Math.abs(customHeight-fullHeight-60)<2)
  await page.evaluate(()=>scrollTo(0,220))
  assert.equal(await mapHeight(),customHeight)
  const controls=await page.locator('#controls').boundingBox()
  const slimMap=await page.locator('#map').boundingBox()
  assert(controls.y+controls.height<=slimMap.y+slimMap.height)
  await dragDivider(-customHeight)
  assert(await page.locator('#map').isHidden())
  await divider.click()
  assert.equal(await mapHeight(),customHeight)
  assert(await page.locator('#map').isVisible())
  // Safari can send a tap's click to whatever slid under the finger once the map toggles.
  // That click must not follow the Collections link.
  const beforeTap=page.url()
  await page.evaluate(()=>{
    const bar=document.querySelector('#map-divider')
    const init={pointerId:7,isPrimary:true,button:0,bubbles:true}
    bar.dispatchEvent(new PointerEvent('pointerdown',init))
    bar.dispatchEvent(new PointerEvent('pointerup',init))
    document.querySelector('#panel-nav [data-archive]').click()
  })
  assert.equal(page.url(),beforeTap)
  // The simulated tap collapsed the map. Expand it again.
  await divider.click()
  assert.equal(await mapHeight(),customHeight)
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await page.reload()
  await page.waitForSelector('article')
  assert.equal(await mapHeight(),customHeight)
  const here=new URL(page.url())
  assert.equal(await page.locator('.collection-picker select').inputValue(),here.pathname.replace(/\/items\/[^/]+$/,'')+here.search)
  await checkCollectionNav()
  assert.equal(new URL(page.url()).searchParams.get('sortby'),'start')
  await page.goto(at('collections/north/items/stop','catalog.json'))
  await page.waitForSelector('[data-passage="stop"][aria-current]')
  // Include non-cover images and show both destinations for shared assets.
  const shared=docs['/collections/south/items'].features.at(-1)
  shared.assets={cover:{href:'../../north/cover.png'},extra:{href:'../../south/extra.png'}}
  await page.goto(at('assets','catalog.json'))
  await page.waitForSelector('#asset-grid .print')
  const mapRequests=()=>page.evaluate(()=>performance.getEntriesByType('resource')
    .filter(entry=>entry.name.includes('maplibre-gl')).length)
  assert.equal(await mapRequests(),0,'Opening Asset directly should skip MapLibre')
  assert.equal(await page.locator('#asset-grid .print').count(),2)
  await page.locator('#asset-grid button').first().click()
  assert.equal(await page.locator('#asset-collections a').count(),2)
  // The neighbors wait outside the frame, not on top of the image.
  assert(await page.evaluate(()=>{
    const frame=document.querySelector('.asset-view').getBoundingClientRect()
    return [...document.querySelectorAll('.asset-side')].every(img=>{
      const box=img.getBoundingClientRect()
      return box.right<=frame.left||box.left>=frame.right
    })
  }))
  // Send native touch input over the photo, away from the inset map.
  const desktop=page.viewportSize()
  await page.setViewportSize({width:390,height:840})
  const session=await page.context().newCDPSession(page)
  await session.send('Emulation.setTouchEmulationEnabled',{enabled:true})
  const counter=page.locator('.asset-count')
  async function swipe(x,y,endX,endY){
    const touch=(type,touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
    await touch('touchStart',[{x,y}])
    await touch('touchMove',[{x:endX,y:endY}])
    await touch('touchEnd',[])
  }
  await swipe(280,220,260,220)
  // A mostly vertical drag does not change the asset. Upward does nothing.
  await swipe(280,370,220,220)
  assert.equal(await counter.innerText(),'001 / 002')
  // A swipe slides the image out before the next one shows, so wait for the count.
  const counted=text=>page.waitForFunction(t=>document.querySelector('.asset-count').textContent===t,text)
  await swipe(280,220,90,230)
  await counted('002 / 002')
  // The address names the open asset.
  const swipedTo=new URL(page.url()).searchParams.get('asset')
  assert(swipedTo)
  await swipe(90,230,280,220)
  await counted('001 / 002')
  assert.notEqual(new URL(page.url()).searchParams.get('asset'),swipedTo)
  // A short pull down springs back. A longer one closes the preview.
  await swipe(200,300,200,360)
  await page.waitForTimeout(300)
  assert(await page.locator('#asset-viewer[open]').isVisible())
  await swipe(200,300,190,480)
  await page.waitForSelector('#asset-viewer[open]',{state:'detached'})
  await page.waitForFunction(()=>!new URLSearchParams(location.search).has('asset'))
  await page.locator('#asset-grid button').first().click()
  await session.send('Emulation.setTouchEmulationEnabled',{enabled:false})
  await session.detach()
  await page.setViewportSize(desktop)
  // The link reopens the asset, and closing drops it from the address.
  await page.reload()
  await page.waitForSelector('#asset-viewer[open]')
  assert.equal(await counter.innerText(),'001 / 002')
  await page.keyboard.press('Escape')
  // The dialog's close event, which clears the address, fires after the key.
  await page.waitForFunction(()=>!new URLSearchParams(location.search).has('asset'))
  assert(new URL(page.url()).searchParams.has('catalog'))
  await page.locator('#asset-grid a').first().click()
  await page.waitForSelector('article img')
  await waitForMarkers(1)
  // The link names the asset by its key and the reader scrolls to that image.
  assert(new URL(page.url()).searchParams.get('asset'))
  assert(await page.evaluate(()=>{
    const top=[...document.querySelectorAll('article [data-asset]')].map(el=>el.getBoundingClientRect().top)
    return top.some(y=>y>=0&&y<innerHeight)
  }))
  assert(await mapRequests()>0)
  assert.equal(await page.locator('#asset-grid .print').count(),0)
  assert(await page.locator('#tabs').isHidden())
  await page.setViewportSize({width:1280,height:800})
  await page.click('#gallery-tab')
  assert.equal(await activeControl().getAttribute('id'),'gallery-tab')
  assert.equal(await page.locator('#asset-grid .print').count(),1)
  await page.setViewportSize({width:390,height:840})
  assert(await pickerSelect.isVisible())
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await pickerSelect.selectOption({label:'All'})
  await page.locator('#asset-grid .print').nth(1).waitFor()
  assert.equal(path(),'/assets')
  assert.equal(await page.locator('.collection-picker strong').innerText(),'All')
  await pickerSelect.selectOption({label:'Northbound'})
  await page.waitForFunction(()=>document.querySelectorAll('#asset-grid .print').length===1)
  assert.equal(path(),'/collections/north/assets')
  assert.equal(await activeControl().getAttribute('id'),'gallery-tab')
  await page.goBack()
  await page.locator('#asset-grid .print').nth(1).waitFor()
  assert.equal(await pickerSelect.locator('option:checked').innerText(),'All')
  // The reader also accepts unbundled static catalogs.
  await page.setViewportSize({width:390,height:840})
  docs['/plain.json']={type:'Catalog',links:[{rel:'child',href:'south/collection.json'}]}
  docs['/south/collection.json']={...second,links:[]}
  await page.goto(base+'plain.json')
  await page.locator('.collection-bar').click()
  await page.getByText('Another journey.').waitFor()
  // A static Collection with no Item text, custom properties or bundles.
  docs['/rain/collection.json']={
    type:'Collection',stac_version:'1.0.0',id:'rain',license:'CC0-1.0',extent:first.extent,
    description:'Daily **rainfall**. [Notes](notes.html)',
    links:[{rel:'item',href:'station.json'}]
  }
  docs['/rain/station.json']={
    type:'Feature',stac_version:'1.0.0',id:'gauge',links:[],bbox:[11,22,11,22],
    properties:{datetime:'2020-04-01T00:00:00Z',title:'Station A'},
    geometry:{type:'Point',coordinates:[11,22]},assets:{grid:{href:'rain.tif',type:'image/tiff'}}
  }
  // The overview draws before an individually linked Item arrives, then adds it.
  let release
  held.set('/rain/station.json',new Promise(resolve=>release=resolve))
  await page.goto(base+'rain/collection.json')
  await page.waitForSelector('.collection-bar')
  assert.equal(await page.locator('.item-pins button').count(),0)
  release()
  held.clear()
  await waitForMarkers(1)
  await page.locator('.item-pins button').waitFor()
  assert.equal(await page.locator('.item-pins button').count(),1)
  await divider.click()
  await page.locator('.collection-bar').click()
  await page.waitForSelector('article [data-passage="gauge"]')
  assert(await page.locator('#map').isVisible())
  await page.waitForFunction(()=>window.viewer.map.getZoom()===8&&Math.abs(window.viewer.map.getCenter().lng-11)<1e-6)
  assert.equal(await page.locator('article strong').innerText(),'rainfall')
  assert.equal(await page.locator('article a:not(.properties a,.item-link)').getAttribute('href'),'https://example.org/rain/notes.html')
  // The Item's title links to the Item. A click jumps there, so the timeline and map follow.
  const titleLink=page.locator('[data-passage="gauge"] .item-link')
  assert.equal(await titleLink.textContent(),'Station A')
  assert.equal(new URL(await titleLink.getAttribute('href'),base).pathname,'/collections/rain/items/gauge')
  await page.evaluate(()=>scrollTo(0,0))
  await page.waitForFunction(()=>!document.querySelector('[data-passage][aria-current]'))
  await titleLink.click()
  await page.waitForSelector('[data-passage="gauge"][aria-current]')
  assert.equal(path(),'/collections/rain/items/gauge')
  // A data file the story cannot show is linked from the Item's Metadata.
  assert.equal(await page.locator('[data-passage="gauge"] + .properties a').getAttribute('href'),'https://example.org/rain/rain.tif')
  assert.match(await page.locator('article').innerText(),/Station A/i)
  await page.goto(at('collections/missing','rain/collection.json'))
  await page.waitForSelector('.collection-bar')
  assert(await page.locator('#map').isHidden())
  await divider.click()
  assert(await page.locator('#map').isVisible())
  // Each MultiPoint marker opens the same Item at its own source coordinate.
  const pair=[[10.8,22],[11.2,22]]
  docs['/rain/station.json'].geometry={type:'MultiPoint',coordinates:pair}
  docs['/rain/station.json'].bbox=[10.8,22,11.2,22]
  await page.goto(base+'rain/collection.json')
  await waitForMarkers(2)
  async function clickMarker(coordinates){
    const position=await page.evaluate(coords=>{
      const p=window.viewer.map.project(coords)
      return {x:p.x,y:p.y}
    },coordinates)
    await page.locator('#map').click({position})
    await page.waitForFunction(([x,y])=>{
      const center=window.viewer.map.getCenter()
      return Math.abs(center.lng-x)<1e-6&&Math.abs(center.lat-y)<1e-6
    },coordinates)
  }
  await clickMarker(pair[1])
  assert.equal(new URL(page.url()).searchParams.get('point'),'1')
  await page.waitForSelector('[data-passage="gauge"][aria-current]')
  await waitForMarkers(2)
  await clickMarker(pair[0])
  assert.equal(new URL(page.url()).searchParams.get('point'),'0')
  await page.reload()
  await page.waitForSelector('[data-passage="gauge"][aria-current]')
  await waitForMarkers(1)
  await waitForCenter(10.8)
  // A link to one point of a MultiPoint Item centers on that point.
  await page.goto(at('collections/rain/items/gauge','rain/collection.json','&point=1'))
  await page.waitForSelector('[data-passage="gauge"][aria-current]')
  await waitForMarkers(1)
  await waitForCenter(11.2)
  // An image asset the description shows inline appears there only.
  const firstDay=docs['/collections/north/items'].features[0].properties
  firstDay.description+='\n\n![The cover](cover.png)'
  await page.goto(at('collections/north','catalog.json'))
  await page.waitForSelector('article [data-passage]')
  assert.equal(await page.locator('article img[src$="/north/cover.png"]').count(),1)
  assert.equal(await page.locator('article figure img[src$="/north/cover.png"]').count(),0)
  assert.equal(await page.locator('[data-passage="one"] + div img').getAttribute('alt'),'The cover')
  docs['/catalog.json'].links=[{rel:'data',href:'collections'}]
  docs['/collections'].collections=Array.from({length:50},(_,i)=>collectionDoc('s'+i,'Story '+i))
  await page.goto(base+'catalog.json')
  await page.waitForSelector('.collection-bar')
  assert.equal(await page.locator('.collection-bar').count(),50)
  const rowHeight=()=>page.locator('.collection-rows').evaluate(el=>el.clientHeight)
  await dragDivider(-75)
  const savedHeight=await mapHeight()
  await page.reload()
  await page.waitForSelector('.collection-bar')
  assert.equal(await mapHeight(),savedHeight)
  const before=await rowHeight()
  await divider.press('Home')
  assert(await rowHeight()>before)
  for(const size of [{width:1831,height:1282},{width:390,height:840}]){
    await page.setViewportSize(size)
    if(size.width>740)await checkTimelineAlignment()
    const rows=await page.locator('.collection-rows').boundingBox()
    const gap=size.height-rows.y-rows.height
    assert(gap>=0 && gap<=16,`Unexpected timeline bottom gap: ${gap}px`)
  }
  docs['/collections'].collections.push(first)
  await page.reload()
  await page.waitForFunction(()=>document.querySelectorAll('.collection-bar').length===51)
  // Discovery stops at 500 Collections and says so.
  docs['/collections'].collections=Array.from({length:501},(_,i)=>collectionDoc('s'+i,'Story '+i))
  await page.reload()
  await page.getByText('Showing the first 500 collections.').waitFor()
  assert.equal(await page.locator('.collection-bar').count(),500)
  // Past the overview's request budget, a Collection shows its extent instead of its Items.
  docs['/big.json']={type:'Catalog',links:[{rel:'child',href:'big/collection.json'}]}
  docs['/big/collection.json']={...collectionDoc('big','Big'),
    links:Array.from({length:201},(_,i)=>({rel:'item',href:'missing-'+i+'.json'}))}
  await page.goto(base+'big.json')
  await waitForMarkers(1)
  assert.equal(await page.locator('.item-pins button').count(),0)
  assert(!requests.some(url=>url.includes('/big/missing-')),'The overview fetched Items past its budget')
  assert.deepEqual(errors,[])
  console.log('Collection overview, reader, map, timeline, assets and catalog limits passed')
}finally{
  await browser?.close()
  await server.close()
}
