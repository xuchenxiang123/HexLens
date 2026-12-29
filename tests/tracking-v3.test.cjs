'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { Tracker, dictionary, resolve } = require('../app/tracking.js')

// 以下均为人工构造的相对坐标和时序，独立序号表示重新采样，重复序号表示心跳。
const labels = ['大力', '灵巧', '钢化你心', '双刀流', '罪恶快感', '罪恶快感！', '海牛阿福的勇士']
const box = { x: 0, y: 0, w: 1920, h: 1080 }
const abc = labels.slice(0, 3)
const adc = [abc[0], labels[3], abc[2]]
const col = (text, x, y = .42, w = .07) => ({ text, x: x - w / 2, y: y - .013, w, h: .026 })
const unknown = { panel: 'unknown', lines: [] }
const closed = { panel: 'closed', lines: [] }
const names = event => event.slots.map(slot => slot.name)
function game(cards = abc, rect = box) {
  const tracker = new Tracker(labels)
  const pitch = .36 * rect.h / rect.w
  const centers = cards.map((_, i) => .5 + (i - (cards.length - 1) / 2) * pitch)
  const open = (entries = cards, changed = []) => ({
    panel: 'open', columns: cards.length, centers, changed,
    lines: entries.flatMap((name, i) => name ? [col(name, centers[i])] : []).reverse()
  })
  let seq = 0
  const frame = (at, data = open(), cached = false) => tracker.frame({
    rect, seq: cached ? seq : ++seq, ...data
  }, at)
  function deal() {
    assert.equal(frame(0), null)
    const event = frame(185)
    assert.equal(event.kind, 'offer')
    assert.deepEqual(names(event), cards)
    assert.equal(tracker.armed, true)
  }
  const click = (at = 240, index = 1) => tracker.click({ x: centers[index], y: .47 }, at)
  return { tracker, centers, open, frame, deal, click }
}

test('属性碎片与强化共享边框，两列命中碎片后缀时立刻撤回旧点击，不产生提示或选择', () => {
  const { tracker, open, frame, deal, click } = game()
  deal()
  click()
  const panel = open(['攻击速度碎片', '灵巧', '法术强度 碎 片'])
  assert.equal(frame(320, panel).kind, 'clear')
  assert.equal(frame(470, panel), null)
  assert.equal(tracker.armed, false)
  for (const at of [530, 900, 1400]) assert.equal(frame(at, closed), null)
  assert.equal(tracker.tap, null)
})

test('精确原文优先于兼容字符和空格折叠，带感叹号与无标点的独立卡不混淆', () => {
  const map = dictionary([...labels, '强化：Ａ', '强化:A', '质变：黄金阶'])
  for (const label of [...labels, '强化：Ａ', '强化:A']) assert.equal(resolve(map, label), label)
  assert.equal(resolve(map, '罪 恶　快 感 !'), '罪恶快感！')
  assert.equal(resolve(map, '罪恶 快感'), '罪恶快感')
  assert.equal(resolve(map, '质变: 黄 金 阶'), '质变：黄金阶')
  for (const input of ['罪恶快感？', '强化: Ａ', '强化A', '灵功', '虚空裂隙', '', null, {}])
    assert.equal(resolve(map, input), null)
  assert.equal(resolve(map, '任务：海牛阿福的勇士'), labels[6])
  assert.equal(resolve(map, '任务: 海牛阿福 的勇士'), labels[6])
  assert.equal(resolve(dictionary(abc), '任务：海牛阿福的勇士'), null)
})

test('词表换版只保留一张罪恶快感时也不能把另一张简化为现行卡', () => {
  for (const retained of ['罪恶快感', '罪恶快感！']) {
    const map = dictionary([retained])
    assert.equal(resolve(map, retained), retained)
    assert.equal(resolve(map, retained === '罪恶快感' ? '罪恶快感!' : '罪恶 快感'), null)
    assert.equal(resolve(map, '罪恶快感？'), null)
  }
})

