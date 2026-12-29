'use strict'
// 只投影本局已求值的关注行。模型与缓存共用同一份事实，不把个人笔记或整本规则带出去。
;((root)=>{
  const list=v=>Array.isArray(v)?v:[]
  const states=['met','missing','unknown','conflict']
  const state=v=>states.includes(v)?v:'unknown'
  const slot=v=>['Q','W','E','R'].includes(v)?v:null
  const version=v=>Number.isSafeInteger(v)||typeof v==='string'&&/^\d[\d.-]{0,31}$/.test(v)?v:null
  const numeric=['time','base','duration','capacity','interval','gap','minimum','refund','gain','loss',
    'ap','ad','hp','heal','shield','cost','reduced','haste','remaining','total']
  function values(v){
    if(!v)return null
    // 保留小的正缺口。显示精度和是否达标都由计算器决定。
    const fields=x=>Object.fromEntries(numeric.filter(k=>Number.isFinite(x[k])).map(k=>[k,x[k]]))
    const result=fields(v)
    if(Array.isArray(v.dirs))result.dirs=v.dirs.slice(0,2).map(d=>({slot:slot(d.slot),to:slot(d.to),...fields(d)}))
    return result
  }
  function metrics(row,book){
    const calc=root.HexCalculations
    if(!row.metrics?.length||!calc)return []
    // 只允许注册过的试算标签和内置输入键。个人条件的 label、key 可自由编辑，不能借缺值提示进入请求。
    const names=new Set(Object.values(calc.registry))
    const inputs=new Map(calc.inputs({...row,conditions:[]},book).map(f=>[f.label,f.key]))
    return row.metrics.slice(0,8).map(m=>{
      const [label,key]=String(m.label).split(' · ')
      return {label:names.has(label)?label:null,slot:slot(key),values:values(m.values),
        missing:list(m.missing).slice(0,8).map(n=>inputs.get(n)).filter(Boolean),
        goal:m.goal?state(m.goal.state):null}
    })
  }
  function context(view){
    const r=view?.active,b=view?.book
    if(!view?.manual||view.reason||view.selectionMissing||!r)return null
    const uid=r.flow?r.uid:r.id
    if(typeof uid!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,95}$/.test(uid))return null
    const knownCard=n=>Object.hasOwn(root.HEX_DATA?.rarities||{},n)||list(b?.cards).some(c=>c.name===n)
    const knownItem=n=>list(b?.items).some(i=>i.name===n)
    const cards=a=>list(a).filter(n=>typeof n==='string'&&knownCard(n)).slice(0,5).sort()
    const facts={uid,confirmed:cards(r.held),inferred:cards(r.inferred)}
    if(!r.flow){
      // 旧路径只有任选入口和参考装，不补造 0.9 成型结论。
      return {...facts,legacy:true,version:root.HexPaths?.edition,coreAny:list(r.core).filter(knownCard).slice(0,24),
        conflict:!!r.conflict,needsSlot:!!r.needsSlot}
    }
    let condition=0
    const checks=list(r.checks).slice(0,32).map(c=>{
      const kind=['card','item','conflict','check','value','metric'].includes(c.kind)?c.kind:'unknown'
      const check={kind,state:state(c.state)}
      if(['card','conflict','item'].includes(kind)){
        const valid=kind==='item'?knownItem:knownCard
        const options=typeof c.name==='string'?c.name.split(' 或 '):[]
        if(options.length<=24&&options.every(valid))check.any=options
      }else if(kind==='value'){
        const def=r.conditions?.[condition++]
        if(Number.isFinite(def?.target)&&['atLeast','atMost'].includes(def.op)){
          check.op=def.op
          check.target=def.target
        }
        if(Number.isFinite(c.value))check.value=c.value
      }
      return check
    })
    return {...facts,patch:version(b?.patch??r.patch),version:version(view.version??b?.version),
      baseVersion:version(b?.baseVersion),rulesVersion:version(b?.rulesVersion),revision:version(r.revision),
      checks,metrics:metrics(r,b),baseComplete:r.baseComplete===true,complete:r.complete===true,
      theoretical:['none','unknown','missing','met'].includes(r.theoretical)?r.theoretical:null,
      limited:list(r.checks).length>32||list(r.metrics).length>8,
      boundary:'清单与理论试算仅解释已知条件，不保证实际循环。'}
  }
  // 调用方每局持有一个对象。连续相同的轮询沿用它。A→B→A 也换对象，旧请求不能冒充本次回复。
  function advance(previous,view){
    const facts=context(view),key=JSON.stringify(facts)
    return previous?.key===key?previous:{facts,key}
  }
  const api=Object.freeze({context,advance})
  root.HexAgent=api
  if(typeof module!=='undefined')module.exports=api
})(globalThis)
