'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {encodeBitmap,createMatcher}=require('../app/icons.cjs')
const {createIconStore}=require('../app/icon-store.cjs')
const {dictionary,panelRow,Tracker,fuse}=require('../app/tracking.js')
const {matchCards}=require('../app/game.cjs')

// 用几何图案覆盖与桌面端相同的 BGRA 模板、RGB 采样和编码流程，不存游戏截图。
function glyph(shape){
  const bgra=Buffer.alloc(32*32*4),rgb=Buffer.alloc(32*32*3)
  for(let y=0;y<32;y++)for(let x=0;x<32;x++){
    if(!shape(x-16,y-16))continue
    const p=y*32+x
    bgra.set([126,189,238,255],p*4)
    rgb.set([238,189,126],p*3)
  }
  return {feature:encodeBitmap(bgra,32),tile:rgb.toString('base64')}
}
const glyphs=[glyph((x,y)=>x*x+y*y<95),glyph((x,y)=>Math.abs(x-y)<4),
  glyph((x,y)=>Math.abs(x+y)<4),glyph((x,y)=>Math.min(Math.abs(x),Math.abs(y))<3)]
const labels=['甲','乙','丙','丁','戊']
const entries=labels.map((name,id)=>({id:id+1,name}))
const groups=glyphs.map(({feature},i)=>({ids:i===3?[4,5]:[i+1],feature}))
const match=createMatcher({groups},entries)
const map=dictionary(labels)
const tiles=glyphs.map(g=>g.tile)
const centers=[.31,.50,.69]
const line=(i,text)=>({x:centers[i]-.04,w:.08,y:.39,h:.04,text})
const frame=(seq,extra={})=>({rect:{x:0,y:0,w:1280,h:720},seq,panel:'open',columns:3,
  centers,lines:[],icons:tiles.slice(0,3),changed:[],...extra})
const row=data=>panelRow(frame(1,data),map,match)
const names=slots=>slots.map(s=>s.name)

test('同一幅图跨 BGRA、RGB 可靠匹配，拒绝空图、平坦背景和畸形输入',()=>{
  for(const [i,tile] of tiles.entries()){
    assert.equal(match(tile)?.strong,true)
    assert.equal(match.board(tile)?.strong,true)
    assert.deepEqual(match.board(tile).names,match(tile).names)
    assert.deepEqual(match(tile).names,i===3?['丁','戊']:[labels[i]])
  }
  for(const invalid of [undefined,null,{},'s','?'.repeat(4096),Buffer.alloc(3072,170).toString('base64')])
    assert.equal(match(invalid),null)
  assert.throws(()=>encodeBitmap(Buffer.alloc(300),30),/尺寸/)
  assert.throws(()=>encodeBitmap(Buffer.alloc(4096),32),/形状/)
})

test('同图多卡、不同路径同特征均不能单靠图标猜名，弱匹配不推翻文字',()=>{
  assert.equal(fuse(map,'',tiles[3],match),null)
  assert.deepEqual(fuse(map,'戊',tiles[3],match),{name:'戊',via:'both'})
  const tied=createMatcher({groups:[groups[0],{...groups[0],ids:[2]}]},entries)
  assert.equal(tied(tiles[0]).strong,false)
  assert.deepEqual(tied.board(tiles[0]).names,['甲','乙'])
  assert.equal(fuse(map,'',tiles[0],tied.board),null)
  assert.equal(fuse(map,'',tiles[0],tied),null)
  assert.deepEqual(fuse(map,'乙',tiles[0],tied),{name:'乙',via:'text'})
  assert.equal(fuse(dictionary(['甲']),'',tiles[1],match),null)
})

test('内置索引里三个不同组共用同一特征，计分板保留神射法师等四个可能卡名',()=>{
  const {augments}=require('../mcp/catalog.json')
  const index=require('../app/icon-index.json')
  const entries=Object.entries(augments).map(([id,name])=>({id:+id,name}))
  const expected=['神射法师','威能之追求','罪恶快感','暴击律动'].sort()
  const base=index.groups.find(g=>g.ids.some(id=>augments[id]==='神射法师'))
  assert.ok(base)
  const shared=index.groups.filter(g=>g.feature===base.feature)
  assert.equal(shared.length,3)
  assert.deepEqual(shared.flatMap(g=>g.ids.map(id=>augments[id])).sort(),expected)
  // 索引不保存原始图像。仅替换同特征组的取样图案，保留真实分组、卡号和其余模板。
  const groups=index.groups.map(g=>g.feature===base.feature?{...g,feature:glyphs[0].feature}:g)
  const matcher=createMatcher({groups},entries)
  assert.deepEqual([...matcher.board(tiles[0]).names].sort(),expected)
  assert.equal(fuse(dictionary(expected),'',tiles[0],matcher.board),null)
})

