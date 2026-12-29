'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const { PassThrough } = require('node:stream')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { run } = require('../app/watcher.cjs')

const labels = ['大力', '灵巧', '钢化你心']
const rect = { x: 100, y: 50, w: 1920, h: 1080 }
const lines = labels.map((text, i) => ({ text, x: .26 + i * .2, y: .38, w: .08, h: .03 }))
lines.push({ text: 'private-ocr', x: .7, y: .61, w: .11, h: .02 })
const frame = (seq, content = lines, box = rect) => ({ type: 'frame', seq, rect: box, lines: content })
const click = { type: 'click', x: .5, y: .47 }
const line = obj => JSON.stringify(obj) + '\r\n'

function clock(t) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'] })
  return ms => t.mock.timers.tick(ms)
}

// 管道上使用真实 UTF-8 流，子进程完全由内存模拟。不会启动 PowerShell 或访问桌面。
function processPipe() {
  const child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(), stdin: new PassThrough(), exitCode: null, kills: 0,
    commands: [], kill() { this.kills++ },
    push(...rows) { this.stdout.write(rows.map(line).join('')) },
    close() { this.exitCode = 0; this.emit('close', 0) }
  })
  child.stdin.on('data', bytes => child.commands.push(JSON.parse(bytes.toString())))
  return child
}
function fixture(t,match=null) {
  const child = processPipe()
  const events = [], failures = [], launches = []
  const handle = run(labels, ev => events.push(ev), err => failures.push(err),
    (exe, args, options) => { launches.push({ exe, args, options }); return child }, Date.now,match)
  t.after(() => { handle.stop(); child.close() })
  return { child, events, failures, launches, stop: handle.stop, kinds: () => events.map(ev => ev.kind) }
}

test('同一进程复用样本，跨字节拆包和合包不混淆，重复序号不能确认卡片', t => {
  const tick = clock(t)
  const { child, events, launches, kinds, failures } = fixture(t)
  const data = Buffer.from(line(frame(1)))
  const split = data.indexOf(Buffer.from('大力')) + 1
  child.stdout.write(data.subarray(0, split))
  assert.deepEqual(events, [])
  child.stdout.write(data.subarray(split))
  child.push(frame(1), click)
  assert.deepEqual(kinds(), ['focus'])
  assert.deepEqual(child.commands, [])
  tick(200)
  child.push(frame(2), frame(2))
  assert.deepEqual(kinds(), ['focus', 'offer'])
  assert.deepEqual(events[1].slots.map(s => s.name), labels)
  assert.deepEqual(child.commands.at(-1), { arm: true })
  child.push(click, click)
  assert.deepEqual(child.commands.at(-1), { arm: false })
  tick(110)
  child.push(frame(3, []))
  tick(300)
  child.push(frame(3, []))
  assert.equal(kinds().includes('guess'), false)
  child.push(frame(4, []), frame(5, []))
  assert.deepEqual(kinds(), ['focus', 'offer', 'uncertain', 'guess'])
  assert.equal(events.at(-1).name, '灵巧')
  assert.doesNotMatch(JSON.stringify(events), /private-ocr|text|lines/)
  assert.equal(launches.length, 1)
  assert.equal(launches[0].options.shell, false)
  assert.deepEqual(launches[0].options.stdio, ['pipe', 'pipe', 'ignore'])
  assert.deepEqual(failures, [])
})

test('本人计分板需要同一行、同一卡位两次独立匹配，重复帧、同图、切出与弱匹配都不自动记录',t=>{
  const tick=clock(t)
  const {child,events,failures}=fixture(t,i=>({strong:i!==6,names:i===5?labels:[labels[i]||'词库外']}))
  let seq=0
  const send=(row,icons=[1,2,4,5,6],extra={})=>{
    tick(185)
    child.push({...frame(++seq,[]),panel:'unknown',board:{row,icons},...extra})
  }
  const accepted=()=>events.filter(e=>e.kind==='owned').map(e=>e.names)
  send(1)
  send(1,undefined,{seq:1})
  send(2)
  child.push({type:'blur'})
  send(2)
  send(2,undefined,{panel:'closed'})
  send(2)
  assert.deepEqual(accepted(),[])
  send(2,[1,null,4,5,6])
  send(2)
  assert.deepEqual(accepted(),[['灵巧']])
  send(2)
  send(2)
  assert.deepEqual(accepted(),[['灵巧'],['灵巧','钢化你心']])
  send(2,[1,1])
  send(2,[1,1])
  assert.equal(accepted().length,2)
  assert.deepEqual(failures,[])
})

test('短按两次 Tab 可交叉核对，间隔过长或新牌面出现时不能沿用', t=>{
  const tick=clock(t),{child,events}=fixture(t,()=>({strong:true,names:[labels[1]]}))
  let seq=0
  const send=(panel,ms=185)=>{
    tick(ms)
    child.push({...frame(++seq,[]),panel,...(panel==='unknown'?{board:{row:5,icons:[1]}}:{})})
  }
  const owned=()=>events.filter(e=>e.kind==='owned')
  send('unknown')
  for(let i=0;i<8;i++)send('closed')
  send('unknown')
  assert.equal(owned().length,1)
  send('open')
  send('unknown')
  for(let i=0;i<30;i++)send('closed')
  send('unknown')
  assert.equal(owned().length,1)
})

test('共用图标只传递两次确认过的候选，不会把其中第一张作为已选', t=>{
  const tick=clock(t),{child,events}=fixture(t,i=>({strong:true,names:i===1?labels.slice(0,2):[labels[2]]}))
  for(let i=1;i<=3;i++){
    tick(185)
    child.push({...frame(i,[]),panel:'unknown',board:{row:5,icons:[1,2,null]}})
  }
  assert.deepEqual(events.filter(e=>e.kind==='shared'),[{kind:'shared',slots:[labels.slice(0,2),[labels[2]],[]]}])
  assert.deepEqual(events.filter(e=>e.kind==='owned'),[{kind:'owned',names:[labels[2]]}])
})

