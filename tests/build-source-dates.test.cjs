'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {project}=require('../tools/data-audit-d2-review.cjs')
const C=require('../tools/build-catalog.cjs'),P=require('../app/build-package.cjs')
const {apply}=require('../tools/build-revisions.cjs')
const before=C.compile({at:2026122903})
const row=before.builds.find(b=>b.id==='h48-pillar')
const url=row.sources[0].url,date='2026-06-15',entry={url,date}
const edit={sourceDates:[entry],checked:'2026-12-30',reason:'补记原文发布日期，保留原有机制说明。'}

test('按原始网址补一条缺失发布日期，保留其他来源、既有历史、强度标签和旧包字节',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hexlens-dates-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const text=JSON.stringify({changes:{[row.id]:edit},additions:[]})
  fs.writeFileSync(path.join(dir,'D7-01.json'),text,{flag:'wx'})
  const v={version:2026123001,updated:edit.checked,files:[{batch:'D7-01',sha256:P.digest(text)}]}
  const next=apply(before,v,C.prepare,HEX_DATA,dir)
  const changed=next.builds.find(b=>b.id===row.id)
  assert.equal(row.sources[0].date,undefined)
  assert.deepEqual(changed.sources,[{...row.sources[0],date,checked:edit.checked},...row.sources.slice(1)])
  assert.deepEqual(changed.history.slice(0,-1),row.history)
  assert.equal(changed.revision,v.version)
  assert.equal(changed.history.at(-1).note,edit.reason)
  for(const k of ['tags','status','sample','core','gear','dependencies','calculators','popularity'])
    assert.deepEqual(changed[k],row[k])
  const diff=P.upgrade(before,next)
  assert.deepEqual(diff.modified,[row.id])
  assert.deepEqual(diff.changed,[])
  assert.equal(P.digest(P.encode(before)),'18b5defef010b3ab4b19b255ed2a02d430ba0aa7570cb07367ffbd943d1b2349')
})

test('不接受覆盖、别名链接、伪造字段、下标、未来日期和原核对日之后才出现的资料',()=>{
  const original=structuredClone(row)
  for(const sourceDates of [null,entry,{},[null],[entry,entry],[{date,index:0}],[{...entry,extra:true}],
    [{url:url+'#same',date}],[{url,date:'2026-02-29'}],[{url,date:'2026-12-31'}],[{url,date:'2026-12-30'}]]){
    assert.throws(()=>project(row,{...edit,sourceDates}),/补证|发布日期/)
  }
  const saved=project(row,edit)
  assert.throws(()=>project(saved,edit),/已有发布日期/)
  assert.throws(()=>project(saved,{...edit,sourceDates:[{url,date:'2026-08-01'}]}),/已有发布日期/)
  assert.throws(()=>project(row,{...edit,checked:'2026-12-01'}),/补证/)
  assert.throws(()=>project({...row,sources:[row.sources[0],row.sources[0]]},edit),/唯一/)
  const extra={url:'https://example.org/original',checked:edit.checked,note:'临时样例',title:'新增来源'}
  assert.throws(()=>project(row,{...edit,sourceDates:[{url:extra.url,date}],addSources:[extra]}),/原有来源/)
  assert.deepEqual(row,original)
})
