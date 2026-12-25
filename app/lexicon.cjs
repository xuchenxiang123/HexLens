'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { createHash, randomUUID } = require('node:crypto')

const REPO = 'https://raw.githubusercontent.com/czgreat/aramhex-data'
const LIMIT = { 'latest.json': 64 * 1024, 'meta.json': 128 * 1024, 'augments.json': 256 * 1024 }
const DAY = 24 * 60 * 60 * 1000
const sha256 = input => createHash('sha256').update(input).digest('hex')
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const positive = value => Number.isSafeInteger(value) && value > 0
class LexiconError extends Error {}
function ensure(ok, message = '词库数据格式异常，已保留原词库。') {
  if (!ok) throw new LexiconError(message)
}

function decode(bytes) {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    const result = JSON.parse(text)
    // JSON.parse 会静默覆盖重复键。逐对象检查原始键，包括转义后相同的 ID。
    const stack = []
    for (const token of text.matchAll(/[{}]|"(?:[^"\\]|\\.)*"(\s*:)?/g)) {
      if (token[0] === '{') stack.push(new Set())
      else if (token[0] === '}') stack.pop()
      else if (token[1]) {
        const key = JSON.parse(token[0].slice(0, -1))
        const keys = stack.at(-1)
        ensure(!keys.has(key), '词库数据出现重复字段，已保留原词库。')
        keys.add(key)
      }
    }
    ensure(object(result))
    return result
  } catch (err) {
    if (err instanceof LexiconError) throw err
    throw new LexiconError('词库文件无法解析，已保留原词库。')
  }
}

function version(patch, release, current) {
  ensure(typeof patch === 'string' && /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/.test(patch) && positive(release))
  if (!current) return
  const [major, minor] = patch.split('.').map(Number)
  const [prevMajor, prevMinor] = current.patch.split('.').map(Number)
  const delta = major - prevMajor || minor - prevMinor
  ensure(delta >= 0 && release >= current.release && (release > current.release || !delta),
    '词库版本较旧或发布序号冲突，已保留原词库。')
}

function snapshotOf({ patch, release, entries, checkedAt = 0 }, current) {
  version(patch, release, current)
  ensure(Number.isSafeInteger(checkedAt) && checkedAt >= 0)
  // 16.19–16.24 常规样本有 210–238 项。拒绝明显残缺的下载，并与 OCR 的 800 项上限一致。
  const minimum = current && release > current.release ? 100 : 1
  ensure(Array.isArray(entries) && entries.length >= minimum && entries.length <= 800,
    '词库条目数异常，已保留原词库。')
  const ids = new Set(), names = new Set()
  const clean = entries.map(row => {
    ensure(object(row))
    const { id, name } = row
    ensure(positive(id) && typeof name === 'string' && name.length <= 80 && name.trim() === name &&
      /[\p{L}\p{N}]/u.test(name) && !/[<>\p{C}\p{Zl}\p{Zp}\uFFFD]/u.test(name))
    const key = name.normalize('NFKC').toLowerCase()
    ensure(!ids.has(id) && !names.has(key), '词库名称或编号重复，已保留原词库。')
    ids.add(id)
    names.add(key)
    return Object.freeze({ id, name })
  })
  return Object.freeze({ patch, release, entries: Object.freeze(clean), checkedAt })
}

function manifestInfo(data, current) {
  const { patch, seq, files, snapshot_at } = data
  version(patch, seq, current)
  ensure(data.schema_version === 1 && data.mode === 'normal' && data.path === 'patches/' + patch + '/normal')
  ensure(typeof snapshot_at === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(snapshot_at)
    && Number.isFinite(Date.parse(snapshot_at)) && object(files))
  for (const file of ['meta.json', 'augments.json']) {
    const entry = files[file]
    ensure(object(entry) && positive(entry.size) && entry.size <= LIMIT[file] &&
      typeof entry.sha256 === 'string' && /^[0-9a-f]{64}$/.test(entry.sha256))
  }
  // 不使用清单中的任何外部地址。两个文件锁定到同一发布标签。
  return REPO + '/data-v' + seq + '/patches/' + patch + '/normal/'
}

