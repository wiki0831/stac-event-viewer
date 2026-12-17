import {chromium,devices} from 'playwright'
const b=await chromium.launch({channel:'chrome'})
const p=await b.newPage({...devices['iPhone 13'],viewport:{width:402,height:874}})
await p.goto('http://localhost:5173/assets')
await p.waitForSelector('#asset-grid .print',{timeout:30000})
const n=await p.locator('#asset-grid .print').count()
for(let i=0;i<n;i+=10){
  await p.goto('http://localhost:5173/assets')
  await p.waitForSelector('#asset-grid .print',{timeout:30000})
  const link=p.locator('#asset-grid .print').nth(i).locator('.print-actions a')
  await link.scrollIntoViewIfNeeded()
  const href=await link.getAttribute('href'),src=await p.locator('#asset-grid .print').nth(i).locator('img').getAttribute('data-src')
  await link.click()
  await p.waitForSelector('article',{timeout:30000})
  await p.waitForTimeout(1500)
  const r=await p.evaluate(()=>{
    const els=[...document.querySelectorAll('article [data-asset]')]
    return {y:Math.round(scrollY),inView:els.filter(e=>{const r=e.getBoundingClientRect();return r.bottom>0&&r.top<innerHeight}).map(e=>e.dataset.asset.split('/').pop()),url:location.pathname+location.search.replace(/catalog=[^&]*&?/,'')}
  })
  console.log(i,href.replace(/catalog=[^&]*&?/,''),'| thumb',src.split('/').pop(),'|',JSON.stringify(r))
}
await b.close()
