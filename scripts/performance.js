// Run with node scripts/performance.js. Exercise the real UI without network or tile latency.
import {chromium} from 'playwright'
import {createServer} from 'vite'
import assert from 'node:assert/strict'

const server=await createServer({server:{host:'127.0.0.1',port:0}})
await server.listen()
let browser
try{
  browser=await chromium.launch({channel:'chrome'})
  const page=await browser.newPage()
  await page.route(server.resolvedUrls.local[0],route=>route.fulfill({
    contentType:'text/html',
    body:'<!doctype html><header></header><main><section id="panel" class="pinned"><div id="timeline"></div></section><div id="detail">Title</div><article></article></main>'
  }))
  await page.goto(server.resolvedUrls.local[0])
  await page.evaluate(async()=>{
    await import('/src/styles/site.css')
    const {timeline}=await import('/src/ui/timeline.js')
    const {reader}=await import('/src/ui/reader.js')
    const passages=Array.from({length:500},(_,i)=>{
      const start=new Date(Date.UTC(1980,i,1)).toISOString().slice(0,10)
      return {id:String(i),properties:{start,end:start,title:'Item '+i}}
    })
    const article=document.querySelector('article')
    for(const passage of passages){
      const anchor=document.createElement('div')
      anchor.dataset.passage=passage.id
      anchor.textContent=passage.properties.title
      article.append(anchor)
    }
    const host=document.querySelector('#timeline')
    window.bench=()=>{
      const start=performance.now()
      const dial=timeline(host,{collections:[],selected:{id:'demo',passages},jump:()=>{}})
      const reading=reader(article,new Map(passages.map(passage=>[passage.id,passage])),feature=>dial.selectPassage(feature),()=>{})
      document.body.getBoundingClientRect()
      const rendered=performance.now()
      for(let i=1;i<=100;i++){
        scrollTo(0,i*100)
        reading.track()
      }
      const end=performance.now()
      const active=article.querySelector('[aria-current]').dataset.passage
      reading.disconnect()
      dial.disconnect()
      return {renderMs:Math.round(rendered-start),scrollMs:Math.round(end-rendered),active}
    }
  })
  const cdp=await page.context().newCDPSession(page)
  await cdp.send('Performance.enable')
  const layouts=async()=>(await cdp.send('Performance.getMetrics')).metrics.find(m=>m.name==='LayoutCount').value
  for(const width of [1280,390]){
    await page.setViewportSize({width,height:840})
    const before=await layouts()
    const result=await page.evaluate(()=>window.bench())
    assert(Number(result.active)>0)
    const count=await layouts()-before
    console.log({width,...result,layouts:count})
    // Allow the 100 explicit scrolls, but catch layout work per timeline item.
    assert(count<200,'Unexpected layout count for a 500-item timeline')
  }
}finally{
  await browser?.close()
  await server.close()
}
