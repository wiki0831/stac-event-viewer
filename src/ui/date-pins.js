import {applyColor,eventColor} from './colors.js'
import {momentDate} from './events.js'

const caption=f=>[f.event?.number,momentDate(f), f.properties.title].filter(Boolean).join(' · ')

export function datePins(pins,moments,go,selected){
  const colorOf=f=>eventColor(f.event||selected)
  function markerTitle(feature){
    if(!feature.id)return feature.properties.title
    return [(feature.event||selected)?.title,feature.properties.title].filter(Boolean).join(' · ')
  }
  const groupLabel=members=>members.length+(members.every(f=>!f.id)?' items':' moments')
  let current
  const dialog=document.createElement('dialog')
  dialog.className='moment-list'
  dialog.setAttribute('aria-label','Choose a moment')
  dialog.innerHTML='<div><strong></strong><button aria-label="Close">×</button></div><section></section>'
  dialog.querySelector('button').onclick=()=>dialog.close()
  dialog.onclick=e=>{if(e.target===dialog)dialog.close()}
  pins.after(dialog)

  function choose(group){
    const list=dialog.querySelector('section')
    dialog.querySelector('strong').textContent=groupLabel(group)
    list.replaceChildren()
    for(const feature of group){
      const option=document.createElement('button')
      applyColor(option,colorOf(feature))
      const date=document.createElement('span')
      date.textContent=momentDate(feature)
      const title=document.createElement('strong')
      title.textContent=feature.properties.title
      const event=document.createElement('small')
      event.textContent=(feature.event||selected)?.title||''
      option.append(date,title)
      if(feature.id)option.append(event)
      option.setAttribute('aria-current',String(feature===current))
      option.onclick=()=>{
        dialog.close()
        go(feature)
      }
      list.append(option)
    }
    dialog.showModal()
    list.scrollTop=0
  }

  let groups=[]
  function draw(position){
    groups=[]
    pins.replaceChildren()
    const width=pins.clientWidth
    const points=moments.map(f=>({f,x:position(f)})).filter(p=>p.x>=0&&p.x<=1).sort((a,b)=>a.x-b.x)
    for(const {f,x} of points){
      const left=Math.max(16,Math.min(width-16,x*width))
      const last=groups.at(-1)
      if(last && left-last.left<34)last.members.push(f)
      else groups.push({left,members:[f]})
    }
    for(const group of groups){
      const {left,members}=group
      const button=document.createElement('button')
      const colors=[...new Set(members.map(colorOf))]
      if(colors.length===1)applyColor(button,colors[0])
      else{
        const stops=colors.map((color,i)=>color+' '+i*100/colors.length+'% '+(i+1)*100/colors.length+'%')
        button.style.setProperty('--tape','radial-gradient(circle, var(--ink) 48%, transparent 51%), conic-gradient('+stops.join(',')+')')
      }
      button.style.left=left+'px'
      const summary=members.length===1?caption(members[0]):groupLabel(members)+' · '+momentDate(members[0])+' – '+momentDate(members.at(-1))
      button.title=members.map(markerTitle).join('\n')
      if(members.length===1)button.title+='\n'+momentDate(members[0])
      button.setAttribute('aria-label',summary)
      if(members.length>1){
        button.setAttribute('aria-description',members.map(caption).join(', '))
        button.textContent=members.length
        button.setAttribute('aria-haspopup','dialog')
        button.onclick=()=>choose(members)
      }else{
        button.textContent='◆'
        button.onclick=()=>go(members[0])
      }
      group.button=button
      pins.append(button)
    }
    select(current)
  }

  function select(feature){
    current=feature
    for(const group of groups)group.button.setAttribute('aria-current',String(group.members.includes(feature)))
  }
  return {draw,select}
}
