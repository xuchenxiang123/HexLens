'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { ask, providers, UserError, vault } = require('../app/ai.cjs')

// 模拟系统密钥库，仅在临时目录里保存测试编号。测试不使用真实密钥或网络。
function mockVault(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hexlens-test-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const entries = new Map()
  const safe = {
    isAsyncEncryptionAvailable: async () => true,
    getSelectedStorageBackend: () => 'mock',
    async encryptStringAsync(value) {
      const ticket = 'test-ticket-' + entries.size
      entries.set(ticket, value)
      return Buffer.from(ticket)
    },
    async decryptStringAsync(buffer) {
      return { result: entries.get(buffer.toString()) }
    }
  }
  return { dir, safe, store: vault(dir, safe) }
}

const input = (id = 'openai') => ({
  id, model: providers[id].model, snapshot: '己方英雄为亚索', question: '如何选装备？'
})
const response = content => Response.json({ choices: [{ message: { content } }] })
const invalid = error => error instanceof UserError
const fakeStore = { get: async id => 'test-only-' + id }

test('仅在请求期间读取指定服务商的密钥，状态中不包含明文', async t => {
  const { dir, store } = mockVault(t)
  for (const id of ['openai', 'gemini']) {
    await store.update({ id, key: 'test-only-' + id })
  }
  const state = store.status()
  assert.equal(state.openai.ready, true)
  assert.equal(state.gemini.saved, false)
  assert.equal(state.deepseek.ready, false)
  assert.equal(state.ollama.ready, true)
  assert.doesNotMatch(JSON.stringify(state), /test-only-/)
  assert.deepEqual(fs.readdirSync(dir), [])
  assert.equal(await store.get('gemini'), 'test-only-gemini')
  assert.equal(await store.get('openai'), 'test-only-openai')
  await assert.rejects(store.get('deepseek'), invalid)
  assert.equal(await store.get('ollama'), '')
})

test('从持久保存切换到会话及删除，已保存的旧值不再生效', async t => {
  const { dir, safe, store } = mockVault(t)
  const id = 'deepseek'
  await store.update({ id, key: 'test-old', save: true })
  assert.equal(store.status().deepseek.saved, true)
  assert.equal(await vault(dir, safe).get(id), 'test-old')
  assert.equal(fs.readdirSync(dir).length, 1)
  assert.doesNotMatch(fs.readFileSync(path.join(dir, fs.readdirSync(dir)[0]), 'utf8'), /test-old/)
  await store.update({ id, key: 'test-new', save: false })
  assert.equal(await store.get(id), 'test-new')
  assert.deepEqual(fs.readdirSync(dir), [])
  await assert.rejects(vault(dir, safe).get(id), invalid)
  await store.update({ id, key: '' })
  await assert.rejects(store.get(id), invalid)
})

test('加密不可用时停止保存，解密失败时隐藏底层异常', async t => {
  const { dir, safe, store } = mockVault(t)
  const config = { id: 'gemini', key: 'test-saved', save: true }
  await store.update(config)
  safe.isAsyncEncryptionAvailable = async () => false
  await assert.rejects(store.update({ ...config, key: 'test-replacement' }), invalid)
  assert.equal(await vault(dir, safe).get(config.id), config.key)
  safe.decryptStringAsync = async () => { throw new Error('private-test-value') }
  await assert.rejects(store.get(config.id), e => invalid(e) && !e.message.includes('private-test-value'))
})

test('服务商、模型、密钥及快照不合法时拒绝发送', async t => {
  const { store } = mockVault(t)
  let sent = 0
  const request = async () => { sent++; return response('无效') }
  for (const invalidInput of [
    { id: 'unknown' }, { id: 'constructor' }, { id: '../x' },
    { model: 'https://example.invalid/' }, { model: '' },
    { snapshot: '' }, { snapshot: '甲'.repeat(16001) }, { question: '乙'.repeat(361) }
  ]) {
    await assert.rejects(ask({ ...input(), ...invalidInput }, fakeStore, request), invalid)
  }
  for (const key of ['test value', 'test\nvalue', 'a'.repeat(1025), {}])
    await assert.rejects(store.update({ id: 'gemini', key }), invalid)
  await assert.rejects(ask(input(), store, request), invalid)
  assert.equal(sent, 0)
})

