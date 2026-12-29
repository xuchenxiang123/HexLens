'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const vm=require('node:vm'),fs=require('node:fs')
const {cases,frame,input,roster,cities,batches}=require('./experience-signal-scenes.cjs')
const {brief}=require('../app/experience-signal.js')
const O=require('../app/build-observation.js')
const c=cases()
const show=(key,extra)=>brief({...c[key],...extra})
const one=(added=[],removed=[],upgraded=[])=>({added,removed,upgraded})
const check=result=>{
  assert.ok(result)
  assert.deepEqual(Object.keys(result),['tag','status'])
  assert.match(result.tag,/^\p{Script=Han}{1,3}$/u)
  assert.ok(result.status.length>0&&result.status.length<=80)
  assert.doesNotMatch(result.status,/[\p{Cc}\u061c\u200b\u200e\u200f\u2028-\u202e\u2066-\u2069]|卖出|售出|请按|按键|Ctrl|自动购买|待填|补录|建议出装/u)
}
test('浏览器和 CommonJS 使用同一事实，不写入输入，不依赖游戏、窗口、计时或网络',()=>{
  const context=vm.createContext({})
  for(const file of ['build-match','experience-signal'])
    vm.runInContext(fs.readFileSync(require.resolve('../app/'+file+'.js'),'utf8'),context)
  for(const m of Object.values(c)){
    const previous=JSON.stringify(m),result=brief(m)
    assert.equal(JSON.stringify(context.HexExperienceSignal.brief(m)),JSON.stringify(result))
    assert.deepEqual(brief(m),result)
    assert.equal(JSON.stringify(m),previous)
    if(result)check(result)
  }
  assert.equal(brief,globalThis.HexExperienceSignal.brief)
  assert.equal(brief(),null)
  assert.equal(brief(null),null)
})
test('开场只列英雄、指定流派和生效的城邦。更正可见，候选和装备不反推城邦',()=>{
  assert.deepEqual(show('opening'),{tag:'开场',status:'艾希 · 大法师居家办公'})
  assert.deepEqual(show('city'),{tag:'开场',status:'艾希 · 大法师居家办公 · 城邦 音乐大师'})
  assert.deepEqual(show('manual'),{tag:'开场',status:'锤石 · 灯笼接应 · 城邦修正 心之钢'})
  assert.deepEqual(show('manual',{showName:''}),show('lantern'))
  assert.deepEqual(show('bought',{kind:'opening',candidates:['音乐大师'],showGear:false}),show('lantern'))
  assert.equal(show('opening',{hero:''}),null)
  assert.deepEqual(show('city',{showGear:false,itemsKnown:false}),show('city'))
  assert.equal(show('bought',{showGear:false}),null)
  assert.equal(show('bought',{showGear:undefined}),null)
})
test('无指定、换人、错误模式、不可用和读数中断时不出提示，关闭装备不改变开场',()=>{
  for(const id of ['city','bought']){
    for(const patch of [{row:null},{kind:'other'},{mode:'minimal'},{mode:'other'},{hero:'安妮'}])
      assert.equal(show(id,patch),null,id)
    for(const fields of [{name:''},{flow:false},{available:false},{checks:[{kind:'signal'}]},
      {evidence:'invalid'},{evidence:'review'}])assert.equal(show(id,{row:{...c[id].row,...fields}}),null)
    assert.deepEqual(show(id,{mode:'always'}),show(id))
  }
  for(const id of ['first','partial','restored','stale','cancelled','restart','unchanged','unrelated'])
    assert.equal(show(id),null,id)
  assert.equal(c.restart.change,undefined)
  assert.equal(c.restored.change,undefined)
})
test('相邻两次完整读数是唯一变化来源。重复帧沿用同一事件，是否再展示交由宿主',()=>{
  const s={...frame('艾希',{items:['残疫']}),pathId:'ashe'}
  assert.equal(brief(input(s)),null)
  const t=frame('艾希',{old:s,items:['残疫','帝国指令']})
  const m=input(t)
  assert.deepEqual(brief(m),{tag:'装备',status:'新增 帝国指令'})
  const held=frame('艾希',{old:t,items:t.items})
  assert.equal(held.observation.change.at,t.time)
  assert.deepEqual(brief(input(held)),brief(m))
  O.stale(held)
  const after=frame('艾希',{old:held,items:[]})
  assert.equal(brief(input(after)),null)
  for(const patch of [{itemsKnown:false},{itemsKnown:undefined},{items:[]},{items:null},{items:[null]},
    {items:['帝国指令',42]},{change:null},{change:one()}])assert.equal(brief({...m,...patch}),null)
  assert.equal(show('removed',{items:['末日寒冬']}),null)
  for(const items of [[],['凛冬之临'],['凛冬之临','末日寒冬']])
    assert.equal(show('upgrade',{items}),null)
})
test('无核心、无必需装备、参考备选和个人可替分别按自选清单过滤',()=>{
  assert.deepEqual(c.lantern.row.core,[])
  assert.deepEqual(c.reference.row.gear,[])
  assert.equal(show('bought').status,'新增 心之钢、凛冬之临')
  assert.equal(show('reference').status,'新增 千变者贾修')
  assert.equal(show('swap').status,'新增 兰顿之兆')
  assert.equal(show('alternative').status,'新增 时光之杖')
  assert.equal(show('alternative',{row:c.lantern.row}),null)
  assert.equal(show('bought',{row:c.reference.row}).status,'新增 心之钢')
  const unrelated=['红水晶','长剑']
  assert.equal(show('bought',{items:unrelated,change:one(unrelated)}),null)
  assert.equal(show('bought',{items:[],change:one([],unrelated)}),null)
  assert.equal(show('bought',{items:['魔切'],change:one([],[],[['魔宗','魔切']])}),null)
})
test('升级与移除保留原意，混合变化不重计，不从同帧的增减自行配对',()=>{
  assert.equal(show('upgrade').status,'升级 凛冬之临→末日寒冬')
  assert.equal(show('removed').status,'移除 末日寒冬')
  assert.equal(show('mixed').status,'升级 凛冬之临→末日寒冬 · 新增 狂徒铠甲 · 移除 心之钢')
  const pair=['凛冬之临','末日寒冬']
  const change=one(['末日寒冬','狂徒铠甲','狂徒铠甲'],['心之钢','心之钢','凛冬之临'],[pair,pair])
  assert.deepEqual(show('mixed',{change}),show('mixed'))
  const separate=one(['狂徒铠甲'],['心之钢'])
  assert.equal(show('mixed',{change:separate}).status,'新增 狂徒铠甲 · 移除 心之钢')
  assert.match(show('batch').status,/升级 .+→.+等4件.*新增2件.*移除2件/)
  const noBook={...c.removed.row,upgrades:undefined}
  assert.equal(show('removed',{row:noBook}),null)
  assert.deepEqual(show('upgrade',{row:noBook}),show('upgrade'))
  assert.equal(show('upgrade',{items:['末日寒冬'],change:one(['末日寒冬'])}).status,'新增 末日寒冬')
  for(const [from,to] of Object.entries(HEX_LIBRARY.base.upgrades)){
    const row={...c.lantern.row,gear:[from],order:[],swap:[],checks:[]}
    assert.equal(show('removed',{row:{...row,hero:'艾希'},items:[],change:one([],[to])}),null)
    assert.equal(show('removed',{row,items:[],change:one([],[to])}).status,'移除 '+to)
    assert.equal(show('upgrade',{row,items:[to],change:one([],[],[[from,to]])}).status,'升级 '+from+'→'+to)
  }
})
test('超长名称缩写保留首尾和整段城邦，清理换行与方向控制符，不拆字素',()=>{
  assert.match(show('long').status,/^艾希 · 居家办公.+…乙版 · 城邦修正 音乐大师$/)
  const unit='👩‍💻'
  const row={...c.long.row,name:'\u202e'+unit.repeat(5)+'\n家乙'}
  const full=show('long',{row:{...row,name:'\u200e\u061c'+row.name+'\u200f'}})
  check(full)
  assert.equal(full.status,'艾希 · '+unit.repeat(5)+' 家乙 · 城邦修正 音乐大师')
  const result=show('long',{row:{...row,name:'\u202e'+unit.repeat(6)+'\n家乙'}})
  check(result)
  assert.match(result.status,/^艾希 · (?:👩‍💻)+\s*…家乙 · 城邦修正 音乐大师$/u)
  const stress={family:'👨‍👨‍👧‍👦…',emoji:'👩‍💻…👩‍💻',combining:'A\u0301A\u0301A\u0301…A\u0301A\u0301',wide:'WWW…WW',single:'个人流派'}
  for(const [id,title] of Object.entries(stress)){
    const info=show(id)
    check(info)
    assert.equal(info.status,'烈娜塔 · 戈拉斯克 · '+title+' · 城邦修正 音乐大师')
  }
  assert.equal(show('long',{showName:'过长'.repeat(40)}),null)
})
test('当前库全部可选路线、城邦和装备关联。多件变化须保留明确件数或逐件列明',t=>{
  let openings=0,singles=0
  const totals=roster(({id,opening,items,index,bought,removed})=>{
    const {hero,row}=opening
    if(!index){
      assert.equal(brief(opening).status,hero+' · '+row.name)
      openings++
      for(const showName of cities)for(const showManual of [true,false]){
        const result=brief({...opening,showName,showManual})
        check(result)
        assert.equal(result.status,hero+' · '+row.name+' · '+(showManual?'城邦修正 ':'城邦 ')+showName,id)
        openings++
      }
    }
    if(!items.length)return
    for(const [label,v] of [['新增',bought],['移除',removed]]){
      const result=brief(v)
      check(result)
      assert.ok(result.status.startsWith(label))
      assert.ok(result.status.includes(items.length+'件')||items.every(n=>result.status.includes(n)),id)
      for(const name of items){
        const [before,after]=label==='新增'?[[],[name]]:[[name],[]]
        const change=O.gearChange(before,after,row.upgrades)
        const single=brief({...v,items:after,change})
        assert.deepEqual(single,{tag:'装备',status:label+' '+name},id)
        singles++
      }
    }
  })
  assert.equal(totals.heroes,HEX_LIBRARY.base.heroes.length)
  assert.equal(totals.rows,HEX_LIBRARY.builds.filter(r=>!['review','invalid'].includes(r.status)).length)
  assert.equal(openings,totals.rows*(1+cities.length*2))
  assert.equal(singles,2*totals.references)
  t.diagnostic(JSON.stringify({...totals,cities:cities.length,openings,singles}))
})
test('原生发送包只带一行，Game Assist 继续只投影选卡。系统进程用内存管道代替',()=>{
  const {project}=require('./experience-channels.cjs')
  const native=require('../app/native.cjs')
  const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream')
  const child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),exitCode:0})
  const records=[]
  child.stdin.on('data',buf=>records.push(JSON.parse(String(buf))))
  const layer=native.start(()=>assert.fail('没有启动真实原生进程'),()=>child)
  try{
    for(const key of ['city','long','upgrade','removed','mixed','batch']){
      const info=show(key)
      const view={cards:[],scene:'idle',...info}
      layer.show(27,{x:0,y:0,w:1920,h:1080},view)
      const packet=records.at(-1)
      assert.equal(packet.tag,info.tag)
      assert.equal(packet.status,info.status)
      assert.deepEqual(Object.keys(packet).sort(),['cards','h','pid','scene','status','tag','w','x','y'])
      assert.deepEqual(project(view),{cards:[]})
    }
    assert.equal(records.length,6)
  }finally{
    layer.stop()
    child.stdout.end()
    child.stdin.destroy()
  }
})

test('六个装备槽同时变化时每类都有文字或件数。升级优先保留原件和结果',t=>{
  let combinations=0
  for(const {model,changes,changed} of batches(c.batch)){
    const result=brief(model),{change}=model
    if(!changed){assert.equal(result,null);continue}
    combinations++
    check(result)
    const {status}=result
    for(const [label,group] of [['升级',changes.map(p=>p.join('→'))],['新增',change.added],['移除',change.removed]]){
      assert.equal(status.includes(label),group.length>0,status)
      if(!group.length)continue
      assert.ok(status.includes(label+group.length+'件')||status.includes(label+' '+group[0]+'等'+group.length+'件')||
        status.includes(label+' '+group.join('、')),status)
    }
    if(changes.length)assert.ok(status.includes(changes[0].join('→')),status)
  }
  t.diagnostic(JSON.stringify({combinations}))
})
