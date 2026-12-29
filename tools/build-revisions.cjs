'use strict'
// 仅在构建机读取已经核收的声明式增量。浏览器和桌面端仍只接收完整、自包含的数据包。
const fs=require('node:fs'),path=require('node:path')
const B=require('../app/build-match.js'),S=require('../app/build-schema.js'),P=require('../app/build-package.cjs')
const {origin}=require('./data-audit-coverage.cjs')
const {project}=require('./data-audit-d2-review.cjs')
const revisionRoot=path.join(__dirname,'../data/revisions')
const assert=(ok,message)=>{if(!ok)throw Error(message)}
const record=v=>v!==null&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype
const keys=(v,fields)=>record(v)&&Object.keys(v).every(k=>fields.split(' ').includes(k))
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)
const version=n=>Number.isSafeInteger(n)&&n>0&&n<1e12
const labels=['当前热门','近期新玩法','稳定上分']
const facts=r=>JSON.stringify([r.tags,r.sources,r.popularity,r.risk,r.pivot,r.status])
function readDelta(file,dir=revisionRoot){
  assert(keys(file,'batch sha256')&&typeof file.batch==='string'&&/^D[1-9]\d{0,3}-\d{2,4}$/.test(file.batch)&&hash(file.sha256),'增量批次或摘要不规范')
  const src=path.join(dir,file.batch+'.json')
  const info=fs.lstatSync(src)
  assert(info.isFile()&&info.size>0&&info.size<=S.maxBytes,'增量文件类型或大小异常')
  // 仓库的文本文件在 Windows 可能使用 CRLF，清单统一核对 LF 字节。
  const raw=fs.readFileSync(src,'utf8').replace(/\r\n/g,'\n')
  assert(P.digest(raw)===file.sha256,file.batch+' 增量内容与交接摘要不同')
  const delta=JSON.parse(raw)
  assert(keys(delta,'changes additions')&&record(delta.changes)&&Array.isArray(delta.additions)&&
    Object.keys(delta.changes).length+delta.additions.length>0,file.batch+' 增量结构不符或为空')
  return delta
}
function verifySource(r,before,updated){
  assert(['theory','community','single','review','invalid'].includes(r.status),r.id+' 研究增量不得宣称已实测')
  assert(S.day(r.checked)&&r.checked>=before.updated&&r.checked<=updated,r.id+' 核对日期超出本批范围')
  assert(Array.isArray(r.sources)&&r.sources.every(s=>S.day(s.checked)&&s.checked<=r.checked&&(!s.date||s.date<=s.checked)),
    r.id+' 资料缺核对日或日期冲突')
  const distinct=new Set(r.sources.map(s=>origin(s.url)))
  assert(r.sources.length===distinct.size,r.id+' 同一原帖重复收录')
  // 热门和强度标签仍走独立证据审阅，普通来源增量无权提升。
  const existing=before.builds.find(b=>b.id===r.id)
  assert(!r.tags.some(t=>labels.includes(t)&&!existing?.tags.includes(t)),r.id+' 需独立核对标签证据')
}
function apply(before,release,prepare,data,dir){
  assert(keys(release,'version updated files clarify')&&version(release.version)&&release.version>before.version&&
    S.day(release.updated)&&release.updated>=before.updated&&Array.isArray(release.files)&&release.files.length>0,'增量版本、顺序或日期无效')
  const {version:revision,updated}=release
  const seen=new Set(),rows=new Map(before.builds.map(b=>[b.id,b]))
  const next={...before,version:revision,updated,builds:[]}
  const mappings=S.mapping(next)
  // 主控只可在本批已提供证据的行上澄清机制文案。不能借说明改变计算、依赖、状态和标签。
  const clarify=release.clarify===undefined?{}:release.clarify
  assert(record(clarify),'机制澄清格式错误')
  const pending=new Set(Object.keys(clarify))
  function put(row){
    assert(!seen.has(row.id),row.id+' 同版重复修订')
    verifySource(row,before,updated)
    seen.add(row.id);rows.set(row.id,row)
  }
  const batches=new Set()
  for(const file of release.files){
    assert(!batches.has(file?.batch),'同版重复批次')
    const delta=readDelta(file,dir)
    batches.add(file.batch)
    for(const [id,c] of Object.entries(delta.changes)){
      assert(!seen.has(id),id+' 同版重复修订')
      const prev=rows.get(id)
      assert(prev,id+' 缺少原条目')
      const r=project(prev,c)
      let note=c.reason
      if(pending.delete(id)){
        const extra=clarify[id]
        assert(keys(extra,'mechanism reason')&&typeof extra.mechanism==='string'&&extra.mechanism.trim()&&
          extra.mechanism!==prev.mechanism&&typeof extra.reason==='string'&&extra.reason.trim()&&c.addSources?.length,id+' 澄清缺文字或新来源')
        r.mechanism=extra.mechanism
        note+=extra.reason
      }
      assert(facts(r)!==facts(prev)||r.mechanism!==prev.mechanism,id+' 只有日期或记录变化')
      put({...r,checked:c.checked,confidence:B.labels[r.status],revision,
        history:[...prev.history,{version:revision,date:c.checked,note}]})
    }
    for(const raw of delta.additions){
      assert(keys(raw,S.fields+' status popularity')&&Array.isArray(raw.sources)&&raw.sources.length&&
        raw.sources.every(s=>S.day(s.checked)),file.batch+' 新增字段或来源日期异常')
      const checked=raw.sources.map(s=>s.checked).sort().at(-1)
      const history=[{version:revision,date:checked,note:file.batch+' 新增玩法，核对条件和资料来源。'}]
      const row=prepare({raw:{...raw,checked,history},hash:P.fingerprint(raw)},next,mappings)
      assert(!rows.has(row.id),row.id+' 新增条目无法覆盖已有 ID')
      put(row)
    }
  }
  assert(!pending.size,'机制澄清不在本批修订范围')
  next.builds=[...rows.values()].sort((a,b)=>a.heroId-b.heroId)
  S.validate(next,before,data)
  P.upgrade(before,next)
  return next
}
function replay(seed,manifest,spec,prepare,data,{at=spec.version,dir=revisionRoot}={}){
  assert(keys(manifest,'base releases')&&keys(manifest.base,'version updated sha256')&&
    Array.isArray(manifest.releases)&&manifest.releases.length>0,'缺少增量清单或基线')
  const {base,releases}=manifest
  assert(seed.version===base.version&&seed.updated===base.updated&&hash(base.sha256)&&
    P.digest(P.encode(seed))===base.sha256,'基线与冻结包不一致')
  const latest=releases.at(-1)
  assert(latest.version===spec.version&&latest.updated===spec.updated,'流派版本与最后一个批次不相符')
  let previous=base
  for(const release of releases){
    assert(version(release?.version)&&release.version>previous.version&&S.day(release.updated)&&release.updated>=previous.updated,
      '清单版本或日期未依次递增')
    previous=release
  }
  if(at===seed.version)return seed
  let result=seed
  for(const entry of releases){
    result=apply(result,entry,prepare,data,dir)
    if(result.version===at)return result
  }
  throw Error('未收录的历史版本')
}
module.exports={readDelta,apply,replay}
