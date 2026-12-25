'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { createHash, randomUUID } = require('node:crypto')

const DAY = 86400000
const MAX_ENTRIES = 800
const KIB = 1024
const ICON = /^assets\/(?:ux\/(?:kiwi|cherry)\/augments\/icons|maps\/particles\/kiwi)\/[a-z0-9_-]{1,128}\.png$/
const sha256 = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const positive = n => Number.isSafeInteger(n) && n > 0
const version = value => typeof value?.patch === 'string' &&
  /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/.test(value.patch) && positive(value.release)

class IconError extends Error {}
function ensure(condition, message = '图标索引无效，已保留原有数据。') {
  if (!condition) throw new IconError(message)
}

function targetOf(snapshot) {
  ensure(version(snapshot) && Array.isArray(snapshot.entries) &&
    snapshot.entries.length && snapshot.entries.length <= MAX_ENTRIES)
  const { patch, release } = snapshot
  const entries = new Map(), names = new Set()
  for (const row of snapshot.entries) {
    ensure(positive(row?.id) && !entries.has(row.id) && typeof row.name === 'string' &&
      row.name.length <= 80 && row.name.trim() === row.name && row.name && !names.has(row.name))
    entries.set(row.id, row.name)
    names.add(row.name)
  }
  const catalogHash = sha256([...entries].sort(([a], [b]) => a - b))
  return { patch, release, catalogHash, entries }
}

function featureOk(value) {
  if (typeof value !== 'string' || value.length !== 172) return false
  const bytes = Buffer.from(value, 'base64')
  // 前 124 字节是匹配器要归一化的形状向量。全零时不可用，即使颜色字段有效。
  return bytes.length === 128 && bytes.toString('base64') === value && bytes.subarray(0, 124).some(n => n !== 0)
}

// 一个路径可代表多张卡。校验时要求每个 ID 恰好出现一次，不把同图卡合并为单个 ID。
function validate(index) {
  ensure(version(index) && typeof index.catalogHash === 'string' && /^[a-f0-9]{64}$/.test(index.catalogHash) &&
    Array.isArray(index.groups) && index.groups.length && index.groups.length <= MAX_ENTRIES)
  const { patch, release, catalogHash } = index
  const seen = new Set(), keys = new Set()
  const groups = index.groups.map(group => {
    ensure(typeof group?.key === 'string' && ICON.test(group.key) && !keys.has(group.key))
    const { ids, key, feature } = group
    ensure(featureOk(feature) && Array.isArray(ids) && ids.length && ids.length + seen.size <= MAX_ENTRIES)
    keys.add(key)
    for (const id of ids) {
      ensure(positive(id) && !seen.has(id))
      seen.add(id)
    }
    return Object.freeze({ ids: Object.freeze([...ids]), key, feature })
  })
  return Object.freeze({ patch, release, catalogHash, groups: Object.freeze(groups) })
}

function matches(index, target) {
  if (!index || index.patch !== target.patch || index.release > target.release ||
      index.catalogHash !== target.catalogHash) return false
  let count = 0
  for (const { ids } of index.groups) {
    count += ids.length
    if (!ids.every(id => target.entries.has(id))) return false
  }
  return count === target.entries.size
}

function load(file) {
  const stat = fs.lstatSync(file)
  ensure(stat.isFile() && stat.size <= 512 * KIB)
  const { value, checksum } = JSON.parse(fs.readFileSync(file, 'utf8'))
  ensure(sha256(value) === checksum)
  return validate(value)
}

function save(file, value) {
  const tmp = file + '.' + randomUUID() + '.tmp'
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const json = JSON.stringify({ value, checksum: sha256(value) })
    fs.writeFileSync(tmp, json, { flag: 'wx', mode: 0o600, flush: true })
    fs.renameSync(tmp, file)
  } catch {
    try { fs.rmSync(tmp, { force: true }) } catch { /* 保留原写入错误。 */ }
    throw new IconError('图标缓存写入失败，请检查存储空间和写入权限。')
  }
}

function plan(bytes, target) {
  let rows
  try { rows = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) }
  catch { throw new IconError('图标目录无法解析，请稍后重试。') }
  const message = '该版本图标与本机词库尚未对齐，可继续使用文字识别。'
  ensure(Array.isArray(rows) && rows.length <= 4096, message)
  const grouped = new Map(), seen = new Set()
  for (const row of rows) {
    if (!target.entries.has(row?.id)) continue
    ensure(!seen.has(row.id) && row.nameTRA === target.entries.get(row.id), message)
    seen.add(row.id)
    // 仅接受游戏资源路径，绝不直接请求远端清单提供的地址。
    const source = row.augmentLargeIconPath
    ensure(typeof source === 'string' && /^\/lol-game-data\/assets\/[a-zA-Z0-9_/.-]+$/.test(source))
    const key = source.slice('/lol-game-data/assets/'.length).toLowerCase()
    ensure(ICON.test(key))
    if (!grouped.has(key)) grouped.set(key, { key, ids: [] })
    grouped.get(key).ids.push(row.id)
  }
  ensure(seen.size === target.entries.size, message)
  return [...grouped.values()]
}

