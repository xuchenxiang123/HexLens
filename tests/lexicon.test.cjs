'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { createLexicon } = require('../app/lexicon.cjs')

const day = 86400000
const repo = 'https://raw.githubusercontent.com/czgreat/aramhex-data'
const base = { patch: '16.24', release: 29, entries: [{ id: 1, name: '内置' }] }
const fakeRows = count => Object.fromEntries(Array.from({ length: count }, (_, index) =>
  [1000 + index, { name: '强化' + index, rarity: ['silver', 'gold', 'prismatic'][index % 3] }]))
const file = text => ({ size: Buffer.byteLength(text), sha256: createHash('sha256').update(text).digest('hex') })

// 修改元数据或正文时重算摘要，确保测试确实走到结构校验，避免仅因哈希不符而通过。
function publication({ patch = '17.1', seq = 30, rows = fakeRows(110), raw, meta = {}, latest = {} } = {}) {
  const snapshot_at = '2027-01-05T11:00:00+08:00'
  const augments = raw ?? JSON.stringify(rows)
  const metadata = JSON.stringify({
    patch, mode: 'normal', snapshot_at, license: 'CC BY-NC 4.0',
    files: { 'augments.json': file(augments).sha256 },
    rarity_check: { checked_ids: Object.keys(rows).length, mismatches: 0 }, ...meta
  })
  const manifest = {
    schema_version: 1, patch, seq, snapshot_at, mode: 'normal', path: 'patches/' + patch + '/normal',
    files: { 'meta.json': file(metadata), 'augments.json': file(augments) }, ...latest
  }
  return { 'latest.json': JSON.stringify(manifest), 'meta.json': metadata, 'augments.json': augments }
}

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hexlens-lexicon-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const env = { dir, cache: path.join(dir, 'lexicon.json'), calls: [], files: publication(), time: 1800000000000 }
  // 每次启动均注入离线请求，任何测试路径都不会调用真实 fetch。
  env.start = (initial = base) => createLexicon(dir, initial, {
    now: () => env.time,
    request: async (url, options) => {
      env.calls.push({ url, options })
      return env.respond ? env.respond(url, options) : new Response(env.files[url.split('/').at(-1)])
    }
  })
  return env
}

test('首次启动只用内置数据，检查合并并锁定同一发布，重启从本地读取不可变快照', async t => {
  const env = fixture(t)
  const store = env.start()
  assert.deepEqual(store.snapshot(), { ...base, checkedAt: 0 })
  assert.equal(env.calls.length, 0)
  const [a, b] = await Promise.all([store.check(), store.check(true)])
  assert.equal(a, b)
  assert.equal(a, store.snapshot())
  assert.equal(a.patch, '17.1')
  assert.equal(a.release, 30)
  assert.equal(a.checkedAt, env.time)
  assert.equal(a.entries.length, 110)
  assert.deepEqual(a.entries[0], { id: 1000, name: '强化0' })
  assert.throws(() => { a.entries[0].name = '改名' }, TypeError)
  assert.throws(() => a.entries.pop(), TypeError)
  assert.deepEqual(env.calls.map(c => c.url), [
    repo + '/main/latest.json',
    repo + '/data-v30/patches/17.1/normal/meta.json',
    repo + '/data-v30/patches/17.1/normal/augments.json'
  ])
  for (const { options } of env.calls) {
    assert.equal(options.redirect, 'error')
    assert.equal(options.credentials, 'omit')
    assert.equal(options.signal, env.calls[0].options.signal)
    assert.equal(options.body, undefined)
  }
  assert.deepEqual(fs.readdirSync(env.dir), ['lexicon.json'])
  assert.deepEqual(env.start().snapshot(), a)
})

