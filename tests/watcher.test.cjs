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
function fixture(t) {
  const child = processPipe()
  const events = [], failures = [], launches = []
  const handle = run(labels, ev => events.push(ev), err => failures.push(err),
    (exe, args, options) => { launches.push({ exe, args, options }); return child }, Date.now)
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
function assistant(t) {
  const tick = clock(t)
  const children = [], notices = [], painted = []
  class Window {
    constructor() {
      this.webContents = Object.assign(new EventEmitter(), {
        setWindowOpenHandler() {}, setBackgroundThrottling() {}, isDestroyed() { return false },
        send(_kind, value) { painted.push(value) }
      })
    }
    setIgnoreMouseEvents() {}
    setAlwaysOnTop() {}
    setBounds() {}
    async loadFile() { this.webContents.emit('did-finish-load') }
    isVisible() { return !!this.visible }
    isMinimized() { return false }
    isDestroyed() { return !!this.destroyed }
    destroy() { this.destroyed = true }
    hide() { this.visible = false }
    showInactive() { this.visible = true }
    show() { this.visible = true }
    restore() {}
  }
  const mockModules = {
    'node:path': path,
    electron: { BrowserWindow: Window, screen: { screenToDipRect: (_, r) => r } },
    './watcher.cjs': { run: (names, event, fail) => run(names, event, fail, () => {
      const child = processPipe()
      children.push(child)
      return child
    }, Date.now) }
  }
  const file = require.resolve('../app/assistant.cjs')
  const mod = { exports: {} }
  vm.compileFunction(fs.readFileSync(file, 'utf8'), ['module', 'require', '__dirname'])(
    mod, id => { assert.ok(Object.hasOwn(mockModules, id)); return mockModules[id] }, path.dirname(file))
  const owner = new Window()
  owner.show()
  const session = mod.exports.attach(owner, (kind, value) => notices.push({ kind, ...value }))
  t.after(() => { session.disable(); children.forEach(c => c.close()) })
  const game = { mode: 'KIWI', time: 40, blue: [{ name: '亚索' }], red: [{ name: '艾希' }] }
  const read = data => session.readResult(session.readStart(), data ?? game)
  const start = (ticket = 1) => session.start({ labels, ticket })
  return { session, children, notices, painted, owner, tick, read, start, game }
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