test('强冲突、跨列重名和退役标题不能用图标补齐，其余卡位保持原位',()=>{
  const slots=row({lines:[line(0,'乙'),line(1,'乙'),line(2,'丙')]})
  assert.deepEqual(names(slots),['','','丙'])
  assert.equal(slots[2].via,'both')
  assert.deepEqual(names(row({lines:[line(0,'丙')]})),['','乙','丙'])
  assert.deepEqual(names(row({icons:[tiles[0],tiles[0],tiles[2]]})),['','','丙'])
  assert.deepEqual(names(row({lines:[line(0,'无休回复')]})),['','乙','丙'])
  assert.equal(row({lines:[line(0,'法力碎片'),line(1,'暴击碎片')]}),null)
  assert.deepEqual(names(row({icons:tiles,lines:[line(0,'甲')]})),['甲','',''])
})

test('四列分开匹配，最后一列的共用图标仅与该列文字共同确认',()=>{
  const slots=row({columns:4,centers:[.23,.41,.59,.77],icons:tiles,lines:[{...line(0,'丁'),x:.73}]})
  assert.deepEqual(names(slots),['甲','乙','丙','丁'])
  assert.deepEqual(slots.map(s=>s.via),['icon','icon','icon','both'])
})

test('缓存心跳不能充当第二帧，刷新撤回旧点击，收起时不推断',()=>{
  const t=new Tracker(labels,match)
  assert.equal(t.frame(frame(1),0),null)
  assert.equal(t.frame(frame(1),90),null)
  assert.equal(t.armed,false)
  assert.equal(t.frame(frame(2),185).kind,'offer')
  assert.equal(t.armed,true)
  t.click({x:.50,y:.48},192)
  assert.equal(t.tap.name,'乙')
  const next=t.frame(frame(3,{changed:[1]}),370)
  assert.deepEqual(names(next.slots),['甲','','丙'])
  assert.equal(t.armed,false)
  assert.equal(t.tap,null)
  assert.equal(t.frame(frame(4,{panel:'closed'}),550).kind,'clear')
  assert.equal(t.frame(frame(5,{panel:'closed'}),1450),null)
})

test('单次读取也防止旧标题、碎片、重复和矛盾图标冒充候选',()=>{
  const scan=(lines,icons=tiles.slice(0,3))=>matchCards(labels,lines,true,icons,match)
  assert.deepEqual(scan([]),['甲','乙','丙'])
  assert.deepEqual(scan([{slot:1,text:'甲'}]),['甲','丙'])
  assert.deepEqual(scan([{slot:1,text:'裁决使'}]),['甲','丙'])
  assert.deepEqual(scan([{slot:1,text:'法力碎片'},{slot:0,text:'生命碎片'}]),[])
  assert.deepEqual(scan([],[tiles[0],tiles[0],tiles[2]]),['丙'])
  assert.deepEqual(scan([{slot:1,text:'乙'}],[]),['乙'])
})

test('随包索引与内置卡池逐项一致，补丁或卡名变化立即停用',()=>{
  const data=require('../mcp/catalog.json')
  const entries=Object.entries(data.augments).map(([id,name])=>({id:+id,name}))
  const base={patch:data.version,release:data.seq,entries}
  const store=createIconStore(__dirname)
  const bundled=store.read(base)
  assert.ok(bundled)
  assert.doesNotThrow(()=>createMatcher(bundled,entries))
  assert.equal(bundled.groups.flatMap(g=>g.ids).length,entries.length)
  if(data.version==='16.24'&&data.seq===29){
    assert.equal(entries.length,238)
    assert.equal(bundled.groups.length,194)
    const shared=bundled.groups.filter(g=>g.ids.length>1)
    assert.equal(shared.length,23)
    assert.equal(shared.flatMap(g=>g.ids).length,67)
  }
  assert.equal(store.read({...base,patch:'123.45'}),null)
  assert.equal(store.read({...base,entries:[{...entries[0],name:'已改名'},...entries.slice(1)]}),null)
})

test('重复图标只复用确定性结果，外部修改不会污染下一帧，计分板和选卡互相隔离',()=>{
  const index={groups:[groups[0],{...groups[0],ids:[2]},groups[2]]}
  const read=createMatcher(index,entries)
  const card=read(tiles[0]),board=read.board(tiles[0])
  assert.equal(card.strong,false)
  assert.deepEqual(board.names,['甲','乙'])
  board.names.pop();card.strong=true;card.names[0]='串卡'
  for(let i=0;i<2;i++){
    assert.equal(read(tiles[0]).strong,false)
    assert.deepEqual(read(tiles[0]).names,['甲'])
    assert.deepEqual(read.board(tiles[0]).names,['甲','乙'])
    assert.deepEqual(read(tiles[2]).names,['丙'])
    read.clear()
  }
})
test('同一图标与不同 OCR 标题重新核对，点击与独立帧判断不走快捷路径',()=>{
  const read=createMatcher({groups},entries)
  const tracker=new Tracker(labels,read)
  assert.equal(tracker.frame(frame(1),0),null)
  assert.equal(tracker.frame(frame(1),100),null)
  assert.equal(tracker.armed,false)
  assert.equal(tracker.frame(frame(2),200).kind,'offer')
  tracker.click({x:.50,y:.43},240)
  const conflict=tracker.frame(frame(3,{lines:[line(1,'丙')]}),300)
  assert.equal(conflict.kind,'partial')
  assert.deepEqual(names(conflict.slots),['甲','','丙'])
  assert.equal(tracker.tap,null)
  assert.equal(tracker.armed,false)
})
