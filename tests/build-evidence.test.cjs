'use strict'
// 只测试对照器的拒绝路径。真实逐行结果由两份独立运行的测试脚本生成。
const test=require('node:test'),assert=require('node:assert/strict')
const {report}=require('../tools/build-evidence.cjs'),P=require('../app/build-package.cjs')
const pack={version:1,gamePatch:'test',builds:[
  {hero:'测试',heroId:1,id:'h1-x',revision:1,status:'theory',name:'合成',gear:['装备'],core:['强化'],alt:[]},
  {hero:'测试',heroId:1,id:'h1-y',revision:1,status:'review',name:'隔离'}]}
const shell={version:1,sha256:P.digest(P.encode(pack))}
const common=pack.builds.map(b=>({uid:b.id,hero:b.hero,status:b.status,revision:b.revision}))
const isolated={...common[1],isolated:true}
const ui={...shell,rows:[{...common[0],reviewed:true,checks:2,complete:false,slots:4,gear:1},isolated]}
const auto={...shell,rows:[{...common[0],readback:true,slots:[3,4],groups:1,gear:1},isolated]}
test('逐行对照核验数据包、版本与身份，不接受拼凑、重复或错位的结果',()=>{
  assert.match(report(pack,ui,auto),/合成.*可选.*4 列.*1 组.*待验/)
  assert.throws(()=>report(pack,ui,{...auto,version:2}),/数据包/)
  assert.throws(()=>report(pack,{...ui,sha256:'0'.repeat(64)},auto),/数据包/)
  assert.throws(()=>report(pack,{...ui,rows:[isolated]},auto),/条目数/)
  assert.throws(()=>report(pack,ui,{...auto,rows:[isolated,isolated]}),/重复/)
  for(const change of [{uid:'bad'},{hero:'另一位'},{revision:2},{status:'community'}]){
    assert.throws(()=>report(pack,ui,{...auto,rows:[{...auto.rows[0],...change},isolated]}),/英雄、证据或版本/)
  }
})
test('核验主窗回读、跟局三四列与装备组数，两侧必须同时隔离待核条目',()=>{
  for(const change of [{slots:1},{gear:0},{reviewed:false},{checks:null}]){
    assert.throws(()=>report(pack,{...ui,rows:[{...ui.rows[0],...change},isolated]},auto),/主窗|桌面/)
  }
  for(const change of [{slots:[3]},{gear:2},{groups:0},{readback:false}]){
    assert.throws(()=>report(pack,ui,{...auto,rows:[{...auto.rows[0],...change},isolated]}),/跟局/)
  }
  assert.throws(()=>report(pack,{...ui,rows:[ui.rows[0],{...isolated,reviewed:true}]},auto),/不能预选/)
  assert.throws(()=>report(pack,ui,{...auto,rows:[auto.rows[0],{...isolated,isolated:false}]}),/不能预选/)
})
