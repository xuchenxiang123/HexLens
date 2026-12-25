'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
require('../app/data.js');
const data = globalThis.HEX_DATA;
const Engine = require('../app/engine.js');
const red = ['蒙多医生', '蕾欧娜', '索拉卡', '烬', '布兰德'];
const base = {hero: '亚索', red};
const recommendations = (preferences, extra) => Engine.equipment(data, {...base, ...extra, preferences});
const list = rows => rows.map(row => row.name);
const defaultPrefs = {style: 'balanced', priority: [], exclude: [], counters: true};

test('偏好输入去重、去空格、兼容转化装备，排除优先且不改变原始数组', () => {
  const source = {style: 'foo', priority: [null, ' 破败王者之刃 ', '', '破败王者之刃', '炽天使之拥'],
    exclude: ['大天使之杖', '大天使之杖'], counters: false};
  const snapshot = structuredClone(source);
  assert.deepEqual(Engine.preferences(source), {style: 'balanced', priority: ['破败王者之刃'],
    exclude: ['大天使之杖'], counters: false});
  assert.deepEqual(source, snapshot);
  assert.deepEqual(Engine.preferences(null), defaultPrefs);
  assert.deepEqual(Engine.preferences({style: 'unknown', priority: '破败王者之刃'}), defaultPrefs);
});

test('所有英雄的默认推荐与显式均衡设置一致，两入口不改变选卡、阵容和评分', () => {
  for (const champion of data.champions) {
    const state = {hero: champion.name, red};
    const result = Engine.analyze(data, state);
    const prefResult = Engine.equipment(data, {...state, preferences: defaultPrefs});
    assert.deepEqual(result.gear, prefResult.gear);
    assert.deepEqual(result.counters, prefResult.counters);
    assert.deepEqual(prefResult.skipped, []);
  }
  const noPref = Engine.analyze(data, base);
  const custom = Engine.analyze(data, {...base, preferences: {style: 'defense', priority: ['无尽之刃']}});
  for (const key of ['cards', 'team', 'players']) assert.deepEqual(custom[key], noPref[key]);
});

test('生存和输出风格优先匹配属性，所用胜率始终来自原始统计', () => {
  const defensive = recommendations({style: 'defense'}).gear[0];
  const offensive = recommendations({style: 'damage'}).gear[0];
  assert.match(defensive.reason, /生存偏好/);
  assert.match(offensive.reason, /输出偏好/);
  assert.notEqual(defensive.name, offensive.name);
  const hero = data.champions.find(h => h.id === 157);
  for (const row of [defensive, offensive]) {
    const original = hero.items.find(item => item.name === row.name);
    assert.equal(row.games, original.games);
    assert.equal(row.rate, Math.round(1000 * original.wins / original.games) / 10);
  }
});

test('收藏按顺序优先，升级强化优先于收藏，已购和相斥装备均会跳过', () => {
  const priority = ['破败王者之刃', '无尽之刃', '凡性的提醒', '多米尼克领主的致意'];
  const first = recommendations({priority, style: 'defense'});
  assert.deepEqual(list(first.gear), priority.slice(0, 3));
  assert.match(first.gear[0].reason, /个人优先/);
  assert.match(first.skipped[0].reason, /互斥/);
  const next = recommendations({priority}, {picked: ['升级：无尽之刃']});
  assert.equal(next.gear[0].name, '无尽之刃');
  assert.match(next.gear[0].reason, /升级/);
  const blocked = recommendations({priority}, {items: ['破败王者之刃', '界弓']});
  assert.deepEqual(list(blocked.skipped), ['破败王者之刃', '凡性的提醒', '多米尼克领主的致意']);
  assert.match(blocked.skipped[0].reason, /已购/);
  assert.match(blocked.skipped[1].reason, /已购装备互斥/);
  assert.equal(blocked.gear[0].name, '无尽之刃');
  const evolved = recommendations({priority: ['魔宗']}, {hero: '卡萨丁', items: ['魔切']});
  assert.match(evolved.skipped[0].reason, /已升级/);
});