test('请求绑定预设服务商，禁止跳转，Ollama 不附带任何授权头', async () => {
  const hosts = {
    openai: 'https://api.openai.com',
    gemini: 'https://generativelanguage.googleapis.com',
    deepseek: 'https://api.deepseek.com',
    ollama: 'http://127.0.0.1:11434'
  }
  for (const [id, origin] of Object.entries(hosts)) {
    const calls = []
    const request = async (url, options) => {
      calls.push({ url, options })
      return response(id === 'ollama' ? ' 本地回复 ' : ' 回复 test-only-' + id)
    }
    const answer = await ask({ ...input(id), url: 'https://example.invalid/' }, fakeStore, request)
    assert.equal(calls.length, 1)
    const { url, options } = calls[0]
    assert.equal(new URL(url).origin, origin)
    assert.equal(options.redirect, 'error')
    assert.equal(options.credentials, 'omit')
    assert.equal(options.method, 'POST')
    assert.equal(options.headers.Authorization, id === 'ollama' ? undefined : 'Bearer test-only-' + id)
    assert.doesNotMatch(options.body, /test-only-/)
    const body = JSON.parse(options.body)
    assert.equal(body.model, input(id).model)
    assert.match(body.messages.at(-1).content, /亚索/)
    assert.match(body.messages.at(-1).content, /如何选装备/)
    assert.match(answer, /回复/)
    assert.doesNotMatch(answer, /test-only-/)
  }
})

test('服务错误、网络错误、异常模型结果不回显正文及密钥，不自动重试', async () => {
  for (const reply of [
    () => new Response('test-only-openai', { status: 401 }),
    () => new Response('test-only-openai', { status: 429 }),
    () => new Response('test-only-openai', { status: 503 }),
    () => { throw new Error('test-only-openai') },
    () => new Response('invalid JSON test-only-openai'),
    () => response('  '),
    () => response(null),
    () => Response.json({ choices: [] })
  ]) {
    let calls = 0
    const request = async () => { calls++; return reply() }
    await assert.rejects(ask(input(), fakeStore, request), e => invalid(e) && !e.message.includes('test-only-'))
    assert.equal(calls, 1)
  }
})

test('响应累计超过 512 KiB 时停止读取并取消流', async () => {
  let cancelled = false
  const stream = new ReadableStream({
    pull(controller) { controller.enqueue(new Uint8Array(128 * 1024)) },
    cancel() { cancelled = true }
  })
  await assert.rejects(ask(input(), fakeStore, async () => new Response(stream)),
    e => invalid(e) && /过长/.test(e.message))
  assert.equal(cancelled, true)
})

test('取消信号传给服务请求，失败后不重发', async () => {
  const controller = new AbortController()
  let calls = 0
  const request = async (_url, { signal }) => {
    calls++
    const pending = new Promise((_, reject) => signal.addEventListener('abort',
      () => reject(signal.reason), { once: true }))
    controller.abort()
    return pending
  }
  await assert.rejects(ask(input(), fakeStore, request, controller.signal),
    e => invalid(e) && /取消/.test(e.message))
  assert.equal(calls, 1)
})

test('计时器触发时明确区分超时与手动取消', async t => {
  const deadline = new AbortController()
  t.mock.method(AbortSignal, 'timeout', () => deadline.signal)
  const request = async (_url, { signal }) => {
    deadline.abort()
    signal.throwIfAborted()
  }
  await assert.rejects(ask(input(), fakeStore, request, new AbortController().signal),
    e => invalid(e) && /超过|超时/.test(e.message))
})
