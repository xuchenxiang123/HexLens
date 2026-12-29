'use strict'
// 本地维护方案与研究建议分开。只有显式指定的 JSON 才参与本次构建，不能读取其中的路径或执行脚本。
const fs=require('node:fs')
const S=require('../app/build-schema.js'),B=require('../app/build-match.js'),P=require('../app/build-package.cjs')
const {origin}=require('./data-audit-coverage.cjs')
const check=(v,why)=>{if(!v)throw Error(why)}
const record=v=>v!==null&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype
const only=(v,fields)=>record(v)&&Object.keys(v).every(k=>fields.includes(k))
const labels=['当前热门','稳定上分','近期新玩法']
const fields=[...S.fields.split(' '),'status','verifiedPatch','popularity','popularityReviewed','showRefs']
const mutable=fields.filter(k=>!['hero','id'].includes(k))
function readPlan(file){
  const stat=fs.lstatSync(file)
  check(stat.isFile()&&stat.size>0&&stat.size<=S.maxBytes,'维护方案须为大小合规的普通 JSON 文件')
  return JSON.parse(fs.readFileSync(file,'utf8'))
}
function build(before,plan,prepare,data){
  check(only(plan,['from','version','updated','baseVersion','base','sources','changes','additions']),'方案不是对象或含未知字段')
  check(plan.from===before.version,'维护基线已变化，请重新比对')
  const {version,updated,changes={},additions=[],base={},sources=[]}=plan
  check(Number.isSafeInteger(version)&&version>before.version&&S.day(updated)&&updated>=before.updated,'维护版本或日期错误')
  check(record(changes)&&Array.isArray(additions)&&Array.isArray(sources),'维护清单格式错误')
  check(only(base,['heroes','cards','items','shows','parameters','balance','upgrades']),'未注册的机制目录')
  const newer={...before.base,...base}
  // 公式只替换指定组，组内须完整。其余目录整组替换，编号、名称与映射由共用 schema 复核。
  if(Object.hasOwn(base,'parameters')){
    check(record(base.parameters),'计算参数须为对象')
    newer.parameters={...before.base.parameters,...base.parameters}
  }
  const next={...before,version,updated,baseVersion:plan.baseVersion??before.baseVersion,
    base:newer,sources:[...before.sources,...sources],builds:[]}
  const baseChanged=P.fingerprint(newer)!==P.fingerprint(before.base)
  check(baseChanged===(next.baseVersion!==before.baseVersion),'基础机制与基础版本须同步更新')
  // 先单独核对目录再提取引用。最终仍须按应用端的完整校验和升级规则复核。
  S.validateBase(newer,before.base,data)
  const mappings=S.mapping(next)
  const rows=new Map(before.builds.map(r=>[r.id,r]))
  const revision=(id,note,checked)=>{
    check(S.day(checked)&&checked>=before.updated&&checked<=updated,id+' 复核日期超出本批范围')
    check(typeof note==='string'&&note.trim(),id+' 缺少修订理由')
    return {version,date:checked,note}
  }
  function evidence(r,prior){
    check(Array.isArray(r.tags)&&Array.isArray(r.sources),r.id+' 标签或来源格式错误')
    const changed=prior&&['core','alt','anyOf','side','gear','gearChoices','order','calculators','conditions']
      .some(k=>JSON.stringify(prior[k])!==JSON.stringify(r[k]))
    const needsReview=r.tags.some(t=>labels.includes(t)&&(changed||!prior?.tags.includes(t)))
    if(needsReview)check(S.day(r.popularityReviewed)&&r.popularityReviewed<=r.checked&&
      r.popularity&&r.popularity!==prior?.popularity&&r.sources.length>=2,r.id+' 缺少新标签的独立热度证据')
    if(changed&&r.popularity===prior.popularity)r.popularity='构筑条件已调整，整套玩法的当前热度待复核。'
    delete r.popularityReviewed
    const distinct=new Set(r.sources.map(s=>origin(s.url)))
    check(distinct.size===r.sources.length,r.id+' 来源重复或转载')
    if(r.status==='verified'&&(changed||prior?.status!=='verified')){
      check(r.verifiedPatch===before.gamePatch&&r.sources.some(s=>s.date&&s.checked===r.checked&&
        !prior?.sources.some(old=>origin(old.url)===origin(s.url))),r.id+' 需要本版独立验证记录')
    }
  }
  for(const [id,c] of Object.entries(changes)){
    const old=rows.get(id)
    check(old,id+' 未找到原流派')
    check(only(c,['revision','reason','checked','set','addSources'])&&c.revision===old.revision,id+' 修订号或维护字段错误')
    const {set={},addSources=[]}=c
    check(only(set,mutable)&&Array.isArray(addSources)&&!(set.sources&&addSources.length),id+' 不可覆盖编号、历史或派生字段')
    const r={...old,...set,checked:c.checked,revision:version,history:[...old.history,revision(id,c.reason,c.checked)]}
    if(addSources.length)r.sources=[...r.sources,...addSources]
    evidence(r,old)
    r.confidence=B.labels[r.status]
    r.sample=S.sample(data.champions.find(h=>h.id===r.heroId),r.order)
    r.dependencies=S.references(r,mappings)
    rows.set(id,r)
  }
  for(const entry of additions){
    check(only(entry,['row','checked','reason'])&&only(entry.row,fields),'新增条目应提供 row、checked 和 reason')
    const {row,checked,reason}=entry
    const raw={...row,checked,history:[revision(row.id,reason,checked)]}
    const item=prepare({raw,hash:P.fingerprint(raw)},next,mappings)
    check(!rows.has(item.id),item.id+' 不能以新增覆盖旧流派')
    if(item.tags.some(t=>labels.includes(t)))item.popularityReviewed=row.popularityReviewed
    evidence(item)
    rows.set(item.id,item)
  }
  next.builds=[...rows.values()].sort((a,b)=>a.heroId-b.heroId)
  S.validate(next,before,data)
  const diff=P.compare(before,next)
  const missing=Object.keys(diff.affected).filter(id=>!Object.hasOwn(changes,id))
  check(!missing.length,'机制影响以下玩法，请逐条复核并记录理由与日期或标记待复核：'+missing.join('、'))
  check(baseChanged||sources.length||additions.length||Object.keys(changes).length,'没有维护内容')
  P.upgrade(before,next)
  return {pack:next,diff}
}
module.exports={build,readPlan}
