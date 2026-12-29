'use strict'
// 从维护行构建稳定 ID、精确的单一统计口径和可回退数据包。默认只读，文件输出显式指定。
const fs=require('node:fs'),path=require('node:path')
const root=path.resolve(__dirname,'..')
require('../app/data.js')
const D=globalThis.HEX_DATA
const B=require('../app/build-match.js'),S=require('../app/build-schema.js'),P=require('../app/build-package.cjs')
const config=require('../data/build-version.json')
const revisions=require('../data/build-revisions.json')
const {replay}=require('./build-revisions.cjs')
const maintain=require('./build-maintain.cjs')
const base=require('../data/mechanics.json')
const extras=require('../data/build-supplements.json')
const d1=require('../docs/v0.9/data-research/D1-TAGS.json')
const oldIcons={thresh:'shield',barrel:'prism',ashe:'bolt',lucian:'aim',twisted:'cards',brand:'bolt',kaisa:'bolt',jax:'fist',tahm:'heart'}
function input(pilot=false,dir=path.join(root,'data/builds')){
  const files=pilot?['pilots.jsonl']:fs.readdirSync(dir).filter(f=>f.endsWith('.jsonl')).sort()
  const rows=[]
  for(const file of files){
    const lines=fs.readFileSync(path.join(dir,file),'utf8').trimEnd().split(/\r?\n/)
    for(const [line,s] of lines.entries()){
      try{rows.push({raw:JSON.parse(s),hash:P.digest(s),file,line:line+1})}
      catch{throw Error(file+' 第 '+(line+1)+' 行不是有效 JSON')}
    }
  }
  return rows
}
function prepare(src,pack,m){
  const hero=m.heroes.get(src.raw.hero)
  if(!hero)throw Error('未识别的英雄 '+src.raw.hero)
  const heroId=hero.id,id='h'+heroId+'-'+src.raw.id
  const r={aliases:[],anyOf:[],gearChoices:[],calculators:[],conditions:[],status:'theory',verifiedPatch:null,...src.raw,...extras[id],id,heroId}
  const legacyId=S.legacyId(heroId,id)
  if(legacyId){r.legacyId=legacyId;r.icon=oldIcons[legacyId]}
  r.patch=pack.patch
  r.checked=r.checked||'2026-12-29'
  r.confidence=B.labels[r.status]
  r.sources=r.sources.map(s=>({...s,checked:s.checked||r.checked}))
  r.history=r.history||[{version:2026122901,date:'2026-12-29',note:'首轮整理，核对常规海斗引用与条件。'}]
  r.revision=r.history.at(-1).version
  const h=D.champions.find(h=>h.id===heroId)
  r.sample=S.sample(h,r.order)
  // 旧稿中的流行标签需经逐条审核。源行变化后不能继续沿用前一次针对不同证据的结论。
  const audit=d1.rows[id]
  if(audit&&audit.digest===src.hash){
    if(audit.hero!==r.hero||JSON.stringify(audit.trio)!==JSON.stringify(r.sample))throw Error(id+' 审计三件套或英雄不一致')
    r.tags=r.tags.filter(tag=>!audit.remove.includes(tag))
    r.popularity=audit.scope+' · '+audit.note
  }else if(r.tags.some(t=>['当前热门','近期新玩法','稳定上分'].includes(t))&&!r.popularityReviewed){
    throw Error(id+' 需重新审查热度范围和依据')
  }
  if(r.popularityReviewed){
    if(!r.popularity||!S.day(r.popularityReviewed)||r.popularityReviewed>r.checked||r.sources.length<2)throw Error(id+' 缺少热度复核依据')
    delete r.popularityReviewed
  }
  r.popularity=r.popularity||(r.sample?'只核对了三件套样本，完整玩法热度未知。':'没有可核实的完整玩法热度。')
  r.dependencies=S.references(r,m)
  return r
}
function compile({pilot=false,rows=input(),spec=config,mechanics=base,at=spec.version}={}){
  // 先按原始版本重建整包并核对摘要。首批十二人的演练从同一版本筛选，避免略过跨英雄的引用校验。
  const pack={...spec,version:revisions.base.version,updated:revisions.base.updated,base:mechanics,builds:[]}
  const m=S.mapping(pack)
  for(const src of rows){
    try{pack.builds.push(prepare(src,pack,m))}
    catch(e){throw Error(src.file+' 第 '+src.line+' 行 · '+e.message)}
  }
  pack.builds.sort((a,b)=>a.heroId-b.heroId)
  S.validate(pack,{...config,base},D)
  const current=replay(pack,revisions,spec,prepare,D,{at})
  if(!pilot)return current
  const first=new Set(rows.filter(r=>r.file==='pilots.jsonl').map(r=>r.raw.hero))
  return S.validate({...current,builds:current.builds.filter(r=>first.has(r.hero))},{...config,base},D)
}
function browser(pack){
  return "'use strict'\n// 离线流派快照。由 tools/build-catalog.cjs 生成，原始依据和许可见 data/ 与 NOTICE-data.md。\n"+
    'globalThis.HEX_LIBRARY='+JSON.stringify(pack).replaceAll('<','\\u003c').replaceAll('>','\\u003e')+
    "\nif(typeof module!=='undefined')module.exports=globalThis.HEX_LIBRARY\n"
}
function stats(pack){
  const n=rows=>new Set(rows.map(r=>r.heroId)).size
  const reliable=pack.builds.filter(r=>['theory','verified'].includes(r.status))
  return {version:pack.version,patch:pack.gamePatch,mode:pack.mode,heroes:n(pack.builds),builds:pack.builds.length,
    theoreticalOrVerified:reliable.length,ordinaryHeroes:n(reliable.filter(r=>!B.groupsOf(r).length&&r.sample)),
    withTrio:pack.builds.filter(r=>r.sample).length,
    evidence:Object.fromEntries(Object.keys(B.labels).map(k=>[k,pack.builds.filter(r=>r.status===k).length])),
    sources:pack.builds.reduce((t,r)=>t+r.sources.length,0),calculators:[...new Set(pack.builds.flatMap(r=>r.calculators.map(c=>c.kind)))].sort()}
}
function read(file,ref){
  if(fs.statSync(file).size>S.maxBytes)throw Error('数据包过大')
  return P.decode(fs.readFileSync(file),ref,D)
}
function main(args){
  const opt={}
  const names=['--output','--browser','--compare','--check','--validate','--upgrade','--plan','--from']
  while(args.length){
    const key=args.shift()
    if(key==='--pilot')opt.pilot=true
    else if(key==='--at'&&/^[1-9]\d{0,11}$/.test(args[0]||''))opt.at=Number(args.shift())
    else if(names.includes(key)&&args[0]&&!args[0].startsWith('-'))opt[key.slice(2)]=args.shift()
    else throw Error('参数无效。使用 --plan 维护方案 [--from 旧包]、--at 版本号、--pilot 或 --output / --browser / --check / --validate / --compare / --upgrade 加文件名')
  }
  if(opt.from&&!opt.plan||opt.plan&&opt.pilot)throw Error('维护方案须指定 --plan 且使用完整基线')
  const current=compile({pilot:opt.pilot,at:opt.at})
  const before=opt.from?read(opt.from,current):current
  const trial=opt.plan?maintain.build(before,maintain.readPlan(opt.plan),prepare,D):null
  const pack=trial?.pack||before
  const result=stats(pack)
  if(trial)result.maintenance=trial.diff
  if(opt.check&&fs.readFileSync(opt.check,'utf8')!==browser(pack))throw Error('浏览器快照与来源不一致')
  if(opt.validate)result.validated=stats(read(opt.validate,pack))
  if(opt.compare)result.diff=P.compare(read(opt.compare,pack),pack)
  if(opt.upgrade)result.upgrade=P.upgrade(read(opt.upgrade,pack),pack)
  if(opt.output){
    const bytes=P.encode(pack)
    P.decode(bytes,pack,D)
    fs.writeFileSync(opt.output,bytes,{flag:'wx'})
    result.sha256=P.digest(bytes);result.bytes=bytes.length
  }
  if(opt.browser)fs.writeFileSync(opt.browser,browser(pack),{flag:'wx'})
  console.log(JSON.stringify(result,null,2))
}
if(require.main===module){
  try{main(process.argv.slice(2))}catch(e){console.error(e.message);process.exitCode=1}
}
module.exports={compile,input,prepare,stats,browser,read}
