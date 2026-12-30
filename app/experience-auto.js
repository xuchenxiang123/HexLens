'use strict'
// 只显示主控已裁定的本局事实。页面不读取屏幕、推断候选结果、改写流派或保存复盘。
;((root)=>{
  const phases={idle:'待机',select:'选人',start:'开局',battle:'战斗',dead:'阵亡',ended:'结束',stale:'待恢复'}
  const labels={known:'已知',pending:'待核',unknown:'未知',manual:'玩家标注'}
  const cityLabels={watching:'城邦识别中',read:'城邦已读',manual:'城邦已修正',unknown:'城邦未读到',paused:'城邦识别暂停'}
  const pickLabels={watching:'选卡跟随中',checking:'选卡线索待核',paused:'选卡跟随暂停',unknown:'选卡未读到'}
  const panes=new WeakMap()
  const text=v=>typeof v==='string'?v.trim():''
  const value=v=>Number.isFinite(v)?String(v):text(v)
  function fact(entry){
    const label=text(entry?.label)
    if(!label)return null
    const raw=value(entry.value)
    const state=typeof entry.state==='string'&&Object.hasOwn(labels,entry.state)&&(raw||entry.state==='pending')?entry.state:'unknown'
    // 缺少可靠信号时不回显缓存中的上次读数。推断和玩家纠正分别保留来源。
    return {label,state,value:state==='unknown'?'':raw,source:text(entry.source)||'来源未注明'}
  }
  // 进度只解释宿主明确给出的字段。选卡线索、城邦候选和卡位数都不构成结果。
  function progress(phase,raw,show){
    if(!raw||!['start','battle','dead'].includes(phase))return
    let city=typeof raw.city==='string'&&Object.hasOwn(cityLabels,raw.city)?raw.city:''
    const picks=typeof raw.picks==='string'&&Object.hasOwn(pickLabels,raw.picks)?raw.picks:''
    if(!show&&(city==='read'||city==='manual'))city='unknown'
    if(city||picks)return {city,picks}
  }
  function model(input){
    if(!input)return null
    const phase=typeof input.phase==='string'&&Object.hasOwn(phases,input.phase)?input.phase:'stale'
    const inactive=phase==='idle'||phase==='stale'
    const hero=inactive?'':text(input.hero)
    const waiting=phase==='select'&&!hero
    const current=!inactive&&!waiting
    const path=current?text(input.path):''
    const show=current?text(input.show):''
    const automation=progress(phase,input.automation,show)
    const facts=current&&Array.isArray(input.facts)?input.facts.map(fact).filter(Boolean):[]
    const count=facts.filter(f=>f.state==='pending'||f.state==='unknown').length
    const leftover=!current&&(text(input.hero)||text(input.path)||text(input.show)||input.facts?.length)
    const summary=phase==='stale'?'信号中断，等待读取恢复':waiting?'正在识别本人英雄':
      (!leftover&&text(input.summary))||(phase==='idle'?'等待进入选人':phase==='ended'?'本局已结束':'等待本局信息')
    return {phase,hero,path,show,summary,warning:leftover?'':text(input.warning),facts,count,...(automation?{automation}:{}),
      canChoose:!!hero&&phase!=='ended'&&input.canChoose!==false,canInspect:phase!=='idle'&&phase!=='ended'}
  }
  function create(target){
    const doc=target.ownerDocument
    function add(parent,tag,css,content){
      const node=doc.createElement(tag)
      if(css)node.className=css
      if(content)node.textContent=content
      parent.append(node)
      return node
    }
    function button(parent,action,label,title){
      const b=add(parent,'button','',label)
      b.type='button'
      b.dataset.a=action
      b.dataset.v=''
      b.setAttribute('aria-label',title)
      return b
    }
    const panel=doc.createElement('section')
    panel.className='xpAuto'
    panel.setAttribute('aria-label','自动跟随')
    const head=add(panel,'div','xpAutoHead')
    const phase=add(head,'span','xpAutoPhase')
    const identity=add(head,'div','xpAutoName')
    const hero=add(identity,'strong')
    const path=add(identity,'span')
    const choose=button(head,'paths','选流派','选流派')
    const stop=button(head,'autoStop','停止','停止自动跟随')
    const summary=add(panel,'p','xpAutoStatus')
    summary.setAttribute('role','status')
    summary.setAttribute('aria-atomic','true')
    const warning=add(panel,'p','xpAutoWarning')
    const fold=add(panel,'details')
    const toggle=add(fold,'summary')
    const show=add(toggle,'span','xpAutoShow')
    const picks=add(toggle,'span','xpAutoPicks')
    const count=add(toggle,'span','xpAutoCount')
    const rows=add(fold,'dl')
    const inspect=button(fold,'autoInspect','来源与纠错（可选）','来源与纠错（可选）')
    target.replaceChildren(panel)
    return {panel,phase,hero,path,choose,stop,summary,warning,fold,toggle,show,picks,count,rows,inspect,add}
  }
  function put(node,content){
    if(node.textContent!==content)node.textContent=content
  }
  function hide(node,hidden){
    if(node.hidden!==hidden)node.hidden=hidden
  }
  function renderProgress(ui,m){
    const {city='',picks=''}=m.automation||{}
    ui.toggle.classList.toggle('xpAutoProgress',!!m.automation)
    const attrs=ui.toggle.dataset
    if(attrs.city!==city)attrs.city=city
    if(attrs.picks!==picks)attrs.picks=picks
    const named=m.show?'城邦 · '+m.show:''
    if(!m.automation){
      // 旧模型仍显示原来源入口，不把未知事实的条数当成构筑缺口数。
      put(ui.show,named||'查看来源')
      put(ui.picks,'')
      put(ui.count,m.count?'含未确定项':named?'查看来源':'')
      return
    }
    const paused=city==='paused'&&picks==='paused'
    const name=city==='read'||city==='manual'?' · '+m.show:''
    put(ui.show,paused?'城邦与选卡识别暂停':city?cityLabels[city]+name:named)
    // 漏读也可能进入核对，只有来源栏确有待核推断时才写「推断」。
    const inferred=picks==='checking'&&m.facts.some(f=>f.label==='推断'&&f.state==='pending'&&f.value)
    put(ui.picks,paused?'':inferred?'选卡推断待核':pickLabels[picks]||'')
    put(ui.count,'来源 · 可纠错')
  }
  function render(target,input){
    const m=model(input)
    if(!m){
      // 撤销后由宿主清空。即使后续复用同一容器也不恢复上一次的展开状态。
      if(target.firstChild)target.replaceChildren()
      panes.delete(target)
      return null
    }
    let ui=panes.get(target)
    if(ui?.panel.parentNode!==target){ui=create(target);panes.set(target,ui)}
    const doc=target.ownerDocument,focus=doc.activeElement
    const {panel,fold}=ui,old=panel.dataset.phase
    const transition=old!==m.phase||ui.hero.textContent!==m.hero
    const details=!!(m.facts.length||m.show||m.path||m.canInspect)
    if(transition)fold.open=m.phase==='dead'&&details
    if(old!==m.phase)panel.dataset.phase=m.phase
    const recap=m.phase==='ended'&&input.recap===true
    panel.classList.toggle('xpAutoRecap',recap)
    put(ui.phase,recap?'等待下局':phases[m.phase])
    put(ui.hero,m.hero)
    put(ui.path,m.path)
    put(ui.summary,recap?'':m.summary)
    put(ui.warning,m.warning)
    put(ui.choose,m.path?'改选':input.compare?'玩法详情':'选流派')
    const label=m.path?'改选流派':input.compare?'比较玩法与风险，选择流派':'选流派'
    if(ui.choose.getAttribute('aria-label')!==label)ui.choose.setAttribute('aria-label',label)
    hide(ui.choose,!m.canChoose)
    hide(ui.inspect,!m.canInspect)
    hide(fold,!details)
    renderProgress(ui,m)
    const signature=JSON.stringify(m.facts)
    // 正常轮询不替换按钮、展开控件或未变的事实节点，避免键盘失焦和重复播报。
    if(ui.signature!==signature){
      ui.rows.replaceChildren()
      for(const f of m.facts){
        const line=ui.add(ui.rows,'div')
        line.dataset.state=f.state
        ui.add(line,'dt','',f.label)
        const dd=ui.add(line,'dd')
        ui.add(dd,'b','',labels[f.state])
        if(f.value)ui.add(dd,'span','',f.value)
        ui.add(dd,'small','',f.source)
      }
      ui.signature=signature
    }
    if(transition)ui.rows.scrollTop=0
    // 只接续因状态切换被收起的控件焦点。失焦时不拉回主窗或主动弹窗。
    if(doc.hasFocus()&&((focus===ui.inspect&&(!fold.open||!m.canInspect))||
      (ui.rows.contains(focus)&&(!fold.open||!m.facts.length))||
      (focus===ui.toggle&&!details)||(focus===ui.choose&&!m.canChoose))){
      const next=details?ui.toggle:ui.stop
      next.focus({preventScroll:true})
    }
    return panel
  }
  const api=Object.freeze({render,model})
  root.HexExperienceAuto=api
  if(typeof module!=='undefined')module.exports=api
})(globalThis)
