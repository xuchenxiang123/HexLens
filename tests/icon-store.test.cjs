'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { createIconStore } = require('../app/icon-store.cjs')

// 透明单像素 PNG，仅检查传输和解码边界。测试不需要内置特征文件或真实网络。
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
const feature = Buffer.alloc(128, 77).toString('base64')
const root = 'https://raw.communitydragon.org/16.24/plugins/rcp-be-lol-game-data/global/'
const prefix = '/lol-game-data/assets/'
const key = 'assets/ux/kiwi/augments/icons/glasscannon_large.png'
const entries = [{ id: 2099, name: '飞升仪式' }, { id: 1325, name: '玻璃大炮' }]
const current = { patch: '16.24', release: 29, entries }
const hash = obj => createHash('sha256').update(JSON.stringify(obj)).digest('hex')
const catalogHash = hash([[1325, '玻璃大炮'], [2099, '飞升仪式']])
const index = { patch: '16.24', release: 29, catalogHash, groups: [{ ids: [2099, 1325], key, feature }] }
const rows = entries.map(({ id, name }) => ({
  id, nameTRA: name, augmentLargeIconPath: prefix + 'ASSETS/UX/Kiwi/Augments/Icons/GlassCannon_large.png'
}))

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hexlens-icons-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const env = { dir, cache: path.join(dir, 'icon-index.json'), calls: [], time: 100000, rows }
  env.start = (overrides = {}) => createIconStore(dir, {
    now: () => env.time,
    request: async (url, options) => {
      env.calls.push({ url, options })
      if (env.respond) return env.respond(url, options)
      return url.endsWith('.json') ? Response.json(env.rows) : new Response(png)
    },
    decode: bytes => {
      if (!bytes.equals(png)) throw new Error('unexpected bytes')
      return feature
    },
    bundled: null, ...overrides
  })
  return env
}

function many(count) {
  const entries = Array.from({ length: count }, (_, i) => ({ id: 1000 + i, name: '强化' + i }))
  const rows = entries.map(({ id, name }, i) => ({
    id, nameTRA: name, augmentLargeIconPath: prefix +
      (i % 2 ? 'assets/maps/particles/kiwi/' : 'assets/ux/cherry/augments/icons/') + id + '_large.png'
  }))
  return { target: { ...current, entries }, rows }
}

test('内置索引按补丁、编号、名称和发布序号匹配，词序变化和同版后续发布不触网', async t => {
  const env = fixture(t)
  const store = env.start({ bundled: structuredClone(index) })
  const hit = await store.check({ ...current, entries: entries.toReversed(), release: 31 }, true)
  assert.deepEqual(hit, index)
  assert.equal(hit, store.read(current))
  assert.throws(() => hit.groups[0].ids.pop(), TypeError)
  assert.equal(store.read({ ...current, patch: '17.1', release: 30 }), null)
  assert.equal(store.read({ ...current, release: 28 }), null)
  assert.equal(store.read({ ...current, entries: [entries[0], { id: 1325, name: '改名' }] }), null)
  assert.equal(store.read({ ...current, entries: [entries[0], { id: 1326, name: '玻璃大炮' }] }), null)
  assert.equal(env.calls.length, 0)
})

test('损坏的内置特征、缺项、重复或多余 ID、重复路径均不得命中', t => {
  const env = fixture(t)
  const first = index.groups[0]
  for (const groups of [
    [], [{ ...first, ids: [1325] }], [{ ...first, ids: [1325, 1325] }], [{ ...first, ids: [2099, 1325, 9] }],
    [{ ...first, ids: [2099, 9] }], [{ ...first, feature: ' '.repeat(172) }], [{ ...first, key: '../evil.png' }],
    [{ ...first, feature: Buffer.alloc(128).toString('base64') }],
    [{ ...first, ids: [2099] }, { ...first, ids: [1325] }]
  ]) assert.equal(env.start({ bundled: { ...index, groups } }).read(current), null)
})

test('并发请求只同步一次，共用图标保留两张卡，落盘只有特征，重启可复用', async t => {
  const env = fixture(t)
  env.rows = [...rows, { id: 2, nameTRA: '其他模式', augmentLargeIconPath: 'https://other.invalid' }]
  const store = env.start()
  assert.equal(store.read(current), null)
  const [a, b] = await Promise.all([store.check(current), store.check(current, true)])
  assert.equal(a, b)
  assert.deepEqual(a, index)
  assert.deepEqual(await env.start().check(current), index)
  assert.deepEqual(env.calls.map(x => x.url), [root + 'zh_cn/v1/cherry-augments.json', root + 'default/' + key])
  for (const { options } of env.calls) {
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'error')
    assert.equal(options.body, undefined)
    assert.ok(options.signal instanceof AbortSignal)
  }
  assert.deepEqual(fs.readdirSync(env.dir), ['icon-index.json'])
  assert.equal(fs.readFileSync(env.cache, 'utf8').includes('iVBOR'), false)
  assert.equal(env.start().read({ ...current, patch: '17.1' }), null)
})

