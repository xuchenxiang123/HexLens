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
const bands=HexDraft.bands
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
let recent=false,configId,provider='deepseek',models={},prompt=''
const modes={local:'本地模式',smart:'智能模式',auto:'自动模式'}
let mode=host?'smart':'local',limit=5,topic='auto',asked='',unread='',freeOpen=false,lastReport=''
const analysis=HexAnalysis.create(host,paintAnalysis)
const fallback={deepseek:{name:'DeepSeek',model:'deepseek-flash'},openai:{name:'OpenAI · GPT',model:'gpt-5.4-mini'},gemini:{name:'Google · Gemini',model:'gemini-3.5-flash-lite'},ollama:{name:'Ollama · 本机',model:'qwen3:8b',local:true}}
let pausedByUser=false,enabling=false
let history=[],autoOn=false,ticket=0,watching=false,autoCandidates=false,watchNote='',inferredSave=null
let fullSignal=false,graphics=null,evidence=null,cardReport=null
let assistOn=false,assistBusy=false,assistError=''
// 本轮点击与后到的本人计分板可交叉核对。只保留一个临时引用，不写入存档。
let boardSlots=[],guessProof=null,boardProof=null
const fullscreenTip='若看不到评级，可在「对局来源」复制全屏链接，切换无边框，或在选卡页查看本轮评级。'
function videoStatus(){
  const screen=fullSignal?'检测到游戏全屏信号':graphics?.full?'铺满屏幕':'窗口'
  if(!graphics)return fullSignal?screen:''
  const render={starting:'正在启动原生提示',dcomp:'DirectComposition',layered:'Win32 分层窗口',electron:'桌面窗口'}[graphics.renderer]
  const desktop=graphics.renderer==='electron'
  const verify={checking:'正在核对提示',readback:'画面已匹配提示',
    missing:desktop?'原生画面未检出提示，桌面提示待核实':'画面未检出提示',
    unknown:'暂无法核实显示'}[graphics.visibility]||(desktop?'显示待核实':'')
  return [screen,graphics.gpu?'DXGI 采集':'GDI 采集',render,verify].filter(Boolean).join(' · ')
}
let savedEntry=null,cleanState=matchKey(),switching=false
let nextShow='',partialSlots=null,offerRow=0
let nextPathEdition='',paths
let draftChoice=null,draftBound=false,draftExpiry
let client={state:'off'},dismissedRound=0,followBusy=false,linkedRead=false,firstLiveRound=0,readTimer
let journey=false,awaitLobby=false,autoSignature='',archiveIssue='',choiceSession=null
// 只有桌面端具备全程跟局能力。首页展示本次授权，不在打开、预览或恢复设置时读取。
const hasLaunch=!!(host?.draft&&host?.permit&&globalThis.HexExperienceLaunch)
let home=hasLaunch,launchBench=true
function launchPage(){
  const target=$('launch')
  if(!target||!hasLaunch)return
  const visible=home&&!journey&&!draft.visible()&&!flags.compact
  document.body.classList.toggle('launching',visible)
  target.hidden=!visible
  if(visible||target.firstChild)HexExperienceLaunch.render(target,visible?{
    busy:!loaded||followBusy||enabling,bench:launchBench,following:client.state!=='off',live
  }:null)
}
const draft=HexDraftUI.create({$,btn,esc,rate,icon,bands,notify,choice:()=>draftChoice,plan:setDraft,
  follow:()=>client,reading:()=>live,journey:()=>journey,
  manual:(hero,band)=>{
    const next=M.blank(band)
    M.choose(next,'blue',0,hero)
    if(draftChoice?.hero===hero){
      const view=HexDraft.paths(D,hero)
      const current=view.rows.find(r=>r.id===draftChoice.pathId)
      if(current&&(!draftChoice.uid||current.uid===draftChoice.uid&&current.revision===draftChoice.revision&&view.version===draftChoice.version))
        next.pathId=draftChoice.pathId
      else notify('流派已变更，请重新选择')
    }
    return replace(next)
  },connect:connection,fail,request:()=>{
    openDialog('本次框选识别',
      note('Windows 实验功能。把海斗镜移到一旁，允许后 30 秒内切回联盟选人页。')+
      note('只框一位英雄的完整中文名或称号。单字名请框称号。避开昵称和聊天，Esc 或右键取消。')+
      note('仅在前台 LeagueClientUx 用系统中文 OCR 读取所框区域，不保存、不上传。切出暂停，退出助手选人页、收起主窗或满 10 分钟停止。')+
      '<div class="usageRisk">无法判断客户端是否已换页，离开选人请点停止。不会锁定英雄。海斗镜未获官方批准。</div>'+
      btn('draftAccept','允许本次识别并框选','primary wide')+btn('dismiss','仅手动查询','minor wide'))
  }})
const flowUI=HexBuildUI.create({$,btn,esc,note,block,openDialog,dismiss,notify,fail,
  get:()=>({s,paths,entries:history}),paint:()=>paintWatch(),save:()=>saveAuto(),openPaths:pathDialog,
  start:(hero,pathId)=>{
    const next=M.blank(s.band)
    M.choose(next,'blue',0,hero)
    next.pathId=pathId
    return replace(next)
  }})
