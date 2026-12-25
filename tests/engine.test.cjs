'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../app/data.js');
const data = globalThis.HEX_DATA;
const Engine = require('../app/engine.js');
const blue = ['亚索', '墨菲特', '阿狸', '金克丝', '璐璐'];
const red = ['蒙多医生', '蕾欧娜', '索拉卡', '烬', '布兰德'];
const within = n => Number.isFinite(n) && n >= 0 && n <= 100;
const fixture = {champions: [{
  id: 157, name: '亚索', stats: {all: [500, 1000], high: [600, 1000]},
  augments: {
    '大样本': {all: [5500, 10000], high: [210, 300]},
    '小样本': {all: [1, 1]},
    '坏数据': {all: [11, 10]},
    '空分段': {high: [0, 0], all: [0, 100]},
    '巨人杀手': {all: [520, 1000]},
    '重量级打击手': {all: [510, 1000]}
  }
}]};

test('按价值分分档，临界值归入较高档，0 分与未评级分开', () => {
  const points = [100, 65, 64.9, 55, 54.9, 45, 44.9, 35, 34.9, 0];
  assert.deepEqual(points.map(Engine.grade), ['S','S','A','A','B','B','C','C','D','D']);
  for (const invalid of [null, undefined, NaN, Infinity, -Infinity, '55'])
    assert.equal(Engine.grade(invalid), null);
});

test('基础分不含适配，最终分维持原先的未舍入换算；空样本、错版不评级', () => {
  const db = {champions: [...fixture.champions, {id: 36, name: '蒙多医生'}, {id: 89, name: '蕾欧娜'}]};
  const boosted = Engine.card(db, {hero: '亚索', red}, '巨人杀手');
  // 平滑值 2 × 1000 / 1300，先舍入平滑值再乘以 3 会误算为 54.5 分。
  assert.equal(boosted.baseScore, 54.6);
  assert.equal(boosted.baseGrade, 'B');
  assert.equal(boosted.score, 60.6);
  assert.equal(boosted.grade, 'A');
  for (const row of [
    Engine.card(fixture, {hero: '亚索'}, '坏数据'),
    Engine.card(fixture, {hero: '亚索', cardPatch: 'next'}, '大样本'),
    Engine.card(fixture, {hero: '亚索', unratedCards: ['大样本']}, '大样本')
  ]) {
    for (const field of ['score','baseScore','grade','baseGrade']) assert.equal(row[field], null);
  }
});

test('四张候选可有多个 S，移除高分项不提档；突进威胁可使本局评级下降', () => {
  const db = {champions: [
    {id: 157, name: '亚索', stats: {all: [500, 1000]}, augments: {
      '甲': {all: [600, 1000]}, '乙': {all: [620, 1000]},
      '丙': {all: [499, 1000]}, '玻璃大炮': {all: [525, 1000]}
    }},
    {id: 5, name: '赵信'}, {id: 84, name: '阿卡丽'}
  ]};
  const state = {hero: '亚索', red: ['赵信', '阿卡丽'], candidates: ['甲','乙','玻璃大炮','丙']};
  const {cards} = Engine.analyze(db, state);
  assert.deepEqual(cards.map(r => [r.name, r.grade]), [['乙','S'],['甲','S'],['玻璃大炮','B'],['丙','B']]);
  assert.equal(cards[2].baseGrade, 'A');
  assert.deepEqual(Engine.analyze(db, {...state, picked: ['甲','乙']}).cards, cards.slice(2));
});

test('以同分段英雄为基准，收缩和提分均不修改原始胜率', () => {
  const row = Engine.card(fixture, {hero: '亚索', band: 'high'}, '大样本');
  assert.equal(row.games, 300);
  assert.equal(row.rate, 70);
  assert.equal(row.baseRate, 60);
  assert.equal(row.delta, 10);
  assert.equal(row.value, 5);
  assert.equal(row.score, 65);
  const low = Engine.card(fixture, {hero: '亚索', band: 'high'}, '小样本');
  assert.equal(low.band, 'all');
  assert.equal(low.baseRate, 50);
  assert.match(low.reasons.join(), /使用全体.*小样本/);
  assert.ok(low.score < row.score);
  assert.equal(low.grade, 'B');
  assert.equal(low.baseGrade, low.grade);
  const zero = Engine.card(fixture, {hero: '亚索', band: 'high'}, '空分段');
  assert.equal(zero.rate, 0);
  assert.equal(zero.band, 'all');
});

test('候选保留无样本项、去重、过滤已选，不把无样本记为零胜率', () => {
  const state = {hero: '亚索', candidates: ['坏数据', '小样本', '不存在', '小样本', '大样本'], picked: ['小样本']};
  const {cards} = Engine.analyze(fixture, state);
  assert.deepEqual(cards.map(c => c.name), ['大样本', '坏数据', '不存在']);
  for (const c of cards.slice(1)) {
    assert.equal(c.score, null);
    assert.equal(c.rate, null);
    assert.equal(c.games, 0);
  }
  assert.equal(Engine.analyze(fixture, {hero: '亚索'}).cards.length, 3);
  assert.deepEqual(Engine.analyze(fixture, {hero: '未知英雄'}).cards, []);
});

