'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const entry = require.resolve('../mcp/server.cjs')
const rpc = (id, method, params) => ({ jsonrpc: '2.0', id, method, params })
const init = (protocolVersion = '2025-11-25') => rpc(0, 'initialize', {
  protocolVersion, capabilities: {}, clientInfo: { name: 'private-test', version: '1' }
})
const ready = rpc(undefined, 'notifications/initialized')
const modern = {
  'io.modelcontextprotocol/protocolVersion': '2026-07-28',
  'io.modelcontextprotocol/clientCapabilities': {}
}
const call = (id, tool, args, meta) => rpc(id, 'tools/call', {
  name: 'hexlens_' + tool, arguments: args, _meta: meta
})
// 走真实 stdin/stdout 边界，断言没有调试输出、不可解析的行或用户输入回显。
function run(...messages) {
  const input = messages.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join('\r\n') + '\n'
  const proc = spawnSync(process.execPath, [entry], { input, encoding: 'utf8', timeout: 10000 })
  assert.equal(proc.status, 0)
  assert.equal(proc.stderr, '')
  assert.doesNotMatch(proc.stdout, /private-test|test-secret|stackTrace|node_modules/)
  return proc.stdout.trim().split('\n').map(line => {
    const response = JSON.parse(line)
    assert.equal(response.jsonrpc, '2.0')
    return response
  })
}
function data(reply) {
  const result = reply.result
  assert.equal(result.isError, false)
  const value = result.structuredContent
  assert.deepEqual(value, JSON.parse(result.content[0].text))
  assert.ok(value.patch && value.asOf && value.matches > 0)
  return value
}

test('旧版初始化协商、无回复通知、探活与工具声明', () => {
  const responses = run(init(), rpc(1, 'ping'), ready, rpc('list', 'tools/list'), rpc(undefined, 'notifications/cancelled'))
  assert.deepEqual(responses.map(r => r.id), [0, 1, 'list'])
  assert.equal(responses[0].result.protocolVersion, '2025-11-25')
  assert.deepEqual(responses[1].result, {})
  const list = responses[2].result.tools
  assert.equal(new Set(list.map(t => t.name)).size, 6)
  assert.ok(list.every(t => t.annotations.readOnlyHint && !t.annotations.openWorldHint &&
    t.inputSchema.type === 'object' && !t.inputSchema.additionalProperties))
  assert.equal(run(init('2025-06-18'))[0].result.protocolVersion, '2025-06-18')
  assert.equal(run(init('2099-01-01'))[0].result.protocolVersion, '2025-11-25')
})

