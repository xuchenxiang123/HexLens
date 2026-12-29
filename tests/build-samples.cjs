'use strict'
// 只产生临时更新演练数据，不写业务目录。用真实 ID 模拟文案调整、失效与恢复。
const P=require('../app/build-package.cjs')
function revise(r,pack,note='测试调整'){
  r.revision=pack.version
  r.history.push({version:pack.version,date:pack.updated,note})
  r.checked=pack.updated
  return r
}
function change(before,modify){
  const p=structuredClone(before)
  p.version++
  const row=p.builds.find(r=>r.id==='h412-lantern')
  revise(row,p)
  row.summary='仅用于本地演练的第 '+p.version+' 版。'
  if(modify)modify(p)
  return p
}
function sample(before){
  return change(before,p=>{
    const replay=revise(p.builds.find(r=>r.id==='h22-volley'),p,'演练暂时失效')
    replay.status='invalid';replay.confidence='已确认失效'
    const extra=structuredClone(p.builds.find(r=>r.id==='h412-lantern'))
    extra.id='h412-simulation'
    extra.name='本地新增演练'
    extra.history=[{version:p.version,date:p.updated,note:'测试新增'}]
    p.builds.push(extra)
  })
}
const checked=async(store,pack)=>{
  const result=await store.run('check',{bytes:P.encode(pack)})
  return {trusted:true,sha256:result.sha256}
}
module.exports={sample,change,checked,revise}
