'use strict'
// 复盘只展示主控给出的快照。没有最终指定时不从装备、强化、历史事件或旧版本简介补推。
;((root)=>{
  const views=new WeakMap()
  const text=v=>typeof v==='string'?v.trim():''
  const list=v=>Array.isArray(v)?v:[]
  const strings=v=>list(v).map(text).filter(Boolean)
  const count=v=>Number.isSafeInteger(v)&&v>0?v:0
  const clock=v=>Number.isSafeInteger(v)&&v>=0?Math.floor(v/60)+':'+String(v%60).padStart(2,'0'):''
  function model(input){
    if(!input||typeof input!=='object'||Array.isArray(input)||!Object.keys(input).length)return null
    const ended=input.ended===true,interrupted=input.interrupted===true,revised=input.revised===true
    const version=text(input.version)||String(count(input.version)||'')
    const hero=text(input.hero),choice=text(input.choice)
    const show=text(input.show),showManual=!!show&&input.showManual===true
    const events=list(input.events).filter(e=>text(e?.text)).map(e=>({time:clock(e.at),text:text(e.text)}))
    // “结束”是阶段信息。结束前失联只知道当时指定，不能把快照时间写成对局时长。
    return {hero,version,choice,status:text(input.status),show,showManual,
      interrupted,phase:interrupted?(ended?'结束前读取中断':'读取中断'):ended?'对局结束':'对局快照',
      revised,label:revised?'复盘指定':ended&&!interrupted?'最终选择':'当时选择',time:clock(input.at),
      picked:strings(input.picked),inferred:strings(input.inferred),items:strings(input.items),
      itemsKnown:input.itemsKnown===true,details:strings(input.details),events,omitted:count(input.omitted)}
  }

  function add(parent,tag,css,value){
    const el=parent.ownerDocument.createElement(tag)
    if(css)el.className=css
    if(value)el.textContent=value
    parent.append(el)
    return el
  }
  function heading(parent,m){
    const head=add(parent,'div','xrHead')
    add(head,'strong','xrHero',m.hero||'英雄未知')
    add(head,'span','xrPhase',m.phase)
    add(head,'span','xrTime',m.time?'记录截至 '+m.time:'记录时间未知')
    if(m.version&&!m.events.length)add(head,'span','xrBook','库 '+m.version)
    const title=add(parent,'h2','xrTitle')
    add(title,'span','xrLabel',m.label)
    add(title,'span',m.choice?'xrChoice':'xrNone',m.choice||'未指定流派')
    if(m.status)add(parent,'p','xrStatus',m.status)
  }
  function facts(parent,m){
    const dl=add(parent,'dl','xrFacts')
    function row(label){
      const line=add(dl,'div')
      add(line,'dt','xrLabel',label)
      return add(line,'dd')
    }
    // 一件装备或一张强化尽量整体换行，避免在窄窗把名称的最后一个字挤到下一行。
    function names(parent,values){
      values.forEach((value,i)=>add(parent,'span','xrUnit',value+(i+1<values.length?'、':'')))
    }
    const city=row('城邦')
    add(city,'span',m.show?'':'xrUnknown',m.show||'未知')
    if(m.showManual)add(city,'span','xrMark xrManual','手动修正')
    const picked=row('已选强化')
    if(m.picked.length)names(picked,m.picked)
    else add(picked,'span','xrUnknown','暂无确认记录')
    if(m.inferred.length)names(add(row('推断待核'),'span','xrPending'),m.inferred)
    const items=row(m.revised?'复盘装备':'已读装备')
    if(m.items.length)names(items,m.items)
    else if(m.itemsKnown)add(items,'span','','未见装备')
    if(!m.itemsKnown)add(items,'span',m.items.length?'xrMark':'xrUnknown',m.items.length?'其余未知':'未知')
    if(m.details.length){
      const notes=add(parent,'ul','xrNotes')
      for(const note of m.details)add(notes,'li','',note)
    }
  }
  function timeline(ui,m){
    const more=m.omitted?'已省略更早的 '+m.omitted+' 条':''
    const version=m.version?'库 '+m.version:''
    if(!m.events.length){
      ui.fold=ui.summary=ui.list=null
      ui.foot.replaceChildren()
      if(more)add(ui.foot,'span','xrOmitted',more)
      return
    }
    if(!ui.fold){
      ui.foot.replaceChildren()
      ui.fold=add(ui.foot,'details','xrTrail')
      ui.summary=add(ui.fold,'summary')
      ui.list=add(ui.fold,'ol')
      ui.list.setAttribute('role','list')
    }
    ui.summary.replaceChildren()
    add(ui.summary,'span','xrCount','本局时间线 · '+m.events.length+' 条')
    if(more)add(ui.summary,'span','xrOmitted',more)
    if(version)add(ui.summary,'span','xrVersion',version)
    ui.list.replaceChildren()
    // 保存的顺序就是记录顺序。保留同一秒的多条事实，不重排或根据最终状态补写事件。
    for(const event of m.events){
      const li=add(ui.list,'li')
      add(li,'span','xrWhen',event.time||'时间未知')
      add(li,'span','xrEvent',event.text)
    }
  }
  function create(target,key){
    target.replaceChildren()
    const panel=add(target,'section','xpRecap')
    panel.setAttribute('aria-label','本局复盘摘要')
    return {key,panel,body:add(panel,'div','xrBody'),foot:add(panel,'div','xrFoot')}
  }
  function render(target,input){
    const m=model(input)
    if(!m){
      if(target.firstChild)target.replaceChildren()
      views.delete(target)
      return null
    }
    // 宿主在换局或切换存档时传 null。同局重绘保留原生折叠控件，不改变焦点和页面滚动位置。
    const key=JSON.stringify([m.hero,m.version])
    let ui=views.get(target)
    if(ui?.key!==key||ui.panel.parentNode!==target){
      ui=create(target,key)
      views.set(target,ui)
    }
    const {events,omitted,...content}=m
    const body=JSON.stringify([content,!!events.length]),trail=JSON.stringify([events,omitted])
    if(body!==ui.bodyKey){
      ui.panel.dataset.interrupted=String(m.interrupted)
      ui.body.replaceChildren()
      heading(ui.body,m)
      facts(ui.body,m)
      ui.bodyKey=body
    }
    if(trail!==ui.trailKey){
      timeline(ui,m)
      ui.trailKey=trail
    }
    return ui.panel
  }
  const api=Object.freeze({render,model})
  root.HexExperienceRecap=api
  if(typeof module!=='undefined')module.exports=api
})(globalThis)
