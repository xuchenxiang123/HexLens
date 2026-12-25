'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {Tracker, layout, dictionary, rectOk} = require('../app/tracking.js');

// 使用归一化的人工标题框，不需要真实桌面、玩家数据或 Windows OCR 组件。
const labels = ['大力', '灵巧', '钢化你心', '坦克引擎', '双刀流', '巨人杀手', '急救用具', '台风'];
const map = dictionary(labels);
const standard = {x: 0, y: 120, w: 1920, h: 1080};
const wide = {x: -3440, y: -240, w: 3440, h: 1440};
const superWide = {x: 0, y: 0, w: 5120, h: 1440};
const initial = labels.slice(0, 3);
const four = labels.slice(0, 4);
const col = (text, x, y = 0.4) => ({text, x: x - .04, y: y - .015, w: .08, h: .03});
function titles(entries = initial, rect = standard, pitch = .36) {
  const step = pitch * rect.h / rect.w;
  return entries.map((name, i) => col(name, .5 + (i - (entries.length - 1) / 2) * step));
}
function fixture(entries = initial, rect = standard) {
  const tracker = new Tracker(labels);
  const lines = titles(entries, rect);
  const next = (seq, ms, rows = lines, box = rect) => tracker.frame({seq, rect: box, lines: rows}, ms);
  const click = (i = 1, ms = 1300) => tracker.click({x: lines[i].x + lines[i].w / 2, y: .47}, ms);
  function confirm() {
    assert.equal(next(1, 1000), null);
    assert.equal(tracker.armed, false);
    const event = next(2, 1200);
    assert.equal(event?.kind, 'offer');
    assert.deepEqual(event.slots.map(s => s.name), entries);
    assert.equal(tracker.armed, true);
  }
  return {tracker, lines, next, click, confirm};
}

test('窗口边界包含负屏幕坐标，拒绝分数、零、极大尺寸和非有限值', () => {
  for (const rect of [standard, wide, superWide, {x: 0, y: 0, w: 640, h: 360}, {x: 0, y: 0, w: 12000, h: 5000}]) {
    assert.equal(rectOk(rect), true);
  }
  for (const invalid of [{w: 639}, {h: 359}, {w: 12001}, {h: 5001}, {x: 65536}, {x: NaN}, {y: Infinity}, {y: .1}]) {
    assert.equal(rectOk({...standard, ...invalid}), false);
  }
});

test('三列、四列、不同纵横比按画面从左至右识别，顺序不受 OCR 返回顺序影响', () => {
  for (const rect of [standard, wide, superWide]) {
    for (const entries of [initial, four]) {
      const normalized = titles(entries, rect).reverse();
      normalized[0].text = normalized[0].text.split('').join(' ');
      const result = layout(normalized, map, rect);
      assert.deepEqual(result.row.map(s => s.name), entries);
      const {confirm, click, next} = fixture(entries, rect);
      confirm();
      click(entries.length - 1);
      assert.notEqual(next(3, 1400, [])?.kind, 'guess');
      const pick = next(4, 1660, []);
      assert.equal(pick?.kind, 'guess');
      assert.equal(pick.name, entries.at(-1));
      assert.deepEqual(pick.slots.map(s => s.name), entries);
    }
  }
});

test('不接受残缺、偏心、过窄、过宽、同名、错位和多组竞争标题', () => {
  const lines = titles();
  for (const invalid of [
    lines.slice(0, 2), titles(four).slice(0, 3), titles(['大力', '大力', '双刀流']),
    titles(initial, standard, .14), titles(initial, standard, .56),
    lines.map(r => ({...r, x: r.x + .06})),
    [lines[0], col('灵巧', .57), lines[2]],
    [lines[0], col('灵巧', .5, .50), lines[2]],
    [lines[0], {...lines[1], w: 0}, lines[2]],
    [lines[0], {...lines[1], h: .001}, lines[2]],
    [lines[0], {...lines[1], text: '未知'}, lines[2]],
    lines.map(r => ({...r, y: .1})),
    [...lines, ...titles(labels.slice(3, 6)).map(r => ({...r, y: .5}))]
  ]) assert.ok(!layout(invalid, map, standard).row);
  const ambiguous = dictionary([...labels, '大力！']);
  assert.ok(!layout(lines, ambiguous, standard).row);
  assert.equal(layout(Array(129).fill(lines[0]), map, standard).invalid, true);
});

test('心跳缓存不构成第二次确认，候选不重复发布，连续真实帧可以有坐标微抖', () => {
  const {next, tracker, lines} = fixture();
  assert.equal(next(1, 1000), null);
  assert.equal(next(1, 1150), null);
  assert.equal(tracker.armed, false);
  const moved = lines.map(line => ({...line, x: line.x + .002, y: line.y - .003}));
  assert.equal(next(2, 1300, moved)?.kind, 'offer');
  assert.equal(tracker.armed, true);
  assert.equal(next(3, 1490), null);
  assert.equal(next(4, 1720), null);
});

test('仅出现一帧的候选、中间断开或刷新中的单帧均不可触发推断', () => {
  const {next, tracker, click} = fixture();
  next(1, 1000);
  click(1, 1100);
  assert.notEqual(next(2, 1200, [])?.kind, 'guess');
  assert.notEqual(next(3, 1500, [])?.kind, 'guess');
  assert.notEqual(next(4, 1700)?.kind, 'offer');
  assert.notEqual(next(5, 1900, titles(four))?.kind, 'offer');
  assert.equal(tracker.armed, false);
});