test('已选强化、装备和对方阵容会相互影响推荐分，清空后恢复基准', () => {
  const fresh = {hero: '亚索'};
  const before = Engine.card(data, fresh, '巨人杀手');
  const after = Engine.card(data, {...fresh, red}, '巨人杀手');
  assert.equal(before.rate, after.rate);
  assert.ok(after.score > before.score);
  assert.match(after.reasons.join(), /多前排/);
  for (const change of [{items: ['心之钢']}, {picked: ['坦克引擎']}]) {
    const row = Engine.card(fixture, {...fresh, ...change}, '重量级打击手');
    assert.equal(row.adjustment, 2);
  }
  assert.deepEqual(Engine.card(data, fresh, '巨人杀手'), before);
});

test('所有英雄可生成分段选卡与单套核心装备，持有胜率按单件展示', () => {
  assert.ok(data.champions.length > 160);
  for (const h of data.champions) {
    assert.ok(Engine.profile(h).length, h.name);
    for (const band of ['all', 'low', 'mid', 'high']) {
      const {cards, gear} = Engine.analyze(data, {hero: h.name, band});
      assert.equal(cards.length, 3, h.name);
      assert.ok(cards.every(c => within(c.rate) && within(c.score) && c.games > 0));
      assert.ok(cards[0].score >= cards[1].score && cards[1].score >= cards[2].score);
      assert.equal(new Set(gear.map(g => g.name)).size, 3, h.name);
      for (const g of gear) {
        const original = h.items.find(item => item.name === g.name);
        assert.equal(g.games, original?.games || 0);
        assert.equal(g.rate, original ? Math.round(1000 * original.wins / original.games) / 10 : null);
      }
    }
  }
});

test('命中已有核心件，避免重复出装、转化前装备与同类穿透装备', () => {
  const state = {hero: '亚索', items: ['毁坏仪式'], picked: ['升级：无尽之刃']};
  const {gear} = Engine.analyze(data, state);
  assert.equal(gear[0].name, '无尽之刃');
  assert.ok(gear.some(g => /衔接已有/.test(g.reason)));
  assert.ok(gear.every(g => g.name !== '毁坏仪式'));
  const played = Engine.analyze(data, {hero: '卡萨丁', items: ['魔切', '炽天使之拥']});
  assert.equal(played.gear.some(g => ['魔宗', '大天使之杖'].includes(g.name)), false);
  const stacked = Engine.analyze(data, {hero: '金克丝', red, items: ['多米尼克领主的致意']});
  assert.equal(stacked.counters.some(g => g.name === '凡性的提醒'), false);
});

test('按敌方治疗、护甲和魔抗生成对策，空白对局不猜测', () => {
  const healing = Engine.analyze(data, {hero: '金克丝', red});
  assert.ok(healing.counters.some(g => g.name === '凡性的提醒'));
  const opposing = red.map(name => ({name, items: ['荆棘之甲', '自然之力']}));
  const response = Engine.analyze(data, {hero: '布兰德', red: opposing});
  assert.ok(response.counters.some(g => g.name === '虚空之杖'));
  assert.deepEqual(Engine.analyze(data, {hero: '亚索'}).counters, []);
  assert.deepEqual(Engine.analyze(data).gear, []);
});

test('双方互换阵容时估计互补，缺人或重复不输出胜率', () => {
  const {team} = Engine.analyze(data, {blue, red, band: 'high'});
  assert.equal(team.band, 'high');
  assert.ok(within(team.rate));
  assert.equal(team.rate + Engine.analyze(data, {blue: red, red: blue, band: 'high'}).team.rate, 100);
  assert.equal(Engine.analyze(data, {blue, red: red.slice(0, 4)}).team.rate, null);
  assert.equal(Engine.analyze(data, {blue, red: blue}).team.rate, null);
});

test('五人建议允许替换主英雄，去重、保留可用阵容，不更改用户的备选池', () => {
  const state = {blue: ['盖伦', '亚索', '赵信', '凯尔', '金克丝'], bench: ['盖伦', '菲奥娜', '阿利斯塔', '卡莎', '盲僧']};
  const before = structuredClone(state);
  const rows = Engine.draft(data, state);
  assert.equal(rows.length, 3);
  assert.equal(new Set(rows.map(r => r.names.join())).size, 3);
  assert.ok(rows.every(r => new Set(r.names).size === 5 && r.reason.includes('均胜率')));
  assert.equal(rows[0].names.includes('盖伦'), false);
  assert.deepEqual(state, before);
  assert.equal(Engine.draft(data, {blue}).length, 1);
  assert.deepEqual(Engine.draft(data, {blue: blue.slice(0, 4), bench: ['亚索', '未知']}), []);
});

test('十人评分保持原序，支持参团、承伤、输出经济比；缺字段不记零', () => {
  const team = blue.map(name => ({name, k: 3, d: 2, a: 5, damage: 1200, gold: 1000, taken: 900}));
  team[0].damage = 3200;
  const {players} = Engine.analyze(data, {blue: team, red});
  assert.deepEqual(players.map(p => p.name), [...blue, ...red]);
  assert.match(players[0].reason, /参团.*输出.*经济.*承伤/);
  assert.ok(players[0].efficiency > 1 && players[0].score > players[3].score);
  assert.ok(players.slice(5).every(p => p.score === null));
  delete team[3].damage;
  team[3].d = -1;
  const rerun = Engine.analyze(data, {blue: team});
  assert.equal(rerun.players[3].score, null);
  assert.doesNotMatch(rerun.players[0].reason, /输出|经济/);
  assert.equal(Engine.analyze(data, {blue: [{name: '亚索', k: 0, d: 0, a: 0}]}).players[0].score, null);
});
