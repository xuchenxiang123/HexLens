'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
require('../app/data.js')
const engine = require('../app/engine.js')
require('../app/session.js')
const { HEX_DATA: db, Match } = globalThis
const analyze = state => engine.analyze(db, state)

// 本机接口的匿名帧，额外加入模拟身份字段，验证意外多出的字段也不会被复制。
function frame(time = 120) {
  const demo = Match.demo()
  const team = rows => rows.map((p, i) => ({
    ...p, en: Match.getHero(p.name).en,
    riotId: 'test-private#' + i, summonerName: 'test-private-name',
    items: [], itemIds: []
  }))
  const blue = team(demo.blue)
  Object.assign(blue[0], {
    name: 'test-private-name', items: ['Infinity Edge', '未知 test-private', '无尽之刃'],
    itemIds: [3031, 999999, 3031]
  })
  return { time, mode: 'ARAM', blue, red: team(demo.red), activePlayer: 'test-private' }
}

function ongoing() {
  const state = Match.live(frame(), Match.blank('high'))
  state.candidates = ['巨人杀手', '秘术冲拳']
  Match.pick(state, '秘术冲拳', analyze(state))
  state.candidates = ['泰坦的坚决']
  state.bench = ['奥恩']
  return state
}

test('空局与示例局分别初始化，各队阵位和备选记录相互独立', () => {
  const empty = Match.blank('low')
  assert.equal(empty.band, 'low')
  assert.equal(new Set([...empty.blue, ...empty.red]).size, 10)
  assert.equal(analyze(empty).team.rate, null)
  const demo = Match.demo()
  assert.equal(demo.source, '示例局')
  assert.equal(demo.hero, demo.blue[0].name)
  const names = [...demo.blue, ...demo.red].map(p => p.name)
  assert.equal(new Set(names).size, 10)
  assert.ok(names.every(n => Match.getHero(n)))
  assert.ok([...demo.candidates, ...demo.picked].every(n => Match.cards.includes(n)))
  const result = analyze(demo)
  assert.equal(result.players.length, 10)
  assert.ok(result.players.every(p => Number.isFinite(p.score)))
  assert.ok(result.team.rate > 0 && result.team.rate < 100)
  assert.deepEqual(new Set(result.cards.map(c => c.name)), new Set(demo.candidates))
  demo.blue[0].name = ''
  demo.picked.length = 0
  assert.equal(Match.demo().blue[0].name, '亚索')
  assert.ok(Match.demo().picked.length)
})

test('按英雄 ID、英文代号、称号与中文全角输入匹配同一英雄', () => {
  for (const value of [157, 'Ｙａｓｕｏ', '疾风剑豪', '亚 索']) {
    assert.equal(Match.getHero(value)?.name, '亚索')
  }
  assert.equal(Match.getHero('test-private-name'), undefined)
})

test('本机读取按英文还原英雄、按 ID 还原装备，未知装备及身份字段被过滤', () => {
  const data = frame()
  data.red[2].en = ''
  data.red[2].items = ['振奋盔甲']
  data.red[2].itemIds = [999999]
  const state = Match.live(data, Match.demo())
  assert.equal(state.source, '本机对局')
  assert.equal(state.hero, '亚索')
  assert.deepEqual(state.items, ['无尽之刃'])
  assert.deepEqual(state.red[2].items, ['振奋盔甲'])
  assert.deepEqual(state.picked, [])
  assert.deepEqual(state.bench, [])
  assert.deepEqual(state.candidates, [])
  assert.doesNotMatch(JSON.stringify(state), /test-private|riotId|summonerName|activePlayer|itemIds|Infinity Edge/)
  const unknown = frame()
  unknown.red[3].en = unknown.red[3].name = 'test-private-name'
  const before = structuredClone(state)
  assert.throws(() => Match.live(unknown, state), /未识别/)
  assert.deepEqual(state, before)
})

test('同局计时相同或增加时保留强化，队友排序变化仍更新装备和分数', () => {
  const state = ongoing()
  for (const now of [state.time, state.time + 10]) {
    const data = frame(now)
    data.blue.splice(1, 2, data.blue[2], data.blue[1])
    data.red.reverse()
    Object.assign(data.blue[0], { k: 12, items: ['BORK'], itemIds: [3153] })
    const next = Match.live(data, state)
    assert.equal(next.blue[0].k, 12)
    assert.equal(next.time, now)
    assert.equal(next.blue[1].name, '阿狸')
    assert.deepEqual(next.items, ['破败王者之刃'])
    assert.deepEqual(next.picked, ['秘术冲拳'])
    assert.deepEqual(next.candidates, ['泰坦的坚决'])
    assert.deepEqual(next.rounds, state.rounds)
    assert.equal(next.band, 'high')
  }
})