test('不把错误输入、未收录、小样本成装强行提升，换英雄或重开不继承前次偏好', () => {
  const fixture = {champions: [{id: 1, name: '安妮', stats: {all: [500000, 1000000]}, items: [
    {name: '极低频', wins: 1, games: 1}, {name: '错误项', wins: 1010, games: 1000},
    {name: '常见项', wins: 400, games: 800}, {name: '护甲装', wins: 301, games: 600}
  ]}], itemTypes: {'护甲装': ['Armor']}};
  const state = {hero: '安妮', preferences: {style: 'defense', priority: ['极低频', '错误项', '虚构装备']}};
  const out = Engine.equipment(fixture, state);
  assert.deepEqual(list(out.gear), ['常见项', '护甲装']);
  assert.match(out.skipped[0].reason, /场次不足/);
  assert.match(out.skipped[1].reason, /缺少/);
  assert.deepEqual(Engine.equipment(fixture, {hero: '安妮'}).preferences, defaultPrefs);
  assert.deepEqual(Engine.equipment(fixture, {hero: '亚索'}).gear, []);
});

test('排除同时作用于升级、路线和对策，关闭对策不影响核心推荐', () => {
  const prefs = {priority: ['无尽之刃'], exclude: ['无尽之刃', '凡性的提醒', '毁坏仪式', '水银之靴']};
  const state = {items: ['破败王者之刃'], picked: ['升级：无尽之刃']};
  const enabled = recommendations(prefs, state);
  assert.ok(enabled.counters.length);
  assert.ok([...enabled.gear, ...enabled.counters].every(row => !prefs.exclude.includes(row.name)));
  const disabled = recommendations({...prefs, counters: false}, state);
  assert.deepEqual(disabled.gear, enabled.gear);
  assert.deepEqual(disabled.counters, []);
  const {gear, counters} = Engine.analyze(data, {...base, ...state, preferences: prefs});
  assert.deepEqual(gear, enabled.gear);
  assert.deepEqual(counters, enabled.counters);
});

test('所有英雄均可导出可序列化的单页 JSON，装备编号字符串，跨区块去重，无玩家数据', () => {
  for (const hero of data.champions) {
    const state = {hero: hero.name, red, preferences: {priority: ['破败王者之刃'], exclude: ['凡性的提醒']}};
    const itemSet = JSON.parse(JSON.stringify(Engine.itemSet(data, state)));
    assert.deepEqual(Object.keys(itemSet).sort(), ['associatedChampions', 'associatedMaps', 'blocks', 'title']);
    assert.deepEqual(itemSet.associatedChampions, [hero.id]);
    assert.deepEqual(itemSet.associatedMaps, [12]);
    const items = itemSet.blocks.flatMap(block => block.items);
    assert.ok(items.length > 0);
    assert.ok(items.every(x => x.count === 1 && typeof x.id === 'string' && /^[1-9]\d*$/.test(x.id)));
    assert.equal(new Set(items.map(it => it.id)).size, items.length);
    assert.ok(!items.some(it => it.id === '3033'));
  }
  const noCounters = Engine.itemSet(data, {...base, preferences: {counters: false}});
  assert.equal(noCounters.blocks.length, 1);
});

test('英雄、装备清单或装备编号无效时明确报错，禁止悄悄省略', () => {
  assert.throws(() => Engine.itemSet(data), /有效英雄/);
  const one = {id: 157, name: '亚索', items: [{name: '示例装备', games: 100, wins: 50}]};
  const simple = {champions: [one]};
  assert.throws(() => Engine.itemSet(simple, {hero: '亚索'}), /缺少装备编号/);
  assert.throws(() => Engine.itemSet(simple, {hero: '亚索', preferences: {exclude: ['示例装备']}}), /暂无可导出装备/);
  const other = id => ({id, items: [{name: '示例装备', id}]});
  assert.throws(() => Engine.itemSet({champions: [one, other(1), other(2)]}, {hero: '亚索'}), /编号存在冲突/);
});
