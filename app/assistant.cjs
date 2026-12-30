'use strict'
const path=require('node:path')
const {BrowserWindow,screen,globalShortcut}=require('electron')
const watcher=require('./watcher.cjs')
const {isHexMode}=require('./game.cjs')
const hint=x=>typeof x==='string'?x.slice(0,80):''
// 先限定物理像素下沿，再换算为整个窗口所在屏幕的 DIP。上移时优先留出卡框。
function ribbonBox(bounds,area,cards,{scale=100,lift=0}={}){
  const ratio=area.height/bounds.h
  const edge=Math.floor(bounds.h*((cards?.158:.17)-lift/100))-2
  const bottom=Math.max(1,Math.floor(edge*ratio))
  const size=Math.max(.72,Math.min(2.5,bounds.h/1000,bounds.w/1330))*scale/100
  const height=Math.min(bottom,Math.ceil((cards?106:84)*size*ratio))
  return {x:area.x,y:area.y+bottom-height,width:area.width,height}
}
function newRibbon(){
  const w=new BrowserWindow({show:false,width:500,height:72,frame:false,transparent:true,
    focusable:false,acceptFirstMouse:false,skipTaskbar:true,alwaysOnTop:true,resizable:false,hasShadow:false,
    backgroundColor:'#00000000',webPreferences:{preload:path.join(__dirname,'overlay-preload.cjs'),contextIsolation:true,
    sandbox:true,nodeIntegration:false,devTools:false,backgroundThrottling:false}})
  try{
    w.setIgnoreMouseEvents(true)
    w.setAlwaysOnTop(true,'pop-up-menu')
    w.webContents.setWindowOpenHandler(()=>({action:'deny'}))
    w.webContents.on('will-navigate',e=>e.preventDefault())
    return w
  }catch(e){if(!w.isDestroyed())w.destroy();throw e}
}
// 自动识别只在通过本机对局检查、用户本次开启、读取器有新鲜心跳时运行。
// 独立透明提示窗不提供 Node 能力或控制接口，也不会把 OCR 文本回传到用户界面。
function attach(owner,send,matcher,relay=null,controls=null){
  let openingAllowed=false
  let enabled=false,hidden=false,child=null,ribbon=null,ready=false,lease=null,ticket=0,token=0
  let bounds=null,slots=[],visible=false,wasOpen=false,data={},notice='',expire=null,signature='',previousTime=0
  let sample=null,sampleTimer=null
  function closePreview(){
    clearTimeout(sampleTimer);sampleTimer=null
    const w=sample
    sample=null
    if(w&&!w.isDestroyed())w.destroy()
  }
  // 预览只使用内置样本与主窗口所在显示器尺寸。不会启动采集、创建全屏链接或记录对局。
  async function preview(count,display){
    closePreview()
    let w
    try{
      const {bounds:area,scaleFactor:dpi}=screen.getDisplayMatching(owner.getBounds())
      const bounds={w:Math.round(area.width*dpi),h:Math.round(area.height*dpi)}
      const cards=['示例 · 连击','示例 · 护盾','示例 · 急速','示例 · 蓄力'].slice(0,count).map((name,i)=>({
        name,x:.5+(i-(count-1)/2)*(count===3?.2:.16),value:'SABC'[i],
        rarity:['prismatic','gold','silver','gold'][i],focus:i===0,caution:i===2,
        why:['连续攻击追加伤害','获得护盾','缩短技能间隔','蓄力强化攻击'][i],
        note:['普攻流 · 核心','前排 · 适配','留意技能消耗','需要蓄力'][i]
      }))
      w=sample=newRibbon()
      sampleTimer=setTimeout(()=>{if(sample===w)closePreview()},5000)
      w.webContents.once('render-process-gone',()=>{if(w===sample)closePreview()})
      w.setBounds(ribbonBox(bounds,area,count,display))
      await w.loadFile(path.join(__dirname,'overlay.html'))
      if(w!==sample||w.isDestroyed())return false
      w.webContents.send('ribbon',{cards,scene:'check',tag:'模拟预览',left:display.left,
        status:'出装建议 · 仅用于位置校准',gear:'常规 · 示例装备',show:'模拟预览 · 未读取游戏画面'},0)
      w.showInactive()
      clearTimeout(sampleTimer)
      sampleTimer=setTimeout(()=>{if(sample===w)closePreview()},5000)
      return bounds
    }catch{
      if(w&&w!==sample)return false
      closePreview()
      throw Error('无法显示模拟预览，请检查显示器连接后重试。')
    }
  }
  // 旧消息中的 exclusive 仅指 Windows 的全屏通知状态，无法确定逐帧呈现方式。
  let lastGame,sequence=0,exclusive=false,topCheck=null,roundOpen=false
  let pid,full=false,native=null,renderer='',gpu=false,blank=false,visibility=''
  let nativeView=null,relayView=null
  let row=0,revision=0,layout='',submitted='',lastEvidence='',nativeError='',restarted=false
  let sentRevision=-1,lastBox=null,loadTimer,measurement=null
  let known=true,dxError='',captured=false,recognized=0,graded=0
  function invalidateLayout(){
    revision++;layout=submitted=lastEvidence='';sentRevision=-1;lastBox=null
  }
  // 几何覆盖、系统通知、采集、识别、评分和绘制分别记账。只给主窗计数和技术状态。
  function evidence(){
    if(!visible||!pid||!bounds||!captured)return
    const snapshot={hidden,width:bounds.w,height:bounds.h,covers:full,signal:known?exclusive:null,
      source:gpu?'DXGI':'GDI',dxError,blank,columns:slots.length,recognized,graded,submitted,
      renderer:renderer||'electron',nativeError,visibility,restarted}
    if(measurement){
      const {timing,at,before}=measurement
      // 主进程单调时钟只覆盖完整认卡后的部分。无评级、旧布局和回读均不能充当首次绘制回执。
      if(timing.scoreMs!==undefined&&graded&&submitted&&revision>before&&timing.firstMs===undefined){
        timing.firstMs=Math.round(performance.now()-at)
        timing.first=submitted
      }
      snapshot.timing={...timing}
    }
    const key=JSON.stringify(snapshot)
    if(lastEvidence===key)return
    lastEvidence=key
    publish({kind:'evidence',...snapshot})
  }
  function publish(payload){send('watch',{...payload,ticket})}
  function share(view){
    relayView=view
    relay?.publish(view)
  }
  // 快捷键仅在游戏前台且对应功能可用时存在，失焦/切局后旧回调也失效。
  const shortcuts=new Map()
  let receipt={},inspection=null
  let signal=null,seenOpening='',seenChange=-1,pendingOpening=null
  function clearSignal(){
    if(signal)clearTimeout(signal.timer)
    signal=null
  }
  function interruptSignal(){
    pendingOpening=null
    clearSignal()
  }
  function resetSignals(){
    interruptSignal()
    seenOpening='';seenChange=-1
  }
  // 只消费本次本机读取对应的事件。按游戏秒去重物品变化，与当前所选流派解耦。
  // 失焦、撤销、静音或更高优先级内容打断后不排队重播。暂停读取不清同一局的去重记录。
  function acceptSignal(input){
    if(!data.journey||!input||input.frame!==previousTime)return interruptSignal()
    const {frame,at,opening,gear}=input
    const owner=hint(input.owner)
    const valid=Number.isSafeInteger(at)&&at>=0&&at<=frame&&frame-at<=15
    const fresh=valid&&at>seenChange&&at===frame
    if(valid)seenChange=Math.max(at,seenChange)
    const intro=owner&&frame>=0&&frame<120&&hint(opening?.status)
    const equipment=owner&&valid&&data.showGear&&hint(gear?.status)
    const identity=intro&&JSON.stringify([owner,intro])
    const changed=identity&&identity!==seenOpening
    if(identity)seenOpening=identity
    if(pendingOpening&&(pendingOpening.identity!==identity||frame-pendingOpening.frame>10))pendingOpening=null
    if(hidden||data.dead||data.confirm||data.chooseEdition||data.minimal||slots.length||
        inspection||recovery||controls?.display?.()?.quiet)return interruptSignal()
    // 新发生的相关换装可以接替旧回执。重复读取、改选或仅开场文字变化都不能抢占。
    if(notice){
      if(!fresh||!equipment)return interruptSignal()
      clearReceipt()
    }
    if(signal&&(signal.owner!==owner||(signal.tag==='装备'?
        signal.at!==at||signal.status!==equipment:signal.status!==intro)))clearSignal()
    if(fresh&&equipment){
      clearSignal()
      signal={owner,at,tag:'装备',status:equipment,queued:Date.now()}
    }
    // 新装备与城邦同时到达时只保留待复核的标识。下一帧仍相同才用最新文字，不在定时器里补播旧内容。
    if(signal?.tag==='装备'){
      if(changed)pendingOpening={identity,frame}
    }else if(changed||pendingOpening&&frame>pendingOpening.frame){
      interruptSignal()
      signal={owner,tag:'开场',status:intro,queued:Date.now()}
    }
  }
  function showSignal(){
    if(!signal||signal.timer)return
    // 首次启动时观察进程可能尚未报告游戏前台。只允许短暂等待，实际显示后再计时。
    if(Date.now()-signal.queued>3500)return interruptSignal()
    const current=signal
    current.timer=setTimeout(()=>{
      if(current!==signal)return
      clearSignal()
      paint()
    },4000)
  }
  const binding=letter=>controls?.key(letter)||'Control+Alt+'+letter
  const caption=letter=>binding(letter).replace('Control','Ctrl')
  function shortcut(letter,needed,action){
    const key=binding(letter)
    if(!needed||!visible||hidden||exclusive){
      if(shortcuts.delete(key))globalShortcut.unregister(key)
      return false
    }
    if(shortcuts.has(key))return true
    const handler=()=>{if(visible&&!hidden&&!exclusive&&shortcuts.get(key)===handler)action()}
    try{
      if(!globalShortcut.register(key,handler))return false
      shortcuts.set(key,handler)
      return true
    }catch{return false}
  }
  function clearReceipt(){
    clearTimeout(expire);notice='';receipt={}
  }
  function resetMoment(){
    interruptSignal()
    clearReceipt()
    clearTimeout(inspection);inspection=null
  }
  function inspect(){
    const close=!!inspection
    resetMoment()
    if(!close)inspection=setTimeout(()=>{inspection=null;paint()},6000)
    paint()
  }
  // 漏记时才短时注册整组快捷键。局面和上次完整牌面必须与主窗一致。
  let recovery=null
  function cancelRecovery(){
    if(!recovery)return
    clearTimeout(recovery.timer)
    for(const key of recovery.keys)globalShortcut.unregister(key)
    recovery=null
  }
  function matches(names){
    return recovery&&Array.isArray(names)&&names.length===recovery.names.length&&names.every((n,i)=>n===recovery.names[i])
  }
  function offerRecovery(names){
    if(data.journey||!visible||hidden||exclusive||!ready||![3,4].includes(names.length)||names.some(n=>!n))return
    const record=recovery={names,keys:[]}
    // 先等连续关闭的推断结束，避免用户重复记录。
    record.timer=setTimeout(()=>{
      if(record!==recovery)return
      if(!matches(data.recent)||!visible||exclusive)return cancelRecovery()
      try{
        for(const [i,name] of names.entries()){
          const key='Control+Alt+'+(i+1)
          if(!globalShortcut.register(key,()=>{
            if(record!==recovery||!visible||exclusive||!matches(data.recent))return
            cancelRecovery()
            publish({kind:'supplement',names,name})
            paint()
          }))return cancelRecovery()
          record.keys.push(key)
        }
      }catch{return cancelRecovery()}
      record.timer=setTimeout(()=>{if(record===recovery){cancelRecovery();paint()}},12000)
      paint()
    },1200)
  }
  function endNative(){
    const old=native
    native=null;nativeView=null;renderer='';visibility='';submitted='';sentRevision=-1
    old?.stop()
  }
  function diagnostics(){
    if(!pid||!visible)return
    evidence()
    publish({kind:'graphics',full:full||exclusive,gpu,blank,visibility,renderer:renderer||'electron'})
  }
  function syncNative(){
    if(!pid||!visible||!(full||exclusive)||process.platform!=='win32'){
      if(native||renderer)endNative()
      return
    }
    if(native||renderer==='electron')return
    renderer='starting';nativeError=''
    try{
      const handle=require('./native.cjs').start((mode,reason)=>{
        if(native!==handle||!visible)return
        if(mode==='drawn'){submitted=renderer;evidence();return}
        // 原生层自行完成两种绘制方式的尝试。仅最后一种方式明确未检出才交回桌面。
        if(mode==='missing'&&renderer==='layered'){
          endNative()
          renderer='electron';visibility='missing'
          diagnostics()
          paint(true)
          return
        }
        if(['readback','missing','unknown','checking'].includes(mode)){
          visibility=mode;diagnostics();return
        }
        visibility='';renderer=mode
        submitted=mode==='electron'?'':mode
        if(mode==='electron'){native=null;nativeView=null;sentRevision=-1;nativeError=reason==='timeout'?'timeout':'process'}
        diagnostics()
        paint(true)
      })
      native=handle
    }catch{renderer='electron';nativeError='start'}
  }
  function restoreTop(force=false){
    if(!visible||!ready||!ribbon||ribbon.isDestroyed()||!ribbon.isVisible())return
    // Windows 可能移除 WS_EX_TOPMOST 而不隐藏窗口。moveTop 单独调用不能恢复置顶。
    if(!force&&ribbon.isAlwaysOnTop())return
    ribbon.setAlwaysOnTop(true,'pop-up-menu')
    ribbon.moveTop()
  }
  function maintainOverlay(){
    // 原生进程在短暂失焦时也会自行收起。原样续发最后一份有效提示，使它能重新校验前台窗口。
    // 相同 JSON 只续期，不要求重绘。blur、停机或本局租约到期仍由原有流程立即回收。
    if(visible&&relayView)relay?.publish(relayView)
    if(native&&nativeView&&visible)native.show(pid,bounds,nativeView)
    else if(visible&&!hidden&&ready&&lastBox&&sentRevision===revision&&ribbon&&!ribbon.isDestroyed()){
      // 无边框切屏后，系统可能只挪动或收起窗口，识别内容和物理客户区却没有任何变化。
      // 忽略缩放舍入产生的 1 DIP 误差。只修复当前租约内已提交的桌面提示，不重启读取。
      const box=ribbon.getBounds?.()
      if(!ribbon.isVisible()||box&&Object.keys(lastBox).some(k=>Math.abs(box[k]-lastBox[k])>1))paint(true)
      else restoreTop(renderer==='electron'&&visibility==='missing')
    }
  }
  function clearOverlay(){
    share(null)
    endNative();pid=undefined;full=gpu=blank=captured=false
    invalidateLayout();measurement=null;recognized=graded=0;dxError=nativeError='';known=true
    cancelRecovery()
    clearInterval(topCheck);topCheck=null
    shortcut('G',false);shortcut('K',false);shortcut('F',false)
    bounds=null;slots=[];roundOpen=false;resetMoment()
    if(ribbon&&!ribbon.isDestroyed())ribbon.hide()
    if(wasOpen&&!owner.isDestroyed()&&!owner.isMinimized()&&!owner.isVisible())owner.showInactive()
    wasOpen=false;visible=false;exclusive=false
  }
  function shutdown(){
    closePreview();clearTimeout(lease);clearTimeout(loadTimer);token++
    const prev=child
    child=null;prev?.stop()
    clearOverlay()
    const old=ribbon
    ribbon=null
    if(old&&!old.isDestroyed())old.destroy()
    ready=false;data={};signature='';restarted=false
    for(const event of screenEvents)screen.removeListener?.(event,metricsChanged)
  }
  function disable(reason,paused=false){
    sequence++;lastGame=null
    const active=enabled
    enabled=hidden=openingAllowed=false;shutdown();resetSignals();relay?.stop()
    if(active)controls?.active(false)
    if(!owner.isDestroyed()&&!owner.webContents.isDestroyed())owner.webContents.setBackgroundThrottling(true)
    if(reason)publish({kind:'disabled',paused,message:reason})
  }
  // 临时隐藏只收回显示和场景键，保留本次授权及观察。恢复时只画当前牌面。
  function toggleHidden(){
    if(!enabled)return
    hidden=!hidden
    if(hidden){
      measurement=null;share(null);endNative();invalidateLayout();cancelRecovery();resetMoment()
      shortcut('G',false);shortcut('K',false);shortcut('F',false)
      if(ribbon&&!ribbon.isDestroyed())ribbon.hide()
    }
    paint(true)
    controls?.stateChanged()
  }
  function paint(raise=false){
    if(!ready||!visible||!bounds||!ribbon||ribbon.isDestroyed())return
    // 只有同时匹配当前候选版本、原始卡名和卡位时才画提示。过期建议绝不挪到新卡旁。
    const cards=slots.map((s,i)=>{
      if(!s.name)return {x:s.x,name:'识别中',note:'等待卡面稳定',value:''}
      const c=data.cards?.[i]
      const matched=c?.name===s.name
      const note=matched?hint(c.note):'正在核对本轮'
      return {x:s.x,name:s.name,note,value:matched?hint(c.value):'',
        rarity:matched&&['silver','gold','prismatic'].includes(c.rarity)?c.rarity:'',
        why:matched?hint(c.why):'',low:matched&&c.low===true,
        focus:matched&&c.focus===true,caution:matched&&c.caution===true}
    })
    recognized=slots.filter(c=>c.name).length
    graded=cards.filter(c=>/^[SABCD]$/.test(c.value)).length
    if(measurement&&data.row===row&&graded&&measurement.timing.scoreMs===undefined)
      measurement.timing.scoreMs=Math.round(performance.now()-measurement.at)
    if(hidden){evidence();return}
    const paired=cards.length===data.cards?.length&&cards.every((c,i)=>c.value&&c.name===data.cards[i].name)
    const brief=paired&&cards.length?hint(data.brief):''
    const supplement=recovery?.keys.length?recovery.names:null
    // 即使上一轮读取还处于阵亡状态，展开选卡时也不携带旧出装文案。
    const gearReady=!cards.length&&data.showGear&&!!hint(data.gear)
    const automaticGear=data.dead&&!data.minimal
    const check=shortcut('G',gearReady&&!supplement&&!automaticGear,inspect)
    const confirm=shortcut('K',data.confirm&&!supplement,()=>publish({kind:'confirmEdition'}))
    const follow=shortcut('F',data.canFollow&&paired&&(cards.length>=3||data.journey&&!cards.length)&&!data.confirm,()=>{
      publish({kind:'follow',names:slots.map(c=>c.name),...(data.journey?{id:data.nextId,chooseEdition:data.chooseEdition}:{})})
    })
    const prompt=data.confirm?(confirm?caption('K')+' 确认本局为 26.24 常规海斗':'流派待确认 · 选卡页核对 26.24 常规海斗'):''
    const action=follow&&caption('F')+' '+(data.journey&&data.next||'切换流派')
    const show=[prompt,data.journey&&action,hint(data.show),!data.journey&&action].filter(Boolean).join('　')
    let status=hint(data.status),tag='海斗镜',scene='idle',gear='',counter=''
    if(supplement){
      scene='supplement';tag='补记'
    }else if(notice){
      scene='pick';tag=notice.startsWith('推断')?'待核对':'本局'
      gear=hint(receipt.detail);counter=hint(receipt.change?.status||receipt.tip)
    }else if(gearReady&&(automaticGear||inspection&&check)){
      scene=automaticGear?'gear':'check';tag=automaticGear?'复活前':data.tracking?'流派':'出装'
      status=hint(data.title)||status
      gear=hint(data.gear);counter=hint(data.counter)
    }else{
      // 已有独立标签时把关注标记移出标题，让双向冷却缺口和查看键都能完整显示。
      if(!cards.length&&data.tracking&&!data.attention&&status.startsWith('关注 · ')){
        tag='关注'
        status=status.slice('关注 · '.length)
      }
      const choose=data.journey&&action&&(!data.tracking||data.chooseEdition)
      status=choose?String(action):[status,prompt||check&&caption('G')+(data.tracking?' 流派':' 出装')].filter(Boolean).join('　')
    }
    const display=controls?.display?.()||{}
    if(display.quiet||scene!=='idle'||cards.length)interruptSignal()
    else if(signal){
      showSignal()
      if(signal){tag=signal.tag;status=signal.status}
    }
    if(display.quiet&&!cards.length&&scene==='idle'&&!data.confirm&&!data.attention)status=''
    const view={cards,status,tag,scene,gear,counter,notice,brief,show,supplement,left:!!display.left,
      scale:display.scale||100,lift:display.lift||0}
    const key=JSON.stringify([view,exclusive,full])
    if(key!==layout){
      revision++;layout=key;submitted=''
      if(native)visibility=''
      // 变化时立即推送，未变化时仍由 maintainOverlay 给原生进程和固定面板续期。
      share(cards.length?view:null)
    }
    if(!cards.length&&!notice&&!gear&&!status&&!supplement){
      if(native)endNative()
      ribbon.hide();evidence();return
    }
    syncNative()
    if(native){
      if(nativeView?.revision!==revision){
        nativeView={...view,exclusive,revision}
        native.show(pid,bounds,nativeView)
      }
      if(renderer==='dcomp'||renderer==='layered'){
        if(ribbon.isVisible())ribbon.hide()
        evidence();return
      }
    }
    const opening=!ribbon.isVisible()
    // 内容与位置分开失效。相同续约仍核对实际窗口位置和置顶，避免系统挪动窗口后永久偏移。
    if(opening||raise||sentRevision!==revision){
      const r={x:bounds.x,y:bounds.y,width:bounds.w,height:bounds.h}
      const area=process.platform==='win32'?screen.screenToDipRect(null,r):r
      const box=ribbonBox(bounds,area,cards.length,display)
      const before=raise&&ribbon.getBounds?ribbon.getBounds():lastBox
      if(opening||!before||box.x!==before.x||box.y!==before.y||box.width!==before.width||box.height!==before.height)
        ribbon.setBounds(box)
      lastBox=box
      if(opening||sentRevision!==revision){
        ribbon.webContents.send('ribbon',view,revision)
        sentRevision=revision
      }
    }
    evidence()
    if(opening)ribbon.showInactive()
    restoreTop(opening||raise)
  }
  const screenEvents=['display-metrics-changed','display-added','display-removed']
  function metricsChanged(){
    if(!visible||!bounds)return
    // 主副屏或 DPI 变化时物理客户区可能完全相同，仍需重算 DIP 和重建原生表面。
    endNative();invalidateLayout()
    paint(true);diagnostics()
  }
  function createRibbon(){
    if(ribbon&&!ribbon.isDestroyed())return
    const w=ribbon=newRibbon()
    w.webContents.ipc?.on('ribbon-layout',(event,id)=>{
      if(w!==ribbon||!visible||id!==revision||event.senderFrame!==w.webContents.mainFrame||
         !layout||renderer==='dcomp'||renderer==='layered')return
      submitted='layout';evidence()
    })
    w.webContents.once('did-finish-load',()=>{
      if(ribbon===w&&!w.isDestroyed()){clearTimeout(loadTimer);ready=true;paint();diagnostics()}
    })
    function lost(){
      if(ribbon!==w)return
      clearTimeout(loadTimer)
      if(restarted)return disable('提示层再次退出或无响应，已停止自动识别。请重新开启。')
      // 每次观察仅允许重建一次。重建期间不续发旧牌面，也不延长本机读取租约。
      restarted=true;ribbon=null;ready=false
      endNative();share(null);invalidateLayout();cancelRecovery()
      if(!w.isDestroyed())w.destroy()
      try{createRibbon()}catch{disable('无法重建提示层，已停止自动识别。')}
    }
    w.webContents.on('render-process-gone',lost)
    w.once?.('closed',lost)
    w.once?.('unresponsive',lost)
    // 没有完成首个布局加载时既无原生交接也无桌面提示，不能一直等待。
    loadTimer=setTimeout(lost,6500)
    w.loadFile(path.join(__dirname,'overlay.html')).catch(()=>{
      if(ribbon===w)disable('提示层无法加载，已停止自动识别。')
    })
  }
  function event(e){
    if(e.kind==='attached'){
      publish({kind:'attached',width:e.width,height:e.height})
      return
    }
    if(e.kind==='display'){
      const changed=exclusive!==e.exclusive||full!==!!e.full
      exclusive=e.exclusive;full=!!e.full;gpu=!!e.gpu;blank=!!e.blank
      known=e.known!==false;dxError=e.dxError||'';captured=true
      if(exclusive)cancelRecovery()
      if(changed){
        if(renderer==='electron')endNative()
        visibility='';paint(true)
      }
      publish({kind:'display',exclusive})
      diagnostics()
      return
    }
    if(e.kind==='focus'){
      bounds=e.rect;visible=true;exclusive=e.exclusive===true
      pid=e.pid;full=e.full===true;captured=false
      wasOpen=owner.isVisible()&&!owner.isMinimized()
      if(wasOpen)owner.hide()
      if(!topCheck)topCheck=setInterval(maintainOverlay,800)
      paint();return
    }
    if(e.kind==='blur'){
      clearOverlay();publish({kind:'clear'});return
    }
    if(e.kind==='opening'||e.kind==='openingIssue'){
      if(openingAllowed&&(visible||e.kind==='openingIssue'))publish(e.kind==='opening'?{kind:'opening',id:e.id}:{kind:'openingIssue'})
      return
    }
    if(e.kind==='owned'||e.kind==='shared'){
      if(visible)publish(e.kind==='owned'?{kind:'owned',names:e.names}:{kind:'shared',slots:e.slots,...(e.manual?{manual:true}:{})})
      return
    }
    if(e.kind==='offer'||e.kind==='partial'){
      cancelRecovery()
      // 待机提示可能被遮住。每轮稳定识别整排后可再试一次，不因单列刷新反复启动。
      if(e.kind==='offer'){
        if(!roundOpen&&renderer==='electron'&&visibility==='missing')endNative()
        roundOpen=true
      }
      // 同一局也会连续换牌。未变化列保持，空位或重新展开的整排必须等新评分。
      row++
      measurement=e.timing&&!hidden?{timing:{...e.timing},at:performance.now(),before:revision}:null
      if(data.row!==undefined){
        data.cards=e.slots.map((s,i)=>s.name&&slots[i]?.name===s.name?data.cards?.[i]:undefined)
        data.brief='';data.canFollow=false
      }
      slots=e.slots;resetMoment()
      publish({kind:e.kind,row,names:slots.map(s=>s.name)})
    }else {
      if(e.kind==='guess'||e.kind==='clear')roundOpen=false
      if(e.kind==='guess'||e.obscured)cancelRecovery()
      else if(slots.length)offerRecovery(slots.map(s=>s.name))
      slots=[];measurement=null
      if(e.kind==='guess')publish({kind:'guess',name:e.name,names:e.slots.map(s=>s.name)})
      else publish({kind:'clear'})
    }
    paint(e.kind==='offer'||e.kind==='partial')
  }
  function permit(auto,opening=false){
    disable()
    enabled=auto===true
    openingAllowed=enabled&&opening===true
    lastGame=null
    if(enabled){controls?.active(true);owner.webContents.setBackgroundThrottling(false)}
  }
  function readStart(){return ++sequence}
  function readResult(id,frame){
    if(id!==sequence)return
    lastGame=null
    if(!enabled||!frame||!isHexMode(frame.mode)){
      if(child){shutdown();publish({kind:'clear'})}
      return
    }
    const key=[frame.mode,frame.blue[0].en||frame.blue[0].name,...[frame.blue,frame.red].map(rows=>rows.map(p=>p.en||p.name).sort().join(','))].join('|')
    if(signature!==key||frame.time<previousTime){
      if(signature)resetSignals()
      shutdown()
    }
    previousTime=frame.time;signature=key
    const normal=['KIWI','ARAM_MAYHEM'].includes(String(frame.mode).toUpperCase())&&!frame.nonStandard
    const patch=!frame.gamePatch||['16.24','26.24'].includes(frame.gamePatch)
    if(openingAllowed&&(!normal||!patch)){
      if(child){shutdown();publish({kind:'clear'})}
      return
    }
    const openingMs=openingAllowed&&normal&&patch&&Number.isInteger(frame.time)&&frame.time>=0&&frame.time<120?
      (120-frame.time)*1000:0
    lastGame={id,ts:Date.now(),openingMs}
  }
  function start(opts){
    if(!enabled||!lastGame||lastGame.id!==sequence||Date.now()-lastGame.ts>3500)return false
    const openingMs=opts.opening===true?lastGame.openingMs:0
    lastGame=null
    if(!Number.isSafeInteger(opts.ticket))throw new Error('对局标记无效。')
    if(ticket!==opts.ticket){
      resetSignals()
      if(child)shutdown()
    }
    ticket=opts.ticket
    if(!child){
      closePreview()
      if(!Array.isArray(opts.labels)||opts.labels.length>800||!opts.labels.length||
        opts.labels.some(n=>typeof n!=='string'||!n||n.length>80))throw new Error('符文词库无效。')
      const current=++token
      try{
        for(const event of screenEvents)screen.on?.(event,metricsChanged)
        createRibbon()
        child=watcher.run(opts.labels,e=>{if(current===token)event(e)},msg=>{if(current===token)disable(msg)},undefined,undefined,matcher?.(opts),openingMs)
      }catch{
        disable('自动识别启动失败，请检查 Windows 组件或使用单次识别。')
        return false
      }
    }
    clearTimeout(lease)
    lease=setTimeout(()=>{if(child){shutdown();publish({kind:'clear'})}},8500)
    update(opts,true)
    return true
  }
  function update(opts,raise=false){
    if(!child||!enabled||opts.ticket!==ticket)return
    if(slots.length&&opts.row!==undefined&&opts.row!==row)return
    if(recovery?.keys.length&&!matches(opts.recent))cancelRecovery()
    data={row:opts.row,attention:opts.attention===true,cards:opts.cards,status:opts.status,show:opts.show,brief:opts.brief,title:opts.title,gear:opts.gear,
      counter:opts.counter,showGear:!!opts.showGear,recent:opts.recent,dead:opts.dead===true,confirm:opts.confirm===true,
      journey:openingAllowed&&opts.journey===true,next:hint(opts.next),nextId:hint(opts.nextId),chooseEdition:opts.chooseEdition===true,
      tracking:opts.tracking===true,minimal:opts.minimal===true,canFollow:Array.isArray(opts.options)&&opts.options.length>0}
    if(!data.showGear||data.dead&&!data.minimal){clearTimeout(inspection);inspection=null}
    // 短阵亡可能比回执还短。仅当全程跟局有真正可展示的详情时收起旧回执，复活不重播。
    const deathDetail=data.journey&&data.dead&&!data.minimal&&!slots.length&&data.showGear&&!!hint(data.gear)
    if(deathDetail&&notice)clearReceipt()
    const change=receipt.change
    if(change&&(!data.journey||!data.showGear||data.minimal||controls?.display?.()?.quiet||
        opts.signal?.frame!==change.at||opts.signal?.at!==change.at||opts.signal?.owner!==change.owner||
        opts.signal?.gear?.status!==change.status))receipt.change=null
    acceptSignal(opts.signal)
    if(!hidden&&opts.notice&&!slots.length&&!deathDetail){
      // 同一读数新到的回执仍保留确认或推断及角色，末行优先交代本次装备，不另外排队。
      const current=signal?.tag==='装备'&&signal.at===previousTime?signal:null
      resetMoment()
      notice=hint(opts.notice)
      receipt={detail:hint(opts.receipt?.detail),tip:hint(opts.receipt?.tip),change:current}
      expire=setTimeout(()=>{clearReceipt();paint()},4500)
    }
    paint(raise)
  }
  function pause(){
    sequence++;lastGame=null
    if(enabled){shutdown();publish({kind:'clear'})}
  }
  function toggle(){
    if(enabled){
      disable('自动识别已暂停，仍保留本机对局读取。',true)
      if(!owner.isDestroyed()){owner.restore();owner.show()}
      return true
    }
    return false
  }
  return {disable,permit,pause,start,update,toggle,toggleHidden,preview,closePreview,readStart,readResult,
    active:()=>enabled,hidden:()=>hidden,watching:()=>!!child}
}
module.exports={attach,ribbonBox}

