'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {EventEmitter}=require('node:events')
const {PassThrough}=require('node:stream')
const path=require('node:path')
const {start}=require('../app/native.cjs')

const bounds={x:-1920,y:130,w:1920,h:90}
const view={cards:[{name:'无限循环往复',x:.5,value:'A',why:'搭配 +3分'}],status:'已连接 · 内瑟斯'}

// 只在内存中验证原生显示进程的双向管道，不启动 PowerShell，不创建窗口。
function fixture(t){
  t.mock.timers.enable({apis:['setTimeout']})
  const child=Object.assign(new EventEmitter(),{
    stdin:new PassThrough({highWaterMark:1024}),stdout:new PassThrough(),
    exitCode:null,kills:0,
    kill(){this.kills++},
    close(){this.exitCode=0;this.emit('close',0)}
  })
  const statuses=[],packets=[],launches=[]
  child.stdin.setEncoding('utf8')
  child.stdin.on('data',chunk=>packets.push(chunk))
  const native=start(status=>statuses.push(status),(exe,args,opts)=>{
    launches.push({exe,args,opts})
    return child
  })
  t.after(()=>{native.stop();child.close();child.stdout.end()})
  const show=(data=view)=>native.show(1234,bounds,data)
  return {child,statuses,packets,launches,show,stop:native.stop,tick:ms=>t.mock.timers.tick(ms)}
}

test('仅在 stdin 发送逐行 JSON，显示文本不能覆盖窗口位置或游戏进程号',t=>{
  const {show,launches,packets}=fixture(t)
  const content={...view,status:'中文\r\n"特殊字符"\t$env:TEMP',pid:999,x:5,w:2}
  show(content)
  show({cards:[],notice:'计分板识别'})
  assert.equal(launches.length,1)
  const {exe,args,opts}=launches[0]
  assert.equal(path.basename(exe),'powershell.exe')
  assert.ok(args.includes('-STA')&&args.includes('-NonInteractive'))
  assert.equal(opts.shell,false)
  assert.equal(opts.windowsHide,true)
  assert.equal(opts.env.HEXLENS_APP,path.resolve(__dirname,'../app'))
  assert.deepEqual(opts.stdio,['pipe','pipe','ignore'])
  assert.doesNotMatch(args.join(' '),/无限循环往复|特殊字符|计分板识别/)
  const lines=packets.join('').split('\n')
  assert.equal(lines.pop(),'')
  assert.deepEqual(lines.map(line=>JSON.parse(line)),[
    {...content,...bounds,pid:1234},{cards:[],notice:'计分板识别',...bounds,pid:1234}
  ])
})

test('跨包状态行、重复后端和实际回读状态分别处理，后端确认后解除启动超时',t=>{
  const {statuses,child,tick}=fixture(t)
  child.stdout.write('ready\r\ndco')
  assert.deepEqual(statuses,[])
  child.stdout.write('mp\r\ndcomp\nchecking\nreadback\nmissing\nunknown\nlayered\nlayered\n')
  tick(10000)
  assert.deepEqual(statuses,['dcomp','checking','readback','missing','unknown','layered'])
  assert.equal(child.stdin.writableEnded,false)
})

for(const [name,trigger] of Object.entries({
  '无法启动':child=>child.emit('error',new Error('spawn')),
  '输入中断':child=>child.stdin.emit('error',new Error('EPIPE')),
  '输出中断':child=>child.stdout.emit('error',new Error('stream')),
  '子进程退出':child=>child.close(),
  '非法状态':child=>child.stdout.write('unexpected status\ndcomp\n'),
  '输入销毁':(child,show)=>{child.stdin.destroy();show()}
})){
  test(name+'时只回退一次，忽略迟到的事件与写入',t=>{
    const {child,show,statuses,packets,tick}=fixture(t)
    trigger(child,show)
    assert.deepEqual(statuses,['electron'])
    child.stdout.write('layered\nreadback\n')
    child.emit('error',new Error('late'))
    child.close()
    show()
    tick(7000)
    assert.deepEqual(statuses,['electron'])
    assert.deepEqual(packets,[])
    assert.equal(child.kills,0)
  })
}

