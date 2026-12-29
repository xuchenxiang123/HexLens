'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const https = require('node:https');
const { EventEmitter } = require('node:events');
const { X509Certificate } = require('node:crypto');
const { isHexMode, decodeLive, readLive, matchCards, scanCards } = require('../app/game.cjs');

function frame() {
  const allPlayers = Array.from({ length: 10 }, (_, i) => ({
    team: i < 5 ? 'ORDER' : 'CHAOS', riotId: 'private#' + i, summonerName: 'private' + i,
    championName: i === 7 ? '亚索' : '英雄' + i,
    rawChampionName: 'game_character_displayname_' + (i === 7 ? 'Yasuo' : 'Hero' + i),
    scores: { kills: i, deaths: 1, assists: 2, creepScore: 9 },
    items: [{ itemID: 3031, displayName: '无尽之刃', other: 'private' }]
  }));
  return {
    allPlayers, activePlayer: { riotId: 'private#7', summonerName: 'private7' },
    gameData: { gameMode: 'ARAM', gameTime: 109.385 },
    events: { Events: [{ EventName: 'GameStart', other: 'private' }] }
  };
}

function mockGet(t, send) {
  return t.mock.method(https, 'get', (options, done) => {
    const req = new EventEmitter();
    req.destroy = () => { req.destroyed = true; };
    const res = new EventEmitter();
    res.statusCode = 200;
    queueMicrotask(() => send(req, res, () => done(res)));
    return req;
  });
}

test('局内提示只使用本人布尔阵亡状态，缺失时不根据死亡数判断',()=>{
  const f=frame()
  f.allPlayers[2].isDead=true
  for(const dead of [undefined,'true',1,null,false,true]){
    f.allPlayers[7].isDead=dead
    const live=decodeLive(f)
    assert.equal(live.isDead,typeof dead==='boolean'?dead:undefined)
    assert.ok([...live.red,...live.blue].every(p=>!Object.hasOwn(p,'isDead')))
  }
})

test('双方按当前玩家所属队伍归位，仅保留白名单字段', () => {
  const live = decodeLive(frame());
  assert.equal(live.red.length, 5);
  assert.equal(live.blue.length, 5);
  assert.equal(live.red[0].name, '英雄0');
  assert.deepEqual(live.blue[0], {
    name: '亚索', en: 'Yasuo', k: 7, d: 1, a: 2, cs: 9, items: ['无尽之刃'], itemIds: [3031]
  });
  assert.equal(live.time, 109);
  assert.equal(live.mode, 'ARAM');
  assert.doesNotMatch(JSON.stringify(live), /private|riotId|summoner|activePlayer|events/);
});

test('海克斯单人和非满员局只返回真实玩家，双方人数可不等，本人始终排在首位', () => {
  for (const mode of ['KIWI', 'kiwi_jade', 'ARAM_MAYHEM']) {
    assert.ok(isHexMode(mode));
    const f = frame();
    f.gameData.gameMode = mode;
    const { allPlayers } = f;
    f.allPlayers = [allPlayers[7]];
    const solo = decodeLive(f);
    assert.deepEqual(solo.blue.map(p => p.name), ['亚索']);
    assert.deepEqual(solo.red, []);
    assert.doesNotMatch(JSON.stringify(solo), /private|riotId|summoner/);
    f.allPlayers = [allPlayers[0], allPlayers[6], allPlayers[7], allPlayers[8]];
    const small = decodeLive(f);
    assert.deepEqual(small.blue.map(p => p.name), ['亚索', '英雄6', '英雄8']);
    assert.deepEqual(small.red.map(p => p.name), ['英雄0']);
    f.allPlayers = allPlayers;
    assert.equal(decodeLive(f).blue.length, 5);
    assert.equal(decodeLive(f).red.length, 5);
  }
});

test('海克斯仍校验本人身份、阵营、每方人数、战绩和结束事件，其他模式仍需十人', () => {
  const f = frame();
  const players = f.allPlayers;
  f.gameData.gameMode = 'KIWI';
  f.allPlayers = [];
  assert.throws(() => decodeLive(f), /等待本局英雄/);
  f.allPlayers = [players[0]];
  assert.throws(() => decodeLive(f), /无法确定/);
  f.allPlayers = [players[7], { ...players[7] }];
  assert.throws(() => decodeLive(f), /无法确定/);
  f.allPlayers = [{ ...players[7], team: 'UNKNOWN' }];
  assert.throws(() => decodeLive(f), /不完整/);
  f.allPlayers = [{ ...players[7], scores: null }];
  assert.throws(() => decodeLive(f), /不完整/);
  f.allPlayers = [...players.slice(5), { ...players[0], team: 'CHAOS' }];
  assert.throws(() => decodeLive(f), /不完整/);
  f.allPlayers = [...players.slice(0, 5), { ...players[6], team: 'ORDER' }, players[7]];
  assert.throws(() => decodeLive(f), /不完整/);
  f.allPlayers = [players[7]];
  f.events.Events.push({ EventName: 'GameEnd' });
  assert.throws(() => decodeLive(f), /已结束/);
  f.events.Events.pop();
  for (const mode of ['ARAM', 'CLASSIC', 'KIWI_OTHER']) {
    f.gameData.gameMode = mode;
    assert.equal(isHexMode(mode), false);
    assert.throws(() => decodeLive(f), /十名/);
  }
});

