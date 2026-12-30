'use strict'
// electron tests/experience-personal-scenes.cjs <独立输出目录> [应用目录] [--long-list]
// 使用应用的个人资料预览与确认，写入隔离的存储后重新载入页面。不会启动系统采集或快捷键。
const {app,globalShortcut,ipcMain,net}=require('electron')
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs')
const {once}=require('node:events'),{setTimeout:delay}=require('node:timers/promises')
const home=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hexlens-personal-'))
const appDir=path.resolve(process.argv[3]&&!process.argv[3].startsWith('--')?process.argv[3]:path.join(__dirname,'../app'))
const out=path.resolve(process.argv[2]||home)
if(out!==home)fs.mkdirSync(out) // 不覆盖上次证据
app.setPath('userData',home)
app.setPath('sessionData',home)
app.disableHardwareAcceleration()
app.dock?.hide()
const local=name=>require(path.join(appDir,name))
const {sample}=local('../tests/experience-auto-fixtures.cjs')
const pack=globalThis.HEX_LIBRARY,hero='艾希'
const builtin=pack.builds.find(r=>r.id==='h22-ashe'&&r.hero===hero)
assert.ok(builtin,'本用例需要艾希大法师内置路线')
const mainId=HexBuildMatch.idOf(builtin)
const a='u-stasis',b='u-shield'
const first='中娅沙漏',second='大天使之杖'
const longList=process.argv.includes('--long-list')
const longName=i=>'保留鹰击长空探视野再用魔法水晶箭远距离开团的后排路线'+String(i).padStart(2,'0')
function seed(){
  const store=new Map()
  const profile=HexBuildProfile.create({getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},pack)
  function save(id,item,edit=false,name=builtin.name){
    const raw={hero,name,gear:[item],summary:'保留'+item+'应对突进',risk:'与同名的其他记录分别核对'}
    const shown=profile.preview(raw,{id,edit,patch:pack.patch,notes:{unknown:['仅供离线回归']}})
    assert.equal(profile.confirm(shown),id)
  }
  if(longList)for(let i=1;i<=10;i++)save('u-long-'+i,first,false,longName(i))
  save(b,second)
  save(a,'残疫')
  save(a,first,true)
  return store.get('lens.builds.v1')
}
const original=seed()
assert.ok(original.includes('仅供离线回归'),'个人旁注未写入合成档案')
const proof={longList,version:pack.version,patch:pack.patch,electron:process.versions.electron,
  permits:[],client:[],reads:[],actions:[],hits:[],screens:{},shots:[],blocked:0,errors:[],issues:[]}
function inspect(condition,message){
  // 在完整流程末尾统一断言可读性，以便一次定位所有同名混淆点。
  if(!condition)proof.issues.push(message)
}
let pending,poll,observer,gamePacket,hud,visible=false
const reject=()=>{proof.blocked++;throw Error('测试禁止真实后台调用')}
net.fetch=reject
const keys=new Map(),pressed=[]
globalShortcut.register=(key,handler)=>{
  keys.set(key,()=>{pressed.push(key);return handler()})
  return true
}
globalShortcut.unregister=key=>keys.delete(key)
local('draft-watch.cjs').createDraftWatch=reject
local('native.cjs').start=reject
// 只替代外部信号，保留客户端轮次、授权和 IPC。手动推进一轮原有跟随定时器。
// 不探测本机前台窗口。选人浮层的真实页面和预载在独立三窗用例中验证。
local('draft-anchor.cjs').watch=()=>()=>{}
const follow=local('draft-follow.cjs'),create=follow.createFollow
follow.createFollow=(heroes,send)=>create(heroes,send,{platform:'win32',now:()=>1200,
  open:()=>({sample:async()=>{proof.client.push(pending.phase);return pending},close(){}}),
  later(fn){poll=fn;return fn},cancel(){poll=null}})
