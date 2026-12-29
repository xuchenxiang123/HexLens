'use strict';

const https = require('node:https');
const path = require('node:path');
const fs = require('node:fs');
const { execFile } = require('node:child_process');

const MAX_BYTES = 2 * 1024 * 1024;
const TIMEOUT = 2500;
const NO_GAME = '等待进入对局。未检测到本机游戏数据。';
const BAD_DATA = '本机对局数据不完整，请稍后重试。';
const NOT_READY = '等待双方十名英雄加载完成。';
const TIMEOUT_MESSAGE = '本机对局接口超时，请稍后重试。';
const HEX_MODES = new Set(['KIWI', 'KIWI_JADE', 'ARAM_MAYHEM']);

function isHexMode(mode) {
  return typeof mode === 'string' && HEX_MODES.has(mode.toUpperCase());
}

// 每次只读同一帧，避免跨局或断线重连时把两次请求拼到一起。
function requestFrame() {
  return new Promise((resolve, reject) => {
    let ca;
    try {
      // 仅信任 Riot 官方公开根证书，不改变全局 HTTPS 策略。
      ca = fs.readFileSync(path.join(__dirname, 'riotgames.pem'));
    } catch {
      reject(new Error('缺少 Riot 接口证书，请检查本地文件。'));
      return;
    }
    let finished = false;
    let req;
    const timer = setTimeout(() => finish(TIMEOUT_MESSAGE), TIMEOUT);
    function finish(message, data) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (message) {
        req?.destroy();
        reject(new Error(message));
      } else resolve(data);
    }
    try {
      req = https.get({
        hostname: '127.0.0.1', port: 2999, family: 4, path: '/liveclientdata/allgamedata',
        agent: false, ca, rejectUnauthorized: true, headers: { Accept: 'application/json' }
      }, res => {
        res.on('error', () => finish('读取对局时连接中断。'));
        res.on('aborted', () => finish('读取对局时连接中断。'));
        if (res.statusCode !== 200) {
          finish(res.statusCode === 404 ? NO_GAME : '本机对局接口暂时不可用。');
          return;
        }
        let size = 0;
        const chunks = [];
        res.on('data', chunk => {
          if (finished) return;
          size += chunk.length;
          if (size > MAX_BYTES) return finish('本机对局响应过大，已停止读取。');
          chunks.push(chunk);
        });
        res.on('end', () => {
          if (finished) return;
          try {
            finish(null, JSON.parse(Buffer.concat(chunks).toString('utf8')));
          } catch {
            finish(BAD_DATA);
          }
        });
      });
      req.on('error', error => {
        if (error.code === 'ECONNREFUSED') return finish(NO_GAME);
        if (error.code === 'ETIMEDOUT') return finish(TIMEOUT_MESSAGE);
        if (/CERT|TLS|SSL|SELF_SIGNED|ISSUER|UNABLE_TO_VERIFY/.test(error.code || '')) {
          return finish('本机对局证书校验失败，请检查系统时间和游戏版本。');
        }
        finish('本机对局连接中断，请稍后重试。');
      });
    } catch {
      finish('无法连接本机对局接口。');
    }
  });
}