test('兼容旧字段和拆开的 Riot ID，不猜同名或观战用户的身份', () => {
  const f = frame();
  f.activePlayer = { riotIdGameName: 'private', riotIdTagLine: '0' };
  assert.equal(decodeLive(f).blue[0].name, '英雄0');
  f.activePlayer = { summonerName: 'private2' };
  assert.equal(decodeLive(f).blue[0].name, '英雄2');
  f.allPlayers[4].summonerName = 'private2';
  assert.throws(() => decodeLive(f), /无法确定/);
  f.activePlayer = null;
  assert.throws(() => decodeLive(f), /无法确定/);
});

test('拒绝数据不全、队伍人数错误、记分板异常或已结束的快照', () => {
  for (const mutate of [
    f => f.allPlayers.pop(), f => f.allPlayers[4].team = 'CHAOS',
    f => f.allPlayers[4].scores.deaths = -1, f => f.allPlayers[1].scores = null,
    f => f.gameData.gameTime = NaN, f => f.gameData.gameMode = 'invalid#private',
    f => f.events.Events.push({ EventName: 'GameEnd' })
  ]) {
    const f = frame();
    mutate(f);
    assert.throws(() => decodeLive(f), /不完整|十名|结束/);
  }
});

test('并发只发一个本机请求，使用 Riot 根证书，容许拆包和重连', async t => {
  const f = frame();
  let now = 100001;
  t.mock.method(Date, 'now', () => now);
  const get = mockGet(t, (req, res, start) => {
    start();
    const data = Buffer.from(JSON.stringify(f));
    res.emit('data', data.subarray(0, 101));
    res.emit('data', data.subarray(101));
    res.emit('end');
  });
  const pair = await Promise.all([readLive(), readLive()]);
  assert.equal(get.mock.callCount(), 1);
  assert.deepEqual(pair[0], pair[1]);
  const config = get.mock.calls[0].arguments[0];
  assert.equal(config.hostname, '127.0.0.1');
  assert.equal(config.port, 2999);
  assert.equal(config.path, '/liveclientdata/allgamedata');
  assert.equal(config.agent, false);
  assert.equal(config.rejectUnauthorized, true);
  assert.match(new X509Certificate(config.ca).subject, /LoL Game Engineering/);
  now += 26000;
  await assert.rejects(readLive(), /时钟/);
  f.gameData.gameTime = 5;
  assert.equal((await readLive()).time, 5);
});

test('未开游戏、断线、证书错误、重定向、非 JSON 和超大响应都不返回旧数据', async t => {
  const cases = [
    [(req) => req.emit('error', {code:'ECONNREFUSED'}), /等待进入/],
    [(req) => req.emit('error', {code:'CERT_HAS_EXPIRED'}), /证书/],
    [(req,res,start) => { start(); res.emit('aborted'); }, /中断/],
    [(req,res,start) => { res.statusCode = 302; start(); }, /不可用/],
    [(req,res,start) => { start(); res.emit('data', Buffer.from('private')); res.emit('end'); }, /不完整/],
    [(req,res,start) => { start(); res.emit('data', Buffer.alloc(2097153)); }, /过大/]
  ];
  let current;
  const get = mockGet(t, (...args) => current(...args));
  for (const [simulate, message] of cases) {
    current = simulate;
    await assert.rejects(readLive(), message);
    assert.equal(get.mock.calls.at(-1).result.destroyed, true);
  }
});

test('等待响应超时后实际销毁连接', async t => {
  const get = mockGet(t, () => {});
  t.mock.method(globalThis, 'setTimeout', fn => { queueMicrotask(fn); return 0; });
  await assert.rejects(readLive(), /超时/);
  assert.equal(get.mock.calls[0].result.destroyed, true);
});

test('按列校验 OCR，忽略空格、标点、非卡名行和冲突列', () => {
  const names = ['鼓声暴起 低音轰鸣','小蜜蜂！！！','钢化你心'];
  const rows = [
    { slot: 2, text: '钢化你心' }, { slot: 1, text: '小 蜜蜂!' },
    { slot: 0, text: '鼓声暴起低音轰鸣' }, { slot: 1, text: '选择钢化你心后' },
    { slot: 1, text: 'private#1234' }, { slot: 6, text: '钢化你心' }
  ];
  assert.deepEqual(matchCards(names, rows), names);
  rows.push({slot:0,text:'小蜜蜂'});
  assert.deepEqual(matchCards(names, rows), names.slice(1));
  assert.deepEqual(matchCards(names, [{slot:1, text:'未知文本'}]), []);
  assert.deepEqual(matchCards(['卡A！', '卡A'], [{slot:1,text:'卡A'}]), []);
});

test('环境或参数不满足时不会启动截图', async () => {
  await assert.rejects(scanCards([]), process.platform === 'win32' ? /加载/ : /Windows/);
});

test('试算引用只保留本人当前帧的有效面板，通用急速不能直接满足技能目标',()=>{
  const f=frame()
  f.allPlayers[1].championStats={maxHealth:5000}
  assert.equal(decodeLive(f).panel,undefined)
  f.activePlayer.abilities={Q:{abilityLevel:6},W:{abilityLevel:0},E:{abilityLevel:'4'},R:{abilityLevel:3}}
  f.activePlayer.championStats={maxHealth:3200.5,abilityPower:0,abilityHaste:234,attackDamage:78}
  assert.deepEqual(decodeLive(f).panel,{rankQ:6,rankR:3,health:3200.5,ap:0,haste:234})
  f.activePlayer.abilities=null
  f.activePlayer.championStats={maxHealth:-1,abilityPower:NaN,abilityHaste:'234'}
  assert.equal(decodeLive(f).panel,undefined)
})
