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

test('内瑟斯的法力、急速散件只影响相关牌，互补强化替代散件加分，不重复计算', () => {
  const hero = '内瑟斯', candidates = ['舞会女王','无限循环往复','史上最大雪球','大法师'];
  const items = ['遗失的章节','鞋子','增幅典籍'];
  const cards = (items, picked=[]) => Object.fromEntries(
    Engine.analyze(data, {hero,candidates,items,picked}).cards.map(c => [c.name,c]));
  const empty = cards([]), partial = cards(items), boosted = cards(items,['炼狱导管']);
  assert.deepEqual(cards(['鞋子','巫术合剂']),empty);
  for (const name of ['舞会女王','史上最大雪球']) {
    assert.deepEqual(partial[name],empty[name]);
    assert.deepEqual(boosted[name],empty[name]);
  }
  const baseline = empty.无限循环往复;
  assert.deepEqual([baseline.score,partial.无限循环往复.score,boosted.无限循环往复.score],[62.1,63.6,65.1]);
  assert.equal(boosted.无限循环往复.grade,'S');
  assert.equal(boosted.无限循环往复.rate,baseline.rate);
  assert.equal(boosted.无限循环往复.baseScore,baseline.score);
  assert.equal(partial.大法师.adjustment,0.5);
  assert.equal(cards(['增幅典籍']).无限循环往复.adjustment,0);
  assert.deepEqual(cards(['遗失的章节']).无限循环往复,partial.无限循环往复);
  assert.deepEqual(cards([],['炼狱导管']).无限循环往复,boosted.无限循环往复);
  assert.deepEqual(cards(['黯炎火炬'],['炼狱导管']).无限循环往复,boosted.无限循环往复);
  assert.match(partial.无限循环往复.reasons.at(-1),/已有法力与急速散件/);
  assert.equal(cards(items,['无限循环往复']).无限循环往复,undefined);
  assert.equal(Engine.card(data,{hero,items,picked:['循环往复']},'魔法飞弹').score,null);
  assert.deepEqual(cards([]),empty);
});

test('阿卡丽的发电机按法强散件计算，升级强化优先推荐风暴狂涌，买成装后不再推荐或重复加分', () => {
  const hero = '阿卡丽', upgrade = '升级：风暴狂涌', name = '超凡邪恶';
  const part = require('../mcp/catalog.json').items[3145];
  assert.equal(part, '海克斯科技发电机');
  const run = (items, picked = []) => Engine.analyze(data, {hero, items, picked, candidates: [name,upgrade]});
  const base = run([]).cards.find(c => c.name === name);
  const partial = run([part]).cards.find(c => c.name === name);
  assert.equal(partial.adjustment, 0.5);
  assert.equal(partial.reasons.at(-1), '已有法强散件 +0.5');
  const chosen = run([part], [upgrade]);
  assert.deepEqual(chosen.cards.map(c => c.name), [name]);
  assert.deepEqual([base.score,partial.score,chosen.cards[0].score], [49.5,51,52.5]);
  assert.equal(chosen.gear[0].name, '风暴狂涌');
  assert.match(chosen.gear[0].reason, /匹配升级：风暴狂涌/);
  const finished = run(['风暴狂涌'], [upgrade]);
  assert.ok(finished.gear.length && !finished.gear.some(g => g.name === '风暴狂涌'));
  assert.deepEqual(finished.cards, chosen.cards);
  assert.deepEqual(finished.cards[0], run(['风暴狂涌']).cards.find(c => c.name === name));
  assert.equal(finished.cards[0].rate, base.rate);
});

