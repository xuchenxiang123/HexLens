'use strict'
// 局外共用预览。输入应来自 HexAgentDraft.preview()，本模块不解析攻略、持有编辑器或发起保存。
;((root)=>{
  const node=typeof module!=='undefined'
  const match=node?require('./build-match.js'):root.HexBuildMatch
  const calc=node?require('./build-calculations.js'):root.HexCalculations
  const fields={hero:'英雄',name:'名称',summary:'简介',mechanism:'机制',core:'核心声明',alt:'可替强化',
    anyOf:'附加任选',side:'可选搭配',conflicts:'潜在冲突',gear:'必需装备',gearChoices:'可替装备',
    swap:'参考备选',order:'参考顺序',skill:'加点',slots:'技能槽',need:'手动核对',conditions:'数值条件',
    calculators:'试算',play:'玩法',risk:'风险',pivot:'转型',aliases:'别名',tags:'标签',sources:'来源'}
  const join=values=>values.filter(Boolean).join(' · ')
  const many=v=>Array.isArray(v)?v:[]
  const names=a=>many(a).join('、')
  const time=seconds=>Number.isFinite(seconds)?seconds+' 秒':''
  function requirement(c){
    return join([c.label+(c.op==='atMost'?' ≤ ':' ≥ ')+c.target,c.integer?'整数':'',
      c.max===undefined?'':'输入上限 '+c.max])
  }
  function metric(c,detail=false){
    const goal={mutual:'双向返还',continuous:'连续覆盖',maxTime:'≤ '+time(c.seconds)}
    const name=Object.hasOwn(calc.registry,c.kind)?calc.registry[c.kind]:'未识别试算'
    return join([c.slot,name,c.goal?goal[c.goal]:detail?'仅参考':''])
  }
  function value(field,v){
    if(typeof v==='string')return v
    const values=many(v)
    if(field==='anyOf')return values.map(g=>'（'+g.join(' 或 ')+'）').join(' ＋ ')
    if(field==='conditions')return values.map(requirement).join('\n')
    if(field==='calculators')return values.map(c=>metric(c,true)).join('\n')
    if(field==='gearChoices')return values.map(g=>g.item+' 可替为 '+g.any.join(' 或 ')).join('\n')
    if(field==='order')return values.join(' → ')
    if(field==='sources')return values.map(s=>join([s.title,s.url,s.date,s.checked&&'核对 '+s.checked,s.note])).join('\n')
    return names(values)
  }
  function conditions(r){
    const lines=[]
    function add(label,text){if(text)lines.push([label,text])}
    if(r.alt.length)add('核心可替',[...r.core,...r.alt].join(' 或 '))
    else add('必需强化',names(r.core))
    if(!r.core.length&&!r.anyOf.length)add('强化','无需核心强化')
    for(const [i,g] of r.anyOf.entries())add(r.anyOf.length===1?'另选其一':'第 '+(i+1)+' 组选一',g.join(' 或 '))
    for(const n of r.gear){
      const options=r.gearChoices.find(g=>g.item===n)
      add('必需装备',options?[n,...options.any].join(' 或 '):n)
    }
    for(const item of r.need)add('手动核对',item)
    for(const c of r.conditions)add('数值条件',requirement(c))
    for(const c of r.calculators)add(c.goal?'必需试算':'参考试算',metric(c))
    for(const field of ['side','conflicts','order','swap'])add(fields[field],value(field,r[field]))
    return lines
  }
  function notes({source:s,unknown,disputes}){
    const kind={video:'视频笔记',guide:'攻略笔记',idea:'个人想法'}
    const interval=[time(s.start),time(s.end)].filter(Boolean).join(' 至 ')
    return [['资料',join([kind[s.kind],s.title,s.author])],['时间点',interval],['原始链接',s.url],
      ['来源补丁',s.patch||'未注明'],['发布日期',s.date||'未知'],['核对日期',s.checked||'未记录'],
      ['原主张',s.claim],['反例',s.counter],['个人笔记',s.note],
      ...many(disputes).map(t=>['待验证',t]),...many(unknown).map(t=>['未识别',t])].filter(([,v])=>v)
  }
  function model(shown,{legacy}={}){
    if(shown?.row?.status!=='custom'||!shown.notes?.source||!Array.isArray(shown.changes))
      throw Error('请先在个人编辑器中预览草稿。')
    // 同一份规则会把必须双向返还的组合收窄为实际必需卡。下方差异仍忠实呈现玩家原始声明。
    const r=match.effective(shown.row)
    const changes=shown.changes.map(({field,before,after})=>[fields[field]||'其他',value(field,before),value(field,after)])
    const old=legacy&&!legacy.flow&&(!legacy.hero||legacy.hero===r.hero)?[
      ['0.8 流派',legacy.name],['核心任选',names(legacy.core)],['装备示例',names(legacy.gear)]
    ].filter(([,v])=>v):[]
    return {title:r.name,hero:r.hero,patch:r.patch,version:shown.version,compare:!!shown.compareUid,
      summary:r.summary,conditions:conditions(r),changes,notes:notes(shown.notes),legacy:old,
      alerts:[...many(shown.warnings),...(r.ignored?.length?['实际条件不接受这些替代强化 · '+names(r.ignored)]:[])]}
  }
  function render(container,shown,options){
    // 只接收一个专用的空槽，确认控件由外部编辑器持有。无效的下一次预览不能留下上一版内容。
    container.replaceChildren()
    const m=model(shown,options)
    const doc=container.ownerDocument
    function add(parent,tag,text,css){
      const el=doc.createElement(tag)
      if(css)el.className=css
      if(text!==undefined)el.textContent=text
      parent.append(el)
      return el
    }
    const panel=doc.createElement('section')
    panel.className='xpDraft'
    panel.setAttribute('aria-label','个人草稿预览')
    function group(title,open=false){
      const section=add(panel,'details')
      add(section,'summary',title)
      section.open=open
      return section
    }
    function lines(parent,rows){
      const dl=add(parent,'dl')
      for(const [label,text] of rows){
        add(dl,'dt',label)
        add(dl,'dd',text)
      }
    }
    const head=add(panel,'header')
    add(head,'span','个人草稿 · 尚未另存')
    add(head,'span',join([m.hero,'客户端 '+m.patch]))
    add(head,'h3',m.title)
    add(head,'p',m.summary)
    lines(panel,m.conditions)
    if(m.alerts.length){
      const alerts=add(panel,'ul',undefined,'xpDraftAlerts')
      for(const note of m.alerts)add(alerts,'li',note)
    }
    if(m.legacy.length)lines(group('对照旧档 · 保留原解释'),m.legacy)
    const changes=group((m.compare?'与原流派的差异':'草稿字段')+' · '+m.changes.length)
    for(const [label,before,after] of m.changes){
      const part=add(changes,'div',undefined,'xpDraftChange')
      add(part,'b',label)
      if(m.compare)add(part,'p','原有　'+(before||'未填写'),'xpWas')
      add(part,'p',(m.compare?'草稿　':'')+(after||'已移除'),'xpNow')
    }
    if(!m.changes.length)add(changes,'p','可编辑字段无变化。')
    lines(group('出处与待核笔记 · 未验证'),m.notes)
    add(panel,'footer','数据包 '+m.version+' · 个人记录不替换内置流派或本局。')
    container.append(panel)
    return panel
  }
  const api=Object.freeze({model,render})
  root.HexExperienceDraft=api
  if(node)module.exports=api
})(globalThis)
