'use strict'
// 展示层只读取 HexBuildMatch.evaluate 的 flow 行，旧流派仍由原入口解释。
// 纯文本供主窗、选人和原有局内通道使用。只有 detail 产生 HTML。
;((root)=>{
  const text=v=>typeof v==='string'?v.trim():''
  const list=v=>Array.isArray(v)?v:[]
  const names=v=>list(v).map(text).filter(Boolean)
  const join=(...v)=>v.filter(Boolean).join(' · ')
  const html=v=>text(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
  const checks=r=>list(r.checks).filter(c=>c&&text(c.name))
  const states={met:'已满足',missing:'未满足',unknown:'待核对',conflict:'冲突'}
  const empty=()=>({title:'',status:'',detail:''})
  function evidence(r){
    const labels=root.HexBuildMatch?.labels
    return labels&&Object.hasOwn(labels,r.evidence)?text(labels[r.evidence]):'证据待核对'
  }
  function noCore(r){
    return Array.isArray(r.core)&&!r.core.length&&!list(r.alt).length&&!list(r.anyOf).length&&
      !checks(r).some(c=>c.kind==='card')
  }
  function requirements(r){
    // 每个附加任选组都要满足，不能用组内一张牌代替前面的必需牌。
    const core=names(r.core),alt=names(r.alt)
    const cards=core.length?['必需 '+core.join('、')+(alt.length?'（可替为'+alt.join('或')+'）':'')]:[]
    for(const group of list(r.anyOf)){
      if(names(group).length)cards.push('任选其一\n'+names(group).join(' 或 '))
    }
    const items=checks(r).filter(c=>c.kind==='item').map(c=>c.name)
    const gear=items.length?items:names(r.gear)
    return {cards:cards.join(' ＋ ')||(noCore(r)?'无需核心强化':'核心待核对'),
      gear:gear.length?'必需装备 '+gear.join('、'):''}
  }
  function signal(r){
    if(text(r.conflict))return join('条件冲突',text(r.conflict))
    // 保留手动核对项的原文，并用引号与事实状态分开。
    const manual=list(r.byState?.missing).find(c=>c.kind==='check'&&r.status==='缺 '+c.name)
    const status=manual?'未满足 · 「'+manual.name+'」':text(r.status)||'条件待核对'
    // 不从命中数、装备或冷却秒数反推能否成型。基础和试算允许同时有不同结论。
    return r.baseComplete===true&&r.complete===false?join('基础已满足',status):status
  }
  function secondLine(r){
    if(text(r.conflict))return text(r.risk)||text(r.summary)
    const pending=names(r.inferred)
    if(pending.length)return '推断待确认 · '+pending.join('、')
    const target=checks(r).find(c=>c.kind==='metric'&&c.state!=='met'&&text(c.detail))
    if(target&&target.detail!==r.status)return join(target.name,target.detail)
    if(r.theoretical==='met')return '仅理论达标 · 实战效果待核对'
    if(names(r.offered).length)return '本轮候选 · '+names(r.offered).join('、')
    const unknown=list(r.byState?.unknown)[0]
    if(unknown)return join('待核对','「'+text(unknown.name)+'」')
    if(target&&text(r.risk))return text(r.risk)
    return text(r.summary)||text(r.tip)
  }
  // 单行提示先保留缺口。超长自定义名称缩写，长条件整项退回主控汇总，避免截断数值或否定词。
  const width=s=>Array.from(s).reduce((n,c)=>n+(c<='~'?0.55:1),0)
  function compact(row,title,status,detail,battle){
    if(width(title)>(battle?10:22))title=Array.from(title).slice(0,battle?8:20).join('')+'…'
    if(width(status)>(battle?21:36)){
      const summary=text(row.summary)
      status=text(row.conflict)?'条件冲突':summary&&width(summary)<=21?summary:'请在主窗核对条件'
    }
    if(width(detail)>40)detail='完整条件见主窗'
    return {title,status,detail}
  }
  function brief(row,{scene='main',mode='smart'}={}){
    if(!row?.flow)return empty()
    const title=text(row.displayName)||text(row.name)||'未命名流派'
    if(scene==='start'){
      const req=requirements(row)
      return {title,status:req.cards,detail:req.gear||text(row.tip)}
    }
    const status=signal(row)
    // 自动战斗提示不带长说明。主动查看与复盘始终可见，极简模式不主动占据游戏画面。
    if(scene==='battle'||scene==='dead'){
      if(mode==='minimal')return empty()
      if(scene==='battle'){
        if(mode!=='always'&&row.complete===true&&!text(row.conflict))return empty()
        return compact(row,title,status,'',true)
      }
    }
    const detail=secondLine(row)
    if(scene==='dead'||scene==='inspect')return compact(row,title,status,detail,false)
    return {title,status,detail:scene==='review'?join(detail,evidence(row)):detail}
  }

  function fact(label,value,style=''){
    return value?'<div class="xpFact '+style+'"><span>'+html(label)+'</span><div>'+html(value)+'</div></div>':''
  }
  function condition(c,label){
    const state=Object.hasOwn(states,c.state)?c.state:'unknown'
    const note=c.detail&&c.detail!==c.name?'<small>'+html(c.detail)+'</small>':''
    const name=c.kind==='check'?'「'+c.name+'」':c.name
    return '<li class="xpCheck" data-state="'+state+'"><span>'+html(label)+'</span><div>'+html(name)+note+
      '</div><b>'+states[state]+'</b></li>'
  }
  function checklist(row){
    let cardIndex=0
    const coreCount=names(row.core).length
    const lines=checks(row).map(c=>{
      let label={item:'必需装备',check:'手动核对',value:'数值要求',conflict:'冲突强化',metric:'必需试算'}[c.kind]
      if(c.kind==='card'){
        label=cardIndex++>=coreCount?'另选其一':names(row.alt).length?'核心可替':'必需强化'
      }
      return condition(c,label||'条件')
    })
    return (noCore(row)?'<div class="xpNoCore">无需核心强化</div>':'')+
      (lines.length?'<ul class="xpList" aria-label="本局条件">'+lines.join('')+'</ul>':'')
  }
  function calculations(row){
    const content=list(row.metrics).filter(m=>m&&text(m.label)).map(m=>
      '<div class="xpMetric"><b>'+html(m.label)+'</b> '+html(m.text||'数值待核对')+
        (text(m.note)?'<small>'+html(m.note)+'</small>':'')+'</div>').join('')
    return content?'<details class="xpMore"><summary>试算依据</summary>'+content+'</details>':''
  }
  function references(row){
    const extra=fact('机制',text(row.mechanism))+fact('转型',text(row.pivot))+
      fact('出处',list(row.sources).map(s=>text(s?.title)).filter(Boolean).join('、'))
    return extra?'<details class="xpMore"><summary>机制与出处</summary>'+extra+'</details>':''
  }
  function actions(row,options){
    if(!text(row.id))return ''
    // 事件仍由原主窗处理。兼容预选的 id 与跨版本收藏的 uid 可能不同。
    const button=(action,label,attrs='')=>'<button type="button" class="smallBtn'+(action==='setPath'?' accent':'')+
      '" data-a="'+action+'" data-v="'+html(row.id)+'"'+attrs+'>'+label+'</button>'
    const following=options.active&&options.manual
    const favorite=options.favorite??row.favorite
    const entry=button('setPath',following?'正在关注':'关注本局',following?' disabled':'')
    const star=button('buildStar',favorite?'已收藏':'收藏',' aria-pressed="'+!!favorite+'"')
    const track=button('buildTrack','核对条件')
    const probability=noCore(row)?'':button('buildProbability','算概率')
    return '<div class="xpActions">'+entry+star+track+probability+button('buildCopy','复制')+'</div>'
  }
  function detail(row,options={}){
    if(!row?.flow)return ''
    const {active,manual,open}=options
    const readOnly=options.readOnly||row.evidence==='review'||row.evidence==='invalid'
    const title=text(row.displayName)||text(row.name)||'未命名流派'
    const tone=text(row.conflict)?'conflict':row.complete===true?'met':
      row.theoretical==='missing'||list(row.byState?.missing).length?'missing':'unknown'
    const role=readOnly?'只读':active?(manual?'关注中':'自动匹配'):''
    const offered=names(row.offered),pending=names(row.inferred)
    const links=fact('本轮候选',offered.join('、'),'xpOffer')+fact('推断待确认',pending.join('、'),'xpPending')
    const guide=fact('可选搭配',names(row.side).join('、'))+fact('潜在冲突',names(row.conflicts).join('、'),'xpRisk')+
      fact('参考出装',names(row.order).join(' → '))+fact('参考备选',names(row.swap).join('、'))
    return '<details class="pathItem xpPath'+(active?' tracking':'')+'" name="paths"'+(open?' open':'')+'>'+
      '<summary><span class="xpHead"><strong>'+html(title)+'</strong><span>'+html(join(text(row.hero),role))+'</span></span>'+
      '<span class="xpSignal" data-state="'+tone+'">'+html(signal(row))+'</span></summary>'+
      '<div class="xpBody"><div class="xpMeta"><span>资料 · '+html(evidence(row))+'</span><span>'+html(row.summary)+'</span></div>'+
      (readOnly?'':actions(row,options))+links+checklist(row)+
      (row.theoretical==='met'?'<p class="xpLimit">理论值仅对应本次输入，实战效果待核对。</p>':'')+
      (text(row.tip)?'<p class="xpTip">'+html(row.tip)+'</p>':'')+guide+
      fact('留意',text(row.risk),'xpRisk')+calculations(row)+references(row)+'</div></details>'
  }
  const api=Object.freeze({detail,brief})
  root.HexExperience=api
  if(typeof module!=='undefined')module.exports=api
})(globalThis)
