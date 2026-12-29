'use strict'
// node --expose-gc tests/soak.cjs [app目录]
// 用虚拟时钟驱动真实观察器、跟踪器、局内提示和快捷键生命周期。没有游戏、桌面或网络 I/O。
const {EventEmitter}=require('node:events')
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path')
const assert=require('node:assert/strict')
if(!global.gc)throw Error('use node --expose-gc tests/soak.cjs')
const root=path.resolve(process.argv[2]||path.join(__dirname,'../app'))
const scheduled=new Set(),keys=new Map(),sprites=new Set(),workers=new Set(),surfaces=new Set()
const size={frames:0,games:0,watchers:0,native:0,ribbons:0,packets:0,draws:0,offers3:0,offers4:0,partial:0,blur:0}
const peak={timers:0,keys:0,surfaces:0,workers:0,sprites:0}
let now=0,pipe,surface,share,throttle=true
function schedule(fn,delay,period=0){
  const task={fn,time:now+delay,period,unref(){return this}}
  scheduled.add(task);return task
}
function advance(ms){
  const to=now+ms
  for(;;){
    let next
    for(const t of scheduled)if(t.time<=to&&(!next||t.time<next.time))next=t
    if(!next)break
    now=next.time
    if(next.period)next.time+=next.period
    else scheduled.delete(next)
    next.fn()
  }
  now=to
}
const cancel=t=>scheduled.delete(t)
const clock={setTimeout:schedule,setInterval:(fn,ms)=>schedule(fn,ms,ms),clearTimeout:cancel,clearInterval:cancel,
  Date:{now:()=>now},performance:{now:()=>now}}
const globalShortcut={
  register(key,fn){if(keys.has(key))return false;keys.set(key,fn);return true},
  unregister:key=>assert.equal(keys.delete(key),true,key)
}
const screen=Object.assign(new EventEmitter(),{screenToDipRect:(_,r)=>r})
class Ribbon extends EventEmitter{
  constructor(options){
    super()
    assert.equal(options.focusable,false)
    size.ribbons++;sprites.add(this)
    this.webContents=Object.assign(new EventEmitter(),{setWindowOpenHandler(){},send:()=>size.packets++})
  }
  setIgnoreMouseEvents(v){assert.equal(v,true)}
  setAlwaysOnTop(){} moveTop(){} isAlwaysOnTop(){return true}
  setBounds(box){this.box=box} getBounds(){return this.box}
  async loadFile(){this.webContents.emit('did-finish-load')}
  isVisible(){return !!this.open}
  showInactive(){this.open=true} hide(){this.open=false}
  destroy(){sprites.delete(this);this.emit('closed')}
  isDestroyed(){return !sprites.has(this)}
}
function spawn(){
  const stdin=Object.assign(new EventEmitter(),{write(){},end(){
    p.exitCode=0;workers.delete(p);p.emit('close',0)
  }})
  const stdout=Object.assign(new EventEmitter(),{setEncoding(){}})
  const p=Object.assign(new EventEmitter(),{stdin,stdout,exitCode:null,
    push(value){this.stdout.emit('data',JSON.stringify(value)+'\n')}})
  size.watchers++;workers.add(p)
  return pipe=p
}
const native={start(status){
  const layer={ready:false,status,stop(){surfaces.delete(layer)},show(){
    assert.ok(surfaces.has(layer));size.draws++
  }}
  size.native++;surfaces.add(layer)
  return surface=layer
}}
const modules={
  'node:fs':fs,'node:path':path,'node:child_process':{spawn},'./tracking.js':require(path.join(root,'tracking.js')),
  './game.cjs':require(path.join(root,'game.cjs')),'./native.cjs':native,electron:{globalShortcut,screen,BrowserWindow:Ribbon}
}
for(const id of ['watcher','assistant']){
  const mod={exports:{}},context={module:mod,__dirname:root,process:{platform:'win32',env:{}},...clock,
    require(name){assert.ok(Object.hasOwn(modules,name),name);return modules[name]}}
  vm.compileFunction(fs.readFileSync(path.join(root,id+'.cjs'),'utf8'),Object.keys(context))(...Object.values(context))
  modules['./'+id+'.cjs']=mod.exports
}
const controls=require(path.join(root,'controls.cjs')).createControls({readFileSync(){
  throw Object.assign(Error(),{code:'ENOENT'})
}},'',globalShortcut,{J:()=>assistant.toggleHidden()})
const owner={isDestroyed:()=>false,isVisible:()=>false,isMinimized:()=>false,
  webContents:{isDestroyed:()=>false,setBackgroundThrottling(v){throttle=v}}}
