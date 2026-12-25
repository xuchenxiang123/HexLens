'use strict'

require('../app/data.js')
const Engine = require('../app/engine.js')
require('../app/session.js')
const { Match, HEX_DATA: db } = globalThis
const catalog = require('./catalog.json')
const version = { patch: db.version, asOf: db.date, matches: db.matches,
  source: 'github.com/czgreat/aramhex-data · CC BY-NC 4.0' }

// 额外 ID 表仅在同一份快照中使用。数据更新时优先使用新包内的 ID，避免误配。
const bundled = catalog.seq === db.seq && catalog.version === db.version
const itemIds = new Map()
const cardIds = new Map()
if (bundled) {
  for (const [id, name] of Object.entries(catalog.items)) itemIds.set(+id, name)
  for (const [id, name] of Object.entries(catalog.augments)) cardIds.set(+id, name)
}
if (db.augmentIds) {
  cardIds.clear()
  for (const [id, name] of Object.entries(db.augmentIds)) cardIds.set(+id, name)
}
for (const h of db.champions) for (const row of h.items) itemIds.set(row.id, row.name)
const items = new Set(Match.items)
const cards = new Set(Match.cards)
const idsFor = (map, name) => [...map].filter(([, v]) => v === name).map(([id]) => id)
const gearRow = row => ({ ...row, ids: idsFor(itemIds, row.name) })
// UI 评级不改变已发布的 MCP 返回结构。
const cardRow = ({ baseScore, baseGrade, grade, ...row }) =>
  ({ ...row, id: idsFor(cardIds, row.name)[0] ?? null, rarity: db.rarities[row.name] })