test('识别升级后的装备与鞋子，避免将基础装备重复列为备选', () => {
  for (const [id, name, base] of [
    [3040, '炽天使之拥', '大天使之杖'],
    [3042, '魔切', '魔宗'],
    [3121, '末日寒冬', '凛冬之临']
  ]) {
    const data = frame()
    Object.assign(data.blue[0], { en: 'Ryze', items: ['unknown', 'boots'], itemIds: [id, 3047] })
    const current = Match.live(data, Match.blank())
    assert.deepEqual(current.items, [name, '铁板靴'])
    assert.ok(!analyze(current).gear.some(g => g.name === base))
  }
})

test('时间回退、模式切换、当前英雄更换、阵容变化均开始新局，仅继承分段设置', () => {
  const state = ongoing()
  for (const change of [
    f => { f.time = 1 },
    f => { f.mode = 'ARAM_MAYHEM' },
    f => { [f.blue[0], f.blue[1]] = [f.blue[1], f.blue[0]] },
    f => { f.blue[4].en = 'Lux' },
    f => { f.red[1].en = 'Lux' }
  ]) {
    const data = frame(180)
    change(data)
    const fresh = Match.live(data, state)
    assert.equal(fresh.hero, Match.getHero(data.blue[0].en).name)
    assert.equal(fresh.band, state.band)
    for (const field of ['rounds', 'picked', 'candidates', 'bench']) assert.deepEqual(fresh[field], [])
    assert.equal(state.rounds.length, 1)
  }
})

test('换队友保留个人选择，换本人清空个人装备与选卡，重复或未知英雄不改变状态', () => {
  const state = Match.demo()
  Match.pick(state, '秘术冲拳', analyze(state))
  const before = structuredClone(state)
  assert.throws(() => Match.choose(state, 'red', 2, '亚索'), /已在场上/)
  assert.throws(() => Match.choose(state, 'red', 2, 'Yasuo'), /已在场上/)
  assert.throws(() => Match.choose(state, 'blue', 0, '不存在的英雄'), /未识别/)
  Match.choose(state, 'blue', 0, state.hero)
  Match.choose(state, 'blue', 0, '疾风剑豪')
  assert.deepEqual(state, before)
  Match.choose(state, 'blue', 1, '奥恩')
  assert.equal(state.blue[1].name, '奥恩')
  assert.equal(state.blue[1].k, undefined)
  assert.ok(!state.bench.includes('奥恩'))
  for (const field of ['items', 'picked', 'rounds']) assert.deepEqual(state[field], before[field])
  state.candidates = ['泰坦的坚决']
  Match.choose(state, 'blue', 0, '凯尔')
  assert.equal(state.hero, '凯尔')
  assert.equal(state.blue[0].name, state.hero)
  assert.deepEqual(state.bench, [])
  for (const field of ['items', 'picked', 'candidates', 'rounds']) assert.deepEqual(state[field], [])
})

test('记录选卡时复制当轮分段与候选评分，无候选时不把统计参考写作实战选项', () => {
  const state = Match.demo()
  state.band = 'mid'
  const result = analyze(state)
  const candidates = [...state.candidates]
  const expected = result.cards.map(({ name, score, rate, baseScore, baseGrade, grade, games, band, reasons }) =>
    ({ name, score, rate, baseScore, baseGrade, grade, games, band, reasons: [...reasons] }))
  const original = state.candidates
  result.cards[0].internal = 'test-private'
  Match.pick(state, '秘术冲拳', result)
  original.reverse()
  result.cards[0].score = -1
  result.cards[0].reasons.length = 0
  state.band = 'all'
  assert.deepEqual(state.rounds, [{ name: '秘术冲拳', band: 'mid', version: db.version, candidates, options: expected }])
  assert.deepEqual(state.candidates, [])
  Match.pick(state, '巨人杀手', analyze(state))
  assert.deepEqual(state.rounds[1].options, [])
  assert.deepEqual(state.picked, ['灵巧', '秘术冲拳', '巨人杀手'])
  for (const name of ['秘术冲拳', '不存在的卡']) {
    assert.throws(() => Match.pick(state, name, analyze(state)), /已选|无效/)
  }
  for (const name of ['泰坦的坚决', '回归基本功']) Match.pick(state, name, analyze(state))
  const before = structuredClone(state)
  assert.throws(() => Match.pick(state, '科学狂人', analyze(state)), /五个/)
  assert.deepEqual(state, before)
})