async function download(request, signal, root, file, expected) {
  const url = root + file
  signal.throwIfAborted()
  const response = await request(url, { redirect: 'error', credentials: 'omit', cache: 'no-store', signal })
  const limit = expected?.size ?? LIMIT[file]
  const length = Number(response.headers.get('content-length'))
  const sizeError = '词库文件大小不符，已保留原词库。'
  if (response.status !== 200 || response.redirected || (response.url && response.url !== url) || length > limit) {
    await response.body?.cancel()
    throw new LexiconError(length > limit ? sizeError : '词库服务暂时不可用，请稍后重试。')
  }
  ensure(response.body)
  const chunks = []
  let size = 0
  // 分块时按实际解码字节计数，超过限额即退出迭代并取消剩余传输。
  for await (const chunk of response.body) {
    signal.throwIfAborted()
    size += chunk.byteLength
    ensure(size <= limit, sizeError)
    chunks.push(chunk)
  }
  signal.throwIfAborted()
  const bytes = Buffer.concat(chunks, size)
  if (expected) {
    ensure(size === expected.size, sizeError)
    ensure(sha256(bytes) === expected.sha256, '词库文件校验失败，已保留原词库。')
  }
  return decode(bytes)
}

function load(file, base) {
  try {
    const stat = fs.lstatSync(file)
    if (!stat.isFile() || stat.size > 512 * 1024) return base
    const { value, checksum } = decode(fs.readFileSync(file))
    if (!object(value) || sha256(JSON.stringify(value)) !== checksum) return base
    // 软件升级后内置数据可能已经追上缓存。同一发布只读取检查时间，始终使用内置词条。
    if (value.release === base.release && value.patch === base.patch) {
      return snapshotOf({ ...base, checkedAt: value.checkedAt })
    }
    return snapshotOf(value, base)
  } catch {
    // 缺失、损坏、旧缓存都不妨碍离线启动，首次检查仍然可用。
    return base
  }
}

function save(file, value) {
  const temp = file + '.' + randomUUID() + '.tmp'
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const contents = JSON.stringify({ value, checksum: sha256(JSON.stringify(value)) })
    fs.writeFileSync(temp, contents, { flag: 'wx', mode: 0o600, flush: true })
    fs.renameSync(temp, file)
  } catch {
    try { fs.rmSync(temp, { force: true }) } catch { /* 保留原缓存，仍报告写入失败。 */ }
    throw new LexiconError('无法保存词库，请检查存储空间和写入权限。')
  }
}

function createLexicon(dir, base, { request = globalThis.fetch, now = Date.now } = {}) {
  const file = path.join(dir, 'lexicon.json')
  let current = load(file, snapshotOf(base))
  let pending, attempted, failure

  async function sync() {
    const signal = AbortSignal.timeout(15000)
    try {
      const manifest = await download(request, signal, REPO + '/main/', 'latest.json')
      const root = manifestInfo(manifest, current)
      const { patch, seq: release, files } = manifest
      let entries = current.entries
      if (release > current.release) {
        const meta = await download(request, signal, root, 'meta.json', files['meta.json'])
        ensure(meta.patch === patch && meta.mode === 'normal' && meta.license === 'CC BY-NC 4.0' &&
          meta.snapshot_at === manifest.snapshot_at && meta.files?.['augments.json'] === files['augments.json'].sha256,
          '词库版本、授权或文件清单不符，已保留原词库。')
        const rows = await download(request, signal, root, 'augments.json', files['augments.json'])
        if (meta.rarity_check !== undefined) {
          ensure(meta.rarity_check?.checked_ids === Object.keys(rows).length && meta.rarity_check.mismatches === 0,
            '词库条目数或品质校验不符，已保留原词库。')
        }
        entries = Object.entries(rows).map(([id, row]) => {
          ensure(/^[1-9]\d*$/.test(id) && object(row) && ['gold', 'silver', 'prismatic'].includes(row.rarity))
          return { id: Number(id), name: row.name }
        })
      }
      const next = snapshotOf({ patch, release, entries, checkedAt: now() }, current)
      // 仅在原子替换完成后切换内存快照，失败时磁盘与本局使用的词库均不变。
      save(file, next)
      current = next
      failure = undefined
      return next
    } catch (err) {
      failure = err instanceof LexiconError ? err : new LexiconError(signal.aborted || err?.name === 'TimeoutError'
        ? '词库检查超时，请稍后重试。' : '无法连接词库服务，请检查网络。')
      throw failure
    }
  }

  async function check(force = false) {
    if (pending) return pending
    const time = now()
    const recent = (at, interval) => at !== undefined && time >= at && time - at < interval
    if (!force) {
      if (failure && recent(attempted, DAY)) throw failure
      if (current.checkedAt && recent(current.checkedAt, DAY)) return current
    }
    ensure(!recent(attempted, 10000), '检查过于频繁，请稍等 10 秒再试。')
    attempted = time
    pending = sync().finally(() => { pending = undefined })
    return pending
  }
  return { snapshot: () => current, check }
}

module.exports = { createLexicon }