test('未识别列占原位，宽屏四选一不能塌缩，只有连续两次命中才确认各列', () => {
  for (const rect of [box, { x: -5120, y: 0, w: 5120, h: 1440 }]) {
    for (const cards of [abc, labels.slice(0, 4)]) {
      const { tracker, open, frame, centers, click } = game(cards, rect)
      const missing = cards.with(1, '灵功')
      assert.equal(frame(0, open(missing)), null)
      assert.equal(frame(110, open(missing), true), null)
      const partial = frame(185, open(missing))
      assert.equal(partial.kind, 'partial')
      assert.deepEqual(names(partial), cards.with(1, ''))
      assert.deepEqual(partial.slots.map(s => s.x), centers)
      assert.doesNotMatch(JSON.stringify(partial), /灵功|text|lines/)
      assert.equal(tracker.armed, false)
      click(230, 0)
      assert.equal(tracker.tap, null)
      assert.equal(frame(370), null)
      assert.equal(frame(475, open(), true), null)
      assert.equal(tracker.armed, false)
      const event = frame(555)
      assert.equal(event.kind, 'offer')
      assert.deepEqual(names(event), cards)
      assert.equal(tracker.armed, true)
      assert.equal(frame(740), null)
    }
  }
})

test('同帧能分别识别带感叹号和无标点的卡，以及现行名称的历史别名', () => {
  const { open, frame } = game(labels.slice(4))
  const captured = open(['罪恶快感', '罪恶快感!', '任务：海牛阿福的勇士'])
  frame(0, captured)
  assert.deepEqual(names(frame(185, captured)), labels.slice(4))
})

test('稳定空卡框两次独立采样只提示一次识别中，缓存、错位和遮挡不能完成确认', () => {
  for (const cards of [abc, labels.slice(0, 4)]) {
    const { open, frame, centers, tracker, click } = game(cards)
    const unreadable = open(cards.map(name => name + '错字'))
    const shifted = { ...unreadable, centers: centers.map(x => x + .03) }
    assert.equal(frame(0, unreadable), null)
    assert.equal(frame(120, unreadable, true), null)
    assert.equal(frame(185, shifted), null)
    assert.equal(frame(370, unknown), null)
    assert.equal(frame(555, open([])), null)
    assert.equal(frame(675, open([]), true), null)
    const pending = frame(740, unreadable)
    assert.equal(pending.kind, 'partial')
    assert.deepEqual(names(pending), cards.map(() => ''))
    assert.deepEqual(pending.slots.map(slot => slot.x), centers)
    assert.doesNotMatch(JSON.stringify(pending), /错字|text|lines/)
    assert.equal(frame(925, open([])), null)
    assert.equal(tracker.armed, false)
    click(980)
    assert.equal(tracker.tap, null)
    assert.equal(frame(1110), null)
    assert.equal(frame(1295)?.kind, 'offer')
    assert.equal(tracker.armed, true)
    assert.equal(frame(1480, closed)?.kind, 'clear')
  }
})

test('单卡视觉变化立即撤旧槽与整组点击，标题没变也须重验，其他卡仍可用', () => {
  for (const next of [abc, adc]) {
    const { deal, click, open, frame, tracker } = game()
    deal()
    click()
    const event = frame(370, open(next, [1]))
    assert.equal(event.kind, 'partial')
    assert.deepEqual(names(event), [abc[0], '', abc[2]])
    assert.equal(tracker.tap, null)
    assert.equal(tracker.armed, false)
    assert.equal(frame(490, open(next, [1]), true), null)
    const full = frame(555, open(next))
    assert.equal(full.kind, 'offer')
    assert.deepEqual(names(full), next)
    assert.equal(tracker.armed, true)
    for (const t of [740, 1110, 1490]) assert.notEqual(frame(t, closed)?.kind, 'guess')
  }
})

