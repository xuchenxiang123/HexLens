'use strict'
// 只解释已指定流派的求值行。候选卡、识别来源、纠错与流派切换保留在原入口。
;((root)=>{
  const views=new WeakMap()
  const text=v=>typeof v==='string'?v.trim():''
  const list=v=>Array.isArray(v)?v:[]
  const names=v=>list(v).map(text).filter(Boolean)
  const lines=v=>list(v).filter(c=>text(c?.name))
  const state=c=>['met','missing','conflict'].includes(c.state)?c.state:'unknown'
  const entry=(label,name,status,badge,note='')=>({label,name,status,badge,note})

  function targets(r,input){
    const cards=[],gear=[],alerts=[],limits=[]
    const picked=new Set(names(input.picked)),pending=new Set(names(input.inferred))
    const core=names(r.core),alt=names(r.alt)
    // 组名来自当前有效条件，不从「或」字切分名称，也不重新匹配卡池或判定成型。
    const extra=new Map(list(r.anyOf).map(names).map(g=>[g.join(' 或 '),g]))
    for(const c of lines(r.checks)){
      const name=text(c.name),detail=text(c.detail)
      let s=state(c)
      if(c.kind==='card'){
        const replacement=alt.length&&[...core,...alt].join(' 或 ')===name
        const options=replacement?[...core,...alt]:extra.get(name)||[name]
        const label=replacement?'核心可替':extra.has(name)?'任选其一':'必需强化'
        const guess=options.find(n=>pending.has(n))
        const hit=options.find(n=>picked.has(n)&&!pending.has(n))
        const note=s==='unknown'&&guess?'推断 · '+guess:s==='met'&&hit&&options.length>1?'已选 · '+hit:''
        cards.push(entry(label,name,s,s==='met'?'已选':s==='missing'?'未选':'待核',note))
      }else if(c.kind==='item'){
        // 不完整装备栏仍可有肯定命中。没有可靠的空位证据，不能写成「未购」。
        if(s==='missing'&&input.itemsKnown!==true)s='unknown'
        const note=s==='met'&&detail&&detail!==name?'当前 · '+detail:''
        gear.push(entry('必需装备',name,s,s==='met'?'已购':s==='missing'?'未购':'待核',note))
      }else if(c.kind==='conflict'){
        alerts.push(entry('冲突强化',name,s,s==='conflict'?'冲突':'待核'))
      }else if(c.kind==='value'){
        limits.push(entry('数值目标',name,s,s==='met'?'满足':s==='missing'?'未达':'待核',s==='unknown'?'':detail))
      }
    }
    return {cards,gear,alerts,limits}
  }
  function skills(row){
    const metrics=list(row.metrics).filter(m=>text(m?.label))
    const goals=lines(row.checks).filter(c=>c.kind==='metric').map(c=>{
      const m=metrics.find(m=>m.goal?.name===c.name)
      const missing=names(m?.missing).join('、')
      const s=m?.estimate?'unknown':state(c)
      // 估算中即使显示零差值，也不将它当成实测或已达标。自动模式不复用「待填」文案。
      const value=s==='unknown'?missing||'有效读数不足':text(c.detail)||'暂无读数'
      const line=entry(text(c.name),value,s,s==='met'?'理论达标':s==='missing'?'未达':'待核')
      // E7 已显示两槽秒差时，下面补全主控给出的对应急速门槛。没有可靠方向则保留原始缺口。
      const directions=list(m?.values?.dirs)
      if(s==='missing'&&row.status===value&&directions.length===2&&directions.every(d=>
        /^[QWER]$/.test(text(d?.to))&&Number.isFinite(d.minimum)&&d.minimum>=0)){
        line.threshold=directions.map(d=>d.to+' 需 '+d.minimum+' 急速').join('、')
      }
      return line
    })
    const references=metrics.filter(m=>!m.goal).map(m=>{
      const label=text(m.label),slot=label.match(/^技能(充能|冷却) · ([QWER])$/)
      const level=slot&&row.read?.['rank'+slot[2]]
      const title=slot?slot[2]+(Number.isInteger(level)?level:'')+' '+slot[1]:label
      // 估算依据固定在该行的标记中。保留计算器给出的原值、单位和精度，不在界面补算。
      if(text(m.estimate))return entry(title,text(m.estimate).replace(/^仅按通用急速估算 · /,''),'estimate','估算')
      if(m.values&&text(m.text))return entry(title,text(m.text),'known','试算')
      return entry(title,names(m.missing).join('、')||'有效读数不足','unknown','待核')
    })
    // 多个参考试算都缺数据时只列项目名。必需目标的具体缺口仍留在 goals 中。
    const missing=references.filter(m=>m.status==='unknown')
    if(missing.length<2)return {goals,references}
    const known=references.filter(m=>m.status!=='unknown')
    return {goals,references:known.concat(entry('参考试算',missing.map(m=>m.label).join('、'),'unknown','待核'))}
  }
  function summary(label,conditions){
    if(!conditions.length)return ''
    if(conditions.some(c=>c.status==='unknown'))return label+'待核'
    return label+' '+conditions.filter(c=>c.status==='met').length+'/'+conditions.length
  }
  function model(input){
    const r=input?.row,phase=input?.phase
    if(r?.flow!==true||!['start','battle','dead','ended'].includes(phase))return null
    const {cards,gear,alerts,limits}=targets(r,input)
    const {goals,references}=skills(r)
    const owned=new Set([...names(input.items),...names(r.owned)])
    const order=names(r.order).map(name=>({name,held:owned.has(name)}))
    const hasOffer=input.hasOffer===true
    const conflict=alerts.some(a=>a.status==='conflict')
    const progress=conflict?['强化冲突']:[alerts.length?'冲突待核':summary('强化',cards),summary('装备',gear)].filter(Boolean)
    const title=phase==='ended'?'构筑回顾':conflict?'本局构筑':phase==='dead'&&(goals.length||references.length)?'装备与技能':
      cards.length?'本局构筑':'出装路线'
    return {key:JSON.stringify([text(r.uid)||text(r.id)||text(r.name),phase,hasOffer]),title,progress,phase,hasOffer,conflict,
      expand:!hasOffer&&(phase==='start'||phase==='dead'),alerts,cards,gear,limits,goals,references,order,
      side:!cards.length?names(r.side):[],expired:r.expired===true}
  }

  function add(parent,tag,css,content){
    const el=parent.ownerDocument.createElement(tag)
    if(css)el.className=css
    if(content)el.textContent=content
    parent.append(el)
    return el
  }
  function section(body,items,description){
    if(!items.length)return
    const ul=add(body,'ul','xjList')
    ul.setAttribute('aria-label',description)
    for(const item of items){
      const li=add(ul,'li')
      li.dataset.state=item.status
      add(li,'span','xjLabel',item.label)
      const line=add(li,'div','xjValue')
      const content=item.threshold||item.name
      if(['estimate','known'].includes(item.status)&&content.includes(' · ')){
        // 让每层时间、层数上限等各自换行，避免数值与名称分家。
        for(const [i,part] of content.split(' · ').entries())add(line,'span','xjUnit',i?' · '+part:part)
      }else line.textContent=content
      if(item.note)add(line,'small','',item.note)
      const badge=add(li,'b','xjBadge',item.status==='estimate'?'通用急速估算':item.badge)
      if(item.status==='estimate')badge.title='仅按通用急速估算，实际效果待核'
    }
  }
  function route(body,m){
    if(!m.order.length)return
    const area=add(body,'div','xjRoute')
    add(area,'span','xjLabel','参考顺序')
    const ol=add(area,'ol')
    ol.setAttribute('aria-label','出装参考顺序')
    m.order.forEach(({name,held},index)=>{
      const li=add(ol,'li')
      if(held)li.dataset.held='true'
      const mark=add(li,'span','xjNumber',held?'✓':String(index+1))
      mark.setAttribute('aria-hidden','true')
      if(held)add(li,'span','xjReader','已满足 ')
      add(li,'span','',name)
    })
  }
  function fill(body,m){
    body.replaceChildren()
    if(m.expired)add(body,'p','xjNotice','局面已变，旧修正已停用')
    section(body,m.alerts,'强化冲突')
    const start=m.phase==='start'
    section(body,start?[...m.cards,...m.gear]:m.gear,'构筑目标')
    if(start)route(body,m)
    // 已确认的冲突优先。失效组合的技能估算不和当前可用条件并列展示。
    section(body,m.conflict?m.limits:[...m.goals,...m.limits],'技能和数值目标')
    if(!start){
      const cards=m.phase==='dead'?m.cards.filter(c=>c.status!=='met'):m.cards
      route(body,m)
      section(body,cards,'强化目标')
      if(!m.conflict)section(body,m.references,'技能和属性试算')
    }
    if(m.side.length&&m.phase!=='dead'){
      const side=add(body,'p','xjSide')
      add(side,'span','xjLabel','可选搭配')
      add(side,'span','',m.side.join('、'))
    }
    if(!body.childElementCount)add(body,'p','xjNotice','构筑资料待核')
  }
  function render(target,input){
    const m=model(input)
    if(!m){
      if(target.firstChild)target.replaceChildren()
      views.delete(target)
      return null
    }
    let view=views.get(target)
    if(view?.fold.parentNode!==target){
      target.replaceChildren()
      const fold=add(target,'details','xpJourney')
      const toggle=add(fold,'summary')
      const title=add(toggle,'strong')
      const progress=add(toggle,'span','xjProgress')
      const body=add(fold,'div','xjBody')
      view={fold,title,progress,body}
      views.set(target,view)
    }
    // 仅在局面或流派变化时设置默认展开。轮询、买卖和状态刷新不改变玩家手动展开的选择。
    if(view.key!==m.key){
      view.fold.open=m.expand
      view.key=m.key
    }
    const signature=JSON.stringify(m)
    if(view.signature!==signature){
      view.fold.classList.toggle('xjConflict',m.conflict)
      view.fold.classList.toggle('xjOffer',m.hasOffer)
      view.title.textContent=m.title
      view.progress.replaceChildren()
      for(const p of m.progress)add(view.progress,'span','',p)
      fill(view.body,m)
      view.signature=signature
    }
    return view.fold
  }
  const api=Object.freeze({model,render})
  root.HexExperienceJourney=api
  if(typeof module!=='undefined')module.exports=api
})(globalThis)