function validLabel(value) {
  return typeof value === 'string' && value.trim() && value.length <= 96 &&
    !/[\p{Cc}<>#]/u.test(value) ? value.trim() : '';
}

function playerRow(p) {
  const name = validLabel(p.championName);
  const en = /^game_character_displayname_([a-z0-9]{1,40})$/i.exec(p.rawChampionName)?.[1] || '';
  const { kills: k, deaths: d, assists: a, creepScore: cs } = p.scores || {};
  if ((!name && !en) || ![k,d,a,cs].every(v => Number.isSafeInteger(v) && v >= 0) ||
      !Array.isArray(p.items) || p.items.length > 24) throw new Error(BAD_DATA);
  const items = [], itemIds = [];
  for (const item of p.items) {
    if (!Number.isSafeInteger(item?.itemID) || item.itemID <= 0) continue;
    const label = validLabel(item.displayName);
    items.push(label || String(item.itemID));
    itemIds.push(item.itemID);
  }
  return { name: name || en, en, k, d, a, cs, items, itemIds };
}

function decodeLive(frame) {
  const { activePlayer, allPlayers, gameData, events } = frame || {};
  const clock = gameData?.gameTime;
  const mode = gameData?.gameMode;
  if (!Number.isFinite(clock) || clock < 0 || typeof mode !== 'string' || !/^[a-z0-9_]{1,48}$/i.test(mode) ||
      !Array.isArray(allPlayers)) throw new Error(BAD_DATA);
  if (Array.isArray(events?.Events) && events.Events.some(e => e?.EventName === 'GameEnd')) {
    throw Object.assign(new Error('本局已结束，等待下一局。'), {code:'GAME_END'});
  }
  // 海克斯自定义局可单人开局。仅返回真实玩家，空位由界面补齐。
  const hex = isHexMode(mode);
  if (!hex && allPlayers.length !== 10) throw new Error(NOT_READY);
  if (!allPlayers.length) throw new Error('等待本局英雄加载完成。');
  if (allPlayers.length > 10 || allPlayers.some(p => !['ORDER', 'CHAOS'].includes(p?.team))) {
    throw new Error(hex ? BAD_DATA : NOT_READY);
  }
  // 姓名仅在本次解析中用于定位自己。新版优先比对完整 ID，避免同名玩家串位。
  const full = p => (typeof p?.riotId === 'string' && p.riotId) ||
    (p?.riotIdGameName && p?.riotIdTagLine ? p.riotIdGameName + '#' + p.riotIdTagLine : '');
  const useFull = full(activePlayer) && allPlayers.some(full);
  const active = allPlayers.filter(p => useFull ? full(p) === full(activePlayer) :
    typeof activePlayer?.summonerName === 'string' && activePlayer.summonerName &&
    p.summonerName === activePlayer.summonerName);
  if (active.length !== 1) throw new Error('暂时无法确定你的英雄，等待下一次读取。');
  const me = active[0];
  const ally = [me, ...allPlayers.filter(p => p !== me && p.team === me.team)];
  const enemy = allPlayers.filter(p => p.team !== me.team);
  if (ally.length > 5 || enemy.length > 5) throw new Error(hex ? BAD_DATA : NOT_READY);
  const result = { blue: ally.map(playerRow), red: enemy.map(playerRow), time: Math.floor(clock), mode };
  if (result.blue[0].items.length !== me.items.length) result.blue[0].partialItems = true;
  // 只取自己的当帧状态。缺失、数字或字符串都视为未知。
  if (typeof me.isDead === 'boolean') result.isDead = me.isDead;
  // 同一份已获准的响应只摘本人的可见面板。通用急速不等同于每个技能的总有效急速。
  const panel = {};
  for (const slot of ['Q', 'W', 'E', 'R']) {
    const rank = activePlayer.abilities?.[slot]?.abilityLevel;
    if (Number.isInteger(rank) && rank >= 1 && rank <= 6) panel['rank' + slot] = rank;
  }
  for (const [key, field] of [['health', 'maxHealth'], ['ap', 'abilityPower'], ['haste', 'abilityHaste']]) {
    const value = activePlayer.championStats?.[field];
    if (Number.isFinite(value) && value >= (key === 'health' ? 1 : 0) && value <= 1000000) panel[key] = value;
  }
  if (Object.keys(panel).length) result.panel = panel;
  // 部分客户端不提供版本。词库版本不能当作客户端回报的补丁。
  const version = typeof gameData.gameVersion === 'string' && /^(\d{1,2}\.\d{1,2})(?:\.\d+){0,3}$/.exec(gameData.gameVersion);
  if (version) result.gamePatch = version[1];
  if ([2410,2450,3280].includes(Number(gameData.queueId))) result.nonStandard = true;
  return result;
}

let pending;
let lastClock;
let changedAt;
async function readLive() {
  if (pending) return pending;
  pending = requestFrame().then(frame => {
    const result = decodeLive(frame);
    // 只记住时钟，不保留上一次名单。暂停时也提示数据未更新，避免展示过期数据。
    const now = Date.now();
    if (frame.gameData.gameTime !== lastClock || now < changedAt) {
      lastClock = frame.gameData.gameTime;
      changedAt = now;
    } else if (now - changedAt > 25000) throw new Error('对局时钟已停止更新，请确认游戏状态。');
    return result;
  }).finally(() => { pending = undefined; });
  return pending;
}

const OCR_ERRORS = {
  game: '让英雄联盟对局窗口保持在前台，打开三选一后重试。',
  language: '缺少简体中文 OCR，请在 Windows 语言选项中安装文字识别组件。',
  system: '系统 OCR 不可用，请检查 Windows 文字识别组件或手动选卡。',
  capture: '无法截取游戏画面，请尝试无边框窗口模式。',
  failed: '本机文字识别失败，请重试或手动选卡。'
};

// 老调用方仍按去标点后的唯一性裁决。使用带版本的完整词表时先核对原名。
function matchCards(names, lines, versioned = false, icons, match) {
  const {dictionary, resolve, fuse, excludedTitle} = require('./tracking.js');
  const allowed = dictionary(names);
  const normalize = text => typeof text === 'string' ?
    text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '') : '';
  // 一列只接受一个完整卡名。避免把说明中出现的同名短词当成另一个候选。
  const slots = [new Set(), new Set(), new Set()];
  const shards = new Set(), blocked = new Set();
  for (const row of lines) {
    if (!Number.isInteger(row?.slot) || row.slot < 0 || row.slot > 2) continue;
    const found = versioned ? resolve(allowed, row.text) : allowed.get(normalize(row.text));
    if (found) slots[row.slot].add(found);
    else if (match) {
      const excluded = excludedTitle(row.text);
      if (excluded) blocked.add(row.slot);
      if (excluded === 'shard') shards.add(row.slot);
    }
  }
  if (match && Array.isArray(icons) && icons.length === 3) {
    if (shards.size >= 2) return [];
    const result = slots.map((slot,i) => blocked.has(i) || slot.size > 1 ? null :
      fuse(allowed,[...slot][0],icons[i],match)?.name);
    return result.filter(name => name && result.indexOf(name) === result.lastIndexOf(name));
  }
  const result = slots.filter(slot => slot.size === 1).map(slot => [...slot][0]);
  return [...new Set(result)];
}

