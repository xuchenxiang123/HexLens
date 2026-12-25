'use strict'
const {app, BrowserWindow, ipcMain, globalShortcut, screen, safeStorage, session, net, clipboard}=require('electron')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const fs=require('node:fs')
const game=require('./game.cjs')
const ai=require('./ai.cjs')
const ui=pathToFileURL(path.join(__dirname,'index.html')).href
let win, vault, locked=false, activeRequest, saving=false, scanning=false, captureAllowed=false
let compact=false, normalHeight, top=true, alpha=1, assistant
const failed=[]
app.setName('HexLens')
app.setAppUserModelId?.('HexLens.Overlay')
const dir=app.getPath('userData')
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
function flags(){ return {locked,compact,top,alpha,failed} }
function send(kind,value) {
  if(win && !win.isDestroyed()) win.webContents.send('event',{kind,value})
}
function lock(value){
  locked=!!value
  win.setIgnoreMouseEvents(locked,{forward:true})
  send('window',flags())
}
function toggle() {
  if(scanning)return
  if(assistant.toggle()){if(locked)lock(false);return}
  if(locked) {lock(false); win.show(); return}
  if(win.isVisible() && !win.isMinimized()) win.hide()
  else {win.restore();win.showInactive()}
}
function action(type,arg) {
  if(type==='close') win.close()
  else if(type==='min') win.minimize()
  else if(type==='top') {top=!top;win.setAlwaysOnTop(top,'floating')}
  else if(type==='alpha' && Number.isFinite(arg)) {alpha=Math.max(.55,Math.min(1,arg));win.setOpacity(alpha)}
  else if(type==='lock' && !failed.includes('P')) lock(!locked)
  else if(type==='compact') {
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
  session.defaultSession.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false))
  session.defaultSession.setPermissionCheckHandler(()=>false)
  win=new BrowserWindow({...geometry(),title:'海斗镜 · HexLens',show:false,frame:false,backgroundColor:'#10171d',
    minWidth:396,minHeight:480,maxWidth:760,maxHeight:8000,alwaysOnTop:true,fullscreenable:false,maximizable:false,
    autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,
      nodeIntegration:false,sandbox:true,webSecurity:true,webviewTag:false,devTools:false,spellcheck:false}})
  win.setMenu(null)
  assistant=require('./assistant.cjs').attach(win,send)
  function revoke(){captureAllowed=false;assistant.disable()}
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
  win.on('closed',()=>app.quit())
  win.on('restore',()=>{if(locked)lock(false)})
  for(const [key,invoke] of Object.entries({H:toggle,P:()=>lock(!locked),R:()=>{if(!scanning && win.isVisible())send('ocr')}}))
    if(!globalShortcut.register('Control+Alt+'+key,invoke)) failed.push(key)
  route('info',()=>({providers:vault.status(),window:flags()}))
  route('window',action)
  route('permit',(v,automatic)=>{
    if(v&&scanning)throw new Error('请等待单次识别结束。')
    captureAllowed=v===true
    assistant.permit(captureAllowed&&automatic===true)
    return captureAllowed
  },true)
  route('watch',opts=>assistant.start(opts),true)
  route('update',opts=>assistant.update(opts))
  route('pause',()=>assistant.pause())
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
      assistant.readResult(id,frame)
      return frame
    }catch(e){assistant.readResult(id,null);throw e}
  },true)
  route('scan',async names=>{
    if(!captureAllowed)throw new Error('请先开启本机读取。')
    if(assistant.active())throw new Error('自动识别已打开，无需再次扫描。')
    if(scanning)throw new Error('正在识别中。')
    if(!Array.isArray(names)||names.length>800||names.some(n=>typeof n!=='string'||n.length>80))throw new Error('本机词库无效。')
    scanning=true
    try {
      win.hide()
      await new Promise(resolve=>setTimeout(resolve,300))
      return await game.scanCards(names)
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

