'use strict'
const anchor=require('./draft-anchor.cjs'),surface=require('./draft-surface.cjs')
const draft=require('./draft.js')

// 客户区与显示器工作区均为 DIP。只占可见部分靠边的窄列，避开顶栏、中央选择与下方确认区。
function placement(client,work,left=false){
  const x=Math.max(client.x,work.x),y=Math.max(client.y,work.y)
  const w=Math.min(client.x+client.width,work.x+work.width)-x
  const h=Math.min(client.y+client.height,work.y+work.height)-y
  if(![x,y,w,h].every(Number.isFinite)||w<448||h<240)return null
  const margin=Math.max(8,Math.min(18,Math.round(w*.012)))
  // 1024 × 576 在 200% 缩放下只剩 512 × 288 DIP。保持最小布局宽度，按可见区域等比缩小。
  const zoom=Math.max(.70,Math.min(1,w/720,h/374))
  const width=Math.ceil(Math.max(286*zoom,Math.min(328*zoom,w*.30)))
  const height=Math.ceil(Math.max(280*zoom,Math.min(390*zoom,h*.66)))
  return {x:Math.round(left?x+margin:x+w-width-margin),y:Math.round(y+(h-height)*.46),width,height,zoom}
}
const validString=(v,n)=>typeof v==='string'&&v.length<=n
const only=(obj,fields)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).every(k=>fields.includes(k))
const modelKeys='token state hero band bandKey tier rate games rank total date version paths selected message'.split(' ')
function validModel(v,hero){
  if(!only(v,modelKeys)||v.hero!==hero||!Number.isSafeInteger(v.token)||v.token<1||!Array.isArray(v.paths)||
    !Object.hasOwn(draft.bands,v.bandKey)||draft.bands[v.bandKey]!==v.band||v.tier!==draft.tier(v.rank,v.total)||
    v.paths.length>3100||!validString(v.selected,100)||!validString(v.message,240)||
    !validString(v.band,24)||!validString(v.date,60)||!validString(v.version,24))return false
  if(![v.games,v.rank,v.total].every(n=>n===null||Number.isSafeInteger(n)&&n>=0))return false
  if(!hero)return ['waiting','unknown'].includes(v.state)&&!v.paths.length&&!v.selected&&v.rate===null&&v.games===null&&v.rank===null
  if(v.state!=='ready'||v.rate!==null&&(!Number.isFinite(v.rate)||v.rate<0||v.rate>100))return false
  const ids=new Set()
  for(const p of v.paths){
    if(!only(p,['id','name','tip','terms','evidence'])||!validString(p.id,100)||!p.id||ids.has(p.id)||!validString(p.name,160)||!validString(p.tip,600)||
      !validString(p.evidence,60)||!Array.isArray(p.terms)||p.terms.length>96||
      !p.terms.every(t=>only(t,['label','value','cls'])&&validString(t.label,60)&&validString(t.value,2048)&&validString(t.cls,30)))return false
    ids.add(p.id)
  }
  return !v.selected||ids.has(v.selected)
}