local('watcher.cjs').run=(_pool,event)=>{
  const current=observer={event,stop(){if(observer===current)observer=null}}
  return current
}
const game=local('game.cjs')
game.readLive=async()=>{
  proof.reads.push(gamePacket.gameData.gameTime)
  return game.decodeLive(gamePacket)
}
const bind=ipcMain.handle.bind(ipcMain)
ipcMain.handle=(op,run)=>bind(op,(evt,...args)=>{
  if(['ask','scan','gameAssist','lexicon'].includes(op))return reject()
  if(op==='permit')proof.permits.push(args)
  if(op==='watch'||op==='update')hud=args[0]
  return run(evt,...args)
})
async function until(condition,message){
  for(let i=0;i<85;i++){
    if(await condition())return
    await delay(38)
  }
  throw Error('未等到 '+message)
}
function exit(error){
  if(error)console.error(error)
  fs.writeFileSync(path.join(out,error?'failure.json':'personal.json'),JSON.stringify(proof,null,2))
  if(!error)console.log('PERSONAL PASS',JSON.stringify({version:pack.version,reads:proof.reads,blocked:proof.blocked,shots:proof.shots.length,hits:proof.hits.length}))
  app.exit(error?1:0)
}
app.once('browser-window-created',(_,win)=>{
  win.isFocused=win.isVisible=()=>visible
  win.show=win.showInactive=()=>{visible=true;win.emit('show')}
  win.hide=()=>{visible=false;win.emit('hide')}
  win.moveTop=()=>{}
  win.setSize(396,480)
  app.on('browser-window-created',(_,hint)=>{
    hint.showInactive=hint.moveTop=()=>{}
    hint.show=()=>proof.errors.push('不应激活提示窗')
  })
  const w=win.webContents
  w.setBackgroundThrottling(false)
  w.on('console-message',e=>{if(e.level==='error')proof.errors.push(e.message.slice(0,150))})
  w.once('did-finish-load',()=>testPage(win,w).then(()=>exit(),exit))
})
async function testPage(win,w){
  const js=s=>w.executeJavaScript(s),sel=q=>'document.querySelector('+JSON.stringify(q)+')'
  const text=q=>js(sel(q)+'?.innerText')
  const capture=()=>w.capturePage(undefined,{stayHidden:true,stayAwake:true})
  const profile=()=>js('localStorage.getItem("lens.builds.v1")')
  const snapshot=()=>js('JSON.parse(localStorage.getItem("lens.lastAuto")||"null")?.state')
  async function phase(name,champion){
    pending={phase:name,id:champion?Match.getHero(champion).id:0}
    assert.equal(typeof poll,'function')
    await poll()
    if(champion)await until(async()=>await text('.pkHero h2')===champion,name+' '+champion)
    else if(name==='InProgress')await until(async()=>observer&&(await snapshot())?.observation?.at===gamePacket.gameData.gameTime,'进入指定对局')
    else if(name==='EndOfGame')await until(async()=>visible&&(await snapshot())?.observation?.ended&&await text('.xrChoice'),'自动复盘')
  }
  function frame(time,items=[]){
    gamePacket=sample(hero,time,items.map(name=>pack.base.items.find(i=>i.name===name).id))
  }
  async function read(time,items){
    frame(time,items)
    await js('window.syncPersonal()')
    assert.equal(proof.reads.at(-1),time)
  }
  async function size(width,height){
    win.setSize(width,height)
    await until(()=>js('innerWidth==='+width+'&&innerHeight==='+height),'桌面尺寸 '+width+' × '+height)
    await capture()
  }
  async function photograph(name){
    await capture()
    const picture=await capture()
    assert.ok(!picture.isEmpty())
    const png=picture.toPNG(),size=proof.screens[name].size
    const pixels=[png.readUInt32BE(16),png.readUInt32BE(20)]
    assert.ok(pixels.every((v,i)=>Math.abs(v-size[i]*proof.dpr)<=1),name+' 截图尺寸')
    proof.screens[name].pixels=pixels
    fs.writeFileSync(path.join(out,name+'.png'),png)
    proof.shots.push(name)
  }
  // 输出原始位置供复查。按钮中心与最近滚动容器都要可用，不自动滚动。
  async function measure(q,part){
    const m=await js('('+function(selector,part){
      const control=document.querySelector(selector)
      const el=part?control?.closest('.pkPath')?.querySelector(part):control
      if(!el||el.disabled||!el.getClientRects().length)return null
      const r=el.getBoundingClientRect(),container=el.closest('#draftList,#inside,#page')||document.body
      const port=container.getBoundingClientRect()
      const hit=el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))
      const inside=r.top>=port.top-1&&r.bottom<=port.bottom+1&&r.left>=port.left-1&&r.right<=port.right+1
      return {hit,inside,scroll:container.scrollTop,label:el.getAttribute('aria-label'),text:el.innerText,
        rect:[r.left,r.top,r.right,r.bottom].map(Math.round),limit:Math.round(port.bottom)}
    }+')('+JSON.stringify(q)+','+JSON.stringify(part||'')+')')
    proof.hits.push({q,part,...m})
    return m
  }
  const button=(action,id,scope='')=>scope+'[data-a="'+action+'"]'+(id?'[data-v="'+id+'"]':'')
  async function click(action,id,scope){
    const q=button(action,id,scope),m=await measure(q)
    assert.ok(visible&&m?.hit&&m.inside&&!m.scroll,q+' '+JSON.stringify(m))
    await js('(()=>{const t='+sel(q)+';t.focus({preventScroll:true});t.click()})()')
    await capture()
  }
  await until(async()=>visible&&await js('!!document.querySelector("#launch [data-a=draftFollowAccept]:enabled")'),'首次启动')
  assert.equal(await profile(),null)
  await js('localStorage.setItem("lens.builds.v1",'+JSON.stringify(original)+')')
  async function reload(){
    const loaded=once(w,'did-finish-load')
    w.reload()
    await loaded
    const count=JSON.parse(original).rows.length
    await until(()=>js('!HexBuilds.busy()&&HexBuilds.profile.state().available.length==='+count),'载入临时个人库')
    assert.equal(await js('HexBuilds.info().version'),pack.version)
    assert.equal(await profile(),original)
    await capture()
  }
  await reload()
  proof.dpr=await js('devicePixelRatio')
  const scale=process.argv.find(v=>v.startsWith('--force-device-scale-factor='))
  if(scale)assert.equal(proof.dpr,Number(scale.split('=')[1]))
  await js('('+function(){
    const schedule=window.setInterval
    window.setInterval=(fn,ms,...args)=>{
      if(ms===5000&&fn.name==='sync'){
        window.syncPersonal=fn
        return schedule(fn,600000)
      }
      return schedule(fn,ms,...args)
    }
    const log=window.personalInputs=[]
    for(const type of ['click','keydown','input','change','submit'])document.addEventListener(type,e=>{
      const data=e.target.closest('button')?.dataset
      log.push(type==='click'&&data?.a?[data.a,data.v].filter(Boolean).join('/'):type)
    },true)
    new MutationObserver(events=>{for(const e of events)if(e.oldValue===null)log.push('dialog')})
      .observe(document.querySelector('#dialog'),{attributeFilter:['open'],attributeOldValue:true})
  }+')()')
  async function inputs(label,expected=[]){
    const actual=await js('window.personalInputs.splice(0)')
    actual.push(...pressed.splice(0))
    proof.actions.push({label,actual})
    assert.deepEqual(actual,expected,label)
  }
  assert.equal(await js('document.querySelectorAll("#launch [data-a=draftFollowAccept]:enabled").length'),1)
  assert.equal(await js('document.querySelector("#dialog").open'),false)
  assert.deepEqual(proof.reads,[])
  assert.deepEqual(proof.permits,[])
  assert.ok(!observer&&!poll)
  await until(()=>text('#launch [data-a=draftFollowAccept]'),'显示授权范围')
  await click('draftFollowAccept','full','#launch ')
  await until(()=>typeof poll==='function','开始跟随')
  assert.deepEqual(proof.permits,[[true,true,true]])
  await inputs('授权',['draftFollowAccept/full'])

  const small=[396,480],large=[454,834]
  const custom=[[a,first,2],[b,second,1]],pairs=[[mainId,'残疫'],...custom]
  const draft='.pkRoutes ',inline='#journeyInline ',detail='#journeyChoice '
  const hasPersonal=v=>/个人|自定/.test(v)
  const onScreen=m=>m?.hit&&m.inside&&m.scroll===0
  // 以按钮实际公布的可访问名称为准，既检查两个个人标记不同，也防止在交接或复盘时标记串号。
  const names={},tags=new Map()
  const tag=value=>value?.match(/(?:个人|自定|内置)\s*\d*/)?.[0].trim()
  function identity(key,id,value){
    names[key]=value
    inspect(!!tags.get(id)&&tag(value)===tags.get(id),key+' 缺少或错用 '+id+' 标识')
  }
  async function screen(key){
    assert.equal(await profile(),original,'个人记录发生改写')
    const state=await snapshot()
    proof.screens[key]={visible,path:state?.pathId,items:state?.items,hero:state?.hero,owner:hud?.signal?.owner,
      nextId:hud?.nextId,next:hud?.next,gear:hud?.gear,status:hud?.status,notice:hud?.notice,
      title:await text('.xpAutoName span'),summary:await text('.xpAutoStatus'),plan:await text('.planned'),
      final:await text('.xrChoice'),size:await js('[innerWidth,innerHeight]')}
    await photograph(key)
    return proof.screens[key]
  }
  function verify(s,id,items){
    assert.equal(s.hero,hero)
    assert.equal(s.pathId,id)
    assert.deepEqual(s.items,items)
    assert.deepEqual(s.picked,[])
    assert.equal(s.buildBook.version,pack.version)
    assert.equal(s.buildTrail.version,pack.version)
    assert.equal(s.buildBook.patch,pack.patch)
    assert.ok(!s.legacyBuilds)
    assert.ok(!JSON.stringify(s).includes('仅供离线回归'))
    for(const [key,item,revision] of custom){
      const r=s.buildBook.builds.find(r=>r.id===key)
      assert.equal(r.status,'custom')
      assert.equal(r.revision,revision)
      assert.equal(r.name,builtin.name)
      assert.deepEqual(r.gear,[item])
    }
    assert.equal(s.buildBook.builds.find(r=>r.id===builtin.id).name,builtin.name)
  }
  async function tracked(key,id,items){
    const uid=id===mainId?builtin.id:id
    await until(async()=>hud?.signal?.owner===uid&&(await snapshot())?.pathId===id,'锁定 '+uid)
    verify(await snapshot(),id,items)
    const view=await screen(key)
    identity(key,id,view.title)
    if(id===mainId)assert.ok(!hasPersonal(view.title))
    return view
  }
  async function options(key,scope){
    await capture()
    const action=scope===draft?'draftChoose':'setPath'
    const rows=await js('Array.from(document.querySelectorAll('+JSON.stringify(button(action,null,scope))+'),n=>n.dataset.v)')
    assert.equal(rows.length,new Set(rows).size)
    const labels=[]
    for(const [id,item] of pairs){
      const q=button(action,id,scope)
      assert.ok(rows.includes(id),key+' 缺 '+id)
      const m=await measure(q)
      const terms=scope===draft?await measure(q,'.pkNeeds'):m
      const proofText=scope===draft?(await measure(q,'.pkProof')).text:m.text
      assert.equal(hasPersonal(proofText),id!==mainId,key+' '+id+' 归属')
      assert.ok(terms.text.includes(item),key+' '+id+' 必需装备')
      inspect(onScreen(m)&&onScreen(terms),key+' '+id+' 按钮或必要条件未完整露出')
      if(scope===draft)tags.set(id,tag(m.label))
      else identity(key+' '+id,id,m.label)
      labels.push(m.label)
    }
    inspect(hasPersonal(tags.get(a))&&hasPersonal(tags.get(b))&&tags.get(a)!==tags.get(b),key+' 两条个人标记未区分')
    inspect(new Set(labels).size===pairs.length,key+' 同名按钮的无障碍名称重复')
    return rows
  }
  // 从界面实际载入的同一版本取选择项，单独探测过期票据。不更改应用内状态或存档。
  async function handoffChecks(){
    const live=Match.live(game.decodeLive(gamePacket),Match.blank())
    const result=await js('('+function(id,s){
      HexBuilds.pin(s)
      const view=HexDraft.paths(HEX_DATA,s.hero)
      const row=view.rows.find(r=>r.id===id)
      const choice={hero:s.hero,round:9,uid:row.uid,pathId:id,revision:row.revision,version:view.version,edition:HexPaths.edition}
      const run=(c={},state={})=>HexDraft.handoff(HEX_DATA,{...choice,...c},{...s,...state},{round:9,state:'playing'})
      return {valid:run(),stale:[run({revision:row.revision-1}),run({version:view.version+1}),run({round:8}),
        run({uid:'u-different'}),run({hero:'锤石'}),run({},{mode:'CLASSIC'}),run({},{source:'自动快照'})]}
    }+')('+JSON.stringify(a)+','+JSON.stringify(live)+')')
    assert.equal(result.valid.pathId,a)
    for(const v of result.stale)assert.ok(!v.pathId&&v.reason)
    proof.rejected=result.stale.map(v=>v.reason)
  }
  async function recap(key,initial,expected){
    const s=await snapshot()
    assert.ok(visible&&s.observation.ended)
    verify(s,b,[first,second])
    verify(HexBuildClient.restore(s),b,[first,second])
    assert.deepEqual(s.buildTrail.events.map(e=>[e.at,e.kind,e.value]),expected)
    const view=await screen(key)
    const events=await js('Array.from(document.querySelectorAll(".xrEvent"),e=>e.textContent)')
    proof.screens[key].events=events
    const lines=events.filter(v=>/^(指定|改选)/.test(v)).map(v=>v.replace(/^(指定|改选)[ ·]*/,''))
    assert.equal(lines.length,2)
    assert.ok((await text('.xrVersion')).includes(String(pack.version)))
    assert.match(await text('.xrStatus'),/条件已满足/)
    identity(key,b,view.final)
    identity(key+' 指定',initial,lines[0])
    identity(key+' 改选',b,lines[1])
    if(initial===mainId)assert.ok(!hasPersonal(lines[0]))
    inspect(lines[0]!==lines[1],key+' 时间线无法区分指定和改选')
    return s
  }

  // 长列表只验可滚动与选中末条，和默认两局零滚动单独统计。
  if(longList){
    const id='u-long-1',name=longName(1)
    async function scrollChoice(label,scope,action){
      const q=button(action,id,scope)
      await capture()
      const before=await measure(q)
      assert.ok(visible&&before.scroll===0&&!before.inside&&!before.hit)
      assert.ok(before.label.includes(name))
      await screen(label+'-top')
      await js(sel(q)+'.scrollIntoView({block:"center",behavior:"instant"})')
      await capture()
      const after=await measure(q)
      assert.ok(after.hit&&after.inside&&after.scroll>0)
      assert.ok(scope!==draft||(await measure(q,'.pkNeeds')).inside)
      await screen(label+'-scrolled')
      await js(sel(q)+'.click()')
      await capture()
      await inputs(label+' 模拟滚动后点选',[action+'/'+id])
    }
    await size(...small)
    await phase('ChampSelect',hero)
    await scrollChoice('draft',draft,'draftChoose')
    frame(210)
    await phase('InProgress')
    verify(await snapshot(),id,[])
    await phase('EndOfGame')
    assert.equal(await text('.xrChoice'),name)
    await inputs('长名交接和结算')
    frame(260,[first])
    await phase('InProgress')
    verify(await snapshot(),undefined,[first])
    await scrollChoice('inline',inline,'setPath')
    await until(async()=>(await snapshot()).pathId===id,'滚动后选中长名')
    await phase('EndOfGame')
    assert.equal(await text('.xrChoice'),name)
    await screen('long-review')
    await inputs('长名复盘')
    await click('autoStop',undefined,'.xpAuto ')
    await until(()=>!poll&&!observer,'释放长列表跟随')
    await inputs('停止',['autoStop'])
    assert.deepEqual(proof.permits,[[true,true,true],[false]])
    assert.deepEqual(proof.reads,[210,260])
    assert.equal(await profile(),original)
    assert.equal(proof.blocked,0)
    assert.deepEqual(proof.errors,[])
    return
  }

  // 一局内只点一次预选。玩家自愿用游戏内已注册的改选键切换同名个人玩法。
  await size(...small)
  await phase('ChampSelect','锤石')
  assert.ok(!await js('!!document.querySelector(".pkPersonal")'))
  await phase('ChampSelect',hero)
  assert.match(await text('.pkHero'),/强度排名[\s\S]*历史胜率/)
  proof.draft=await options('选人首屏',draft)
  await screen('draft')
  await inputs('选前换人')
  assert.deepEqual(proof.reads,[])
  await click('draftChoose',a,draft)
  assert.equal(await js('document.querySelector(".pkPath.picked button").dataset.v'),a)
  identity('预选',a,(await screen('chosen')).plan)
  await inputs('预选',['draftChoose/'+a])
  frame(130)
  await phase('InProgress')
  const start=await tracked('start',a,[])
  assert.equal(start.visible,false)
  assert.ok(start.summary.includes('缺 '+first))
  await handoffChecks()
  await read(135,[first])
  const owned=await tracked('owned',a,[first])
  assert.match(owned.summary,/条件已满足/)
  assert.ok(owned.gear.includes('已购 '+first))
  assert.equal(owned.nextId,b)
  identity('下一条',b,owned.next)
  await inputs('携带个人玩法并自动读装备')
  const key='Control+Alt+F'
  observer.event({kind:'focus',rect:{x:0,y:0,w:1600,h:900}})
  await until(()=>keys.has(key),'注册局内改选')
  keys.get(key)()
  const switched=await tracked('switched',b,[first])
  await inputs('自愿改选',[key])
  assert.equal(switched.visible,false)
  assert.ok(switched.gear.includes('缺 '+second)&&switched.gear.includes('已购 '+first))
  identity('改选提示',b,switched.notice)
  inspect(owned.title!==switched.title,'两条同名个人玩法的主窗摘要重复')
  inspect(owned.next!==owned.title,'下一条与当前个人玩法无法区分')
  await read(140,[first,second])
  assert.match((await tracked('bought',b,[first,second])).summary,/条件已满足/)
  await phase('EndOfGame')
  const one=await recap('review',a,[[130,'choose',a],[135,'add',first],[135,'switch',b],[140,'add',second]])
  await inputs('自动结算及复盘')
  assert.deepEqual(proof.reads,[130,135,140])

  // 同英雄中途加入，不借用刚结束那一局的选择。仅从真实露出的内联按钮进入内置路线。
  frame(175,[first])
  await phase('InProgress')
  const fresh=await snapshot()
  verify(fresh,undefined,[first])
  assert.ok(fresh.captureId&&fresh.captureId!==one.captureId)
  assert.deepEqual(fresh.buildTrail.events,[])
  assert.match(await text('.xpAutoStatus'),/未指定流派/)
  proof.inline=await options('局中首屏',inline)
  assert.deepEqual(proof.inline.slice().sort(),proof.draft.slice().sort())
  assert.match(await text(button('setPath',a,inline)),/已购 中娅沙漏/)
  await screen('late')
  await inputs('中途加入')
  await click('setPath',mainId,inline)
  const standard=await tracked('builtin',mainId,[first])
  assert.match(standard.summary,/缺 大法师/)
  assert.match(standard.gear,/缺 残疫/)
  await inputs('点选内置',['setPath/'+mainId])
  await size(...large)
  await click('paths',undefined,'.xpAuto ')
  await until(()=>text('#journeyChoice .xcCurrent'),'当前内置标识')
  identity('改选前',mainId,await text('#journeyChoice .xcCurrent'))
  assert.ok(!hasPersonal(await text('#journeyChoice .xcCurrent')))
  assert.match(await text('#journeyChoice [aria-current=true]'),/大法师居家办公/)
  await screen('changing')
  await click('setPath',b,detail)
  assert.ok(!await js('document.querySelector("#dialog").open'))
  const change=await tracked('personal',b,[first])
  assert.ok(change.summary.includes('缺 '+second))
  await inputs('主动展开并改选',['paths','dialog','setPath/'+b])
  await read(180,[first,second])
  await phase('EndOfGame')
  const events=[[175,'choose',mainId],[175,'switch',b],[180,'add',second]]
  const two=await recap('review2',mainId,events)
  await inputs('第二局装备更新与结算')
  assert.deepEqual(proof.reads,[130,135,140,175,180])
  await click('autoStop',undefined,'.xpAuto ')
  await until(()=>!poll&&!observer&&!keys.has(key),'停止跟随并释放改选键')
  await inputs('主动停止',['autoStop'])
  assert.deepEqual(proof.permits,[[true,true,true],[false]])

  // 存档复查与正常跟局分开计数，不能依赖仍在内存中的当前选择。
  await reload()
  await click('launchOffline')
  await click('history')
  await click('lastAuto',undefined,'#dialog ')
  await click('tab','review')
  await until(()=>text('.xrChoice'),'重开本机复盘')
  const reopened=await recap('restored',mainId,events)
  assert.deepEqual(reopened,two)
  assert.deepEqual(proof.screens.restored.events,proof.screens.review2.events)
  assert.deepEqual(proof.reads,[130,135,140,175,180])
  assert.equal(await js('localStorage.getItem("lens.history")'),null)
  assert.equal(await profile(),original)
  assert.deepEqual(proof.client,['ChampSelect','ChampSelect','InProgress','EndOfGame','InProgress','EndOfGame'])
  assert.equal(proof.blocked,0)
  assert.deepEqual(proof.errors,[])
  proof.names=names
  assert.deepEqual(proof.issues,[],'同名与可见性检查')
}
setTimeout(()=>exit(Error('个人玩法桌面验证超时')),60000)
local('main.cjs')