test('24 小时自动检查与手动检查间隔，同版本只请求清单', async t => {
  const env = fixture(t)
  const first = await env.start().check()
  const reopened = env.start()
  env.time += day - 1
  assert.deepEqual(await reopened.check(), first)
  assert.equal(env.calls.length, 3)
  env.time++
  assert.equal((await reopened.check()).checkedAt, env.time)
  assert.equal(env.calls.length, 4)
  await assert.rejects(reopened.check(true), /10 秒/)
  env.time += 10000
  await reopened.check(true)
  assert.equal(env.calls.length, 5)
  assert.equal(env.start().snapshot().checkedAt, env.time)
})

test('上游与内置发布相同只更新检查时间，软件补齐同版词库后优先使用内置内容', async t => {
  const env = fixture(t)
  env.files = publication({ patch: base.patch, seq: base.release })
  assert.deepEqual(await env.start().check(), { ...base, checkedAt: env.time })
  const bundled = { ...base, entries: [{ id: 2, name: '修订名称' }] }
  assert.deepEqual(await env.start(bundled).check(), { ...bundled, checkedAt: env.time })
  assert.equal(env.calls.length, 1)
})

test('同游戏版本可升级发布序号，数字版本按段比较；旧发布、旧补丁和同序号换补丁被拒', async t => {
  const env = fixture(t)
  const store = env.start({ ...base, patch: '16.9' })
  env.files = publication({ patch: '16.9' })
  await store.check()
  env.time += day
  env.files = publication({ patch: '16.10', seq: 31 })
  const next = await store.check()
  for (const [patch, seq] of [['16.9', 32], ['16.11', 30], ['17.1', 31]]) {
    env.time += day
    env.files = publication({ patch, seq })
    await assert.rejects(store.check(), /版本/)
    assert.equal(store.snapshot(), next)
  }
  assert.equal(env.calls.length, 9)
  const newerBase = { ...base, patch: '17.2', release: 32 }
  assert.deepEqual(env.start(newerBase).snapshot(), { ...newerBase, checkedAt: 0 })
})

test('拒绝路径注入、活动模式、未知清单、校验字段缺陷及错误授权', async t => {
  const env = fixture(t)
  for (const latest of [
    { path: 'https://elsewhere.invalid/' }, { patch: '../evil' }, { mode: 'first-prismatic' },
    { seq: '30' }, { seq: 1.5 }, { snapshot_at: '' }, { schema_version: 2 }, { files: {} },
    { files: { 'meta.json': { size: 9999999, sha256: '0'.repeat(64) } } }
  ]) {
    env.files = publication({ latest })
    await assert.rejects(env.start().check(), /格式/)
  }
  assert.ok(env.calls.every(c => c.url === repo + '/main/latest.json'))
  for (const meta of [
    { patch: '17.2' }, { mode: 'custom' }, { license: 'unknown' }, { snapshot_at: 'not-a-date' },
    { files: { 'augments.json': '0'.repeat(64) } }
  ]) {
    env.files = publication({ meta })
    await assert.rejects(env.start().check(), /清单/)
  }
  assert.ok(!env.calls.some(c => c.url.endsWith('augments.json')))
})

test('拒绝截断、摘要不符、重定向、过大的响应头和无长度分块流，失败不保存', async t => {
  const env = fixture(t)
  for (const name of ['meta.json', 'augments.json']) {
    const data = publication()
    env.files = { ...data, [name]: data[name].slice(1) }
    await assert.rejects(env.start().check(), /大小/)
    env.files = { ...data, [name]: '[' + data[name].slice(1) }
    await assert.rejects(env.start().check(), /校验/)
  }
  env.respond = () => new Response('secret', { status: 302, headers: { location: 'https://elsewhere.invalid' } })
  await assert.rejects(env.start().check(), /服务暂时不可用/)
  env.respond = () => new Response('', { headers: { 'content-length': '65537' } })
  await assert.rejects(env.start().check(), /大小/)
  let cancelled = false
  env.respond = () => new Response(new ReadableStream({
    pull(controller) { controller.enqueue(new Uint8Array(40000)) },
    cancel() { cancelled = true }
  }))
  await assert.rejects(env.start().check(), /大小/)
  assert.equal(cancelled, true)
  env.respond = () => new Response(new Uint8Array([0xff]))
  await assert.rejects(env.start().check(), /解析/)
  assert.deepEqual(fs.readdirSync(env.dir), [])
})

