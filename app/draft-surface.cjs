'use strict'
const path=require('node:path'),{pathToFileURL}=require('node:url')

// 本人选人面板与只读备选席各自拥有预载、缩放和页面回执，互不等待对方的绘制。
function create(BrowserWindow,kind,{fail,ready}){
  const bench=kind==='bench'
  const channel='draft-'+kind
  const page=pathToFileURL(path.join(__dirname,'experience-'+channel+'.html')).href
  let win,closed=false,loaded=false,current,drawn=0,watchdog,boxKey=''
  function clear(){
    clearTimeout(watchdog)
    drawn=0;current=null
  }
  function hide(){
    if(win&&!win.isDestroyed()&&win.isVisible())win.hide()
    boxKey=''
  }
  function close(){
    closed=true
    clear()
    if(win&&!win.isDestroyed())win.destroy()
  }
  const failed=()=>{if(!closed)fail()}
  function open(){
    win=new BrowserWindow({show:false,width:bench?640:328,height:bench?60:390,frame:false,focusable:false,skipTaskbar:true,
      alwaysOnTop:true,resizable:false,maximizable:false,minimizable:false,fullscreenable:false,hasShadow:false,
      transparent:bench,backgroundColor:bench?'#00000000':'#10171d',webPreferences:{
        preload:path.join(__dirname,channel+'-preload.cjs'),partition:'hexlens-'+channel,
        contextIsolation:true,sandbox:true,nodeIntegration:false,webviewTag:false,devTools:false,
        spellcheck:false,backgroundThrottling:false,webSecurity:true}})
    win.setMenu(null)
    if(bench)win.setIgnoreMouseEvents(true)
    const wc=win.webContents
    wc.session.setPermissionRequestHandler((_wc,_permission,cb)=>cb(false))
    wc.session.setPermissionCheckHandler(()=>false)
    wc.setWindowOpenHandler(()=>({action:'deny'}))
    wc.on('will-navigate',e=>e.preventDefault())
    wc.on('will-attach-webview',e=>e.preventDefault())
    wc.once('render-process-gone',failed)
    win.once('unresponsive',failed)
    win.once('closed',failed)
    wc.once('did-finish-load',()=>{
      if(closed)return
      loaded=true;boxKey=''
      if(current)wc.send(channel+'-view',current)
    })
    win.loadURL(page).catch(failed)
  }
  function present(view,location){
    if(closed)return false
    try{
      if(!win)open()
      if(current!==view){
        clear()
        current=view
        watchdog=setTimeout(failed,loaded?3500:6500)
        if(loaded)win.webContents.send(channel+'-view',view)
      }
      const {zoom,...box}=location,key=JSON.stringify(location)
      const actual=win.getBounds()
      if(key!==boxKey||Object.keys(box).some(k=>Math.abs(actual[k]-box[k])>1)){
        win.setBounds(box);boxKey=key
        if(loaded&&Math.abs(win.webContents.getZoomFactor()-zoom)>.001)win.webContents.setZoomFactor(zoom)
      }
      if(!loaded||drawn!==view.token)return false
      const raise=!win.isVisible()||!win.isAlwaysOnTop()
      if(raise)win.setAlwaysOnTop(true,'pop-up-menu')
      if(!win.isVisible())win.showInactive()
      if(raise&&win.isVisible())win.moveTop()
      return win.isVisible()
    }catch{failed();return false}
  }
  function trusted(e){
    return !closed&&win&&!win.isDestroyed()&&e.sender===win.webContents&&e.senderFrame===win.webContents.mainFrame&&
      e.senderFrame?.url===page
  }
  function acknowledge(e,token){
    if(!trusted(e)||!current||token!==current.token||drawn===token)return
    clearTimeout(watchdog)
    drawn=token
    ready()
  }
  function accepts(e,token){
    return trusted(e)&&win.isVisible()&&current&&drawn===token&&current.token===token
  }
  return {present,hide,close,clear,acknowledge,accepts}
}
module.exports={create}