class InputError extends Error {}
function ensure(ok, message) {
  if (!ok) throw new InputError(message)
}
function champion(value) {
  const hero = Match.getHero(value)
  if (hero) return hero
  const key = Match.norm(value)
  const alternatives = db.champions.filter(c => key && c.keywords?.split(',').some(k => Match.norm(k) === key))
  ensure(alternatives.length === 1, '未识别英雄或简称有歧义，请填写完整中文名、英文代号或英雄编号。')
  return alternatives[0]
}
function resolve(value, map, set, label) {
  const text = String(value).trim()
  const name = /^\d+$/.test(text) ? map.get(Number(text)) : text
  ensure(set.has(name), '没有找到这个' + label + '，请用本版本的完整中文名称或编号。')
  return name
}
const item = value => resolve(value, itemIds, items, '装备')
const card = value => resolve(value, cardIds, cards, '强化符文')
function distinct(values) {
  ensure(new Set(values).size === values.length, '列表中出现重复的英雄、装备或符文，请合并同名和同编号项。')
  return values
}
function stats(pair) {
  if (!pair) return null
  const [wins, games] = pair
  return { wins, games, rate: Math.round(10000 * wins / games) / 100, lowSample: games < db.lowSample }
}
function bands(table) {
  return Object.fromEntries(db.bands.map(key => [key, stats(table?.[key])]))
}
function heroInfo({ hero, band = 'all', limit = 6 }) {
  const h = champion(hero)
  const state = { hero: h.name, band, candidates: Object.keys(h.augments) }
  const analysis = Engine.analyze(db, state)
  return { id: h.id, name: h.name, title: h.title, en: h.en, traits: Engine.profile(h),
    stats: bands(h.stats), augments: analysis.cards.slice(0, limit).map(cardRow),
    items: h.items.slice(0, limit).map(v => ({ id: v.id, name: v.name, ...stats([v.wins, v.games]) })),
    builds: h.builds.map(v => ({ items: v.items.map(name => gearRow({ name })), band: v.band,
      ordered: v.ordered, ...stats([v.wins, v.games]) })),
    note: '符文按参考分排序。单件按全体样本持有次数排序，三件套单独标注样本档位。胜率以百分数表示。' }
}
function itemInfo({ item: key, hero, limit = 6 }) {
  const name = item(key)
  const pool = hero === undefined ? db.champions : [champion(hero)]
  const holders = pool.flatMap(h => {
    const row = h.items.find(g => g.name === name)
    return row ? [{ hero: h.name, ...stats([row.wins, row.games]) }] : []
  }).sort((a, b) => b.games - a.games).slice(0, limit)
  return { name, ids: idsFor(itemIds, name), types: db.itemTypes[name] || [], holders,
    note: '仅统计全体普通成装持有样本，按场次排序。空列表表示缺少该口径的统计。' }
}
function cardInfo({ augment, hero, band = 'all', limit = 6 }) {
  const name = card(augment)
  const pool = hero === undefined ? db.champions : [champion(hero)]
  const holders = pool.flatMap(h => {
    const rows = h.augments[name]
    if (!rows || (!rows[band] && hero === undefined)) return []
    return [{ hero: h.name, stats: bands(rows), heroBase: bands(h.stats) }]
  }).sort((a, b) => (b.stats[band]?.games || 0) - (a.stats[band]?.games || 0)).slice(0, limit)
  return cardRow({ name, holders, note: '按指定分段持有场次排序。统计结算时持有该强化的玩家，胜率差不能解释为选卡带来的因果提升。' })
}
function view(args) {
  const { hero, allies = [], enemies = [], picked = [], candidates = [], items: worn = [],
    band = 'all', preferences = {}, scores = [] } = args
  const main = champion(hero)
  const list = distinct([main, ...allies.map(champion), ...enemies.map(champion)])
  const rows = list.map(h => ({ name: h.name }))
  for (const { hero: key, items: equipment, ...values } of scores) {
    const row = rows.find(r => r.name === champion(key).name)
    ensure(row && !Object.hasOwn(row, 'k'), '记分行须属于本场英雄且每位英雄只填一次。')
    Object.assign(row, values)
    if (equipment) row.items = distinct(equipment.map(item))
  }
  const state = { hero: main.name, blue: rows.slice(0, 1 + allies.length), red: rows.slice(1 + allies.length),
    band, items: args.items ? distinct(worn.map(item)) : (rows[0].items || []),
    picked: picked.map(card), candidates: candidates.map(card) }
  distinct([...state.picked, ...state.candidates])
  const owned = name => main.items.some(v => v.name === name)
  state.preferences = { style: preferences.style ?? 'balanced', counters: preferences.counters ?? true,
    priority: distinct((preferences.priority || []).map(item)), exclude: distinct((preferences.exclude || []).map(item)) }
  ensure(state.preferences.priority.every(owned), '优先装备请选该英雄有统计的普通成装。')
  return state
}
function compare(args) {
  const state = view(args)
  return { hero: state.hero, band: state.band, candidates: Engine.analyze(db, state).cards.map(cardRow),
    note: 'rate 为结算持有胜率百分数，score 为平滑及局面调整后的参考分，二者不可互换。' }
}
function match(args) {
  const state = view(args)
  const result = Engine.analyze(db, state)
  const equipment = Engine.equipment(db, state)
  return { hero: state.hero, band: state.band, team: result.team, players: result.players.filter(p => p.name),
    preferences: equipment.preferences, skipped: equipment.skipped,
    gear: equipment.gear.map(gearRow), counters: equipment.counters.map(gearRow),
    cardSource: state.candidates.length ? '用户候选' : '统计参考，未输入候选',
    cards: result.cards.map(cardRow), note: '阵容为规则估算，未经实战校准。缺英雄时不估胜率，缺战绩时不评分。' }
}
function draft({ pool, band = 'all' }) {
  const heroes = distinct(pool.map(champion)).map(h => h.name)
  const teams = Engine.draft(db, { blue: heroes.slice(0, 5), bench: heroes.slice(5), band })
  return { teams, note: '按英雄胜率和阵容结构比较至多三组五人组合。' }
}