// 独立面板只在本次授权的选人阶段工作。流水号保护换人，令牌同时保护分段、资料版本和改选。
let panelVersion=0,panelKey='',panelQueued=false
function panelSnapshot(){
  if(!host?.draftPanel||!client.panelSeq||client.state!=='select'||client.round===dismissedRound||
    modal.open||flags.locked||flags.hidden||online||scanBusy||switching||!loaded)return null
  return draft.overlay(s.band)
}
function schedulePanel(){
  if(!host?.draftPanel||panelQueued)return
  panelQueued=true
  queueMicrotask(()=>{
    panelQueued=false
    const next=panelSnapshot()
    const key=next?JSON.stringify([client.panelSeq,next]):''
    if(key===panelKey)return
    panelKey=key
    const token=++panelVersion
    if(!client.panelSeq)return
    host.draftPanel(client.panelSeq,next?{...next.data,token}:null).then(ok=>{
      if(!ok&&next&&token===panelVersion)notify('选人浮层不可用，请在主窗查看。')
    }).catch(fail)
  })
}
function choosePanel(v){
  if(!v||v.seq!==client.panelSeq||v.token!==panelVersion)return
  const current=panelSnapshot()
  if(!current||JSON.stringify([client.panelSeq,current])!==panelKey){schedulePanel();return}
  draft.chooseOverlay(v.id)
}
function setDraft(choice){
  clearTimeout(draftExpiry)
  draftChoice=choice;draftBound=false
  if(choice)draftExpiry=setTimeout(()=>{
    setDraft(null);draft.refresh()
    notify('预选已超过 15 分钟，请重新选择。')
  },15*60*1000)
  chrome()
}
function closeDraft(){
  if(client.state==='select')dismissedRound=client.round
  draft.close();chrome()
}
// 单项授权沿用旧行为，仅从选人设置进入。全程跟局只接受首页的明确启动。
function followDialog(){
  const connect=!live
  openDialog('选人跟随设置',
    '<section class="draftScope">'+
    note('本次运行内跨局有效。在本机用联盟客户端临时口令查询阶段和你自己的英雄。口令不保存、不上传。不截图，不代选。')+
    '<label class="draftConsent"><input id="draftAllowBench" type="checkbox" aria-describedby="benchScope" '+(launchBench?'checked':'')+'>自动显示备选席胜率和 T 档</label>'+
    '<p id="benchScope">勾选后只读本机选人会话，可能含其他玩家信息。仅取备选英雄编号，其余立即丢弃，不保存、不上传。取消勾选仍跟随本人。</p></section>'+
    note('在选人浮层点流派，或在主窗点「确认预选」，即确认本局为国服 26.24 常规海斗。开启对局读取后，进局会核对英雄、模式和卡池。')+
    (connect?note('选人并读取对局时，每 5 秒同步局内英雄、阵容、装备和战绩，会替换当前局面。'+
      (mode==='auto'?'已有 AI 自动解读授权，可能产生费用。':'不会开启局内画面识别或 AI。')):note('已开启的本机对局读取和局内设置保持不变。'))+
    '<div class="usageRisk">Riot 未正式支持此接口供第三方使用。可随时停止跟随，连接失败可另选框选。</div>'+
    btn('draftFollowAccept',connect?'允许跟随并读取本机对局':'允许本次运行自动跟随','secondary wide',connect?'read':'only')+
    (connect?btn('draftFollowAccept','仅跟随选人，不读取局内数据','minor wide','only'):''))
}
async function startFollow(withRead,full=false,includeBench=false,reuse=false){
  if(followBusy||enabling||journey||!full&&!draft.visible())return
  // 已在跟随选人时只复用原来的授权，取消过备选也不重新打开。等待期间模式变化则退回首页。
  if(reuse!==(client.state!=='off'))return launchPage()
  followBusy=true
  const wasLinked=linkedRead
  launchPage()
  try{
    if(!reuse){
      if(full&&live&&autoOn)await host.pause()
      await host.draft(includeBench?'followBench':'follow')
    }
    if(withRead&&(!live||full)){
      linkedRead=true;journey=full;autoSignature=archiveIssue=''
      try{await enable(full,true)}
      catch(e){
        linkedRead=wasLinked;journey=false
        if(!reuse)await host.draft('unfollow')
        throw e
      }
    }else{home=false;dismiss();chrome()}
  }finally{followBusy=false;launchPage()}
}
function openFollowing(){
  if(client.state!=='select'||client.round===dismissedRound||flags.compact||flags.locked||
    modal.open||draft.visible()||online||scanBusy||switching)return
  draft.open(s.band,true)
  chrome()
}
// 客户端可能直接进入下一局，第一帧还无法定位本人。提前撤下上一局的视图和分析，
// 已结束的自动记录保留到第一份新局快照写入。短暂断开仍保留同局状态。
function beginJourney(){
  resetWatch();invalidate()
  s=M.blank(s.band)
  tab='cards';savedEntry=null;recent=false
  autoSignature=archiveIssue=lastError='';lastRead=0
  cleanState=matchKey()
  res=analyze();updateAnalysis(true)
}
function clientChanged(next){
  const previous=client
  if(next.state==='select'&&next.round===previous.round){
    if(previous.panelIssue)next={...next,panelIssue:previous.panelIssue}
    if(previous.benchIssue)next={...next,benchIssue:true}
    if(previous.seats!==undefined)next={...next,seats:[]}
  }
  client=next
  if(['idle','select','off'].includes(next.state))awaitLobby=false
  if(next.state==='select'&&previous.round!==next.round&&draftChoice&&!draftChoice.round&&!draftBound){
    // 手动预选允许在进入选人之前完成，但不继承“确认预选”的版本声明。
    draftChoice={...draftChoice,round:next.round}
  }
  // 姓名相同也可能是重排后的另一局。单次确认和流派只属于当前选人流水号。
  if(!HexDraft.belongs(draftChoice,next)){
    setDraft(null)
    notify('选人已变化，已清除本次预选。')
  }
  const changedSelection=next.state==='select'&&previous.round!==next.round
  if(journey&&s.observation&&!s.observation.ended&&(changedSelection||next.state==='idle'&&previous.state!=='select'))endJourney()
  if(changedSelection||next.state==='idle'&&(online||previous.state==='playing'||readBusy)){
    // 非对局阶段立即让旧读取失效，不让上次对局的接口结果抢先消耗新预选。
    epoch++
    online=false
    if(autoOn){
      resetWatch()
      host.pause().catch(fail)
    }
  }
  if(next.state==='select'){
    firstLiveRound=next.round
  }else if(next.state!=='playing')firstLiveRound=0
  const departing=previous.state==='select'&&['idle','playing'].includes(next.state)
  if(departing&&draft.visible()){
    closeDraft()
    if(next.state==='playing'&&!modal.open)host.draft('fold').catch(fail)
  }else if(draft.visible())draft.clientChanged(previous)
  else openFollowing()
  if(previous.seats!==undefined||previous.benchIssue)draft.benchChanged()
  if(next.state==='off'&&linkedRead){
    if(journey)home=hasLaunch
    linkedRead=false
    if(live)stop().then(()=>{render();draft.refresh()}).catch(fail)
  }
  if(next.state==='playing'&&live&&(!online||journey&&previous.state==='starting'&&!s.observation)){
    if(journey&&!awaitLobby&&s.observation?.ended&&!editing())beginJourney()
    // 开局立即读取后重新计时，避免与大厅期间的旧定时器在同一秒重叠。
    restartReadTimer()
    queueMicrotask(sync)
  }
  chrome()
  if(journey&&!modal.open)drawPage()
  if($('sourcePanel')&&next.state==='off')connection()
}
function carryDraft(state,fresh=false){
  if(!draftChoice)return ''
  // 预选只能在第一次读到新局时绑定。绑定后可稍晚确认版本，再次切局就丢弃。
  const stale=draftBound?fresh:!fresh
  const result=stale?{reason:'对局已变更'}:HexDraft.handoff(D,draftChoice,state,client)
  if(result.confirm){
    draftBound=true;clearTimeout(draftExpiry)
    return '预选 '+draftChoice.name+' · 请确认本局版本'
  }
  setDraft(null)
  if(result.reason)return '已取消预选 · '+result.reason
  if(result.edition)state.pathEdition=result.edition
  state.pathId=result.pathId
  return journey?'':'已关注预选流派 · '+result.name
}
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
  // 自动发送只对本次运行生效，重启后须重新主动开启。
  if(settings.mode==='local')mode='local'
  if(Number.isInteger(settings.limit)&&settings.limit>=1&&settings.limit<=20)limit=settings.limit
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
  HexBuilds.pin(s)
  if(journey)HexObservation.invalidateCorrections(s)
  const filter=prefs.heroes[M.getHero(s.hero)?.id]
  s.preferences=E.preferences({...filter,style:prefs.style,counters:prefs.counters})
  paths=HexPaths.evaluate(D,s)
  return E.analyze(D,s)
}
function notify(t){clearTimeout(toastTimer);$('toast').textContent=t;$('toast').classList.add('show');toastTimer=setTimeout(()=>$('toast').classList.remove('show'),3400)}
function tell(t){if(modal.open && $('err'))$('err').textContent=t;else notify(t)}
function fail(e){tell(e?.message||'操作失败，请重试。')}
// 改选只展示同一局的当前事实。只有进入编辑或其他对话框才暂停原有画面观察。
function editing(){return modal.open&&!choiceSession}
function openDialog(name,html){
  draft.stop()
  analysis.clearQueue()
  if(autoOn&&!editing()){
    // 编辑时不允许后台候选改变正在核对的卡片。关闭后由下一次完整本机对局读取重新启动。
    guessProof=boardProof=null
    watching=false;watchNote='编辑中，已暂停观察'
    host.pause().catch(fail)
  }
  choiceSession=null
  mountDialog(name,html)
}
function mountDialog(name,html){
  modal.innerHTML=`<div class="modalTitle"><h2>${name}</h2>${ib('dismiss','close','关闭')}</div><div id="inside">${html}<div id="err" role="alert"></div></div>`
  if(!modal.open)modal.showModal()
  schedulePanel()
  // 弹窗内切页会替换旧焦点。先落在固定标题栏，搜索页再交给输入框。
  const start=$('blSearch')||modal.querySelector('[data-a="dismiss"]')
  start?.focus({preventScroll:true})
  $('inside').scrollTop=0
}
function dismiss(){
  flowUI.close()
  if($('hintPreview'))host.previewHints(null).catch(fail)
  const resume=editing()&&(autoOn||live&&client.state==='playing'&&!online)
  choiceSession=null
  if(modal.open)modal.close()
  modal.innerHTML='';active=null
  if(resume)queueMicrotask(sync)
  if(client.state==='select'){queueMicrotask(openFollowing);schedulePanel()}
}
modal.addEventListener('cancel',e=>{e.preventDefault();dismiss()})
modal.addEventListener('click',e=>{if(e.target===modal && !e.target.closest('button')){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dismiss()}})
function persist(k,v){try{localStorage.setItem('lens.'+k,JSON.stringify(v))}catch{throw new Error('本地存储写入失败，请检查可用空间。')}}
// 只比较会被换局覆盖的输入。分段筛选和出装偏好独立于手动录入，不触发丢失提醒。
function matchKey(){
  const {band,preferences,source,captureId,buildBook,legacyBuilds,buildWarning,panel,...inputs}=s
  if(source==='本机对局'){
    // 轮询更新的时间、装备、战绩和未确认的自动候选不属于手动修改。
    const recent=[...s.blue,...s.red].filter(p=>p.recent?.length).map(p=>[p.name,p.recent]).sort()
    return JSON.stringify([s.picked,s.rounds,s.bench,recent,autoCandidates?[]:s.candidates,s.pathId,s.buildInputs])
  }
  return JSON.stringify(inputs)
}
const dirty=()=>matchKey()!==cleanState
const retained=entry=>entry&&(entry===inferredSave||history.includes(entry))
function archive(){
  if(!s.hero)throw new Error('先选择你的英雄再保存。')
  const entry={date:new Date().toLocaleString('zh-CN',{hour12:false}),state:HexBuildRecap.snapshot(s)}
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
  openDialog('本机复盘',note('保留最近 12 份手动快照和最近一局的独立自动存档。')+
    (inferredSave?entryRow(inferredSave,'',true):'')+
    (history.map((x,i)=>entryRow(x,i)).join('')||message('还没有手动快照。点击「保存本局」即可保留复盘。'))+
    btn('demo','载入示例局','wide secondary'))
}
const binding=id=>flags.controls?.keys[id]||'Control+Alt+'+id
const keyName=id=>binding(id).replace('Control','Ctrl')
const shortcut=id=>flags.failed.includes(id)?'按键不可用':keyName(id)
const hintSwitch=()=>flags.hidden?'恢复局内提示':'临时隐藏提示'
function scanLabel(){
  if(autoOn&&flags.hidden)return '提示已隐藏 · '+shortcut('J')+' 恢复'
  if(autoOn)return watchNote||'等待本机海斗对局'
  return pausedByUser?'自动已暂停 · 本机读取中':shortcut('R')+'　单次识别'
}
function chrome(){
  launchPage()
  schedulePanel()
  $('bar').innerHTML=`<div class="brand">${icon('logo')}海斗镜 <em><span>HEXLENS </span>0.9 RC3</em></div><div class="flex"></div>${host?'':btn('about','离线复盘 · 数据 '+esc(D.version),'minor webVersion')}${flags.locked?'<span class="warn">穿透 · '+keyName('P')+'</span>':''}
    ${flags.compact||flags.locked||online?'':btn('draftToggle',icon(draft.visible()?'undo':'avatar')+(draft.visible()?'返回':client.state==='off'?(home?'英雄榜':'选人'):client.state==='unavailable'?'待重连':'跟随中'),'draftLink'+(draftChoice||client.state!=='off'?' hasPlan':''),'',draft.visible()?'返回助手':draftChoice?'已预选 · '+draftChoice.name:'海斗选人 · 比胜率与预选流派')}
    ${host?ib('top','pin','窗口置顶',flags.top?'mint':'')+ib('compact','compact',flags.compact?'展开':'精简悬浮窗'):''}
    ${flags.compact?'':ib('settings','settings','设置与按键')}
    ${host?ib('min','min','最小化')+ib('close','close','退出','redhover'):''}`
  const compactChanged=document.body.classList.contains('compact')!==!!flags.compact
  document.body.classList.toggle('compact',!!flags.compact)
  if(compactChanged&&journey)hud()
  $('tabs').innerHTML=Object.entries(pages).map(([k,n])=>btn('tab',icon(k)+n+(k==='ai'?'<i id="aiUnread" aria-label="有新解读" '+(unread?'':'hidden')+'></i>':''),k===(tab==='ten'?'team':tab)?'selected':'',k)).join('')
  status()
}
function status(){
  const state=journey&&s.observation?.ended?'已结束 · 等待下局':live?(online?'已连接'+(autoOn?(watching?' · 自动':' · 待命'):'')+' '+clock(s.time):lastRead?'已暂停更新':'等待读取'):s.source
  if($('scanState'))$('scanState').textContent=scanLabel()
  if($('hideHints'))$('hideHints').textContent=hintSwitch()+' · '+shortcut('J')
  const issue=autoOn&&flags.hidden?'提示已隐藏，识别仍在运行。可在「对局来源」恢复。':live&&online?(lastError||(autoOn&&graphics?.blank?'采集画面持续缺少细节，已暂停选卡判断。请检查游戏是否在前台或切换无边框。':
    autoOn&&(graphics?.visibility==='missing'||fullSignal&&graphics?.visibility!=='readback')?
      [videoStatus(),fullscreenTip].filter(Boolean).join('。'):'')):''
  $('displayHint').hidden=!issue
  $('displayHint').textContent=issue
  const saved=retained(savedEntry)&&!dirty()&&savedEntry.state.band===s.band&&savedEntry.state.time===s.time
  $('foot').innerHTML=`${btn('connection',`<i class="dot ${live&&online?'on':''}"></i>${esc(state)}${icon('down')}`,'connection','',lastError||'模式与本机读取')}
    <span class="flex"></span>${host?btn('about','数据 '+esc(D.version),'minor footVersion'):''}
    ${btn('archive',icon(saved?'check':'save')+(saved?'已保存':'保存本局'),'minor '+(saved?'mint':''),'','保存本局',!s.hero)}
    ${ib('history','history','本机复盘')}${btn('new',icon('plus')+'新局','smallBtn accent')}`
}
function liveCount(){
  return s.source==='本机对局'?[...s.blue,...s.red].filter(p=>p.name).length:0
}
function heroStrip(){
  const h=M.getHero(s.hero), base=h?.stats[s.band]
  const tag=s.source==='示例局'?'示例局':liveCount()===1?'单人局':''
  const identity=`<span class="crest">${icon(h?'avatar':'plus')}</span><span><strong>${esc(h?.name||'选择英雄')} ${icon('down')}</strong>
    <small>${h?esc(h.title)+' · '+rate(base?.[0]/base?.[1]*100):'支持外号和拼音'}</small></span>`
  $('strip').innerHTML=`<div class="heroRow">${btn('hero',identity,'hero','blue:0')}
    ${tag?'<span class="demoTag">'+tag+'</span>':''}<span class="flex"></span>
    <div class="bands" role="group" aria-label="统计分段">${Object.entries(bands).map(([k,n])=>btn('band',n,s.band===k?'chosen':'',k)).join('')}</div></div>`
}
function journeyModel(){
  const offer=missedOffer()
  const checking=!!(offer&&offer.time<=s.time&&s.time-offer.time<=25||M.sharedChoices(s,boardSlots).length)
  return HexObservation.model(s,paths,client,{online,automatic:autoOn,watching,checking,error:archiveIssue||lastError,draftChoice})
}
function compactJourney(){
  // 精简窗和主窗用同一组有效读数。没有可靠的当前局面时不回退到普通模式的英雄与出装推荐。
  const {phase,hero,show,path,summary,facts,warning,canChoose}=HexExperienceAuto.model(journeyModel())
  const status={idle:'等待读取',select:'选人',start:'开局',battle:'战斗',dead:'阵亡',ended:'本局结束',stale:'读取中断'}[phase]
  const playing=['start','battle','dead'].includes(phase)
  const ended=phase==='ended'
  const gear=facts.find(f=>f.label==='已购')
  const partial=facts.some(f=>f.label==='其他装备')
  const title=phase==='stale'?'正在重新连接':hero||(ended?'本局复盘':'全程跟局')
  const note=playing?(warning||[gear?'已购 '+gear.value:'',partial?'装备缺读':''].filter(Boolean).join(' · ')):
    ended?warning||'已停止更新 · 等待下一局':phase==='stale'?'恢复后自动跟随，无需补录':'本人英雄与开局状态自动更新'
  const action=ended?btn('hudtab','查看复盘','minor mint','review'):
    canChoose?btn('compactPaths',path?'改选流派':'选择流派','minor mint'):
    btn('hudtab','展开主窗','minor mint','cards')
  const fact=phase==='stale'?warning||'暂时无法核对本局信息':ended&&gear?'最后已购 '+gear.value:summary
  const stage=[status,playing&&clock(s.time),playing&&show].filter(Boolean).join(' · ')
  const head=[title,path].filter(Boolean).join(' · ')
  return '<section class="miniFollow" data-phase="'+phase+'"><div class="row"><span class="flex mint">'+esc(stage)+'</span>'+
    action+btn('autoStop','停止','minor','','停止全程跟局')+'</div>'+
    '<strong title="'+esc(head)+'">'+esc(head)+'</strong><div title="'+esc(fact)+'">'+esc(fact||summary)+'</div>'+
    '<small title="'+esc(note)+'">'+esc(note)+'</small></section>'
}
function hud(){
  if(journey){
    const el=$('hud')
    if(!flags.compact){el.replaceChildren();return}
    const focused=el.contains(document.activeElement)?document.activeElement.dataset.a:''
    el.innerHTML=compactJourney()
    if(focused)el.querySelector('[data-a="'+focused+'"]')?.focus({preventScroll:true})
    return
  }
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
function seal(name){
  return `<span class="sigil ${D.rarities[name]||''}">
    <svg aria-hidden="true" class="rim" viewBox="0 0 80 80">
      <path d="M40 4 71 22v36L40 76 9 58V22Z" opacity=".62"/>
      <path d="m40 9 26 15v32L40 71 14 56V24Z" stroke-dasharray="2 3" opacity=".5"/>
      <path d="M9 32V22l9-5m44 0 9 5v10M9 48v10l9 5m44 0 9-5V48" stroke-width="2.4"/>
      <path fill="currentColor" d="m40 1 3 4-3 4-3-4Z M40 71l3 4-3 4-3-4Z"/>
    </svg>${icon(sigil(name))}</span>`
}
function journeyChoices(){
  if(!journey||!live||!online||s.source!=='本机对局'||!s.hero||!s.observation?.fresh||s.observation.ended)return null
  const confirm=!!paths.confirm
  const view=confirm?HexPaths.evaluate(D,{...s,pathEdition:HexPaths.edition}):paths
  if(view.reason||!view.book)return null
  return {hero:s.hero,version:view.version,activeId:s.pathId||'',confirm,rows:HexBuildMatch.selectable(view)}
}
// 票号覆盖同英雄、同版本的重排。换局、切换适用范围或失联后旧按钮立即失效。
function currentChoice(model){
  const key=choiceSession
  return !!model&&(!key||key.ticket===ticket&&key.hero===model.hero&&key.version===model.version&&key.confirm===model.confirm)
}
function refreshChoice(){
  if(!choiceSession)return
  const model=journeyChoices()
  if(!currentChoice(model))return dismiss()
  HexExperienceChoice.render($('journeyChoice'),model)
}
function openJourneyChoice(){
  const model=journeyChoices()
  if(!model)return notify(paths.reason||'当前没有可跟踪的本局玩法')
  choiceSession={ticket,hero:model.hero,version:model.version,confirm:model.confirm}
  mountDialog(model.activeId?'改选流派':'选流派','<div id="journeyChoice"></div>')
  HexExperienceChoice.render($('journeyChoice'),model)
}
function chooseJourney(action,id){
  const model=journeyChoices()
  if(!currentChoice(model)){if(choiceSession)dismiss();return}
  if(id){
    if(model.confirm!==(action==='journeyChoose')||!model.rows.some(r=>r.id===id))return
    if(model.confirm)s.pathEdition=HexPaths.edition
    s.pathId=id
  }else if(model.activeId&&action==='setPath')delete s.pathId
  else return
  if(draftBound)setDraft(null)
  if(choiceSession)dismiss()
  paintWatch('',tab==='cards')
  rememberJourney()
}
function pathStrip(gear=false){
  if(journey){
    if(paths.manual||tab==='cards'&&$('journeyInline')?.childElementCount)return ''
    const model=journeyChoices()
    if(!model?.rows.length)return ''
    const scope=model.confirm?note('若本局为 26.24 常规海斗，可直接选择本局流派。'):''
    return scope+'<div class="blTools">'+model.rows.map(r=>btn(model.confirm?'journeyChoose':'setPath',esc(r.displayName||r.name),'smallBtn',r.id)).join('')+'</div>'
  }
  if(paths.reason&&!paths.confirm)return note(esc(paths.reason))
  const row=paths.active
  const title=paths.confirm?(draftBound?'待确认 · '+draftChoice.name:'流派未开启'):row?(paths.manual?'关注 · ':'自动 · ')+(row.displayName||row.name):'自动匹配流派'
  const brief=row?.flow&&HexExperience.brief(row,{scene:'main'})
  const tip=paths.confirm?paths.reason:s.buildWarning||(!row?(paths.selectionMissing?'关注的条件暂不可用，请重新核对':'可手动关注，确认核心后自动匹配'):
    row.flow?[brief.status,gear&&row.order.length?'参考 '+row.order.slice(0,2).join('、'):brief.detail].filter(Boolean).join(' · '):
    row.conflict||(gear&&row.gear.length?'装备示例 · '+row.gear.join('、'):'')||
    [row.hits.length?'核心 '+row.hits.join('、'):row.status,row.hits.length&&row.status!=='已有核心'?row.status:'',
      row.owned.length?'已购 '+row.owned.join('、'):'',row.inferred.length&&row.status!=='核心待核对'?'有推断待核对':''].filter(Boolean).join(' · '))
  return btn('paths',icon(row?.icon||'team')+'<span class="flex"><strong>'+esc(title)+'</strong>'+
    '<small>'+esc(tip)+'</small></span><span class="pathAction">'+(paths.confirm?'确认版本':'选流派')+icon('right')+'</span>','pathStrip')
}
function pathDialog(focus){
  if(paths.reason){
    return openDialog('确认海斗版本',note(esc(paths.reason))+(draftBound?
      note('已预选 · '+esc(draftChoice.name)+'，确认本局版本后生效。')+btn('draftForget','取消预选','minor'):'')+(paths.confirm?
      note('本机接口不一定返回补丁或活动规则。只在普通海克斯大乱斗使用本库。经典模式版、巅峰赛、活动局和其他补丁请保持关闭。')+
      btn('verifyPaths','本局是国服 26.24 常规海斗','primary wide')+btn('dismiss','暂不开启','secondary wide'):''))
  }
  const detail=row=>{
    const renderNames=(list,type)=>list.map(n=>{
      const owned=type==='装备'?row.owned.includes(n):row.held.includes(n)
      const marked=row.inferred.includes(n),offer=row.offered.includes(n)
      return '<span class="'+(owned?'pathHeld':offer?'pathOffer':marked?'pathGuess':'')+'">'+
        (owned?'✓ ':offer?'候选 · ':marked?'待核 · ':'')+esc(n)+'</span>'
    }).join('')
    const group=(type,list)=>list.length?'<div class="pathGroup"><b>'+type+'</b><div>'+renderNames(list,type)+'</div></div>':''
    const chosen=paths.active===row
    const open=focus?focus===row.id:chosen||!paths.active&&paths.rows[0]===row
    if(row.flow)return HexExperience.detail(row,{active:chosen,manual:paths.manual,open,favorite:row.favorite})
    const flag=row.offered.length&&!row.hits.length&&!row.inferred.length&&!row.conflict?'本轮相关':row.status
    return '<details class="pathItem legacyPath'+(chosen?' tracking':'')+'" name="paths" '+(open?'open':'')+'>'+
      '<summary>'+icon(row.icon)+'<strong class="flex">'+esc(row.name)+(row.hero?'<em>'+esc(row.hero)+'</em>':'')+
      '</strong><small class="'+(row.conflict?'warn':row.hits.length?'mint':'')+'">'+esc(flag)+'</small>'+icon('down')+'</summary>'+
      '<div class="pathBody"><p>旧版参考 · '+esc(row.tip)+'</p>'+group('核心任选',row.core)+group('搭配',row.side)+group('装备示例',row.gear)+
      '<p class="pathRisk">'+esc(row.conflict||row.risk)+'</p>'+
      btn('setPath',chosen&&paths.manual?'正在关注':'关注'+esc(row.name),'smallBtn accent',row.id,'',chosen&&paths.manual)+'</div></details>'
  }
  const list=[...paths.rows].sort((a,b)=>Number(b.id===focus)-Number(a.id===focus)||Number(paths.active===b)-Number(paths.active===a))
  openDialog('选择流派','<div class="pathVersion">'+esc(HexPaths.title)+' · '+esc(paths.version?'本局库 '+paths.version:'旧版路线')+'</div>'+
    flowUI.toolbar()+
    '<div class="pathAuto">'+btn('setPath',icon(paths.manual?'team':'check')+' 自动匹配','smallBtn '+(paths.manual?'':'accent'),'')+
    '<span class="flex">'+esc(paths.manual?'关注中 · '+(paths.active.displayName||paths.active.name):paths.auto?'当前 · '+(paths.auto.displayName||paths.auto.name):'等待核心强化')+'</span></div>'+
    (list.map(detail).join('')||message('当前英雄和词库没有可用路线。'))+
    note('关注只对本局有效，不改变历史评分和卡位。候选与推断不计为已选。流派条件按各条说明核对。')+
    (list.some(r=>!r.flow)?note('兼容的旧版路线沿用核心任选与装备示例。新版的必需强化、装备和试算均逐项列明。'):'')+
    (s.mode?btn('pausePaths','本局关闭流派','secondary wide'):''))
}
function pathBadge(info){
  if(!info)return ''
  return '<span class="pathTag '+(info.conflict?'caution':info.focus?'related':'')+'">'+
    esc(info.conflict||(info.row.displayName||info.row.name)+(info.focus?' · '+info.role:''))+'</span>'
}
function cardFace(r,custom,observing=false){
  const best=r.score!==null&&r===res.cards[0]
  const low=r.games>0&&r.games<D.lowSample
  const quality=rarity[D.rarities[r.name]]||'强化'
  const guide=HexInsights.cardGuide(r,s)
  const info=HexPaths.card(paths,r.name)
  const cue=!low&&r.grade&&info?.cue
  const change=movement(r)
  const body=`<span class="faceTop">${badge(r.grade)}<span>${quality}</span></span>
    ${seal(r.name)}<span class="cardTitle">${esc(r.name)}</span>
    ${pathBadge(info)}
    <span class="faceReason">${esc(guide.rule||cue||guide.history||guide.why)}${change?'<br>'+change:''}</span>
    ${observing?'':`<span class="faceRate">${r.grade?'<span>历史</span>胜率 '+rate(r.rate):'暂无评级'}</span>
    <span class="faceSample ${low?'warn':''}">${esc(guide.sample)}</span>`}`
  const take=custom?'记为已选':'补记已选'
  return `<article class="augment ${best?'best':''}" data-grade="${r.grade||''}" data-base-grade="${r.baseGrade||''}">
    ${btn('details',body,'face',r.name)}
    ${observing?'':btn('pick',icon('plus')+take,'take',r.name,take+' · '+r.name)}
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
  const reason=HexInsights.cardGuide(row,s).rule
  const context=reason==='敌方多前排'?tanks.map(p=>p.name).join('、')+'都是前排':reason
  const diff=row.score-row.baseScore
  return btn('details',icon('lens')+`<span class="flex"><strong>${esc(row.name)}　${movement(row)||'本局适配'}</strong><small>${esc(context)}，价值分 ${delta(diff)}</small></span>`+icon('right'),'insight',row.name)
}
function undoButton(){
  return M.canUndoPick(s)&&!partialSlots?btn('undoPick',icon('undo')+' 撤销上次选择','minor mint'):''
}
// 面板消失不等于选卡。复用识别时冻结的原始卡位和分数，仅在本局允许主动补记。
function missedOffer(){
  if(s.source!=='本机对局'||s.candidates.length||partialSlots||s.picked.length>=5)return null
  const offer=analysis.recentOffer()
  return offer&&offer.round===s.picked.join('|')&&offer.band===s.band&&offer.show===s.showId?offer:null
}
function supplement(offer){
  return note(journey?'最近一排 · 保留当时评级。只有选择与记录不符时才需要更正。':'以下为识别时的评级。点实际选中的卡补记，后续推荐会立即更新。')+
    '<div class="chips">'+offer.candidates.map((n,i)=>btn('supplement',(i+1)+'　'+esc(n)+' '+badge(offer.cards.find(c=>c.name===n)?.grade),'smallBtn',n,(journey?'更正已选 · ':'补记已选 · ')+n)).join('')+'</div>'
}
function pendingBoard(){
  const groups=M.sharedChoices(s,boardSlots)
  if(!groups.length)return ''
  return groups.map(g=>note('计分板第 '+(g.slot+1)+' 格共用图标或图案相近，'+(journey?'暂未计入已选。':'点实际选中的强化确认。'))+
    '<div class="chips">'+g.names.map(n=>btn('confirmBoard',icon('plus')+esc(n),'smallBtn accent',n)).join('')+'</div>').join('')
}
function journeyCards(){
  const current=autoCandidates&&[3,4].includes(s.candidates.length)&&!partialSlots
  const cards=current?s.candidates.map(n=>res.cards.find(r=>r.name===n)).filter(Boolean):[]
  const row=paths.manual&&paths.active?.flow?paths.active:null
  const rule=showNow()
  const offer=cards.length===s.candidates.length&&cards.length?
    block('本轮候选 · '+cards.length+' 张')+'<div class="hand hand'+cards.length+'">'+cards.map(r=>cardFace(r,true,true)).join('')+'</div>':
    partialSlots?block('本轮候选 · 部分待核对')+'<div class="hand hand'+partialSlots.length+'">'+
      HexHUD.previewSlots(s,partialSlots).map(({row,name,note})=>row?cardFace(row,true,true):
        '<article class="augment"><div class="face pendingFace"><span class="faceTop">'+badge()+
        '<span>'+(name?'重名':'待识别')+'</span></span><span class="cardTitle">'+esc(name||'识别中')+
        '</span><span class="faceReason">'+esc(note).replace(/待核对$/,'<wbr>待核对')+'</span></div></article>').join('')+'</div>':''
  const paused=pausedByUser&&!autoOn?btn('resumeAuto','恢复画面观察','minor wide'):''
  const picked=s.picked.filter(n=>!s.rounds.some(r=>r.inferred&&r.name===n))
  const inferred=s.picked.filter(n=>!picked.includes(n))
  const description=!row&&paths.manual?block(esc(paths.active.displayName||paths.active.name))+note(esc(paths.active.tip)):''
  const progress=row?'':pathStrip()+description
  const cue=!current&&rule?note(esc(rule.name+' · '+rule.tip)):''
  const keys=!partialSlots&&paths.rows?.some(r=>r.flow&&r.eligible)&&!flags.failed.includes('F')&&autoOn?
    '<small class="blLine">'+esc(keyName('F'))+' 可在游戏里改选流派</small>':''
  return '<section class="journeyView">'+paused+offer+progress+cue+keys+
    (!row&&picked.length?note('已确认 · '+esc(picked.join('、'))):'')+
    (!row&&inferred.length?note('待核对 · '+esc(inferred.join('、'))):'')+'</section>'
}
function journeyInspect(){
  if(!online||!s.observation?.fresh)return connection()
  const row=paths.active
  const choices=s.candidates.map(n=>btn('pick',esc(n),'smallBtn',n)).join('')
  const patch=s.cardPatch||D.version
  const offer=missedOffer()
  openDialog('跟局来源与纠错',
    note('城邦和强化会随可核实的读数更新，未读到也会继续跟局。编辑时暂停画面观察，关闭后恢复。')+
    '<details class="sourceMore" id="cityCorrection"><summary>城邦 · '+esc(showNow()?.name||'未读到')+' · 可更正</summary>'+
      showField(patch,s.showId,true)+'</details>'+
    btn('connection','版本和读取权限','secondary wide')+
    (row?.flow?btn('buildTrack','查看面板与修正条件','secondary wide',row.id):'')+
    block('选卡记录',btn('rounds','选卡复盘','minor'))+
    '<details class="sourceMore" id="pickCorrections"><summary>更正选卡记录（可选）</summary>'+
    chips('picked',s.picked)+pendingBoard()+undoButton()+
    (choices?block('修正本轮选择')+'<div class="blTools">'+choices+'</div>':'')+
    (offer?supplement(offer):'')+
    btn('more','核对候选','minor wide','candidates')+'</details>'+
    btn('autoStop','停止全程跟局','secondary wide'))
  bindShow(true,patch)
}
function cardView(){
  if(journey)return journeyCards()
  const custom=s.candidates.length>0, demo=s.source==='示例局'
  const edit=btn('more',icon('edit')+(custom?'改候选':s.rounds.length?'填下一轮':'填候选'),'smallBtn '+(custom?'':'accent'),'candidates')
  const scan=host?(live&&pausedByUser?btn('resumeAuto',icon('scan')+'恢复自动识别','smallBtn accent'):
    btn('connection',icon('scan')+(autoOn?'自动已开':'自动识别'),'smallBtn')):''
  const practice=btn('trial','识别演练 '+icon('right'),'minor')
  const quick=hasLaunch&&!home&&!journey&&!live
  const actions=`<div class="tools">${quick?btn('fullAsk','跟局首页','smallBtn accent'):live?'':practice}${edit}${quick?'':scan}</div>`
  const offer=missedOffer()
  // 评分顺序用于同档比较，手动和识别的牌面都保持原位置。参考榜没有实际卡位。
  const cards=custom?s.candidates.map(n=>res.cards.find(r=>r.name===n)).filter(Boolean):res.cards
  const picked=block('已选强化',btn('rounds','选卡复盘 '+icon('right'),'minor'))+chips('picked',s.picked)
  const guesses=s.rounds.filter(r=>r.inferred).map(r=>esc(r.name))
  const start=demo?`<div class="demoActions">${btn('new',icon('plus')+' 开始我的对局','smallBtn accent')}${quick?practice:resumeButton()||'<span>可直接换英雄开始</span>'}${quick?resumeButton():''}</div>`:''
  const versionHint=s.cardPatch&&s.cardPatch!==D.version?note('本局词库 '+esc(s.cardPatch)+' · 统计包 '+esc(D.version)+'，仅记录卡名，暂停符文评分。'):
    !E.compatiblePool(D,s)?
    note('当前模式或客户端补丁与常规统计包不同，暂停符文评分。'):''
  const choices=cards.length?`<div class="hand hand${cards.length}">${cards.map(r=>cardFace(r,custom)).join('')}</div>`:message('当前没有可比较的样本。')
  return `<div class="comparison"><section>`+
    block(custom?'候选强化':offer?'最近候选 · '+clock(offer.time):'高价值强化',actions)+
    (live?`<div class="spread scanline"><span id="scanState">${esc(scanLabel())}</span>${practice}</div>`:'')+
    (offer?supplement(offer)+block('高价值强化'):'')+
    (showNow()?note(esc(showNow().name+' · '+showNow().tip)):'')+versionHint+
    (!custom&&!versionHint?note(liveCount()===1?esc(s.hero)+'强化参考榜，已考虑装备和已选强化。'+
      (watching?'展开选卡面板后自动对比候选。':'填入本轮候选后可逐张对比。'):'以下为参考榜，填入当轮候选后可逐张对比。'):'')+
    pathStrip()+choices+analysisNote(cards)+
    `<div class="spread cardLinks">${btn('browse','全符文数据 '+icon('right'),'minor')}${custom?coachLink('cards','对比候选'):''}${btn('about',icon('info')+' 评级说明','minor')}</div></section>
    <section class="summary">${picked}${pendingBoard()}${undoButton()}${guesses.length?note('推断待核对 · '+guesses.join('、')):''}
    <div class="contextLinks">${block('本局信息')}
    ${btn('tab',icon('gear')+' 已购装备 '+`<span class="flex">${esc(s.items.join('、')||'添加装备')}</span>`+icon('right'),'contextRow','gear')}
    ${btn('tab',icon('team')+' 敌方阵容 '+`<span class="flex">${esc(s.red.map(p=>p.name).filter(Boolean).join('、')||(live?'暂无敌方英雄':'添加英雄'))}</span>`+icon('right'),'contextRow','team')}</div>
    ${start}</section></div>`
}
function gearView(){
  const row=(g,i,blockName)=>`<div class="listrow"><span class="num">0${i+1}</span><div class="flex"><strong>${esc(g.name)}</strong><small>${esc(g.reason)}</small></div>
    ${blockName==='gear'?`<div class="metric"><b>${rate(g.rate)}</b><small>${count(g.games)} 局</small></div>`:''}
    ${live?'':ib('buy','plus','记为已购 · '+g.name,'bordered',g.name)}</div>`
  const h=M.getHero(s.hero)
  const {skipped}=E.equipment(D,s)
  return block('推荐 · '+styles[prefs.style],`<div class="tools">${btn('plan','导出方案','smallBtn')}${btn('build',icon('settings')+'推荐设置','smallBtn accent')}</div>`)+
    block('已购装备',live?'<small>本机同步</small>':btn('more','编辑 '+icon('right'),'minor','items'))+(live?(s.items.length?note(s.items.map(esc).join(' · ')):note('暂未识别到已购装备')):chips('items',s.items))+
    pathStrip(true)+block('装备建议','<div class="tools">'+coachLink('gear','出装取舍')+btn('tab','调整强化 '+icon('right'),'minor','cards')+'</div>')+
    (res.gear.map((g,i)=>row(g,i,'gear')).join('')||message('没有更多常用装备建议。'))+
    (skipped.length?note(skipped.map(r=>esc(r.name)+' · '+esc(r.reason)).join('<br>')):'')+
    block('对策出装',btn('tab','调整敌方阵容 '+icon('right'),'minor','team'))+
    (res.counters.map((g,i)=>row(g,i)).join('')||message(prefs.counters?'当前没有明显的针对项，可补充对方英雄。':'已在推荐设置中关闭对策装备。'))+
    note('胜率为全体持有该装备的历史胜率，受出装时机和局势影响。'+(live?'仅同步已知成装和散件。':'点击加号仅在本机记录。'))+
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
    '<details class="blFold"><summary>用一句话填写偏好 · 仅本地</summary>'+
    '<input id="prefIdea" aria-label="填写偏好" maxlength="400" placeholder="例如 偏好生存，优先凛冬之临，关闭对策">'+
    btn('prefFill','填入草稿','smallBtn accent')+'<p id="prefResult" role="status"></p></details>'+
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
      const state=s.hero?s:M.demo(),r=E.card(D,state,slot.name)
      const guide=HexInsights.cardGuide(r,state)
      return btn('tryPick',`<small>0${i+1}</small><b>${esc(slot.name)}</b><strong>${badge(r.grade)}</strong><span>${esc(guide.why)}</span><span>${esc(guide.sample)}</span>`,'trialCard',i)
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
  const count=liveCount()
  const side=k=>block(k==='blue'?'我方阵容':'敌方阵容')+
    `<div class="slots ${k}">${s[k].map((p,i)=>live&&!p.name?'<button class="slot" disabled>空位</button>':
      btn('hero',`<strong>${esc(p.name)||icon('plus')}</strong><small>${i===0&&k==='blue'?'自己':esc(E.profile(M.getHero(p.name))[0]||'待选')}</small>`,'slot',k+':'+i)).join('')}</div>`+note(t[k].map(esc).join(' · '))
  return teamTabs()+block('阵容胜率估计','<div class="tools">'+coachLink('team','阵容解读')+btn('about',icon('info')+' 计算说明','minor')+'</div>')+
    (count&&count<10?note('当前对局共 '+count+' 人，仅完整 5v5 估算阵容胜率。强化和出装可正常推荐。'):
      `<div class="vs"><div class="spread"><strong>我方 ${rate(t.rate)}</strong><b>VS</b><strong>敌方 ${rate(t.rate===null?null:100-t.rate)}</strong></div>
      <div class="rail ${t.rate===null?'neutral':''}"><i style="width:${t.rate??50}%"></i></div>${note(t.reasons.map(esc).join(' · '))}</div>`)+
    side('blue')+side('red')+block('五人组合建议',btn('more',icon('plus')+' 候补池','smallBtn','bench'))+
    (s.bench.length?chips('bench',s.bench):note('添加候补英雄，与我方已选英雄一起比较组合。'))+
    E.draft(D,s).map((r,i)=>`<div class="route"><b class="mint">${i+1}</b>　${r.names.map(esc).join(' / ')}<small>${esc(r.reason)}</small></div>`).join('')
}
function teamTabs(){
  const count=liveCount()
  return `<div class="bands teamTabs">${btn('tab','阵容分析',tab==='team'?'chosen':'','team')}${btn('tab',count&&count<10?'玩家表现':'十人表现',tab==='ten'?'chosen':'','ten')}</div>`
}
function tenView(){
  return teamTabs()+block(recent?'近期表现分':'本局表现分',btn('scoreMode',recent?'查看本局':'查看近期','smallBtn'))+
    note(recent?'点选英雄，粘贴该玩家的近期 KDA。只用你录入的记录，缺少数据时不估分。':'点选玩家可补录数据。仅评估本局表现，不代表历史水平或隐藏分。')+
    ['blue','red'].map((key,index)=>{
      const rows=recent?s[key].map(p=>({name:p.name,...M.recentScore(p)})):res.players.slice(index*5,index*5+5)
      if(live&&!rows.some(r=>r.name))return ''
      const best=Math.max(...rows.map(p=>p.score??-1))
      return `<div class="scorehead ${key}">${index?'敌方':'我方'}<span>${recent?'场次 · 场均 K/D/A':'击杀 / 死亡 / 助攻'}</span><span>表现分</span></div>`+
        rows.map((r,i)=>live&&!r.name?'':btn('player',`<strong>${esc(r.name)||'选择英雄'}</strong><span>${esc(r.reason)}</span><b class="${best===r.score?'goldText':''}">${score(r.score)}</b>`,'scoreline',key+':'+i)).join('')
    }).join('')
}
const coachLink=(focus,label)=>btn('insight',icon('ai')+' '+label,'minor mint',focus)
function updateAnalysis(skip=false){
  const p=cfg[provider]||fallback[provider]
  analysis.update(s,res,{paths,provider,model:models[provider]||p.model,mode,limit,ready:!!p.ready,
    review:tab==='review'||tab==='ai'&&topic==='review',partial:!!partialSlots||s.candidates.length>0&&s.candidates.length<3,
    capture:autoCandidates,paused:modal.open||live&&!online,skip:skip||journey||home})
  if(unread){
    const entry=analysis.describe(unread)
    if(!entry.answer&&!entry.error)unread=''
  }
}
function aiMain(){
  const view=analysis.describe(topic)
  const {focus,rows,info}=view
  const tabs=Object.entries({auto:'跟随局面',cards:'选卡',gear:'出装',team:'阵容',review:'复盘'})
    .map(([key,label])=>btn('topic',label,key===topic?'chosen':'',key)).join('')
  const heading=focus==='cards'?info.recent?'历史候选':info.partial?'候选未齐':s.candidates.length?'本轮 '+s.candidates.length+' 张候选':'候选对比':
    focus==='gear'?'出装取舍':focus==='review'?'选卡复盘':'阵容分析'
  const signal=M.reading(s)
  const sub=focus==='review'?s.rounds.length+' 次记录':signal==='stale'?'读取中断':signal==='partial'?'装备栏缺读':[s.picked.length?'已选 '+s.picked.join('、'):'',s.items.length?'已购 '+s.items.join('、'):''].filter(Boolean).join(' · ')
  const body=rows.map(r=>`<div class="coachRow${r.highlight?' emphasis':''}"><strong>${esc(r.name)}</strong><span>${esc(r.detail)}</span><b>${esc(r.value)}</b></div>`).join('')
  const help=!view.ready?focus==='cards'&&!journey&&!rows.length&&!partialSlots?btn('more',icon('plus')+' 填写候选','smallBtn accent','candidates'):
    btn('tab','查看'+pages[focus]+icon('right'),'minor mint',focus):''
  return `<div class="bands coachTopics" role="group" aria-label="解读主题">${tabs}</div>
    <section class="coachReport">
      <div class="coachKicker">${icon(focus)} ${heading}${sub?' · '+esc(sub):''}</div>
      <h2>${esc(view.title)}</h2>
      ${focus==='gear'&&info.change?'<div class="coachDelta">'+esc(info.change)+'</div>':''}
      <p>${esc(view.summary)}</p>
      ${body?'<div class="coachRows">'+body+'</div>':''}
      ${view.details.map(d=>'<small>'+esc(d)+'</small>').join('')}${help}
    </section>`+aiActions(view)
}
function aiActions(view){
  if(mode==='local')return note(host?'仅用本机数据分析，不调用模型。':'离线解读已开启。桌面版还支持可选的模型分析。')
  const p=cfg[provider]||fallback[provider],custom=asked&&analysis.describe(view.focus,asked)
  if(custom&&!custom.answer&&!custom.pending&&!custom.error)asked=''
  const response=asked?custom:view
  const {waiting,pending,error,answer}=response
  const quota=mode==='auto'?' · 本局自动 '+view.used+'/'+limit:''
  const status=p.name+(p.ready?' · 已配置':' · 未配置')+quota
  const message=pending?'正在分析'+pages[view.focus]+'…':error||answer?.text
  const meta=error?'本次请求未完成':pending?'分析中':answer?(answer.automatic?'自动解读':'模型解读')+' · '+(models[provider]||p.model)+(clock(answer.at)?' · '+clock(answer.at):''):''
  const action=waiting?btn('cancel','取消'+pages[analysis.activeFocus()]+'分析','secondary'):
    view.answer&&!asked?btn('refresh',icon('ai')+' 重新分析','smallBtn','','重新请求模型，服务商可能计费'):
    btn('ask',icon('ai')+' '+esc(p.ready?view.action:'配置 AI 解读'),p.ready?'primary':'smallBtn accent','','',!view.ready)
  return (message?`<div class="response" role="status">${esc(meta)}${asked?'<small>'+esc(asked)+'</small>':''}<p>${esc(message)}</p></div>`:'')+
    `<div class="spread coachActions"><div class="flex"><small>${esc(status)}</small>${btn('preview','查看发送内容','minor')}</div>${action}</div>`+
    (mode==='auto'&&view.used>=limit?note('已达本局自动上限，可手动请求。'):mode==='auto'&&s.source==='示例局'?note('示例局只演示本地分析，模型需手动请求。'):
      p.ready?note(p.local?'仅发送至本机 Ollama。':mode==='auto'?'关键事件会发送匿名快照，服务商可能计费。':'点击分析会发送匿名快照，服务商可能计费。'):'')
}
function aiView(){
  const settings=host?btn('config',icon('settings')+' '+modes[mode],'smallBtn','','分析设置与模型'):''
  const top=block('本局解读 <span class="coachLocal"><i class="dot on"></i> 本地分析</span>',settings)
  if(!s.hero)return top+`<div class="start">${icon('ai')}<h2>选择英雄后自动解读局面</h2>${btn('hero',icon('plus')+' 选择英雄','primary','blue:0')}${resumeButton()}${btn('demo','体验示例局','minor')}</div>`
  lastReport=aiMain()
  return top+'<div id="coachMain">'+lastReport+'</div>'+
    (mode==='local'?'':`<details id="freeBox" ${freeOpen?'open':''}><summary>自由提问（可选）</summary>
    <textarea id="question" maxlength="360" aria-label="自定义问题" rows="2" placeholder="补充局面或输入其他问题，请勿填写个人信息或密钥。">${esc(prompt)}</textarea>
    <div class="spread">${btn('preview','预览提问','minor','custom')}${btn('ask','发送问题','secondary','custom','',analysis.busy())}</div></details>`)
}
function paintAnalysis(done){
  if(done?.automatic&&autoOn&&online)host.update(hints()).catch(fail)
  if($('applyConfig'))$('applyConfig').disabled=analysis.busy()
  if(done&&tab!=='ai'){
    unread=done.focus
    if($('aiUnread'))$('aiUnread').hidden=false
    notify(pages[done.focus]+(done.failed?'分析未完成，查看 AI 分析了解原因。':'解读已更新，可在 AI 分析查看。'))
  }
  if(tab==='ai'&&$('coachMain')){
    const body=aiMain()
    if(lastReport!==body){lastReport=body;$('coachMain').innerHTML=body}
    const custom=$('freeBox')?.querySelector('[data-a=ask]')
    if(custom)custom.disabled=analysis.busy()
  }
}
function render(reset=false,skip=false){
  res=analyze()
  updateAnalysis(skip)
  drawPage(reset)
}
function fitJourneyChoices(){
  const list=$('journeyInline'),page=$('page')
  if(!list?.firstElementChild||!list.getClientRects().length)return
  // 使用首屏余量。滚动不改变密度，也不因轮询把玩家拉回顶部。
  const top=list.getBoundingClientRect().top+page.scrollTop
  const space=page.getBoundingClientRect().bottom-top-2
  delete list.dataset.fit
  for(const layout of ['tight','tip','brief']){
    if(list.getBoundingClientRect().height<=space)break
    list.dataset.fit=layout
  }
}
new ResizeObserver(fitJourneyChoices).observe($('page'))
function journeyPanel(){
  refreshChoice()
  if(!journey||!$('autoPanel'))return
  const model=journeyModel()
  const source=$('autoPanel'),before=source.querySelector('.xpAuto')?.dataset.phase
  const reading=source.querySelector('details[open]')?.contains(document.activeElement)
  // 复盘由单独的快照摘要呈现，跟随栏只保留停止、警告和明细入口。
  const compact=tab==='review'&&model.phase==='ended'&&s.buildBook&&!s.legacyBuilds
  const row=tab==='cards'&&paths.manual&&paths.active?.flow?paths.active:null
  const hasOffer=!!(partialSlots||autoCandidates&&s.candidates.length)
  // 错过预选时直接比较并点选。出牌后优先保留原卡位，已指定后只显示本局构筑。
  const inline=tab==='cards'&&!paths.manual&&!hasOffer&&['start','battle','dead'].includes(model.phase)?journeyChoices():null
  const panel=HexExperienceAuto.render(source,compact?{...model,recap:true,hero:'',path:'',summary:'',show:''}:
    inline?.rows.length?{...model,compare:true}:model)
  HexExperienceChoice.render($('journeyInline'),inline)
  if(inline?.rows.length)queueMicrotask(fitJourneyChoices)
  const picked=s.picked.filter(n=>!s.rounds.some(r=>r.inferred&&r.name===n))
  const fold=HexExperienceJourney.render($('journeySteps'),{row,items:s.items,picked,
    inferred:s.picked.filter(n=>!picked.includes(n)),itemsKnown:s.observation?.itemsKnown,
    phase:model.phase,hasOffer})
  // 阵亡时优先展示出装和技能。只设置一次默认布局，主动打开的来源不会随轮询被收回。
  if(before!=='dead'&&model.phase==='dead'&&fold&&!reading)panel.querySelector('details').open=false
  return model.phase
}
let recapSource=null
function drawPage(reset=false){
  const page=$('page'),pos=reset?0:page.scrollTop
  chrome();heroStrip();hud()
  // 轮询重绘时只强调同名强化的实际评级变化，不能每 5 秒重复播放。
  const previous=new Map([...page.querySelectorAll('.augment')].map(el=>[el.querySelector('.face').dataset.v,el.dataset.grade]))
  page.dataset.tab=tab
  // 跟局摘要固定用同一节点，更新其他页时保留焦点、展开状态和明细滚动位置。
  const recap=tab==='review'&&s.observation?HexBuildRecap.model(s,paths):null
  if((journey||recap)&&!$('autoPanel'))page.innerHTML='<div id="autoPanel"></div><div id="journeySteps"></div><div id="journeyInline"></div><div id="journeyRecap"></div><div id="autoBody"></div>'
  const body=journey||recap?$('autoBody'):page
  if(!journey&&recap)$('autoPanel').replaceChildren()
  const phase=journeyPanel()
  const idle=['stale','idle','select'].includes(phase)
  const target=$('journeyRecap')
  if(target){
    if(!journey){$('journeySteps').replaceChildren();$('journeyInline').replaceChildren()}
    if(!recap||idle||recapSource!==s.buildBook)HexExperienceRecap.render(target,null)
    if(recap&&!idle)HexExperienceRecap.render(target,recap)
  }
  // 同英雄的另一局或另一份手动存档也会重建锁定书，不能继承上一份展开状态。
  recapSource=recap&&!idle?s.buildBook:null
  $('strip').hidden=idle
  body.innerHTML=idle&&['cards','gear','review','team','ten'].includes(tab)?
    '<div class="start">'+icon('logo')+'<h2>'+(phase==='select'?'跟随本人英雄':phase==='stale'?'正在重新连接':'已开启全程跟局')+'</h2>'+
      note('选人时自动展开，进局后自动收起。缺少可靠读数的条件会保留待核。')+btn('connection','查看读取范围','minor')+'</div>':
    !s.hero && ['cards','gear'].includes(tab)?
   `<div class="start">${icon('logo')}<h2>选择这局的英雄</h2>${note('输入名字、外号或拼音，即可离线比较符文与装备。')}${btn('hero',icon('plus')+' 选择英雄','primary','blue:0')}${btn('buildBrowse','浏览流派图鉴','minor')}${resumeButton()}${btn('demo','体验示例局','minor')}</div>`:
    ({cards:cardView,gear:gearView,team:teamView,ten:tenView,review:reviewView,ai:aiView})[tab]()
  for(const el of page.querySelectorAll('.augment')){
    const before=previous.get(el.querySelector('.face').dataset.v)
    if(before&&el.dataset.grade&&before!==el.dataset.grade)el.classList.add('rerated')
  }
  page.scrollTop=pos
}
function about(){
  openDialog('数据与算法',`<div class="readme">
    <b>${D.version===HexPaths.patch?esc(HexPaths.title)+' · ':''}数据 ${esc(D.version)}　·　${esc(D.date)}</b>
    <p>AramHex / czgreat　CC BY-NC 4.0<br>国服七区 ${D.matches.toLocaleString('zh')} 场有效对局，${D.champions.length} 位英雄。分段由数据源估计。统计数据为历史抽样。桌面端可单独同步识别词库。</p>
    <b>海斗镜评级</b><div class="scale">${Object.entries(grades).map(([g,label],i)=>`<div>${badge(g)}${label}<small>${['≥65','55–64.9','45–54.9','35–44.9','&lt;35'][i]}</small></div>`).join('')}</div>
    <p>以英雄和分段样本计算基础评级，再按已选强化、装备和阵容调整本局评级。同档按价值分比较，候选保持原位。缺少有效样本时不评级。等级为本地参考，不能预测单局结果。</p>
    <b>强化胜率和价值分</b><p>胜率按英雄、分段和强化分别统计。该档无数据时显示全体。先计算与同英雄基准相差的百分点，再乘以场次 ÷（场次 + 300），叠加适配分。价值分以 50 为中心，每个调整后的点折算 3 分。低于 ${D.lowSample} 局要谨慎比较。评分和胜率是两个不同的指标。</p>
    <b>阵容与十人评分</b><p>用双方英雄历史胜率和前排、开团、伤害结构估算阵容，五人组合枚举候补池。估计值没有经过实战概率校准。玩家表现分依据本局 KDA、参团和可选的输出、经济、承伤，详见随包算法说明。</p>
    <b>用途与隐私</b><p>个人非商用离线分析，未获 Riot 或腾讯授权。请先确认所在区服规则。本机识别可离线使用。手动检查或开启自动同步后会访问 GitHub。只有主动请求或开启自动模式后，才会向所选模型发送匿名快照。未读取或重现 HexBox 的付费算法。</p></div>`)
}
function reviewView(){
  const key=s.rounds.length?analysis.describe('review'):null
  return block('选卡复盘',btn('history',icon('history')+' 本机复盘','smallBtn'))+
    (key?.ready?btn('insight',icon('ai')+'<span class="flex"><strong>'+esc(key.title)+'</strong><small>'+esc(key.summary)+'</small></span>'+icon('right'),'insight reviewInsight','review'):'')+
    (s.picked.length&&!(s.observation&&s.buildBook)?note('当前已选　'+s.picked.map(esc).join('、')):'')+
    flowUI.review()+roundList()+undoButton()+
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
    return `<section class="round">${block('第 '+(i+1)+' 次 · '+esc(r.name),r.board?'<b class="mint">计分板识别</b>':r.inferred?'<b class="warn">推断</b>':'')}
      <small>${esc(bands[r.band])}${r.version?' · 统计 '+esc(r.version):' · 旧版记录'}</small>
      ${r.inferred?`<div class="row">${btn('confirmGuess','确认选择','smallBtn accent',i)}${btn('undoGuess','撤销推断','minor',i)}</div>`:''}
      ${r.board?btn('undoOwned','撤销识别','minor',i):''}
      ${options||note('当时未录入候选。')}${info}</section>`
  }).join('')||message(s.observation?'暂无可回看的选卡记录。未识别到的选择仍为未知。':'还没有记录选卡。录入当轮候选并记为已选，即可在这里回看。')
}
function rounds(){
  openDialog('选卡复盘',note('推断来自卡面点击和面板消失。计分板识别来自本人已选图标。撤销后本局不会从计分板自动加回该卡。')+
    roundList()+note('当前已选　'+(s.picked.map(esc).join('、')||'无'))+undoButton())
}
function details(n){
  const r=E.card(D,s,n)
  const route=HexPaths.card(paths,n)
  const related=route?btn('paths',icon(route.row.icon)+'<span class="flex"><strong>'+esc((route.row.displayName||route.row.name)+' · '+route.role)+
    '</strong><small>'+esc(route.conflict||route.cue||route.row.tip)+'</small></span>'+icon('right'),'pathStrip',route.row.id):''
  const guide=HexInsights.cardGuide(r,s)
  const tip=HexInsights.tradeoff(r,s)
  const source=r.band===s.band?'采用'+bands[r.band]+'样本':bands[s.band]+'缺少可比数据，改用全体样本'
  const stats=M.getHero(s.hero)?.augments[n]
  const records=r.grade?r.games.toLocaleString('zh-CN')+' 局中 '+stats[r.band][0].toLocaleString('zh-CN')+' 胜':''
  const metric=(label,g,value)=>`<div class="ratingMetric">${badge(g)}<span>${label}<small>价值分 ${score(value)}</small></span></div>`
  const comparison=r.grade?
    `<div class="ratings">${metric('基础评级',r.baseGrade,r.baseScore)}${icon('right')}${metric('本局评级',r.grade,r.score)}</div>`+
    block('评分依据')+
    note(source+'。'+esc(s.hero)+'持有该强化的 '+records+'，胜率 '+rate(r.rate)+'，与英雄基准 '+rate(r.baseRate)+' 相差 '+delta(r.delta)+' 个百分点。')+
    (guide.detail?`<p class="notice sampleNote">${esc(guide.detail)}</p>`:'')+
    (r.adjustment?note(esc(guide.rule)+'，本局价值分变化 '+delta(r.score-r.baseScore)+' 分。'+esc(tip)):
      note('本局未触发额外加减分。'+(guide.detail?'选卡分数相近时，优先考虑和现有装备、已选强化的配合。':''))):
    message('暂无评级 · '+esc(guide.why))+note(esc(guide.detail))
  const unavailable=s.picked.includes(n)||s.candidates.length&&!s.candidates.includes(n)
  openDialog(esc(n),related+comparison+block('分段胜率 · '+esc(s.hero))+
    Object.entries(bands).map(([k,label])=>{
      const x=r.versionMismatch?null:stats?.[k]
      return `<div class="spread route"><b>${label}</b><span>${x?count(x[1])+' 局'+(x[1]<D.lowSample?' · 样本少':''):'无样本'}</span><strong class="mint">${rate(x?.[0]/x?.[1]*100)}</strong></div>`
    }).join('')+note('胜率来自历史样本，不能保证单局收益。')+
    (journey?note('跟局会在读到本人强化后更新，选择仍在游戏中进行。'):
      btn('pick',unavailable?(s.picked.includes(n)?'已记录':'不在本轮候选中'):icon('plus')+(s.candidates.length?' 记为已选':' 补记已选'),'primary wide',r.name,'',unavailable)))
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
function config(which=provider,choice=mode,budget=limit){
  configId=which
  const p=cfg[which]||fallback[which]
  openDialog('分析设置',`<label>解读方式<select id="coachMode">${Object.keys(modes).map(k=>`<option value="${k}" ${choice===k?'selected':''}>${modes[k]}</option>`).join('')}</select></label>
    <p class="note" id="modeHint"></p>
    <div id="serviceFields">
    <label>模型服务<select id="provider">${Object.keys(fallback).map(k=>`<option value="${k}" ${which===k?'selected':''}>${esc(fallback[k].name)}</option>`).join('')}</select></label>
    <label>模型 ID<input spellcheck="false" maxlength="100" id="model" value="${esc(models[which]||p.model)}"></label>`+
    (p.local?note('本机兼容接口 127.0.0.1:11434。模型 ID 必须与已安装的 Ollama 模型一致。'):
      `<label>API Key<input type="password" autocomplete="off" maxlength="1024" id="apiKey" placeholder="${p.ready?'已配置，留空沿用':'仅在此窗口输入'}"></label>
      <label class="check"><input type="checkbox" id="remember" ${p.saved?'checked':''}> 用本机系统加密记住新密钥</label>`+
      note('留空只改模型。保存方式随新密钥生效。密钥绑定当前服务商，默认仅本次运行有效。'+(p.saved?' 当前已加密保存。':p.ready?' 当前仅会话有效。':''))+
      (p.ready?btn('forget','删除此服务的密钥','minor danger'):'')
    )+note(esc(p.url||'请在 Windows 桌面版配置。'))+
    `<div id="autoFields"><label>每局自动请求上限（1–20 次）<input id="autoLimit" type="number" min="1" max="20" step="1" required value="${esc(budget)}"></label>
    <div class="notice">本次运行中，阵容就绪、完整候选、选定强化、关键装备变化和打开复盘时，会向${p.local?'本机 Ollama':'所选服务商'}发送匿名局面和对应分析任务。不会自动发送自由提问。失败或取消也计次，手动请求另计。${p.local?'':'云服务可能计费。'}</div>
    <label class="check"><input type="checkbox" id="consent"> 我同意本次运行自动发送，重启后关闭</label></div></div>`+
    (analysis.busy()?btn('cancel','取消进行中的分析','secondary wide'):'')+
    btn('applyConfig','保存设置','primary wide','','',!host||analysis.busy()))
  const draw=()=>{
    const value=$('coachMode').value
    $('serviceFields').hidden=value==='local'
    $('autoFields').hidden=value!=='auto'
    $('modeHint').textContent=value==='local'?'只显示本地解读，不调用模型。':
      value==='smart'?'先给出本地解读，点击分析才发送匿名快照。无需输入问题。':'从下一次关键变化开始自动解读。相同局面复用结果，示例局不自动发送。'
  }
  $('coachMode').onchange=draw
  $('provider').onchange=()=>config($('provider').value,$('coachMode').value,$('autoLimit').value)
  draw()
}
function displayReport(){
  if(!autoOn)return ''
  const previous=cardReport&&cardReport.value!==evidence?reportEntry(cardReport.value,cardReport.time):''
  return reportEntry(evidence)+previous
}
function reportEntry(v,time=''){
  if(!v)return note(graphics?'最近一次前台显示　'+esc(videoStatus()):'等待前台游戏画面。切回游戏一次后，可在这里查看显示诊断。')
  if(!v.source)return note('已检测到 '+v.width+' × '+v.height+' 游戏窗口，尚未收到采集帧。')
  const signal=v.signal===null?'系统信号未知':v.signal?'有 D3D 全屏信号':'无 D3D 全屏信号'
  const draw={layout:'Electron 已布局，显示待核实',dcomp:'DirectComposition 已提交',layered:'分层窗口已提交'}[v.submitted]
  const fallback={timeout:'原生响应超时',process:'原生进程异常',start:'原生启动失败'}[v.nativeError]
  const check={checking:'核对中',readback:'匹配到提示标记',missing:'原生标记未检出',unknown:'有效帧不足'}[v.visibility]
  const lines=[
    ['前台窗口',v.width+' × '+v.height+' · '+(v.covers?'铺满屏幕':'未铺满')+' · '+signal],
    ['采集',[v.source,v.blank?'持续缺少细节':'已收到帧',v.dxError&&'DXGI '+v.dxError].filter(Boolean).join(' · ')],
    ['识别与评级',v.columns?'认出 '+v.recognized+'/'+v.columns+' 张 · 有评级 '+v.graded+' 张':'无当前候选'],
    ['提示层',v.hidden?'已临时隐藏':[draw||(v.renderer==='starting'?'原生启动中':'等待绘制'),fallback,v.restarted?'已重建':''].filter(Boolean).join(' · ')],
    ['画面回读',check||'未核实'],
    ['显示器','需本人在游戏画面中确认']
  ]
  if(v.timing){
    const {sampleMs,ocrMs,scoreMs,firstMs,first}=v.timing
    const ms=n=>n?n+' ms':'<1 ms'
    const phase={layout:'布局',dcomp:'DComp 提交',layered:'分层提交'}[first]
    lines.splice(2,0,['确认帧',ms(sampleMs)+'，含 OCR '+ms(ocrMs)])
    if(scoreMs!==undefined)lines.splice(4,0,['认卡后','至评分 '+ms(scoreMs)+(phase?' · 至'+phase+' '+ms(firstMs):'')])
  }
  const title=time?'上次选卡 · '+new Date(time).toLocaleTimeString('zh-CN',{hour12:false}):'最近一次前台显示'
  return '<details class="displayReport'+(time?' history':'')+'"><summary>'+esc(title)+' · '+esc(v.source)+' · '+esc(check||'未核实')+'</summary><dl>'+
    lines.map(([k,value])=>'<dt>'+k+'</dt><dd>'+esc(value)+'</dd>').join('')+'</dl></details>'
}
function assistPanel(){
  const box=$('assistPanel')
  if(!box)return
  if(!autoOn){
    box.innerHTML=note('开启自动识别后可复制全屏链接，在 Win + G 中固定评级面板。')
    return
  }
  const stop=assistOn?btn('gameAssist','关闭全屏链接','minor danger','stop','',assistBusy):''
  const copy=btn('gameAssist',assistOn?'重新复制全屏链接':'复制全屏链接','secondary','copy','',assistBusy)
  const launch=assistOn?btn('gameAssist','打开游戏栏','secondary','open','',assistBusy):''
  box.innerHTML=block('Win + G · 全屏提示',stop)+
    note('复制时仅在本机开启临时服务。链接在本次自动识别期间有效，关闭链接、停止自动识别或退出海斗镜后失效。请勿分享。')+
    '<div class="spread">'+copy+launch+'</div>'+
    (assistOn?note('<span class="mint">链接已复制 · 服务运行中</span>'):'')+
    (assistError?'<p class="note" role="alert">'+esc(assistError)+'</p>':'')+
    note('Windows 11 需已安装 Edge Game Assist。点「打开游戏栏」或按 Win + G，粘贴链接，看到「已连接」后固定到上方并开启点击穿透。关闭此面板，切回游戏核对评级。若仍不可见，可手动切换无边框或切出看最近候选。')
}
async function changeAssist(command){
  if(!autoOn||!host?.gameAssist||assistBusy)return
  assistBusy=true;assistError='';assistPanel()
  try{
    const running=await host.gameAssist(command)
    if(command==='open')return
    assistOn=autoOn&&running===true
  }catch(e){
    if(command==='copy')assistOn=false
    assistError=e.message
  }finally{assistBusy=false;assistPanel()}
}
function showField(patch,selection,current){
  const shows=HexShows.list(patch)
  if(!shows.length)return note('本版本暂无核实的演出规则，按画面识别。')
  const opening=current&&journey&&HexShows.get(patch,s.observation?.openingId)
  const rule=current&&journey&&!s.showManual?'':selection
  const label=journey?(opening?'自动 · '+opening.name:'自动识别'):'未指定'
  const prompt=journey?'开场标题与效果两次一致才采用。不确定时保留未知，不影响跟局。':'可选。未指定时直接识别三列或四列，不根据卡框推测城邦。'
  const frozen=journey&&current&&(!s.observation?.fresh||s.observation.ended)
  return '<label>'+(journey?'更正本局城邦':'本局演出 · 城邦规则')+'<select id="showRule"'+(frozen?' disabled':'')+'><option value="">'+esc(label)+'</option>'+
    shows.map(k=>'<option value="'+esc(k.id)+'" '+(rule===k.id?'selected':'')+'>'+esc(k.name)+'</option>').join('')+
    '</select></label><p class="note" id="showHint">'+esc(HexShows.get(patch,selection)?.tip||prompt)+'</p>'
}
function bindShow(current,patch){
  const field=$('showRule')
  if(!field)return
  field.onchange=()=>{
    const id=field.value
    if(current){
      if(journey){
        if(!HexObservation.correctShow(s,id,patch))return
      }else s.showId=id
      analysis.cancel(true);render()
      if(journey)rememberJourney()
    }
    else nextShow=id
    const rule=HexShows.get(patch,current?s.showId:id)
    $('showHint').textContent=rule?.tip||(journey?'自动识别，未读到时继续跟局。':'未指定时按画面识别。')
    if($('cityCorrection'))$('cityCorrection').querySelector('summary').textContent='城邦 · '+(rule?.name||'未读到')+' · 可更正'
  }
}
function connection(){
  const current=live&&s.source==='本机对局'&&(online||draftBound||(!draft.visible()&&!draftChoice))
  const patch=current?s.cardPatch||D.version:lexicon?.patch||D.version
  const selection=current?s.showId:nextShow
  const edition=current?s.pathEdition:nextPathEdition
  const allowPaths=patch===HexPaths.patch&&D.version===HexPaths.patch&&(!current||!paths.reason||paths.confirm)
  const confirmPaths=allowPaths?'<label class="check pathCheck"><input id="pathEdition" type="checkbox" '+
    (edition===HexPaths.edition?'checked':'')+'>本局是国服 26.24 常规海斗，开启流派</label>'+
    note('巨星之路 · 数据 16.24。活动局、巅峰赛和经典模式版请勿勾选。仅对本局有效。'):
    note('本局版本或模式不支持常规流派库。')
  const picker=showField(patch,selection,current)
  const panel=host?'<div id="sourcePanel">'+
    '<div class="spread"><strong class="mint">'+(autoOn?'自动识别中':live?'本机读取中':'自动识别 · Windows')+'</strong>'+
      (!home&&!journey&&hasLaunch?btn('fullAsk','跟局首页 '+icon('right'),'smallBtn accent'):'')+
      btn('trial','识别演练 '+icon('right'),'minor')+'</div>'+
    (autoOn?note('关闭此面板后恢复自动识别。切出游戏暂停观察。'+(flags.failed.includes('H')?'可在这里关闭自动。':keyName('H')+' 停止。')):
      note('每 5 秒只读本机对局。自动识别会在游戏前台读取卡面和计分板本人强化，短时观察卡面左键，推断选择并在本机保留最近快照。画面不保存、不上传。')+
      note((live?'':'连接会替换当前局面，请先保存。')+(mode==='auto'?'AI 自动解读已授权，关键变化会发送匿名局面，云端可能计费。':'当前不会自动请求 AI。'))+
      '<div class="usageRisk">Riot 开发者政策将展示强化符文胜率列为不予批准的用途。海斗镜未获官方批准，国服实战存在风险。建议离线复盘。</div>')+
    (lastError?note(esc(lastError)):'')+
    btn('toggleAuto',autoOn?'关闭自动，保留本机读取':live?'仅添加自动选卡识别':'仅允许读取对局和选卡识别','secondary wide')+
    (autoOn?'<button id="hideHints" data-a="hideHints" class="wide secondary">'+hintSwitch()+' · '+shortcut('J')+'</button>':'')+
    '<div class="spread sourceLinks">'+btn('toggleLive',live?'停止读取，保留快照':'仅开启本机读取','minor')+
    btn('controls',icon('settings')+' 局内设置','minor')+'</div></div>':
      note('预览版仅支持离线演练。')+btn('trial','识别演练 '+icon('right'),'secondary wide')
  const prior=draftChoice?'<div class="row"><small class="flex">预选 · '+esc(draftChoice.hero)+' / '+esc(draftChoice.name)+' · 仅同英雄确认后生效</small>'+btn('draftForget','取消预选','minor','source')+'</div>':''
  const following=client.state==='off'?'':'<div class="spread followSummary"><small>客户端选人跟随中'+(linkedRead?' · 同时停止本机读取':'')+'</small>'+btn('draftUnfollow','停止跟随','smallBtn')+'</div>'
  openDialog('对局来源',panel+following+controlWarning()+prior+
    displayReport()+
    '<details class="sourceMore" '+(journey?'id="journeyRules"':edition||selection||draftChoice?'open':'')+'><summary>'+(journey?'城邦与版本 · 可选更正':'本局规则与流派 · 可选')+'</summary>'+picker+confirmPaths+'</details>'+
    (host?.gameAssist?'<div id="assistPanel" aria-live="polite"></div>':'')+
    (host?'<details class="sourceMore"><summary>'+(journey?'自动记录与显示说明':'识别、补记和显示说明')+'</summary>'+
    note('单人和非满编自定义海斗局也能识别。卡面稳定后才观察点击，结合面板消失推断选择。换牌只更新变化列，共用图标要等文字确认。识别有误可在选卡复盘撤销。')+
    (journey?note('计分板自然出现时会自动核对本人强化。不必按键，证据不足保留推断。可用 '+keyName('F')+' 改选流派，阵亡时自动显示出装。'):
      note('漏记可按住 Tab 展开计分板，仅读取本人已选强化图标。显示「未确认选择」时，12 秒内按 Ctrl + Alt + 卡位数字补记，也可在选卡页点卡名。')+
      note('按提示用 '+keyName('K')+' 确认版本，'+keyName('F')+' 切换关注流派。阵亡时自动展开出装，平时按 '+keyName('G')+' 查看。仅开启本机读取时可用 '+shortcut('R')+' 单次识别。'))+
    note('Windows 全屏标记无法确认是否独占显示器。两种原生提示均未检出时，会尝试桌面窗口。'+fullscreenTip)+'</details>':'')+
    btn('dictionary','海克斯词库与更新','secondary wide')+btn('new','新建手动局','secondary wide'))
  assistPanel()
  if($('pathEdition'))$('pathEdition').onchange=e=>{
    const value=e.target.checked?HexPaths.edition:''
    if(current){
      s.pathEdition=value
      if(!value)delete s.pathId
      const message=value&&carryDraft(s)
      render()
      if(message){connection();if(!s.pathId)tell(message)}
    }
    else nextPathEdition=value
  }
  bindShow(current,patch)
}
const keyLabels={H:'停止自动 / 显隐主窗',P:'切换主窗穿透',R:'单次识别',J:'隐藏 / 恢复提示',K:'确认本局版本',F:'切换关注流派',G:'查看出装'}
function controlWarning(){
  const text=[flags.warning,flags.failed.length?'按键不可用 · '+flags.failed.map(keyName).join('、')+'。可在局内设置中更换。':'']
  return text.some(Boolean)?'<p class="warn">'+esc(text.filter(Boolean).join(' '))+'</p>':''
}
function controlsDialog(reset=false){
  const select=(options,current,id,label)=>'<select id="'+id+'" aria-label="'+label+'">'+
    options.map(k=>'<option '+(k===current?'selected':'')+'>'+k+'</option>').join('')+'</select>'
  const keys=Object.entries(keyLabels).map(([id,label])=>{
    const [,modifier,letter]=(reset?'Control+Alt+'+id:binding(id)).split('+')
    return '<div class="keyRow"><label for="letter'+id+'">'+label+'</label><span>Ctrl +</span>'+
      select(['Alt','Shift'],modifier,'mod'+id,label+'组合键')+'<span>+</span>'+
      select([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'],letter,'letter'+id,label+'字母')+'</div>'
  }).join('')
  const {scale=100,lift=0,left=false,quiet=false}=reset?{}:flags.controls||{}
  if(reset)host.previewHints(null).catch(fail)
  const slider=(id,name,value,min,max,step)=>'<label for="'+id+'">'+name+' <b class="mint" id="'+id+'Value">'+value+'%</b></label>'+
    '<input id="'+id+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'">'
  openDialog('局内设置',controlWarning()+block('提示位置与大小',btn('resetControls','全部恢复默认','minor'))+
    '<div class="hintTuning"><div>'+slider('hintScale','提示缩放',scale,80,125,5)+'</div>'+
    '<div>'+slider('hintLift','向上移动',lift,0,4,1)+'</div></div>'+
    '<label class="spread hintSide">状态与出装位置'+select(['右上','左上'],left?'左上':'右上','hintSide','状态与出装位置')+'</label>'+
    '<label class="check"><input type="checkbox" id="hintQuiet" '+(quiet?'checked':'')+'>平时隐藏状态条，保留待确认和出装提示</label>'+
    note('选卡提示始终对齐卡位。上移按画面高度计算，空间不足时自动缩小。Game Assist 面板请在游戏栏里调整。')+
    '<div class="previewActions">'+[3,4,0].map((count,i)=>btn('previewHints',['三列预览','四列预览','出装预览'][i],'smallBtn',count)).join('')+'</div>'+
    '<p id="hintPreview" class="note" role="status">当前屏幕模拟显示 5 秒，不读取游戏或保存设置。</p>'+
    '<details class="sourceMore" id="keyEditor"><summary>自定义快捷键</summary><div id="keyRows">'+keys+'</div>'+
    note('前三项全局生效，其他按键只在对应场景注册。按卡位补记固定为 Ctrl + Alt + 1–4。保存前会检查占用，请避开常用系统和游戏快捷键。')+
    '</details>'+btn('saveControls','保存局内设置','primary wide'))
  for(const id of ['hintScale','hintLift'])$(id).oninput=()=>$(id+'Value').textContent=$(id).value+'%'
}
function readDisplay(){
  return {scale:Number($('hintScale').value),lift:Number($('hintLift').value),
    left:$('hintSide').value==='左上',quiet:$('hintQuiet').checked}
}
async function previewHints(count){
  const label=$('hintPreview')
  if(!label)return
  const size=await host.previewHints(count,readDisplay())
  if(size)label.textContent='模拟预览 · '+size.w+' × '+size.h+' · 5 秒后收起，未保存'
}
async function saveControls(){
  if(!host||!$('keyRows'))return
  const keys=Object.fromEntries(Object.keys(keyLabels).map(id=>[id,'Control+'+$('mod'+id).value+'+'+$('letter'+id).value]))
  switching=true
  try{
    flags=await host.saveControls({...readDisplay(),keys})
    dismiss();render();notify('局内设置已保存')
  }catch(e){fail(e);$('err')?.scrollIntoView({block:'nearest'})}
  finally{switching=false}
}
function settings(){
  openDialog('悬浮窗设置',flowUI.toolbar()+(host?
    `<label>不透明度 <b id="opacity">${Math.round(flags.alpha*100)}%</b><input id="alpha" type="range" min="55" max="100" value="${Math.round(flags.alpha*100)}"></label>`+
    btn('lock',icon('lock')+' 鼠标穿透 · '+shortcut('P')+' 解除','wide secondary','','',flags.failed.includes('P'))+
    note(shortcut('H')+'　停止自动识别或显隐主窗<br>'+shortcut('R')+'　单次识别三张强化<br>按住顶部拖动，拉动边缘调整大小。')+
    controlWarning()+btn('controls',icon('settings')+' 局内设置与快捷键','primary wide')+
    btn('connection','对局来源与读取','secondary wide')+btn('dictionary','海克斯词库与更新','secondary wide')+btn('config','AI 分析设置 · '+modes[mode],'secondary wide')+btn('about','数据与算法','secondary wide'):
    btn('dictionary','海克斯词库与更新','secondary wide')+note('这是离线网页预览。桌面置顶、快捷键、对局读取、识别和模型服务需要 Windows 便携版。')+btn('about','数据与算法','secondary wide')))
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
  analysis.reset()
  topic='auto';prompt='';asked='';unread='';freeOpen=false
}
function dropCandidates(){
  partialSlots=null
  if(autoCandidates)s.candidates=[]
  autoCandidates=false
}
function resetWatch(){
  boardSlots=[];guessProof=boardProof=null
  dropCandidates();watching=false;watchNote='';fullSignal=false;graphics=evidence=cardReport=null;ticket++
}
// 只在关注、已选、装备、相关面板和结局变化时更新独立自动快照，永不挤掉手动记录。
function rememberJourney(checkpoint=false){
  if(!journey||!s.observation?.fresh||s.source!=='本机对局'||!s.hero||!E.compatiblePool(D,s))return
  const signature=HexBuildRecap.changeKey(s,checkpoint)
  if(signature===autoSignature)return
  try{
    saveAuto(true,signature)
  }catch(e){
    archiveIssue=e?.message||'未能保存自动快照'
    notify(archiveIssue)
  }
}
function endJourney(){
  if(!journey||!s.observation||s.observation.ended||s.source!=='本机对局')return
  // 结束事件和断开不同。最后成功的读数只作快照，不标记胜负，也不把断开期间的装备补齐。
  resetWatch()
  s.observation.ended=true
  online=false;lastError='';tab='review'
  if(!s.observation.fresh){
    // 恢复的只是本局已保存的可靠快照。没有同局快照时保留中断状态，绝不挪用上一局的资料。
    const archived=inferredSave?.state
    if(s.captureId&&s.captureId===archived?.captureId&&archived.hero===s.hero&&archived.observation?.fresh){
      s=structuredClone(archived)
      s.source='本机对局'
      s.observation={...s.observation,ended:true,interrupted:true}
      delete s.observation.change
      rememberJourney(true)
    }
    archiveIssue=archiveIssue||'结束前读取中断，只保留最后一次可靠记录'
  }else rememberJourney(true)
  HexBuildRecap.beginReview(s)
  analysis.clearQueue()
  if(autoOn)host.pause().catch(fail)
  render(true,true)
}
function saveAuto(create=false,signature=''){
  if(!create&&(!s.captureId||s.captureId!==inferredSave?.state.captureId))return
  if(!s.captureId)s.captureId=crypto.randomUUID()
  const state=HexBuildRecap.snapshot(s)
  state.source='自动快照'
  state.candidates=[]
  if(journey&&s.source==='本机对局'&&s.observation?.fresh&&!s.observation.ended){
    const trail=HexBuildRecap.record(s,inferredSave?.state)
    if(trail)state.buildTrail=trail
  }
  const entry={date:new Date().toLocaleString('zh-CN',{hour12:false}),state}
  persist('lastAuto',entry)
  if(journey&&s.source==='本机对局'&&s.observation?.fresh){
    autoSignature=signature||HexBuildRecap.changeKey(s)
    archiveIssue=''
  }
  if(state.buildTrail)s.buildTrail=state.buildTrail
  inferredSave=entry
  if(!s.candidates.length||autoCandidates){
    cleanState=matchKey()
    if(savedEntry?.state.captureId===s.captureId)savedEntry=entry
    else savedEntry=null
    status()
  }
}
function hints(notice=''){
  const overlay=HexHUD.build(s,res,paths,{
    names:partialSlots||(autoCandidates?s.candidates:[]),partial:!!partialSlots,showGear:prefs.showGear,
    buildMode:HexBuilds.profile.state().mode,show:showNow(),recent:missedOffer()?.candidates,unresolved:M.sharedChoices(s,boardSlots).length
  })
  // 悬浮层只取自动解读的第一句。不展示自由提问、复盘、过期牌面或残缺识别。
  let brief=''
  if(!journey&&mode==='auto'&&!partialSlots&&(autoCandidates||!s.candidates.length)&&(!paths.reason||paths.confirm)){
    const view=analysis.describe(autoCandidates?'cards':'auto')
    if(!view.info.recent&&view.focus!=='review'&&view.answer?.automatic){
      const first=view.answer.text.split(/[。！？\r\n]/)[0].replace(/^[\d.、\s*-]+/,'').trim()
      if(first&&!/[%％]|https?:/i.test(first))brief='AI · '+first.slice(0,64)
    }
  }
  return {ticket,row:offerRow,brief,...overlay,notice,receipt:notice?HexHUD.receipt(s,paths,notice):undefined}
}
function paintWatch(notice='',reset=false){
  res=analyze();updateAnalysis()
  // 同一份局面先交给局内提示，再刷新主窗的详情，避免卡面等待后台 DOM 布局。
  if(autoOn&&online)host.update(hints(notice)).catch(fail)
  if(tab!=='ai')drawPage(reset)
  else {heroStrip();hud();status();paintAnalysis();journeyPanel()}
}
function observed(v){
  if(v.kind==='disabled'){
    pausedByUser=live&&v.paused===true
    autoOn=false;assistOn=false;assistError='';assistPanel();resetWatch();paintWatch()
    if($('sourcePanel'))connection()
    notify(v.message);return
  }
  if(!autoOn||!online||s.source!=='本机对局'||v.ticket!==ticket)return
  if(v.kind==='opening'||v.kind==='openingIssue'){
    if(!journey||editing()||!s.observation||s.observation.ended)return
    if(v.kind==='openingIssue'){s.observation.issue=true;drawPage();return}
    if(HexObservation.applyShow(s,v.id,s.cardPatch||D.version)){
      analysis.cancel(true)
      paintWatch()
      rememberJourney()
    }
    return
  }
  if(v.kind==='confirmEdition'){
    if(modal.open||!HexPaths.evaluate(D,s).confirm)return
    s.pathEdition=HexPaths.edition
    paintWatch(carryDraft(s)||'已开启本局流派 · 26.24 常规海斗')
    saveAuto()
    return
  }
  if(v.kind==='follow'){
    if(editing()||(!autoCandidates&&!(journey&&!s.candidates.length))||partialSlots||paths.reason&&!(journey&&paths.confirm)||!Array.isArray(v.names)||
      s.candidates.length!==v.names.length||v.names.some((n,i)=>n!==s.candidates[i]))return
    const {options,nextId,chooseEdition}=HexHUD.build(s,res,paths,{names:v.names,showGear:false})
    if(!options.length||journey&&(v.id!==nextId||v.chooseEdition!==chooseEdition))return
    const next=options[options.indexOf(s.pathId)+1]
    if(journey&&chooseEdition&&next)s.pathEdition=HexPaths.edition
    if(journey&&draftBound)setDraft(null)
    if(choiceSession)dismiss()
    if(next)s.pathId=next
    else delete s.pathId
    const selected=journey&&next?HexPaths.evaluate(D,s).active:null
    const label=selected?.displayName||selected?.name||''
    paintWatch(journey?(next?'本局关注 · '+label:'已取消关注'):'');saveAuto()
    return
  }
  if(v.kind==='shared'){
    if(editing())return
    if(journey&&!v.manual&&guessProof&&performance.now()-guessProof.at<=25000){
      const confirmed=M.sharedGuess(s,v.slots,guessProof)
      if(confirmed)return observed({kind:'owned',ticket,names:[confirmed]})
    }
    const recent=missedOffer()
    const proof=journey&&recent&&recent===boardProof?.offer&&performance.now()-boardProof.at<=25000&&
      s.observation?.fresh&&!s.observation.ended&&!s.rounds.some(r=>r.inferred)?boardProof:null
    const groups=M.sharedChoices(s,v.slots,journey?proof?.offer:v.manual?null:recent)
    if(!groups.length)return
    const fresh=groups.filter(g=>g.names.join('|')!==boardSlots[g.slot]?.join('|'))
    for(const g of groups)boardSlots[g.slot]=g.names
    // 相似图案只登记。之后两帧都清楚时允许同一格再核对一次，不能把旧格挪到下一排。
    if(proof&&v.manual){
      const weak=fresh.find(g=>g.match)
      if(weak)proof.weak=weak
    }
    const matched=!v.manual&&groups.find(g=>g.match&&(fresh.includes(g)||
      proof?.weak?.slot===g.slot&&proof.weak.match===g.match))
    if(matched)return observed({kind:'owned',ticket,names:[matched.match]})
    if(fresh.length)paintWatch(journey?'共享图标 · 已选待核对':'计分板有共用图标，请在选卡页确认已选')
    return
  }
  if(v.kind==='owned'){
    if(editing())return
    const before=s.candidates.length
    const changed=M.mergeOwned(s,v.names,autoCandidates?M.captureOffer(s,res):missedOffer())
    if(!changed.length)return
    guessProof=boardProof=null
    if(autoCandidates&&s.candidates.length!==before||partialSlots?.some(n=>changed.includes(n)))dropCandidates()
    paintWatch('计分板识别 · '+changed.join('、'))
    saveAuto(true)
    return
  }
  if(v.kind==='supplement'){
    const names=missedOffer()?.candidates
    if(!modal.open&&names&&Array.isArray(v.names)&&names.length===v.names.length&&names.every((n,i)=>n===v.names[i]))
      action('supplement',v.name).catch(fail)
    return
  }
  if(v.kind==='attached'){
    evidence=v;graphics=null;fullSignal=false;status()
    return
  }
  if(v.kind==='evidence'){
    evidence=v
    // 收牌或重建窗口后仍可查上一排的技术状态。只留一条，不进入候选、复盘或后续评分。
    if(v.columns)cardReport={value:v,time:Date.now()}
    graphics={...v,full:v.covers,gpu:v.source==='DXGI'}
    fullSignal=v.signal===true
    status()
    return
  }
  if(v.kind==='graphics'){
    graphics=v
    status()
    return
  }
  if(v.kind==='display'){
    // 切出游戏后仍保留最近一次前台诊断，方便在主窗查看。
    if(fullSignal!==(v.exclusive===true))graphics=null
    fullSignal=v.exclusive===true
    status()
    return
  }
  if(v.kind==='clear'){
    if(autoCandidates||partialSlots){
      dropCandidates();paintWatch()
      const offer=journey&&missedOffer()
      boardProof=offer?{offer,at:performance.now()}:null
    }
    return
  }
  if(v.kind==='offer'||v.kind==='partial'){
    guessProof=boardProof=null
    if(Number.isSafeInteger(v.row))offerRow=v.row
  }
  if(v.kind==='partial'&&!editing()){
    // 残缺的一排只在原列显示，不写入候选、复盘或 AI 请求。
    dropCandidates()
    if(Array.isArray(v.names)&&[3,4].includes(v.names.length)&&
       v.names.every(n=>n===''||pool().includes(n)))partialSlots=v.names
    return paintWatch()
  }
  if(editing()||!['offer','guess'].includes(v.kind)||!Array.isArray(v.names)||
     ![3,4].includes(v.names.length)||new Set(v.names).size!==v.names.length||
     v.names.some(n=>!pool().includes(n)))return
  if(v.names.some(n=>s.picked.includes(n))){
    // 此前点击仅是推断。重名不能确认旧轮，也不能让同排的其他列一直停在“正在核对”。
    // 像缺列一样只读展示，整排不入账、不发给解读，也不按这排生成新的点击推断。
    if(journey&&v.kind==='offer'){
      dropCandidates()
      partialSlots=v.names
      return paintWatch()
    }
    // 点击后观察器以 guess 结束这一排，不再另发 clear。只撤下与该事件同排的预览。
    if(journey&&v.kind==='guess'&&partialSlots?.length===v.names.length&&
       v.names.every((name,i)=>name===partialSlots[i])){
      dropCandidates()
      return paintWatch()
    }
    return
  }
  if(v.kind==='offer'){
    partialSlots=null;autoCandidates=true;s.candidates=v.names
    return paintWatch()
  }
  if(!v.names.includes(v.name)||s.picked.length>=5)return
  dropCandidates()
  s.candidates=v.names
  const before=s.picked.join('|')
  M.pick(s,v.name,analyze())
  const round=s.rounds.at(-1)
  round.inferred=true
  guessProof=journey?{last:round,time:s.time,at:performance.now(),round:before,show:s.showId}:null
  round.options.sort((a,b)=>v.names.indexOf(a.name)-v.names.indexOf(b.name))
  paintWatch('推断已选 · '+v.name)
  saveAuto(true)
}
function restartReadTimer(){
  clearInterval(readTimer)
  readTimer=setInterval(sync,5000)
}
async function enable(automatic,fromFollow=false){
  if(enabling)return
  enabling=true
  try{
    await host.permit(true,automatic,journey&&fromFollow&&automatic)
    if(fromFollow&&(!linkedRead||client.state==='off')){
      linkedRead=journey=false
      await host.permit(false)
      return
    }
  }finally{enabling=false}
  pausedByUser=false
  home=false
  if(automatic&&!fromFollow)linkedRead=false
  const starting=journey&&fromFollow&&!live
  epoch++;live=true;assistOn=false;assistError='';resetWatch();dismiss();autoOn=automatic
  restartReadTimer()
  if(starting)beginJourney()
  else if(s.source==='示例局'){invalidate();s=M.blank(s.band);savedEntry=null;cleanState=matchKey()}
  render();draft.refresh()
  return sync()
}
async function stop(){
  if(choiceSession)dismiss()
  const pending=dirty()
  clearInterval(readTimer)
  linkedRead=journey=awaitLobby=false;autoSignature=archiveIssue=''
  if($('autoPanel')&&globalThis.HexExperienceAuto)HexExperienceAuto.render($('autoPanel'),null)
  if($('journeySteps')&&globalThis.HexExperienceJourney)HexExperienceJourney.render($('journeySteps'),null)
  setDraft(null)
  analysis.clearQueue()
  autoOn=false;assistOn=false;assistError='';resetWatch()
  epoch++;live=false;online=false;pausedByUser=false;lastError='';lastRead=0
  if(host)await host.permit(false)
  if(s.source==='本机对局'){s.source='本机快照';HexBuildRecap.beginReview(s);cleanState=pending?null:matchKey()}
}
function replace(next,entry=null){
  return beforeSwitch(async()=>{
    await stop();home=false;dismiss();draft.close();invalidate();recent=false;nextShow='';nextPathEdition=''
    if(next.source==='本机对局')next.source='本机快照'
    if(entry!==inferredSave)delete next.captureId
    s=next;tab='cards';savedEntry=entry
    // 保存并继续可能恰好挤掉作为目标的第 12 份记录，已加载的副本仍需允许另存。
    cleanState=entry&&!retained(entry)?null:matchKey()
    render(true,true)
    $('tabs').querySelector('.selected')?.focus({preventScroll:true})
  })
}
function loadEntry(entry){
  if(!entry?.state)throw new Error('没有找到这份复盘。')
  return replace(HexBuildRecap.beginReview(HexBuildClient.restore(entry.state)),entry)
}
async function sync(){
  if(!live||readBusy||scanBusy||editing()||followBusy&&home&&!journey)return
  if(['starting','idle','select'].includes(client.state))return
  if(linkedRead&&!online&&client.state!=='playing'||journey&&awaitLobby)return
  if(journey&&client.state==='playing'&&s.observation?.ended){
    // 上一局的编辑框可能刚关闭，客户端通知时还不宜替换视图。
    beginJourney();drawPage(true)
  }
  const mark=epoch
  let connected=false
  readBusy=true
  try{
    const frame=await host.read()
    if(!live||epoch!==mark||editing()||scanBusy)return
    // 同一套英雄、同一模式重排，局内时钟也可能恰好变大。新选人仍须新建本局状态。
    if(frame.ended){
      // 结束帧可能连续返回。等客户端离开这一局后允许直接中途接入，不依赖一定见到新选人。
      if(journey){awaitLobby=true;endJourney();return}
      throw Error('本局已结束，等待下一局。')
    }
    const fresh=firstLiveRound&&client.state==='playing'&&firstLiveRound===client.round||journey&&s.observation?.ended
    const updated=M.live(frame,fresh?M.blank(s.band):s)
    firstLiveRound=0
    const changed=updated.rounds!==s.rounds
    if(changed){resetWatch();invalidate();recent=false;savedEntry=null}
    online=true;lastError='';lastRead=Date.now()
    M.bindPool(updated,lexicon)
    HexBuilds.pin(updated)
    if(journey){
      // 已在读取同一局时可直接接续。沿用原有卡位、手选城邦和版本，不能把手选说成开场识别。
      if(!changed&&!s.observation){
        if(updated.showId){updated.showManual=true;updated.showSource='manual'}
        if(!updated.pathEdition&&E.compatiblePool(D,updated)&&['16.24','26.24'].includes(updated.gamePatch))
          updated.pathEdition=HexPaths.edition
      }
      HexObservation.observe(updated,s,frame,HexBuilds.pack().base)
    }
    if(changed){
      updated.showId=HexShows.get(updated.cardPatch||D.version,nextShow)?.id||''
      if(journey){
        autoSignature=archiveIssue=''
        if(updated.showId){updated.showManual=true;updated.showSource='manual'}
        // 全程跟局只接受本次声明的常规模式。接口明确返回匹配的版本才可省略预选中的当局声明。
        if(E.compatiblePool(D,updated)&&['16.24','26.24'].includes(updated.gamePatch))updated.pathEdition=HexPaths.edition
        tab='cards'
      }
      if(nextPathEdition)updated.pathEdition=nextPathEdition
      nextPathEdition=''
      nextShow=''
    }
    if(draft.visible())closeDraft()
    if(draftChoice&&(changed||!draftBound||!HexPaths.evaluate(D,updated).confirm)){
      const message=carryDraft(updated,changed)
      if(message)notify(message)
    }
    s=updated
    connected=true
    if(changed)cleanState=matchKey()
    res=analyze();updateAnalysis()
    if(choiceSession&&!currentChoice(journeyChoices()))dismiss()
    if(journey&&E.compatiblePool(D,s))rememberJourney()
    if(autoOn&&(!journey||E.compatiblePool(D,s))){
      try{
        const opening=journey&&!s.showId&&!s.showManual&&s.time<120&&(s.cardPatch||D.version)===D.version&&(!paths.reason||paths.confirm)
        const started=await host.watch({...hints(),...version(),labels:pool(),opening})
        if(epoch!==mark||!autoOn||editing())return
        watching=started
        watchNote=started?'游戏前台自动识别 · '+(flags.failed.includes('H')?'切出后可停止':keyName('H')+' 停止'):'观察暂停 · 模式 '+s.mode
      }catch(e){
        if(epoch!==mark||!autoOn||editing())return
        // 识别器失败时仍然用刚刚读取的对局更新英雄和推荐。
        watching=false
        watchNote='识别暂停，下次读取时重试'
        lastError='对局已连接，自动识别暂不可用。'+e.message
        host.pause().catch(fail)
      }
      if(!watching&&(autoCandidates||partialSlots)){
        dropCandidates();res=analyze();updateAnalysis()
      }
    }
    else if(autoOn&&journey){
      resetWatch()
      host.pause().catch(fail)
      watchNote='当前模式或补丁不适用，已暂停画面识别'
      lastError=watchNote
    }
    // 轮询与局内提示复用这次分析。等待期间若收到了换牌，paintWatch 已同步替换 res。
    if(tab!=='ai'||changed)drawPage()
    else {heroStrip();hud();status();paintAnalysis();journeyPanel()}
  }catch(e){
    if(epoch!==mark)return
    const wasOnline=online
    online=connected;watching=false;watchNote=''
    if(journey&&!connected){
      guessProof=boardProof=null
      // 平时连续相同读数不落盘。首次失联时补存最后一次可信读数的时间，避免复盘退回上次换装时刻。
      if(wasOnline&&s.observation?.fresh&&!s.observation.ended)rememberJourney('disconnect')
      HexObservation.stale(s)
    }
    if(wasOnline!==online)chrome()
    const message=connected?'对局已连接，提示更新失败。'+e.message:e.message
    analysis.clearQueue()
    if(autoOn){
      dropCandidates()
      host.pause().catch(fail)
      if(!connected){
        if(tab!=='ai')render()
        else {res=analyze();updateAnalysis();paintAnalysis()}
      }
    }
    if(!journey&&lastError!==message&&client.state!=='unavailable')notify(message)
    lastError=message;status()
    if(journey)render(false,true)
  }finally{readBusy=false}
}
async function scan(){
  if(autoOn)return notify('已开启自动识别。'+(flags.failed.includes('H')?'可在「对局来源」停止。':'按 '+keyName('H')+' 可停止。'))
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
  if(flowUI.handles(a))return flowUI.action(a,v)
  if(a==='draftToggle'){
    if(draft.visible())return closeDraft()
    if(!online&&!flags.compact){dismissedRound=0;draft.open(s.band);chrome()}
    return
  }
  if(a==='draftResumePanel'&&client.state==='select'&&client.panelIssue){
    if(!await host.draft('resumePanel'))notify('暂时无法显示浮层，可以在主窗预选。')
    return
  }
  if(a==='draftAccept'){
    if(!modal.open||!draft.visible()||!host?.draft)return
    dismiss()
    return draft.start()
  }
  if(a==='draftFollowAsk'&&draft.visible()&&host?.draft&&client.state==='off')return followDialog()
  if(a==='draftWait'&&draft.visible()&&client.state==='idle'){
    if(!await host.draft('wait'))notify(flags.failed.includes('H')?'请在设置中更换被占用的显隐快捷键。':'当前无法收起，请确认客户端阶段。')
    return
  }
  if(a==='launchOffline'&&home&&!followBusy){
    home=false
    render(true,true)
    return
  }
  if(a==='fullAsk'&&hasLaunch&&!journey&&!followBusy){
    dismiss()
    if(draft.visible())closeDraft()
    home=true
    chrome()
    return
  }
  if(a==='autoInspect'&&journey)return journeyInspect()
  if(a==='compactPaths'&&journey&&flags.compact){
    const round=client.round,stage=client.state,book=s.buildBook
    flags=await host.control('compact')
    render(true,true)
    if(!journey||flags.compact||client.round!==round||client.state!==stage||s.buildBook!==book)return
    // 精简窗按钮已隐藏。让原生对话框在关闭时回到本局主窗的流派入口。
    document.querySelector('.xpAuto [data-a=paths]')?.focus({preventScroll:true})
    return action('paths')
  }
  if(a==='paths'&&journey&&client.state==='select'){
    if(!draft.visible()){dismissedRound=0;draft.open(s.band,true);chrome()}
    return
  }
  if(a==='paths'&&journey&&!modal.open&&s.observation&&!s.observation.ended&&!v)return openJourneyChoice()
  if(a==='journeyChoose'||a==='setPath'&&journey&&!editing()&&!s.observation?.ended)return chooseJourney(a,v)
  if(journey&&['autoStop','draftUnfollow','toggleLive'].includes(a)){
    // 无论从等待页、选人页还是本局设置停读，统一撤销本次授权并回到同一个入口。
    await stop()
    home=hasLaunch
    dismiss();draft.close()
    return render()
  }
  if(a==='draftFollowAccept'&&v==='full'){
    const button=$('launch')?.querySelector('[data-a=draftFollowAccept][data-v=full]')
    if(!home||!loaded||modal.open||journey||followBusy||!button||button.disabled||!button.getClientRects().length)return
    const reuse=client.state!=='off'
    if(!reuse)launchBench=$('launch').querySelector('#draftAllowBench')?.checked===true
    const start=()=>startFollow(true,true,launchBench,reuse)
    return live?start():beforeSwitch(start)
  }
  if(a==='draftFollowAccept'&&modal.open&&host?.draft){
    const includeBench=$('draftAllowBench')?.checked===true
    launchBench=includeBench
    if(!draft.visible())draft.open(s.band)
    if(v==='read'&&!live)return beforeSwitch(()=>startFollow(true,false,includeBench))
    if(v==='only')return startFollow(false,false,includeBench)
    return
  }
  if(a==='draftUnfollow'||a==='draftFallback'){
    if(client.state==='off')return
    await host.draft('unfollow')
    if(a==='draftFallback'&&draft.visible())return draft.action('draftRequest')
    return
  }
  if(a==='draftForget'){
    setDraft(null);draft.refresh();drawPage()
    return v==='source'?connection():pathDialog()
  }
  if(a.startsWith('draft')){
    const result=draft.action(a,v)
    if(a==='draftBand')schedulePanel()
    return result
  }
  switch(a){
    case 'paths':return pathDialog(v)
    case 'verifyPaths':{
      if(!paths.confirm)return
      s.pathEdition=HexPaths.edition
      const message=carryDraft(s)
      render();pathDialog()
      if(message&&!s.pathId)tell(message)
      return
    }
    case 'pausePaths':
      delete s.pathId;delete s.pathEdition
      dismiss();paintWatch();saveAuto();return
    case 'setPath':
      if(paths.reason||v&&!paths.rows.some(r=>r.id===v))return
      if(v)s.pathId=v;else delete s.pathId
      dismiss();paintWatch();saveAuto()
      return notify(v?'本局关注 · '+(paths.active.displayName||paths.active.name):journey?'已取消本局关注':'已恢复自动匹配')
    case 'dismiss':return dismiss()
    case 'settings':return settings()
    case 'controls':return controlsDialog()
    case 'previewHints':return previewHints(Number(v))
    case 'resetControls':return controlsDialog(true)
    case 'saveControls':return saveControls()
    case 'hideHints':flags=await host.control('hideHints');chrome();return
    case 'connection':return connection()
    case 'gameAssist':return changeAssist(v)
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
    case 'prefFill':{
      const text=$('prefIdea').value.trim()
      if(!text)throw Error('请先写下偏好')
      const {after,changes,unknown}=HexAgentPersonal.suggest(text,s.hero,{...active,counters:$('counters').checked})
      Object.assign(active,after)
      $('counters').checked=after.counters
      active.draw()
      const keys={style:'通用倾向',counters:'通用对策',priority:'本英雄优先',exclude:'本英雄排除'}
      $('prefResult').textContent=(changes.length?'已填入 '+changes.map(c=>keys[c.field]).join('、')+'。保存推荐设置后生效。':'没有识别到变更。')+
        (unknown.length?'未识别 '+unknown.join('、'):'')
      $('err').textContent=''
      return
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
    case 'resumeAuto':if(live&&pausedByUser&&!autoOn)return enable(true,journey&&linkedRead);return
    case 'toggleAuto':return live?enable(!autoOn,journey&&linkedRead):beforeSwitch(()=>enable(true))
    case 'toggleLive':
      if(live){await stop();dismiss();return render()}
      return beforeSwitch(()=>enable(false))
    case 'scan':return scan()
    case 'min':case 'lock':case 'top':case 'compact':case 'close':
      if(modal.open)dismiss()
      if(a==='compact'&&draft.visible())closeDraft()
      flags=await host.control(a);chrome();return
    case 'hudtab':{
      const round=client.round,book=s.buildBook
      flags=await host.control('compact')
      if(flags.compact||round!==client.round||book!==s.buildBook)return chrome()
      tab=v;render(true)
      return $('tabs').querySelector('.selected')?.focus({preventScroll:true})
    }
    case 'insight':case 'topic':
      topic=v;asked='';unread='';tab='ai';return render(true)
    case 'tab':
      if(v==='ai'){
        topic=unread&&unread!==analysis.describe().focus?unread:tab==='review'&&s.rounds.length?'review':'auto'
        unread=''
      }
      tab=v;render(true)
      return $('tabs').querySelector('.selected')?.focus({preventScroll:true})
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
      return render()
    }
    case 'history':return historyDialog()
    case 'lastAuto':return loadEntry(inferredSave)
    case 'clearAuto':
      persist('lastAuto',null)
      if(savedEntry===inferredSave){savedEntry=null;cleanState=null}
      inferredSave=null;render();return historyDialog()
    case 'confirmGuess':case 'undoGuess':case 'undoOwned':{
      const round=s.rounds[v]
      if(a==='undoOwned'?!round?.board:!round?.inferred)return
      if(a==='confirmGuess')round.inferred=false
      else M.removePick(s,round.name)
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
      if(kind==='picked')for(const name of s.picked)if(!list.includes(name))M.removePick(s,name)
      s[kind]=list
      if(kind==='picked'){
        s.candidates=s.candidates.filter(n=>!list.includes(n));s.rounds=s.rounds.filter(r=>list.includes(r.name))
      }
      dismiss();paintWatch();if(kind==='picked')saveAuto(autoOn&&s.source==='本机对局');return
    }
    case 'remove':{
      const [kind,i]=v.split(':')
      if(kind==='items')editAllowed()
      if(kind==='picked')M.removePick(s,s.picked[Number(i)])
      else s[kind].splice(Number(i),1)
      if(kind==='items')s.blue[0].items=[...s.items]
      paintWatch();if(kind==='picked')saveAuto();return
    }
    case 'undoPick':
      if(partialSlots||!M.undoPick(s))throw new Error('当前已有新候选或没有可撤销的选择。')
      dismiss();paintWatch();saveAuto();return notify('已撤销上次选择')
    case 'confirmBoard':{
      const group=M.sharedChoices(s,boardSlots).find(g=>g.names.includes(v))
      if(!group)return notify('计分板信息已更新。')
      const before=s.candidates.length
      const changed=M.mergeOwned(s,[v],null,group.slot)
      if(!changed.length)return
      if((autoCandidates&&s.candidates.length!==before)||partialSlots?.includes(v))dropCandidates()
      paintWatch('已确认 · '+v);saveAuto(true)
      return notify('已记录 '+v+'，已更新后续推荐。')
    }
    case 'supplement':case 'pick':{
      if(s.candidates.length&&!s.candidates.includes(v))throw new Error('此卡不在当前候选内，请先修改候选。')
      const offer=a==='supplement'?missedOffer():null
      if(a==='supplement'&&!offer?.candidates.includes(v))return notify('候选已更新，请核对当前牌面。')
      if(offer)s.candidates=[...offer.candidates]
      M.pick(s,v,offer||res)
      autoCandidates=false
      dismiss();paintWatch('已记录 · '+v,true)
      if((autoOn||offer)&&s.source==='本机对局')saveAuto(true)
      return notify('已记录 '+v+'，已更新后续推荐。')
    }
    case 'buy':
      editAllowed()
      if(s.items.length>=6)throw new Error('装备已满，请先移除一件。')
      if(!s.items.includes(v))s.items.push(v)
      s.blue[0].items=[...s.items];return render()
    case 'config':return config()
    case 'applyConfig':{
      const choice=$('coachMode').value
      if(choice==='local'){
        persist('settings',{provider,models,mode:choice,limit})
        mode=choice;asked='';unread='';dismiss();render()
        return notify('已切换到本地模式，不调用模型。')
      }
      const model=$('model').value.trim(),key=$('apiKey')?.value.trim()
      if(!/^[A-Za-z0-9._:-]{1,100}$/.test(model))throw new Error('请检查模型 ID。')
      const id=configId
      const cap=Number($('autoLimit').value)
      if(choice==='auto'){
        if(!$('autoLimit').checkValidity())throw new Error('每局上限需为 1 至 20 的整数。')
        if(!cfg[id]?.ready&&!key)throw new Error('请先配置模型服务的 API Key。')
        if(!$('consent').checked)throw new Error('请确认本次运行允许自动发送匿名快照。')
      }
      if(key)cfg=await host.configure({id,key,save:$('remember').checked})
      const nextModels={...models,[id]:model},nextLimit=choice==='auto'?cap:limit
      persist('settings',{provider:id,models:nextModels,mode:'smart',limit:nextLimit})
      provider=id;models=nextModels;mode=choice;limit=nextLimit;asked='';unread=''
      dismiss();render(false,true)
      return notify(choice==='auto'?'已开启自动解读，本局上限 '+limit+' 次。':'已保存模型设置，未产生请求。')
    }
    case 'forget':
      cfg=await host.configure({id:configId})
      if(configId===provider&&mode==='auto')mode='smart'
      config(configId);render();return
    case 'cancel':
      analysis.cancel()
      if($('coachMode'))config(configId,$('coachMode').value,$('autoLimit').value)
      return
    case 'preview':case 'refresh':case 'ask':{
      if(mode==='local'||!host||!s.hero)return
      const custom=v==='custom'?prompt.trim():''
      if(v==='custom'&&!custom)throw new Error('请填写问题，或直接使用上方的一键分析。')
      const view=analysis.describe(topic,custom)
      if(a==='preview'){
        const payload=analysis.preview(view)
        return openDialog('发送内容',note(esc(payload.model)+' · 发送时取最新匿名快照，另附固定分析指令。')+
          block('本次关注')+'<p>'+esc(payload.question)+'</p>'+block('匿名快照')+'<pre>'+esc(payload.snapshot)+'</pre>')
      }
      if(analysis.busy())return
      if(!cfg[provider]?.ready)return config()
      asked=custom
      if(view.answer&&!custom&&a!=='refresh'){paintAnalysis();return notify('已复用本局解读，未发起请求。')}
      return analysis.send(view)
    }
  }
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button[data-a]')
  if(b&&!b.disabled&&!switching&&!enabling){
    $('toast').classList.remove('show')
    action(b.dataset.a,b.dataset.v).catch(fail)
  }
})
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!e.isComposing&&!modal.open&&draft.visible()&&(!$('draftQuery').value||e.target!==$('draftQuery')))closeDraft()
})
document.addEventListener('input',e=>{if(e.target.id==='question')prompt=e.target.value})
document.addEventListener('change',e=>{
  if(e.target.id==='draftAllowBench'&&e.target.closest('#launch'))launchBench=e.target.checked
})
document.addEventListener('toggle',e=>{if(e.target.id==='freeBox')freeOpen=e.target.open},true)
if(host){
  host.on((kind,v)=>{
    if(kind==='watch'){
      try{observed(v)}catch(e){fail(e)}
    }
    if(kind==='window'){flags=v;chrome();openFollowing()}
    if(kind==='draft')draft.observe(v)
    if(kind==='draftFollow')clientChanged(v)
    if(kind==='draftBenchIssue'&&client.state==='select'&&v.round===client.round){
      client={...client,benchIssue:true}
      draft.benchChanged()
    }
    if(kind==='draftBench'&&client.state==='select'&&v.round===client.round){
      client={...client,seats:v.seats}
      draft.benchChanged()
    }
    if(kind==='draftPanelIssue'&&client.state==='select'&&v.round===client.round){
      client={...client,panelIssue:v.issue}
      draft.panelStatus()
      if(v.issue==='failed')notify('选人浮层暂不可用，可在主窗预选或重试浮层。')
    }
    if(kind==='draftPanelChoose')choosePanel(v)
    if(kind==='draftExpand'&&client.state==='select'&&!modal.open){
      openFollowing()
      if(client.hero&&draft.visible())draft.action('draftHero',client.hero)
    }
    if(kind==='ocr'&&!modal.open&&!draft.visible())scan().catch(fail)
  })
  Promise.all([host.info(),HexBuilds.init()]).then(([data,warning])=>{
    if(warning)notify(warning)
    if(s.source==='示例局'&&!dirty()&&!savedEntry&&!modal.open)delete s.buildBook
    cfg=data.providers;flags=data.window;lexicon=data.lexicon;loaded=true;render()
    if($('dictionaryView'))dictionaryDialog()
    return checkDictionary(false)
  }).catch(fail)
  setInterval(()=>checkDictionary(false).catch(fail),60*60*1000)
}
if(!host)HexBuilds.init().then(warning=>{if(warning)notify(warning)})
render(true)
})()
