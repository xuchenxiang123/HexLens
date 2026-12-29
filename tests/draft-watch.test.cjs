'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {EventEmitter}=require('node:events')
const {PassThrough}=require('node:stream')
const {createDraftWatch}=require('../app/draft-watch.cjs')
require('../app/data.js')
const heroes=globalThis.HEX_DATA.champions
function harness(platform='win32'){
  let time=0,seq=0,child
  const launchLog=[],events=[],timers=new Set()
  function launch(...args){
    launchLog.push(args)
    child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),exitCode:null,
      kill(){this.exitCode=1;this.emit('close')}})
    return child
  }
  const session=createDraftWatch(heroes,e=>events.push(e),{platform,launch,now:()=>time,
    every:fn=>{timers.add(fn);return fn},clear:timer=>timers.delete(timer)})
  function step(ms){time+=ms;for(const timer of timers)timer()}
  function frame(kind,id=0,delta=450,extra={}){
    time+=delta
    const line=JSON.stringify({kind,id,ms:time,seq:++seq,...extra})+'\r\n'
    child.stdout.write(line.slice(0,6));child.stdout.write(line.slice(6))
  }
  function open(){
    seq=0
    session.start();frame('waiting');frame('selecting')
  }
  return {open,session,frame,step,events,timers,launchLog,last:()=>events.at(-1),child:()=>child}
}
test('仅 Windows 显式启动，词典不含统计和账号，不能重复创建子进程',()=>{
  const unavailable=harness('darwin')
  assert.throws(()=>unavailable.session.start(),/Windows/)
  assert.equal(unavailable.launchLog.length,0)
  const a=harness()
  assert.equal(a.session.active(),false)
  a.open()
  const [exe,args,options]=a.launchLog[0]
  assert.match(exe,/powershell\.exe$/i)
  assert.ok(args.includes('-NoProfile')&&args.includes('-STA'))
  assert.equal(options.shell,false)
  assert.equal(a.launchLog.length,1)
  assert.equal(a.timers.size,1)
  assert.throws(()=>a.session.start(),/已在运行/)
  const payload=a.child().stdin.read()
  assert.ok(payload.length<65536)
  const rows=JSON.parse(Buffer.from(payload.toString().trim(),'base64').toString('utf8'))
  assert.deepEqual(rows,heroes.map(({id,name,title})=>({id,name,title})))
  a.session.stop();a.child().kill()
  assert.equal(a.timers.size,0)
})
test('两次独立观测才报告英雄，刷新、未知、遮挡和切出立即撤回，不重复推送',()=>{
  const a=harness()
  a.open();a.frame('frame',157)
  assert.equal(a.last().state,'checking')
  a.frame('frame',157)
  assert.deepEqual(a.last(),{state:'hero',name:'亚索'})
  const n=a.events.length
  a.frame('frame',157)
  assert.equal(a.events.length,n)
  a.frame('frame',103)
  assert.equal(a.last().state,'checking')
  a.frame('frame',103)
  assert.deepEqual(a.last(),{state:'hero',name:'阿狸'})
  for(const [kind,id,status] of [['frame',99999,'unknown'],['frame',0,'unknown'],['covered',0,'covered'],['paused',0,'paused']]){
    a.frame(kind,id);assert.equal(a.last().state,status)
    assert.equal(a.last().name,'')
    a.frame('frame',157);assert.equal(a.last().state,'checking')
    a.frame('frame',157);assert.equal(a.last().name,'亚索')
  }
  a.session.stop();a.child().kill()
})
test('过期、积压、重复和超时帧不能维持结论，进程挂起自动停止',()=>{
  const a=harness()
  a.open();a.frame('frame',157);a.frame('frame',157,30)
  assert.equal(a.last().state,'checking')
  a.frame('frame',157)
  assert.equal(a.last().name,'亚索')
  a.step(1600)
  assert.equal(a.last().state,'unknown')
  a.frame('frame',157,100,{ms:2000})
  assert.equal(a.last().state,'unknown')
  a.step(8100)
  assert.match(a.last().message,/未响应/)
  assert.equal(a.child().stdin.writableEnded,true)
  assert.equal(a.timers.size,0)
  const old=a.child()
  a.open()
  old.stdout.write('stale\n');old.kill()
  assert.equal(a.last().state,'selecting')
  a.frame('frame',157,500,{seq:2})
  assert.equal(a.last().state,'off')
  a.child().kill()
})
test('取消、尺寸变化、语言包缺失、过期、解析失败和异常退出不泄漏原文',()=>{
  const failures=[
    a=>a.frame('changed'),a=>a.frame('language'),a=>a.frame('cancelled'),
    a=>a.child().stdout.write('{"private":"private-ocr"}\n'),
    a=>a.child().stdout.write('x'.repeat(8193)),a=>a.child().kill(),
    a=>a.child().emit('error',Error('private-ocr')),a=>a.child().stdin.emit('error',Error('private-ocr')),
    a=>a.step(36000),a=>{a.frame('paused');a.step(600001)}
  ]
  for(const bad of failures){
    const a=harness()
    a.open()
    bad(a)
    assert.equal(a.last().state,'off')
    assert.equal(a.timers.size,0)
    assert.doesNotMatch(JSON.stringify(a.events),/private-ocr/)
    const n=a.events.length
    a.session.stop();a.session.stop();a.child().kill()
    assert.equal(a.events.length,n)
  }
})
test('没有经过前台等待和手动框选的任意帧都不生效',()=>{
  for(const waiting of [true,false]){
    const a=harness()
    a.session.start()
    if(waiting)a.frame('waiting')
    a.frame('frame',157)
    assert.equal(a.session.active(),false)
    a.child().kill()
  }
})
test('连续三十秒读不到英雄名就结束，暂停时间不计入空白采样',()=>{
  const a=harness()
  a.open()
  for(let i=0;i<26;i++)a.frame('frame',0,1000)
  a.frame('paused')
  for(let i=0;i<27;i++)a.frame('frame',0,1000)
  assert.equal(a.last().state,'unknown')
  for(let i=0;i<4;i++)a.frame('frame',0,1000)
  assert.equal(a.last().state,'off')
  assert.match(a.last().message,/持续/)
  a.child().kill()
})
