'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {EventEmitter}=require('node:events')
const {createClient,location,fetchValue,DraftIssue,benchIds}=require('../app/draft-client.cjs')
// 全部内容为测试生成，使用传入的替身，禁止读取真实进程、文件或网络。
const local={pid:408,exe:'D:\\测试版本\\LeagueClient.exe'}
const phase='/lol-gameflow/v1/gameflow-phase'
const champion='/lol-champ-select/v1/current-champion'
const example='LeagueClient:408:33333:synthetic-only:https'
function harness({
  record=example,reply=()=> 'Lobby',locate=async()=>location(local)
}={}){
  const paths=[],buffers=[]
  let finds=0
  const client=createClient({locate:async(signal)=>{finds++;return locate(signal)},
    loadCa:async()=>Buffer.from('test-ca'),read:async file=>{
      assert.equal(file,'D:\\测试版本\\lockfile')
      const buf=Buffer.from(record)
      buffers.push(buf)
      return buf
    },request:async(options,signal)=>{
      assert.equal(signal.aborted,false)
      assert.equal(options.ca.toString(),'test-ca')
      assert.equal(options.port,33333)
      assert.equal(options.agent.options.maxSockets,1)
      assert.ok(options.auth==='riot:synthetic-only')
      paths.push(options.path)
      return reply(options.path,signal)
    }})
  return {client,paths,buffers,finds:()=>finds,read:(signal=new AbortController().signal)=>client.sample(signal)}
}
test('定位只接受当前安装目录下的 LeagueClient 绝对路径，不接受网络路径和其他进程',()=>{
  assert.deepEqual(location(local),{pid:408,file:'D:\\测试版本\\lockfile'})
  for(const exe of ['D:relative\\LeagueClient.exe','D:\\a\\..\\LeagueClient.exe','C:\\tmp\\LeagueClientUx.exe',
    '\\\\files\\test\\LeagueClient.exe','C:/Apps/LeagueClient.exe','C:\\abc\\Other.exe','C:\\apps\\LeagueClient.exe:other'])
    assert.throws(()=>location({...local,exe}),DraftIssue)
  for(const pid of [null,-1,0,'44',1.4])assert.throws(()=>location({...local,pid}),DraftIssue)
})
test('授权会话只读阶段和本人当前英雄，非选人不发第二次请求，口令原始缓冲清零',async()=>{
  let mode='Lobby'
  const f=harness({reply:key=>key===phase?mode:157})
  assert.deepEqual(await f.read(),{phase:'Lobby'})
  mode='ChampSelect'
  assert.deepEqual(await f.read(),{phase:'ChampSelect',id:157})
  mode='GameStart'
  assert.deepEqual(await f.read(),{phase:'GameStart'})
  assert.deepEqual(f.paths,[phase,phase,champion,phase])
  assert.equal(f.finds(),1)
  assert.equal(f.buffers.length,3)
  assert.ok(f.buffers.every(b=>b.every(x=>x===0)))
  f.client.close()
})
test('不接受其他 PID、端口、额外内容、非 HTTPS 或残缺文件，失败信息不带原始值',async()=>{
  for(const record of ['',example.replace('408','9'),example.replace('408','0408'),example.replace('33333','65536'),
    example.replace('33333','1023'),example.replace('https','http'),example.replace('LeagueClient','Another'),
    example+':test',example+'\n'+example,example.replace('only','only:name'),example.replace('only','a'.repeat(513))]){
    const f=harness({record})
    await assert.rejects(f.read(),e=>e instanceof DraftIssue&&e.message==='connection')
    assert.deepEqual(f.paths,[])
    assert.ok(f.buffers[0].every(x=>x===0))
  }
})
test('连接异常、响应畸形不扩展请求范围，不转发原始错误，下次重新定位',async()=>{
  for(const invalid of [{},null,true,'157',1.1,-2,Number.MAX_SAFE_INTEGER+1]){
    const f=harness({reply:key=>key===phase?'ChampSelect':invalid})
    await assert.rejects(f.read(),e=>e.message==='invalid')
    assert.deepEqual(f.paths,[phase,champion])
  }
  const f=harness({reply:()=>{throw new Error('private-path-and-connection')}})
  await assert.rejects(f.read(),e=>e.message==='connection')
  await assert.rejects(f.read(),e=>e.message==='connection')
  assert.equal(f.finds(),2)
})
test('定位期间或阶段请求中撤销，不再读取连接文件或英雄',async()=>{
  for(const stage of ['locate','phase']){
    const ctl=new AbortController()
    const f=harness({locate:async()=>{if(stage==='locate')ctl.abort();return location(local)},
      reply:()=>{ctl.abort();return 'ChampSelect'}})
    await assert.rejects(f.read(ctl.signal))
    assert.equal(f.buffers.length,Number(stage==='phase'))
    assert.equal(f.paths.length,Number(stage==='phase'))
  }
})
function serve(code,body,err){
  const req=Object.assign(new EventEmitter(),{destroy(){this.destroyed=true}})
  const signal=new AbortController().signal
  let seen,count=0
  const result=fetchValue({hostname:'invalid.test',path:phase,method:'POST',rejectUnauthorized:false},signal,(params,done)=>{
    seen=params;count++
    queueMicrotask(()=>{
      if(err){req.emit('error',Object.assign(new Error('private'),{code:err}));return}
      const res=Object.assign(new EventEmitter(),{statusCode:code})
      done(res)
      for(const chunk of body)res.emit('data',Buffer.from(chunk))
      res.emit('end')
    })
    return req
  })
  return {result,seen,req,requests:()=>count}
}
test('强制 IPv4 回环、GET 和证书验证，分块解析，拒绝重定向、超长与非 JSON',async()=>{
  const ok=serve(200,['"Champ','Select"'])
  assert.equal(await ok.result,'ChampSelect')
  assert.equal(ok.seen.hostname,'127.0.0.1')
  assert.equal(ok.seen.family,4)
  assert.equal(ok.seen.method,'GET')
  assert.equal(ok.seen.rejectUnauthorized,true)
  assert.equal(ok.requests(),1)
  for(const [code,body,why,err] of [[301,[],'endpoint'],[401,[],'auth'],[404,[],'endpoint'],[200,['html'],'invalid'],
    [200,[' '.repeat(1024),'1'],'invalid'],[0,[],'certificate','CERT_HAS_EXPIRED'],[0,[],'connection','ECONNRESET']]){
    const f=serve(code,body,err)
    await assert.rejects(f.result,e=>e instanceof DraftIssue&&e.message===why)
    assert.equal(f.requests(),1)
    assert.equal(f.req.destroyed,true)
  }
})