// 从本地只读脚本复用同一套 C# 检测器，两种模式的采样区域和颜色顺序保持一致。
function singleScript() {
  const read = name => fs.readFileSync(path.join(__dirname,name),'utf8');
  const block = read('watch.ps1').match(/^\$windowCode = @'\r?\n[\s\S]*?\r?\n'@/m);
  const scan = read('ocr.ps1');
  if (!block || !scan.includes('# LENS_PROBE')) throw new Error('缺少共享采样代码。');
  return scan.replace('# LENS_PROBE',()=>block[0]).replace(/\r\n/g,'\n').replace(/^ +/gm,'');
}

let scanning = false;
async function scanCards(names, match) {
  if (process.platform !== 'win32') throw new Error('本机识别需要 Windows，可直接手动选卡。');
  if (scanning) throw new Error('正在识别，请稍候。');
  if (!Array.isArray(names) || !names.length) throw new Error('请先加载强化符文列表。');
  scanning = true;
  try {
    // 固定程序与脚本，不向命令行传入任何来自界面或 OCR 的文本。
    const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    let script;
    try {
      script = singleScript();
    } catch {
      throw new Error('缺少本机识别脚本，请检查本地文件。');
    }
    const payload = await new Promise((resolve, reject) => {
      execFile(exe, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script],
        { windowsHide: true, timeout: 12000, maxBuffer: 96 * 1024, encoding: 'utf8' },
        (err, output) => {
          if (err) {
            reject(new Error(err.killed ? '本机识别超时，请重试。' : OCR_ERRORS.system));
            return;
          }
          try { resolve(JSON.parse(output.replace(/^\uFEFF/, ''))); }
          catch { reject(new Error(OCR_ERRORS.failed)); }
        });
    });
    if (!Array.isArray(payload?.lines)) {
      throw new Error(Object.hasOwn(OCR_ERRORS, payload?.error) ? OCR_ERRORS[payload.error] : OCR_ERRORS.failed);
    }
    const result = matchCards(names, payload.lines, true, payload.icons, match);
    if (!result.length) throw new Error('未认出卡名，请等待三选一展开或手动选卡。');
    return result;
  } finally {
    scanning = false;
    match?.clear?.();
  }
}

module.exports = { isHexMode, readLive, scanCards, decodeLive, matchCards, singleScript };
