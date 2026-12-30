'use strict'
const {app, BrowserWindow, ipcMain, globalShortcut, screen, safeStorage, session, net, clipboard, shell, dialog}=require('electron')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const fs=require('node:fs')
const game=require('./game.cjs')
const ai=require('./ai.cjs')
const ui=pathToFileURL(path.join(__dirname,'index.html')).href
let win, vault, locked=false, activeRequest, saving=false, scanning=false, captureAllowed=false
let compact=false, normalHeight, top=true, alpha=1, assistant
let controls,draftWatch,draftFollow,draftPanel,folded=''
app.setName('HexLens')
app.setAppUserModelId?.('HexLens.Overlay')
const dir=app.getPath('userData')
// 既有安装包的编号表与统计数据同批发布。新版离线包把编号直接写入统计快照。
function loadLexicon(){
  require('./data.js')
  const db=globalThis.HEX_DATA
  const catalog=require('../mcp/catalog.json')
  const ids=db.augmentIds||(catalog.seq===db.seq&&catalog.version===db.version?catalog.augments:null)
  if(!ids)return null
  const entries=Object.entries(ids).map(([id,name])=>({id:Number(id),name}))
  if(entries.length!==Object.keys(db.rarities).length||entries.some(e=>!Object.hasOwn(db.rarities,e.name)))return null
  const base={patch:db.version,release:db.seq,entries}
  const request=(url,options)=>net.fetch(url,{...options,bypassCustomProtocolHandlers:true})
  const service=require('./lexicon.cjs').createLexicon(dir,base,{request})
  const {createMatcher,decodeIcon}=require('./icons.cjs')
  const icons=require('./icon-store.cjs').createIconStore(dir,{request,decode:decodeIcon})
  let prepared,lastIndex
  function describe(snapshot,iconError=''){
    const {patch,release,checkedAt,entries}=snapshot
    const index=icons.read(snapshot)
    const groups=index?.groups.length||0
    // 同一张卡改名或同名换 ID 都不能继承旧样本。
    return {patch,release,checkedAt,groups,iconError,names:entries.map(e=>e.name),
      unrated:entries.filter(e=>ids[e.id]!==e.name).map(e=>e.name)}
  }
  async function check(force){
    const snapshot=await service.check(force)
    // 词库可单独更新。图标暂不可用时仍让新版文字识别生效，不带入旧版特征。
    try{await icons.check(snapshot,force)}
    catch(err){return describe(snapshot,err.message)}
    return describe(snapshot)
  }
  function matcher({labels,patch,release}){
    const snapshot=service.snapshot()
    if(snapshot.patch!==patch||snapshot.release!==release||labels.length!==snapshot.entries.length||
       !snapshot.entries.every((e,i)=>e.name===labels[i]))return null
    const index=icons.read(snapshot)
    if(!index)return null
    if(index!==lastIndex){
      prepared=createMatcher(index,snapshot.entries)
      lastIndex=index
    }
    return prepared
  }
  return {read:()=>describe(service.snapshot()),check,matcher}
}
const boundsFile=path.join(dir,'bounds.json')
function geometry() {
  let box
  try {
    box=JSON.parse(fs.readFileSync(boundsFile,'utf8'))
    if(!['x','y','width','height'].every(k=>Number.isInteger(box[k]) && Math.abs(box[k])<50000)) box=null
  } catch { box=null }
  const a=(box?screen.getDisplayMatching(box):screen.getPrimaryDisplay()).workArea
  const width=Math.min(a.width,Math.max(396,Math.min(760,box?.width||454)))
  const height=Math.min(a.height,Math.max(480,box?.height||756))
  return {width,height,x:Math.max(a.x,Math.min(a.x+a.width-width,box?.x??a.x+a.width-width-28)),
    y:Math.max(a.y,Math.min(a.y+a.height-height,box?.y??a.y+Math.round((a.height-height)/2)))}
}
function flags(){ return {locked,compact,top,alpha,hidden:assistant?.hidden()||false,...controls.snapshot()} }
function send(kind,value) {
  if(win && !win.isDestroyed()&&!win.webContents.isDestroyed()) win.webContents.send('event',{kind,value})
}
function lock(value){
  locked=!!value
  if(locked)draftWatch?.stop()
  draftPanel?.refresh()
  win.setIgnoreMouseEvents(locked,{forward:true})
  send('window',flags())
}
function toggle() {
  if(scanning)return
  const selecting=draftWatch?.active()||draftFollow?.state()==='select'
  draftWatch?.stop()
  if(selecting)draftFollow?.stop()
  if(assistant.toggle()){if(locked)lock(false);return}
  if(selecting&&win.isVisible()&&!win.isMinimized())return
  if(locked) {lock(false); win.show(); return}
  if(win.isVisible() && !win.isMinimized()) win.hide()
  else {win.restore();win.showInactive()}
}
function action(type,arg) {
  if(type==='close') win.close()
  else if(type==='min') win.minimize()
  else if(type==='top') {top=!top;win.setAlwaysOnTop(top,'floating')}
  else if(type==='alpha' && Number.isFinite(arg)) {alpha=Math.max(.55,Math.min(1,arg));win.setOpacity(alpha)}
  else if(type==='lock' && !controls.failed().includes('P')) lock(!locked)
  else if(type==='hideHints') assistant.toggleHidden()
  else if(type==='compact') {
    draftWatch?.stop()
    compact=!compact
    const b=win.getBounds()
    if(compact)normalHeight=b.height
    const a=screen.getDisplayMatching(b).workArea
    const height=compact?202:Math.min(normalHeight,a.height)
    win.setMinimumSize(396,compact?202:480)
    win.setMaximumSize(760,compact?202:8000)
    win.setBounds({x:b.x,y:Math.min(b.y,a.y+a.height-height),width:b.width,height})
  }
  return flags()
}
function route(name,handler,diagnostic=false) {
  ipcMain.handle(name,async (e,...args)=>{
    if(!win||win.isDestroyed()||e.sender!==win.webContents || e.senderFrame!==win.webContents.mainFrame ||
      e.senderFrame.url!==ui) return {error:'来源不受信任。'}
    try {return {value:await handler(...args)}} catch (err) {
      return {error:diagnostic||err instanceof ai.UserError ? err.message : '操作失败，请检查本机权限、加密服务和存储空间。'}
    }
  })
}
function start() {
  vault=ai.vault(dir,safeStorage)
  const lexicon=loadLexicon()
  session.defaultSession.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false))
  session.defaultSession.setPermissionCheckHandler(()=>false)
  win=new BrowserWindow({...geometry(),title:'海斗镜 · HexLens',show:false,frame:false,backgroundColor:'#10171d',
    minWidth:396,minHeight:480,maxWidth:760,maxHeight:8000,alwaysOnTop:true,fullscreenable:false,maximizable:false,
    autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,
      nodeIntegration:false,sandbox:true,webSecurity:true,webviewTag:false,devTools:false,spellcheck:false}})
  win.setMenu(null)
  const relay=require('./game-assist.cjs').createGameAssist()
  let linkGeneration=0
  function stopLink(){linkGeneration++;relay.stop()}
  const {createControls,display}=require('./controls.cjs')
  controls=createControls(fs,path.join(dir,'overlay-controls.json'),globalShortcut,{
    H:toggle,P:()=>lock(!locked),R:()=>{if(!scanning&&!draftWatch?.active()&&win.isVisible())send('ocr')},
    J:()=>assistant.toggleHidden()
  })
  const stateChanged=()=>{send('window',flags());draftPanel?.refresh()}
  assistant=require('./assistant.cjs').attach(win,send,lexicon?.matcher,{publish:view=>relay.publish(view),stop:stopLink},
    {key:controls.key,display:controls.display,active:on=>{controls.active(on);stateChanged()},stateChanged})
  function revoke(){
    folded=''
    draftFollow?.stop()
    draftWatch?.stop()
    captureAllowed=false
    assistant.disable()
  }
  function unfold(){
    folded=''
    if(!win.isVisible()&&!win.isMinimized())win.showInactive()
  }
  // 只有助手自己收起的主窗可以自动恢复。切出客户端、停止跟随和定位故障都应能回到原窗口。
  draftPanel=require('./draft-panel.cjs').create({BrowserWindow,screen,ipcMain,send,
    allowed:()=>!scanning&&!locked&&!win.isDestroyed()&&!assistant.hidden()&&
      (win.isVisible()||win.isMinimized()||folded==='panel')&&draftFollow?.state()==='select',
    cover:on=>{
      if(win.isDestroyed())return
      if(on){
        if(!folded&&win.isVisible()&&!win.isMinimized()&&!controls.failed().includes('H')){
          folded='panel';win.hide()
        }
      }else if(folded==='panel')unfold()
    },
    expand:()=>{
      if(compact){action('compact');stateChanged()}
      if(win.isMinimized())win.restore()
      win.show()
      send('draftExpand')
    }})
  route('draftPanel',(seq,view)=>draftPanel.update(seq,view))
  function onFollow(value){
    if(folded==='panel'&&value.state==='playing')folded='playing'
    const panelSeq=draftPanel.follow(value)
    send('draftFollow',panelSeq?{...value,panelSeq}:value)
    // 只恢复跟随逻辑自己收起的窗口。让玩家主动最小化、隐藏和关闭的窗口保持原样。
    if(folded&&folded!=='panel'&&!win.isDestroyed()&&(['select','off'].includes(value.state)||
      folded==='playing'&&value.state==='idle'||folded==='waiting'&&value.state==='unavailable')){
      unfold()
    }
  }
  win.on('show',()=>{folded=''})
  win.on('hide',()=>draftWatch?.stop())
  win.on('minimize',()=>{draftWatch?.stop();draftPanel.refresh()})
  win.webContents.on('render-process-gone',revoke)
  win.webContents.on('did-start-navigation',revoke)
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  win.webContents.on('will-navigate',event=>event.preventDefault())
  win.webContents.on('will-attach-webview',event=>event.preventDefault())
  win.on('close',()=>{
    revoke()
    activeRequest?.abort()
    const b=win.getNormalBounds()
    if(compact)b.height=normalHeight
    try {fs.writeFileSync(boundsFile,JSON.stringify(b))} catch {console.warn('无法保存窗口位置')}
  })
  win.on('closed',()=>{draftPanel.dispose();app.quit()})
  win.on('restore',()=>{if(locked)lock(false)})
  route('previewHints',(count,prefs)=>{
    if(count===null)return assistant.closePreview()
    if(![0,3,4].includes(count)||!prefs||scanning||assistant.watching())throw Error('请在识别暂停后选择预览场景。')
    return assistant.preview(count,display(prefs))
  },true)
  route('saveControls',prefs=>{
    if(assistant.watching()||scanning)throw Error('请在识别暂停后修改局内设置。')
    controls.save(prefs)
    return flags()
  },true)
  route('info',()=>({providers:vault.status(),window:flags(),lexicon:lexicon?.read()}))
  let builds
  route('builds',(...args)=>{
    builds??=require('./build-host.cjs').handler(dir,win,dialog)
    return builds(...args)
  },true)
  route('lexicon',force=>{
    if(!lexicon)throw new Error('离线数据缺少匹配的符文编号，请用新版数据工具更新。')
    if(captureAllowed||scanning)throw new Error('本机读取期间词库已锁定，请在局外检查。')
    return lexicon.check(force===true)
  },true)
  route('window',action)
  // 跟随与手动框选各有独立的前台授权。渲染器不能指定端口、路径、请求、坐标或词典。
  route('draft',command=>{
    if(command==='stop'){draftWatch?.stop();return false}
    if(command==='unfollow'){draftFollow?.stop();return false}
    if(command==='resumePanel'){
      if(draftFollow?.state()!=='select'||!win.isVisible()||!win.isFocused()||win.isMinimized()||locked||scanning)return false
      return draftPanel.resume()
    }
    if(command==='fold'||command==='wait'){
      const waiting=command==='wait'
      if(draftFollow?.state()!==(waiting?'idle':'playing')||locked||compact||!win.isVisible()||
        win.isMinimized()||controls.failed().includes('H')||waiting&&!win.isFocused())return false
      folded=waiting?'waiting':'playing'
      win.hide()
      return true
    }
    if(!['start','follow','followBench'].includes(command))throw Error('选人识别操作无效。')
    if(compact||locked||scanning||assistant.watching()||!win.isVisible()||win.isMinimized()||!win.isFocused())
      throw Error(command==='start'?'请展开海斗镜，在选人页前台开启。':'请展开海斗镜主窗并保持在前台，再试一次。')
    if(command==='follow'||command==='followBench'){
      if(draftWatch?.active())throw Error('请先停止框选识别。')
      draftFollow??=require('./draft-follow.cjs').createFollow(globalThis.HEX_DATA.champions,onFollow,{
        onBench:value=>{draftPanel.bench(value);send('draftBench',value)}
      })
      draftFollow.start(command==='followBench')
      return true
    }
    if(draftFollow?.active())throw Error('请先停止选人跟随，再单独允许框选。')
    draftWatch??=require('./draft-watch.cjs').createDraftWatch(globalThis.HEX_DATA.champions,value=>send('draft',value))
    draftWatch.start()
    return true
  },true)
  route('permit',(v,automatic,opening)=>{
    if(v&&scanning)throw new Error('请等待单次识别结束。')
    draftWatch?.stop()
    captureAllowed=v===true
    if(!captureAllowed)draftFollow?.stop()
    assistant.permit(captureAllowed&&automatic===true,opening===true&&!!draftFollow?.active())
    return captureAllowed
  },true)
  route('watch',opts=>assistant.start(opts),true)
  route('update',opts=>assistant.update(opts))
  route('pause',()=>assistant.pause())
  route('gameAssist',async command=>{
    if(command==='stop'){stopLink();return false}
    if(command!=='copy'&&command!=='open')throw new Error('全屏提示操作无效。')
    if(!captureAllowed||!assistant.active())throw new Error('请先开启本机读取与自动识别。')
    if(command==='open'){
      // 仅唤起系统小组件，绝不把剪贴板链接、令牌或外部参数传递给系统协议。
      try{
        await shell.openExternal('ms-gamebar://launch/activate/Microsoft.Edge.GameAssist_8wekyb3d8bbwe_App_EdgeGameAssist')
      }catch{throw new Error('未能打开游戏栏，请按 Win + G 手动打开 Edge Game Assist。')}
      return
    }
    const generation=linkGeneration
    try{
      const url=await relay.start()
      // 链接只写入剪贴板。若等待监听期间关闭或重启了服务，旧请求不能写入。
      if(generation!==linkGeneration||!captureAllowed||!assistant.active())return false
      clipboard.writeText(url)
      return true
    }catch{
      if(generation!==linkGeneration)return false
      stopLink()
      throw new Error('未能创建或复制本机全屏链接，请稍后重试。')
    }
  },true)
  route('copyPlan',text=>{
    if(typeof text!=='string'||text.length>8192)throw new Error()
    const plan=JSON.parse(text)
    if(!plan.title?.startsWith('海斗镜 · ')||!plan.blocks?.length)throw new Error()
    clipboard.writeText(text)
  })
  route('read',async()=>{
    if(!captureAllowed)throw new Error('请先开启本机读取。')
    const id=assistant.readStart()
    try{
      const frame=await game.readLive()
      draftWatch?.stop()
      assistant.readResult(id,frame)
      return frame
    }catch(e){
      assistant.readResult(id,null)
      if(e?.code==='GAME_END'){
        // 结束帧可能先于客户端的大厅事件。只恢复自动收起且仍在本次读取中的窗口。
        if(captureAllowed&&folded==='playing'&&!win.isDestroyed())unfold()
        return {ended:true}
      }
      throw e
    }
  },true)
  route('scan',async (names,version)=>{
    if(!captureAllowed)throw new Error('请先开启本机读取。')
    if(assistant.active())throw new Error('自动识别已打开，无需再次扫描。')
    if(scanning)throw new Error('正在识别中。')
    if(!Array.isArray(names)||names.length>800||names.some(n=>typeof n!=='string'||n.length>80))throw new Error('本机词库无效。')
    draftWatch?.stop()
    scanning=true
    try {
      win.hide()
      await new Promise(resolve=>setTimeout(resolve,300))
      return await game.scanCards(names,lexicon?.matcher({...version,labels:names}))
    } finally { scanning=false;if(win&&!win.isDestroyed())win.showInactive() }
  },true)
  route('key',async data=>{
    if(saving||activeRequest)throw new ai.UserError('请等待上一次操作完成。')
    saving=true
    try {return await vault.update(data)} finally {saving=false}
  })
  route('cancel',()=>activeRequest?.abort())
  route('ask',async data=>{
    if(saving||activeRequest)throw new ai.UserError('请等待上一次操作完成。')
    activeRequest=new AbortController()
    try {
      return await ai.ask(data,vault,(url,opts)=>net.fetch(url,{...opts,bypassCustomProtocolHandlers:true}),activeRequest.signal)
    } finally {activeRequest=null}
  })
  win.once('ready-to-show',()=>win.show())
  win.loadURL(ui)
}
if(!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance',()=>{if(win&&!win.isDestroyed()){lock(false);win.show()}})
  app.whenReady().then(start)
  app.on('will-quit',()=>globalShortcut.unregisterAll())
}

