'use strict'
// 沿用现有三行局内简报。是否指定流派、是否仍在本局和何时展示由 HUD 决定。
;((root)=>{
  const common=typeof module!=='undefined'&&module.exports
  const brief=common?require('./experience-paths.js').brief:null
  const journey=common?require('./experience-journey.js').model:null
  const list=v=>Array.isArray(v)?v:[]
  const text=v=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g,' ').trim():''
  const names=v=>list(v).map(text).filter(Boolean)
  const unique=arr=>[...new Set(arr)]
  const width=s=>Array.from(s).reduce((n,c)=>n+(/[a-z0-9 .,-]/.test(c)?0.62:1),0)
  // 原生与 Electron 的标题、正文、补充为 16 / 15 / 14 像素。丢弃放不下的整项，
  // 只缩写流派名，保留「或」、否定词和秒数的完整语义。IPC 每行最多 80 个 UTF-16 单元。
  const fits=(s,budget)=>s.length<=80&&width(s)<=budget
  function line(budget,...parts){
    let answer=''
    for(const part of unique(parts.map(text).filter(Boolean))){
      const next=answer?answer+' · '+part:part
      if(fits(next,budget))answer=next
    }
    return answer
  }
  const need=c=>(c.label==='必需强化'?'缺 ':c.label==='核心可替'?'待选其一 ':'另选其一 ')+c.name
  function heading(r,m,view,conflict){
    const full=text(view.title)
    const name=width(full)>12?Array.from(full).slice(0,8).join('')+'…':full
    if(conflict)return line(32,name,fits(conflict,18)?conflict:'强化冲突')
    if(m.alerts.length)return line(32,name,'冲突待核')
    const cards=m.cards,missing=cards.filter(c=>c.status==='missing')
    const uncertain=cards.find(c=>c.status==='unknown')
    const count=cards.filter(c=>c.status==='met').length
    const progress=cards.length>1?'强化 '+count+'/'+cards.length:''
    if(uncertain){
      const guess=uncertain.note?'推断待核 '+uncertain.note.replace(/^推断 · /,''):''
      return line(32,name,guess&&fits(name+' · '+guess,32)?guess:'强化待核',progress)
    }
    if(missing.length){
      const first=need(missing[0])
      return line(32,name,progress,fits(name+' · '+first,32)?first:'有强化未选')
    }
    // 装备缺口在第二行显示。避免重复一遍，也不把没有核心要求写成已选了核心。
    const status=text(view.status)
    const byItem=m.gear.some(g=>status==='缺 '+g.name)
    const noCore=!cards.length&&Array.isArray(r.core)&&!r.core.length&&!list(r.alt).length&&!list(r.anyOf).length?
      '无需核心强化':''
    const summary=byItem?progress||(!noCore&&cards.length?'强化已选':''):
      status.startsWith('请在主窗')?'条件待核':status
    // 同名标记也占标题宽度。先尝试短标，再省略基础状态，不能丢掉目标的单位或否定词。
    if(!summary)return line(32,name,noCore)
    for(const condition of unique([summary,summary.replace(/^基础已满足 · /,'')])){
      for(const title of unique([name,text(r.shortName)].filter(Boolean))){
        if(fits(title+' · '+condition,32))return line(32,title,condition,noCore)
      }
    }
    const short=r.theoretical==='missing'?'数值未达标':r.theoretical==='unknown'?'数值待核对':'条件待核'
    return line(32,name,short,noCore)
  }

  function equipment(r,m,input,blocked){
    const items=names(input.items),known=input.itemsKnown===true
    const change=known?input.change:null
    // 不从缺少某个槽位推导卖出，也不从装备别名推导发生过升级。事件沿用观察层的有效期。
    const upgraded=list(change?.upgraded).filter(Array.isArray).map(names)
      .filter(pair=>pair.length===2&&items.includes(pair[1])&&!items.includes(pair[0]))
    const removed=names(change?.removed).filter(n=>!items.includes(n))
    const added=names(change?.added).filter(n=>items.includes(n))
    const upgradedNames=upgraded.map(([a,b])=>a+' → '+b)
    const hits=list(r.checks).filter(c=>c?.kind==='item'&&c.state==='met').map(c=>text(c.detail)).filter(Boolean)
    const held=unique([...hits,...added,...items.filter(n=>list(r.owned).includes(n)),...items])
      .filter(n=>!upgraded.some(pair=>pair[1]===n))
    const missing=m.gear.filter(g=>g.status==='missing').map(g=>g.name)
    const unknown=m.gear.filter(g=>g.status==='unknown').map(g=>g.name)
    const gap=missing.length?'缺 '+missing.join('、'):''
    const pending=unknown.length?'装备待核 '+unknown.join('、'):!known?(items.length?'其余槽位待核':'装备待核'):''
    // 先给必需缺口留空间。多件同时变化时保留事件类型和件数，不截断装备或替代组。
    let gear=line(34,fits(gap,22)?gap:'缺 '+missing.length+' 件必需装备',fits(pending,24)?pending:'装备待核')
    for(const [label,group] of [['升级',upgradedNames],['移除',removed],['已购',held]]){
      if(!group.length)continue
      const full=line(34,gear,label+' '+group.join('、'))
      const short=group.length>1?line(34,gear,label+' '+group[0]+'等 '+group.length+' 件'):gear
      gear=full!==gear?full:short!==gear?short:line(34,gear,label+' '+group.length+' 件')
    }
    // 同一必需装备的可替项共用一个检查结果。命中后不再把另一件当作下一步，
    // 待选时也不从组内替玩家选定一件。顺序、升级别名都以求值行和主窗标记为准。
    if(!blocked&&known&&!unknown.length){
      const met=new Set(),waiting=new Set()
      m.gear.forEach((g,i)=>{
        const item=list(r.gear)[i],group=list(r.gearChoices).find(o=>o?.item===item)
        const bucket=g.status==='met'?met:waiting
        for(const name of [item,...names(group?.any)])bucket.add(name)
      })
      const next=m.order.find(o=>!o.held&&!met.has(o.name))
      if(next&&!removed.includes(next.name)&&!waiting.has(next.name))gear=line(34,gear,'下件参考 '+next.name)
    }
    return gear||(m.gear.length?'装备目标待核':'无必需装备')
  }

  function explanation(r,m,title,conflict){
    if(conflict)return '强化冲突，暂不展示技能试算'
    if(m.alerts.length)return '疑似冲突，等待已选记录'
    const expired=m.expired?'旧修正已停用':''
    const goal=m.goals.find(g=>g.status==='missing')||m.goals.find(g=>g.status!=='met')
    const limit=m.limits.find(g=>g.status!=='met')
    if(goal){
      const metric=list(r.metrics).find(v=>v?.goal?.name===goal.label)
      if(goal.status==='unknown'){
        // 通用急速推算的零差值不能代替分槽事实，未知时只展示缺少的读数。
        const missing=names(metric?.missing).join('、')
        const detail=missing&&fits(missing,20)?missing+'待核':goal.label+'待核'
        const note=line(36,expired,detail,metric?.estimate?'通用急速仅供估算':'')||'技能数值待核'
        // 只使用本帧实际读到的技能等级。先保留未知与估算说明，空间不足时舍弃等级。
        const levels=list(r.slots).filter(slot=>/^[QWER]$/.test(slot)&&Number.isInteger(r.read?.['rank'+slot]))
          .map(slot=>slot+r.read['rank'+slot]).join(' ')
        return levels&&fits(levels+' · '+note,36)?levels+' · '+note:note
      }
      if(!title.includes(goal.name))return line(36,title.includes(goal.label)?'':goal.label,goal.name,expired)||'技能未达标'
      return line(36,goal.threshold,'仅为理论门槛',expired)
    }
    if(limit)return line(36,expired,limit.status==='missing'?'未达标':'数值待核',limit.name,limit.note)
    if(r.theoretical==='met')return line(36,expired,title.includes('理论达标')?'实战效果待核':'理论门槛已达，实战效果待核')
    if(expired)return expired
    const other=m.cards.filter(c=>c.status==='missing'&&!title.endsWith(' · '+need(c)))
    if(other.length)return line(36,...other.map(need))||'还有强化未选'
    const replacement=m.cards.find(c=>c.status==='met'&&c.note)
    if(replacement)return replacement.note
    const skill=m.references.find(c=>c.label&&/^[QWER]\d* (充能|冷却)$/.test(c.label))
    if(skill){
      if(skill.status==='unknown')return skill.label+'待核'
      const label=skill.status==='estimate'?'通用急速估算':'技能试算'
      return line(36,label,skill.label+' '+skill.name.split(' · ')[0])
    }
    if(list(r.checks).some(c=>c?.kind==='check'&&c.state==='unknown'))return '实战条件待核'
    return ''
  }

  function detail(row,options){
    const {scene,mode='smart',showGear,items,itemsKnown}=options||{}
    if(showGear!==true||!['dead','inspect'].includes(scene)||!['smart','always','minimal'].includes(mode)||
      scene==='dead'&&mode==='minimal'||row?.flow!==true||row.available===false||
      !Array.isArray(row.checks)||row.checks.some(c=>c?.kind==='signal')||
      ['review','invalid'].includes(row.evidence))return null
    const getBrief=brief||root.HexExperience?.brief
    const project=journey||root.HexExperienceJourney?.model
    if(!getBrief||!project)return null
    const view=getBrief(row,{scene,mode})
    if(!view?.title)return null
    const m=project({row,phase:scene==='dead'?'dead':'battle',items,itemsKnown,picked:row.held,inferred:row.inferred})
    if(!m)return null
    const conflict=text(row.conflict)||(m.conflict?'强化冲突':'')
    const title=heading(row,m,view,conflict)
    const gear=equipment(row,m,options,conflict||m.alerts.length)
    const counter=line(36,explanation(row,m,title,conflict))
    return {title,gear,counter}
  }
  const api=Object.freeze({detail})
  root.HexExperienceLive=api
  if(common)module.exports=api
})(globalThis)
