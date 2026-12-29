'use strict'
// 与 D1 原稿审计分开。先按指定版本重放并验证完整包，再按实际入包的行核对，不读取未登记的研究稿。
const {parseArgs}=require('node:util')
const {compile}=require('./build-catalog.cjs')
const {age,origin}=require('./data-audit-coverage.cjs')
const {encode,digest}=require('../app/build-package.cjs')
const B=require('../app/build-match.js'),S=require('../app/build-schema.js')
const dates=['7d','30d','90d','older','unknown']
const buckets=()=>Object.fromEntries(dates.map(k=>[k,0]))
const byDay=(date,asOf)=>{
  const range=age(date,asOf)
  if(!dates.includes(range))throw Error('来源发布日期晚于核对日或无效')
  return range
}
// 按域名区分公告与其余线索，不从域名、链接数或来源日期推定独立作者、首发时间或玩法强度。
function provenance(sources,asOf){
  const seen=new Map()
  let official=false,other=false
  const refs=sources.map(({url,date,checked},i)=>{
    const host=new URL(url).hostname.toLowerCase().replace(/^www\./,'')
    const publisher=host==='lol.qq.com'||host==='leagueoflegends.com'
    const key=origin(url)
    if(!seen.has(key))seen.set(key,i+1)
    if(date){
      if(publisher)official=true
      else other=true
    }
    return {index:i+1,sameOriginAs:seen.get(key),host,publisher,date:date||null,checked,age:byDay(date,asOf)}
  })
  return {refs,origins:seen.size,dated:other?'other':official?'officialOnly':'unknown'}
}
function audit(pack,asOf=pack.updated){
  if(!S.day(asOf)||asOf<pack.updated)throw Error('核对日须为有效的 YYYY-MM-DD，且不能早于所查版本')
  const data=globalThis.HEX_DATA
  if(data.seq!==pack.lexicon||data.version!==pack.patch)throw Error('统计、词库与资料版本不匹配')
  const index=new Map(data.champions.map(h=>[h.id,h]))
  const heroes=Object.fromEntries(pack.base.heroes.map(h=>[h.id,{name:h.name,ids:[],selectable:0,dated:'unknown'}]))
  const citations=new Set(),origins=new Set(),routes={}
  const summary={heroes:pack.base.heroes.length,rows:pack.builds.length,selectable:0,byStatus:{},
    trios:0,coreRows:0,allGroupsHaveHoldings:0,hotTag:0,recentTag:0,
    references:0,links:0,origins:0,dateBuckets:buckets(),official:buckets(),other:buckets(),
    dated:{other:0,officialOnly:0,unknown:0},heroDates:{other:0,officialOnly:0,unknown:0},
    oneRoute:[],noDatedSource:[],noDatedNonOfficial:[],withoutSelectable:[]}
  for(const row of pack.builds){
    const hero=heroes[row.heroId],stats=index.get(row.heroId)
    if(!hero||!stats||stats.name!==row.hero)throw Error(row.id+' 英雄编号与统计不匹配')
    const selectable=!['review','invalid'].includes(row.status)
    const groups=B.groupsOf(row).map(group=>group.map(name=>{
      const held=stats.augments[name]?.all?.[1]
      return {name,held:Number.isSafeInteger(held)&&held>0?held:null}
    }))
    const refs=provenance(row.sources,asOf)
    hero.ids.push(row.id)
    if(selectable){hero.selectable++;summary.selectable++}
    if(refs.dated==='other'||hero.dated==='unknown')hero.dated=refs.dated
    summary.dated[refs.dated]++
    summary.byStatus[row.status]=(summary.byStatus[row.status]||0)+1
    if(row.sample?.games)summary.trios++
    if(groups.length){
      summary.coreRows++
      if(groups.every(group=>group.some(c=>c.held!==null)))summary.allGroupsHaveHoldings++
    }
    if(row.tags.includes('当前热门'))summary.hotTag++
    if(row.tags.includes('近期新玩法'))summary.recentTag++
    for(const ref of refs.refs){
      summary.references++
      const {url}=row.sources[ref.index-1]
      citations.add(url)
      origins.add(origin(url))
      summary.dateBuckets[ref.age]++
      summary[ref.publisher?'official':'other'][ref.age]++
    }
    routes[row.id]={heroId:row.heroId,name:row.name,revision:row.revision,status:row.status,selectable,
      trio:row.sample||null,groups,...refs}
  }
  for(const h of Object.values(heroes)){
    if(h.ids.length===1)summary.oneRoute.push(h.name)
    if(!h.selectable)summary.withoutSelectable.push(h.name)
    summary.heroDates[h.dated]++
    if(h.dated==='unknown')summary.noDatedSource.push(h.name)
    if(h.dated!=='other')summary.noDatedNonOfficial.push(h.name)
  }
  summary.links=citations.size
  summary.origins=origins.size
  return {scope:'compiled',patch:pack.patch,gamePatch:pack.gamePatch,mode:pack.mode,season:pack.season,
    version:pack.version,sha256:digest(encode(pack)),updated:pack.updated,asOf,
    statistics:{seq:data.seq,date:data.date,license:pack.license},
    limits:'单卡持有与三件套是不同样本。链接去重不代表独立作者。可选不代表已经实战验证。',summary,heroes,routes}
}
function main(args){
  const {values:v}=parseArgs({args,options:{at:{type:'string'},'as-of':{type:'string'},json:{type:'boolean'}}})
  if(v.at!==undefined&&!/^[1-9]\d{0,11}$/.test(v.at))throw Error('请使用清单中已登记的版本号')
  const pack=compile(v.at===undefined?{}:{at:Number(v.at)})
  const report=audit(pack,v['as-of'])
  const {heroes,routes,...short}=report
  return v.json?report:short
}
module.exports={audit,provenance,main}
if(require.main===module){
  try{console.log(JSON.stringify(main(process.argv.slice(2)),null,2))}
  catch(e){console.error(e.message);process.exitCode=1}
}
