'use strict'
const test=require('node:test'), assert=require('node:assert/strict')
const {audit,origin,age,sample}=require('../tools/data-audit-coverage.cjs')
const date='2026-12-29'
const trio={items:['甲','乙','丙'],games:3200,wins:1200,band:'high',ordered:true}
const baseRow={hero:'甲方',id:'idea',name:'案例',core:[],alt:[],side:['搭配'],conflicts:[],order:trio.items,
  tags:['当前热门'],gear:['甲'],swap:[],sources:[{url:'https://example.org/original'}]}
function input(...drafts){
  const h={id:1,name:'甲方',roles:['mage'],augments:{搭配:{all:[1222,2999]}},items:[{id:2,games:5000}],builds:[trio]}
  const data={champions:[h,{...h,id:2,name:'乙方'}],lowSample:3000,version:'16.24',seq:29}
  const base={heroes:data.champions,cards:[{id:1,name:'搭配'},{id:2,name:'任选'}],
    items:['甲','乙','丙','同名','同名'].map((name,i)=>({id:i+1,name}))}
  const index=a=>Object.fromEntries(a.map(c=>[c.id,c.name]))
  const catalog={items:index(base.items),augments:index(base.cards)}
  const rows=drafts.map((d,i)=>({file:'test',line:i+1,row:{...baseRow,...d}}))
  return {data,base,catalog,rows,version:{updated:date,mode:'normal',patch:data.version}}
}
test('按英雄与稳定 ID 归档，同名短 ID 跨英雄可用，重复和缺失拒绝',()=>{
  const r=audit(input({}, {hero:'乙方',status:'single'}))
  assert.deepEqual(r.heroes[1].ids,['h1-idea'])
  assert.equal(r.routes['h2-idea'].recommendable,false)
  assert.equal(r.summary.byHero.recommendable.unknown,1)
  assert.throws(()=>audit(input({},{})),/重复/)
  assert.throws(()=>audit(input({id:undefined})),/无效/)
  assert.throws(()=>audit(input({hero:'丙方'})),/无效/)
})
test('原表、推荐和实测缺席时，草稿的 verified 和热度不产生正向结论',()=>{
  const r=audit(input({status:'verified',popularity:'流行'})), row=r.routes['h1-idea']
  assert.equal(row.statsCompared,false)
  assert.equal(r.heroes[2].researched,false)
  assert.equal(r.heroes[2].recommendable,null)
  for(const k of ['fullBuildPopularity','strength','sourceApproved','recommendable','integrated','realTest'])assert.equal(row[k],null)
  assert.deepEqual(row.trio,{ordered:true,band:'high',games:3200})
  assert.equal(row.cards[0].held,2999)
  assert.equal(row.cards[0].lowSample,true)
  assert.equal(row.items[0].held,null)
  assert.equal(row.items[1].held,5000)
})
test('有序、无序、缺件和重复件区分，原表不受排序污染',()=>{
  const swap=['乙','甲','丙'], b={...trio,ordered:false}
  assert.equal(sample([trio],swap),null)
  assert.equal(sample([b],swap),b)
  assert.equal(sample([b],['甲','甲','丙']),null)
  assert.equal(sample([b],['甲','乙']),null)
  assert.deepEqual(swap,['乙','甲','丙'])
})
test('独立任选组仍有硬条件，缺少持有记录不作零处理',()=>{
  const r=audit(input({anyOf:[['任选','搭配']],side:[]}))
  assert.equal(r.summary.noCore,0)
  assert.equal(r.routes['h1-idea'].cards[0].held,null)
  assert.equal(r.routes['h1-idea'].cards[0].lowSample,null)
})
test('同名装备未引用可保留，实际引用不能任取编号',()=>{
  assert.doesNotThrow(()=>audit(input({})))
  assert.throws(()=>audit(input({swap:['同名']})),/多个编号/)
  assert.throws(()=>audit(input({conflicts:['新卡']})),/卡名不匹配/)
})
test('原表比对核对次数及低样本标记，防止只比文件摘要',()=>{
  const fixture=input({})
  const card={1:{wins:1222,games:2999,low_sample:true}}, builds=[{...trio,items:['1','2','3']}]
  fixture.upstream={at:date,cards:{1:card,2:card},builds:{1:builds,2:builds}}
  assert.equal(audit(fixture).routes['h1-idea'].statsCompared,true)
  card[1].low_sample=false
  assert.throws(()=>audit(fixture),/单卡原表/)
  card[1].low_sample=true
  builds[0].games++
  assert.throws(()=>audit(fixture),/三件套原表/)
})
test('原帖分页、跟踪链接和视频短链归并，独立视频保留',()=>{
  const a='https://www.reddit.com/r/ARAM/comments/abc/post/?utm_source=test'
  assert.equal(origin(a),origin('https://reddit.com/r/ARAM/comments/abc'))
  assert.equal(origin('https://bbs.hupu.com/123-3.html'),origin('https://bbs.hupu.com/123.html'))
  assert.equal(origin('https://youtu.be/x'),origin('https://www.youtube.com/watch?v=x&t=10'))
  assert.notEqual(origin('https://youtu.be/x'),origin('https://youtu.be/y'))
  assert.throws(()=>origin('http://example.org'))
  assert.equal(audit(input({}, {id:'same'})).summary.repeated,1)
})
test('近期按含核对日的日历窗口分桶，缺日、越界和非闰年异常各自计数',()=>{
  for(const [d,expected] of [['2026-12-23','7d'],['2026-12-22','30d'],['2026-11-29','90d'],
    ['2026-09-30','older'],[null,'unknown'],['2026-12-30','future'],['2026-02-29','invalid']])
    assert.equal(age(d,date),expected)
  assert.throws(()=>audit(input({}),'today'),/核对日期/)
})
test('冻结意见与逐条稿件匹配，换版后只比较相同内容的条目',()=>{
  const {readInputs}=require('../tools/data-audit-coverage.cjs')
  const tags=require('../docs/v0.9/data-research/D1-TAGS.json')
  const d=audit(readInputs(require('node:path').resolve(__dirname,'..')))
  const decisions=Object.entries(tags.rows)
  assert.equal(decisions.length,59)
  assert.equal(decisions.filter(([,r])=>r.remove.includes('当前热门')).length,52)
  assert.equal(decisions.filter(([,r])=>r.remove.includes('近期新玩法')).length,3)
  for(const [id,r] of decisions){
    assert.match(r.digest,/^[a-f0-9]{64}$/)
    assert.ok(r.scope&&r.note)
    const row=d.routes[id]
    if(d.seq===tags.seq&&d.mode===tags.mode&&d.patch===tags.patch&&row?.digest===r.digest){
      assert.equal(d.heroes[row.heroId].name,r.hero)
      assert.deepEqual(row.flagged,r.remove)
      assert.deepEqual(row.trio,r.trio)
    }
  }
})
