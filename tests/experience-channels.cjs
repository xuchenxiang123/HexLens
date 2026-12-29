'use strict'
// 只替代系统边界。真实 HUD、显示分派、原生 JSON 编码与 Game Assist 卡片投影使用同一份合成局。
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm')
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream')
const assert=require('node:assert/strict')
for(const name of ['data','engine','session','paths','insights','card-tips','build-data','build-match',
  'build-calculations','build-runtime','build-profile','build-client','experience-paths'])require('../app/'+name+'.js')
const client=HexBuildClient.create(HexPaths,{getItem:()=>null,setItem(){throw Error('禁止写入个人存档')}})
globalThis.HexPaths=client.paths
const hud=require('../app/hud.js'),native=require('../app/native.cjs')
const D=HEX_DATA
const names3=['巨像的勇气','装甲冲击','吞噬灵魂']
const names4=['装甲冲击','灵魂虹吸','吞噬灵魂','回归基本功']
const asheValues={rankE:4,rankR:3,hasteE:0,hasteR:0,check0:true,check1:true}
function match(hero,pathId){
  const s=Match.live({mode:'KIWI',time:170,blue:[{name:hero,items:[],itemIds:[]}],red:[]},Match.blank())
  client.pin(s)
  return {...s,pathId,pathEdition:HexPaths.edition}
}
function ashe(dead=false,haste=0){
  const s=match('艾希','ashe')
  return {...s,isDead:dead,items:['残疫'],picked:['大法师'],
    buildInputs:{'h22-ashe':{...asheValues,hasteE:haste,hasteR:haste}}}
}
function thresh(dead=false){
  return {...match('锤石','thresh'),isDead:dead}
}
function hints(state,names=[],buildMode='smart',extra={}){
  const s={...state,candidates:names.filter(Boolean)}
  const paths=client.paths.evaluate(D,s)
  return hud.build(s,Engine.analyze(D,s),paths,{names,buildMode,partial:names.includes(''),...extra})
}
function slots(names){
  return names.map((name,i)=>({name,x:.5+(i-(names.length-1)/2)*(names.length===3?.33:.28)*9/16}))
}
// 只在测试进程中引用既有的纯序列化函数。没有启动监听、构造连接凭据或获取任何外部内容。
function projector(){
  const file=require.resolve('../app/game-assist.cjs')
  const load=vm.compileFunction(fs.readFileSync(file,'utf8')+'\nreturn snapshot',['module','require','__dirname'])
  const snapshot=load({exports:{}},require('node:module').createRequire(file),path.dirname(file))
  return view=>JSON.parse(snapshot(view))
}
const project=projector()
function makeLayer(){
  const records=[],child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),exitCode:0})
  child.stdin.setEncoding('utf8')
  child.stdin.on('data',v=>records.push(JSON.parse(v)))
  const start=status=>native.start(status,()=>child)
  const last=()=>records.at(-1)
  return {start,records,last,ack:(mode,id=last().revision)=>child.stdout.write(mode+':'+id+'\n'),
    release:()=>{child.stdout.end();child.stdin.destroy()}}
}
function setup(state,{full=false,exclusive=false,display={},mode='smart'}={}){
  const windows=[],events=[],layers=[],sent=[],shared=[],keys=new Map()
  const controls={key:n=>'Control+Alt+'+n,display:()=>display,active(){},stateChanged(){}}
  let emit,childStopped=false
  class Window{
    constructor(options){
      assert.equal(options.focusable,false)
      assert.equal(options.show,false)
      this.webContents=Object.assign(new EventEmitter(),{
        setWindowOpenHandler(){},send:(channel,view,id)=>{assert.equal(channel,'ribbon');sent.push({view,id})}
      })
      windows.push(this)
    }
    setIgnoreMouseEvents(value){assert.equal(value,true);this.ignore=value}
    setAlwaysOnTop(value){this.top=value}
    isAlwaysOnTop(){return !!this.top}
    setBounds(box){this.box=box}
    getBounds(){return this.box}
    moveTop(){}
    async loadFile(){this.webContents.emit('did-finish-load')}
    showInactive(){this.visible=true}
    isVisible(){return !!this.visible}
    isDestroyed(){return !!this.closed}
    hide(){this.visible=false}
    destroy(){this.closed=true;this.visible=false}
  }
  const screen=Object.assign(new EventEmitter(),{screenToDipRect:(_,r)=>r})
  const globalShortcut={register:(key,fn)=>{keys.set(key,fn);return true},unregister:key=>keys.delete(key)}
  const modules={
    'node:path':path,electron:{BrowserWindow:Window,screen,globalShortcut},
    './game.cjs':require('../app/game.cjs'),
    './watcher.cjs':{run(_labels,callback){emit=callback;return {stop(){childStopped=true}}}},
    './native.cjs':{start(status){const layer=makeLayer();layers.push(layer);return layer.start(status)}}
  }
  const file=require.resolve('../app/assistant.cjs'),mod={exports:{}}
  vm.compileFunction(fs.readFileSync(file,'utf8'),['module','require','__dirname','process'])(
    mod,name=>{assert.ok(Object.hasOwn(modules,name),name);return modules[name]},path.dirname(file),{platform:'win32'})
  const owner={isDestroyed:()=>false,isVisible:()=>false,webContents:{isDestroyed:()=>false,setBackgroundThrottling(){}}}
  const relay={publish:view=>shared.push(project(view)),stop:()=>shared.push(project(null))}
  const api=mod.exports.attach(owner,(_,value)=>events.push(value),null,relay,controls)
  const ticket=12
  const window=()=>windows.at(-1),layer=()=>layers.at(-1)
  const focus=()=>{
    emit({kind:'focus',pid:71,rect:{x:0,y:0,w:1920,h:1080},full,exclusive})
    emit({kind:'display',known:true,gpu:true,full,exclusive})
  }
  const update=(info,row)=>api.update({...info,ticket,row})
  const offer=(names,next=state)=>{
    emit({kind:names.includes('')?'partial':'offer',slots:slots(names)})
    const row=events.findLast(e=>['offer','partial'].includes(e.kind)).row
    const data=hints(next,names,mode)
    update(data,row)
    return {row,data}
  }
  const close=()=>{
    api.disable()
    for(const layer of layers)layer.release()
    assert.equal(keys.size,0)
    assert.equal(childStopped,true)
    assert.ok(windows.every(w=>w.closed))
    assert.equal(screen.eventNames().length,0)
  }
  api.permit(true)
  api.readResult(api.readStart(),state)
  assert.equal(api.start({...hints(state,[],mode),labels:Object.keys(D.rarities),ticket}),true)
  focus()
  // emit 保留初次观察的回调，便于模拟迟到消息。重连后通过 activeEvent 给当前观察进程送帧。
  return {window,layer,events,screen,api,keys,shared,emit,activeEvent:e=>emit(e),offer,update,focus,close,
    panel:()=>shared.at(-1),desktop:()=>sent.at(-1)?.view,packet:()=>layer()?.last()}
}
module.exports={setup,ashe,thresh,hints,slots,names3,names4,project}