test('同一搭配由强化或成装触发一次，理由与局内解释接口一致', () => {
  for (const [hero, name, pick, item, amount] of [
    ['内瑟斯','重量级打击手','坦克引擎','振奋盔甲',2],
    ['内瑟斯','蓝色屏障','溢流','冰霜之心',1],
    ['索拉卡','天音爆','急救用具','月石再生器',1],
    ['安妮','终极刷新','终极循环往复','残疫',1],
    ['格雷福斯','珠光护手','会心防御','凡性的提醒',1.5],
    ['金克丝','灵巧','缩小射线','卢安娜的飓风',1.5],
    ['维克托','大法师','超强大脑','黯炎火炬',1]
  ]) {
    const base = Engine.card(data,{hero},name);
    for (const state of [{picked:[pick]},{items:[item]},{picked:[pick],items:[item]}]) {
      const input = {hero,...state};
      const row = Engine.card(data,input,name);
      assert.equal(row.adjustment,base.adjustment+amount,name);
      assert.equal(row.rate,base.rate);
      assert.equal(row.games,base.games);
      assert.deepEqual(Engine.cardContext(data,input,name),[row.reasons.at(-1).split(' ')[0]]);
      assert.match(row.reasons.at(-1),/^已有/);
    }
  }
  const stacked = Engine.card(data,{hero:'亚索',items:['无尽之刃'],picked:['关键暴击']},'升级：无尽之刃');
  assert.equal(stacked.adjustment,2.5);
  assert.equal(Engine.card(data,{hero:'格雷福斯',picked:['假灵巧','双刀流！']},'台风').adjustment,0);
});

test('锤石的装甲冲击只响应护甲，成装覆盖散件，生命路线双向均不加分', () => {
  const hero = '锤石', name = '装甲冲击';
  const card = (items, picked = []) => Engine.card(data, {hero, items, picked}, name);
  const base = card([]);
  assert.equal(base.score, 66.5);
  assert.deepEqual(card(['心之钢', '狂徒铠甲', '铁板靴'], ['坦克引擎']), base);
  assert.deepEqual(Engine.card(data, {hero, picked: [name]}, '坦克引擎'),
    Engine.card(data, {hero}, '坦克引擎'));
  const part = card(['冰川圆盾']);
  assert.deepEqual([part.adjustment, part.score, part.reasons.at(-1)], [0.5, 68, '已有护甲散件 +0.5']);
  const armor = card(['冰霜之心']);
  assert.deepEqual([armor.adjustment, armor.score, armor.reasons.at(-1)], [1, 69.5, '已有护甲装备 +1']);
  assert.deepEqual([armor.baseScore, armor.rate, armor.games], [base.score, base.rate, base.games]);
  assert.deepEqual(card(['荆棘之甲']), armor);
  assert.deepEqual(card(['冰川圆盾', '荆棘之甲', '冰霜之心'], ['坦克引擎']), armor);
  assert.deepEqual(Engine.cardContext(data, {hero, items: ['冰霜之心']}, name), ['已有护甲装备']);
});

test('已选装甲冲击只为护甲装备解释适配，不把纯生命装备标为协同', () => {
  const hero = '锤石', picked = ['装甲冲击'];
  const {gear} = Engine.equipment(data, {hero, picked});
  assert.match(gear.find(g => g.name === '无终恨意').reason, /护甲配合装甲冲击/);
  for (const name of ['心之钢', '狂徒铠甲'])
    assert.doesNotMatch(gear.find(g => g.name === name).reason, /装甲冲击/);
  const bought = Engine.equipment(data, {hero, picked, items: ['无终恨意']}).gear;
  assert.ok(!bought.some(g => g.name === '无终恨意'));
  assert.ok(bought.some(g => data.itemTypes[g.name].includes('Armor') && /护甲配合装甲冲击/.test(g.reason)));
});

test('散件与已选可以独立改变内瑟斯的核心路线，整件优先，卖出和撤销后恢复', () => {
  const hero = '内瑟斯', items = ['遗失的章节','鞋子','增幅典籍'], picked = ['无限循环往复'];
  const plan = state => Engine.equipment(data,{hero,...state}).gear;
  const base = plan({});
  assert.equal(base[0].name,'三相之力');
  for (const state of [{items},{picked},{items,picked}]) {
    const row = plan(state)[0];
    assert.equal(row.name,'黯炎火炬');
    if (state.items) assert.match(row.reason,/属性契合遗失的章节/);
    if (state.picked) assert.match(row.reason,/配合无限循环往复/);
  }
  assert.equal(plan({items:[...items,'三相之力']})[0].name,'冰霜之心');
  assert.deepEqual(plan({items:[],picked:[]}),base);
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
