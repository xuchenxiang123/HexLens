'use strict'
// 仅在内存中叠加研究修订。D2 分组从冻结原稿读取，编译时由构建工具传入每版的原条目。
const fs=require('node:fs'),path=require('node:path')
const {readInputs,audit,origin}=require('./data-audit-coverage.cjs')
const schema=require('../app/build-schema.js')
const root=path.resolve(__dirname,'..')
const check=(v,msg)=>{if(!v)throw Error(msg)}
const unique=a=>new Set(a).size===a.length
const allowed=(o,names)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).every(k=>names.includes(k))
const changes='addSources sourceDates removeTags addTags popularity risk pivot status reason checked'.split(' ')
const levels=['theory','community','single','review','invalid']
const content=s=>typeof s==='string'&&s.trim()&&!/[<>\x00-\x1f]/.test(s)
function project(row,edits){
  check(allowed(edits,changes)&&schema.day(edits.checked)&&content(edits.reason),'缺少修订理由、日期或字段不符')
  const {reason,checked,addSources=[],sourceDates=[],removeTags=[],addTags=[],...props}=edits
  check([addSources,removeTags,addTags].every(Array.isArray)&&removeTags.every(t=>row.tags.includes(t)),'来源或标签变更不符')
  // 只给已有且缺少发布日期的原始链接补证。不能从新加来源、重定向、同源转载或数组下标猜对应关系。
  check(Array.isArray(sourceDates)&&sourceDates.length<=row.sources.length,'补证来源数量不符')
  const sources=[...row.sources]
  for(const entry of sourceDates){
    check(allowed(entry,['url','date'])&&content(entry.url)&&schema.day(entry.date)&&entry.date<=checked,'补证链接或发布日期不符')
    const i=sources.findIndex(s=>s.url===entry.url)
    check(i>=0&&sources.filter(s=>s.url===entry.url).length===1,'补证须唯一对应原有来源链接')
    const prev=sources[i]
    check(!Object.hasOwn(prev,'date'),'已有发布日期，不能重复补证或改写')
    check(!prev.checked||prev.checked<=checked&&entry.date<=prev.checked,'补证不得使原核对日期早于发布或晚于本次核对')
    sources[i]={...prev,date:entry.date,checked}
  }
  return {...row,...props,tags:row.tags.filter(t=>!removeTags.includes(t)).concat(addTags),sources:sources.concat(addSources)}
}
function review(input,delta,limit){
  const d=audit(input)
  const idOf=new Map(input.data.champions.map(h=>[h.name,h.id]))
  const rows=new Map(input.rows.map(({row:r})=>['h'+idOf.get(r.hero)+'-'+r.id,r]))
  const groups=Object.keys(d.heroes).map(Number).filter(id=>!d.heroes[id].ids.some(uid=>d.routes[uid].file.endsWith('/pilots.jsonl')))
  const ranges={50:[0,38],100:[38,88],173:[88,groups.length]}
  check(Object.hasOwn(ranges,limit),'未识别的复核批次')
  const selected=groups.slice(...ranges[limit])
  const pack={base:input.base,patch:d.patch}
  const result=[]
  function verify(r,uid,checked){
    check(d.heroes[idOf.get(r.hero)]&&selected.includes(idOf.get(r.hero)),uid+' 不在当前分组')
    check(levels.includes(r.status??'theory'),'不接受实测声明或未知等级')
    check(/^[a-z][a-z0-9-]{0,35}$/.test(r.id)&&['name','mechanism','skill','summary','risk','pivot','play'].every(k=>content(r[k])),uid+' 缺字段或 ID 异常')
    check(r.sources.length&&unique(r.sources.map(s=>origin(s.url)))&&r.sources.every(s=>content(s.title)&&content(s.note)),uid+' 缺来源或出现同一原帖')
    check(r.popularity===undefined||(content(r.popularity)&&r.popularity.length<=220),uid+' 热度说明不符')
    check(schema.day(checked)&&r.sources.every(s=>(!s.date||s.date<=checked)&&(!s.checked||s.checked<=checked)),uid+' 核对日期冲突')
    const {row}=schema.personal(r,pack,{id:'u-audit',patch:d.patch})
    const h=input.data.champions.find(h=>h.name===r.hero)
    check(row.gear.every(g=>row.order.includes(g)),uid+' 必需装备未进入顺序')
    const cards=[...row.core,...row.alt,...row.anyOf.flat(),...row.side].map(name=>({name,held:h.augments[name]?.all?.[1]??null}))
    result.push({uid,status:r.status??'theory',sources:r.sources.length,sample:schema.sample(h,row.order),cards,
      sparse:cards.filter(c=>c.held===null||c.held<input.data.lowSample).map(c=>c.name)})
  }
  check(allowed(delta,['changes','additions'])&&Array.isArray(delta.additions)&&
    delta.changes&&Object.getPrototypeOf(delta.changes)===Object.prototype,'增量结构不符')
  for(const [uid,c] of Object.entries(delta.changes)){
    check(rows.has(uid),'原稿无此 ID '+uid)
    verify(project(rows.get(uid),c),uid,c.checked)
  }
  for(const r of delta.additions){
    const uid='h'+idOf.get(r.hero)+'-'+r.id
    check(!rows.has(uid),'新增 ID 与现有条目重复 '+uid)
    check(allowed(r,[...schema.fields.split(' '),'status','popularity']),'新增条目含维护格式以外的字段')
    check(r.sources?.length&&r.sources.every(s=>schema.day(s.checked)),uid+' 需记录来源核对日期')
    verify(r,uid,r.sources.map(s=>s.checked).sort().at(-1))
    rows.set(uid,r)
  }
  // 各职业按英雄目录多标签独立计数，合计会重复。缺绝对日期不表示内容无效。
  const batch=selected.map(id=>d.heroes[id])
  const any=(h,p)=>h.ids.some(uid=>p(rows.get(uid),d.routes[uid]))
  const figures=hs=>({heroes:hs.length,drafts:hs.flatMap(h=>h.ids).length,oneRoute:hs.filter(h=>h.ids.length===1).length,
    fun:hs.filter(h=>any(h,r=>r.tags.includes('娱乐整活'))).length,
    baseline:hs.filter(h=>any(h,(_,b)=>b.noCore&&b.trio&&b.status==='theory')).length,
    lackingDate:hs.filter(h=>!any(h,(_,b)=>b.sources.some(s=>s.date))).length})
  const roles=[...new Set(batch.flatMap(h=>h.roles))]
  return {limit,selected,original:figures(batch),byRole:Object.fromEntries(roles.map(k=>[k,figures(batch.filter(h=>h.roles.includes(k)))])),result}
}
module.exports={project,review}
if(require.main===module){
  const n=Number(process.argv[2])
  check([50,100,173].includes(n),'请输入 50、100 或 173')
  const file=path.join(root,'data/revisions/D2-'+String(n).padStart(3,'0')+'.json')
  console.log(JSON.stringify(review(readInputs(root),JSON.parse(fs.readFileSync(file,'utf8')),n),null,2))
}