test('OCR 本身发生变化时即使未收到换卡标记也按列撤销，绝不补旧标题', () => {
  const { deal, frame, open, tracker } = game()
  deal()
  assert.deepEqual(names(frame(370, open(adc))), [abc[0], '', abc[2]])
  assert.deepEqual(names(frame(555, open([null, labels[3], null]))), ['', labels[3], ''])
  assert.deepEqual(names(frame(740, open([]))), ['', '', ''])
  assert.equal(tracker.armed, false)
  assert.equal(frame(925), null)
  assert.equal(frame(1110)?.kind, 'offer')
})

test('独立关闭帧至少三次且跨度达到 750ms，缓存不能计数，成功后不会重复推断', () => {
  const { deal, click, tracker, frame } = game()
  deal()
  click()
  assert.equal(frame(370, closed)?.kind, 'uncertain')
  assert.equal(tracker.armed, false)
  assert.equal(frame(740, closed, true), null)
  assert.equal(frame(1120, closed), null)
  const guess = frame(1305, closed)
  assert.equal(guess.kind, 'guess')
  assert.equal(guess.name, abc[1])
  assert.deepEqual(names(guess), abc)
  assert.equal(tracker.tap, null)
  assert.equal(frame(1490, closed), null)
  const another = game()
  another.deal()
  another.click(240, 2)
  for (const t of [370, 555, 740, 925, 1119]) assert.notEqual(another.frame(t, closed)?.kind, 'guess')
  assert.equal(another.frame(1120, closed)?.name, abc[2])
})

test('快速关牌与松手前短暂保留原牌均可记录，等待期间不能二次授权或延长关闭期限', () => {
  for (const linger of [[], [370], [370, 560]]) {
    const g = game()
    g.deal()
    g.click()
    for (const t of linger) {
      assert.equal(g.frame(t), null)
      assert.equal(g.tracker.armed, false)
    }
    const first = linger.length ? 650 : 241
    assert.equal(g.frame(first, closed)?.kind, 'uncertain')
    assert.equal(g.frame(first + 200, closed), null)
    assert.equal(g.frame(first + 750, closed)?.name, '灵巧')
    assert.equal(g.frame(first + 950, closed), null)
  }
  const g = game()
  g.deal()
  g.click()
  g.frame(560)
  assert.equal(g.frame(891, closed)?.kind, 'clear')
})

test('短暂收起后原组、新组、错字或未知状态再出现均撤销点击，不能跨过遮挡', () => {
  for (const middle of [
    g => g.open(), g => g.open(adc), g => g.open(labels.slice(3, 6)), g => g.open([]),
    g => g.open(['大刃', '灵功', '钢化你芯']), g => g.open([null, abc[1], null]), () => unknown,
    g => ({ ...g.open(), lines: [col('大力 灵巧 钢化你心', .5, .42, .475)] }),
    () => ({ ...closed, lines: [col('灵功', .5, .455)] }),
    () => ({ ...closed, lines: [col('钢化', .66), col('你心', .74)] }),
    () => ({ ...closed, changed: [1] }), () => ({ panel: 'closed' }), () => ({ lines: [] })
  ]) {
    const g = game()
    g.deal()
    g.click()
    g.frame(370, closed)
    g.frame(740, closed)
    g.frame(925, middle(g))
    assert.equal(g.tracker.tap, null)
    assert.equal(g.tracker.armed, false)
    for (const t of [1110, 1295, 1480, 1860]) assert.notEqual(g.frame(t, closed)?.kind, 'guess')
  }
})