test('拒绝重复编号、非法名称、错误品质及不完整词表，兼容缺少品质核对信息的元数据', async t => {
  const env = fixture(t)
  const rows = fakeRows(110)
  const raw = JSON.stringify(rows)
  for (const options of [
    { raw: raw.replace('{"1000"', '{"1000":{},"\\u0031000"') },
    { rows: { ...rows, '01001': rows[1001] } },
    { rows: { ...rows, '1000': rows[1001] } },
    ...['', '含\n换行', '名'.repeat(81), '强化１', '<img>', '\u200b隐藏', 123]
      .map(name => ({ rows: { ...rows, '1000': { name, rarity: 'gold' } } })),
    { rows: { ...rows, '1000': { name: '新名称', rarity: 'other' } } },
    { rows: fakeRows(99) }, { rows: fakeRows(801) },
    { meta: { rarity_check: { checked_ids: 109, mismatches: 0 } } },
    { meta: { rarity_check: { checked_ids: 110, mismatches: 1 } } }
  ]) {
    env.files = publication(options)
    await assert.rejects(env.start().check(), /词库/)
  }
  assert.deepEqual(fs.readdirSync(env.dir), [])
  env.files = publication({ rows: fakeRows(800), meta: { rarity_check: undefined } })
  assert.equal((await env.start().check()).entries.length, 800)
})

test('失败保留已验证缓存，错误不回显网络原文，手动可重试', async t => {
  const env = fixture(t)
  const store = env.start()
  const good = await store.check()
  env.time += day
  env.respond = () => { throw new Error('private-user-token') }
  await assert.rejects(store.check(), { message: '无法连接词库服务，请检查网络。' })
  await assert.rejects(store.check(), /网络/)
  assert.equal(env.calls.length, 4)
  assert.equal(store.snapshot(), good)
  assert.deepEqual(env.start().snapshot(), good)
  env.respond = undefined
  env.time += 10000
  env.files = publication({ seq: 31 })
  assert.equal((await store.check(true)).release, 31)
})

test('整次同步共用 15 秒超时，写入失败时磁盘和内存不变，无临时文件残留', async t => {
  const env = fixture(t)
  const store = env.start()
  const good = await store.check()
  const previous = fs.readFileSync(env.cache)
  env.time += day
  const controller = new AbortController()
  env.respond = () => {
    controller.abort(new DOMException('secret', 'TimeoutError'))
    return new Response(env.files['latest.json'])
  }
  const timeout = t.mock.method(AbortSignal, 'timeout', () => controller.signal)
  await assert.rejects(store.check(), /超时/)
  assert.deepEqual(timeout.mock.calls[0].arguments, [15000])
  timeout.mock.restore()
  env.time += day
  env.respond = undefined
  env.files = publication({ seq: 31 })
  const rename = t.mock.method(fs, 'renameSync', () => { throw new Error('secret-path') })
  await assert.rejects(store.check(), { message: '无法保存词库，请检查存储空间和写入权限。' })
  rename.mock.restore()
  assert.equal(store.snapshot(), good)
  assert.deepEqual(fs.readFileSync(env.cache), previous)
  assert.deepEqual(fs.readdirSync(env.dir), ['lexicon.json'])
})

test('损坏、截断或过大缓存回退内置词库，下一次检查可恢复', async t => {
  const env = fixture(t)
  const good = await env.start().check()
  const tampered = fs.readFileSync(env.cache, 'utf8').replace('强化0', '修改0')
  for (const contents of [tampered, '{', ' '.repeat(512 * 1024 + 1)]) {
    fs.writeFileSync(env.cache, contents)
    assert.deepEqual(env.start().snapshot(), { ...base, checkedAt: 0 })
  }
  assert.deepEqual(await env.start().check(), good)
})
