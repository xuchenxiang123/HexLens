'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {EventEmitter}=require('node:events')
const {PassThrough}=require('node:stream')
const {watch}=require('../app/draft-anchor.cjs')

function rig(){
  const frames=[],child=Object.assign(new EventEmitter(),{exitCode:0,stdin:new PassThrough(),stdout:new PassThrough()})
  let now=10000,pulse,failures=0,cleared=0
  const stop=watch(box=>frames.push(box),()=>failures++,{
    now:()=>now,
    every(fn,ms){assert.equal(ms,200);pulse=fn;return fn},
    clear(timer){assert.equal(timer,pulse);cleared++},
    launch(exe,args,options){
      assert.match(exe,/powershell\.exe$/i)
      assert.equal(options.shell,false)
      assert.equal(options.windowsHide,true)
      assert.ok(args.includes('-NoProfile')&&args.includes('-NonInteractive'))
      const script=args.at(-1)
      assert.match(script,/\$probe\.Attach\(\)/)
      assert.doesNotMatch(script,/Capture|Clipboard|OCR|Invoke-WebRequest|Get-Content/i)
      return child
    }
  })
  return {frames,child,stop,pulse:()=>pulse(),advance:n=>now+=n,feed:s=>child.stdout.write(s),
    state:()=>({failures,cleared,ended:child.stdin.writableEnded})}
}
const ok={x:-1920,y:-90,width:1280,height:720}
const row=ms=>ms+' -1920 -90 1280 720\r\n'

test('定位只使用最后一条完整前台信号，支持分片、负坐标和离开，停止后丢弃迟到数据',()=>{
  const r=rig()
  r.feed('0 -192')
  assert.deepEqual(r.frames,[])
  r.feed('0 -90 1280 720\r\n')
  r.advance(320);r.feed(row(160)+'320 -\n48')
  assert.deepEqual(r.frames,[ok,null])
  r.advance(160);r.feed('0 -1920 -90 1280 720\n')
  r.stop();r.stop();r.advance(5000);r.pulse();r.feed(row(700));r.child.emit('close',0)
  assert.deepEqual(r.frames,[ok,null,ok])
  assert.deepEqual(r.state(),{failures:0,cleared:1,ended:true})
})
test('超过短期心跳先收起，延迟到达的位置不能重显；恢复新鲜位置后允许继续',()=>{
  const r=rig()
  r.feed(row(0))
  r.advance(830);r.pulse();r.feed(row(160))
  assert.deepEqual(r.frames,[ok,null,null])
  r.feed(row(800))
  assert.deepEqual(r.frames,[ok,null,null,ok])
  r.advance(3501);r.pulse();r.feed(row(4200))
  assert.deepEqual(r.state(),{failures:1,cleared:1,ended:true})
  assert.equal(r.frames.length,4)
})
test('定位拒绝重复、越界或非法帧、启动超时和异常退出，故障只报告一次',()=>{
  for(const value of [row(0),'1 0 0 310 540\n','2 0 0 34000 720\n','3 0 -131073 1000 600\n',
    'x -\n','7 12 10 900 600 extra\n','8 \uff10 0 1280 720\n','0'.repeat(8193)]){
    const r=rig()
    r.feed(row(0));r.feed(value);r.feed(row(200))
    assert.deepEqual(r.state(),{failures:1,cleared:1,ended:true})
    assert.deepEqual(r.frames,[ok])
  }
  for(const cause of ['start','clock','error','close','stdin','stdout']){
    const r=rig()
    if(cause==='start'||cause==='clock'){r.advance(cause==='start'?12001:-1);r.pulse()}
    else if(cause==='stdin'||cause==='stdout')r.child[cause].emit('error',new Error('pipe'))
    else r.child.emit(cause,1)
    r.child.emit('close',1);r.feed(row(0))
    assert.deepEqual(r.state(),{failures:1,cleared:1,ended:true})
    assert.deepEqual(r.frames,[])
  }
})
