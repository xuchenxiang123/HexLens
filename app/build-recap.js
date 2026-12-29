'use strict'
// 只记录本机已经采纳的本人事实。时间线仅供复盘，不能反向参与条件、评分、AI 或自动识别。
;((root)=>{
  const common=typeof module!=='undefined'
  const B=common?require('./build-match.js'):root.HexBuildMatch
  const shows=common?require('./shows.js'):root.HexShows
  const limit=24
  const list=v=>Array.isArray(v)?v:[]
  const unique=l=>[...new Set(l)]
  const time=n=>Number.isSafeInteger(n)&&n>=0
  const lookup=(state,id)=>list(state.buildBook?.builds).find(r=>B.idOf(r)===id&&r.hero===state.hero)
  const show=(s,id)=>id&&shows.get(s.cardPatch||s.buildBook?.patch||root.HEX_DATA.version,id)?.name
  const items=()=>new Set(root.HEX_LIBRARY.base.items.map(i=>i.name))
  const labels={choose:'指定',switch:'改选',cancel:'取消关注',show:'城邦',correct:'城邦修正',reset:'清除城邦修正',
    resume:'恢复读取',inventory:'装备栏恢复',pending:'推断待核',picked:'确认强化',discard:'撤回推断',undo:'撤销已选',add:'装备新增',remove:'装备移除',upgrade:'装备升级'}
  function describe(s,event,gear,names){
    if(!event||!time(event.at)||event.at>s.observation.at||typeof event.kind!=='string'||!Object.hasOwn(labels,event.kind))return ''
    const {kind,value,to}=event
    if(kind==='resume'||kind==='inventory')return time(value)&&value<=event.at?labels[kind]+' · 期间变化未知':''
    if(typeof value!=='string')return ''
    let name
    if(['choose','switch','cancel'].includes(kind)){
      const row=lookup(s,value)
      if(row)name=names?.get(row.id)?.displayName||row.name
    }else if(['show','correct','reset'].includes(kind))name=show(s,value)
    else if(['add','remove','upgrade'].includes(kind)){
      if(gear.has(value)){
        if(kind!=='upgrade')name=value
        else if(gear.has(to)&&s.buildBook?.upgrades?.[value]===to)name=value+' → '+to
      }
    }else if(typeof value==='string'&&Object.hasOwn(root.HEX_DATA.rarities,value))name=value
    return name?labels[kind]+' · '+name:''
  }
  // 本地快照可能在外部被修改。展示时只按类型和当局词表重建，原始文本、乱序或跨局数据不作为证据。
  function clean(s,gear){
    const log=s.buildTrail
    const empty={events:[],omitted:0}
    if(log?.hero!==s.hero||log.version!==s.buildBook?.version||!Array.isArray(log.events)||
      log.events.length>limit||!time(log.omitted))return empty
    const events=[]
    for(const event of log.events){
      if(!describe(s,event,gear)||event.at<(events.at(-1)?.at||0))return empty
      const {at,kind,value,to}=event
      events.push({at,kind,value,...(kind==='upgrade'?{to}:{})})
    }
    return {events,omitted:log.omitted}
  }
  // 轮询与识别回执在成功持久化后共用这个标识。时钟单独前进不触发写入，
  // 首次失联和结束仍需补存最后可信时刻，重连后的同值也要标记读取缺口。
  function changeKey(s,checkpoint=false){
    return JSON.stringify([s.hero,s.pathId,s.pathEdition,s.gamePatch,s.nonStandard,s.showId,s.showManual,
      s.items,s.picked,s.panel,s.observation?.itemsKnown,
      list(s.rounds).map(r=>[r.name,r.inferred,r.board]),s.buildInputs,s.inputBasis,s.expiredInputs,checkpoint])
  }
  function record(s,old){
    const obs=s.observation
    if(!obs?.fresh||!time(obs.at)||!s.hero||!s.buildBook)return null
    const gear=items()
    const same=s.captureId&&s.captureId===old?.captureId&&old.hero===s.hero&&
      old.buildBook?.version===s.buildBook.version&&old.observation?.fresh&&
      !old.observation.ended&&time(old.observation.at)&&old.observation.at<=obs.at
    const before=same?old:{}
    const prior=same?clean(before,gear):{events:[],omitted:0}
    const events=prior.events
    function add(kind,value,to){
      const event={at:obs.at,kind,value,...(to?{to}:{})}
      if(describe(s,event,gear))events.push(event)
    }
    if(same&&time(obs.resumedFrom)&&(obs.resumedFrom!==before.observation.resumedFrom||obs.at!==before.observation.at)){
      add('resume',obs.resumedFrom)
    }else if(same&&before.observation.itemsKnown===false&&obs.itemsKnown){
      add('inventory',before.observation.at)
    }
    if(before.pathId!==s.pathId){
      if(s.pathId)add(before.pathId?'switch':'choose',s.pathId)
      else if(before.pathId)add('cancel',before.pathId)
    }
    if(s.showId!==before.showId||!!s.showManual!==!!before.showManual){
      if(s.showId)add(s.showManual?'correct':'show',s.showId)
      else if(before.showId)add('reset',before.showId)
    }
    const a=B.evidence(root.HEX_DATA,before),b=B.evidence(root.HEX_DATA,s)
    for(const n of a.pending)if(!b.pending.has(n)&&!b.confirmed.has(n))add('discard',n)
    for(const n of a.confirmed)if(!b.confirmed.has(n))add('undo',n)
    for(const n of b.pending)if(!a.pending.has(n))add('pending',n)
    for(const n of b.confirmed)if(!a.confirmed.has(n))add('picked',n)
    // change 也会保留在之后的读数里。仅在变化本帧采纳一次，不从开局库存或重连后的差异猜买卖。
    const change=obs.change
    if(same&&before.observation.itemsKnown&&obs.itemsKnown&&change?.at===obs.at&&
      before.observation.at<obs.at){
      for(const [from,to] of change.upgraded)add('upgrade',from,to)
      for(const n of change.added)add('add',n)
      for(const n of change.removed)add('remove',n)
    }
    return {hero:s.hero,version:s.buildBook.version,events:events.slice(-limit),
      omitted:prior.omitted+Math.max(0,events.length-limit)}
  }
  // 局后可按原有流程核对或另存。用内存中的打开时读数区分改动，持久化只增加一个标记。
  // 切回原值可撤销本次标记，已保存的修订不会在重新打开时冒充实况。
  const baselines=new WeakMap()
  const signature=s=>JSON.stringify([s.hero,s.pathId||'',s.pathEdition||'',s.showId||'',!!s.showManual,
    s.items,s.picked,list(s.rounds).map(r=>[r.name,!!r.inferred]),s.buildInputs||{}])
  function beginReview(s){
    if(s.observation&&s.buildBook&&!baselines.has(s))baselines.set(s,signature(s))
    return s
  }
  function adjusted(s){
    return s.reviewAdjusted===true||baselines.has(s)&&baselines.get(s)!==signature(s)
  }
  function snapshot(s){
    const copy=structuredClone(s)
    if(s.observation&&s.buildBook&&adjusted(s))copy.reviewAdjusted=true
    return copy
  }
  function model(s,paths){
    const obs=s.observation
    if(!obs||!time(obs.at)||!s.hero||!s.buildBook||s.legacyBuilds)return null
    const chosen=paths?.manual&&paths.active?.flow?paths.active:null
    const names=B.displayNames(s.buildBook)
    const gear=items(),log=clean(s,gear),facts=B.evidence(root.HEX_DATA,s)
    const revised=adjusted(s)
    const details=revised?[log.events.length?'已在复盘调整。时间线保留当时记录。':'已在复盘调整。']:[]
    if(chosen?.expired)details.push('旧修正已停用，保留原稿。')
    if(chosen&&!chosen.conflict){
      const estimate=chosen.metrics?.find(m=>m.goal&&m.estimate)
      if(estimate)details.push(estimate.estimate+'。各槽实际急速和返还结果仍待核对。')
      else if(chosen.theoretical==='met')details.push('数值为理论试算，实际触发仍需本局证据。')
    }
    const status=paths?.confirm?'版本未确定，未套用流派':paths?.reason||
      (chosen?[chosen.baseComplete&&!chosen.complete?'基础已满足':'',chosen.status].filter(Boolean).join(' · '):'')
    return {hero:s.hero,version:s.buildBook.version,at:obs.at,ended:obs.ended===true,revised,
      interrupted:obs.interrupted===true||!obs.fresh,choice:chosen?.displayName||chosen?.name||'',status,
      show:show(s,s.showId)||'',showManual:!!s.showManual,
      picked:[...facts.confirmed],inferred:[...facts.pending],items:unique(list(s.items).filter(n=>gear.has(n))),
      itemsKnown:obs.itemsKnown===true,details,omitted:log.omitted,
      events:log.events.map(e=>({at:e.at,text:describe(s,e,gear,names)}))}
  }
  const api=Object.freeze({record,model,beginReview,snapshot,changeKey})
  root.HexBuildRecap=api
  if(common)module.exports=api
})(globalThis)