test('禁止错误版本、路径注入、同 ID 改名、目录缺项和重复卡，校验通过前不取图', async t => {
  const env = fixture(t)
  for (const patch of ['../17.1', '16.2?x=1', '16.24/', 'latest']) {
    await assert.rejects(env.start().check({ ...current, patch }), /图标/)
  }
  assert.equal(env.calls.length, 0)
  for (const bad of [
    {}, [], [rows[0]], [...rows, rows[1]], [{ ...rows[0], nameTRA: '改名' }, rows[1]],
    ...['https://other.invalid/a.png', prefix + '../a.png', prefix + key + '?x=1',
      prefix + key.replace('glasscannon', 'sub/../../file'), prefix + key.replace('kiwi', 'other'),
      prefix + key.replace('glasscannon', '%2e%2e')].map(augmentLargeIconPath =>
        [{ ...rows[0], augmentLargeIconPath }, rows[1]])
  ]) {
    env.rows = bad
    await assert.rejects(env.start().check(current), /图标/)
  }
  assert.ok(env.calls.every(c => c.url === root + 'zh_cn/v1/cherry-augments.json'))
  assert.deepEqual(fs.readdirSync(env.dir), [])
})

test('并发上限三路，单个请求失败时取消其余下载，不生成半份索引', async t => {
  const env = fixture(t)
  const batch = many(12)
  let inFlight = 0, peak = 0, stopped = 0
  env.respond = async (url, { signal }) => {
    if (url.endsWith('.json')) return Response.json(batch.rows)
    peak = Math.max(peak, ++inFlight)
    try {
      await new Promise(resolve => setImmediate(resolve))
      return new Response(png)
    } finally { inFlight-- }
  }
  const store = env.start()
  assert.equal((await store.check(batch.target)).groups.length, 12)
  assert.equal(peak, 3)
  const saved = fs.readFileSync(env.cache)
  env.respond = (url, { signal }) => {
    if (url.endsWith('.json')) return Response.json(batch.rows)
    if (url.endsWith('1002_large.png')) return new Response('private', { status: 503 })
    return new Promise((_, reject) => {
      signal.addEventListener('abort', () => { stopped++; reject(signal.reason) }, { once: true })
    })
  }
  const next = { ...batch.target, patch: '17.1', release: 30 }
  await assert.rejects(store.check(next), /暂不可用/)
  assert.equal(stopped, 2)
  assert.equal(store.read(next), null)
  assert.equal(store.read(batch.target).groups.length, 12)
  assert.deepEqual(fs.readFileSync(env.cache), saved)
})

test('失败后每日自动限频，手动等待 10 秒可重试，原始错误不回显', async t => {
  const env = fixture(t)
  const store = env.start()
  env.respond = () => { throw new Error('private-user-info') }
  await assert.rejects(store.check(current), { message: '无法连接图标服务，请检查网络。' })
  env.time += 86400000 - 1
  await assert.rejects(store.check(current), /网络/)
  assert.equal(env.calls.length, 1)
  env.time++
  await assert.rejects(store.check(current), /网络/)
  assert.equal(env.calls.length, 2)
  await assert.rejects(store.check(current, true), /10 秒/)
  env.time += 10000
  env.respond = null
  assert.deepEqual(await store.check(current, true), index)
})

test('日常断网时旧版仍能命中，升级或改名不混用旧索引，恢复联网后再同步', async t => {
  const env = fixture(t)
  await env.start().check(current)
  env.time += 86400000
  env.respond = () => { throw new Error('offline') }
  const store = env.start()
  assert.deepEqual(await store.check({ ...current, release: 30 }), index)
  assert.equal(env.calls.length, 2)
  const changed = { ...current, release: 31, entries: [entries[0], { id: 1325, name: '新卡名' }] }
  await assert.rejects(store.check(changed), /网络/)
  assert.equal(store.read(changed), null)
  assert.deepEqual(store.read(current), index)
  assert.deepEqual(env.start().read(current), index)
  env.time += 86400000
  env.respond = null
  env.rows = [rows[0], { ...rows[1], nameTRA: '新卡名' }]
  const refreshed = await store.check(changed)
  assert.notEqual(refreshed.catalogHash, index.catalogHash)
  assert.equal(store.read(current), null)
  assert.deepEqual(env.start().read(changed), refreshed)
})

