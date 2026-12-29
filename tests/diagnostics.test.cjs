'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const {EventEmitter}=require('node:events')

// 用模拟窗口和原生回调验证交接顺序，不启动 PowerShell、不操作桌面。
function scene(t,relay=null){
  t.mock.timers.enable({apis:['setTimeout','setInterval','Date']})
  const layers=[],events=[],draws=[]
  let emit,ribbon
  class Window{
    constructor(opts){
      assert.equal(opts.focusable,false)
      ribbon=this
      this.raised=0
      this.open=false
      this.webContents=Object.assign(new EventEmitter(),{
        setWindowOpenHandler(){},send:(_,v)=>draws.push(v)
      })
    }
    setIgnoreMouseEvents(v){assert.equal(v,true)}
    setAlwaysOnTop(v){this.top=v}
    isAlwaysOnTop(){return this.top}
    moveTop(){this.raised++}
    setBounds(box){this.box=box}
    async loadFile(){this.webContents.emit('did-finish-load')}
    isVisible(){return this.open}
    isDestroyed(){return !!this.closed}
    hide(){this.open=false}
    showInactive(){this.open=true}
    destroy(){this.closed=true}
  }
  const screen=Object.assign(new EventEmitter(),{screenToDipRect:(_,r)=>r})
  const modules={
    'node:path':path,
    electron:{BrowserWindow:Window,screen,globalShortcut:{}},
    './game.cjs':require('../app/game.cjs'),
    './watcher.cjs':{run(names,cb){emit=cb;return {stop(){}}}},
    './native.cjs':{start(status){
      const handle={status,frames:[],stops:0,
        show(pid,bounds,view){this.frames.push({pid,bounds,view})},
        stop(){this.stops++}}
      layers.push(handle)
      return handle
    }}
  }
  const filename=require.resolve('../app/assistant.cjs'),mod={exports:{}}
  vm.compileFunction(fs.readFileSync(filename,'utf8'),['module','require','__dirname','process'])(
    mod,id=>modules[id],path.dirname(filename),{platform:'win32'})
  const owner={isVisible:()=>false,isDestroyed:()=>false,webContents:{setBackgroundThrottling(){},isDestroyed:()=>false}}
  const session=mod.exports.attach(owner,(_,msg)=>events.push(msg),null,relay)
  t.after(()=>session.disable())
  const labels=['死之舞','软弹啪叽抓','你摸不到']
  const cards=labels.map((name,i)=>({name,value:'BCS'[i],rarity:['gold','prismatic','other'][i]}))
  const slots=labels.map((name,i)=>({name,x:.309+.191*i}))
  const data={ticket:1,status:'乌迪尔',cards}
  session.permit(true)
  session.readResult(session.readStart(),{mode:'KIWI',time:21,blue:[{name:'乌迪尔'}],red:[]})
  assert.equal(session.start({...data,labels}),true)
  const mode=exclusive=>emit({kind:'display',full:true,gpu:true,exclusive})
  const focus=()=>{
    emit({kind:'focus',pid:73,rect:{x:0,y:0,w:3840,h:2160},exclusive:true,full:true})
    mode(true)
  }
  focus()
  const fail=()=>{
    const handle=layers.at(-1)
    for(const state of ['dcomp','checking','layered','checking','missing'])handle.status(state)
    assert.equal(handle.stops,1)
    assert.equal(ribbon.open,true)
  }
  return {screen,layers,events,draws,session,ribbon,slots,cards,data,focus,mode,fail,
    tick:ms=>t.mock.timers.tick(ms),send:kind=>emit({kind,slots}),
    graphics:()=>events.findLast(e=>e.kind==='graphics')}
}

test('原生回读暂不可用时不回退，分层窗口确认未检出才以桌面提示接续并保留未核实状态',t=>{
  const {send,layers,events,ribbon,graphics,draws,cards,session,data,tick}=scene(t)
  send('offer')
  const first=layers[0]
  for(const state of ['dcomp','checking','unknown','layered','checking','unknown']){
    first.status(state)
    assert.equal(first.stops,0)
    assert.equal(ribbon.open,false)
  }
  const original=first.frames.at(-1).view
  assert.deepEqual(original.cards.map(c=>c.rarity),['gold','prismatic',''])
  first.status('missing')
  assert.equal(first.stops,1)
  assert.equal(ribbon.open,true)
  assert.equal(graphics().renderer,'electron')
  assert.equal(graphics().visibility,'missing')
  assert.deepEqual(draws.at(-1).cards,original.cards)
  const count=events.length,raised=ribbon.raised
  for(const late of ['readback','layered','missing','electron'])first.status(late)
  assert.equal(events.length,count)
  session.update({...data,cards:cards.slice().reverse()})
  assert.deepEqual(draws.at(-1).cards.map(c=>c.rarity),['','prismatic',''])
  tick(800)
  assert.ok(ribbon.raised>raised)
  assert.equal(layers.length,1)
})

