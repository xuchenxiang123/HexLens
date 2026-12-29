'use strict'
// 本地工具和主进程共享同一封装。摘要只检查字节完整性，不能代替玩家对提供者的确认。
const {createHash}=require('node:crypto')
const schema=require('./build-schema.js'),B=require('./build-match.js')
const digest=value=>createHash('sha256').update(value).digest('hex')
const fingerprint=value=>digest(JSON.stringify(value))
const index=(list,key='id')=>new Map(list.map(x=>[x[key],x]))
function encode(pack){
  const bytes=Buffer.from(JSON.stringify({format:'HexLens.BuildPack/1',sha256:fingerprint(pack),payload:pack})+'\n')
  if(bytes.length>schema.maxBytes)throw Error('数据包超过 8 MiB')
  return bytes
}
function decode(input,reference,data){
  const raw=Buffer.isBuffer(input)?input:Buffer.from(input)
  if(!raw.length||raw.length>schema.maxBytes)throw Error('数据包为空或超过 8 MiB')
  let env
  try{env=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw))}
  catch{throw Error('数据包必须是有效的 UTF-8 JSON')}
  if(env?.format!=='HexLens.BuildPack/1'||Object.keys(env).length!==3||!env.payload)throw Error('无法识别的数据包格式')
  if(env.sha256!==fingerprint(env.payload))throw Error('数据包摘要校验失败')
  return schema.validate(env.payload,reference,data)
}
function dependencyIndex(base){
  const refs=new Map()
  const add=(k,value)=>refs.set(k,fingerprint(value))
  for(const h of base.heroes)for(const [s,v] of Object.entries(h.spells))add('hero:'+h.id+':'+s,v)
  for(const c of base.cards)add('card:'+c.id,c)
  for(const i of base.items)add('item:'+i.id,[i,base.upgrades[i.name]||null])
  for(const s of base.shows)add('show:'+s.id,s)
  for(const [k,v] of Object.entries(base.parameters))add('calc:'+k,v)
  for(const {key,note} of base.balance)add(key,[refs.get(key)||null,note])
  return refs
}
function compare(before,after){
  const previous=index(before.builds),current=index(after.builds)
  const a=dependencyIndex(before.base),b=dependencyIndex(after.base)
  const changed=[...new Set([...a.keys(),...b.keys()])].filter(k=>a.get(k)!==b.get(k)).sort()
  const keys=new Set(changed),upgradeLinks={}
  // 升级成品可满足原装需求。只附带实际有变化的成品，不把原装误列为已改动。
  if(changed.some(key=>key.startsWith('item:'))){
    for(const [id,targets] of Object.entries(B.upgradeLinks(before.base,after.base))){
      const hits=targets.filter(k=>keys.has(k))
      if(hits.length)upgradeLinks[id]=hits
    }
  }
  const affected={},added=[],modified=[],invalidated=[],restored=[],removed=[]
  const blocked=new Set(['review','invalid'])
  const review=before.patch!==after.patch||before.mode!==after.mode||before.rulesVersion!==after.rulesVersion
  for(const [id,r] of current){
    const p=previous.get(id)
    if(!p){added.push(id);continue}
    if(!blocked.has(p.status)&&blocked.has(r.status))invalidated.push(id)
    else if(blocked.has(p.status)&&!blocked.has(r.status))restored.push(id)
    else if(fingerprint(r)!==fingerprint(p))modified.push(id)
    const changes=B.relatedKeys([...p.dependencies,...r.dependencies],upgradeLinks).filter(k=>keys.has(k))
    if(review)changes.unshift('version')
    if(changes.length)affected[id]=changes
  }
  for(const id of previous.keys())if(!current.has(id))removed.push(id)
  return {from:before.version,to:after.version,added,modified,invalidated,restored,removed,changed,affected,
    ...(Object.keys(upgradeLinks).length?{upgradeLinks}:{})}
}
// 仅接收可追溯的增量。需要移出推荐的条目在新包保留原 ID 和失效记录，回退不用猜旧身份。
function upgrade(before,after){
  if(after.version<=before.version||after.updated<before.updated)throw Error('版本未递增或日期早于当前库。旧版本请使用回退')
  const diff=compare(before,after)
  if(diff.removed.length)throw Error('不得直接删除已有流派，请保留 ID 并标明失效')
  if(diff.changed.length&&after.baseVersion===before.baseVersion)throw Error('机制改变时须更新基础版本')
  const current=index(after.builds),previous=index(before.builds)
  // 跨多个资料版本时，未再改动的行仍保留实际核对版本。旧历史必须原样保留，
  // 新增的每条记录都须晚于已安装库。机制变动无法仅凭中间版本推断复核，沿用末版要求。
  const affected=new Set(Object.keys(diff.affected)),changed=new Set(diff.changed)
  for(const id of new Set([...diff.added,...diff.modified,...diff.invalidated,...diff.restored,...affected])){
    const r=current.get(id),p=previous.get(id),prior=p?.history||[]
    const extra=r.history.slice(prior.length)
    const intact=fingerprint(r.history.slice(0,prior.length))===fingerprint(prior)
    const last=extra.at(-1)
    const currentReview=affected.has(id)||!p&&B.relatedKeys(r.dependencies,diff.upgradeLinks).some(key=>changed.has(key))
    const sequence=extra.every((entry,i)=>{
      const start=i?extra[i-1]:{version:before.version,date:before.updated}
      return entry.version>start.version&&entry.version<=after.version&&entry.date>=start.date&&entry.date<=after.updated
    })
    if(!intact||!sequence||!last||r.revision!==last.version||r.checked!==last.date||
      currentReview&&r.revision!==after.version){
      throw Error(id+' 条目或依赖已变，缺少对应版本的复核和变更记录')
    }
  }
  return diff
}
module.exports={digest,fingerprint,encode,decode,dependencyIndex,compare,upgrade}
