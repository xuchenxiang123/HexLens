'use strict'
// 只读授权选中的快照，分母是去重后的快照数。一次保存并不代表一场完整对局。
;((root)=>{
  const agent=typeof module==='undefined'?root.HexAgent:require('./agent-context.js')
  function project(view){
    const f=agent.context(view)
    if(!f||f.legacy||!f.version||!f.patch||!f.rulesVersion||!f.baseVersion||
       !f.theoretical||typeof view.active.complete!=='boolean'||typeof view.active.baseComplete!=='boolean'||
       !Array.isArray(view.active.checks)||f.uid.startsWith('u-')&&!f.revision)return null
    const {uid,patch,version,baseVersion,rulesVersion,revision}=f
    // 使用本地全部检查。发给模型的摘要可能已截短，不能作为统计样本。
    const {checks}=view.active
    const has=state=>checks.some(c=>c.state===state)
    return {identity:{uid,patch,version,baseVersion,rulesVersion,revision},
      complete:f.complete,baseComplete:f.baseComplete,theoretical:f.theoretical,
      missing:has('missing'),unknown:has('unknown'),conflict:has('conflict'),
      pending:f.inferred.length>0,noChecks:checks.length===0}
  }
  function summarize(selected,{approved=false}={}){
    if(approved!==true)throw Error('只统计玩家明确选择并授权的复盘快照。')
    if(!Array.isArray(selected)||selected.length>12)throw Error('每次最多选择 12 条本机快照。')
    const seen=new Map(),groups=new Map()
    let unavailable=0
    for(const entry of selected){
      // 序号只在本次选择内去重，拒收对局 ID、账号、画面或原始历史结构。
      if(!entry||!Number.isSafeInteger(entry.index)||entry.index<0||Object.keys(entry).some(k=>!['index','view'].includes(k)))
        throw Error('仅接受本次选择的序号和锁版求值视图。')
      const row=project(entry.view)
      const signature=JSON.stringify(row)
      if(seen.has(entry.index)){
        if(seen.get(entry.index)!==signature)throw Error('同一快照序号对应不同结果，请核对选择。')
        continue
      }
      seen.set(entry.index,signature)
      if(!row){unavailable++;continue}
      const key=JSON.stringify(row.identity)
      if(!groups.has(key))groups.set(key,{...row.identity,snapshots:0,complete:0,baseComplete:0,
        missing:0,unknown:0,conflict:0,pending:0,noChecks:0,theoretical:{none:0,met:0,missing:0,unknown:0}})
      const group=groups.get(key)
      group.snapshots++
      for(const field of ['complete','baseComplete','missing','unknown','conflict','pending','noChecks'])
        if(row[field])group[field]++
      group.theoretical[row.theoretical]++
    }
    return {selected:selected.length,unique:seen.size,duplicates:selected.length-seen.size,unavailable,
      groups:[...groups.values()],
      explanation:'按流派和版本分组。同一快照可同时有缺口、待核与冲突。旧档或无可用关注的快照单列。仅描述所选快照，不能推断胜率、因果或实战循环。'}
  }
  const api=Object.freeze({summarize})
  root.HexAgentReview=api
  if(typeof module!=='undefined')module.exports=api
})(globalThis)
