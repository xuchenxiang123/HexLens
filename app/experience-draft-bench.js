'use strict'
// 只展示宿主给出的分段、胜率与档位。不推算强度，不排序，不合并重复或未知位置。
;(()=>{
  const bench=document.getElementById('bench'),rows=document.getElementById('rows')
  const band=document.getElementById('band')
  const text=s=>typeof s==='string'?s.trim():''
  function add(parent,tag,cls,value){
    const node=document.createElement(tag)
    node.className=cls
    if(value)node.textContent=value
    parent.append(node)
    return node
  }
  function show(view){
    const list=Array.isArray(view?.rows)?view.rows.slice(0,10):[]
    const fragment=document.createDocumentFragment()
    for(const row of list){
      const hero=text(row?.hero)
      const known=hero&&!['未知','未知英雄','未收录'].includes(hero)
      const rate=known&&Number.isFinite(row.rate)&&row.rate>=0&&row.rate<=100?row.rate:null
      const tier=known&&['T0','T1','T2','T3'].includes(row.tier)?row.tier:''
      const slot=add(fragment,'li','slot')
      add(slot,'span',hero.length>7?'hero long':'hero',hero||'未知英雄')
      const values=add(slot,'span','values')
      if(tier)add(values,'b','tier',tier).dataset.tier=tier
      if(rate===null)add(values,'strong','rate missing','—').setAttribute('aria-label','暂无胜率')
      else add(values,'strong','rate',rate.toFixed(1)+'%')
    }
    band.textContent=list.length?text(view.band)||'分段未知':''
    bench.dataset.columns=String(Math.min(5,list.length))
    bench.dataset.lines=list.length>5?'2':'1'
    rows.replaceChildren(fragment)
    bench.hidden=!list.length
  }
  window.draftBench?.onView(show)
})()