test('单张、整组重投和调换卡位都重置点击，重新验证后才能再次点击', () => {
  for (const changed of [['急救用具', ...initial.slice(1)], [...initial].reverse(), labels.slice(4, 7), four]) {
    const {next, confirm, click, tracker} = fixture();
    confirm();
    click();
    const reroll = titles(changed);
    assert.equal(next(3, 1400, reroll)?.kind, 'clear');
    assert.equal(tracker.armed, false);
    click(0, 1450);
    assert.equal(next(3, 1500, reroll), null);
    const fresh = next(4, 1600, reroll);
    assert.equal(fresh?.kind, 'offer');
    assert.deepEqual(fresh.slots.map(s => s.name), changed);
    assert.equal(tracker.armed, true);
    assert.notEqual(next(5, 1740, [])?.kind, 'guess');
    assert.equal(next(6, 2050, [])?.kind, 'clear');
  }
});

test('两次真实空帧至少间隔 260 毫秒，缓存空帧不计数，每次点选至多推断一次', () => {
  const {next, confirm, click, tracker} = fixture();
  confirm();
  click(0);
  assert.equal(tracker.armed, false);
  assert.equal(next(3, 1400, [])?.kind, 'uncertain');
  assert.equal(next(3, 1700, []), null);
  const event = next(4, 1720, []);
  assert.equal(event?.kind, 'guess');
  assert.equal(event.name, initial[0]);
  assert.notEqual(next(5, 2100, [])?.kind, 'guess');
  const other = fixture();
  other.confirm();
  other.click();
  other.next(3, 1400, []);
  assert.notEqual(other.next(4, 1659, [])?.kind, 'guess');
  assert.equal(other.next(5, 1660, [])?.kind, 'guess');
});

test('未点击、点卡外、点重投区域、点击时证据过期和面板延迟消失不推断', () => {
  for (const location of [null, {x: .39875, y: .45}, {x: .5, y: .8}, {x: .5, y: .26}, {x: NaN, y: .5}]) {
    const {tracker, next, confirm} = fixture();
    confirm();
    if (location) tracker.click(location, 1300);
    next(3, 1400, []);
    assert.equal(next(4, 1660, [])?.kind, 'clear');
  }
  for (const when of [1199, 2351, 1300]) {
    const {click, next, confirm} = fixture();
    confirm();
    click(1, when);
    next(3, 2450, []);
    assert.equal(next(4, 2710, [])?.kind, 'clear');
  }
});

test('点击后只读到部分标题或闪回旧卡，撤销之前的选卡证据', () => {
  for (const partial of [true, false]) {
    const {next, lines, click, confirm, tracker} = fixture();
    confirm();
    click();
    assert.equal(next(3, 1400, partial ? lines.slice(0, 2) : [])?.kind, 'uncertain');
    assert.equal(tracker.armed, false);
    if (!partial) next(4, 1510);
    next(5, 1700, []);
    assert.equal(next(6, 1970, [])?.kind, 'clear');
  }
});

test('缺卡后连续两帧重新识别原组合，恢复公布候选，不沿用先前点击', () => {
  for (const missing of [[], titles().slice(0, 1)]) {
    const {next, confirm, tracker, click} = fixture();
    confirm();
    click();
    assert.equal(next(3, 1400, missing)?.kind, 'uncertain');
    assert.notEqual(next(4, 1550)?.kind, 'offer');
    assert.equal(tracker.armed, false);
    assert.equal(next(5, 1750)?.kind, 'offer');
    assert.equal(tracker.armed, true);
    next(6, 1900, []);
    assert.equal(next(7, 2180, [])?.kind, 'clear');
  }
});

test('原卡位仍有未命中文字时禁止推断，不能把全部 OCR 错字当成面板消失', () => {
  for (const entries of [initial, four]) {
    for (const unknown of [titles(entries.map(name => name + '误')), [col('错字', titles(entries)[0].x + .04)]]) {
      const {next, confirm, click, tracker} = fixture(entries);
      confirm();
      click();
      assert.equal(next(3, 1400, unknown)?.kind, 'uncertain');
      assert.equal(tracker.armed, false);
      assert.notEqual(next(4, 1680, unknown)?.kind, 'guess');
      next(5, 1860, []);
      assert.notEqual(next(6, 2170, [])?.kind, 'guess');
    }
  }
});

test('远离标题的文字和纯数字伤害不阻止确认面板已消失', () => {
  const {next, confirm, click} = fixture();
  const background = [col('击杀', .5, .58), col('105', .5, .4), col('商店', .13, .4)];
  confirm();
  click();
  assert.equal(next(3, 1400, background)?.kind, 'uncertain');
  assert.equal(next(4, 1660, background)?.kind, 'guess');
});

test('失焦重置、窗口变化、序号回滚、长时间停顿和坏帧均取消待确认状态', () => {
  for (const transition of [
    f => f.tracker.reset(),
    f => f.next(3, 1400, [], {...standard, x: 1}),
    f => f.next(3, 1400, [], {...standard, w: 1600}),
    f => f.next(1, 1400, []),
    f => f.next(3, 3400, []),
    f => f.next(3, 1400, null),
    f => f.next(-1, 1400, []),
    f => f.next(3, 1400, [], {...standard, w: 0})
  ]) {
    const f = fixture();
    f.confirm();
    f.click();
    transition(f);
    assert.equal(f.tracker.armed, false);
    assert.notEqual(f.next(4, 1500, [])?.kind, 'guess');
    assert.notEqual(f.next(5, 1790, [])?.kind, 'guess');
    assert.notEqual(f.next(6, 2000)?.kind, 'offer');
    assert.equal(f.next(7, 2200)?.kind, 'offer');
  }
});