test('计分板近似图案连续确认只给出人工选项，不能取第一名写入',t=>{
  const tick=clock(t),{child,events}=fixture(t,()=>({strong:false,names:[labels[0]],review:labels.slice(0,2)}))
  for(const seq of [1,1,2,3]){
    tick(180)
    child.push({...frame(seq,[]),panel:'unknown',board:{row:0,icons:[1,null]}})
    if(seq===1)assert.equal(events.some(e=>e.kind==='shared'),false)
  }
  assert.deepEqual(events.filter(e=>e.kind==='shared'),[{kind:'shared',slots:[labels.slice(0,2),[]],manual:true}])
  assert.equal(events.some(e=>e.kind==='owned'),false)
})

test('切出时解除监听，重复失焦不重复通知，窗口移动或缩放后重新确认两帧', t => {
  const tick = clock(t)
  const { child, kinds, events } = fixture(t)
  child.push(frame(1), frame(2), { type: 'blur' }, { type: 'blur' }, click)
  assert.deepEqual(kinds(), ['focus', 'offer', 'blur'])
  assert.deepEqual(child.commands.at(-1), { arm: false })
  tick(100)
  child.push(frame(3), frame(4), click)
  const moved = { ...rect, x: -1920 }
  child.push(frame(5, [], moved))
  tick(320)
  child.push(frame(6, [], moved))
  assert.deepEqual(kinds().slice(3), ['focus', 'offer', 'blur', 'focus'])
  assert.deepEqual(events.at(-1).rect, moved)
  const resized = { ...moved, w: 1600 }
  child.push(frame(7, lines, resized))
  assert.deepEqual(kinds().slice(-2), ['blur', 'focus'])
  child.push(frame(8, lines, resized))
  assert.equal(kinds().at(-1), 'offer')
  assert.ok(!kinds().includes('guess'))
})

test('前台首次报告显示模式，仅在模式变化和重新聚焦后重发', t => {
  clock(t)
  const { child, events, failures } = fixture(t)
  const sample = (seq, exclusive) => ({ ...frame(seq, []), exclusive })
  child.push(sample(1, true), sample(2, true), sample(3, false), sample(4, false))
  child.push({ type: 'blur' }, sample(5, false), sample(6, false))
  assert.deepEqual(events, [
    { kind: 'focus', rect, exclusive: true }, { kind: 'display', exclusive: true },
    { kind: 'display', exclusive: false }, { kind: 'blur' },
    { kind: 'focus', rect, exclusive: false }, { kind: 'display', exclusive: false }
  ])
  assert.deepEqual(failures, [])
})

test('短暂无心跳仅收起识别，持续超时停止，延迟退出只回收一次', t => {
  const tick = clock(t)
  const { child, kinds, failures } = fixture(t)
  child.push(frame(1), frame(2))
  tick(1800)
  assert.deepEqual(kinds(), ['focus', 'offer'])
  tick(600)
  assert.equal(kinds().at(-1), 'blur')
  assert.deepEqual(failures, [])
  child.push(frame(3), frame(4))
  assert.equal(kinds().at(-1), 'offer')
  tick(18000)
  assert.deepEqual(failures, [])
  tick(600)
  assert.equal(failures.length, 1)
  assert.match(failures[0], /没有响应/)
  assert.deepEqual(child.commands.at(-1), { stop: true })
  assert.equal(child.kills, 0)
  tick(700)
  assert.equal(child.kills, 1)
  child.close()
  tick(30000)
  assert.equal(child.kills, 1)
  assert.equal(failures.length, 1)
})

test('关闭幂等，正常退出取消强制回收，关闭后数据、管道异常和退出不再回调', t => {
  const tick = clock(t)
  const { child, kinds, failures, stop } = fixture(t)
  child.push(frame(1))
  stop()
  stop()
  child.push(frame(2), { type: 'error', code: 'language' })
  child.emit('error', new Error('private-ocr'))
  child.stdout.emit('error', new Error('private-ocr'))
  child.close()
  tick(60000)
  assert.deepEqual(child.commands, [{ stop: true }])
  assert.equal(child.kills, 0)
  assert.deepEqual(kinds(), ['focus'])
  assert.deepEqual(failures, [])
})

test('坏帧、超限、异常退出、原型键和未知错误仅报告一次可读提示，不带识别文本', t => {
  clock(t)
  for (const trigger of [
    p => p.stdout.write('private-ocr\n'),
    p => p.stdout.write('private-ocr' + 'x'.repeat(256 * 1024)),
    p => p.push(frame(1, lines, { ...rect, w: -1 })),
    p => p.push({ type: 'error', code: 'constructor' }),
    p => p.push({ type: 'error', code: '__proto__' }),
    p => p.push({ type: 'error', code: 'private-ocr' }),
    p => p.push({ type: 'error', code: 'language', raw: 'private-ocr' }),
    p => p.stdin.emit('error', new Error('private-ocr')),
    p => p.stdout.emit('error', new Error('private-ocr')),
    p => p.emit('error', new Error('private-ocr')),
    p => p.close()
  ]) {
    const { child, failures, events } = fixture(t)
    trigger(child)
    child.push(frame(1), frame(2))
    child.close()
    assert.equal(failures.length, 1)
    assert.equal(typeof failures[0], 'string')
    assert.ok(failures[0].length)
    assert.doesNotMatch(failures[0], /private-ocr|constructor|__proto__/)
    assert.deepEqual(events, [])
  }
})

test('控制管道积压导致停机后，本帧与后续帧均不可再发布候选或焦点', t => {
  clock(t)
  for (const moved of [false, true]) {
    const { child, kinds, failures } = fixture(t)
    child.push(frame(1))
    if (moved) child.push(frame(2))
    const before = kinds()
    Object.defineProperty(child.stdin, 'writableLength', { get: () => 2049 })
    child.push(moved ? frame(3, lines, { ...rect, x: 5 }) : frame(2), frame(4), click)
    assert.equal(failures.length, 1)
    assert.deepEqual(kinds(), before)
    assert.deepEqual(child.commands.at(-1), { stop: true })
  }
})