test('新版独立发现和调用，逐请求验证版本及客户端能力', () => {
  const [discovery, list, bad, missing, info] = run(
    rpc(1, 'server/discover', { _meta: modern }),
    rpc(2, 'tools/list', { _meta: modern }),
    rpc(3, 'ping', { _meta: { ...modern, 'io.modelcontextprotocol/protocolVersion': '2099-01-01' } }),
    rpc(4, 'tools/list', { _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' } }),
    call(5, 'champion', { hero: 'Yasuo', limit: 2 }, modern))
  assert.ok(discovery.result.supportedVersions.includes('2026-07-28'))
  assert.equal(discovery.result._meta['io.modelcontextprotocol/serverInfo'].name, 'hexlens')
  assert.ok(list.result.ttlMs >= 0 && list.result.cacheScope === 'private')
  assert.equal(bad.error.code, -32022)
  assert.equal(missing.error.code, -32602)
  assert.equal(info.result.resultType, 'complete')
  assert.equal(data(info).id, 157)
})

test('英雄分档、成装和三件套支持 ID 互查，符文 ID 使用单独目录', () => {
  const [, h, gear, augment, shoes, tiny] = run(init(), ready,
    call(1, 'champion', { hero: '疾风剑豪', band: 'high', limit: 2 }),
    call(2, 'item', { hero: 157, item: 3031 }),
    call(3, 'augment', { hero: '亚索', augment: 1058 }),
    call(4, 'item', { item: 1001 }),
    call(5, 'augment', { augment: 1001, limit: 2 }))
  const hero = data(h)
  assert.equal(hero.name, '亚索')
  assert.ok(hero.augments.length && hero.augments.every(v =>
    !('baseScore' in v) && !('baseGrade' in v) && !('grade' in v) && Number.isFinite(v.score)))
  assert.equal(hero.items.length, 2)
  assert.ok(hero.items.every(i => Number.isInteger(i.id)))
  assert.ok(hero.builds[0].items.every(i => i.ids.length))
  assert.equal(data(gear).name, '无尽之刃')
  assert.ok(data(gear).holders[0].games > 0)
  assert.equal(data(augment).name, '秘术冲拳')
  const holder = data(augment).holders[0]
  assert.deepEqual(holder.heroBase.high, hero.stats.high)
  assert.ok(holder.stats.high.games > 0 && holder.stats.high.games <= holder.stats.all.games)
  assert.equal(data(shoes).name, '鞋子')
  assert.equal(data(tiny).name, '泰坦的坚决')
  assert.equal(data(tiny).holders.length, 2)
})

test('比较候选、特定偏好、对策开关和五人组合由实际引擎计算，跨请求不保留设置', () => {
  const context = { hero: 157, enemies: ['蕾欧娜', '蒙多医生'], candidates: [1058, '巨人杀手'] }
  const prefs = { style: 'defense', priority: [3031], exclude: [3153], counters: false }
  const [cards, choice, defaults, draft] = run(
    call(1, 'compare', context, modern),
    call(2, 'match', { ...context, preferences: prefs }, modern),
    call(3, 'match', context, modern),
    call(4, 'draft', { pool: [157, '墨菲特', '阿狸', '金克丝', '璐璐', '奥恩'] }, modern))
  assert.deepEqual(data(cards).candidates, data(choice).cards)
  assert.ok(data(cards).candidates.find(c => c.name === '巨人杀手').adjustment > 0)
  assert.deepEqual(data(choice).counters, [])
  assert.equal(data(choice).gear[0].name, '无尽之刃')
  assert.ok(!data(choice).gear.some(g => g.name === '破败王者之刃'))
  assert.equal(data(choice).team.rate, null)
  assert.ok(data(defaults).counters.length > 0)
  assert.equal(data(defaults).preferences.style, 'balanced')
  assert.equal(data(draft).teams.length, 3)
  assert.ok(data(draft).teams.every(t => new Set(t.names).size === 5))
})

test('双方各五人给出规则估计，个人数据缺失时保持空值', () => {
  const allies = ['墨菲特', '阿狸', '金克丝', '璐璐']
  const enemies = ['蒙多医生', '蕾欧娜', '索拉卡', '烬', '布兰德']
  const scores = [{ hero: 'Yasuo', k: 8, d: 4, a: 10 }, { hero: '烬', k: 2, d: 3, a: 5, items: [3031] }]
  const [reply] = run(call(1, 'match', { hero: 157, allies, enemies, scores }, modern))
  const result = data(reply)
  assert.ok(result.team.rate > 0 && result.team.rate < 100)
  assert.equal(result.players.length, 10)
  assert.equal(result.players.filter(p => p.score !== null).length, 2)
})

test('限制畸形参数、未知字段、玩家信息、重复英雄及异常记分，后续正常调用可恢复', () => {
  const bad = [
    { hero: 'test-secret' }, { hero: 157, summonerName: 'private-test' },
    { hero: 157, allies: ['Yasuo'] }, { hero: 157, enemies: [1, 2, 3, 4, 5, 6] },
    { hero: 157, picked: [1058], candidates: ['秘术冲拳'] },
    { hero: 157, preferences: { style: 'unknown' } },
    { hero: 157, preferences: { secret: 'test-secret' } },
    { hero: 157, scores: [{ hero: 157, k: -1, d: 0, a: 1 }] },
    { hero: 157, scores: [{ hero: 1, k: 1, d: 2, a: 3 }] },
    { hero: 157, scores: [{ hero: 157, k: 1, d: 0, a: 0, riotId: 'private-test' }] },
    { hero: 157, items: [3031, '无尽之刃'] }, { hero: 157, items: [9999999] }
  ]
  const replies = run(...bad.map((a, i) => call(i, 'match', a, modern)),
    call(88, 'compare', { hero: 157, candidates: [1001] }, modern),
    call(89, 'item', { item: '无尽之刃' }, modern))
  assert.ok(replies.slice(0, -1).every(r => r.result.isError === true && !r.result.structuredContent))
  assert.equal(data(replies.at(-1)).name, '无尽之刃')
})

test('超长行和协议错误分开报告，不回显消息，后续消息仍可用', () => {
  const replies = run('{private-test', 'a'.repeat(160000), [], rpc(1, 'tools/list'), init(),
    rpc(2, 'tools/list'), ready, rpc(3, 'private-test'), call(4, 'private-test', {}),
    rpc(5, 'tools/call', { name: 'hexlens_item', arguments: [] }), rpc('end', 'ping'))
  assert.deepEqual(replies.map(r => r.error?.code),
    [-32700, -32600, -32600, -32602, undefined, -32602, -32601, -32602, -32602, undefined])
  assert.equal(replies.at(-1).id, 'end')
})
