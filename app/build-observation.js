'use strict'
// 全程跟局才建立观察记录。界面、HUD、复盘只读同一份事实，不把试算值写成面板。
;((root)=>{
  const readable=/^(rank[QWER]|health|ap)$/
  // Data Dragon 16.24.1。随包的构筑目录不含魄罗佳肴、草间人和远见改造。
  // 这些已识别的非目标物品不计进度，也不会使整栏都成为未知。换版重新核对。
  const ancillary=new Map([[2052,'魄罗佳肴'],[3330,'草间人'],[3363,'远见改造']])
  const complete=(v)=>v?.fresh===true&&v.itemsKnown===true
  const plus=(a,b)=>a.filter(n=>!b.includes(n))
  function gearChange(from,to,upgrades){
    const added=plus(to,from),removed=plus(from,to),upgraded=[]
    for(const old of [...removed]){
      const next=upgrades[old]
      if(!next||!added.includes(next))continue
      upgraded.push([old,next])
      removed.splice(removed.indexOf(old),1)
      added.splice(added.indexOf(next),1)
    }
    return {added,removed,upgraded}
  }
  function observe(state,old,frame,base){
    const previous=old?.rounds===state.rounds?old.observation:null
    const me=frame.blue[0]
    // 只使用本人装备。缺失槽位、未知编号和编号名称矛盾都不能推导“卖掉”。
    const byId=new Map(base.items.map(i=>[i.id,i.name]))
    const extras=state.buildBook?.patch==='16.24'?ancillary:null
    const known=new Set([...byId.values(),...root.Match.items,...(extras?.values()||[])])
    let itemsKnown=!me.partialItems
    const items=new Set()
    for(let i=0;i<me.items.length;i++){
      const id=me.itemIds[i],name=me.items[i],mapped=byId.get(id)
      if(!mapped&&extras?.has(id)&&(!known.has(name)||extras.get(id)===name))continue
      // 同名的其他模式物品不能靠字符串冒充本版装备。
      if(!mapped||known.has(name)&&mapped!==name){itemsKnown=false;continue}
      items.add(mapped)
    }
    state.items=[...items]
    state.blue[0].items=[...items]
    const observation={fresh:true,itemsKnown,at:state.time,...(previous?.issue?{issue:true}:{})}
    // 只沿用这局已经双帧核实的编号。玩家撤销更正时可能已错过开场，不再要求重选。
    if(previous?.openingId)observation.openingId=previous.openingId
    // 恢复读取时只知道当前本人事实，供复盘标出缺口。没有连续两次完整数据时不合成装备事件。
    if(previous?.fresh===false&&!previous.ended&&Number.isSafeInteger(previous.at))observation.resumedFrom=previous.at
    if(complete(previous)&&itemsKnown){
      const delta=gearChange(old.items,state.items,state.buildBook?.upgrades||base.upgrades)
      if(Object.values(delta).some(list=>list.length))observation.change={...delta,at:state.time}
      else if(previous.change&&state.time-previous.change.at<=15)observation.change=previous.change
    }
    state.observation=observation
    invalidateCorrections(state)
    return observation
  }
  function stale(state){
    if(!state.observation||state.observation.ended)return
    state.observation={...state.observation,fresh:false}
    delete state.observation.change
  }
  // 手动覆盖绑定当时的装备、已选和面板。换装或升级后保留原稿，但不再沿用旧数字。
  function basis(s){
    return JSON.stringify([s.hero,[...s.items].sort(),[...s.picked].sort(),s.panel||{},s.showId||''])
  }
  // 只要真实变更过一次，就不因 A→B→A 自动恢复。所有路线一起登记，不依赖当前关注。
  // 不完整的槽位和缺失面板只能说明暂时读不到。后续同一基线恢复时仍可使用原修正。
  function changed(s,record){
    let original
    try{original=JSON.parse(record)}catch{return true}
    if(!Array.isArray(original)||original.length!==5)return true
    const [hero,gear,picked,panel,show]=original
    if(hero!==s.hero||!Array.isArray(gear)||!Array.isArray(picked)||!panel||typeof panel!=='object')return true
    if(s.items.some(n=>!gear.includes(n))||s.observation.itemsKnown&&gear.some(n=>!s.items.includes(n)))return true
    if(JSON.stringify([...s.picked].sort())!==JSON.stringify(picked)||show!==(s.showId||''))return true
    return Object.entries(s.panel||{}).some(([k,v])=>Number.isFinite(v)&&v!==panel[k])
  }
  function invalidateCorrections(s){
    if(!s.observation?.fresh||s.observation.ended||!s.inputBasis)return
    const expired={...s.expiredInputs}
    for(const [id,record] of Object.entries(s.inputBasis)){
      if(!expired[id]&&s.buildInputs?.[id]&&changed(s,record))expired[id]=true
    }
    if(Object.keys(expired).length)s.expiredInputs=expired
  }
  function corrections(s,r){
    const values=s.buildInputs?.[r.id]||{}
    const key=s.observation&&s.inputBasis?.[r.id]
    const expired=!!key&&(!!s.expiredInputs?.[r.id]||s.observation.fresh&&changed(s,key))
    return {values:expired?{}:values,expired}
  }
  function project(s,r,book){
    const C=root.HexCalculations,obs=s.observation
    const {values,expired}=corrections(s,r)
    const inputs={...values},read={},override=[]
    if(!obs?.fresh||!C)return {inputs,read,override,expired}
    // 用户自建的同名条件没有来源授权，只有内置公式声明的字段可以接面板。
    const fields=C.inputs({...r,conditions:[]},book)
    const possible={...inputs}
    let assumed=false
    for(const f of fields){
      const {key}=f
      const value=s.panel?.[key]
      if(Object.hasOwn(inputs,key)){override.push(key);continue}
      if(readable.test(key)&&C.valid(value,f)){
        read[key]=inputs[key]=possible[key]=value
      }else if(/^haste[QWER]$/.test(key)&&C.valid(s.panel?.haste,f)){
        possible[key]=s.panel.haste
        assumed=true
      }
    }
    const forecast=assumed?C.run(r,book,possible):null
    return {inputs,read,override,expired,forecast}
  }
  function explain(metrics,projection){
    if(!projection.forecast)return metrics
    return metrics.map((m,i)=>{
      const model=projection.forecast[i]
      if(m.values||!model?.values||m.label!==model.label)return m
      // 仅把假设写到展示栏。原有缺失列表、空值和必需目标状态继续保留。
      const estimate='仅按通用急速估算 · '+model.text
      const detail='各槽有效急速未知'
      return {...m,text:estimate,note:detail+'。'+model.note,estimate,
        ...(m.goal?{goal:{...m.goal,detail}}:{})}
    })
  }
  function compatibleShow(s,patch){
    return patch==='16.24'&&!s.nonStandard&&['KIWI','ARAM_MAYHEM'].includes(s.mode)&&
      (!s.gamePatch||['16.24','26.24'].includes(s.gamePatch))
  }
  function applyShow(state,id,patch){
    if(!state.observation?.fresh||state.observation.ended||state.showId||state.showManual||
       !Number.isFinite(state.time)||state.time<0||state.time>120||!compatibleShow(state,patch)||
       !root.HexShows.get(patch,id))return false
    state.showId=id
    state.showSource='opening'
    state.observation.openingId=id
    delete state.observation.issue
    return true
  }
  function correctShow(s,id,patch){
    if(!s.observation?.fresh||s.observation.ended||typeof id!=='string'||id&&!root.HexShows.get(patch,id))return false
    const original=compatibleShow(s,patch)&&root.HexShows.get(patch,s.observation.openingId)
    s.showId=id||original?.id||''
    s.showManual=!!id
    s.showSource=id?'manual':original?'opening':''
    invalidateCorrections(s)
    return true
  }
  function model(s,paths,client,{online,automatic,watching,error='',draftChoice,checking=false}){
    const obs=s.observation
    const phase=client.state==='select'?'select':obs?.ended?'ended':
      (client.state==='idle'||client.state==='starting')?'idle':
      !online||!obs?.fresh?client.state==='playing'&&!obs&&!error?'idle':'stale':
      s.isDead===true?'dead':s.time<=120?'start':'battle'
    if(phase==='select')return {phase,hero:client.hero,path:draftChoice?.hero===client.hero?draftChoice.name:'',
      summary:draftChoice?.hero===client.hero?'开局自动沿用 · 可随时改选':'选择本局流派'}
    if(phase==='idle')return {phase,summary:client.state==='playing'?'正在读取本局英雄':'进入选人时自动展开'}
    if(phase==='stale')return {phase,warning:error||'仅显示已核对的快照'}
    if(phase==='ended'&&!obs.fresh)return {phase,hero:s.hero,summary:'结束前读取中断',warning:error||'没有可用的本局快照'}
    const facts=[],add=(label,value,state,source)=>facts.push({label,value,state,source})
    const patch=s.cardPatch||s.buildBook?.patch
    const show=root.HexShows.get(patch,s.showId)?.name
    const path=paths.manual?paths.active:null
    const from=obs.interrupted?'最后一次可靠快照':'本人对局面板'
    const held=(s.picked||[]).filter(n=>!s.rounds.some(r=>r.name===n&&r.inferred))
    const inferred=(s.picked||[]).filter(n=>!held.includes(n))
    const supported=compatibleShow(s,patch)&&(!paths.reason||paths.confirm===true)
    const ready=automatic&&watching
    const city=show?(s.showManual?'manual':'read'):obs.issue||s.time>=120||!supported||phase==='ended'?'unknown':
      !automatic?'paused':ready?'watching':'unknown'
    const picks=!automatic?'paused':!ready||!supported?'unknown':inferred.length||checking?'checking':'watching'
    add('英雄',s.hero,'known','本机对局')
    add('城邦',show||'',s.showManual?'manual':show?'known':'unknown',
      s.showManual?'本局修正':show?'开场标题与效果，两次一致':obs.issue?'开场识别不可用':
      city==='watching'?'等待开场结果':city==='paused'?'画面观察已暂停':'未读到可靠结果')
    if(held.length)add('已确认',held.join('、'),'known','选卡记录')
    if(inferred.length)add('推断',inferred.join('、'),'pending','仅观察到点击与收起')
    if(s.candidates?.length&&phase!=='ended')add('候选',s.candidates.join('、'),'known','当前卡面，未计入已选')
    if(obs.itemsKnown||s.items.length)add('已购',s.items.join('、')||'暂无','known',from)
    if(!obs.itemsKnown)add('其他装备','','unknown','部分槽位暂时无法核对')
    const c=obs.change
    if(c)add('变化',[...c.upgraded.map(([a,b])=>a+' → '+b),...c.added.map(n=>'新增 '+n),...c.removed.map(n=>'移除 '+n)].join('、'),'known','相邻两次完整读取')
    if(path?.flow){
      const ranks=Object.entries(path.read||{}).filter(([k])=>k.startsWith('rank')).map(([k,v])=>k.slice(-1)+v)
      if(ranks.length)add('技能',ranks.join(' · '),'known',from)
      for(const [k,label] of [['ap','法强'],['health','最大生命']])if(Number.isFinite(path.read?.[k]))add(label,path.read[k],'known',from)
      if(Number.isFinite(s.panel?.haste))add('通用急速',s.panel.haste,'known','不含未核实的单槽加成')
      for(const m of path.metrics)if(m.estimate)add(m.label,m.estimate,'pending','仅供试算，不计成型')
      if(path.overrides?.length){
        const fields=root.HexCalculations.inputs(path,paths.book)
        add('条件修正',fields.filter(f=>path.overrides.includes(f.key)).map(f=>f.label).join('、'),'manual','仅本局当前面板')
      }
      if(path.expired)add('旧修正','已停止套用','pending','装备、强化或面板已变化')
    }
    const gear=path?.checks?.find(c=>c.kind==='item'&&c.state==='missing')
    const basis=path?.flow&&(path.baseComplete&&!path.complete?'基础已满足':
      !path.checks.some(c=>c.kind==='card')?'无需核心强化':'')
    const summary=paths.confirm?'版本未确定，暂不套用流派':paths.reason||(!path?'未指定流派，继续自动记录':
      [basis,path.status,gear&&!path.status.includes(gear.name)?'缺 '+gear.name:''].filter(Boolean).join(' · '))
    const warning=error||(obs.interrupted?'结束前读取中断，只保留最后一次可靠记录':phase==='ended'?'':(!automatic?'画面观察已暂停，本机读取继续':!watching?'等待可用的前台画面':''))
    return {phase,hero:s.hero,show,path:path?.displayName||path?.name,summary,warning,facts,
      ...(phase==='ended'?{}:{automation:{city,picks}}),
      canChoose:!paths.reason||paths.confirm===true}
  }
  const api=Object.freeze({observe,gearChange,stale,project,explain,applyShow,correctShow,basis,corrections,invalidateCorrections,model})
  if(typeof module!=='undefined')module.exports=api
  root.HexObservation=api
})(globalThis)