// 授权和本局租约属于 assistant 层。仅替换窗口环境与进程启动函数，调用真实对局判断与管道。
function assistant(t, { platform = process.platform, failNative = false, controls = null, stall = false } = {}) {
  const tick = clock(t)
  const children = [], notices = [], painted = [], windows = []
  class Window extends EventEmitter {
    constructor() {
      super()
      windows.push(this)
      this.raised = 0
      this.webContents = Object.assign(new EventEmitter(), {
        setWindowOpenHandler() {}, setBackgroundThrottling() {}, isDestroyed() { return false },
        send(_kind, value) { painted.push(value) }
      })
    }
    setIgnoreMouseEvents() {}
    setAlwaysOnTop(value) { this.top = value }
    isAlwaysOnTop() { return this.top }
    moveTop() { if (this.isVisible() && this.top) this.raised++ }
    setBounds(box) { this.box=box;this.placements=(this.placements||0)+1 }
    getBounds() { return this.box }
    async loadFile() { if(!stall)this.webContents.emit('did-finish-load') }
    isVisible() { return !!this.visible }
    isMinimized() { return false }
    isDestroyed() { return !!this.destroyed }
    destroy() { this.destroyed = true }
    hide() { this.visible = false }
    showInactive() { this.visible = true }
    show() { this.visible = true }
    restore() {}
  }
  const keys = new Map()
  const globalShortcut = {
    register(key, fn) { if(keys.has(key))return false; keys.set(key,fn); return true },
    unregister(key) { keys.delete(key) }
  }
  const native = []
  const mockModules = {
    './native.cjs': {
      start(status) {
        const handle = {
          status, frames: [], stops: 0,
          show(pid, bounds, view) { this.frames.push({pid, bounds, view}) },
          stop() { this.stops++ }
        }
        native.push(handle)
        if (failNative) throw new Error('native startup error')
        return handle
      }
    },
    'node:path': path,
    './game.cjs': require('../app/game.cjs'),
    electron: { BrowserWindow: Window, screen: { screenToDipRect: (_, r) => r,
      getDisplayMatching:()=>({bounds:{x:-1920,y:-20,width:1920,height:1080},scaleFactor:1.5}) }, globalShortcut },
    './watcher.cjs': { run: (names, event, fail) => run(names, event, fail, () => {
      const child = processPipe()
      children.push(child)
      return child
    }, Date.now) }
  }
  const file = require.resolve('../app/assistant.cjs')
  const mod = { exports: {} }
  vm.compileFunction(fs.readFileSync(file, 'utf8'), ['module', 'require', '__dirname', 'process', 'performance'])(
    mod, id => { assert.ok(Object.hasOwn(mockModules, id)); return mockModules[id] }, path.dirname(file), { platform }, {now:Date.now})
  const owner = new Window()
  owner.show()
  const session = mod.exports.attach(owner, (kind, value) => notices.push({ kind, ...value }),null,null,controls)
  t.after(() => { session.disable(); children.forEach(c => c.close()) })
  const game = { mode: 'KIWI', time: 40, blue: [{ name: '亚索' }], red: [{ name: '艾希' }] }
  const read = data => session.readResult(session.readStart(), data ?? game)
  const start = (ticket = 1) => session.start({ labels, ticket })
  return { session, children, notices, painted, owner, windows, tick, read, start, game, keys, native }
}

test('未授权、过期、非目标模式或乱序的读取结果均不能启动；授权不跨关闭保留', t => {
  const { session, children, tick, read, start, game } = assistant(t)
  read()
  assert.equal(start(), false)
  session.permit(true)
  assert.equal(start(), false)
  read({ ...game, mode: 'CLASSIC' })
  assert.equal(start(), false)
  const stale = session.readStart()
  session.readStart()
  session.readResult(stale, game)
  assert.equal(start(), false)
  read()
  tick(3501)
  assert.equal(start(), false)
  assert.equal(children.length, 0)
  read()
  assert.equal(start(), true)
  assert.equal(start(), false)
  session.disable()
  read()
  assert.equal(start(), false)
  assert.equal(session.active(), false)
  assert.deepEqual(children[0].commands.at(-1), { stop: true })
})

test('单人海克斯对局可以启动观察并持续接收选卡提示', t => {
  const { session, read, start, game, children, notices, painted } = assistant(t)
  session.permit(true)
  const solo = { ...game, red: [] }
  read(solo)
  assert.equal(start(), true)
  children[0].push(frame(1), frame(2))
  assert.deepEqual(notices.at(-1).names, labels)
  assert.equal(painted.at(-1).cards.length, 3)
  read({ ...solo, time: 45 })
  assert.equal(start(), true)
  assert.equal(children.length, 1)
})

test('漏记只在同一组牌短时开放快捷补记，失焦、超时、换牌、快捷键冲突时撤销', async t => {
  for (const end of ['chosen','blur','timeout','conflict','changed','reopen','exclusive','stop']) await t.test(end,t=>{
    const { session, read, start, children, notices, painted, tick, keys } = assistant(t)
    session.permit(true)
    read()
    start()
    const child=children[0]
    child.push(frame(1),frame(2))
    const update=recent=>session.update({ticket:1,status:'已连接',recent})
    child.push(frame(3,[]))
    update(labels)
    if(end==='conflict')keys.set('Control+Alt+2','reserved')
    tick(300)
    child.push(frame(4,[]))
    tick(850)
    assert.equal(keys.has('Control+Alt+1'),false)
    tick(100)
    if(end==='conflict'){
      assert.deepEqual([...keys],[['Control+Alt+2','reserved']])
      return
    }
    assert.equal(keys.size,3)
    assert.deepEqual(painted.at(-1).supplement,labels)
    const select=keys.get('Control+Alt+2')
    if(end==='chosen')select()
    if(end==='blur')child.push({type:'blur'})
    if(end==='changed')update([...labels].reverse())
    if(end==='reopen')child.push(frame(5),frame(6))
    if(end==='exclusive')child.push({...frame(5,[]),exclusive:true})
    if(end==='stop')session.disable()
    if(end==='timeout'){
      for(let i=0;i<12;i++){
        child.push(frame(i+5,[]))
        if(i%5===0){read();session.start({labels,ticket:1,status:'已连接',recent:labels})}
        tick(1000)
      }
    }
    assert.equal(keys.size,0,end)
    select()
    assert.deepEqual(notices.filter(e=>e.kind==='supplement').map(e=>e.name),end==='chosen'?['灵巧']:[])
  })
})

