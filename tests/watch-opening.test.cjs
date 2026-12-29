'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {PassThrough}=require('node:stream'),{EventEmitter}=require('node:events')
const {run}=require('../app/watcher.cjs')
const rect={x:0,y:0,w:1920,h:1080}
function reading(t,ms=60000){
  const pipe=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),exitCode:0})
  const events=[],errors=[]
  let opts,now=0,seq=0
  const watch=run(['大法师','灵巧','装甲冲击'],e=>events.push(e),e=>errors.push(e),
    (_exe,_args,options)=>{opts=options;return pipe},()=>now,null,ms)
  const send=v=>pipe.stdout.write(JSON.stringify(v)+'\n')
  const frame=(opening='maestro',delta=810,patch={})=>{
    now+=delta
    send({type:'frame',seq:++seq,rect,session:1,pid:901,lines:[],panel:'closed',opening,...patch})
  }
  t.after(()=>{watch.stop();assert.deepEqual(errors,[])})
  return {frame,send,commands:()=>pipe.stdin.read()?.toString()||'',stop:watch.stop,env:opts.env.HEXLENS_OPENING_MS,hits:()=>events.filter(e=>e.kind.startsWith('opening'))}
}
test('保持旧授权。未明确允许或时限非法时，子进程无开场权限，伪造识别也无法进入结果',t=>{
  for(const n of [0,120001,-10,Infinity,'12000',true]){
    const r=reading(t,n)
    assert.equal(r.env,'')
    r.frame();r.frame()
    r.send({type:'openingIssue'})
    assert.deepEqual(r.hits(),[])
  }
})
test('同一前台会话间隔足够的两帧才通过。白名单以外的行和重复序号不上传',t=>{
  const r=reading(t)
  assert.equal(r.env,'60000')
  r.frame('private input');r.frame('private input')
  r.frame();r.frame('maestro',810,{seq:3})
  assert.deepEqual(r.hits(),[])
  r.frame('maestro',100,{raw:'private input'})
  r.frame('arcade');r.frame('arcade')
  assert.deepEqual(r.hits(),[{kind:'opening',id:'maestro'}])
  assert.equal(r.commands(),'{"intro":false}\n')
})
test('失焦、进程、窗口、面板和地图切换不拼接上次证据，授权到期后不接结果',t=>{
  for(const patch of [{session:2},{pid:902},{rect:{...rect,x:18}},{blank:true},{board:{}},{panel:'open'},{opening:'arcade'},{opening:''}]){
    const r=reading(t)
    r.frame();r.frame('maestro',800,patch)
    assert.deepEqual(r.hits(),[])
  }
  const r=reading(t,5000)
  r.frame();r.send({type:'blur'});r.frame()
  r.frame('maestro',2800)
  r.frame('maestro',800)
  assert.deepEqual(r.hits(),[])
  r.stop();r.frame();r.frame()
  assert.deepEqual(r.hits(),[])
})
test('辅助识别出错只回报一次。不得伪称结果，不关闭原有卡面观察',t=>{
  for(const failure of ['ocr','process']){
    const r=reading(t)
    if(failure==='ocr')r.frame('maestro',800,{openingIssue:'ocr'})
    else r.send({type:'openingIssue',details:'private'})
    r.frame();r.frame()
    assert.deepEqual(r.hits(),[{kind:'openingIssue'}])
  }
})
