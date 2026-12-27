'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const http=require('node:http')
const {createHash}=require('node:crypto')
const {createGameAssist}=require('../app/game-assist.cjs')

const card={name:'死之舞',value:'B',why:'测试说明',note:'已有装备',focus:true,rarity:'gold',low:false,caution:false}
const view={cards:[card,{...card,name:'软弹啪叽抓',value:'C'},{...card,name:'你摸不到',value:'S'}],brief:'本轮推荐',show:'关注'}
const auth=url=>({Authorization:'Bearer '+url.hash.slice(1)})
function get(url,path='/view',headers=auth(url),method='GET'){
  return new Promise((resolve,reject)=>{
    const req=http.request({host:url.hostname,port:url.port,path,headers,method,agent:false,timeout:2000},res=>{
      let body=''
      res.setEncoding('utf8')
      res.on('data',chunk=>body+=chunk)
      res.on('end',()=>resolve({code:res.statusCode,headers:res.headers,body}))
      res.on('error',reject)
    })
    req.on('error',reject)
    req.on('timeout',()=>req.destroy(new Error('面板请求超时')))
    req.end()
  })
}
async function read(url){
  const r=await get(url)
  assert.equal(r.code,200)
  assert.match(r.headers['content-type'],/^application\/json/)
  assert.equal(r.headers['cache-control'],'no-store')
  assert.equal(r.headers['access-control-allow-origin'],undefined)
  return JSON.parse(r.body)
}
function fixture(t){
  const service=createGameAssist()
  t.after(service.stop)
  return service
}

test('局内面板仅监听回环地址，链接凭据只在片段中，首页授权固定脚本和样式',async t=>{
  const service=fixture(t)
  const url=new URL(await service.start())
  assert.match(url.href,/^http:\/\/127\.0\.0\.1:\d+\/#[-\w]{43}$/)
  const page=await get(url,'/',{})
  assert.equal(page.code,200)
  assert.equal(page.headers['referrer-policy'],'no-referrer')
  assert.equal(page.headers['cache-control'],'no-store')
  assert.equal(page.headers['access-control-allow-origin'],undefined)
  assert.equal(page.body.includes(url.hash.slice(1)),false)
  const csp=page.headers['content-security-policy']
  assert.match(csp,/default-src 'none'/)
  assert.match(csp,/connect-src 'self'/)
  assert.match(csp,/frame-ancestors 'none'/)
  assert.doesNotMatch(csp,/unsafe-inline|unsafe-eval/)
  for(const tag of ['script','style']){
    const blocks=[...page.body.matchAll(new RegExp('<'+tag+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+tag+'>','gi'))]
    assert.ok(blocks.length>0)
    for(const [,content] of blocks){
      const hash=createHash('sha256').update(content).digest('base64')
      assert.ok(csp.includes("'sha256-"+hash+"'"))
    }
  }
})

test('读取卡片时拒绝无凭据、非本机 Host、跨域、参数、额外路径和写请求',async t=>{
  const service=fixture(t)
  const url=new URL(await service.start())
  service.publish(view)
  const ok=auth(url)
  for(const [code,path,headers,method] of [
    [401,'/view',{}],[401,'/view',{Authorization:'Bearer '+('0'.repeat(43))}],
    [403,'/view',{...ok,Host:'localhost:'+url.port}],
    [403,'/view',{...ok,Origin:'null'}],[403,'/view',{...ok,Origin:'https://example.org'}],
    [403,'/view',{...ok,'Sec-Fetch-Site':'same-site'}],
    [403,'/',{Referer:'https://example.org/'}],[403,'/',{'Sec-Fetch-Site':'cross-site'}],
    [404,'/view?token='+url.hash.slice(1),ok],[404,'/index.html',ok],[404,'/other',ok],
    [405,'/view',ok,'OPTIONS'],[405,'/view',ok,'POST'],[405,'/',{},'HEAD']
  ]){
    const response=await get(url,path,headers,method)
    assert.equal(response.code,code)
    assert.equal(response.body,'')
    assert.equal(response.headers['access-control-allow-origin'],undefined)
  }
  const result=await get(url,'/view',{...ok,Origin:url.origin,'Sec-Fetch-Site':'same-origin'})
  assert.deepEqual(JSON.parse(result.body),view)
})

test('只发布受限的卡片快照，清空及 4 秒过期后不返回旧牌',async t=>{
  const service=fixture(t)
  service.publish(view)
  const url=new URL(await service.start())
  const empty={cards:[]}
  assert.deepEqual(await read(url),empty)
  t.mock.timers.enable({apis:['Date'],now:100000})
  const local={...card,pid:512,hero:'隐藏英雄',x:.5}
  service.publish({...view,cards:[local,...view.cards.slice(1)],gear:'装备',status:'用户',secret:'私密字段'})
  local.name='后续更改'
  t.mock.timers.tick(3999)
  assert.deepEqual(await read(url),view)
  t.mock.timers.tick(1)
  assert.deepEqual(await read(url),empty)
  service.publish(view)
  service.publish(null)
  assert.deepEqual(await read(url),empty)
  service.publish({cards:[],brief:'已关闭'})
  assert.deepEqual(await read(url),empty)
  service.publish({cards:[{...card,rarity:'其他',value:'此处不应出现其他文本',note:'字'.repeat(900),low:1}]})
  assert.deepEqual(await read(url),{cards:[{...card,rarity:'',value:'',note:'字'.repeat(80)}],brief:'',show:''})
})

test('并发启动复用链接，关闭后端口关闭、凭据更换且清除卡牌',async t=>{
  const service=fixture(t)
  service.stop()
  const [a,b]=await Promise.all([service.start(),service.start()])
  assert.equal(a,b)
  assert.equal(await service.start(),a)
  service.publish(view)
  const old=new URL(a)
  assert.deepEqual(await read(old),view)
  service.stop()
  service.stop()
  await assert.rejects(get(old),{code:'ECONNREFUSED'})
  const url=new URL(await service.start())
  assert.notEqual(old.hash,url.hash)
  assert.equal((await get(url,'/view',auth(old))).code,401)
  assert.deepEqual(await read(url),{cards:[]})
})

test('绑定尚未完成时停止，旧监听事件不会使新服务失效',async t=>{
  const service=fixture(t)
  const first=service.start(),second=service.start()
  service.stop()
  const next=service.start()
  await Promise.all([first,second].map(p=>assert.rejects(p,{name:'AbortError'})))
  const url=new URL(await next)
  service.publish(view)
  assert.deepEqual(await read(url),view)
})