test('局内版本与装备键仅在前台有效，装备按需展开、自动收起，出牌打断提示', t=>{
  const {session,read,start,children,notices,painted,tick,keys}=assistant(t)
  session.permit(true);read();start()
  const send=opts=>session.update({ticket:1,showGear:true,status:'亚索',gear:'常规装备',title:'装备取舍',counter:'备选装备',...opts})
  send({confirm:true})
  assert.equal(keys.size,0)
  const child=children[0],last=()=>painted.at(-1)
  child.push({...frame(1,[]),exclusive:false})
  const confirm=keys.get('Control+Alt+K'),gear=keys.get('Control+Alt+G')
  assert.match(last().status,/Ctrl\+Alt\+K/)
  confirm();assert.equal(notices.at(-1).kind,'confirmEdition')
  send({confirm:false});confirm()
  assert.equal(notices.filter(x=>x.kind==='confirmEdition').length,1)
  gear();assert.equal(last().scene,'check')
  assert.equal(last().counter,'备选装备')
  for(let i=2;i<=7;i++){tick(1000);child.push({...frame(i,[]),exclusive:false})}
  assert.equal(last().scene,'idle')
  assert.equal(last().gear,'')
  send({dead:true})
  assert.equal(last().scene,'gear')
  assert.equal(keys.size,0)
  send({dead:false})
  assert.equal(last().scene,'idle')
  send({notice:'推断已选 · 灵巧',receipt:{detail:'待核对',tip:'按住 Tab'}})
  assert.equal(last().scene,'pick')
  assert.equal(last().counter,'按住 Tab')
  child.push(frame(8),frame(9))
  assert.equal(last().cards.length,3)
  assert.equal(last().notice,'')
  assert.equal(keys.size,0)
  child.push({type:'blur'})
  const n=painted.length
  gear();confirm()
  assert.equal(painted.length,n)
  assert.equal(notices.at(-1).kind,'clear')
})

test('快捷键被占用或功能关闭，提示窗不展示不可用快捷键',t=>{
  const {session,read,start,children,painted,keys}=assistant(t)
  session.permit(true);read();start()
  keys.set('Control+Alt+G','reserved')
  keys.set('Control+Alt+K','reserved')
  session.update({ticket:1,status:'本局',showGear:true,gear:'常规',confirm:true})
  children[0].push({...frame(1,[]),exclusive:false})
  assert.doesNotMatch(painted.at(-1).status,/Ctrl/)
  session.update({ticket:1,status:'本局',showGear:false,dead:true,gear:'常规'})
  assert.equal(painted.at(-1).gear,'')
  children[0].push({type:'blur'})
  assert.deepEqual([...keys.values()],['reserved','reserved'])
})

test('单人局关闭装备提示后仍能看到连接状态，切回游戏可重新置顶', t => {
  const { session, read, start, game, children, notices, painted, owner, windows } = assistant(t)
  session.permit(true)
  read({ ...game, red: [] })
  assert.equal(start(), true)
  const ribbon = windows[1]
  const status = '已连接 · 亚索 0:40'
  session.update({ ticket: 1, status, showGear: false, gear: 'hidden' })
  children[0].push({ ...frame(1, []), exclusive: false })
  assert.equal(owner.isVisible(), false)
  assert.equal(ribbon.isVisible(), true)
  assert.ok(ribbon.raised > 0)
  assert.deepEqual(notices.at(-1), { kind: 'display', exclusive: false, ticket: 1 })
  assert.equal(painted.at(-1).status, status)
  assert.equal(painted.at(-1).gear, '')
  assert.deepEqual(painted.at(-1).cards, [])
  const beforeSwitch = ribbon.raised
  children[0].push({ ...frame(2, []), exclusive: true })
  assert.deepEqual(notices.at(-1), { kind: 'display', exclusive: true, ticket: 1 })
  assert.ok(ribbon.raised>beforeSwitch)
  children[0].push({ ...frame(3, []), exclusive: false })
  assert.ok(ribbon.raised > beforeSwitch)
  children[0].push({ type: 'blur' })
  assert.equal(ribbon.isVisible(), false)
  assert.equal(owner.isVisible(), true)
  const count = ribbon.raised
  children[0].push({ ...frame(4, []), exclusive: false })
  assert.ok(ribbon.raised > count)
  assert.equal(painted.at(-1).status, status)
})

test('无边框窗口丢失置顶时，定期检查、新选卡和续约均能恢复，失焦后停止',t=>{
  const {session,read,start,children,windows,tick}=assistant(t)
  session.permit(true)
  read()
  start()
  const ribbon=windows[1],child=children[0]
  session.update({ticket:1,status:'已连接'})
  child.push({...frame(1,[]),exclusive:false})
  const before=ribbon.raised
  tick(800)
  assert.equal(ribbon.raised,before)
  ribbon.top=false
  tick(800)
  assert.equal(ribbon.top,true)
  assert.equal(ribbon.raised,before+1)
  ribbon.top=false
  child.push(frame(2),frame(3))
  assert.equal(ribbon.top,true)
  ribbon.top=false
  read();start()
  assert.equal(ribbon.top,true)
  child.push({type:'blur'})
  ribbon.top=false
  tick(1600)
  assert.equal(ribbon.top,false)
  assert.equal(ribbon.isVisible(),false)
})

test('全屏原生层不可用时维持无焦点提示，恢复窗口后仍能置顶',t=>{
  const {session,read,start,children,windows,tick}=assistant(t)
  session.permit(true)
  read();start()
  const ribbon=windows[1],child=children[0]
  ribbon.top=false
  session.update({ticket:1,status:'已连接'})
  child.push({...frame(1),exclusive:true},{...frame(2),exclusive:true})
  tick(800)
  assert.ok(ribbon.raised>0)
  assert.equal(ribbon.top,true)
  ribbon.top=false
  child.push({...frame(3),exclusive:false})
  assert.equal(ribbon.top,true)
})