test('手动选择撤销恢复原卡位，连续补录可逐轮恢复，不回退之后的分段切换', () => {
  const state = Match.demo()
  state.candidates.push('回归基本功')
  const before = structuredClone(state)
  Match.pick(state, '巨人杀手', analyze(state))
  const restored = JSON.parse(JSON.stringify(state))
  Match.pick(restored, '秘术冲拳', analyze(restored))
  assert.ok(Match.canUndoPick(restored))
  assert.ok(Match.undoPick(restored))
  assert.deepEqual(restored, state)
  restored.band = 'high'
  assert.ok(Match.undoPick(restored))
  assert.deepEqual(restored, {...before, band: 'high'})
  assert.equal(Match.undoPick(restored), false)
})

test('手动撤销不覆盖后填候选、已修改的选择、旧版记录或识别推断', () => {
  const state = Match.demo()
  Match.pick(state, '巨人杀手', analyze(state))
  for (const edit of [
    s => { s.candidates = ['秘术冲拳'] },
    s => { s.picked.push('泰坦的坚决') },
    s => { s.picked.unshift('泰坦的坚决') },
    s => { delete s.rounds[0].candidates },
    s => { s.rounds[0].inferred = true },
    s => { s.rounds[0].inferred = false }
  ]) {
    const current = structuredClone(state)
    edit(current)
    const before = structuredClone(current)
    assert.equal(Match.canUndoPick(current), false)
    assert.equal(Match.undoPick(current), false)
    assert.deepEqual(current, before)
  }
})

test('发送快照仅列出公开对局信息和分析，不复制账号、历史、模型设置与密钥', () => {
  const state = ongoing()
  state.apiKey = 'test-secret'
  state.history = [{ prompt: 'test-private-history' }]
  state.models = { selected: 'test-private-model' }
  state.blue[1].summonerName = 'test-private-name'
  state.red[3].riotId = 'test-private#1'
  state.rounds[0].internal = 'test-private-notes'
  const result = analyze(state)
  result.cards[0].unexpected = 'test-private-debug'
  result.players[0].id = 'test-private-id'
  const text = Match.snapshot(state, result)
  assert.doesNotMatch(text, /test-private|test-secret|apiKey|summonerName|riotId|history|prompt|models/)
  const payload = JSON.parse(text)
  assert.equal(payload.数据版本, db.version)
  assert.equal(payload.当前英雄, state.hero)
  assert.equal(payload.我方.length, 5)
  assert.equal(payload.对手.length, 5)
  assert.equal(payload.本局表现参考.length, 10)
  assert.deepEqual(payload.已选强化, state.picked)
  assert.deepEqual(payload.自选候选卡.map(row => row.名称), state.candidates)
  assert.ok(payload.备选装备.length <= 5)
  assert.ok(text.length < 16000)
  state.candidates = []
  const auto = JSON.parse(Match.snapshot(state, analyze(state)))
  assert.equal(auto.自选候选卡, undefined)
  assert.ok(auto['统计推荐示例，不代表已出现'].length > 0)
})
test('近期 KDA 独立手动计分，跨局清除，模型看不到个人历史', () => {
  const s=ongoing()
  s.blue[0].recent=Match.recentData('12/4/9\n9 3 9')
  assert.equal(s.blue[0].recent.length,2)
  assert.ok(Match.recentScore(s.blue[0]).score>50)
  assert.equal(Match.recentScore(s.red[0]).score,null)
  const before=Match.snapshot(s,analyze(s))
  const fresh=Match.live(frame(200),s)
  assert.deepEqual(fresh.blue[0].recent,s.blue[0].recent)
  assert.equal(Match.live(frame(0),s).blue[0].recent,undefined)
  s.blue[0].recent=[]
  assert.equal(Match.snapshot(s,analyze(s)),before)
  for(const text of ['name#001','2/4/-3','5/8','1/2/3\n'.repeat(51)])assert.throws(()=>Match.recentData(text))
})