test('文字词库在下载期间升级，旧请求先被取消，只有新数据落盘', async t => {
  const env = fixture(t)
  const store = env.start()
  let cancelled = false
  env.respond = (url, { signal }) => {
    if (url.startsWith(root)) return new Promise((_, reject) => {
      signal.addEventListener('abort', () => { cancelled = true; reject(signal.reason) }, { once: true })
    })
    if (!cancelled) throw new Error('旧版请求尚未停止')
    return url.endsWith('.json') ? Response.json(rows) : new Response(png)
  }
  const old = store.check(current)
  const next = { ...current, patch: '17.1', release: 30 }
  const fresh = store.check(next)
  await assert.rejects(old, /版本已切换/)
  assert.equal((await fresh).release, 30)
  assert.equal(env.start().read(current), null)
  assert.equal(env.start().read(next).patch, '17.1')
})

test('重定向、过长目录、无长度超大流和 PNG 尺寸异常在解码前被拦截', async t => {
  const env = fixture(t)
  let decoded = false
  const start = () => env.start({ decode: () => { decoded = true; return feature } })
  env.respond = () => new Response('private', { status: 302, headers: { location: 'https://example.invalid' } })
  await assert.rejects(start().check(current), /暂不可用/)
  env.respond = () => new Response('', { headers: { 'content-length': 1024 * 1024 + 1 } })
  await assert.rejects(start().check(current), /大小/)
  const huge = Buffer.from(png)
  huge.writeUInt32BE(10000, 16)
  for (const value of [Buffer.alloc(256 * 1024 + 1), huge, png.subarray(0, -1), Buffer.from('private')]) {
    env.respond = url => url.endsWith('.json') ? Response.json(rows) : new Response(value)
    await assert.rejects(start().check(current), /大小|尺寸/)
  }
  assert.equal(decoded, false)
})

test('多张图累计下载不超过 16 MiB，超限不落盘', async t => {
  const env = fixture(t)
  const batch = many(65)
  const large = Buffer.concat([png.subarray(0, -12), Buffer.alloc(256 * 1024 - png.length), png.subarray(-12)])
  env.respond = url => url.endsWith('.json') ? Response.json(batch.rows) : new Response(large)
  await assert.rejects(env.start({ decode: () => feature }).check(batch.target), /大小/)
  assert.deepEqual(fs.readdirSync(env.dir), [])
})

test('超时、解码失败和非 128 字节特征全部拒绝', async t => {
  const env = fixture(t)
  const timeout = t.mock.method(AbortSignal, 'timeout', () => AbortSignal.abort(new DOMException('private', 'TimeoutError')))
  await assert.rejects(env.start().check(current), /超时/)
  assert.deepEqual(timeout.mock.calls.map(c => c.arguments[0]), [180000, 15000])
  timeout.mock.restore()
  await assert.rejects(env.start({ decode: () => { throw new Error('private-path') } }).check(current),
    { message: '图标解析失败，可继续使用文字识别。' })
  for (const n of [127, 129]) {
    await assert.rejects(env.start({ decode: () => Buffer.alloc(n).toString('base64') }).check(current), /特征/)
  }
  assert.deepEqual(fs.readdirSync(env.dir), [])
})

test('写入失败保留旧索引，校验缓存摘要，损坏或超大缓存可安全回退', async t => {
  const env = fixture(t)
  const store = env.start()
  await store.check(current)
  const saved = fs.readFileSync(env.cache)
  const rename = t.mock.method(fs, 'renameSync', () => { throw new Error('private-path') })
  await assert.rejects(store.check({ ...current, patch: '17.1', release: 30 }), /写入失败/)
  rename.mock.restore()
  assert.deepEqual(fs.readdirSync(env.dir), ['icon-index.json'])
  assert.deepEqual(fs.readFileSync(env.cache), saved)
  assert.deepEqual(store.read(current), index)
  const tampered = JSON.parse(saved)
  tampered.value.groups[0].feature = Buffer.alloc(128, 5).toString('base64')
  for (const value of [JSON.stringify(tampered), '{', ' '.repeat(512 * 1024 + 1)]) {
    fs.writeFileSync(env.cache, value)
    assert.equal(env.start().read(current), null)
    assert.deepEqual(env.start({ bundled: index }).read(current), index)
  }
})