function pngOk(bytes) {
  if (bytes.length < 45 || bytes.subarray(0, 16).toString('hex') !== '89504e470d0a1a0a0000000d49484452' ||
      bytes.subarray(-12).toString('hex') !== '0000000049454e44ae426082') return false
  // 在调用系统图像解码器前限制像素量，防止小文件展开为超大位图。
  const side = bytes.readUInt32BE(16)
  return side > 0 && side <= 512 && side === bytes.readUInt32BE(20)
}

async function build(target, request, decode, controller) {
  const { patch, release, catalogHash } = target
  const root = 'https://raw.communitydragon.org/' + patch + '/plugins/rcp-be-lol-game-data/global/'
  const deadline = AbortSignal.any([controller.signal, AbortSignal.timeout(180000)])
  let remaining = 16 * 1024 * KIB
  async function get(relative, cap) {
    const url = root + relative
    const signal = AbortSignal.any([deadline, AbortSignal.timeout(15000)])
    signal.throwIfAborted()
    const response = await request(url, { credentials: 'omit', redirect: 'error', cache: 'no-store', signal })
    const tooLarge = '图标下载超过大小限制，已停止同步。'
    if (response.status !== 200 || response.redirected || (response.url && response.url !== url) || !response.body) {
      await response.body?.cancel()
      throw new IconError('该版本图标暂不可用，请稍后再试。')
    }
    if (Number(response.headers.get('content-length')) > Math.min(cap, remaining)) {
      await response.body.cancel()
      throw new IconError(tooLarge)
    }
    let size = 0
    const chunks = []
    for await (const bytes of response.body) {
      signal.throwIfAborted()
      size += bytes.byteLength
      remaining -= bytes.byteLength
      ensure(size <= cap && remaining >= 0, tooLarge)
      chunks.push(bytes)
    }
    signal.throwIfAborted()
    return Buffer.concat(chunks, size)
  }
  const groups = plan(await get('zh_cn/v1/cherry-augments.json', 1024 * KIB), target)
  let cursor = 0
  async function worker() {
    try {
      while (!deadline.aborted && cursor < groups.length) {
        const group = groups[cursor++]
        const bytes = await get('default/' + group.key, 256 * KIB)
        ensure(pngOk(bytes), '图标文件格式或尺寸异常，已停止同步。')
        try { group.feature = await decode(bytes) }
        catch { throw new IconError('图标解析失败，可继续使用文字识别。') }
        ensure(featureOk(group.feature), '图标特征异常，已停止同步。')
      }
    } catch (err) {
      // 第一个错误立即取消同批请求，等所有任务退出后再向调用方返回该错误。
      controller.abort(err)
    }
  }
  await Promise.all(Array.from({ length: Math.min(groups.length, 3) }, worker))
  deadline.throwIfAborted()
  return validate({ patch, release, catalogHash, groups })
}

function createIconStore(dir, { request = globalThis.fetch, decode, now = Date.now, bundled } = {}) {
  const file = path.join(dir, 'icon-index.json')
  let shipped, cached, pending, failure
  // 任何一个索引损坏都不影响另一个来源，也不能妨碍文字识别启动。
  try { shipped = validate(bundled === undefined ? require('./icon-index.json') : bundled) } catch { shipped = null }
  try { cached = load(file) } catch { cached = null }

  function lookup(target) {
    return matches(shipped, target) ? shipped : matches(cached, target) ? cached : null
  }
  function read(snapshot) {
    try { return lookup(targetOf(snapshot)) } catch { return null }
  }
  async function check(snapshot, force = false) {
    const target = targetOf(snapshot)
    const hit = lookup(target)
    if (hit) return hit
    const key = [target.patch, target.release, target.catalogHash].join('/')
    if (pending) {
      if (pending.key === key) return pending.result
      // 文字词库可以在图标下载期间升级。等旧请求退出后再开新请求，不能叠加两批并发。
      ensure(target.release > pending.release, '正在同步另一版图标，请稍后再试。')
      pending.controller.abort(new IconError('词库版本已切换，已停止旧版图标同步。'))
      await Promise.allSettled([pending.result])
      return check(snapshot, force)
    }
    if (failure?.key === key) {
      const elapsed = now() - failure.time
      if (!force && elapsed >= 0 && elapsed < DAY) throw failure.error
      ensure(elapsed < 0 || elapsed >= 10000, '请等待 10 秒再重试图标同步。')
    }
    ensure(typeof decode === 'function', '本机图标解码不可用。')
    const controller = new AbortController()
    const result = build(target, request, decode, controller).then(index => {
      controller.signal.throwIfAborted()
      ensure(matches(index, target))
      save(file, index)
      cached = index
      failure = undefined
      return index
    }).catch(err => {
      const error = err instanceof IconError ? err : new IconError(err?.name === 'TimeoutError'
        ? '图标下载超时，请稍后重试。' : '无法连接图标服务，请检查网络。')
      failure = { key, time: now(), error }
      throw error
    }).finally(() => { pending = undefined })
    pending = { key, release: target.release, controller, result }
    return result
  }
  return { read, check }
}

module.exports = { createIconStore }