// 将平台作为模块参数局部传入，所有主机都能检查两条显示路径，不改变真正的 process.platform。
function fullscreen(t, options = {}) {
  const f = assistant(t, {platform: 'win32', ...options})
  f.session.permit(true)
  f.read()
  assert.equal(f.start(), true)
  const cards = labels.map((name,i) => ({name, value: 'SBA'[i], why: '评分依据', note: '样本'}))
  f.session.update({ticket: 1, status: '已连接', cards})
  const push = (seq, extra = {}) => f.children[0].push({
    ...frame(seq), pid: 73, full: true, exclusive: false, gpu: true, blank: false, ...extra
  })
  const graphics = () => f.notices.findLast(n => n.kind === 'graphics')
  return {...f, push, graphics, cards, ribbon: f.windows[1]}
}

test('全屏时先显示 Electron，原生绘制成功才交接，画面回读状态与采集状态独立上报', t => {
  const {push, native, ribbon, graphics, cards, session} = fullscreen(t)
  push(1)
  assert.equal(ribbon.isVisible(), true)
  assert.equal(graphics().renderer, 'starting')
  const handle = native[0]
  handle.status('dcomp')
  assert.equal(ribbon.isVisible(), false)
  push(2)
  const {pid, bounds, view} = handle.frames.at(-1)
  assert.equal(pid, 73)
  assert.deepEqual(bounds, rect)
  assert.equal(view.exclusive, false)
  assert.deepEqual(view.cards.map(c => [c.name,c.value]), cards.map(c => [c.name,c.value]))
  assert.doesNotMatch(JSON.stringify(handle.frames), /private-ocr/)
  for (const visibility of ['checking','readback','unknown','missing']) {
    handle.status(visibility)
    assert.deepEqual(graphics(), {kind:'graphics', ticket:1, renderer:'dcomp', full:true, gpu:true, blank:false, visibility})
    assert.equal(ribbon.isVisible(), false)
  }
  push(3,{full:false,exclusive:true,gpu:false,blank:true})
  assert.equal(handle.frames.at(-1).view.exclusive,true)
  assert.deepEqual(graphics(), {kind:'graphics', ticket:1, renderer:'dcomp', full:true, gpu:false, blank:true, visibility:''})
  handle.status('layered')
  assert.equal(graphics().renderer, 'layered')
  assert.equal(graphics().visibility, '')
  assert.equal(ribbon.isVisible(), false)
  session.update({ticket:1, cards:[cards[1],cards[0],cards[2]]})
  assert.deepEqual(handle.frames.at(-1).view.cards.map(c=>c.value), ['','','A'])
  assert.equal(native.length,1)
})

test('单帧采集回退、缓存心跳不反复刷新诊断，连续实采和持续黑屏立即反映',t=>{
  const {push,graphics}=fullscreen(t)
  push(1)
  push(2,{gpu:false})
  push(2,{gpu:false})
  push(2,{gpu:false})
  assert.equal(graphics().gpu,true)
  push(3,{gpu:false})
  assert.equal(graphics().gpu,true)
  push(4,{gpu:false})
  assert.equal(graphics().gpu,false)
  push(5,{gpu:true,blank:true})
  assert.equal(graphics().blank,true)
  assert.equal(graphics().gpu,true)
})

test('原生层运行失败后 Electron 接续当前三卡，窗口模式切换前不会反复重启', t => {
  const {push, native, ribbon, graphics, painted, session} = fullscreen(t)
  push(1,{exclusive:true})
  push(2,{exclusive:true})
  const first = native[0]
  first.status('dcomp')
  first.status('readback')
  first.status('electron')
  assert.deepEqual(graphics(), {kind:'graphics', ticket:1, renderer:'electron', full:true, gpu:true, blank:false, visibility:''})
  assert.equal(ribbon.isVisible(), true)
  assert.deepEqual(painted.at(-1).cards.map(c=>c.value), ['S','B','A'])
  first.status('dcomp')
  assert.equal(graphics().renderer,'electron')
  session.update({ticket:1,status:'已连接'})
  assert.equal(native.length,1)
  push(3,{full:false})
  push(4)
  assert.equal(native.length,2)
  assert.equal(graphics().renderer,'starting')
})

test('原生层启动异常和非 Windows 主机都保留 Electron 提示', async t => {
  for (const options of [{failNative:true},{platform:'linux'},{platform:'darwin'}]) {
    await t.test(options.platform||'start error', t => {
      const {push,native,ribbon,graphics,session,painted}=fullscreen(t,options)
      push(1)
      push(2)
      assert.equal(native.length,options.failNative?1:0)
      assert.equal(graphics().renderer,'electron')
      assert.equal(ribbon.isVisible(),true)
      assert.equal(session.active(),true)
      assert.deepEqual(painted.at(-1).cards.map(c=>c.name), labels)
    })
  }
})

test('失焦、返回窗口和停止时释放原生提示，晚到的消息不能干扰下一窗口或重新显示', t => {
  const {push,native,children,ribbon,owner,notices,session,graphics}=fullscreen(t)
  push(1)
  native[0].status('dcomp')
  children[0].push({type:'blur'})
  assert.equal(native[0].stops,1)
  assert.equal(owner.isVisible(),true)
  assert.equal(ribbon.isVisible(),false)
  push(2,{pid:74})
  assert.equal(native[1].frames.at(-1).pid,74)
  const before=notices.length
  native[0].status('readback')
  native[0].status('electron')
  assert.equal(notices.length,before)
  assert.equal(graphics().renderer,'starting')
  native[1].status('layered')
  push(3,{pid:74,full:false})
  assert.equal(native[1].stops,1)
  assert.equal(ribbon.isVisible(),true)
  assert.equal(graphics().renderer,'electron')
  push(4,{pid:74})
  native[2].status('dcomp')
  session.disable()
  session.disable()
  assert.deepEqual(native.map(h=>h.stops),[1,1,1])
  const after=notices.length
  native[2].status('missing')
  native[2].status('layered')
  assert.equal(notices.length,after)
  assert.equal(ribbon.isDestroyed(),true)
  assert.equal(owner.isVisible(),true)
  assert.deepEqual(children[0].commands.at(-1),{stop:true})
})

