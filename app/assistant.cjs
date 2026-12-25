'use strict'
const path=require('node:path')
const {BrowserWindow,screen}=require('electron')
const watcher=require('./watcher.cjs')
const modes=new Set(['KIWI','KIWI_JADE','ARAM_MAYHEM'])
const hint=x=>typeof x==='string'?x.slice(0,80):''
// 自动识别只在通过本机对局检查、用户本次开启、读取器有新鲜心跳时运行。
// 独立透明提示窗不提供 Node 能力或控制接口，也不会把 OCR 文本回传到用户界面。
function attach(owner,send,matcher){
  let enabled=false,child=null,ribbon=null,ready=false,lease=null,ticket=0,token=0
  let bounds=null,slots=[],visible=false,wasOpen=false,data={},notice='',expire=null,signature='',previousTime=0
  let lastGame,sequence=0
  function publish(payload){send('watch',{...payload,ticket})}
  function clearOverlay(){
    bounds=null;slots=[];notice='';clearTimeout(expire)
    if(ribbon&&!ribbon.isDestroyed())ribbon.hide()
    if(wasOpen&&!owner.isDestroyed()&&!owner.isMinimized()&&!owner.isVisible())owner.showInactive()
    wasOpen=false;visible=false
  }
  function shutdown(){
    clearTimeout(lease);token++
    const prev=child
    child=null;prev?.stop()
    clearOverlay()
    if(ribbon&&!ribbon.isDestroyed())ribbon.destroy()
    ready=false;ribbon=null;data={};signature=''
  }
  function disable(reason){
    sequence++;lastGame=null
    enabled=false;shutdown()
    if(!owner.isDestroyed()&&!owner.webContents.isDestroyed())owner.webContents.setBackgroundThrottling(true)
    if(reason)publish({kind:'disabled',message:reason})
  }
  function paint(){
    if(!ready||!visible||!bounds||!ribbon||ribbon.isDestroyed())return
    // 只有同时匹配当前候选版本、原始卡名和卡位时才画提示。过期建议绝不挪到新卡旁。
    const cards=slots.map((s,i)=>{
      if(!s.name)return {x:s.x,name:'识别中',note:'等待卡面稳定',value:''}
      const c=data.cards?.[i]
      const matched=c?.name===s.name
      const via={icon:'图标',both:'双重确认',text:'文字'}[s.via]
      const note=matched?hint(c.note):'卡位已识别'
      return {x:s.x,name:s.name,note:via?via+' · '+note:note,value:matched?hint(c.value):''}
    })
    const gear=data.showGear?hint(data.gear):'',counter=data.showGear?hint(data.counter):''
    if(!cards.length&&!notice&&(!gear||!data.showGear)){ribbon.hide();return}
    const r={x:bounds.x,y:bounds.y,width:bounds.w,height:bounds.h}
    const area=process.platform==='win32'?screen.screenToDipRect(null,r):r
    const box={x:area.x,y:area.y+Math.max(0,Math.round(area.height*(cards.length ? .21 : .17))-72),width:area.width,height:72}
    ribbon.setBounds(box)
    ribbon.webContents.send('ribbon',{cards,gear,counter,notice,show:hint(data.show)})
    if(!ribbon.isVisible())ribbon.showInactive()
  }
  function createRibbon(){
    if(ribbon&&!ribbon.isDestroyed())return
    const w=ribbon=new BrowserWindow({show:false,width:500,height:72,frame:false,transparent:true,
      focusable:false,acceptFirstMouse:false,skipTaskbar:true,alwaysOnTop:true,resizable:false,hasShadow:false,
      backgroundColor:'#00000000',webPreferences:{preload:path.join(__dirname,'overlay-preload.cjs'),contextIsolation:true,
      sandbox:true,nodeIntegration:false,devTools:false,backgroundThrottling:false}})
    w.setIgnoreMouseEvents(true)
    w.setAlwaysOnTop(true,'floating')
    w.webContents.setWindowOpenHandler(()=>({action:'deny'}))
    w.webContents.on('will-navigate',e=>e.preventDefault())
    w.webContents.once('did-finish-load',()=>{
      if(ribbon===w&&!w.isDestroyed()){ready=true;paint()}
    })
    w.webContents.on('render-process-gone',()=>{if(ribbon===w)disable('提示层意外退出，已停止自动识别。')})
    w.loadFile(path.join(__dirname,'overlay.html')).catch(()=>{
      if(ribbon===w)disable('提示层无法加载，已停止自动识别。')
    })
  }
  function event(e){
    if(e.kind==='focus'){
      bounds=e.rect;visible=true
      wasOpen=owner.isVisible()&&!owner.isMinimized()
      if(wasOpen)owner.hide()
      paint();return
    }
    if(e.kind==='blur'){
      clearOverlay();publish({kind:'clear'});return
    }
    if(e.kind==='offer'||e.kind==='partial'){
      slots=e.slots;notice='';clearTimeout(expire)
      publish({kind:e.kind,names:slots.map(s=>s.name)})
    }else {
      slots=[]
      if(e.kind==='guess')publish({kind:'guess',name:e.name,names:e.slots.map(s=>s.name)})
      else publish({kind:'clear'})
    }
    paint()
  }
  function permit(auto){
    disable()
    enabled=auto===true
    lastGame=null
    if(enabled)owner.webContents.setBackgroundThrottling(false)
  }
  function readStart(){return ++sequence}
  function readResult(id,frame){
    if(id!==sequence)return
    lastGame=null
    if(!enabled||!frame||!modes.has(frame.mode.toUpperCase())){
      if(child){shutdown();publish({kind:'clear'})}
      return
    }
    const key=[frame.mode,frame.blue[0].en||frame.blue[0].name,...[frame.blue,frame.red].map(rows=>rows.map(p=>p.en||p.name).sort().join(','))].join('|')
    if(signature!==key||frame.time<previousTime)shutdown()
    previousTime=frame.time;signature=key
    lastGame={id,ts:Date.now()}
  }
  function start(opts){
    if(!enabled||!lastGame||lastGame.id!==sequence||Date.now()-lastGame.ts>3500)return false
    lastGame=null
    if(!Number.isSafeInteger(opts.ticket))throw new Error('对局标记无效。')
    if(child&&ticket!==opts.ticket)shutdown()
    ticket=opts.ticket
    if(!child){
      if(!Array.isArray(opts.labels)||opts.labels.length>800||!opts.labels.length||
        opts.labels.some(n=>typeof n!=='string'||!n||n.length>80))throw new Error('符文词库无效。')
      const current=++token
      try{
        createRibbon()
        child=watcher.run(opts.labels,e=>{if(current===token)event(e)},msg=>{if(current===token)disable(msg)},undefined,undefined,matcher?.(opts))
      }catch{
        disable('自动识别启动失败，请检查 Windows 组件或使用单次识别。')
        return false
      }
    }
    clearTimeout(lease)
    lease=setTimeout(()=>{if(child){shutdown();publish({kind:'clear'})}},8500)
    update(opts)
    return true
  }
  function update(opts){
    if(!child||!enabled||opts.ticket!==ticket)return
    data={cards:opts.cards,show:opts.show,gear:opts.gear,counter:opts.counter,showGear:!!opts.showGear}
    if(opts.notice){
      notice=hint(opts.notice)
      clearTimeout(expire)
      expire=setTimeout(()=>{notice='';paint()},2700)
    }
    paint()
  }
  function pause(){
    sequence++;lastGame=null
    if(enabled){shutdown();publish({kind:'clear'})}
  }
  function toggle(){
    if(enabled){
      disable('自动识别已暂停，仍保留本机对局读取。')
      if(!owner.isDestroyed()){owner.restore();owner.show()}
      return true
    }
    return false
  }
  return {disable,permit,pause,start,update,toggle,readStart,readResult,active:()=>enabled}
}
module.exports={attach}