test('收起按钮、过期命中、缓存心跳、失焦、移动窗口、长停顿和延迟关闭不产生推断', () => {
  for (const act of [
    () => {}, g => g.tracker.click({ x: .5, y: .8 }, 240),
    g => g.tracker.click({ x: .5, y: .47 }, NaN),
    g => { g.click(); g.tracker.reset() },
    g => { g.click(); g.frame(370, { ...closed, rect: { ...box, x: 1 } }) },
    g => { g.click(); g.frame(561, g.open()) },
    g => { g.click(); g.frame(370, g.open(abc,[1])) },
    g => { g.click(); g.frame(370, g.open(adc)) },
    g => { g.click(); g.frame(370, unknown) },
    g => { g.click(); g.frame(370, { ...closed, seq: 0 }) },
    g => { g.click(); g.frame(370, { ...closed, seq: -1 }) }
  ]) {
    const g = game()
    g.deal()
    act(g)
    assert.equal(g.tracker.tap, null)
    for (const t of [500, 685, 870, 1250]) assert.notEqual(g.frame(t, closed)?.kind, 'guess')
  }
  for (const first of [891, 2800]) {
    const g = game()
    g.deal()
    g.click()
    for (const t of [first, first + 185, first + 750]) assert.notEqual(g.frame(t, closed)?.kind, 'guess')
  }
})

test('只有近期独立确认能授权点击，心跳不能续期，过期后须重新确认', () => {
  const { deal, frame, open, tracker, click } = game()
  deal()
  assert.equal(frame(1000, open(), true), null)
  click(1086)
  assert.equal(tracker.tap, null)
  assert.equal(frame(1100, open(), true)?.kind, 'clear')
  assert.equal(tracker.armed, false)
  assert.equal(frame(1200), null)
  assert.equal(frame(1385)?.kind, 'offer')
  click(2200)
  assert.equal(tracker.tap?.name, abc[1])
  assert.equal(frame(2290, closed)?.kind, 'uncertain')
  assert.equal(frame(2600, closed), null)
  assert.equal(frame(3040, closed)?.kind, 'guess')
})

test('列数、中心、变化索引或文本框异常时不接受整排，遮挡和重复列不会被填补', () => {
  for (const invalid of [
    { columns: 2 }, { columns: 4 }, { centers: [.3, .55, .7] }, { centers: [.3, NaN, .7] },
    { centers: [.48, .5, .52] }, { changed: -1 }, { changed: [3] }, { changed: [1.3] },
    { lines: null }, { lines: Array(129).fill(col(abc[1], .5)) }
  ]) {
    const { deal, click, frame, open, tracker } = game()
    deal()
    click()
    assert.equal(frame(370, { ...open(), ...invalid })?.kind, 'clear')
    assert.equal(tracker.armed, false)
    assert.equal(tracker.tap, null)
  }
  const { frame, open, tracker } = game()
  const conflict = open([abc[0], abc[0], abc[2]])
  frame(0, conflict)
  assert.deepEqual(names(frame(185, conflict)), ['', '', abc[2]])
  const competing = open()
  competing.lines.push(col('双刀流', .5))
  frame(370, competing)
  assert.deepEqual(names(frame(555, competing)), [abc[0], '', abc[2]])
  assert.equal(tracker.armed, false)
})

test('OCR 完成前撤下单列，其他列保持不动，同名换牌仍需独立两帧',()=>{
  const {tracker,frame,open,deal,click}=game()
  deal();click()
  const pending=tracker.refresh([1],false)
  assert.equal(pending.kind,'partial')
  assert.deepEqual(names(pending),[abc[0],'',abc[2]])
  assert.equal(tracker.tap,null)
  assert.equal(tracker.armed,false)
  assert.equal(frame(325,open(),true),null)
  assert.equal(frame(360,open(abc,[1])),null)
  assert.equal(tracker.armed,false)
  assert.deepEqual(names(frame(550)),abc)
  assert.equal(tracker.armed,true)
})

test('四选一全部刷新时不沿用任何列，非法列集合清空且不提供补记',()=>{
  const cards=labels.slice(0,4)
  const {tracker,frame,deal,open}=game(cards)
  deal()
  assert.deepEqual(names(tracker.refresh([],true)),['','','',''])
  assert.equal(frame(350,open()),null)
  assert.deepEqual(names(frame(520)),cards)
  assert.deepEqual(tracker.refresh([4],false),{kind:'clear',obscured:true})
  assert.equal(tracker.armed,false)
  assert.equal(frame(640),null)
})