test('换牌时旧卡的解释和小样本标记不会留在新卡上',t=>{
  const {session,read,start,children,painted}=assistant(t)
  session.permit(true)
  read()
  start()
  children[0].push(frame(1),frame(2))
  const cards=labels.map(name=>({name,value:'A',rarity:'silver',why:'已有普攻组合',low:true,note:'4局 · 已降权'}))
  session.update({ticket:1,cards})
  assert.equal(painted.at(-1).cards[0].why,cards[0].why)
  assert.ok(painted.at(-1).cards[0].low)
  session.update({ticket:1,cards:[cards[1],cards[0],cards[2]]})
  const [a,b,c]=painted.at(-1).cards
  for(const slot of [a,b]){
    assert.equal(slot.why,'')
    assert.equal(slot.low,false)
    assert.equal(slot.rarity,'')
    assert.doesNotMatch(slot.note,/降权/)
  }
  assert.equal(c.why,cards[2].why)
  assert.equal(c.rarity,'silver')
})

test('同局续约复用子进程，切局回收旧进程，旧候选不进入提示层或新局', t => {
  const { session, children, tick, read, start, game, notices, owner, painted } = assistant(t)
  session.permit(true)
  read()
  assert.equal(start(), true)
  const first = children[0]
  first.push(frame(1), frame(2))
  assert.equal(owner.isVisible(), false)
  assert.deepEqual(notices.at(-1).names, labels)
  assert.equal(painted.at(-1).cards.length, 3)
  tick(1200)
  read({ ...game, time: 42 })
  assert.equal(start(), true)
  assert.equal(children.length, 1)
  read({ ...game, time: 1 })
  assert.deepEqual(first.commands.at(-1), { stop: true })
  assert.equal(owner.isVisible(), true)
  assert.equal(start(2), true)
  const count = notices.length
  first.push(frame(3), click, { type: 'error', code: 'capture' })
  assert.equal(notices.length, count)
  assert.equal(children.length, 2)
  children[1].push(frame(1), frame(2))
  assert.equal(notices.at(-1).ticket, 2)
  session.update({ ticket: 1, notice: 'private-ocr' })
  assert.doesNotMatch(JSON.stringify({ notices, painted }), /private-ocr/)
  tick(8501)
  assert.deepEqual(children[1].commands.at(-1), { stop: true })
  assert.equal(owner.isVisible(), true)
})

test('识别器故障时撤销自动识别，恢复原窗口，不主动重启子进程', t => {
  const { session, children, read, start, notices, owner } = assistant(t)
  session.permit(true)
  read()
  start()
  children[0].push(frame(1), frame(2), { type: 'error', code: 'capture', detail: 'private-ocr' })
  assert.equal(session.active(), false)
  assert.equal(owner.isVisible(), true)
  assert.equal(notices.at(-1).kind, 'disabled')
  assert.doesNotMatch(JSON.stringify(notices), /private-ocr/)
  read()
  assert.equal(start(), false)
  assert.equal(children.length, 1)
})

test('同进程原位重建后，旧窗口的点击与卡名均不可跨会话继承',t=>{
  const {child,kinds}=fixture(t)
  const sample=(seq,session)=>({...frame(seq),pid:11,session})
  child.push(sample(1,1),sample(2,1),click,sample(3,2))
  assert.deepEqual(kinds(),['focus','offer','blur','focus'])
  assert.deepEqual(child.commands.at(-1),{arm:false})
  child.push(sample(4,2))
  assert.deepEqual(kinds(),['focus','offer','blur','focus','offer'])
})

test('按实测分别报告客户区覆盖、全屏信号、采集、识别、评级和原生提交，不带原文或进程号',t=>{
  const {push,native,notices,cards,session}=fullscreen(t)
  const evidence=()=>notices.findLast(n=>n.kind==='evidence')
  const flags={full:false,exclusive:true,gpu:false,dxError:'0x887A0026'}
  push(1,flags)
  assert.equal(evidence().covers,false)
  assert.equal(evidence().signal,true)
  assert.equal(evidence().source,'GDI')
  assert.equal(evidence().dxError,'0x887A0026')
  assert.equal(evidence().graded,0)
  push(2,flags)
  assert.equal(evidence().recognized,3)
  assert.equal(evidence().graded,3)
  assert.equal(evidence().submitted,'')
  native[0].status('dcomp')
  assert.equal(evidence().submitted,'dcomp')
  assert.equal(evidence().visibility,'')
  native[0].status('readback')
  assert.equal(evidence().visibility,'readback')
  session.update({ticket:1,cards:[cards[0],{...cards[1],value:'—'},cards[2]]})
  assert.equal(evidence().graded,2)
  assert.equal(evidence().visibility,'')
  assert.equal(evidence().submitted,'')
  push(3,{full:true,exclusive:false,known:false,gpu:false,dxError:'private-ocr'})
  assert.equal(evidence().signal,null)
  assert.equal(evidence().covers,true)
  assert.doesNotMatch(JSON.stringify(notices.filter(e=>e.kind==='evidence')),/private|pid|大力|灵巧|玩家可见/)
})

test('提示层崩溃后仅重建一次，停机后的旧窗口无法重启观察',t=>{
  const {push,windows,native,ribbon,session,painted,notices}=fullscreen(t)
  push(1);push(2)
  ribbon.webContents.emit('render-process-gone')
  assert.equal(session.active(),true)
  assert.equal(native[0].stops,1)
  assert.equal(windows.length,3)
  assert.deepEqual(painted.at(-1).cards.map(c=>c.name),labels)
  ribbon.webContents.emit('render-process-gone')
  assert.equal(session.active(),true)
  windows[2].webContents.emit('render-process-gone')
  assert.equal(session.active(),false)
  assert.match(notices.at(-1).message,/再次退出/)
  windows[2].webContents.emit('render-process-gone')
  assert.equal(windows.length,3)
})

