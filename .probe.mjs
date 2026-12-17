import {webkit,devices} from 'playwright'
const b=await webkit.launch()
const p=await b.newPage({...devices['iPhone 13'],viewport:{width:402,height:874}})
p.on('console',m=>{if(m.type()==='error')console.log('console',m.text())})
await p.goto('http://localhost:5173/assets')
await p.waitForSelector('#asset-grid .print',{timeout:30000})
await p.waitForTimeout(1000)
await p.evaluate(()=>scrollTo(0,3000))
await p.waitForTimeout(1000)
const i=await p.evaluate(()=>[...document.querySelectorAll('#asset-grid .print')].findIndex(t=>t.getBoundingClientRect().top>100))
await p.locator('#asset-grid .print').nth(i).locator('.print-actions button').click()
await p.waitForTimeout(800)
console.log('link',await p.locator('#asset-collections a').first().getAttribute('href'))
await p.locator('#asset-collections a').first().click()
await p.waitForSelector('article',{timeout:30000})
for(const ms of [300,1500,3000]){
  await p.waitForTimeout(ms)
  console.log(ms,await p.evaluate(()=>{
    const key=new URLSearchParams(location.search).get('asset')
    const els=[...document.querySelectorAll('article [data-asset]')]
    return {url:location.pathname+location.search.replace(/catalog=[^&]*&?/,''),y:scrollY,inView:els.filter(e=>{const r=e.getBoundingClientRect();return r.bottom>0&&r.top<innerHeight}).map(e=>e.dataset.asset.split('/').pop())}
  }))
}
await b.close()
