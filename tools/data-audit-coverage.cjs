'use strict'
// 只读研究审计。只解析 JSON，不加载应用，不执行统计脚本或草稿内容。
const fs=require('node:fs'), path=require('node:path'), {createHash}=require('node:crypto')
const {parseArgs}=require('node:util')
const check=(v,msg)=>{if(!v)throw Error(msg)}
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const count=(rows,p)=>rows.filter(p).length
const equal=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i])
const evidence=['theory','community','single','review','invalid','verified']
const dayMs=86400000
function day(value){
  if(typeof value!=='string')return null
  const n=Date.parse(value)
  return /^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===value?n/dayMs:null
}
function age(date,asOf){
  if(date==null||date==='')return 'unknown'
  const published=day(date)
  if(published===null)return 'invalid'
  const elapsed=day(asOf)-published
  return elapsed<0?'future':elapsed<7?'7d':elapsed<30?'30d':elapsed<90?'90d':'older'
}
// 同帖不同锚点与追踪参数合并。不同网址、同一数据源或转载仍需人工溯源。
function origin(url){
  const u=new URL(url)
  check(u.protocol==='https:'&&!u.username&&!u.password,'来源需为不含身份信息的 HTTPS 链接')
  const host=u.hostname.toLowerCase().replace(/^www\./,'')
  const key=u.pathname.replace(/\/+$/,'')
  if(host==='reddit.com'&&/\/comments\/\w+/.test(key))return 'reddit/'+key.match(/\/comments\/(\w+)/)[1]
  if(host==='bbs.hupu.com'&&/^\/\d+(-\d+)?\.html$/.test(key))return 'hupu/'+key.match(/\d+/)[0]
  if(host==='youtube.com'&&key==='/watch'&&u.searchParams.has('v'))return 'youtube/'+u.searchParams.get('v')
  if(host==='youtu.be')return 'youtube'+key
  if(host==='bilibili.com'&&key.startsWith('/video/'))return 'bilibili/'+key.split('/')[2]
  for(const k of [...u.searchParams.keys()])if(/^utm_|^(spm|share|share_source|fbclid)$/i.test(k))u.searchParams.delete(k)
  u.searchParams.sort()
  return host+key+(u.search?'?'+hash(u.search):'')
}
function readInputs(root,refs){
  const manifest='data/build-revisions.json'
  const list=()=>['app/data.js','data/build-version.json','data/mechanics.json','mcp/catalog.json',
    ...(fs.existsSync(path.join(root,manifest))?[manifest]:[]),
    ...fs.readdirSync(path.join(root,'data/builds')).filter(f=>f.endsWith('.jsonl')).sort().map(f=>'data/builds/'+f),
    ...(refs?['refs/latest.json','refs/core_builds.json','refs/hero_augments.json']:[])]
  const files=list()
  const read=f=>fs.readFileSync(f.startsWith('refs/')?path.join(refs,f.slice(5)):path.join(root,f))
  const raw=Object.fromEntries(files.map(f=>[f,read(f)]))
  check(equal(files,list())&&files.every(f=>raw[f].equals(read(f))),'取样期间输入变动，请重新取样')
  const json=f=>JSON.parse(raw[f].toString())
  const text=raw['app/data.js'].toString().trim().replace(/^\/\/[^\n]*\n/,'')
  check(text.startsWith('globalThis.HEX_DATA=')&&text.endsWith(';'),'统计封装格式变动')
  const data=JSON.parse(text.slice('globalThis.HEX_DATA='.length,-1))
  const version=json('data/build-version.json'), base=json('data/mechanics.json'), catalog=json('mcp/catalog.json')
  check(version.mode==='normal'&&data.version===version.patch&&data.seq===version.lexicon&&
    catalog.version===data.version&&catalog.seq===data.seq,'非常规模式或统计、目录与版本清单不匹配')
  const rows=[]
  for(const file of files.filter(f=>f.endsWith('.jsonl'))){
    raw[file].toString().split(/\r?\n/).forEach((line,i)=>{
      if(!line.trim())return
      try{rows.push({row:JSON.parse(line),file,line:i+1,digest:hash(line)})}
      catch{throw Error(file+' 第 '+(i+1)+' 行不是有效 JSON')}
    })
  }
  const sha256=Object.fromEntries(files.map(f=>[f,hash(raw[f])]))
  let upstream=null
  if(refs){
    const m=json('refs/latest.json')
    check(m.mode==='normal'&&m.patch===data.version&&m.seq===data.seq&&m.matches===data.matches&&
      m.snapshot_at.slice(0,10)===data.date,'原表与随包统计不同期或模式不符')
    const table=f=>{
      const key='refs/'+f, entry=m.files[f]
      check(entry&&entry.sha256===sha256[key]&&entry.size===raw[key].length,'原表与清单长度或摘要不符 '+f)
      return json(key)
    }
    upstream={at:m.snapshot_at,builds:table('core_builds.json'),cards:table('hero_augments.json')}
  }
  // D1 是增量之前的原稿。清单中的最新版本不能标在这些稿件上，未使用增量时仍兼容旧目录。
  const seed=raw[manifest]?json(manifest).base:version
  check(Number.isSafeInteger(seed?.version)&&seed.version<=version.version&&day(seed.updated)!==null&&
    seed.updated<=version.updated,'原稿对应的基础版本或日期无效')
  return {version,data,base,catalog,rows,upstream,sha256,seedVersion:seed.version,seedUpdated:seed.updated}
}
function verifyTables(data,base,catalog,upstream){
  const names=new Set(), numbers=new Set()
  for(const [entries,directory] of [[base.cards,catalog.augments],[base.items,catalog.items]]){
    check(entries.length===Object.keys(directory).length&&
      new Set(entries.map(n=>n.id)).size===entries.length&&entries.every(n=>directory[n.id]===n.name),'基础目录名或编号漂移')
  }
  check(new Set(base.cards.map(n=>n.name)).size===base.cards.length,'强化出现重名')
  const lookup=new Map(base.heroes.map(h=>[h.id,h.name]))
  check(lookup.size===base.heroes.length&&lookup.size===data.champions.length,'英雄总数不符')
  for(const h of data.champions){
    check(lookup.get(h.id)===h.name&&!names.has(h.name)&&!numbers.has(h.id),'英雄重名、重号或错配')
    names.add(h.name);numbers.add(h.id)
    if(!upstream)continue
    const source=upstream.builds[h.id]||[]
    // 沿用 update_data.py 对第 29 期佛耶戈的处理。分段来自随包元数据。
    check(h.builds.length===source.length&&source.every((r,i)=>{
      const b=h.builds[i]
      return b.games===r.games&&b.wins===r.wins&&equal(b.items,r.items.map(id=>catalog.items[id]))&&
        b.ordered===(r.ordered&&!(data.seq===29&&h.id===234))
    }),h.id+' 三件套原表不符')
    const pairs=Object.entries(upstream.cards[h.id]||{})
    check(pairs.length===count(Object.values(h.augments),r=>r.all)&&pairs.every(([id,r])=>{
      const a=h.augments[catalog.augments[id]]?.all
      return a&&a[0]===r.wins&&a[1]===r.games&&r.low_sample===(r.games<data.lowSample)
    }),h.id+' 单卡原表不符')
  }
}
function sample(builds,order){
  if(order.length!==3)return null
  return builds.find(b=>b.ordered?equal(b.items,order):equal([...b.items].sort(),[...order].sort()))||null
}
function classify(row,h,base,asOf,threshold){
  const status=row.status??'theory'
  check(evidence.includes(status),'未识别的证据等级')
  const b=sample(h.builds,row.order)
  const cardFields={core:row.core,alt:row.alt,anyOf:(row.anyOf||[]).flat(),side:row.side,conflicts:row.conflicts}
  const cards=[]
  for(const [kind,names] of Object.entries(cardFields))for(const name of names){
    const card=base.cards.find(c=>c.name===name)
    check(card,'卡名不匹配 '+name)
    const held=h.augments[name]?.all?.[1]??null
    cards.push({kind,id:card.id,name,held,lowSample:held===null?null:held<threshold})
  }
  const items=[...new Set([...row.order,...row.gear,...row.swap,...(row.gearChoices||[]).flatMap(g=>g.any)])].map(name=>{
    // 3599、3600 同名。仅当路线实际引用歧义名时报告，不能随意取第一个编号。
    const matches=base.items.filter(i=>i.name===name)
    check(matches.length===1,'装备名不存在或有多个编号 '+name)
    const [item]=matches
    return {id:item.id,name,held:h.items.find(i=>i.id===item.id)?.games??null}
  })
  const sources=(row.sources||[]).map((s,i)=>({index:i+1,origin:origin(s.url),date:s.date||null,age:age(s.date,asOf)}))
  const flagged=row.tags.filter(t=>['当前热门','稳定上分','近期新玩法'].includes(t))
  // 案例和待复核项明确不进入基础推荐。其他项须待主控审核与同景测试，不能由状态反推。
  return {name:row.name,status,noCore:!row.core.length&&!row.anyOf?.length,flagged,
    order:row.order,trio:b?{ordered:b.ordered,band:b.band,games:b.games}:null,cards,items,sources,
    popularity:row.popularity||null,fullBuildPopularity:null,strength:null,sourceApproved:null,
    recommendable:['theory','verified'].includes(status)?null:false,integrated:null,realTest:null}
}
function audit(input,asOf=input.seedUpdated??input.version.updated){
  const {version,data,base,catalog,rows,upstream,sha256}=input
  check(day(asOf)!==null,'核对日期须为有效的 YYYY-MM-DD')
  verifyTables(data,base,catalog,upstream)
  const champions=new Map(data.champions.map(h=>[h.name,h]))
  const heroes={}, routes={}, origins=new Map()
  for(const h of data.champions)heroes[h.id]={name:h.name,roles:h.roles,ids:[]}
  for(const {row,file,line,digest} of rows){
    const h=champions.get(row.hero)
    const id='h'+h?.id+'-'+row.id
    check(h&&typeof row.id==='string'&&/^[a-z][a-z0-9-]{0,35}$/.test(row.id)&&!Object.hasOwn(routes,id),file+' 第 '+line+' 行英雄或稳定 ID 无效或重复')
    let result
    try{result=classify(row,h,base,asOf,data.lowSample)}
    catch(err){throw Error(file+' 第 '+line+' 行 '+id+' '+err.message,{cause:err})}
    routes[id]={heroId:h.id,file,line,digest,statsCompared:!!upstream,...result}
    heroes[h.id].ids.push(id)
    for(const s of result.sources){
      if(!origins.has(s.origin))origins.set(s.origin,[])
      origins.get(s.origin).push({id,index:s.index})
    }
  }
  const all=Object.values(routes), need=['sourceApproved','recommendable','integrated','realTest']
  const totals=list=>Object.fromEntries(need.map(k=>[k,{yes:count(list,r=>r[k]===true),no:count(list,r=>r[k]===false),unknown:count(list,r=>r[k]===null)}]))
  for(const h of Object.values(heroes)){
    const list=h.ids.map(id=>routes[id])
    h.researched=list.length>0
    h.noCore=count(list,r=>r.noCore)
    h.hasSource=list.some(r=>r.sources.length)
    h.statsCompared=!!upstream&&list.length>0
    h.coverage=totals(list)
    for(const k of need)h[k]=h.coverage[k].yes?true:(!list.length||h.coverage[k].unknown?null:false)
  }
  const roster=Object.values(heroes), refs=all.flatMap(r=>r.sources)
  const summary={heroes:roster.length,researched:count(roster,h=>h.researched),routes:all.length,
    withSources:count(all,r=>r.sources.length),noCore:count(all,r=>r.noCore),heroesWithNoCore:count(roster,h=>h.noCore),
    ordered:count(all,r=>r.trio?.ordered),unordered:count(all,r=>r.trio?.ordered===false),
    status:Object.fromEntries(evidence.map(k=>[k,count(all,r=>r.status===k)])),
    hot:count(all,r=>r.flagged.includes('当前热门')),recent:count(all,r=>r.flagged.includes('近期新玩法')),
    citations:refs.length,origins:origins.size,repeated:count([...origins.values()],v=>v.length>1),
    dateBuckets:Object.fromEntries(['7d','30d','90d','older','unknown','future','invalid'].map(k=>[k,count(refs,r=>r.age===k)])),
    byHero:totals(roster),byRoute:totals(all)}
  return {scope:'drafts',asOf,patch:version.patch,gamePatch:version.gamePatch,mode:version.mode,
    version:input.seedVersion??version.version,catalogVersion:version.version,seq:data.seq,
    license:version.license,upstreamCutoff:upstream?.at??null,sha256,summary,heroes,routes,
    repeatedOrigins:Object.fromEntries([...origins].filter(([,hits])=>hits.length>1))}
}
module.exports={audit,readInputs,origin,age,sample,classify}
if(require.main===module){
  const {values}=parseArgs({options:{root:{type:'string',default:path.resolve(__dirname,'..')},refs:{type:'string'},
    'as-of':{type:'string'},json:{type:'boolean'}}})
  const result=audit(readInputs(values.root,values.refs),values['as-of'])
  const {heroes,routes,repeatedOrigins,...brief}=result
  console.log(JSON.stringify(values.json?result:brief,null,2))
}