test('单帧超过上限时不写入截断数据，关闭后不再重试',t=>{
  const {packets,statuses,show,child}=fixture(t)
  show({notice:'x'.repeat(32768)})
  show()
  assert.deepEqual(packets,[])
  assert.deepEqual(statuses,['electron'])
  assert.ok(child.stdin.writableEnded)
})

test('模拟子进程不读管道，积压超限时主动回退',t=>{
  const {child,show,statuses}=fixture(t)
  child.stdin.pause()
  for(let i=0;i<3;i++)show({notice:'x'.repeat(24000)})
  assert.ok(child.stdin.writableLength>65536)
  assert.deepEqual(statuses,[])
  show()
  assert.deepEqual(statuses,['electron'])
  assert.ok(child.stdin.writableEnded)
})

test('仅 ready 不能证明提交成功，启动超时回退，迟到确认无效',t=>{
  const {child,statuses,tick}=fixture(t)
  child.stdout.write('ready\n')
  tick(6499)
  assert.deepEqual(statuses,[])
  tick(1)
  assert.deepEqual(statuses,['electron'])
  child.stdout.write('dcomp\nreadback\n')
  assert.deepEqual(statuses,['electron'])
  assert.ok(child.stdin.writableEnded)
})

test('已经提交的原生层异常退出后恢复桌面层一次',t=>{
  const {child,show,statuses,packets,tick}=fixture(t)
  show()
  child.stdout.write('dcomp\nreadback\n')
  child.close()
  show()
  child.stdout.write('ready\nlayered\n')
  tick(7000)
  assert.deepEqual(statuses,['dcomp','readback','electron'])
  assert.equal(packets.length,1)
  assert.equal(child.kills,0)
})

test('主动停止先结束输入，子进程及时退出则不强制终止，不回退或复活',t=>{
  const {child,stop,show,packets,statuses,tick}=fixture(t)
  child.stdout.write('layered\n')
  show()
  stop()
  stop()
  assert.ok(child.stdin.writableEnded)
  tick(500)
  child.close()
  child.stdout.write('dcomp\nmissing\n')
  show()
  tick(7000)
  assert.equal(child.kills,0)
  assert.equal(packets.length,1)
  assert.deepEqual(statuses,['layered'])
})

test('停止后卡住的子进程超过宽限期只强制终止一次',t=>{
  const {child,stop,tick,statuses}=fixture(t)
  stop()
  tick(749)
  assert.equal(child.kills,0)
  tick(1)
  assert.equal(child.kills,1)
  stop()
  child.close()
  tick(7000)
  assert.equal(child.kills,1)
  assert.deepEqual(statuses,[])
})

test('换牌后只承认本帧提交和回读，重复回执不触发重绘，进程卡住只回退一次',t=>{
  const {child,show,tick,statuses}=fixture(t)
  show({...view,revision:1})
  child.stdout.write('dcomp:1\nchecking:1\n')
  show({...view,revision:2})
  child.stdout.write('readback:1\nlayered:1\nmissing:1\ndcomp:2\ndcomp:2\nreadback:2\n')
  tick(7000)
  assert.deepEqual(statuses,['dcomp','checking','drawn','readback'])
  show({...view,revision:3})
  tick(3000)
  show({...view,revision:4})
  child.stdout.write('layered:3\n')
  tick(500)
  assert.deepEqual(statuses,['dcomp','checking','drawn','readback','electron'])
  assert.equal(child.stdin.writableEnded,true)
})

test('已确认后保持静态画面，卡死子进程即使仍能接收相同 JSON 也须回退',t=>{
  const {child,show,tick,statuses}=fixture(t)
  const same={...view,revision:21}
  show(same)
  child.stdout.write('dcomp:21\nreadback:21\n')
  for(let i=0;i<12;i++){tick(800);show(same)}
  assert.deepEqual(statuses,['dcomp','readback','electron'])
  assert.equal(child.stdin.writableEnded,true)
})
test('原生例行复核已提交同一画面时可续期，无重复绘制通知，旧画面回执不能续期',t=>{
  const {child,show,tick,statuses}=fixture(t)
  const same={...view,revision:22}
  show(same)
  for(let i=0;i<8;i++){
    child.stdout.write('layered:22\n')
    tick(6400);show(same)
  }
  assert.deepEqual(statuses,['layered'])
  child.stdout.write('layered:21\n')
  tick(3000)
  assert.deepEqual(statuses,['layered','electron'])
})
