import {applyColor,displayColor} from './colors.js'

const caption=item=>item.start.slice(0,10)+' · '+item.title

export function datePins(pins,items,open){
  const dialog=document.createElement('dialog')
  dialog.className='item-list'
  dialog.setAttribute('aria-label','Choose an item')
  dialog.innerHTML='<div><strong></strong><button aria-label="Close">×</button></div><section></section>'
  dialog.querySelector('button').onclick=()=>dialog.close()
  dialog.onclick=e=>{if(e.target===dialog)dialog.close()}
  pins.after(dialog)

  function choose(group){
    const list=dialog.querySelector('section')
    dialog.querySelector('strong').textContent=group.length===1?'Choose a collection':group.length+' items'
    list.replaceChildren()
    for(const item of group)for(const collection of item.collections){
      const option=document.createElement('button')
      applyColor(option,displayColor(collection))
      const date=document.createElement('span')
      date.textContent=item.start.slice(0,10)
      const title=document.createElement('strong')
      title.textContent=item.title
      const name=document.createElement('small')
      name.textContent=collection.title
      option.append(date,title,name)
      option.onclick=()=>{
        dialog.close()
        open(collection,item)
      }
      list.append(option)
    }
    dialog.showModal()
    list.scrollTop=0
  }

  return function draw(position){
    const groups=[]
    const width=pins.clientWidth
    const diameter=parseFloat(getComputedStyle(pins).getPropertyValue('--pin-size'))
    const inset=diameter/2+1
    pins.replaceChildren()
    for(const item of items){
      const left=Math.max(inset,Math.min(width-inset,position(item)*width))
      const last=groups.at(-1)
      if(last&&left-last.left<diameter+4)last.members.push(item)
      else groups.push({left,members:[item]})
    }
    for(const {left,members} of groups){
      const button=document.createElement('button')
      const colors=[...new Set(members.flatMap(e=>e.collections.map(displayColor)))]
      if(colors.length===1)applyColor(button,colors[0])
      else{
        const stops=colors.map((color,i)=>color+' '+i*100/colors.length+'% '+(i+1)*100/colors.length+'%')
        button.className='group-pin'
        button.style.setProperty('--segments',stops.join(','))
      }
      const first=members[0]
      button.style.left=left+'px'
      if(members.length===1){
        button.classList.add('point-pin')
        button.append(document.createElement('span'))
      }else button.textContent=members.length
      button.title=members.map(caption).join('\n')
      button.setAttribute('aria-label',members.length===1?caption(first):
        members.length+' items · '+first.start.slice(0,10)+' – '+members.at(-1).start.slice(0,10))
      if(members.length>1||first.collections.length>1){
        button.setAttribute('aria-haspopup','dialog')
        button.onclick=()=>choose(members)
      }else button.onclick=()=>open(first.collections[0],first)
      pins.append(button)
    }
  }
}