// 参数声明同时用于向客户端公布规范与本地校验。这里只实现下方实际使用的 JSON Schema 子集。
const object = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false })
const integer = maximum => ({ type: 'integer', minimum: 0, maximum })
const ref = description => ({ description, anyOf: [
  { type: 'string', minLength: 1, maxLength: 64 }, { type: 'integer', minimum: 1, maximum: 9999999 }
] })
const choice = values => ({ type: 'string', enum: values })
const list = (items, maxItems, minItems = 0) => ({ type: 'array', items, maxItems, minItems })
const hero = ref('英雄中文名、称号、英文代号或游戏英雄编号。不要传玩家账号。')
const itemRef = ref('装备中文全名或装备编号。')
const augment = ref('强化符文中文全名或符文编号。')
const band = { ...choice(['all', 'low', 'mid', 'high']), description: '全体、娱乐、中分、前 5%。默认全体，属于第三方分档。' }
const limit = { type: 'integer', minimum: 1, maximum: 15, description: '最多返回的条数，默认 6。' }
const context = {
  hero, band, allies: { ...list(hero, 4), description: '其余四位队友，不含自己。' },
  enemies: list(hero, 5), items: list(itemRef, 6), picked: list(augment, 5), candidates: list(augment, 4, 1)
}
const preferences = object({ style: choice(['balanced', 'defense', 'damage']),
  priority: list(itemRef, 6), exclude: list(itemRef, 12), counters: { type: 'boolean' } })
const score = object({ hero, k: integer(999), d: integer(999), a: integer(999), damage: integer(1e8),
  taken: integer(1e8), gold: integer(1e8), items: list(itemRef, 6) }, ['hero', 'k', 'd', 'a'])
const definitions = [
  ['champion', '查英雄各分段胜率、推荐强化、常出装备编号和三件套。', object({ hero, band, limit }, ['hero']), heroInfo],
  ['item', '按装备名或编号查属性分类与持有胜率，可限定英雄。', object({ item: itemRef, hero, limit }, ['item']), itemInfo],
  ['augment', '查符文稀有度及英雄搭配，指定英雄时对照各分段基准。', object({ augment, hero, band, limit }, ['augment']), cardInfo],
  ['compare', '比较 2 至 4 个候选强化，结合双方英雄、已有装备和已选强化。', object({ ...context, candidates: list(augment, 4, 2) }, ['hero', 'candidates']), compare],
  ['match', '分析局面，按偏好给出装备和对策。可按英雄传匿名 KDA，返回本局表现参考。', object({ ...context, preferences, scores: list(score, 10) }, ['hero']), match],
  ['draft', '在 5 至 10 位可用英雄中比较五人阵容。', object({ pool: list(hero, 10, 5), band }, ['pool']), draft]
]
const tools = definitions.map(([name, description, inputSchema]) => ({
  name: 'hexlens_' + name, description, inputSchema,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
}))
const record = value => !!value && typeof value === 'object' && !Array.isArray(value)
function valid(schema, v) {
  if (schema.anyOf) return schema.anyOf.some(s => valid(s, v))
  if (schema.enum) return schema.enum.includes(v)
  switch (schema.type) {
    case 'integer': return Number.isSafeInteger(v) && v >= schema.minimum && v <= schema.maximum
    case 'string': return typeof v === 'string' && v.trim().length >= schema.minLength &&
      v.length <= schema.maxLength && !/[\p{Cc}#]/u.test(v)
    case 'boolean': return typeof v === 'boolean'
    case 'array': return Array.isArray(v) && v.length >= schema.minItems && v.length <= schema.maxItems &&
      v.every(x => valid(schema.items, x))
    case 'object': return record(v) && schema.required.every(k => Object.hasOwn(v, k)) &&
      Object.keys(v).every(k => Object.hasOwn(schema.properties, k) && valid(schema.properties[k], v[k]))
    default: return false
  }
}
function call(name, args) {
  const index = tools.findIndex(t => t.name === name)
  if (index === -1) return null
  try {
    ensure(valid(tools[index].inputSchema, args), '参数缺失、格式错误或超出范围，请核对工具参数。不要传玩家 ID、密钥或未知字段。')
    const data = { ...version, ...definitions[index][3](args) }
    return { content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data, isError: false }
  } catch (e) {
    if (!(e instanceof InputError)) throw e
    return { isError: true, content: [{ type: 'text', text: e.message }] }
  }
}
module.exports = { tools, call }
