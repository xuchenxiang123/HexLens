'use strict'
// 仅供局外本地编辑器。查询已校验包或锁版切片，不接收历史对象或构造外部请求。
;((root)=>{
  const normalized=s=>String(s).trim().normalize('NFKC').toLowerCase()
  function hero(pack,name){
    const q=normalized(name)
    if(!q)return null
    const entries=pack.base.heroes
    const exact=entries.find(h=>[h.name,h.en,h.title,h.id].some(v=>normalized(v)===q))
    if(exact)return exact.name
    const matches=entries.filter(h=>h.aliases?.some(n=>normalized(n)===q))
    return matches.length===1?matches[0].name:null
  }
  function find(pack,filter={}){
    const fields=['hero','text','card','item','tag','patch','evidence','limit']
    const {limit=8,patch,evidence}=filter
    if(!Number.isInteger(limit)||limit<1||limit>20||
      Object.entries(filter).some(([k,v])=>!fields.includes(k)||k!=='limit'&&
        (typeof v!=='string'||v.length>96||/[\p{Cc}]/u.test(v))))throw Error('请核对本地检索字段和条数。')
    const heroName=filter.hero&&pack.base?hero(pack,filter.hero):filter.hero
    const result={patch:pack.patch,version:pack.version,total:0,rows:[]}
    if(patch&&patch!==pack.patch||filter.hero&&!heroName)return result
    const matches=root.HexBuildMatch.query(pack.builds,{...filter,hero:heroName})
      .filter(r=>(!evidence||r.status===evidence)&&(!r.patch||r.patch===pack.patch))
    result.total=matches.length
    result.rows=matches.slice(0,limit).map(r=>({
      uid:r.id,hero:r.hero,name:r.name,evidence:r.status,summary:r.summary,tags:[...r.tags],
      groups:root.HexBuildMatch.groupsOf(r).map(g=>[...g]),gear:[...r.gear],swap:[...r.swap],
      conflicts:[...r.conflicts],sourceCount:r.sources?.length||0
    }))
    return result
  }
  function sources(pack,uid){
    const r=pack.builds.find(r=>r.id===uid)
    if(!r||r.patch&&r.patch!==pack.patch)return null
    // 专项来源和随包基线分列。缺失的日期不借用打包日期，链接仅作本地文本。
    const project=({title,url,author,date,checked,note})=>({
      title:title||null,url:url||null,author:author||null,date:date||null,checked:checked||null,note:note||null
    })
    return {uid,version:pack.version,patch:pack.patch,evidence:r.status,
      sources:(r.sources||[]).map(project),baseline:(pack.sources||[]).map(project)}
  }
  function explain(view){
    const r=view?.active
    if(!view?.manual||!r?.flow||view.reason||view.selectionMissing)return null
    // 本地文案保留公式假设和缺项。不要把这份结果传给模型或拼入 HTML。
    return {uid:r.uid,version:view.version,status:r.status,summary:r.summary,evidence:r.evidence,
      baseComplete:r.baseComplete,theoretical:r.theoretical,complete:r.complete,
      checks:r.checks.map(({kind,name,state,detail})=>({kind,name,state,detail})),
      metrics:r.metrics.map(({label,text,note,missing})=>({label,text,note,missing:[...missing]})),
      boundary:'清单仅反映已知条件。理论达标不保证实战中的循环或命中。'}
  }
  const api=Object.freeze({hero,find,sources,explain})
  root.HexAgentLibrary=api
  if(typeof module!=='undefined')module.exports=api
})(globalThis)