test('窗口就绪不等于采集成功，未收到首帧时既不隐藏主窗也不画提示',t=>{
  const {children,read,start,session,notices,owner,painted}=assistant(t)
  session.permit(true);read();start()
  children[0].push({type:'attached',rect})
  assert.deepEqual(notices.at(-1),{kind:'attached',width:1920,height:1080,ticket:1})
  assert.equal(owner.isVisible(),true)
  assert.equal(painted.length,0)
  children[0].push({type:'error',code:'capture'})
  assert.match(notices.at(-1).message,/已检测到游戏窗口.*无法读取/)
})

test('采样进程先报换牌就立即解除点击，缓存和旧评分都不能回填变化列',t=>{
  const {session,read,start,children,notices,painted}=assistant(t)
  session.permit(true);read();start()
  const child=children[0],cards=labels.map((name,i)=>({name,value:'SBA'[i]}))
  const sample=seq=>({...frame(seq),panel:'open',columns:3,centers:[.3,.5,.7],changed:[]})
  const update=(row,values=cards)=>session.update({row,ticket:1,status:'模拟',cards:values})
  update(0)
  child.push(sample(1),sample(2))
  const first=notices.findLast(e=>e.kind==='offer').row
  update(first)
  assert.equal(painted.at(-1).cards[1].value,'B')
  child.push({type:'refresh',all:false,changed:[1]})
  assert.deepEqual(child.commands.at(-1),{arm:false})
  assert.deepEqual(painted.at(-1).cards.map(c=>c.value),['S','','A'])
  child.push(sample(2),sample(3),sample(4))
  const next=notices.findLast(e=>e.kind==='offer').row
  assert.ok(next>first)
  update(first)
  assert.equal(painted.at(-1).cards[1].value,'')
  update(next)
  assert.equal(painted.at(-1).cards[1].value,'B')
})

test('自定义场景键同步提示，隐藏暂停键位并撤销查看计时，恢复或复活不会回到旧装备',t=>{
  const controls={key:id=>'Control+Shift+'+id,active(){},stateChanged(){}}
  const {session,read,start,children,keys,notices,painted,tick}=assistant(t,{controls})
  session.permit(true);read();start()
  const state={ticket:1,showGear:true,status:'本局',gear:'出装建议',confirm:true}
  session.update(state)
  children[0].push({...frame(1,[]),exclusive:false})
  assert.match(painted.at(-1).status,/Ctrl\+Shift\+K/)
  const gear=keys.get('Control+Shift+G'),confirm=keys.get('Control+Shift+K')
  gear()
  assert.equal(painted.at(-1).scene,'check')
  session.toggleHidden()
  assert.equal(keys.size,0)
  confirm();gear()
  assert.equal(notices.some(v=>v.kind==='confirmEdition'),false)
  session.update({...state,dead:true})
  tick(500)
  session.toggleHidden()
  assert.equal(painted.at(-1).scene,'gear')
  session.update({...state,confirm:false})
  assert.equal(painted.at(-1).scene,'idle')
  assert.match(painted.at(-1).status,/Ctrl\+Shift\+G/)
  assert.equal(painted.at(-1).gear,'')
})

test('只隐藏待机时仍可看装备和待核对提示，死亡被选卡打断，复活与未知状态收回装备',t=>{
  const controls={key:id=>'Control+Alt+'+id,active(){},display:()=>({quiet:true,left:true,scale:125,lift:3})}
  const {session,read,start,children,keys,painted,windows}=assistant(t,{controls})
  session.permit(true);read();start()
  const send=opts=>session.update({ticket:1,showGear:true,gear:'装备建议',status:'本局',...opts})
  const layer=windows[1],push=(seq,row=[])=>children[0].push({...frame(seq,row),exclusive:false})
  send();push(1)
  assert.equal(layer.isVisible(),false)
  keys.get('Control+Alt+G')()
  assert.equal(painted.at(-1).scene,'check')
  assert.equal(painted.at(-1).left,true)
  keys.get('Control+Alt+G')()
  assert.equal(layer.isVisible(),false)
  send({confirm:true})
  assert.equal(layer.isVisible(),true)
  send({attention:true,status:'待确认'})
  assert.match(painted.at(-1).status,/待确认/)
  send({dead:true})
  assert.equal(painted.at(-1).scene,'gear')
  send()
  assert.equal(layer.isVisible(),false)
  send({dead:true})
  push(2,lines);push(3,lines)
  assert.equal(painted.at(-1).cards.length,3)
  assert.equal(painted.at(-1).gear,'')
  send({dead:false})
  push(4)
  assert.equal(layer.isVisible(),false)
})

test('校准预览只在所在屏显示示例，加载途中切换、到时和停用都销毁，无观察或对局消息',async t=>{
  const {session,windows,children,notices,painted,tick}=assistant(t)
  const first=session.preview(3,{scale:100,lift:0})
  const next=session.preview(4,{scale:125,lift:4})
  assert.equal(await first,false)
  assert.equal(windows[1].isDestroyed(),true)
  assert.deepEqual(await next,{w:2880,h:1620})
  assert.equal(painted.length,1)
  assert.equal(painted[0].cards.length,4)
  assert.ok(painted[0].cards.every(c=>c.name.startsWith('示例')))
  const w=windows[2]
  assert.equal(w.getBounds().x,-1920)
  assert.ok(w.getBounds().y>=-20)
  tick(4999)
  assert.equal(w.isDestroyed(),false)
  tick(1)
  assert.equal(w.isDestroyed(),true)
  await session.preview(0,{left:true})
  assert.equal(painted.at(-1).left,true)
  session.disable()
  assert.equal(windows[3].isDestroyed(),true)
  assert.equal(children.length,0)
  assert.equal(notices.length,0)
})

