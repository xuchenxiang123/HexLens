'use strict'
// 选人只比较同一份历史样本。这里不使用本局评分、阵容预测或点击推断。
;((root)=>{
  function standings(data,band){
    const rows=data.champions.map(hero=>{
      const stats=hero.stats?.[band]
      const [wins,games]=Array.isArray(stats)?stats:[]
      const ok=Number.isSafeInteger(wins)&&Number.isSafeInteger(games)&&games>0&&wins>=0&&wins<=games
      return {hero,rate:ok?wins/games*100:null,games:ok?games:null,
        eligible:ok&&games>=(data.lowSample||3000),rank:null}
    })
    rows.sort((a,b)=>Number(b.eligible)-Number(a.eligible)||(b.rate??-1)-(a.rate??-1))
    let total=0
    for(const row of rows){
      if(!row.eligible)break
      const prev=rows[total-1]
      total++
      // 不按显示的一位小数排序。同胜率并列，下一名跳过并列席位。
      row.rank=prev?.rate===row.rate?prev.rank:total
    }
    return {rows,total}
  }

  function search(rows,text){
    const q=root.Match.norm(text)
    if(!q)return rows
    const exact=[],partial=[]
    for(const row of rows){
      const h=row.hero
      if([h.name,h.title,h.en].some(n=>root.Match.norm(n)===q))exact.push(row)
      else if([h.name,h.title,h.en,...String(h.keywords||'').split(',')].some(n=>root.Match.norm(n).includes(q)))partial.push(row)
    }
    return exact.concat(partial)
  }

  function paths(data,hero){
    return root.HexPaths.evaluate(data,{...root.Match.blank(),hero})
  }

  // 只有本机首个有效对局可以接收预选。版本确认和流派可用性仍以原规则为准。
  function resolve(data,choice,state){
    if(!choice||state.source!=='本机对局'||choice.hero!==state.hero)return {reason:'本局英雄与预选不同'}
    if(!['KIWI','ARAM_MAYHEM'].includes(String(state.mode).toUpperCase()))return {reason:'本局模式不支持预选'}
    const view=root.HexPaths.evaluate(data,state)
    if(view.confirm)return {confirm:true}
    if(view.reason)return {reason:view.reason}
    const row=view.rows.find(r=>r.id===choice.pathId)
    if(!row)return {reason:'本局词库没有预选流派的核心强化'}
    return {pathId:row.id,name:row.name}
  }
  const api=Object.freeze({standings,search,paths,resolve})
  root.HexDraft=api
  if(typeof module!=='undefined')module.exports=api
})(globalThis)