test('开局恰逢英雄接口关闭时只复查一次阶段，不误报断线，不读额外信息',async()=>{
  for(const next of ['GameStart','Lobby','ChampSelect']){
    let ticks=0
    const f=harness({reply:endpoint=>{
      if(endpoint===champion)throw new DraftIssue('missing')
      return ++ticks===1?'ChampSelect':next
    }})
    if(next==='ChampSelect')await assert.rejects(f.read(),e=>e.message==='endpoint')
    else assert.deepEqual(await f.read(),{phase:next})
    assert.deepEqual(f.paths,[phase,champion,phase])
    f.client.close()
  }
})

const benchPath='/lol-champ-select/v1/session'
test('明确允许备选后，也只有刚读到选人阶段和本人英雄时才允许单次额外请求',async()=>{
  const signal=new AbortController().signal
  let stage='Lobby'
  const f=harness({reply:path=>path===phase?stage:path===champion?22:[157,10]})
  await f.read()
  await assert.rejects(f.client.bench(signal),DraftIssue)
  stage='ChampSelect'
  await f.read()
  assert.deepEqual(await f.client.bench(signal),[157,10])
  await assert.rejects(f.client.bench(signal),DraftIssue)
  await f.read()
  stage='InProgress';await f.read()
  await assert.rejects(f.client.bench(signal),DraftIssue)
  assert.deepEqual(f.paths,[phase,phase,champion,benchPath,phase,champion,phase])
  assert.ok(f.buffers.every(buf=>buf.every(x=>x===0)))
  f.client.close()
})

test('只提取两种结构明确的备选编号，不从玩家、交易或初选卡推测，失配时撤掉旧名单',()=>{
  const fake={benchEnabled:true,myTeam:[{championId:99}],theirTeam:[{championId:34}],trades:[412],championCards:[157]}
  const ids=[10,22,122],slots=ids.map(championId=>({championId,other:'ignored'}))
  assert.deepEqual(benchIds({...fake,benchEnabled:false,benchChampions:slots}),[])
  assert.deepEqual(benchIds({...fake,benchChampions:slots}),ids)
  assert.deepEqual(benchIds({...fake,benchChampionIds:ids}),ids)
  assert.deepEqual(benchIds({...fake,benchChampionIds:ids,benchChampions:slots}),ids)
  for(const data of [null,fake,{benchChampions:slots},{...fake,benchChampionIds:[0]},
    {...fake,benchChampions:[{championId:1.1}]},{...fake,benchChampionIds:ids,benchChampions:[]},
    {...fake,benchChampionIds:[1,1]},{...fake,benchChampionIds:'22'},
    {...fake,benchChampions:[null]},{...fake,benchChampionIds:Array.from({length:33},(_,i)=>i+1)}])
    assert.throws(()=>benchIds(data),DraftIssue)
})

test('选人会话限长、保留证书校验和 GET，只返回编号，收到的原始响应块不会继续留存',async()=>{
  const signal=new AbortController().signal
  async function read(payload,expected){
    const chunks=[Buffer.from(payload.slice(0,23)),Buffer.from(payload.slice(23))]
    const r=fetchValue({path:benchPath},signal,(opts,accept)=>{
      assert.equal(opts.method,'GET')
      assert.equal(opts.rejectUnauthorized,true)
      assert.equal(opts.hostname,'127.0.0.1')
      queueMicrotask(()=>{
        const res=Object.assign(new EventEmitter(),{statusCode:200})
        accept(res)
        for(const chunk of chunks)res.emit('data',chunk)
        res.emit('end')
      })
      return Object.assign(new EventEmitter(),{destroy(){}})
    })
    if(expected)assert.deepEqual(await r,expected)
    else await assert.rejects(r,e=>e instanceof DraftIssue&&e.message==='invalid')
    assert.ok(chunks.every(b=>b.every(x=>x===0)))
  }
  await read(JSON.stringify({benchEnabled:true,benchChampions:[{championId:10}],myTeam:['x'.repeat(2200)]}),[10])
  await read(JSON.stringify({benchEnabled:true,benchChampionIds:[10],myTeam:['x'.repeat(131072)]}))
  await read(JSON.stringify({benchEnabled:true,myTeam:[{championId:10}]}))
})
