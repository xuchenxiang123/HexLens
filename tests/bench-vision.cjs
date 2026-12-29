'use strict'
// node tests/bench-vision.cjs [app 目录]。只用确定性几何图案，不采集用户画面。
const path=require('node:path')
const assert=require('node:assert/strict')
const root=path.resolve(process.argv[2]||path.join(__dirname,'../app'))
const {createMatcher,encodeBitmap}=require(path.join(root,'icons.cjs'))
const {Tracker}=require(path.join(root,'tracking.js'))
const index=require(path.join(root,'icon-index.json'))
const {augments}=require(path.join(root,'../mcp/catalog.json'))
const entries=Object.entries(augments).map(([id,name])=>({id:+id,name}))
const groups=index.groups.slice(),names=[],icons=[]
for(const shape of [(x,y)=>x*x+y*y<95,(x,y)=>Math.abs(x-y)<4,(x,y)=>Math.abs(x+y)<4,
  (x,y)=>Math.min(Math.abs(x),Math.abs(y))<3]){
  const bgra=Buffer.alloc(4096),rgb=Buffer.alloc(3072)
  for(let p=0;p<1024;p++){
    if(!shape((p&31)-16,(p>>5)-16))continue
    bgra.set([126,189,238,255],p*4)
    rgb.set([238,189,126],p*3)
  }
  const i=groups.findIndex(g=>g.ids.length===1&&!names.includes(augments[g.ids[0]]))
  groups[i]={...groups[i],feature:encodeBitmap(bgra,32)}
  names.push(augments[groups[i].ids[0]])
  icons.push(rgb.toString('base64'))
}
const match=createMatcher({groups},entries)
for(const [i,icon] of icons.entries()){
  for(const lookup of [match,match.board]){
    const found=lookup(icon)
    assert.ok(found?.strong)
    assert.deepEqual(found.names,[names[i]])
  }
}
const round=n=>Number(n.toFixed(4))
const variant=(icon,serial)=>{
  const bytes=Buffer.from(icon,'base64')
  bytes.writeUInt16LE(serial,0)
  return bytes.toString('base64')
}
function measure(kind,changed){
  match.clear?.()
  const tracker=new Tracker(entries.map(e=>e.name),match)
  const frame={panel:'open',columns:4,centers:[.23,.41,.59,.77],changed:[],lines:[],
    rect:{x:0,y:0,w:1920,h:1080}}
  let armed=0
  const rows=Array.from({length:138},(_,i)=>icons.map((icon,j)=>j<changed?variant(icon,i+1):icon))
  function trial(i){
    if(kind==='board'){
      const restored=rows[i].map(icon=>match.board(icon)?.names[0])
      assert.deepEqual(restored,names)
      return
    }
    const event=tracker.frame({...frame,icons:rows[i],seq:i+1},185*i)
    if(event)assert.deepEqual(event.slots.map(c=>c.name),names)
    if(tracker.armed)armed++
  }
  for(let i=0;i<18;i++)trial(i)
  const samples=[],cpu=process.cpuUsage()
  for(let i=18;i<rows.length;i++){
    const start=performance.now()
    trial(i)
    samples.push(performance.now()-start)
  }
  const cost=process.cpuUsage(cpu)
  if(kind==='cards')assert.equal(armed,rows.length-1)
  samples.sort((a,b)=>a-b)
  return {kind,changed,samples:samples.length,p50:round(samples[59]),p95:round(samples[113]),
    cpuMsPerRow:round((cost.user+cost.system)/1000/samples.length)}
}
const cases=[measure('cards',0),measure('cards',1),measure('cards',4),measure('board',0),measure('board',4)]
console.log(JSON.stringify({node:process.version,groups:groups.length,cases}))

// 可选第二个应用目录。相同词库和随机种子下对照各返回值，另测同图、强弱冲突与不足三项的尾部。
if(process.argv[3]){
  const original=require(path.resolve(process.argv[3],'icons.cjs')).createMatcher
  let seed=497
  const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed>>>24}
  let weak=0,strong=0,unknown=0,review=0
  const near=Buffer.from(groups[0].feature,'base64')
  near[124]^=1
  for(const set of [groups,groups.slice(0,-1),groups.slice(0,-2),
    [groups[0],{...groups[0],ids:groups[1].ids},...groups.slice(2)],
    [groups[0],{...groups[1],feature:near.toString('base64')},...groups.slice(2)]]){
    const before=original({groups:set},entries),after=createMatcher({groups:set},entries)
    for(let i=0;i<180;i++){
      const b=Buffer.from(icons[i%4],'base64')
      for(let j=0;j<b.length;j++)if(next()<i%90)b[j]=next()
      const tile=b.toString('base64')
      for(const [a,z] of [[before,after],[before.board,after.board]]){
        const expected=a(tile)
        assert.deepEqual(z(tile),expected)
        assert.deepEqual(z(tile),expected)
        if(!expected)unknown++
        else if(expected.strong)strong++
        else weak++
        if(expected?.review)review++
      }
    }
  }
  assert.ok(weak&&strong&&unknown&&review)
  console.log(JSON.stringify({weak,strong,unknown,review}))
}
