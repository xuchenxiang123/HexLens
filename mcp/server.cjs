#!/usr/bin/env node
'use strict'

const { once } = require('node:events')
const { tools, call } = require('./tools.cjs')
const SERVER = { name: 'hexlens', version: '0.2.0' }
const CAPABILITIES = { tools: { listChanged: false } }
const LEGACY = ['2025-11-25', '2025-06-18']
const MODERN = '2026-07-28'
const VERSION = 'io.modelcontextprotocol/protocolVersion'
const CAP = 'io.modelcontextprotocol/clientCapabilities'
const META = { 'io.modelcontextprotocol/serverInfo': SERVER }
const LIMIT = 64 * 1024
const object = v => !!v && typeof v === 'object' && !Array.isArray(v)
const error = (id, code, message, data) => ({ jsonrpc: '2.0', id, error: { code, message, data } })
const invalid = id => error(id, -32602, '请求参数不符合 MCP 规范。')
let legacy = 'new'

function dispatch(msg) {
  if (!object(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string')
    return error(null, -32600, '无效的 JSON-RPC 请求。')
  const { method, id, params = {} } = msg
  // 通知只改变旧版握手阶段。工具同步处理，不排队、不记录用户或对局信息。
  if (!Object.hasOwn(msg, 'id')) {
    if (method === 'notifications/initialized' && legacy === 'pending' && object(params)) legacy = 'ready'
    return
  }
  if (!(Number.isSafeInteger(id) || (typeof id === 'string' && id.length <= 256)))
    return error(null, -32600, '无效的请求编号。')
  if (!object(params) || (params._meta !== undefined && !object(params._meta))) return invalid(id)
  const meta = params._meta || {}
  const modern = VERSION in meta || CAP in meta || method === 'server/discover'
  // 2026-07-28 逐次校验协议信息。新版调用无需先 initialize，也不继承旧会话。
  if (modern) {
    if (typeof meta[VERSION] !== 'string' || !object(meta[CAP])) return invalid(id)
    if (meta[VERSION] !== MODERN) {
      const data = { supported: [MODERN, ...LEGACY] }
      if (/^\d{4}-\d{2}-\d{2}$/.test(meta[VERSION])) data.requested = meta[VERSION]
      return error(id, -32022, 'Unsupported protocol version', data)
    }
  }
  const ok = result => ({ jsonrpc: '2.0', id, result: modern ? { resultType: 'complete', _meta: META, ...result } : result })
  const cache = modern ? { ttlMs: 60000, cacheScope: 'private' } : {}
  if (method === 'server/discover') return ok({ supportedVersions: [MODERN, ...LEGACY], capabilities: CAPABILITIES, ...cache })
  if (method === 'initialize' && !modern) {
    if (legacy !== 'new' || typeof params.protocolVersion !== 'string' ||
        !object(params.capabilities) || !object(params.clientInfo) ||
        typeof params.clientInfo.name !== 'string' || typeof params.clientInfo.version !== 'string') return invalid(id)
    legacy = 'pending'
    return ok({ protocolVersion: LEGACY.includes(params.protocolVersion) ? params.protocolVersion : LEGACY[0],
      serverInfo: SERVER, capabilities: CAPABILITIES })
  }
  if (method === 'ping') return ok({})
  if (!modern && legacy !== 'ready') return invalid(id)
  if (method === 'tools/list') {
    if (params.cursor !== undefined && params.cursor !== '') return invalid(id)
    return ok({ tools, ...cache })
  }
  if (method === 'tools/call') {
    if (typeof params.name !== 'string' || (params.arguments !== undefined && !object(params.arguments))) return invalid(id)
    const value = call(params.name, params.arguments || {})
    return value ? ok(value) : error(id, -32602, '找不到该工具，请使用 tools/list 查询。')
  }
  return error(id, -32601, '未支持的方法。')
}

const decoder = new TextDecoder('utf-8', { fatal: true })
function parse(line) {
  if (!line) return error(null, -32600, '单条消息不得超过 64 KiB。')
  let message
  try { message = JSON.parse(decoder.decode(line)) }
  catch { return error(null, -32700, '无效的 UTF-8 JSON。') }
  try { return dispatch(message) }
  catch { return error(message.id, -32603, '本机计算失败，请核对程序和数据版本。') }
}

// 按字节限长，避免无换行输入令内存持续增长。超长行只报错一次，随后恢复解析。
async function run() {
  let size = 0
  const buffer = Buffer.alloc(LIMIT)
  const send = async () => {
    const reply = parse(size > LIMIT ? null : buffer.subarray(0, size))
    size = 0
    if (reply && !process.stdout.write(JSON.stringify(reply) + '\n')) await once(process.stdout, 'drain')
  }
  for await (const chunk of process.stdin) {
    let pos = 0
    while (pos < chunk.length) {
      const newline = chunk.indexOf(10, pos)
      const end = newline === -1 ? chunk.length : newline
      if (size + end - pos <= LIMIT) chunk.copy(buffer, size, pos, end)
      size = Math.min(LIMIT + 1, size + end - pos)
      if (newline === -1) break
      await send()
      pos = end + 1
    }
  }
  if (size) await send()
}

process.stdout.on('error', () => { process.exitCode = 1; process.stdin.destroy() })
run().catch(() => { process.exitCode = 1 })
