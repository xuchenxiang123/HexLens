'use strict'
// 跟局选择只消费宿主已经筛好、排好序的行。选择和取消继续走主窗的按钮委派。
;((root)=>{
  const views=new WeakMap()
  const text=v=>typeof v==='string'?v.trim():''
  const list=v=>Array.isArray(v)?v:[]
  const join=(...parts)=>parts.filter(Boolean).join(' · ')
  const scope='仅适用于 26.24 常规海斗'
  const labels={theory:'机制理论',community:'社区案例',single:'单一案例',verified:'本版已验证',custom:'个人流派'}
  const term=(label,value,state='plain')=>({label,value,state})
  const state=c=>['met','missing','conflict'].includes(c.state)?c.state:'unknown'

  function requirements(r,checks){
    const groups=[]
    const cards=checks.filter(c=>c.kind==='card')
    if(!cards.length){
      const none=Array.isArray(r.core)&&!r.core.length&&!list(r.alt).length&&!list(r.anyOf).length
      groups.push(term('',none?'无需核心强化':'强化待核',none?'plain':'unknown'))
    }
    // 一项任选组只占一个条件。命中成员、可替关系和推断由对应求值行给出。
    for(const [i,c] of cards.entries()){
      const core=list(r.core),alt=list(r.alt),extra=list(r.anyOf)[i-core.length]
      const s=state(c),name=text(c.name),detail=text(c.detail)
      const key=extra?(i&&s!=='met'?'另选其一':'任选其一'):alt.length?'核心可替':'必需强化'
      const members=extra||[core[i],...alt]
      const guess=list(r.inferred).find(n=>members.includes(n))
      const hit=detail&&detail!==name?name+'（已选 '+detail+'）':'已选 '+name
      const value=s==='met'?hit:s==='unknown'?(guess?'推断待核 '+guess:'待核 '+name):
        (list(r.offered).includes(name)?'候选未选 ':extra?'':'缺 ')+name
      groups.push(term(key,value,s))
    }
    const items=checks.filter(c=>c.kind==='item')
    if(!items.length){
      const none=Array.isArray(r.gear)&&!r.gear.length
      groups.push(term('',none?'无必需装备':'装备待核',none?'plain':'unknown'))
    }
    let label='必需装备'
    for(const s of ['missing','unknown','met']){
      const group=items.filter(c=>state(c)===s)
      // 已购的升级件或替代件是命中依据，不改写流派目标。
      const names=group.filter(c=>s!=='met'||!text(c.detail)||c.detail===c.name).map(c=>text(c.name))
      if(names.length){
        groups.push(term(label,({met:'已购 ',missing:'缺 ',unknown:'待核 '})[s]+names.join('、'),s))
        label=''
      }
      if(s==='met')for(const c of group){
        const item=text(c.detail)
        if(item&&item!==c.name){
          groups.push(term(label,text(c.name)+'（已购 '+item+'）',s))
          label=''
        }
      }
    }
    return groups
  }

  function conditions(r,checks){
    const conflict=checks.find(c=>c.kind==='conflict')
    if(text(r.conflict)||conflict){
      const certain=!!text(r.conflict)||state(conflict)==='conflict'
      return [term(certain?'冲突':'冲突待核',text(r.conflict)||text(conflict.name),certain?'conflict':'unknown')]
    }
    const facts=[]
    if(r.expired)facts.push(term('','旧修正已停用','unknown'))
    for(const c of checks){
      if(c.kind!=='metric'&&c.kind!=='value')continue
      const metric=c.kind==='metric'&&list(r.metrics).find(m=>m?.goal?.name===c.name)
      const s=metric?.estimate?'unknown':state(c)
      const label=text(c.name)
      const value=s==='unknown'?'待核':s==='met'?(metric?'理论达标':'已满足'):text(c.detail)||'未达'
      facts.push(term(label,value,s))
    }
    const tests=checks.filter(c=>c.kind==='check')
    if(tests.length){
      const s=tests.some(c=>c.state==='missing')?'missing':tests.some(c=>c.state!=='met')?'unknown':'met'
      facts.push(term('',({met:'实战条件已核实',missing:'实战条件未满足',unknown:'实战待核'})[s],s))
    }
    if(r.baseComplete===true&&!r.complete&&facts.length)facts.unshift(term('','基础已满足','met'))
    return facts
  }

  function option(r,activeId,confirm){
    const checks=list(r.checks).filter(c=>text(c?.name))
    const active=r.id===activeId
    const evidence=Object.hasOwn(labels,r.evidence)?labels[r.evidence]:'依据待核'
    const risk=text(r.risk),pivot=text(r.pivot)
    // 整句展示，避免将警示或否定截成相反意思。长风险有更简短的退路时优先给退路。
    const fallback=pivot&&(!risk||risk.length>44&&pivot.length<risk.length)
    const trade=fallback?term('退路',pivot):term('风险',risk||'资料待核')
    return {id:r.id,name:text(r.displayName)||text(r.name)||'未命名流派',active,evidence,tip:text(r.tip),trade,
      requirements:requirements(r,checks),conditions:conditions(r,checks),
      action:active?'':confirm?'journeyChoose':'setPath',label:active?'已选':confirm?'确认选用':activeId?'改选':'选用'}
  }
  function model(input){
    if(!input)return null
    const hero=text(input.hero),activeId=text(input.activeId),confirm=input.confirm===true
    const version=Number.isSafeInteger(input.version)?String(input.version):text(input.version)
    // 空字符串专供取消。适用性、英雄、版本及新旧局的校验由宿主完成。
    const rows=list(input.rows).filter(r=>text(r?.id)).map(r=>option(r,activeId,confirm))
    const current=rows.find(o=>o.active)
    return {hero,version,activeId,confirm,rows,scope:confirm?scope:'',
      current:current?.name||'',unavailable:!!activeId&&!current}
  }

  function add(parent,tag,css,content){
    const el=parent.ownerDocument.createElement(tag)
    if(css)el.className=css
    if(content)el.textContent=content
    parent.append(el)
    return el
  }
  function button(node,action,value,label){
    node.type='button'
    node.dataset.a=action
    node.dataset.v=value
    node.setAttribute('aria-label',label)
  }
  function header(ui,m){
    const {bar}=ui
    bar.replaceChildren()
    const meta=add(bar,'div','xcMeta')
    add(meta,'strong','',m.hero||'本局')
    if(m.current)add(meta,'span','xcCurrent','当前 · '+m.current)
    else if(m.unavailable)add(meta,'span','xcUnavailable','已选流派暂不可用')
    else add(meta,'span','xcCount',m.rows.length+' 条流派')
    if(m.version)add(meta,'span','xcVersion','库 '+m.version)
    if(m.activeId){
      ui.cancel=add(meta,'button','xcCancel','取消选择')
      button(ui.cancel,'setPath','','取消本局流派选择')
    }else ui.cancel=null
    if(m.scope)add(bar,'p','xcScope',m.scope)
  }
  function facts(parent,group,cls){
    if(!group.length)return
    const box=add(parent,'span',cls)
    for(const fact of group){
      const part=add(box,'span','xcFact')
      part.dataset.state=fact.state
      if(fact.label)add(part,'span','xcKey',fact.label)
      add(part,'span','',fact.value)
    }
  }
  function paint(li,r,rule){
    const prev=li.firstElementChild
    const tag=r.active?'div':'button'
    if(prev?.localName!==tag)li.replaceChildren()
    const node=li.firstElementChild||add(li,tag,'xcEntry')
    if(r.active){
      node.setAttribute('aria-current','true')
      node.setAttribute('role','group')
      node.setAttribute('aria-label','当前流派 '+r.name)
    }else{
      button(node,r.action,r.id,join(r.label+' '+r.name,r.evidence,rule))
      node.setAttribute('aria-description',join(r.tip,...[...r.requirements,...r.conditions,r.trade].map(t=>join(t.label,t.value))))
    }
    node.replaceChildren()
    const head=add(node,'span','xcTitle')
    add(head,'strong','',r.name)
    add(head,'span','xcEvidence',r.evidence)
    add(head,'span','xcSelect',r.label)
    if(r.tip)add(node,'span','xcTip',r.tip)
    facts(node,[...r.requirements,...r.conditions],'xcTerms')
    const risk=add(node,'span','xcTrade')
    add(risk,'span','xcKey',r.trade.label)
    add(risk,'span','',r.trade.value)
    return node
  }
  function create(target,key){
    target.replaceChildren()
    const panel=add(target,'section','xpChoice')
    panel.setAttribute('aria-label','本局流派')
    panel.tabIndex=-1
    const bar=add(panel,'div','xcBar')
    const routes=add(panel,'ul','xcRoutes')
    const empty=add(panel,'p','xcEmpty','暂无可选流派，继续记录本局。')
    return {panel,bar,routes,empty,key,entries:new Map()}
  }
  function render(target,input){
    const m=model(input)
    if(!m){
      if(target.firstChild)target.replaceChildren()
      views.delete(target)
      return null
    }
    const doc=target.ownerDocument,focus=doc.activeElement
    const focused=doc.hasFocus()&&target.contains(focus)
    let ui=views.get(target)
    const key=JSON.stringify([m.hero,m.version,m.confirm])
    if(ui?.key!==key||ui.panel.parentNode!==target){
      ui=create(target,key)
      views.set(target,ui)
    }
    const meta=JSON.stringify([m.activeId,m.current,m.rows.length])
    if(meta!==ui.meta){
      header(ui,m)
      ui.empty.hidden=!!m.rows.length
      ui.meta=meta
    }
    // 保持宿主顺序，不用装备重排。相同行保留按钮和焦点，不反复朗读没有变化的条件。
    const next=new Map()
    for(const [i,row] of m.rows.entries()){
      const entry=ui.entries.get(row.id)||{li:add(ui.routes,'li')}
      const signature=JSON.stringify(row)
      if(entry.signature!==signature){
        paint(entry.li,row,m.scope)
        entry.signature=signature
      }
      if(ui.routes.children[i]!==entry.li)ui.routes.insertBefore(entry.li,ui.routes.children[i])
      next.set(row.id,entry)
    }
    for(const [id,item] of ui.entries)if(!next.has(id))item.li.remove()
    ui.entries=next
    // 只有原焦点确实消失才接续。同一行移动后恢复原按钮，已失效时停在非操作区，
    // 避免下一次回车落到别的流派。窗口失焦、打开和关闭均交给宿主。
    if(focused&&doc.activeElement!==focus){
      const nextFocus=ui.panel.contains(focus)?focus:ui.panel
      nextFocus.focus({preventScroll:true})
    }
    return ui.panel
  }
  const api=Object.freeze({model,render})
  root.HexExperienceChoice=api
  if(typeof module!=='undefined')module.exports=api
})(globalThis)
