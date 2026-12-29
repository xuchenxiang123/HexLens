'use strict'
let last
const make=(parent,tag,label)=>{
  const n=document.createElement(tag)
  if(label)n.textContent=label
  parent.append(n)
  return n
}
function draw({cards,status,tag,scene,left,gear,counter,notice,show,brief,supplement}){
  const view=document.createDocumentFragment()
  // 提示层高随游戏分辨率和系统缩放变化。逻辑像素与原生绘制保持一致。
  const height=cards.length?106:84
  const scale=Math.max(.1,innerHeight/height)
  const width=innerWidth/scale
  Object.assign(document.body.style,{width:width+'px',height:height+'px',transform:'scale('+scale+')'})
  if(cards.length){
    const step=Math.min(...cards.slice(1).map((c,i)=>c.x-cards[i].x))
    const w=Math.max(88,Math.min(316,width*step*.94))
    cards.forEach((c,i)=>{
      const node=make(view,'aside')
      node.dataset.rarity=c.rarity||''
      node.style.left=Math.max(2,Math.min(width-w-2,width*c.x-w/2))+'px'
      node.style.width=w+'px'
      node.classList.toggle('compact',w<252)
      node.classList.toggle('tiny',w<202)
      node.classList.toggle('pending',!c.value)
      node.classList.toggle('focus',!!c.focus)
      const marks=make(node,'i')
      marks.className='marks'
      for(let i=0;i<({silver:1,gold:2,prismatic:3}[c.rarity]||0);i++)make(marks,'i')
      make(node,'em','0'+(i+1))
      make(node,'b',c.name)
      const badge=make(node,'strong',c.value)
      badge.dataset.grade=c.value
      if(c.value)make(badge,'i')
      make(node,'span',c.why)
      const note=make(node,'small',c.note)
      if(c.low||c.caution)note.className='caution'
    })
    if(show||brief)make(view,'footer',[show,brief].filter(Boolean).join('　·　'))
  }else{
    const node=make(view,'section')
    node.className=scene||''
    node.classList.toggle('left',left===true)
    make(node,'em',tag||'海斗镜')
    if(supplement){
      make(node,'b','未确认选择 · Ctrl + Alt + 数字补记')
      const labels=supplement.map((n,i)=>(i+1)+' '+n)
      make(node,'span',labels.slice(0,labels.length===4?2:3).join('　'))
      if(labels.length===4)make(node,'small',labels.slice(2).join('　'))
    }else{
      make(node,'b',notice||status)
      if(gear)make(node,'span',gear)
      if(counter)make(node,'small',counter)
    }
  }
  document.body.replaceChildren(view)
  for(const el of document.querySelectorAll('b,span,small,footer')){
    if(el.scrollWidth<=el.clientWidth+1)continue
    const size=parseFloat(getComputedStyle(el).fontSize)
    el.style.fontSize=Math.max(el.tagName==='FOOTER'?11:12,Math.floor(size*(el.clientWidth-3)/el.scrollWidth))+'px'
  }
}
window.ribbon.listen(v=>{last=v;draw(v)})
window.addEventListener('resize',()=>{if(last)draw(last)})