test('比对结果只留在当前前台会话，失焦、重建、停止时清空',t=>{
  clock(t)
  let clears=0
  const match=Object.assign(()=>null,{clear(){clears++}})
  const {child,stop}=fixture(t,match)
  child.push(frame(1),frame(2))
  const during=clears
  child.push({type:'blur'})
  assert.equal(clears,during+1)
  child.push(frame(3))
  const before=clears
  child.push(frame(4,lines,{...rect,x:12}))
  assert.equal(clears,before+1)
  stop()
  assert.equal(clears,before+2)
})

test('重复评分不重排不重绘，位置漂移和意外隐藏在续约后恢复，换分只更新内容',t=>{
  const {session,windows,read,start,children,painted}=assistant(t)
  session.permit(true);read();start()
  const layer=windows[1],child=children[0]
  const info={ticket:1,labels,status:'已接入',cards:labels.map(name=>({name,value:'A'}))}
  session.update(info)
  child.push(frame(1),frame(2))
  const n=painted.length,p=layer.placements,box={...layer.box}
  for(let i=0;i<200;i++)session.update(info)
  assert.equal(painted.length,n)
  assert.equal(layer.placements,p)
  const changed={...info,cards:info.cards.map(c=>({...c,value:'B'}))}
  session.update(changed)
  assert.equal(painted.length,n+1)
  assert.equal(layer.placements,p)
  assert.ok(painted.at(-1).cards.every(c=>c.value==='B'))
  layer.box={...layer.box,x:layer.box.x+12}
  read();session.start(changed)
  assert.deepEqual(layer.box,box)
  assert.equal(painted.length,n+1)
  layer.hide()
  read();session.start(changed)
  assert.equal(layer.isVisible(),true)
  assert.equal(painted.length,n+2)
})

test('原生保活与内容去重独立，相同更新不会阻碍新分数提交或出错回退',t=>{
  const {push,session,cards,native,tick,ribbon,painted}=fullscreen(t)
  push(1);push(2)
  const handle=native[0]
  handle.status('dcomp')
  const n=handle.frames.length
  for(let i=0;i<200;i++)session.update({ticket:1,status:'已连接',cards})
  assert.equal(handle.frames.length,n)
  tick(800)
  assert.equal(handle.frames.length,n+1)
  session.update({ticket:1,status:'已连接',cards:cards.map(c=>({...c,value:'D'}))})
  assert.equal(handle.frames.length,n+2)
  assert.equal(ribbon.isVisible(),false)
  handle.status('electron')
  assert.equal(ribbon.isVisible(),true)
  assert.ok(painted.at(-1).cards.every(c=>c.value==='D'))
})

test('桌面层无响应或初次加载超时只重建一次，停止后定时回调失效',t=>{
  const {windows,session,read,start,notices,tick}=assistant(t,{stall:true})
  session.permit(true);read();start()
  tick(6499)
  assert.equal(windows.length,2)
  tick(1)
  assert.equal(windows.length,3)
  assert.ok(windows[1].isDestroyed())
  windows[1].webContents.emit('did-finish-load')
  windows[1].emit('unresponsive')
  read();start()
  assert.equal(session.active(),true)
  windows[2].webContents.emit('did-finish-load')
  tick(6800)
  assert.ok(session.watching())
  windows[2].emit('unresponsive')
  assert.equal(session.active(),false)
  assert.match(notices.at(-1).message,/无响应/)
  session.permit(true);read();start()
  session.pause()
  tick(10000)
  assert.equal(windows.length,4)
  assert.equal(session.watching(),false)
})

test('识别耗时只来自当前确认帧，首个有评级的回执与识别和玩家可见性分别记账',t=>{
  const {session,notices,cards,native,push,tick}=fullscreen(t)
  const timing=()=>notices.findLast(n=>n.kind==='evidence').timing
  session.update({ticket:1,row:0,status:'已连接',cards:[]})
  const open={panel:'open',columns:3,centers:[.3,.5,.7],changed:[]}
  push(1,{...open,sampleMs:120,ocrMs:110})
  assert.equal(timing(),undefined)
  native[0].status('dcomp')
  push(2,{...open,sampleMs:70,ocrMs:51})
  const offer=notices.findLast(n=>n.kind==='offer')
  assert.deepEqual(timing(),{sampleMs:70,ocrMs:51})
  tick(7)
  native[0].status('drawn')
  session.update({ticket:1,row:offer.row-1,cards})
  assert.deepEqual(timing(),{sampleMs:70,ocrMs:51})
  tick(4)
  session.update({ticket:1,row:offer.row,cards})
  assert.deepEqual(timing(),{sampleMs:70,ocrMs:51,scoreMs:11})
  tick(18)
  native[0].status('drawn')
  const first={sampleMs:70,ocrMs:51,scoreMs:11,firstMs:29,first:'dcomp'}
  assert.deepEqual(timing(),first)
  tick(200)
  native[0].status('readback')
  assert.deepEqual(timing(),first)
  session.toggleHidden()
  assert.equal(timing(),undefined)
  session.toggleHidden()
  assert.equal(timing(),undefined)
})

test('非法耗时不传播也不阻止卡面识别，局部刷新不能沿用原排耗时',t=>{
  const {session,notices,push,children}=fullscreen(t)
  const last=()=>notices.findLast(n=>n.kind==='evidence')
  const open={panel:'open',columns:3,centers:[.3,.5,.7],changed:[]}
  push(1,open);push(2,{...open,sampleMs:40,ocrMs:45})
  assert.equal(last().recognized,3)
  assert.equal(last().timing,undefined)
  children[0].push({type:'blur'})
  push(3,open);push(4,{...open,sampleMs:42,ocrMs:'private-ocr'})
  assert.equal(last().timing,undefined)
  children[0].push({type:'blur'})
  push(5,open);push(6,{...open,sampleMs:0,ocrMs:0})
  assert.equal(last().timing.ocrMs,0)
  children[0].push({type:'refresh',changed:[1]})
  assert.equal(last().timing,undefined)
  assert.equal(last().recognized,2)
  assert.equal(session.active(),true)
  assert.doesNotMatch(JSON.stringify(notices),/private-ocr/)
})
