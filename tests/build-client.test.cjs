'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path')
for(const name of ['data','engine','session','paths','card-tips','insights','build-data','build-match','build-runtime','build-profile'])require('../app/'+name+'.js')
const client=require('../app/build-client.js'),{handler}=require('../app/build-host.cjs')
const {change}=require('./build-samples.cjs'),{encode}=require('../app/build-package.cjs')
const D=HEX_DATA,pack=HEX_LIBRARY,legacy=HexPaths
const storage=()=>({getItem(){return null},setItem(){}})
const blank=hero=>{const s=Match.blank();Match.choose(s,'blue',0,hero);return s}
test('本机选择只认操作系统给出的文件，摘要、明确核准、并发选择和回退绑定同一份字节',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'hexlens-client-'))
  t.after(()=>fs.rm(dir,{recursive:true,force:true}))
  let visible=false,send,ready
  const opened=()=>new Promise(resolve=>{ready=resolve})
  const win={isDestroyed:()=>false,isVisible:()=>visible,isMinimized:()=>false,isFocused:()=>true}
  const dialog={showOpenDialog:async(owner,opts)=>{
    assert.equal(owner,win);assert.deepEqual(opts.properties,['openFile'])
    return new Promise(resolve=>{send=resolve;ready()})
  }}
  const builds=handler(dir,win,dialog)
  const file=path.join(dir,'only.hxb'),next=change(pack)
  await fs.writeFile(file,encode(next))
  assert.equal((await builds('read')).version,pack.version)
  await assert.rejects(builds('choose'),/前台/)
  visible=true
  await assert.rejects(builds('check',{bytes:encode(next)}),/没有此/)
  const first=opened()
  const q=builds('choose',{file})
  await assert.rejects(builds('choose'),/先完成/)
  await first
  send({canceled:false,filePaths:[file]})
  const shown=await q
  assert.equal(shown.version,next.version)
  await assert.rejects(builds('apply',{sha256:shown.sha256}),/确认/)
  await fs.writeFile(file,'late edit')
  await builds('stage',{sha256:shown.sha256,trusted:true})
  await builds('automatic',{enabled:true})
  const client2=client.create(legacy,storage(),{builds:handler(dir,win,dialog)})
  assert.equal(await client2.init(),'')
  assert.equal(client2.pack().version,next.version)
  assert.equal(client2.info().previous,true)
  await client2.command('rollback')
  assert.equal(client2.pack(),pack)
  const second=opened()
  const bad=client2.command('choose')
  await second
  send({canceled:false,filePaths:[path.join(dir,'private.hxb')]})
  await assert.rejects(bad,e=>e.message.includes('ENOENT')&&!e.message.includes(dir))
  assert.equal(client2.busy(),false)
  assert.equal(client2.pack(),pack)
})
test('已绑定对局和复盘保留旧版，个人编辑与升级只进新局。预选后变更时拒绝自动沿用',async()=>{
  const next=change(pack)
  const x=client.create(legacy,storage(),{builds:async()=>({pack:next,version:next.version,notice:''})})
  globalThis.HexPaths=x.paths
  const draft=require('../app/draft.js'),hero='锤石'
  const first=x.profile.preview({hero,name:'手记',core:['大法师']},{id:'u-journal'})
  x.profile.confirm(first);x.preferences()
  const s=blank(hero);x.pin(s)
  s.pathId='u-journal'
  const old=x.paths.evaluate(D,s)
  assert.equal(old.active.name,'手记')
  const choice={hero,pathId:s.pathId,uid:s.pathId,version:old.version,revision:1}
  x.profile.confirm(x.profile.preview({hero,name:'新版手记'},{id:s.pathId,edit:true}));x.preferences()
  await x.init()
  x.pin(s)
  const loaded=client.restore(JSON.parse(JSON.stringify(s)))
  const locked=x.paths.evaluate(D,loaded)
  assert.equal(locked.version,pack.version)
  assert.equal(locked.active.name,'手记')
  assert.deepEqual(locked.active.checks,old.active.checks)
  const current=blank(hero);x.pin(current)
  assert.equal(current.buildBook.version,next.version)
  Object.assign(current,{source:'本机对局',mode:'KIWI',pathEdition:HexPaths.edition})
  assert.match(draft.resolve(D,choice,current).reason,/变更/)
  assert.match(draft.resolve(D,{...choice,version:next.version},current).reason,/变更/)
  assert.equal(draft.resolve(D,{...choice,version:next.version,revision:2},current).name,'新版手记')
  const prev=client.restore(blank(hero))
  x.pin(prev)
  assert.equal(prev.buildBook,undefined)
  assert.deepEqual(x.paths.evaluate(D,prev),legacy.evaluate(D,prev))
})
test('历史快照按当时数值回放，坏引用、脚本或不兼容规则不改用同名新流派',()=>{
  const x=client.create(legacy,storage(),null)
  for(const hero of pack.base.heroes){
    const s=blank(hero.name);x.pin(s)
    const replay=client.restore(JSON.parse(JSON.stringify(s)))
    assert.equal(replay.buildWarning,undefined,hero.name+' '+replay.buildWarning)
    assert.deepEqual(replay.buildBook,s.buildBook)
  }
  const s=blank('艾希');x.pin(s);s.pathId='ashe'
  for(const mutate of [b=>b.rulesVersion++,b=>b.cards.pop(),b=>b.items[0].id=-1,b=>b.builds[0].script='x',
    b=>b.builds[0].name='<img>',b=>b.heroId=0,b=>b.builds.push(b.builds[0])]){
    const copy=structuredClone(s)
    mutate(copy.buildBook)
    const damaged=client.restore(copy)
    assert.match(damaged.buildWarning,/核验/)
    assert.equal(damaged.buildBook,undefined)
    assert.equal(damaged.pathId,undefined)
    assert.equal(damaged.hero,'艾希')
  }
})
test('桌面不可用、启动异常、错误版本均保留内置库，原局可以继续追踪',async()=>{
  for(const host of [null,{builds:async()=>{throw Error('读失败')}},{builds:async()=>({pack:null,version:-1})}]){
    const x=client.create(legacy,storage(),host)
    const notice=await x.init()
    assert.equal(!!notice,!!host)
    assert.equal(x.pack(),pack)
    const s=blank('蒙多医生')
    x.pin(s)
    assert.equal(x.paths.evaluate(D,s).version,pack.version)
  }
})