// 优先利用客户端紧靠上沿的屏幕空白；贴顶时将侧栏让到备选条下方。备选条始终穿透。
function benchPlacement(client,work,side,count){
  const x=Math.max(client.x,work.x),top=Math.max(client.y,work.y)
  const w=Math.min(client.x+client.width,work.x+work.width)-x
  const bottom=Math.min(client.y+client.height,work.y+work.height)
  const logical=count>5?108:60
  const zoom=Math.min(1,(w-12)/640,(bottom-work.y-side.height-10)/108)
  if(!Number.isFinite(zoom))return null
  if(zoom<.5){
    // 工作区被任务栏压缩时，使用侧栏对面的剩余宽度。不要占用第二块显示器。
    const right=side.x>x+w/2
    const available=(right?side.x-x:x+w-side.x-side.width)-12
    const scale=Math.min(1,available/544)
    if(scale<.4)return null
    return {x:right?x+6:side.x+side.width+6,y:top+3,width:Math.ceil(544*scale),height:Math.ceil(logical*scale),zoom:scale}
  }
  const width=Math.ceil(640*zoom),height=Math.ceil(logical*zoom)
  return {x:Math.round(x+(w-width)/2),y:Math.max(work.y+2,top-height-4),width,height,zoom}
}
function create({BrowserWindow,screen,ipcMain,send,allowed,cover,expand,watch=anchor.watch,platform=process.platform}){
  let session,seq=0,left=false,benchToken=0
  function hide(restore=true){
    session?.panel?.hide()
    session?.strip?.hide()
    if(restore)cover(false)
  }
  function stop(){
    const s=session
    session=null
    if(!s)return
    clearTimeout(s.waiting)
    s.cancel?.()
    s.strip?.close()
    s.panel?.close()
    cover(false)
  }
  function status(s,issue){
    if(session===s)send('draftPanelIssue',{round:s.round,issue})
  }
  function fail(s){
    if(!s||session!==s||s.failed)return
    stop()
    // 同一轮只在玩家明确重试时重启，避免持续失败的定位进程随换人反复启动。
    session=s
    s.failed=true;s.rect=null;s.cancel=s.panel=s.strip=null
    queueMicrotask(()=>status(s,'failed'))
  }
  function stripFailed(s){
    if(session!==s||s.stripFailed)return
    s.stripFailed=true
    s.strip?.close()
    s.strip=null
    send('draftBenchIssue',{round:s.round})
  }
  function showBench(s,box){
    if(!box||!s.seats?.length||s.stripFailed)return s.strip?.hide()
    try{
      const {band,bandKey}=s.view
      if(!s.benchView||s.benchView.band!==band){
        const board=draft.standings(globalThis.HEX_DATA,bandKey)
        const rows=draft.benchRows(board,s.seats.slice(0,10))
        s.benchView={token:++benchToken,band,rows}
      }
      s.strip??=surface.create(BrowserWindow,'bench',{fail:()=>stripFailed(s),ready:refresh})
      s.strip.present(s.benchView,box)
    }catch{stripFailed(s)}
  }
  function refresh(){
    const s=session
    if(!s||s.failed||!s.rect||!allowed())return hide()
    if(!s.view)return hide(false)
    if(s.muted){hide(false);cover(true);return}
    try{
      const rect=screen.screenToDipRect(null,s.rect)
      const work=screen.getDisplayMatching(rect).workArea
      const box=placement(rect,work,left)
      if(!box)return hide()
      // 启用备选时固定预留两行位置，别人换人不会把流派按钮从鼠标下挪走。
      const reserve=s.withBench&&benchPlacement(rect,work,box,10)
      const benchBox=s.seats?.length&&!s.stripFailed?benchPlacement(rect,work,box,s.seats.length):null
      if(reserve&&reserve.x<box.x+box.width&&reserve.x+reserve.width>box.x)
        box.y=Math.max(box.y,reserve.y+reserve.height+4)
      s.panel??=surface.create(BrowserWindow,'panel',{fail:()=>fail(s),ready:refresh})
      if(s.panel.present(s.view,box)){
        cover(true)
        showBench(s,benchBox)
      }
    }catch{fail(s)}
  }
  function begin(s){
    try{
      const cancel=watch(rect=>{
        if(session!==s||s.failed)return
        s.rect=rect
        refresh()
      },()=>fail(s))
      if(s.failed||session!==s)cancel()
      else s.cancel=cancel
    }catch{fail(s)}
  }
  function resume(){
    const s=session
    if(!s||!allowed()||!s.muted&&!s.failed)return false
    if(s.failed){
      session={...s,failed:false,muted:false}
      begin(session)
      if(session.failed)return false
    }else s.muted=false
    status(session,'')
    refresh()
    return true
  }
  function follow(value){
    if(platform!=='win32'||value.state!=='select'){stop();return 0}
    // 每次本人变化都使上一份选择过期，包括同一轮 A → B → A。单独更换备选席不打断点击。
    if(session?.round!==value.round){
      stop()
      const s=session={round:value.round,rect:null,muted:false}
      begin(s)
    }
    const s=session
    s.latest=0
    s.hero=value.hero
    s.withBench=value.withBench===true
    s.seq=++seq
    s.view=s.benchView=s.seats=null
    clearTimeout(s.waiting)
    s.panel?.clear();s.strip?.clear()
    hide(false)
    if(s.panel)s.waiting=setTimeout(()=>fail(s),6500)
    return seq
  }
  function bench(value){
    const s=session
    if(!s?.withBench||s.round!==value.round)return
    s.seats=value.seats
    s.benchView=null
    s.strip?.clear();s.strip?.hide()
    refresh()
  }
  function update(id,view){
    const s=session
    if(!s||id!==s.seq)return false
    if(view!==null&&view?.token<=s.latest)return false
    clearTimeout(s.waiting)
    if(view===null||!validModel(view,s.hero)){
      s.view=null;s.panel?.clear();hide()
      return view===null
    }
    if(s.view?.bandKey!==view.bandKey){
      s.benchView=null;s.strip?.clear();s.strip?.hide()
    }
    s.view=view;s.latest=view.token
    refresh()
    return true
  }
  const drawnView=(e,token)=>session?.panel?.acknowledge(e,token)
  const drawnBench=(e,token)=>session?.strip?.acknowledge(e,token)
  function clicked(e,data){
    const s=session
    if(!s?.view||!s.rect||s.muted||!allowed()||data?.token!==s.view.token||!s.panel?.accepts(e,data.token))return
    if(data.action==='side'){left=!left;refresh()}
    if(data.action==='hide'){s.muted=true;hide(false);status(s,'muted')}
    if(data.action==='expand'){s.rect=null;hide();expand()}
    if(data.action==='choose'&&s.view.paths.some(p=>p.id===data.id)){
      // 实际预选仍由主窗再次按流派版本和当前选择核对。重复点按不反转未收到的回执。
      send('draftPanelChoose',{seq:s.seq,token:s.view.token,id:data.id})
    }
  }
  ipcMain.on('draft-panel-click',clicked)
  ipcMain.on('draft-panel-drawn',drawnView)
  ipcMain.on('draft-bench-drawn',drawnBench)
  return {follow,update,refresh,resume,bench,dispose(){
    stop()
    ipcMain.off('draft-panel-click',clicked)
    ipcMain.off('draft-panel-drawn',drawnView)
    ipcMain.off('draft-bench-drawn',drawnBench)
  }}
}
module.exports={create,placement,benchPlacement,validModel}
