'use strict'
;(()=>{
const D=HEX_DATA, M=Match, E=Engine, host=window.lens
const $=id=>document.getElementById(id)
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const rate=x=>Number.isFinite(x)?x.toFixed(1)+'%':'—'
const score=x=>Number.isFinite(x)?x.toFixed(1):'—'
const delta=x=>Number.isFinite(x)?(x>0?'+':'')+score(x):'—'
const count=x=>x>=10000?(x/10000).toFixed(1)+' 万':Number(x).toLocaleString('zh')
const clock=x=>Number.isFinite(x)?Math.floor(x/60)+':'+String(x%60).padStart(2,'0'):''
const bands={all:'全体',low:'娱乐',mid:'中分',high:'前 5%'}
const rarity={silver:'白银',gold:'黄金',prismatic:'棱彩'}
const pages={cards:'选卡',gear:'出装',team:'阵容',review:'复盘',ai:'AI 分析'}
const grades={S:'极强',A:'强势',B:'良好',C:'偏弱',D:'较弱'}
const lines={
 logo:'M12 1 22 7V17L12 23 2 17V7ZM5 14 12 5l7 9M8 11l4 7 4-7M12 18v4',
 cards:'m4 7 5-2 4 13-5 2zM12 4l8 1-2 14-3-.4M15 8l1 .2',
 gear:'M3 3l5 1 10 10-4 4L4 8ZM12 20l8-8m-4 4 5 5M5 19l4-4M15 9l5-5M3 17l4 4',
 team:'M6 3h5v5H6zM14 4h4v4h-4zM3 15h5v5H3zM15 14h6v6h-6zM8 8l-2 7m5-8 5 7m-8 3h7',
 ten:'M3 5h18M3 12h18M3 19h18M7 3v18m10-18v18',
 review:'M4 5h16v15H4zM8 3v4m8-4v4M4 10h16M8 15l3 2 5-4',
 undo:'m9 5-5 5 5 5M4 10h10a6 6 0 0 1 0 12h-2',
 lens:'M17 17l5 5M19 10.5a8.5 8.5 0 1 1-17 0 8.5 8.5 0 1 1 17 0M6 12l3-3 3 3 3-4',
 prism:'m12 2 4 6-4 7-4-7zM12 15v7M2 7l5 3 2 6-5-4zM22 7l-5 3-2 6 5-4zM4 17l8 4 8-4',
 ai:'M10 3c.5 6 2 8 8 9-6 1-7.5 3-8 9-1-6-2-8-8-9 6-1 7-3 8-9ZM19 2v6m-3-3h6',
 settings:'M4 6h6m4 0h6M4 12h11m4 0h1M4 18h2m4 0h10M10 4h4v4h-4zM15 10h4v4h-4zM6 16h4v4H6z',
 min:'M5 12h14',close:'M6 6l12 12M6 18 18 6',compact:'M4 10h16M4 14h16',pin:'M8 3h8l-1 6 3 4v1H6v-1l3-4zM12 14v7',
 down:'m6 9 6 6 6-6',right:'m9 6 6 6-6 6',plus:'M5 12h14m-7-7v14',edit:'m4 16 12-12 4 4-12 12H4zM14 6l4 4',
 scan:'M8 4H4v4m12-4h4v4M4 16v4h4m8 0h4v-4M3 12h18',
 save:'M6 3h12v18l-6-4-6 4z',history:'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v6l4 2',
 info:'M12 3a9 9 0 1 1-9 9 9 9 0 0 1 9-9ZM12 11v6m0-10v.5',
 avatar:'M5 18 19 4l-4 8-10 6Zm-2-5 7-9m3 16 8-10M3 21l3-4',
 fist:'M6 14V6a2 2 0 0 1 4 0v4-6a2 2 0 0 1 4 0v6-4a2 2 0 0 1 4 0v5-2a2 2 0 0 1 4 0v5l-4 6H9L2 12q1-3 4 0m4-1h6l-2 4m-5 5v2m9-2v2',
 shield:'M12 2 3 6v5q0 7 9 11 9-4 9-11V6ZM12 6v12M7 10l5 4 5-4',
 aim:'M12 4a8 8 0 1 1-8 8 8 8 0 0 1 8-8ZM12 1v6m0 10v6M1 12h6m10 0h6m-11 0h.1',
 bolt:'M14 2 4 14h7l-1 8 10-13h-7z',
 heart:'M12 21 3 12C-1 5 7 1 12 7 17 1 25 5 21 12ZM5 12h4l2-3 2 6 2-3h4',
 spark:'M12 3 14 9 21 12 14 15 12 21 10 15 3 12 10 9Z',
 check:'m4 12 5 5L20 6',lock:'M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0v3'
}
const icon=n=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${lines[n]||lines.spark}"/></svg>`
const btn=(action,txt,cls='',val='',title='',disabled=false)=>`<button data-a="${action}" class="${cls}" data-v="${esc(val)}" ${title?'title="'+esc(title)+'" aria-label="'+esc(title)+'"':''} ${disabled?'disabled':''}>${txt}</button>`
const ib=(action,id,title,cls='',val='')=>btn(action,icon(id),'icon '+cls,val,title)
const block=(label,tools='')=>`<div class="block"><h3>${label}</h3>${tools}</div>`
const note=text=>`<p class="note">${text}</p>`
const message=text=>`<div class="empty">${text}</div>`
const modal=$('dialog')
let s=M.demo(),tab='cards',res,cfg={},flags={failed:[],top:true,alpha:1},active=null
let live=false,online=false,readBusy=false,scanBusy=false,epoch=0,lastError='',lastRead=0,toastTimer
let recent=false,configId,provider='deepseek',models={},prompt='',answer='',waiting=false,requestId=0,questionAt='',aiSnapshot=''
const fallback={deepseek:{name:'DeepSeek',model:'deepseek-flash'},openai:{name:'OpenAI · GPT',model:'gpt-5.4-mini'},gemini:{name:'Google · Gemini',model:'gemini-3.5-flash-lite'},ollama:{name:'Ollama · 本机',model:'qwen3:8b',local:true}}
let history=[],autoOn=false,ticket=0,watching=false,autoCandidates=false,watchNote='',inferredSave=null
let savedEntry=null,cleanState=matchKey(),switching=false
let nextShow='',partialSlots=null
const showNow=()=>HexShows.get(s.cardPatch||D.version,s.showId)
const version=()=>({patch:s.cardPatch||D.version,release:s.cardRelease||D.seq})
let lexicon=null,lexError='',checking=false,autoCheck=false,loaded=false
const pool=()=>s.cardPool||M.cards
const styles={balanced:'均衡',damage:'输出',defense:'生存'}
let prefs={style:'balanced',counters:true,showGear:true,heroes:{}}
try {
  autoCheck=localStorage.getItem('lens.autoLexicon')==='true'
  const settings=JSON.parse(localStorage.getItem('lens.settings')||'{}')
  if(Object.hasOwn(fallback,settings.provider))provider=settings.provider
  models=settings.models||{}
}catch{notify('无法读取模型设置，请检查本地存储。')}
try{
  const saved=JSON.parse(localStorage.getItem('lens.build.v2')||'{}')
  const {style,counters}=E.preferences(saved)
  prefs={style,counters,showGear:saved.showGear!==false,heroes:saved.heroes||{}}
}catch{notify('上次保存的配置无法读取，已使用本次默认值。')}
// 旧版轮次没有评级字段，仍可回看。单条损坏时保留其他有效存档和独立的自动快照。
function readable(entry){
  const state=entry?.state
  return !!state&&!!M.getHero(state.hero)&&['blue','red','picked','candidates','items','bench','rounds'].every(k=>Array.isArray(state[k]))&&
    [state.blue,state.red].every(team=>team.length===5&&team.every(p=>typeof p?.name==='string'))&&
    state.rounds.every(r=>(r?.candidates==null||Array.isArray(r.candidates))&&Array.isArray(r?.options)&&
      r.options.every(o=>typeof o?.name==='string'&&(o.reasons==null||Array.isArray(o.reasons))))
}
try{
  const entries=JSON.parse(localStorage.getItem('lens.history')||'[]')
  history=entries.filter(readable)
  if(history.length!==entries.length)notify('部分复盘记录无法读取，其余记录仍可用。')
}catch{notify('无法读取手动复盘记录，请检查本地存储。')}
try{
  const entry=JSON.parse(localStorage.getItem('lens.lastAuto')||'null')
  if(readable(entry))inferredSave=entry
  else if(entry)notify('最近的自动快照无法读取。')
}catch{notify('无法读取自动快照，请检查本地存储。')}
function analyze(){
  const filter=prefs.heroes[M.getHero(s.hero)?.id]
  s.preferences=E.preferences({...filter,style:prefs.style,counters:prefs.counters})
  return E.analyze(D,s)
}
function notify(t){clearTimeout(toastTimer);$('toast').textContent=t;$('toast').classList.add('show');toastTimer=setTimeout(()=>$('toast').classList.remove('show'),3400)}
function tell(t){if(modal.open && $('err'))$('err').textContent=t;else notify(t)}
function fail(e){tell(e?.message||'操作失败，请重试。')}
function openDialog(name,html){
  if(autoOn&&!modal.open){
    // 编辑时不允许后台候选改变正在核对的卡片。关闭后由下一次完整本机对局读取重新启动。
    watching=false;watchNote='编辑中，已暂停观察'
    host.pause().catch(fail)
  }
  modal.innerHTML=`<div class="modalTitle"><h2>${name}</h2>${ib('dismiss','close','关闭')}</div><div id="inside">${html}<div id="err" role="alert"></div></div>`
  if(!modal.open)modal.showModal()
  $('inside').scrollTop=0
}
function dismiss(){
  const resume=modal.open&&autoOn
  if(modal.open)modal.close()
  modal.innerHTML='';active=null
  if(resume)queueMicrotask(sync)
}
modal.addEventListener('cancel',e=>{e.preventDefault();dismiss()})
modal.addEventListener('click',e=>{if(e.target===modal && !e.target.closest('button')){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dismiss()}})
function persist(k,v){try{localStorage.setItem('lens.'+k,JSON.stringify(v))}catch{throw new Error('本地存储写入失败，请检查可用空间。')}}
// 只比较会被换局覆盖的输入。分段筛选和出装偏好独立于手动录入，不触发丢失提醒。
function matchKey(){
  const {band,preferences,source,captureId,...inputs}=s
  if(source==='本机对局'){
    // 轮询更新的时间、装备、战绩和未确认的自动候选不属于手动修改。
    const recent=[...s.blue,...s.red].filter(p=>p.recent?.length).map(p=>[p.name,p.recent]).sort()
    return JSON.stringify([s.picked,s.rounds,s.bench,recent,autoCandidates?[]:s.candidates])
  }
  return JSON.stringify(inputs)
}
const dirty=()=>matchKey()!==cleanState
const retained=entry=>entry&&(entry===inferredSave||history.includes(entry))
function archive(){
  if(!s.hero)throw new Error('先选择你的英雄再保存。')
  const entry={date:new Date().toLocaleString('zh-CN',{hour12:false}),state:structuredClone(s)}
  // 手动快照与识别存档独立，回看旧轮次时不能覆盖之后推断出的新轮次。
  delete entry.state.captureId
  const next=[entry,...history].slice(0,12)
  persist('history',next)
  history=next;savedEntry=entry;cleanState=matchKey()
  if(tab==='cards'||tab==='review')render()
  else status()
  notify('本局已存入本机复盘记录')
}
function beforeSwitch(proceed){
  if(!dirty())return proceed()
  active={proceed}
  openDialog('本局尚未保存',note(esc(s.hero||'当前阵容')+'的改动会被替换。取消后可继续编辑。')+
    (s.hero?btn('saveSwitch','保存并继续','primary wide'):'')+
    btn('discard','放弃改动并继续','secondary wide')+btn('dismiss','取消','minor wide'))
}
function resumeButton(){
  const entry=history[0]||inferredSave
  return entry?btn('resume',icon('history')+' 继续上次 · '+esc(entry.state.hero),'minor resume'):''
}
function historyDialog(){
  const entryRow=(x,i,auto=false)=>`<div class="row">${btn(auto?'lastAuto':'load',`<strong>${esc(x.state.hero)} · ${auto?'自动存档':esc(x.state.source)}</strong><small>${esc(x.date)}　${x.state.picked.length} 个强化</small>`,'left flex'+(auto?' mint':''),i)}${btn(auto?'clearAuto':'delete','删除','minor',i)}</div>`
  openDialog('本机复盘',note('保留最近 12 份手动快照和最近一次推断的独立存档。')+
    (inferredSave?entryRow(inferredSave,'',true):'')+
    (history.map((x,i)=>entryRow(x,i)).join('')||message('还没有手动快照。点击「保存本局」即可保留复盘。'))+
    btn('demo','载入示例局','wide secondary'))
}
function chrome(){
  $('bar').innerHTML=`<div class="brand">${icon('logo')}海斗镜 <em>HEXLENS</em></div><div class="flex"></div>${host?'':btn('about','离线复盘 · 国服 '+esc(D.version),'minor webVersion')}${flags.locked?'<span class="warn">穿透 · Ctrl Alt P</span>':''}
    ${host?ib('top','pin','窗口置顶',flags.top?'mint':'')+ib('compact','compact',flags.compact?'展开':'精简悬浮窗'):''}
    ${flags.compact?'':ib('settings','settings','设置与按键')}
    ${host?ib('min','min','最小化')+ib('close','close','退出','redhover'):''}`
  document.body.classList.toggle('compact',!!flags.compact)
  $('tabs').innerHTML=Object.entries(pages).map(([k,n])=>btn('tab',icon(k)+n,k===(tab==='ten'?'team':tab)?'selected':'',k)).join('')
  status()
}
function status(){
  const state=live?(online?(autoOn?(watching?'自动 ':'待命 '):'已连接 ')+clock(s.time):lastRead?'已暂停更新':'等待读取'):s.source
  const saved=retained(savedEntry)&&!dirty()&&savedEntry.state.band===s.band&&savedEntry.state.time===s.time
  $('foot').innerHTML=`${btn('connection',`<i class="dot ${live&&online?'on':''}"></i>${esc(state)}${icon('down')}`,'connection','',lastError||'模式与本机读取')}
    <span class="flex"></span>${host?btn('about','国服 '+esc(D.version),'minor footVersion'):''}
    ${btn('archive',icon(saved?'check':'save')+(saved?'已保存':'保存本局'),'minor '+(saved?'mint':''),'','保存本局',!s.hero)}
    ${ib('history','history','本机复盘')}${btn('new',icon('plus')+'新局','smallBtn accent')}`
}
function heroStrip(){
  const h=M.getHero(s.hero), base=h?.stats[s.band]
  const demo=s.source==='示例局'
  const identity=`<span class="crest">${icon(h?'avatar':'plus')}</span><span><strong>${esc(h?.name||'选择英雄')} ${icon('down')}</strong>
    <small>${h?esc(h.title)+' · '+rate(base?.[0]/base?.[1]*100):'支持外号和拼音'}</small></span>`
  $('strip').innerHTML=`<div class="heroRow">${btn('hero',identity,'hero','blue:0')}
    ${demo?'<span class="demoTag">示例局</span>':''}<span class="flex"></span>
    <div class="bands" role="group" aria-label="统计分段">${Object.entries(bands).map(([k,n])=>btn('band',n,s.band===k?'chosen':'',k)).join('')}</div></div>`
}
function hud(){
  const top=res.cards[0]
  $('hud').innerHTML=`<div class="row"><strong>${esc(s.hero||'待选英雄')}</strong><span class="flex">${bands[s.band]} · ${esc(s.source)}</span><b class="mint">我方 ${rate(res.team.rate)}</b></div>
   ${btn('hudtab',`<span>${s.candidates.length?'选卡':'参考'}</span><b>${esc(top?.name||'—')}</b>${badge(top?.grade)}`,'hudRow','cards')}
   ${btn('hudtab',`<span>出装</span><b>${esc(res.gear[0]?.name||'—')}</b> <span>${esc(res.counters[0]?.name||'')}</span>`,'hudRow','gear')}
   <div class="row">${btn('hudtab','展开分析','minor','cards')}<span class="flex"></span>${btn('scan',icon('scan')+' 识别选卡','minor')}</div>`
}
function chips(kind,arr){
  return `<div class="chips">${arr.map((n,i)=>btn('remove',esc(n)+icon('close'),'chip',kind+':'+i,'移除 '+n)).join('')}${btn('more',icon('plus')+' 添加','add',kind)}</div>`
}
function sigil(n){
  if(/回归基本功|灵巧|舞会/.test(n))return 'prism'
  if(/拳|铁手|重量级|打击/.test(n))return 'fist'
  if(/坚决|护甲|铠|面纱|坦克|格挡|盾/.test(n))return 'shield'
  if(/杀手|瞄准|狙击|猎手|标记|射手/.test(n))return 'aim'
  if(/闪电|电涌|电击|魔法|提速|加速/.test(n))return 'bolt'
  if(/回血|治疗|救|生命|复苏|治愈|吸血/.test(n))return 'heart'
  if(/剑|刀|利刃|武器|斧/.test(n))return 'gear'
  return 'spark'
}
function badge(grade){
  const g=Object.hasOwn(grades,grade)?grade:''
  return `<b class="grade" data-tier="${g}" aria-label="${g?g+' 级':'暂无评级'}">${g||'—'}</b>`
}
function movement(r){
  if(!r.grade||!r.baseGrade||r.grade===r.baseGrade)return ''
  return `<span class="change ${r.score>r.baseScore?'mint':'danger'}">${esc(r.baseGrade)} → ${esc(r.grade)}</span>`
}
function shortReason(r){
  if(!r.grade)return r.versionMismatch?'暂无同版样本':'暂无有效样本'
  if(r.adjustment)return r.reasons.at(-1).replace(/\s[+-][\d.]+$/,'')
  return Math.abs(r.delta)<1?'接近英雄基准':(r.delta>0?'高于':'低于')+'英雄基准'
}
function seal(name){
  return `<span class="sigil ${D.rarities[name]||''}">
    <svg aria-hidden="true" class="rim" viewBox="0 0 80 80">
      <path d="M40 4 71 22v36L40 76 9 58V22Z" opacity=".62"/>
      <path d="m40 9 26 15v32L40 71 14 56V24Z" stroke-dasharray="2 3" opacity=".5"/>
      <path d="M9 32V22l9-5m44 0 9 5v10M9 48v10l9 5m44 0 9-5V48" stroke-width="2.4"/>
      <path fill="currentColor" d="m40 1 3 4-3 4-3-4Z M40 71l3 4-3 4-3-4Z"/>
    </svg>${icon(sigil(name))}</span>`
}
function cardFace(r,custom){
  const best=r.score!==null&&r===res.cards[0]
  const low=r.games>0&&r.games<D.lowSample
  const quality=rarity[D.rarities[r.name]]||'强化'
  const sample=(r.band!==s.band?'全体 · ':'')+(low?'样本少':count(r.games)+' 局')
  const change=movement(r)
  const body=`<span class="faceTop">${badge(r.grade)}<span>${quality}</span></span>
    ${seal(r.name)}<span class="cardTitle">${esc(r.name)}</span>
    <span class="faceReason">${change?'基础 '+change:esc(shortReason(r))}</span>
    <span class="faceRate">${r.grade?'<span>历史</span>胜率 '+rate(r.rate):'暂无评级'}</span>
    ${r.games?`<span class="faceSample ${low?'warn':''}">${sample}</span>`:''}`
  const take=custom?'记为已选':'补记已选'
  return `<article class="augment ${best?'best':''}" data-grade="${r.grade||''}" data-base-grade="${r.baseGrade||''}">
    ${btn('details',body,'face',r.name)}
    ${btn('pick',icon('plus')+take,'take',r.name,take+' · '+r.name)}
  </article>`
}
// 仅原始示例提供可逆的换人演示。阵容一经编辑，就交给常规阵容页管理。
function demoSwap(){
  if(s.source!=='示例局'||!s.candidates.includes('巨人杀手'))return null
  const {red}=M.demo()
  const single=[...red]
  single[1]={name:'伊泽瑞尔'}
  const current=JSON.stringify(s.red)
  const available=name=>!s.blue.some(p=>p.name===name)&&!s.bench.includes(name)
  if(current===JSON.stringify(red)&&available(single[1].name))return single
  if(current===JSON.stringify(single)&&available(red[1].name))return red
  return null
}
function analysisNote(cards){
  const swap=demoSwap()
  if(swap){
    const r=cards.find(r=>r.name==='巨人杀手')
    if(r?.grade){
      const double=s.red[1].name==='蕾欧娜'
      const caption=double?'蒙多和蕾欧娜都是前排，价值分 '+delta(r.score-r.baseScore):'对面只有蒙多一名前排，没有阵容加分'
      return `<div class="insight">${icon('lens')}<div class="flex" aria-live="polite"><strong>巨人杀手　${movement(r)||esc(r.grade)+' 级'}</strong>
        <small>${caption}</small></div>${btn('demoSwap',double?'换成单前排':'换成双前排','smallBtn accent')}</div>`
    }
  }
  const row=cards.find(r=>movement(r))||cards.find(r=>r.adjustment)
  if(!row)return ''
  const tanks=s.red.filter(p=>E.profile(M.getHero(p.name)).includes('前排'))
  const reason=shortReason(row)
  const context=reason==='敌方多前排'?tanks.map(p=>p.name).join('、')+'都是前排':reason
  const diff=row.score-row.baseScore
  return btn('details',icon('lens')+`<span class="flex"><strong>${esc(row.name)}　${movement(row)||'本局适配'}</strong><small>${esc(context)}，价值分 ${delta(diff)}</small></span>`+icon('right'),'insight',row.name)
}
function undoButton(){
  return M.canUndoPick(s)&&!partialSlots?btn('undoPick',icon('undo')+' 撤销上次选择','minor mint'):''
}
function cardView(){
  const custom=s.candidates.length>0, demo=s.source==='示例局'
  const edit=btn('more',icon('edit')+(custom?'改候选':s.rounds.length?'填下一轮':'填候选'),'smallBtn '+(custom?'':'accent'),'candidates')
  const scan=host?btn('connection',icon('scan')+(autoOn?'自动已开':'自动识别'),'smallBtn'):''
  const practice=btn('trial','识别演练 '+icon('right'),'minor')
  const actions=`<div class="tools">${live?'':practice}${edit}${scan}</div>`
  const scanState=autoOn?(watchNote||'等待本机海斗对局'):'Ctrl + Alt + R　单次识别'
  // 评分顺序用于同档比较，手动和识别的牌面都保持原位置。参考榜没有实际卡位。
  const cards=custom?s.candidates.map(n=>res.cards.find(r=>r.name===n)).filter(Boolean):res.cards
  const picked=block('已选强化',btn('rounds','选卡复盘 '+icon('right'),'minor'))+chips('picked',s.picked)
  const guesses=s.rounds.filter(r=>r.inferred).map(r=>esc(r.name))
  const start=demo?`<div class="demoActions">${btn('new',icon('plus')+' 开始我的对局','smallBtn accent')}${resumeButton()||'<span>可直接换英雄开始</span>'}</div>`:''
  const versionHint=s.cardPatch&&s.cardPatch!==D.version?note('本局词库 '+esc(s.cardPatch)+' · 统计包 '+esc(D.version)+'，仅记录卡名，暂停符文评分。'):''
  const choices=cards.length?`<div class="hand hand${cards.length}">${cards.map(r=>cardFace(r,custom)).join('')}</div>`:message('当前没有可比较的样本。')
  return `<div class="comparison"><section>`+
    block(custom?'候选强化':'高价值强化',actions)+
    (live?`<div class="spread scanline"><span>${esc(scanState)}</span>${practice}</div>`:'')+
    (showNow()?note(esc(showNow().name+' · '+showNow().tip)):'')+versionHint+
    (!custom&&!versionHint?note('以下为参考榜，填入当轮候选后可逐张对比。'):'')+
    choices+analysisNote(cards)+
    `<div class="spread cardLinks">${btn('browse','全符文数据 '+icon('right'),'minor')}${btn('about',icon('info')+' 评级说明','minor')}</div></section>
    <section class="summary">${picked}${undoButton()}${guesses.length?note('推断待核对 · '+guesses.join('、')):''}
    <div class="contextLinks">${block('本局信息')}
    ${btn('tab',icon('gear')+' 已购装备 '+`<span class="flex">${esc(s.items.join('、')||'添加装备')}</span>`+icon('right'),'contextRow','gear')}
    ${btn('tab',icon('team')+' 敌方阵容 '+`<span class="flex">${esc(s.red.map(p=>p.name).filter(Boolean).join('、')||'添加英雄')}</span>`+icon('right'),'contextRow','team')}</div>
    ${start}</section></div>`
}
function gearView(){
  const row=(g,i,blockName)=>`<div class="listrow"><span class="num">0${i+1}</span><div class="flex"><strong>${esc(g.name)}</strong><small>${esc(g.reason)}</small></div>
    ${blockName==='gear'?`<div class="metric"><b>${rate(g.rate)}</b><small>${count(g.games)} 局</small></div>`:''}
    ${live?'':ib('buy','plus','记为已购 · '+g.name,'bordered',g.name)}</div>`
  const h=M.getHero(s.hero)
  const {skipped}=E.equipment(D,s)
  return block('推荐 · '+styles[prefs.style],`<div class="tools">${btn('plan','导出方案','smallBtn')}${btn('build',icon('settings')+'推荐设置','smallBtn accent')}</div>`)+
    block('已购装备',live?'<small>本机同步</small>':btn('more','编辑 '+icon('right'),'minor','items'))+(live?(s.items.length?note(s.items.map(esc).join(' · ')):note('暂未识别到已购成装')):chips('items',s.items))+
    block('装备建议',btn('tab','调整强化 '+icon('right'),'minor','cards'))+
    (res.gear.map((g,i)=>row(g,i,'gear')).join('')||message('没有更多常用装备建议。'))+
    (skipped.length?note(skipped.map(r=>esc(r.name)+' · '+esc(r.reason)).join('<br>')):'')+
    block('对策出装',btn('tab','调整敌方阵容 '+icon('right'),'minor','team'))+
    (res.counters.map((g,i)=>row(g,i)).join('')||message(prefs.counters?'当前没有明显的针对项，可补充对方英雄。':'已在推荐设置中关闭对策装备。'))+
    note('胜率为全体持有该装备的历史胜率，受出装时机和局势影响。'+(live?'仅同步已知成装。':'点击加号仅在本机记录。'))+
    block('常用三件套')+h.builds.map(b=>`<div class="route">${b.items.map(esc).join(b.ordered?' › ':' + ')}<small>${bands[b.band]} · ${count(b.games)} 局 · 组合胜率 ${rate(100*b.wins/b.games)}</small></div>`).join('')
}

function buildDialog(){
  const hero=M.getHero(s.hero)
  const d=active={...E.preferences(s.preferences),showGear:prefs.showGear,hero:hero.id}
  const local=hero.items.map(i=>i.name)
  const pool=E.preferences({priority:[...local,...M.items]}).priority
  openDialog('推荐设置',block('通用倾向')+
    '<div class="bands styles" id="styles"></div>'+
    `<div class="toggles"><label class="check"><input type="checkbox" id="counters" ${d.counters?'checked':''}>对策装备</label><label class="check"><input type="checkbox" id="showGear" ${d.showGear?'checked':''}>局内装备提示</label></div>`+
    block(esc(s.hero)+' · 专属偏好',btn('resetBuild','清空本英雄','minor'))+
    note('依次点优先可调整顺序。排除会同时作用于常规和对策建议。已购、互斥或样本不足时会说明原因。')+
    '<div id="tags"></div><input id="queryItem" placeholder="搜索装备名称" autocomplete="off"><div id="gearPool"></div>'+
    btn('saveBuild','保存推荐设置','primary wide'))
  d.draw=()=>{
    $('styles').innerHTML=Object.entries(styles).map(([k,n])=>btn('style',n,d.style===k?'chosen':'',k)).join('')
    $('tags').innerHTML=['priority','exclude'].map(k=>d[k].length?`<div class="chips"><small>${k==='priority'?'优先':'排除'}</small>${d[k].map(n=>btn(k,esc(n)+icon('close'),'chip',n)).join('')}</div>`:'').join('')
    const query=M.norm($('queryItem').value)
    $('gearPool').innerHTML=pool.filter(n=>M.norm(n).includes(query)).map(n=>
      `<div class="row"><span class="flex">${esc(n)}</span>${btn('priority','优先','smallBtn '+(d.priority.includes(n)?'accent':''),n)}${btn('exclude','排除','smallBtn '+(d.exclude.includes(n)?'danger':''),n)}</div>`).join('')||message('没有找到这件装备')
  }
  $('queryItem').oninput=()=>{$('gearPool').scrollTop=0;d.draw()}
  d.draw()
}
function planDialog(){
  const plan=E.itemSet(D,s)
  openDialog('导出装备方案',block(esc(plan.title))+
    note('按当前出装和已购情况生成。若客户端藏品的装备方案支持文本导入，可复制下面的 JSON 手动导入并核对。不会写入游戏或自动购买。')+
    `<textarea readonly id="planText" rows="8" spellcheck="false">${esc(JSON.stringify(plan,null,2))}</textarea>`+
    btn('copyPlan','复制装备方案','primary wide'))
}
// 演练仅构造局部 OCR 行。判定与真实识别共用 Tracker，不读取桌面，也不写入当前对局。
function trial(size=3){
  const labels=['泰坦的坚决','秘术冲拳','巨人杀手','利刃华尔兹','灵巧']
  const tracker=new HexTrack.Tracker(M.cards)
  const rect={x:0,y:0,w:1920,h:1080}
  let seq=0,ms=0,names=labels.slice(0,size)
  const cx=i=>.5+(i-(size-1)/2)*.184
  const frame=(visible,delay,changed=[])=>tracker.frame({rect,seq:++seq,
    panel:visible.length?'open':'closed',columns:size,centers:names.map((_,i)=>cx(i)),changed,lines:visible.map((text,i)=>({text,x:cx(i)-.04,y:.411,w:.08,h:.03}))},ms+=delay)
  function deal(changed=[]){
    frame(names,210,changed)
    const offer=frame(names,220)
    if(offer?.kind!=='offer')throw new Error('候选未稳定，请重新演练。')
    $('trialCards').innerHTML=offer.slots.map((slot,i)=>{
      const r=E.card(D,s.hero?s:M.demo(),slot.name)
      return btn('tryPick',`<small>0${i+1}</small><b>${esc(slot.name)}</b><strong>${badge(r.grade)}</strong>`,'trialCard',i)
    }).join('')
  }
  openDialog('识别演练',block('模拟候选 · '+esc(s.hero||'亚索'),`<div class="bands">${[3,4].map(n=>btn('trial',n+' 张',size===n?'chosen':'',n)).join('')}</div>`)+
    note('点下方卡面模拟在游戏内选择。这里用模拟文字测试触发逻辑，不截屏、不改动当前对局。')+
    '<div id="trialCards"></div><div id="trialNote" role="status">两帧一致，已按原卡位显示提示。</div>'+
    `<div id="trialActs" class="row">${btn('trySwap','刷新中间一张','secondary flex')}${btn('tryHide','直接收起面板','secondary flex')}</div>`+
    btn('trial','重来一次','wide secondary',size))
  active={
    swap(){
      const i=Math.floor(size/2)
      names[i]=names[i]===labels[i]?labels[4]:labels[i]
      deal([i])
      $('trialNote').textContent='识别到换牌，已更新第 '+(i+1)+' 张，没有记录选择。'
    },
    close(i){
      if(i!==undefined)tracker.click({x:cx(i),y:.49},ms+=105)
      frame([],165)
      frame([],380)
      const event=frame([],400)
      $('trialNote').textContent=event?.kind==='guess'?'推断已选 · '+event.name+'。实战可在选卡复盘中撤销。':'面板已收起，未检测到卡面点击，不记为已选。'
      $('trialCards').replaceChildren();$('trialActs').replaceChildren()
    }
  }
  deal()
}
function teamView(){
  const t=res.team
  const side=k=>block(k==='blue'?'我方阵容':'敌方阵容')+
    `<div class="slots ${k}">${s[k].map((p,i)=>btn('hero',`<strong>${esc(p.name)||icon('plus')}</strong><small>${i===0&&k==='blue'?'自己':esc(E.profile(M.getHero(p.name))[0]||'待选')}</small>`,'slot',k+':'+i)).join('')}</div>`+note(t[k].map(esc).join(' · '))
  return teamTabs()+block('阵容胜率估计',btn('about',icon('info')+' 计算说明','minor'))+
    `<div class="vs"><div class="spread"><strong>我方 ${rate(t.rate)}</strong><b>VS</b><strong>敌方 ${rate(t.rate===null?null:100-t.rate)}</strong></div>
    <div class="rail ${t.rate===null?'neutral':''}"><i style="width:${t.rate??50}%"></i></div>${note(t.reasons.map(esc).join(' · '))}</div>`+
    side('blue')+side('red')+block('五人组合建议',btn('more',icon('plus')+' 候补池','smallBtn','bench'))+
    (s.bench.length?chips('bench',s.bench):note('添加候补英雄，与我方已选英雄一起比较组合。'))+
    E.draft(D,s).map((r,i)=>`<div class="route"><b class="mint">${i+1}</b>　${r.names.map(esc).join(' / ')}<small>${esc(r.reason)}</small></div>`).join('')
}
function teamTabs(){
  return `<div class="bands teamTabs">${btn('tab','阵容分析',tab==='team'?'chosen':'','team')}${btn('tab','十人表现',tab==='ten'?'chosen':'','ten')}</div>`
}
function tenView(){
  return teamTabs()+block(recent?'近期表现分':'本局表现分',btn('scoreMode',recent?'查看本局':'查看近期','smallBtn'))+
    note(recent?'点选英雄，粘贴该玩家的近期 KDA。只用你录入的记录，缺少数据时不估分。':'点选玩家可补录数据。仅评估本局表现，不代表历史水平或隐藏分。')+
    ['blue','red'].map((key,index)=>{
      const rows=recent?s[key].map(p=>({name:p.name,...M.recentScore(p)})):res.players.slice(index*5,index*5+5)
      const best=Math.max(...rows.map(p=>p.score??-1))
      return `<div class="scorehead ${key}">${index?'敌方':'我方'}<span>${recent?'场次 · 场均 K/D/A':'击杀 / 死亡 / 助攻'}</span><span>表现分</span></div>`+
        rows.map((r,i)=>btn('player',`<strong>${esc(r.name)||'选择英雄'}</strong><span>${esc(r.reason)}</span><b class="${best===r.score?'goldText':''}">${score(r.score)}</b>`,'scoreline',key+':'+i)).join('')
    }).join('')
}
function aiView(){
  const p=cfg[provider]||fallback[provider]
  return block('模型分析',btn('config',icon('settings')+' 配置模型','smallBtn'))+
    `<div class="model row">${icon('ai')}<div class="flex"><strong>${esc(p.name)}</strong><small>${esc(models[provider]||p.model)}</small></div>${btn('config',p.ready?'已配置':'去配置','minor')}</div>`+
    note(!host?'此处为离线预览。模型和系统功能需要桌面版。':p.local?'仅向本机 Ollama 发送快照和问题。请先运行 Ollama 并安装对应模型。':'每次点击只请求一次。发送匿名对局快照和问题，费用与限额由服务商决定。')+
    `<textarea maxlength="360" id="question" rows="3" placeholder="例如，对方两名前排加奶妈，我下一件装备怎么选？">${esc(prompt)}</textarea>
    <div class="spread">${btn('preview','查看发送内容','minor')}${waiting?btn('cancel','取消请求','secondary'):btn('ask',icon('ai')+' 分析当前快照','primary','','',!host||!s.hero)}</div>`+
    (answer||waiting?`<div class="response">${esc(questionAt)}<p>${waiting?'正在等待模型回复…':esc(answer)}</p></div>`:note('普通选卡、出装、阵容和评分都在本机完成，无需 API Key。'))
}
function render(reset=false){
  const page=$('page'),pos=reset?0:page.scrollTop
  res=analyze()
  chrome();heroStrip();hud()
  // 轮询重绘时只强调同名强化的实际评级变化，不能每 5 秒重复播放。
  const previous=new Map([...page.querySelectorAll('.augment')].map(el=>[el.querySelector('.face').dataset.v,el.dataset.grade]))
  page.dataset.tab=tab
  page.innerHTML=!s.hero && ['cards','gear'].includes(tab)?
   `<div class="start">${icon('logo')}<h2>选择这局的英雄</h2>${note('输入名字、外号或拼音，即可离线比较符文与装备。')}${btn('hero',icon('plus')+' 选择英雄','primary','blue:0')}${resumeButton()}${btn('demo','体验示例局','minor')}</div>`:
    ({cards:cardView,gear:gearView,team:teamView,ten:tenView,review:reviewView,ai:aiView})[tab]()
  for(const el of page.querySelectorAll('.augment')){
    const before=previous.get(el.querySelector('.face').dataset.v)
    if(before&&el.dataset.grade&&before!==el.dataset.grade)el.classList.add('rerated')
  }
  page.scrollTop=pos
}
function about(){
  openDialog('数据与算法',`<div class="readme">
    <b>国服 ${D.version}　·　${D.date}</b>
    <p>AramHex / czgreat　CC BY-NC 4.0<br>国服七区 ${D.matches.toLocaleString('zh')} 场有效对局，${D.champions.length} 位英雄。分段由数据源估计。统计数据为历史抽样。桌面端可单独同步识别词库。</p>
    <b>海斗镜评级</b><div class="scale">${Object.entries(grades).map(([g,label],i)=>`<div>${badge(g)}${label}<small>${['≥65','55–64.9','45–54.9','35–44.9','&lt;35'][i]}</small></div>`).join('')}</div>
    <p>以英雄和分段样本计算基础评级，再按已选强化、装备和阵容调整本局评级。同档按价值分比较，候选保持原位。缺少有效样本时不评级。等级为本地参考，不能预测单局结果。</p>
    <b>强化胜率和价值分</b><p>胜率按英雄、分段和强化分别统计。该档无数据时显示全体。先计算与同英雄基准相差的百分点，再乘以场次 ÷（场次 + 300），叠加适配分。价值分以 50 为中心，每个调整后的点折算 3 分。低于 ${D.lowSample} 局要谨慎比较。评分和胜率是两个不同的指标。</p>
    <b>阵容与十人评分</b><p>用双方英雄历史胜率和前排、开团、伤害结构估算阵容，五人组合枚举候补池。估计值没有经过实战概率校准。玩家表现分依据本局 KDA、参团和可选的输出、经济、承伤，详见随包算法说明。</p>
    <b>用途与隐私</b><p>个人非商用离线分析，未获 Riot 或腾讯授权。请先确认所在区服规则。本机识别可离线使用。手动检查或开启自动同步后会访问 GitHub，模型服务仅在主动请求时使用。未读取或重现 HexBox 的付费算法。</p></div>`)
}
function reviewView(){
  return block('选卡复盘',btn('history',icon('history')+' 本机复盘','smallBtn'))+
    (s.picked.length?note('当前已选　'+s.picked.map(esc).join('、')):'')+
    roundList()+undoButton()+
    (s.hero?btn('tab','返回选卡 '+icon('right'),'secondary wide','cards'):resumeButton())+
    btn('demo','体验示例局','minor wide')
}
function roundList(){
  return s.rounds.map((r,i)=>{
    const chosen=r.options.find(o=>o.name===r.name)
    // 兼容旧记录。缺失的依据保持未知，不能用当前分段或局面补算。
    const info=chosen?.reasons?.length?note(chosen.reasons.map(esc).join(' · ')):''
    const order=r.candidates?r.candidates.map(n=>r.options.find(o=>o.name===n)).filter(Boolean):r.options
    const options=order.map(o=>`<div class="row route">
      <span class="flex">${o.name===r.name?'✓　':''}${esc(o.name)}${o.games>0&&o.games<D.lowSample?' · 样本少':''}</span>
      ${movement(o)}<span>${rate(o.rate)}　${score(o.score)} 分</span>${Object.hasOwn(o,'grade')?badge(o.grade):''}</div>`).join('')
    return `<section class="round">${block('第 '+(i+1)+' 次 · '+esc(r.name),r.inferred?'<b class="warn">推断</b>':'')}
      <small>${esc(bands[r.band])}${r.version?' · 统计 '+esc(r.version):' · 旧版记录'}</small>
      ${r.inferred?`<div class="row">${btn('confirmGuess','确认选择','smallBtn accent',i)}${btn('undoGuess','撤销推断','minor',i)}</div>`:''}
      ${options||note('当时未录入候选。')}${info}</section>`
  }).join('')||message('还没有记录选卡。录入当轮候选并记为已选，即可在这里回看。')
}
function rounds(){
  openDialog('选卡复盘',note('推断来自卡面点击和面板消失，可能误记。可事后确认或撤销，补录卡没有候选对比。')+
    roundList()+note('当前已选　'+(s.picked.map(esc).join('、')||'无'))+undoButton())
}
function details(n){
  const r=E.card(D,s,n)
  const metric=(label,g,value)=>`<div class="ratingMetric">${badge(g)}<span>${label}<small>价值分 ${score(value)}</small></span></div>`
  const comparison=r.grade?
    `<div class="ratings">${metric('基础评级',r.baseGrade,r.baseScore)}${icon('right')}${metric('本局评级',r.grade,r.score)}</div>`+
    note('采用'+bands[r.band]+'样本 · '+esc(s.hero)+'基准胜率 '+rate(r.baseRate)+'<br>'+r.reasons.map(esc).join('<br>'))+
    (r.adjustment?note('适配调整 '+delta(r.adjustment)+' 点，价值分变化 '+delta(r.score-r.baseScore)+' 分。'):''):
    message('暂无评级 · '+esc(r.reasons[0]))
  const unavailable=s.picked.includes(n)||s.candidates.length&&!s.candidates.includes(n)
  openDialog(esc(n),comparison+block('分段胜率 · '+esc(s.hero))+
    Object.entries(bands).map(([k,label])=>{
      const x=r.versionMismatch?null:M.getHero(s.hero)?.augments[n]?.[k]
      return `<div class="spread route"><b>${label}</b><span>${x?count(x[1])+' 局'+(x[1]<D.lowSample?' · 样本少':''):'无样本'}</span><strong class="mint">${rate(x?.[0]/x?.[1]*100)}</strong></div>`
    }).join('')+note('胜率来自历史样本，不能保证单局收益。')+
    btn('pick',unavailable?(s.picked.includes(n)?'已记录':'不在本轮候选中'):icon('plus')+(s.candidates.length?' 记为已选':' 补记已选'),'primary wide',r.name,'',unavailable))
}
function picker(kind,value='',after=''){
  const labels={hero:'选择英雄',items:'已购装备',candidates:'候选强化',picked:'已选强化',bench:'候补英雄',browse:'全符文数据'}
  const limit={items:6,candidates:4,picked:5,bench:5}[kind]
  const list=limit?[...s[kind]]:[]
  active={kind,value,list,after,limit}
  const hasHeroes=kind==='hero'||kind==='bench'
  const pool=hasHeroes?D.champions.map(h=>h.name):kind==='items'?M.items:(s.cardPool||M.cards)
  const rows=new Map()
  if(!hasHeroes && kind!=='items'){
    for(const n of pool)rows.set(n,E.card(D,s,n))
  }
  const ranking=n=>{
    if(hasHeroes){const st=M.getHero(n)?.stats[s.band];return st?st[0]/st[1]:0}
    if(kind==='items')return M.getHero(s.hero)?.items.find(g=>g.name===n)?.games||0
    return rows.get(n).score??-1
  }
  const ranked=pool.map(n=>[n,ranking(n)]).sort((a,b)=>b[1]-a[1]).map(x=>x[0])
  openDialog(labels[kind],`<input id="search" placeholder="${hasHeroes?'名字、外号、拼音或首字母':'输入名称搜索'}" autocomplete="off"><div id="selected"></div>
    <div id="choices"></div><div class="spread finish">
    ${limit?btn('clearList','清空','minor')+btn('applyList','完成','primary'):kind==='hero'?btn('clearHero','移除此英雄','minor'):note('点选查看各分段明细')}</div>`)
  const draw=()=>{
    const q=M.norm($('search').value)
    $('selected').innerHTML=limit?`<div class="chips">${list.map((n,i)=>btn('unlist',esc(n)+icon('close'),'chip',i)).join('')}<small>${list.length} / ${limit}</small></div>`:''
    $('choices').innerHTML=ranked.filter(n=>M.norm(hasHeroes?M.getHero(n).keywords+','+n:n).includes(q)).map(n=>{
      const disabled=kind==='bench'&&[...s.blue,...s.red].some(p=>p.name===n)||kind==='candidates'&&s.picked.includes(n)
      const r=rows.get(n), h=hasHeroes?M.getHero(n):null
      const meta=h?h.title:r?(rarity[D.rarities[n]]||'强化')+' · '+bands[r.band]+' · '+count(r.games)+' 局'+(r.games&&r.games<D.lowSample?' · 样本少':''):''
      return btn('option',`<span class="flex">${esc(n)}<small>${esc(meta)}</small></span>${list.includes(n)?icon('check'):disabled?'已选':r?badge(r.grade)+rate(r.rate):h?rate(ranking(n)*100):icon('plus')}`,'option '+(list.includes(n)?'mint':''),n,'',disabled)
    }).join('')||message('没有匹配的结果。')
  }
  active.draw=draw
  $('search').oninput=draw
  $('search').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)$('choices').querySelector('button:not(:disabled)')?.click()}
  draw();$('search').focus()
}
function player(key){
  const [side,i]=key.split(':'), p=s[side][i]
  if(!p.name)return picker('hero',key,'player')
  active={key}
  const fields={k:'击杀',d:'死亡',a:'助攻',damage:'对英雄伤害',taken:'承受伤害',gold:'经济'}
  openDialog(esc(p.name)+' · 本局数据',btn('changePlayer','更换英雄','minor',key)+note('录入击杀、死亡和助攻后计算本局表现分。其他数据可选，同队五人对应数据齐全后才使用。')+
    `<div class="fields">${Object.entries(fields).map(([k,label])=>`<label>${label}<input id="f-${k}" type="number" min="0" max="9999999" step="1" value="${esc(p[k])}"></label>`).join('')}</div>`+
    note(esc(res.players[(side==='red'?5:0)+Number(i)].reason))+btn('applyStats','更新数据','primary wide',key))
}
function recentForm(key){
  const [side,i]=key.split(':'),p=s[side][i]
  if(!p.name)throw new Error('先在阵容页添加该位置的英雄。')
  openDialog(esc(p.name)+' · 近期记录',note('每行一局，最多 50 局，按击杀 / 死亡 / 助攻填写。只填数字，无需玩家账号。清空后保存即可删除。')+
    '<textarea id="recentData" rows="7" maxlength="1400" placeholder="8/4/12&#10;5/6/9">'+esc((p.recent||[]).map(r=>r.join('/')).join('\n'))+'</textarea>'+
    note('近期评分仅用于本机比较。全程不查询个人账号，原始记录也不会发送给模型。')+
    btn('applyRecent','更新近期评分','primary wide',key))
}
function editAllowed(){
  if(live)throw new Error('请先在左下角停止读取，再编辑本机对局。')
}
function config(which=provider){
  configId=which
  const p=cfg[which]||fallback[which]
  openDialog('配置模型',`<label>模型服务<select id="provider">${Object.keys(fallback).map(k=>`<option value="${k}" ${which===k?'selected':''}>${esc(fallback[k].name)}</option>`).join('')}</select></label>
    <label>模型 ID<input spellcheck="false" maxlength="100" id="model" value="${esc(models[which]||p.model)}"></label>`+
    (p.local?note('本机兼容接口 127.0.0.1:11434。模型 ID 必须与已安装的 Ollama 模型一致。'):
      `<label>API Key<input type="password" autocomplete="off" maxlength="1024" id="apiKey" placeholder="${p.ready?'已配置，留空沿用':'仅在此窗口输入'}"></label>
      <label class="check"><input type="checkbox" id="remember" ${p.saved?'checked':''}> 用本机系统加密记住新密钥</label>`+
      note('留空只改模型。保存方式随新密钥生效。密钥绑定当前服务商，默认仅本次运行有效。'+(p.saved?' 当前已加密保存。':p.ready?' 当前仅会话有效。':''))+
      (p.ready?btn('forget','删除此服务的密钥','minor danger'):'')
    )+note(esc(p.url||'请在 Windows 桌面版配置。'))+
    btn('applyConfig','保存设置','primary wide','','',!host||waiting))
  $('provider').onchange=()=>{config($('provider').value)}
}
function connection(){
  const current=live&&s.source==='本机对局'
  const patch=current?s.cardPatch||D.version:lexicon?.patch||D.version
  const shows=HexShows.list(patch)
  const selection=current?s.showId:nextShow
  const prompt='可选。未指定时直接识别三列或四列，不根据卡框推测城邦。'
  const picker=shows.length?'<label>本局演出 · 城邦规则<select id="showRule"><option value="">未指定</option>'+
    shows.map(k=>'<option value="'+esc(k.id)+'" '+(selection===k.id?'selected':'')+'>'+esc(k.name)+'</option>').join('')+
    '</select></label><p class="note" id="showHint">'+esc(HexShows.get(patch,selection)?.tip||prompt)+'</p>':
    note('本版本暂无核实的演出规则，按画面识别。')
  openDialog('对局来源',block('自动识别 · Windows',btn('trial','识别演练 '+icon('right'),'minor'))+
    note('每 5 秒只读本机对局。仅在识别到海斗模式且游戏在前台时，持续识别卡片区域。稳定出现 3 或 4 张卡后短时观察卡面左键，结合面板消失推断并在本机保留最近一次选卡快照。')+
    note('文字和图标相互核对。换牌时只更新变化的卡位，共用图标要等文字确认。')+picker+
    note('局内提示可穿透，无需额外点击。切出游戏暂停，Ctrl + Alt + H 停止自动识别。画面不保存、不上传。不会自动请求 AI。')+
    `<div class="notice">Riot 开发者政策将展示强化符文胜率列为不予批准的用途。本工具未获官方批准，无法保证国服实战使用安全。建议离线复盘，确认规则后再决定是否启用。</div>`+
    note('连接后会替换当前局面。如需保留请先保存。仅开启本机读取时，可按 Ctrl + Alt + R 单次识别。')+
    (lastError||watchNote?note(esc(lastError||watchNote)):'')+
    (host?btn('toggleAuto',autoOn?'关闭自动，保留本机读取':'开启本机读取与自动识别','primary wide')+
      btn('toggleLive',live?'停止读取，保留快照':'仅开启本机读取','secondary wide'):note('预览版仅支持离线演练。'))+
    btn('dictionary','海克斯词库与更新','secondary wide')+
    btn('new','新建手动局','secondary wide'))
  if($('showRule'))$('showRule').onchange=e=>{
    const id=e.target.value
    if(current){s.showId=id;invalidate();render()}
    else nextShow=id
    $('showHint').textContent=HexShows.get(patch,id)?.tip||prompt
  }
}
function settings(){
  openDialog('悬浮窗设置',host?
    `<label>不透明度 <b id="opacity">${Math.round(flags.alpha*100)}%</b><input id="alpha" type="range" min="55" max="100" value="${Math.round(flags.alpha*100)}"></label>`+
    btn('lock',icon('lock')+' 鼠标穿透 · Ctrl+Alt+P 解除','wide secondary','','',flags.failed.includes('P'))+
    note('Ctrl + Alt + H　退出自动识别或显隐窗口<br>Ctrl + Alt + P　切换鼠标穿透<br>Ctrl + Alt + R　手动模式识别前台三张强化<br>按住顶部拖动，拉动边缘调整大小。')+
    (flags.failed.length?note('以下全局快捷键已被占用：'+flags.failed.map(esc).join('、')):'')+
    btn('connection','对局来源与读取','secondary wide')+btn('dictionary','海克斯词库与更新','secondary wide')+btn('config','模型与 API Key','secondary wide')+btn('about','数据与算法','secondary wide'):
    btn('dictionary','海克斯词库与更新','secondary wide')+note('这是离线网页预览。桌面置顶、快捷键、对局读取、识别和模型服务需要 Windows 便携版。')+btn('about','数据与算法','secondary wide'))
  if($('alpha'))$('alpha').oninput=async e=>{
    try {const value=Number(e.target.value);$('opacity').textContent=value+'%';flags=await host.control('alpha',value/100)} catch(e){fail(e)}
  }
}

