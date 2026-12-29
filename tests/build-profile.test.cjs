'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
require('../app/data.js')
const pack=require('../app/build-data.js'),P=require('../app/build-profile.js')
const sample=pack.builds.find(r=>r.id==='h22-ashe')
const bare={hero:'锤石',name:'自己的记录',gear:['心之钢']}
const notes={source:{kind:'video',title:'手记',url:'https://www.bilibili.com/video/BV1x12345',start:11,end:20},unknown:['待实测'],disputes:[]}
function fixture(content=null){
  let serial=0
  const storage={getItem:key=>{assert.equal(key,'lens.builds.v1');return content},
    setItem:(key,value)=>{assert.equal(key,'lens.builds.v1');content=value}}
  const open=()=>P.create(storage,pack,{newId:()=> 'u-local-'+(++serial)})
  return {storage,open,book:open(),read:()=>content}
}
test('只有最新可见预览可写，重新计算个人身份、来源与版本，编辑只更新本人修订',()=>{
  const {book:p,open,read}=fixture()
  const before=JSON.stringify(sample)
  const shown=p.preview(sample,{notes,patch:pack.patch})
  assert.equal(shown.row.status,'custom')
  assert.equal(shown.row.revision,1)
  assert.equal(read(),null)
  assert.throws(()=>p.confirm({...shown}),/预览/)
  const modified=p.preview(sample)
  modified.row.name='偷换预览'
  assert.throws(()=>p.confirm(modified),/预览/)
  const again=p.preview(sample,{notes})
  const id=p.confirm(again)
  assert.match(id,/^u-/)
  assert.throws(()=>p.confirm(again),/预览/)
  assert.throws(()=>p.preview(sample,{id}),/个人记录/)
  assert.throws(()=>p.preview(bare,{edit:true,id:'h22-ashe'}),/个人记录/)
  const original=p.record(id);original.raw.name='从外部修改'
  assert.equal(p.record(id).raw.name,sample.name)
  const next=p.preview({...original.raw,name:'第二版'},{id,edit:true,notes})
  assert.equal(next.row.revision,2)
  assert.equal(p.confirm(next),id)
  assert.equal(p.state().available.length,1)
  p.star(id);p.star(sample.id);p.display('minimal')
  const b=open()
  assert.deepEqual(b.state().favorites,[id,sample.id])
  assert.equal(b.state().mode,'minimal')
  assert.equal(b.record(id).notes.source.end,20)
  assert.equal(b.record(id).notes.source.verification,'unverified')
  const file=P.decode(b.exportOne(id))
  assert.equal(file.raw.id,undefined)
  const alias=b.confirm(b.preview(file.raw,file))
  assert.notEqual(alias,id)
  assert.equal(b.state().available.length,2)
  assert.equal(JSON.stringify(sample),before)
})
test('更新期间取消旧预览，跨补丁隔离，恢复后仍可用。导入拒绝伪造字段与异常笔记',()=>{
  const {book:p}=fixture()
  const id=p.confirm(p.preview(bare))
  p.star(id)
  const shown=p.preview(bare)
  p.refresh({...pack,patch:'99.99'})
  assert.throws(()=>p.confirm(shown),/预览/)
  assert.deepEqual(p.state().available,[])
  assert.equal(p.state().held[0].id,id)
  assert.ok(P.decode(p.exportOne(id)))
  p.refresh(pack)
  assert.equal(p.state().available[0].id,id)
  assert.throws(()=>p.preview(bare,{patch:'16.20'}),/版本/)
  assert.throws(()=>p.preview({...bare,script:'a'}),/未知字段/)
  assert.throws(()=>p.preview(bare,{notes:{source:{url:'javascript:0'}}}))
  assert.throws(()=>p.preview(bare,{notes:{source:{end:1,start:2}}}))
  assert.throws(()=>p.preview(bare,{notes:{source:{title:'<script>'}}}))
  assert.throws(()=>P.decode('{"format":"其它格式","raw":{}}'))
  assert.throws(()=>P.decode('['))
  assert.throws(()=>P.decode('0'.repeat(262145)),/256/)
  assert.throws(()=>p.star('h1-not-in-book'))
  assert.throws(()=>p.display('constructor'))
})
test('空间不足和格式损坏不改原文，也不提前改变内存状态，收藏与更新互不覆盖',()=>{
  const broken=fixture('{')
  assert.match(broken.book.state().problem,/暂停写入/)
  assert.throws(()=>broken.book.star(sample.id),/暂停写入/)
  assert.equal(broken.read(),'{')
  const f=fixture(),p=f.book
  const previous=p.confirm(p.preview(bare))
  const saved=f.read()
  f.storage.setItem=()=>{throw Error('quota')}
  assert.throws(()=>p.star(sample.id),/空间/)
  assert.throws(()=>p.confirm(p.preview(sample)),/空间/)
  assert.equal(f.read(),saved)
  assert.deepEqual(p.state().favorites,[])
  assert.deepEqual(p.state().available.map(r=>r.id),[previous])
})
test('个人条目数量与导出大小有界，达到上限仍可编辑与备份',()=>{
  const rows=Array.from({length:100},(_,i)=>({id:'u-'+i,revision:1,raw:bare,patch:pack.patch}))
  const {book:p}=fixture(JSON.stringify({rows,favorites:[],mode:'smart'}))
  assert.equal(p.state().available.length,100)
  assert.throws(()=>p.preview(bare),/100/)
  const id=p.confirm(p.preview({...bare,name:'调整后'},{id:'u-3',edit:true}))
  assert.equal(P.decode(p.exportOne(id)).raw.name,'调整后')
})

test('局外草稿在展示前通过最终存储预检，长旁注和视频时间点预览及回读一致',()=>{
  const A=require('../app/agent-draft.js'),S=require('../app/build-schema.js')
  const {book:p,open}=fixture()
  for(const [i,source] of [{kind:'idea',note:'现'.repeat(6001)},{kind:'idea',note:'现'.repeat(8192)},
    {kind:'video',start:100000001,end:100000002}].entries()){
    const text='艾希，核心大法师，必须出残疫，'+'未知'.repeat(3015)
    const editor=A.create(text,pack,{id:'u-test-'+i,personal:S.personal,source})
    const {suggestion,save}=p.prepare(editor)
    const id=save()
    const stored=open().record(id)
    assert.deepEqual(stored.notes.unknown,suggestion.notes.unknown)
    assert.equal(stored.notes.unknown[0].length,6030)
    for(const k of Object.keys(source))assert.equal(stored.notes.source[k],source[k])
    assert.throws(()=>save())
  }
  const editor=A.create('艾希，核心大法师',pack,{id:'u-changed',personal:S.personal})
  const {save}=p.prepare(editor)
  editor.raw.name='修改建议'
  assert.throws(save)
  assert.equal(p.record('u-changed'),null)
  const filled=fixture(JSON.stringify({mode:'smart',favorites:[],rows:Array.from({length:100},(_,i)=>({
    id:'u-fill-'+i,revision:1,raw:bare,patch:pack.patch}))})).book
  assert.throws(()=>filled.prepare(editor),/100/)
})