test('待机未检出允许首轮整牌重试。重新识别和缓存不重复启动，下一轮、全屏切换与回前台均可重试',t=>{
  const {send,layers,session,data,focus,mode,fail,ribbon}=scene(t)
  fail()
  send('partial')
  assert.equal(layers.length,1)
  send('offer')
  assert.equal(layers.length,2)
  fail()
  for(const kind of ['offer','partial','offer','uncertain','offer'])send(kind)
  for(let i=0;i<3;i++)session.update(data)
  assert.equal(layers.length,2)
  send('clear')
  send('offer')
  assert.equal(layers.length,3)
  fail()
  mode(false)
  assert.equal(layers.length,4)
  fail()
  send('blur')
  assert.equal(ribbon.open,false)
  focus()
  assert.equal(layers.length,5)
})

test('原生保活仅续发当前画面，不延长对局租约，失焦与到期后不再重发',t=>{
  const {send,tick,layers,focus}=scene(t)
  send('offer')
  const first=layers[0]
  first.status('dcomp')
  const n=first.frames.length
  tick(800)
  assert.equal(first.frames.length,n+1)
  assert.deepEqual(first.frames.at(-1),first.frames.at(-2))
  send('blur')
  tick(1800)
  assert.equal(first.stops,1)
  assert.equal(first.frames.length,n+1)
  focus()
  assert.equal(layers[1].frames.at(-1).view.cards.length,0)
  tick(6000)
  const second=layers[1]
  assert.equal(second.stops,1)
  const count=second.frames.length
  tick(2000)
  assert.equal(second.frames.length,count)
})

test('Game Assist 只续发当前核对后的卡片，桌面回退继续同步，收牌、失焦和暂停清空，停止自动时关闭',t=>{
  const views=[]
  let stops=0
  const {send,session,layers,tick,focus,fail,data,cards}=scene(t,{
    publish:view=>views.push(view),stop:()=>{stops++}
  })
  const before=stops
  assert.equal(views.at(-1),null)
  send('offer')
  layers[0].status('dcomp')
  const first=views.at(-1)
  assert.deepEqual(first.cards.map(c=>c.value),['B','C','S'])
  assert.equal('pid' in first,false)
  const count=views.length
  tick(800)
  assert.equal(views.length,count+1)
  fail()
  const after=views.length
  tick(800)
  assert.equal(views.length,after+1)
  assert.deepEqual(views.at(-1).cards,first.cards)
  session.update({...data,cards:cards.slice().reverse(),brief:'旧卡摘要'})
  assert.deepEqual(views.at(-1).cards.map(c=>c.value),['','C',''])
  assert.equal(views.at(-1).brief,'')
  send('clear')
  assert.equal(views.at(-1),null)
  tick(800)
  assert.equal(views.at(-1),null)
  send('offer')
  send('blur')
  assert.equal(views.at(-1),null)
  focus()
  send('offer')
  session.pause()
  assert.equal(views.at(-1),null)
  assert.equal(stops,before)
  session.disable()
  assert.equal(stops,before+1)
})

test('同一物理客户区改变 DPI 时重算位置，重建后旧回读失效，停止时释放屏幕监听',t=>{
  const {screen,layers,ribbon,graphics,send,session}=scene(t)
  send('offer')
  layers[0].status('dcomp')
  layers[0].status('readback')
  screen.screenToDipRect=(_,r)=>({...r,x:-1920,y:-40,width:r.width/2,height:r.height/2})
  screen.emit('display-metrics-changed')
  assert.equal(layers[0].stops,1)
  assert.equal(layers.length,2)
  assert.equal(ribbon.box.x,-1920)
  assert.equal(ribbon.box.width,1920)
  assert.ok(ribbon.box.y+ribbon.box.height<=-40+1080*.21)
  layers[0].status('missing')
  assert.equal(graphics().renderer,'starting')
  assert.equal(graphics().visibility,'')
  session.disable()
  for(const name of ['display-added','display-removed','display-metrics-changed'])assert.equal(screen.listenerCount(name),0)
})

test('临时隐藏撤下原生、桌面和固定面板，继续识别，恢复只显示当前牌面',t=>{
  const sent=[]
  const {session,layers,events,send,tick,data,ribbon,screen}=scene(t,{publish:v=>sent.push(v),stop(){}})
  send('offer')
  const first=layers[0]
  first.status('dcomp')
  assert.equal(sent.at(-1).cards.length,3)
  session.toggleHidden()
  assert.equal(first.stops,1)
  assert.equal(session.active(),true)
  assert.equal(session.hidden(),true)
  assert.equal(ribbon.open,false)
  assert.equal(sent.at(-1),null)
  const n=sent.length
  first.status('electron')
  send('clear')
  session.update({...data,notice:'过期确认'})
  send('offer')
  session.update({...data,cards:data.cards.map(c=>({...c,value:'A'}))})
  tick(900);screen.emit('display-metrics-changed')
  assert.equal(sent.length,n)
  assert.equal(layers.length,1)
  assert.equal(events.findLast(e=>e.kind==='evidence').hidden,true)
  session.toggleHidden()
  assert.ok(sent.at(-1).cards.every(c=>c.value==='A'))
  assert.equal(sent.at(-1).notice,'')
  assert.equal(layers.length,2)
  session.toggleHidden()
  session.disable()
  session.toggleHidden()
  assert.equal(session.hidden(),false)
  assert.equal(layers.length,2)
})
