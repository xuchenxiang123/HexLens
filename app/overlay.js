'use strict'
window.ribbon.listen(({cards,gear,counter,notice,show})=>{
  const make=(parent,tag,label)=>{
    const n=document.createElement(tag)
    if(label)n.textContent=label
    parent.append(n)
    return n
  }
  const view=document.createDocumentFragment()
  if(cards.length) {
    if(show)make(view,'footer',show)
    const space=(cards.at(-1).x-cards[0].x)/(cards.length-1)
    cards.forEach((c,i)=>{
      const node=make(view,'aside')
      node.style.left=(100*c.x)+'%'
      node.style.width='min(240px,'+(space*94)+'vw)'
      make(node,'em','0'+(i+1))
      const info=make(node,'div')
      make(info,'b',c.name)
      make(info,'small',c.note)
      make(node,'strong',c.value).dataset.grade=c.value
    })
  } else {
    const node=make(view,'section')
    make(node,'em','HEX')
    const info=make(node,'div')
    make(info,'b',notice||gear)
    make(info,'small',notice?gear:counter)
  }
  document.body.replaceChildren(view)
})