const labels=['大力','灵巧','钢化你心','双刀流','罪恶快感！']
let current
const assistant=modules['./assistant.cjs'].attach(owner,(_,{kind,names,row,message})=>{
  if(kind==='disabled')throw Error(message)
  if(kind==='clear'){current.cards=[];return}
  if(kind!=='offer'&&kind!=='partial')return
  size[kind==='partial'?'partial':'offers'+names.length]++
  current.row=row
  current.cards=names.map(name=>({name,value:'A',rarity:'gold'}))
  if(kind==='offer')current.recent=names
  assistant.update(current)
},null,{publish:v=>{share=v},stop:()=>{share=null}},{...controls,stateChanged(){}})
function inspect(done=false){
  const snapshot={timers:scheduled.size,keys:keys.size,surfaces:surfaces.size,workers:workers.size,sprites:sprites.size}
  for(const k in peak)peak[k]=Math.max(peak[k],snapshot[k])
  if(!done){
    assert.ok(scheduled.size<=8&&keys.size<=8&&surfaces.size<=1)
    assert.equal(sprites.size,1);assert.equal(workers.size,1)
    for(const k of ['display-metrics-changed','display-added','display-removed'])assert.equal(screen.listenerCount(k),1)
    return
  }
  assert.deepEqual(snapshot,{timers:0,keys:3,surfaces:0,workers:0,sprites:0})
  assert.deepEqual([...keys.keys()].sort(),['Control+Alt+H','Control+Alt+P','Control+Alt+R'])
  assert.equal(screen.eventNames().length,0)
  assert.equal(throttle,true)
  assert.equal(share,null)
}
async function game(ticket){
  const hero=ticket%2?'亚索':'阿狸',rect={x:ticket%3?-1920:0,y:0,w:1920,h:1080}
  current={status:hero,ticket,labels,cards:[],row:0,confirm:true,options:['hit'],gear:'装备提示',showGear:true}
  assistant.permit(true)
  for(let i=0;i<4800;i++){
    const slot=i%480,cycle=Math.floor(i/480),full=cycle%3!==0,exclusive=cycle%3===2
    if(i%20===0){
      const id=assistant.readStart()
      assistant.readResult(id,{time:i/4,mode:'KIWI',blue:[{name:hero}],red:[]})
      current.dead=slot>=240&&slot<300
      current.confirm=i<60
      assert.equal(assistant.start(current),true)
    }
    if(slot===50)screen.emit('display-metrics-changed')
    if(slot===140||slot===148)keys.get('Control+Alt+J')()
    if(slot===320)keys.get('Control+Alt+G')?.()
    if(slot===380&&cycle===3)[...sprites][0].webContents.emit('render-process-gone')
    if(slot>=400&&slot<412){
      pipe.push({type:'blur'});size.blur++
      assert.equal(keys.size,4);assert.equal(share,null);assert.equal(surfaces.size,0)
    }else{
      const n=3+cycle%2,centers=Array.from({length:n},(_,j)=>.5+(j-(n-1)/2)*.2)
      const open=slot>=80&&slot<162,changed=slot===116
      if(changed)pipe.push({type:'refresh',changed:[1],all:false})
      const lines=open?centers.map((x,j)=>({text:labels[j===1&&slot>=116?4:j],x:x-.035,y:.407,w:.07,h:.026})):[]
      pipe.push({type:'frame',seq:i,pid:100+ticket,rect,session:cycle+1,exclusive,full,gpu:full,
        panel:open?'open':'closed',columns:n,centers,changed:changed?[1]:[],lines})
      size.frames++
      if(surfaces.has(surface)&&!surface.ready){surface.ready=true;surface.status('dcomp');surface.status('drawn')}
      if(slot===92&&surfaces.has(surface)&&cycle%2){
        surface.status('layered');surface.status('missing')
      }
    }
    advance(250)
    inspect()
  }
  const old=pipe
  assistant.disable()
  old.push({type:'frame',seq:5000,pid:100+ticket,rect,lines:[]})
  inspect(true)
  size.games++
  await new Promise(resolve=>setImmediate(resolve))
}
;(async()=>{
  const heap=[]
  for(let ticket=1;ticket<=36;ticket++){
    await game(ticket)
    if(ticket%3===0){global.gc();heap.push(+(process.memoryUsage().heapUsed/1048576).toFixed(3))}
  }
  assert.equal(now,12*3600*1000)
  assert.equal(size.watchers,36)
  assert.equal(size.ribbons,72)
  assert.ok(size.offers3>=360&&size.offers4>=360&&size.partial>=360&&size.native>0&&size.draws>0)
  console.log(JSON.stringify({simulatedHours:12,size,peak,hourlyHeapMiB:heap,retainedKeys:[...keys.keys()]}))
})().catch(error=>{console.error(error);process.exitCode=1})
