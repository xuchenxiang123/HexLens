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
  // 此匿名帧用于强化候选和选卡复盘，使用常规海斗模式。
  return { time, mode: 'KIWI', blue, red: team(demo.red), activePlayer: 'test-private' }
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

test('KIWI 单人局可直接推荐塞拉斯的强化，空位不编造战绩，同局同步保留选卡', () => {
  const { decodeLive } = require('../app/game.cjs')
  const player = {
    team: 'ORDER', riotId: 'test-private#1', championName: '解脱者',
    rawChampionName: 'game_character_displayname_Sylas',
    scores: { kills: 0, deaths: 0, assists: 0, creepScore: 0 }, items: []
  }
  const raw = {
    activePlayer: { riotId: player.riotId }, allPlayers: [player],
    gameData: { gameTime: 0, gameMode: 'KIWI' }
  }
  const state = Match.live(decodeLive(raw), Match.demo())
  assert.equal(state.hero, '塞拉斯')
  assert.equal(state.blue[0].name, state.hero)
  assert.equal(state.blue.length, 5)
  assert.equal(state.red.length, 5)
  const empty = [...state.blue.slice(1), ...state.red]
  assert.equal(new Set(empty).size, 9)
  for (const slot of empty) assert.deepEqual(slot, { name: '' })
  assert.deepEqual(state.picked, [])
  assert.deepEqual(state.candidates, [])
  assert.ok(analyze(state).cards.length > 0)
  state.candidates = ['无限循环往复', '吃过路兵', '大法师']
  const result = analyze(state)
  assert.equal(result.team.rate, null)
  assert.deepEqual(new Set(result.cards.map(c => c.name)), new Set(state.candidates))
  assert.ok(result.cards.every(c => Number.isFinite(c.score) && c.grade))
  Match.pick(state, '大法师', result)
  raw.gameData.gameTime = 12
  player.scores.creepScore = 2
  const next = Match.live(decodeLive(raw), state)
  assert.equal(next.blue[0].cs, 2)
  assert.equal(next.rounds, state.rounds)
  assert.deepEqual(next.picked, ['大法师'])
  raw.allPlayers.push({ ...player, team: 'CHAOS', riotId: 'test-private#2',
    championName: '亚索', rawChampionName: 'game_character_displayname_Yasuo' })
  const changed = Match.live(decodeLive(raw), next)
  assert.equal(changed.red[0].name, '亚索')
  assert.deepEqual(changed.picked, [])
  assert.doesNotMatch(JSON.stringify(changed), /test-private|riotId/)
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

test('内瑟斯从计分板补回首轮，保留原牌面，结合最新散件给后续强化重评', () => {
  const data = { time: 30, mode: 'KIWI', blue: [{ en: 'Nasus', items: [], itemIds: [] }], red: [] }
  let state = Match.live(data, Match.blank())
  state.candidates = ['舞会女王', '无限循环往复', '史上最大雪球']
  const offer = Match.captureOffer(state, analyze(state))
  const originalScore = offer.cards[1].score
  state.candidates = []
  const score = () => engine.card(db, state, '炼狱导管').score
  const base = score()
  Object.assign(data.blue[0], { items: ['遗失的章节', '鞋子', '增幅典籍'], itemIds: [3802, 1001, 1052] })
  state = Match.live({ ...data, time: 150 }, state)
  const gearOnly = score()
  assert.ok(gearOnly > base)
  assert.deepEqual(Match.mergeOwned(state, ['无限循环往复'], offer), ['无限循环往复'])
  assert.deepEqual(state.picked, ['无限循环往复'])
  const round = state.rounds[0]
  assert.deepEqual(round.candidates, offer.candidates)
  assert.deepEqual(round.options.map(c => c.name), offer.candidates)
  offer.cards[1].score = 0
  assert.equal(round.options[1].score, originalScore)
  assert.equal(round.board, true)
  assert.equal(Match.canUndoPick(state), false)
  const updated = score()
  assert.ok(updated > gearOnly)
  state = Match.live({ ...data, time: 155 }, state)
  assert.equal(score(), updated)
  assert.deepEqual(Match.mergeOwned(state, ['无限循环往复', '无限循环往复']), [])
  assert.equal(state.rounds.length, 1)
  const snapshot = JSON.parse(Match.snapshot(state, analyze(state)))
  assert.equal(snapshot.选卡复盘[0].状态, '计分板识别')
  assert.deepEqual(snapshot.已选强化, state.picked)
  assert.deepEqual(snapshot.我的装备, data.blue[0].items)
  Match.removePick(state, '无限循环往复')
  assert.equal(score(), gearOnly)
  assert.deepEqual(state.rounds, [])
  state = Match.live({ ...data, time: 160 }, state)
  assert.deepEqual(Match.mergeOwned(state, ['无限循环往复']), [])
  assert.deepEqual(state.picked, [])
  state = Match.live({ ...data, time: 2 }, state)
  assert.deepEqual(Match.mergeOwned(state, ['无限循环往复']), ['无限循环往复'])
  assert.deepEqual(state.rounds[0].options, [])
})

test('阿卡丽共用图标只凭近期同轮完整候选消歧，持有风暴狂涌不能证明已选升级',()=>{
  const data={time:30,mode:'KIWI',blue:[{en:'Akali',items:['Alternator','Boots','Tome'],itemIds:[3145,1001,1052]}],red:[]}
  const s=Match.live(data,Match.blank())
  assert.deepEqual(s.items,['海克斯科技发电机','鞋子','增幅典籍'])
  const names=['贪欲束缚','升级：风暴狂涌']
  const choices=(offer,slots=[names,[],[]])=>Match.sharedChoices(s,slots,offer)
  s.candidates=['巨人杀手',names[1],'灵巧']
  const offer={...Match.captureOffer(s,analyze(s)),round:'',band:s.band,show:s.showId}
  s.candidates=[]
  assert.equal(choices(offer)[0].match,names[1])
  s.items=['风暴狂涌']
  assert.equal(choices(null)[0].match,null)
  assert.equal(choices({...offer,time:4})[0].match,null)
  assert.equal(choices({...offer,round:'灵巧'})[0].match,null)
  assert.equal(choices(offer,[[],names])[0].match,null)
  assert.equal(choices(offer,[names,['巨人杀手']])[0].match,null)
  s.candidates=[...names,'灵巧']
  const conflict={...offer,...Match.captureOffer(s,analyze(s))}
  assert.equal(choices(conflict)[0].match,null)
  s.candidates=[]
  Match.mergeOwned(s,[names[1]],offer)
  assert.deepEqual(choices(offer),[])
  Match.removePick(s,names[1])
  assert.deepEqual(choices(offer),[])
  assert.deepEqual(choices(offer,[['not-in-dictionary','灵巧']]),[])
})

test('计分板只追加可信的独立卡名，升级同名点击推断，不替换手动记录或新一轮卡位', () => {
  const s = ongoing()
  const original = structuredClone(s.rounds[0])
  Match.pick(s, '泰坦的坚决', analyze(s))
  s.rounds[1].inferred = true
  const previous = structuredClone(s.rounds[1].options)
  s.candidates = ['双刀流', '台风', '大力']
  assert.deepEqual(Match.mergeOwned(s, ['秘术冲拳', '泰坦的坚决', '灵巧', '灵巧', 'test-private']), ['泰坦的坚决', '灵巧'])
  assert.deepEqual(s.rounds[0], original)
  assert.equal(s.rounds[1].inferred, false)
  assert.equal(s.rounds[1].board, true)
  assert.deepEqual(s.rounds[1].options, previous)
  assert.deepEqual(s.rounds[2].options, [])
  assert.deepEqual(s.candidates, ['双刀流', '台风', '大力'])
  assert.deepEqual(s.picked, ['秘术冲拳', '泰坦的坚决', '灵巧'])
  assert.deepEqual(Match.mergeOwned(s, ['灵巧']), [])
  assert.deepEqual(Match.mergeOwned(s, ['双刀流', '台风', '大力']), ['双刀流', '台风'])
  assert.equal(s.picked.length, 5)
  assert.deepEqual(s.candidates, ['大力'])
  assert.doesNotMatch(JSON.stringify(s), /test-private/)
})

test('回读不接受离线局、词库外或超长输入，不把有歧义的牌面绑定到任意一轮', () => {
  const s = Match.live(frame(), Match.blank())
  s.cardPool = ['巨人杀手', '灵巧', '台风']
  assert.deepEqual(Match.mergeOwned(Match.demo(), ['台风']), [])
  for (const invalid of [null, '台风', ['大力'], [null, 1, '', '__proto__'], Array(6).fill('台风')])
    assert.deepEqual(Match.mergeOwned(s, invalid), [])
  s.candidates = [...s.cardPool]
  const offer = Match.captureOffer(s, analyze(s))
  s.candidates = []
  assert.deepEqual(Match.mergeOwned(s, ['灵巧', '台风'], offer), ['灵巧', '台风'])
  assert.ok(s.rounds.every(r => !r.options.length && !r.candidates.length))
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
  // 匿名推荐快照必须使用支持该统计包的常规海克斯对局。
  state.mode = 'KIWI'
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
  state.mode = 'ARAM'
  const ordinary = JSON.parse(Match.snapshot(state, analyze(state)))
  assert.deepEqual(ordinary['统计推荐示例，不代表已出现'], [])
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

test('完整候选按卡位冻结三选一和四选一，拒绝参考榜、重复卡、缺列和不匹配的结果', () => {
  for (const size of [3, 4]) {
    const s = Match.demo()
    if (size === 4) s.candidates.push('回归基本功')
    const result = analyze(s)
    const names = [...s.candidates]
    const ordered = structuredClone(names.map(n => result.cards.find(c => c.name === n)))
    result.cards[0].internal = 'test-private'
    const saved = Match.captureOffer(s, result)
    s.candidates.reverse()
    s.time++
    result.cards[0].score = -1
    result.cards[0].reasons.push('变动')
    assert.deepEqual(saved, { candidates: names, cards: ordered, time: 694 })
    assert.equal(Match.captureOffer(s, { cards: result.cards.slice(1) }), null)
    s.candidates[0] = s.candidates[1]
    assert.equal(Match.captureOffer(s, result), null)
    s.candidates[0] = ''
    assert.equal(Match.captureOffer(s, result), null)
  }
  const s = Match.demo()
  for (const size of [2, 1, 0]) {
    s.candidates.length = size
    assert.equal(Match.captureOffer(s, analyze(s)), null)
  }
})

test('模型区分当前候选与最后完整候选，隐藏残缺卡面和统计榜，保留原计时和当时评分', () => {
  const s = Match.demo(), result = analyze(s)
  const recent = Match.captureOffer(s, result)
  recent.cards[0].internal = 'test-private'
  recent.riotId = 'test-private'
  const current = JSON.parse(Match.snapshot(s, result, { focus: 'cards', recent }))
  assert.deepEqual(current.自选候选卡.map(c => c.名称), s.candidates)
  assert.equal(current['最近完整候选（非当前）'], undefined)
  assert.equal(current.分析主题, '选卡')
  s.time += 5
  s.candidates = []
  Match.choose(s, 'red', 1, '伊泽瑞尔')
  const text = Match.snapshot(s, analyze(s), { focus: 'cards', recent })
  assert.doesNotMatch(text, /test-private|riotId|统计推荐示例|自选候选卡/)
  const payload = JSON.parse(text), previous = payload['最近完整候选（非当前）']
  assert.equal(payload.对局秒数, 699)
  assert.equal(previous.对局秒数, 694)
  assert.deepEqual(previous.候选.map(c => c.名称), recent.candidates)
  assert.equal(previous.候选[2].参考分, recent.cards[2].score)
  assert.equal(previous.候选[2].评级, 'A')
  s.candidates = ['回归基本功', '科学狂人']
  for (const context of [{ partial: true }, { focus: 'cards' }, { partial: true, recent }]) {
    const partial = Match.snapshot(s, analyze(s), context)
    assert.doesNotMatch(partial, /回归基本功|科学狂人|统计推荐示例|自选候选卡/)
    assert.match(JSON.parse(partial).当前候选状态, /不完整/)
  }
  s.candidates = []
  const noOffer = Match.snapshot(s, analyze(s), { focus: 'cards', recent: { candidates: [], cards: result.cards } })
  assert.doesNotMatch(noOffer, /统计推荐示例|自选候选卡|最近完整候选/)
})

test('选卡快照按记录区分手动、待核对和已核对，旧轮次不猜测卡位或补算理由', () => {
  const s = Match.demo()
  const original = [...s.candidates]
  Match.pick(s, '巨人杀手', analyze(s))
  const round = s.rounds[0]
  round.inferred = true
  round.options[0].summonerName = 'test-private'
  Match.choose(s, 'red', 1, '伊泽瑞尔')
  Match.pick(s, '秘术冲拳', analyze(s))
  s.rounds[1].inferred = false
  s.rounds.push({ name: '灵巧', options: [{ name: '灵巧', score: 40 }] })
  s.blue[0].recent = [[111, 222, 333]]
  const result = analyze(s)
  result.team.account = 'test-private'
  result.counters[0].apiKey = 'test-private'
  const text = Match.snapshot(s, result, { focus: 'review' })
  assert.doesNotMatch(text, /test-private|summonerName|apiKey|recent|111\s*,\s*222\s*,\s*333/)
  const payload = JSON.parse(text)
  assert.deepEqual(payload.其中仅根据点击推断待核对, ['巨人杀手'])
  const [guess, confirmed, legacy] = payload.选卡复盘
  assert.equal(guess.选择, '巨人杀手')
  assert.match(guess.状态, /待核对/)
  assert.deepEqual(guess.当轮候选.map(c => c.名称), original)
  const saved = round.options.find(c => c.name === '巨人杀手')
  assert.equal(guess.当轮候选[2].参考分, saved.score)
  assert.deepEqual(guess.当轮候选[2].依据, saved.reasons)
  assert.equal(confirmed.状态, '已核对')
  assert.deepEqual(confirmed.当轮候选, [])
  assert.match(confirmed.说明, /未记录候选/)
  assert.equal(legacy.状态, '手动记录')
  assert.match(legacy.说明, /卡位未知/)
  assert.deepEqual(legacy.当轮候选, [{ 名称: '灵巧', 参考分: 40 }])
})

test('匿名快照保留双方补刀和零秒时间，装备变动只在出装主题内展示', () => {
  const s = Match.live(frame(0), Match.blank())
  const result = analyze(s)
  const change = '对手蒙多医生新增振奋盔甲'
  const payload = context => JSON.parse(Match.snapshot(s, result, context))
  const gear = payload({ focus: 'gear', change })
  assert.equal(gear.分析主题, '出装')
  assert.equal(gear.对局秒数, 0)
  assert.deepEqual(gear.我方.map(p => p.补刀), s.blue.map(p => p.cs))
  assert.deepEqual(gear.对手.map(p => p.补刀), s.red.map(p => p.cs))
  assert.equal(gear.装备变动, change)
  assert.equal(payload({ focus: 'gear', change: '  ' }).装备变动, undefined)
  assert.equal(payload({ focus: 'gear', change: change.repeat(20) }).装备变动.length, 150)
  assert.equal(payload({ focus: 'team', change }).装备变动, undefined)
})

test('超长历史依据不会截断 JSON，仍保留五轮选择和当时分数，不改动原存档', () => {
  const s = Match.demo()
  s.picked = []
  for (let i = 0; i < 5; i++) {
    s.candidates = Match.cards.slice(4 * i, 4 * i + 4)
    Match.pick(s, s.candidates[0], analyze(s))
    for (const option of s.rounds[i].options) option.reasons = Array(5).fill('\u0001'.repeat(500))
  }
  const before = structuredClone(s)
  const text = Match.snapshot(s, analyze(s), { focus: 'review' })
  assert.ok(text.length <= 16000)
  const payload = JSON.parse(text)
  assert.deepEqual(payload.选卡复盘.map(r => r.选择), s.picked)
  for (const r of payload.选卡复盘) assert.equal(r.当轮候选.length, 4)
  assert.deepEqual(s, before)
})

test('全程跟局中共用图标印证当轮点击时直接升级原记录，保持原分数、卡位与撤销',()=>{
  const data={time:30,mode:'KIWI',blue:[{en:'Akali',items:[],itemIds:[]}],red:[]}
  const names=['贪欲束缚','升级：风暴狂涌']
  for(const before of [[],['大法师'],['大法师','装甲冲击','泰坦的坚决','大力']]){
    const s=Match.live(data,Match.blank())
    s.observation={fresh:true}
    for(const n of before)Match.pick(s,n,analyze(s))
    const slots=[...before.map(n=>[n]),names]
    s.candidates=['巨人杀手',names[1],'灵巧']
    if(before.length)s.candidates.push('炼狱导管')
    Match.pick(s,names[1],analyze(s))
    const last=s.rounds.at(-1)
    last.inferred=true
    const proof={last,round:before.join('|'),time:30,show:s.showId}
    const old=structuredClone(last)
    const current=Match.live({...data,time:55},s)
    assert.equal(Match.sharedGuess(current,slots,proof),names[1])
    assert.deepEqual(last,old)
    assert.deepEqual(Match.mergeOwned(current,[names[1]]),[names[1]])
    assert.equal(current.picked.length,before.length+1)
    assert.deepEqual(current.rounds.at(-1),{...old,inferred:false,board:true})
    assert.equal(Match.sharedGuess(current,slots,proof),null)
    Match.removePick(current,names[1])
    assert.equal(Match.sharedGuess(current,slots,proof),null)
    assert.deepEqual(Match.mergeOwned(current,[names[1]]),[])
    assert.deepEqual(current.picked,before)
  }
})
test('本人计分板缺失、歧义、与点击冲突、超时、已换局时不升级推断',()=>{
  const data={time:31,mode:'KIWI',blue:[{en:'Akali',items:[],itemIds:[]}],red:[]}
  const names=['贪欲束缚','升级：风暴狂涌']
  const s=Match.live(data,Match.blank())
  s.observation={fresh:true}
  Match.pick(s,'大法师',analyze(s))
  s.candidates=['巨人杀手',names[1],'灵巧']
  Match.pick(s,names[1],analyze(s))
  const last=s.rounds.at(-1),slots=[['大法师'],names,[],[],[]]
  last.inferred=true
  const proof={last,round:'大法师',time:30,show:s.showId}
  const check=(state=s,board=slots,ref=proof)=>Match.sharedGuess(state,board,ref)
  assert.equal(check(),names[1])
  for(const bad of [[],[names],[[names[0]],names],[[],names],[['大法师'],names,['大力']],
    [['大法师'],[names[1],'灵巧']],[['大法师'],['巨人杀手',names[0]]],
    [['大法师'],names,null],[['大法师'],[names[1],'unknown']],[['大法师'],[names[1],names[1]]]])
    assert.equal(check(s,bad),null)
  for(const patch of [{time:56},{time:29},{band:'_unknown'},{showId:'maestro'},{candidates:['灵巧']},
    {observation:{fresh:false}},{observation:{fresh:true,ended:true}},{source:'自动快照'}])
    assert.equal(check({...s,...patch}),null)
  assert.equal(check(structuredClone(s)),null)
  assert.equal(check(s,slots,{...proof,round:''}),null)
  assert.equal(check(s,slots,{...proof,time:NaN}),null)
  s.rounds[0].inferred=true
  assert.equal(check(),null)
  delete s.rounds[0].inferred
  last.options.pop()
  assert.equal(check(),null)
  assert.equal(last.inferred,true)
  assert.deepEqual(s.picked,['大法师',names[1]])
})

test('随包共用图标在三卡与四卡中逐项消歧，命中两张时即使有点击也不升级',()=>{
  const {augments}=require('../mcp/catalog.json')
  const byIcon=new Map()
  for(const {feature,ids} of require('../app/icon-index.json').groups){
    if(!byIcon.has(feature))byIcon.set(feature,new Set())
    for(const id of ids)byIcon.get(feature).add(augments[id])
  }
  const groups=[...byIcon.values()].filter(group=>group.size>1)
  assert.ok(groups.length>0)
  for(const group of groups)for(const name of group)for(const count of [3,4]){
    const filler=Match.cards.filter(n=>!group.has(n)).slice(0,count-1)
    assert.equal(filler.length,count-1)
    const other=[...group].find(n=>n!==name)
    for(const ambiguous of [false,true]){
      const s=Match.live({time:45,mode:'KIWI',blue:[{en:'Ashe',items:[],itemIds:[]}],red:[]},Match.blank())
      s.observation={fresh:true}
      s.candidates=[...filler,name]
      if(ambiguous)s.candidates[0]=other
      const board=[[...group],[],[],[],[]],res=analyze(s)
      const offer={...Match.captureOffer(s,res),round:'',show:s.showId,band:s.band}
      const expected=ambiguous?null:name
      assert.equal(Match.sharedChoices(s,board,offer)[0].match,expected,name)
      Match.pick(s,name,res)
      const last=s.rounds.at(-1)
      last.inferred=true
      assert.equal(Match.sharedGuess(s,board,{last,time:s.time,round:'',show:s.showId}),expected,name)
      assert.equal(last.inferred,true)
    }
  }
})