function dictionaryDialog(){
  const names=lexicon?.names||M.cards
  const stamp=lexicon?.checkedAt?new Date(lexicon.checkedAt).toLocaleString('zh-CN',{hour12:false}):'尚未检查'
  const version=lexicon?.patch||D.version
  const issue=lexError||lexicon?.iconError||(host&&loaded&&!lexicon?'缺少同版符文编号。请用新版离线工具更新统计包。':'')
  openDialog('海克斯词库', '<div id="dictionaryView">'+
    block('国服常规模式','<b class="mint">'+names.length+' 张</b>')+
    '<div class="route"><div class="spread"><strong>识别词库 '+esc(version)+'</strong><span>data-v'+esc(lexicon?.release||D.seq)+'</span></div>'+
    '<small>离线统计 '+esc(D.version)+' · '+esc(D.date)+'</small></div>'+
    (host?note(lexicon?.groups?'文字 + 图标 · '+lexicon.groups+' 组图标特征':'当前仅文字识别，未加载匹配的图标库。'):'')+
    note('上次核对　'+esc(stamp))+
    (issue?'<p class="notice">'+esc(issue)+'</p>':'')+
    (version!==D.version?note('版本不同，本机对局只识别和记录卡名。更新同版统计包后恢复符文评分。'):'')+
    (live?note('读取期间锁定本局词库。停止本机读取后可检查更新。'):'')+
    (host?btn('checkDictionary',checking?'正在校验词库…':'立即检查','primary wide','','',checking||live||!lexicon)+
      btn('autoDictionary',autoCheck?'自动同步已开启 · 点击关闭':'开启自动同步','secondary wide','','',checking||!lexicon)+
      note('开启后在局外检查 AramHex 常规词库，间隔 24 小时。版本变化时从 CommunityDragon 下载同版图标，仅缓存特征。画面不上传，图标不可用时继续文字识别。'):
      note('离线预览使用内置词库。Windows 版可选择自动同步或手动检查。'))+
    note('词库只用于认卡。英雄、分段胜率和装备统计仍来自离线数据包。')+
    btn('about','数据来源与算法','secondary wide')+'</div>')
}
async function checkDictionary(force){
  if(!host||live||checking||!lexicon||(!force&&!autoCheck))return
  checking=true;lexError=''
  if($('dictionaryView'))dictionaryDialog()
  try{
    const next=await host.lexicon(force)
    const changed=lexicon.release!==next.release
    lexicon=next
    if(next.iconError)notify('文字词库已核对。'+next.iconError)
    else if(force||changed)notify(changed?'词库已更新，下次读取时生效。':'已核对，当前词库为最新可用版本。')
  }catch(err){lexError=err.message||'词库检查失败，保留原词库。'}
  finally{
    checking=false
    if($('dictionaryView'))dictionaryDialog()
  }
}
function invalidate(){
  requestId++
  if(waiting)host.cancel().catch(fail)
  waiting=false;prompt='';answer='';questionAt='';aiSnapshot=''
}
function dropCandidates(){
  partialSlots=null
  if(autoCandidates)s.candidates=[]
  autoCandidates=false
}
function resetWatch(){
  dropCandidates();watching=false;watchNote='';ticket++
}
function saveAuto(create=false){
  if(!create&&(!s.captureId||s.captureId!==inferredSave?.state.captureId))return
  if(!s.captureId)s.captureId=crypto.randomUUID()
  const state=structuredClone(s)
  state.source='自动快照'
  state.candidates=[]
  const entry={date:new Date().toLocaleString('zh-CN',{hour12:false}),state}
  persist('lastAuto',entry)
  inferredSave=entry
  if(!s.candidates.length||autoCandidates){
    cleanState=matchKey()
    if(savedEntry?.state.captureId===s.captureId)savedEntry=entry
    else savedEntry=null
    status()
  }
}
function hints(){
  const primary=res.gear[0],counter=res.counters[0]
  const cards=(partialSlots||(autoCandidates?s.candidates:[])).map(name=>{
    if(!name)return {name:'',value:'',note:''}
    const row=partialSlots?E.card(D,s,name):res.cards.find(r=>r.name===name)
    return {name,value:row?.grade||'—',
      note:row?.versionMismatch?'暂无同版样本':!row?.games?'暂无样本':row.games<D.lowSample?'样本少':row.adjustment?shortReason(row):count(row.games).replace(' ','')+'局'}
  })
  const show=showNow()
  const rule=show?.columns&&cards.length&&cards.length!==show.columns?'本轮应有四列，留意被遮挡的候选。':show?.tip
  return {ticket,cards,show:show?show.name+' · '+rule:'',showGear:prefs.showGear,gear:primary?'装备参考 · '+primary.name:counter?'对策参考 · '+counter.name:'',
    counter:primary&&counter?'对策 · '+counter.name:primary?.reason||counter?.reason||''}
}
function paintWatch(notice=''){
  if(tab!=='ai')render()
  else {res=analyze();hud();status()}
  if(autoOn&&online)host.update({...hints(),notice}).catch(fail)
}
function observed(v){
  if(v.kind==='disabled'){
    autoOn=false;resetWatch();paintWatch();notify(v.message);return
  }
  if(!autoOn||!online||s.source!=='本机对局'||v.ticket!==ticket)return
  if(v.kind==='clear'){
    if(autoCandidates||partialSlots){dropCandidates();paintWatch()}
    return
  }
  if(v.kind==='partial'&&!modal.open){
    // 残缺的一排只在原列显示，不写入候选、复盘或 AI 请求。
    dropCandidates()
    if(Array.isArray(v.names)&&[3,4].includes(v.names.length)&&
       v.names.every(n=>n===''||pool().includes(n)))partialSlots=v.names
    return paintWatch()
  }
  if(modal.open||!['offer','guess'].includes(v.kind)||!Array.isArray(v.names)||
     ![3,4].includes(v.names.length)||new Set(v.names).size!==v.names.length||
     v.names.some(n=>!pool().includes(n)||s.picked.includes(n)))return
  if(v.kind==='offer'){
    partialSlots=null;autoCandidates=true;s.candidates=v.names
    return paintWatch()
  }
  if(!v.names.includes(v.name)||s.picked.length>=5)return
  dropCandidates()
  s.candidates=v.names
  M.pick(s,v.name,analyze())
  const round=s.rounds.at(-1)
  round.inferred=true
  round.options.sort((a,b)=>v.names.indexOf(a.name)-v.names.indexOf(b.name))
  paintWatch('推断已选 · '+v.name)
  saveAuto(true)
}
async function enable(automatic){
  await host.permit(true,automatic)
  epoch++;live=true;resetWatch();dismiss();autoOn=automatic
  if(s.source==='示例局'){invalidate();s=M.blank(s.band);savedEntry=null;cleanState=matchKey()}
  render()
  return sync()
}
async function stop(){
  const pending=dirty()
  autoOn=false;resetWatch()
  epoch++;live=false;online=false;lastError='';lastRead=0
  if(host)await host.permit(false)
  if(s.source==='本机对局'){s.source='本机快照';cleanState=pending?null:matchKey()}
}
function replace(next,entry=null){
  return beforeSwitch(async()=>{
    await stop();dismiss();invalidate();recent=false;nextShow=''
    if(next.source==='本机对局')next.source='本机快照'
    if(entry!==inferredSave)delete next.captureId
    s=next;tab='cards';savedEntry=entry
    // 保存并继续可能恰好挤掉作为目标的第 12 份记录，已加载的副本仍需允许另存。
    cleanState=entry&&!retained(entry)?null:matchKey()
    render(true)
  })
}
function loadEntry(entry){
  if(!entry?.state)throw new Error('没有找到这份复盘。')
  return replace(structuredClone(entry.state),entry)
}
async function sync(){
  if(!live||readBusy||scanBusy||modal.open)return
  const mark=epoch
  readBusy=true
  try{
    const frame=await host.read()
    if(!live||epoch!==mark||modal.open||scanBusy)return
    const updated=M.live(frame,s)
    const changed=updated.rounds!==s.rounds
    if(changed){resetWatch();invalidate();recent=false;savedEntry=null;if(tab==='ai')tab='cards'}
    online=true;lastError='';lastRead=Date.now()
    M.bindPool(updated,lexicon)
    if(changed){
      updated.showId=HexShows.get(updated.cardPatch||D.version,nextShow)?.id||''
      nextShow=''
    }
    s=updated
    if(changed)cleanState=matchKey()
    if(autoOn||tab==='ai')res=analyze()
    if(autoOn){
      const started=await host.watch({...hints(),...version(),labels:pool()})
      if(epoch!==mark||!autoOn||modal.open)return
      watching=started
      watchNote=started?'游戏前台自动识别 · Ctrl + Alt + H 停止':'观察暂停 · 模式 '+s.mode
      if(!started)dropCandidates()
    }
    // 输入框与滚动位置不被后台轮询打断。
    if(tab!=='ai')render()
    else {heroStrip();hud();status()}
  }catch(e){
    if(epoch!==mark)return
    online=false;watching=false;watchNote=''
    if(autoOn){
      dropCandidates()
      host.pause().catch(fail)
      if(tab!=='ai')render()
    }
    if(lastError!==e.message)notify(e.message)
    lastError=e.message;status()
  }finally{readBusy=false}
}
async function scan(){
  if(autoOn)return notify('已开启自动识别。按 Ctrl + Alt + H 可停止。')
  if(!host||!live){if(flags.compact){flags=await host.control('compact');chrome()}return connection()}
  if(!online)return notify('尚未读取本局，请先手动选择候选。')
  if(modal.open||scanBusy)return
  scanBusy=true
  const mark=epoch
  try{
    const names=await host.scan(pool(),version())
    if(mark!==epoch)return
    const found=names.filter(n=>!s.picked.includes(n))
    if(!found.length)throw new Error('仅识别到已选卡，请手动核对。')
    s.candidates=found;tab='cards'
    notify(found.length===3?'已识别三张，请核对卡名。':'只识别到 '+found.length+' 张，请点“改候选”补全。')
  }finally{scanBusy=false;render(true)}
}
async function action(a,v){
  switch(a){
    case 'dismiss':return dismiss()
    case 'settings':return settings()
    case 'connection':return connection()
    case 'trial':return trial(v==='4'||(!v&&HexShows.get(lexicon?.patch||D.version,nextShow||s.showId)?.columns===4)?4:3)
    case 'tryPick':return active.close(Number(v))
    case 'trySwap':return active.swap()
    case 'tryHide':return active.close()
    case 'build':return buildDialog()
    case 'style':active.style=v;return active.draw()
    case 'priority':case 'exclude':{
      const selected=active[a].includes(v)
      for(const key of ['priority','exclude'])active[key]=active[key].filter(n=>n!==v)
      if(!selected)active[a].push(v)
      return active.draw()
    }
    case 'resetBuild':active.priority=[];active.exclude=[];return active.draw()
    case 'saveBuild':{
      const {style,priority,exclude,hero}=active
      const next={style,showGear:$('showGear').checked,counters:$('counters').checked,
        heroes:{...prefs.heroes,[hero]:{priority,exclude}}}
      persist('build.v2',next);prefs=next;dismiss();paintWatch();return notify('已更新推荐设置')
    }
    case 'plan':return planDialog()
    case 'copyPlan':{
      const area=$('planText')
      area.select()
      if(host)await host.copyPlan(area.value)
      else {
        try{await navigator.clipboard.writeText(area.value)}
        catch{throw new Error('浏览器未允许复制。已选中方案，请按 Ctrl+C 或 ⌘C 复制。')}
      }
      $('err').textContent=''
      if(area.isConnected)modal.querySelector('[data-a="copyPlan"]').textContent='已复制装备方案'
      return
    }
    case 'dictionary':return dictionaryDialog()
    case 'checkDictionary':return checkDictionary(true)
    case 'autoDictionary':
      persist('autoLexicon',!autoCheck)
      autoCheck=!autoCheck
      dictionaryDialog()
      return checkDictionary(false)
    case 'toggleAuto':return live?enable(!autoOn):beforeSwitch(()=>enable(true))
    case 'toggleLive':
      if(live){await stop();dismiss();return render()}
      return beforeSwitch(()=>enable(false))
    case 'scan':return scan()
    case 'min':case 'lock':case 'top':case 'compact':case 'close':
      if(modal.open)dismiss()
      flags=await host.control(a);chrome();return
    case 'hudtab':flags=await host.control('compact');tab=v;return render(true)
    case 'tab':tab=v;return render(true)
    case 'saveSwitch':case 'discard':{
      if(!active?.proceed||switching)return
      const proceed=active.proceed
      switching=true
      try{
        if(a==='saveSwitch')archive()
        return await proceed()
      }finally{switching=false}
    }
    case 'new':return replace(M.blank(s.band))
    case 'resume':return loadEntry(history[0]||inferredSave)
    case 'demo':return replace(M.demo())
    case 'demoSwap':{
      const red=demoSwap()
      if(!red)return
      const preview=!savedEntry&&!dirty()
      s.red=red
      if(preview)cleanState=matchKey()
      invalidate();return render()
    }
    case 'history':return historyDialog()
    case 'lastAuto':return loadEntry(inferredSave)
    case 'clearAuto':
      persist('lastAuto',null)
      if(savedEntry===inferredSave){savedEntry=null;cleanState=null}
      inferredSave=null;render();return historyDialog()
    case 'confirmGuess':case 'undoGuess':{
      const round=s.rounds[v]
      if(!round?.inferred)return
      if(a==='undoGuess'){s.rounds.splice(Number(v),1);s.picked=s.picked.filter(n=>n!==round.name)}
      else round.inferred=false
      paintWatch();if(modal.open)rounds();saveAuto();return
    }
    case 'load':return loadEntry(history[v])
    case 'delete':{
      const next=history.filter((_,i)=>i!==Number(v));persist('history',next)
      if(savedEntry===history[v]){savedEntry=null;cleanState=null}
      history=next;render();return historyDialog()
    }
    case 'archive':return archive()
    case 'about':return about()
    case 'rounds':return rounds()
    case 'details':return details(v)
    case 'band':s.band=v;return paintWatch()
    case 'more':
      if(v==='items')editAllowed()
      return picker(v)
    case 'browse':return picker('browse')
    case 'changePlayer':case 'hero':editAllowed();return picker('hero',v,a==='changePlayer'?'player':'')
    case 'scoreMode':recent=!recent;return render()
    case 'player':
      if(recent)return recentForm(v)
      editAllowed();return player(v)
    case 'applyRecent':{
      const [k,i]=v.split(':')
      s[k][i].recent=M.recentData($('recentData').value)
      dismiss();return render()
    }
    case 'applyStats':{
      editAllowed()
      const [side,i]=v.split(':'), p={...s[side][i]}
      for(const key of ['k','d','a','damage','taken','gold']){
        const field=$('f-'+key)
        if(!field.checkValidity()||field.value!==''&&!Number.isSafeInteger(Number(field.value)))throw new Error('请填写非负整数。')
        if(field.value==='')delete p[key];else p[key]=Number(field.value)
      }
      s[side][i]=p;dismiss();return render()
    }
    case 'unlist':active.list.splice(Number(v),1);return active.draw()
    case 'clearList':active.list.length=0;return active.draw()
    case 'option':case 'clearHero':{
      const {kind,list,limit,value,after}=active
      if(kind==='browse')return details(v)
      if(kind==='hero'){
        editAllowed()
        const [k,i]=value.split(':')
        const oldHero=s.hero
        const name=a==='clearHero'?'':v
        if(k==='blue'&&i==='0'&&s.source==='示例局'){
          // 示例的队友、装备和对手不能带入用户自己的新局。
          return beforeSwitch(()=>{
            s=M.blank(s.band);savedEntry=null;cleanState=matchKey()
            M.choose(s,k,0,name);invalidate();dismiss();recent=false;render(true)
            if(after==='player'&&name)player(value)
          })
        }
        if(k==='blue'&&i==='0'&&oldHero&&name!==oldHero&&dirty()){
          // 先在副本上校验重名等错误，避免用户确认后才发现无法切换。
          const next=structuredClone(s)
          M.choose(next,k,0,name)
          return beforeSwitch(()=>{
            s=next;delete s.captureId;invalidate();dismiss();render(true)
            if(after==='player'&&name)player(value)
          })
        }
        M.choose(s,k,Number(i),name)
        if(oldHero!==s.hero){delete s.captureId;invalidate()}
        dismiss()
        render()
        if(after==='player' && a!=='clearHero')player(value)
        return
      }
      const index=list.indexOf(v)
      if(index!==-1)list.splice(index,1)
      else if(list.length>=limit)throw new Error('最多 '+limit+' 项，可先移除已选项。')
      else {list.push(v);$('search').value=''}
      $('err').textContent='';active.draw();$('search').focus();return
    }
    case 'applyList':{
      const {list,kind}=active
      if(kind==='items'){editAllowed();s.blue[0].items=[...list]}
      if(kind==='candidates'){autoCandidates=false;partialSlots=null}
      s[kind]=list
      if(kind==='picked'){
        s.candidates=s.candidates.filter(n=>!list.includes(n));s.rounds=s.rounds.filter(r=>list.includes(r.name))
      }
      dismiss();paintWatch();if(kind==='picked')saveAuto();return
    }
    case 'remove':{
      const [kind,i]=v.split(':')
      if(kind==='items')editAllowed()
      const [name]=s[kind].splice(Number(i),1)
      if(kind==='items')s.blue[0].items=[...s.items]
      if(kind==='picked')s.rounds=s.rounds.filter(r=>r.name!==name)
      paintWatch();if(kind==='picked')saveAuto();return
    }
    case 'undoPick':
      if(partialSlots||!M.undoPick(s))throw new Error('当前已有新候选或没有可撤销的选择。')
      dismiss();paintWatch();return notify('已撤销上次选择')
    case 'pick':
      if(s.candidates.length&&!s.candidates.includes(v))throw new Error('此卡不在当前候选内，请先修改候选。')
      M.pick(s,v,res);autoCandidates=false;dismiss();render(true);return notify('已记录 '+v+'，可填写下一轮候选。')
    case 'buy':
      editAllowed()
      if(s.items.length>=6)throw new Error('装备已满，请先移除一件。')
      if(!s.items.includes(v))s.items.push(v)
      s.blue[0].items=[...s.items];return render()
    case 'config':return config()
    case 'applyConfig':{
      const model=$('model').value.trim(),key=$('apiKey')?.value.trim()
      if(!/^[A-Za-z0-9._:-]{1,100}$/.test(model))throw new Error('请检查模型 ID。')
      const id=configId
      if(key)cfg=await host.configure({id,key,save:$('remember').checked})
      provider=id;models[id]=model
      persist('settings',{provider:id,models})
      dismiss();render();return notify('已保存模型设置，未产生请求。')
    }
    case 'forget':
      cfg=await host.configure({id:configId});config(configId);render();return
    case 'preview':
      return openDialog('发送内容',note('发送时取最新快照，另附固定复盘指令和你填写的问题。请不要在问题中粘贴密钥或个人信息。')+`<pre>${esc(M.snapshot(s,res))}\n${esc(prompt)}</pre>`)
    case 'cancel':return host.cancel()
    case 'ask':{
      if(waiting)return
      if(!cfg[provider]?.ready)return config()
      const id=provider,model=models[id]||cfg[id].model
      const seq=++requestId
      aiSnapshot=M.snapshot(s,res)
      questionAt=model+' · '+s.hero+' · '+s.source+' '+clock(s.time)
      waiting=true;answer='';render()
      try {
        const result=await host.ask({id,model,snapshot:aiSnapshot,question:prompt})
        if(seq===requestId)answer=result
      }catch(e){if(seq===requestId)answer=e.message}
      finally{if(seq===requestId){waiting=false;if(tab==='ai')render();else notify('模型已返回结果，请查看 AI 分析。')}}
      return
    }
  }
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button[data-a]')
  if(b&&!b.disabled&&!switching){
    $('toast').classList.remove('show')
    action(b.dataset.a,b.dataset.v).catch(fail)
  }
})
document.addEventListener('input',e=>{if(e.target.id==='question')prompt=e.target.value})
if(host){
  host.on((kind,v)=>{
    if(kind==='watch'){
      try{observed(v)}catch(e){fail(e)}
    }
    if(kind==='window'){flags=v;chrome()}
    if(kind==='ocr'&&!modal.open)scan().catch(fail)
  })
  host.info().then(data=>{
    cfg=data.providers;flags=data.window;lexicon=data.lexicon;loaded=true;render()
    if($('dictionaryView'))dictionaryDialog()
    return checkDictionary(false)
  }).catch(fail)
  setInterval(()=>checkDictionary(false).catch(fail),60*60*1000)
  setInterval(sync,5000)
}
render(true)
})()
