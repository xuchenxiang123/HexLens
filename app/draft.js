'use strict'
// 选人只比较同一份历史样本。这里不使用本局评分、阵容预测或点击推断。
;((root)=>{
  const bands=Object.freeze({all:'全体',low:'娱乐',mid:'中分',high:'前 5%'})
  // 先按当前分段的完整有效榜单分档，后做搜索和备选过滤。以未舍入名次划分，跨界并列不拆开。
  function tier(rank,total){
    if(!Number.isSafeInteger(rank)||!Number.isSafeInteger(total)||rank<1||rank>total)return ''
    const before=(rank-1)*10
    return before<total?'T0':before<3*total?'T1':before<6*total?'T2':'T3'
  }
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
    for(const row of rows)row.tier=tier(row.rank,total)
    return {rows,total}
  }

  function benchRows(board,seats){
    const byName=new Map(board.rows.map(row=>[row.hero.name,row]))
    return seats.map(name=>{
      const row=byName.get(name)
      return {hero:row?.hero.name||'未收录',rate:row?.rate??null,tier:row?.tier||''}
    })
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
    if(choice.uid&&(row.uid!==choice.uid||choice.version!==view.version||choice.revision!==row.revision))
      return {reason:'预选后流派库或个人记录已变更，请重新核对'}
    return {pathId:row.id,name:row.displayName||row.name}
  }
  // 选人页的“确认预选”只确认当前选人轮次的常规海斗。查询其他英雄、
  // 手动框选或普通预选都不能代替这次确认。已知版本冲突仍由流派库拒绝。
  function handoff(data,choice,state,follow){
    if(!choice?.round)return resolve(data,choice,state)
    if(follow?.round!==choice.round||follow.state!=='playing')return {reason:'选人场次已变更'}
    if(choice.edition!==root.HexPaths.edition||state.pathEdition)return resolve(data,choice,state)
    const result=resolve(data,choice,{...state,pathEdition:choice.edition})
    return result.pathId?{...result,edition:choice.edition}:result
  }
  function belongs(choice,follow){
    if(!choice?.round)return true
    if(follow.round!==choice.round)return false
    return follow.state==='playing'||follow.state==='select'&&follow.hero===choice.hero
  }
  const api=Object.freeze({bands,standings,tier,benchRows,search,paths,resolve,handoff,belongs})
  root.HexDraft=api
  if(typeof module!=='undefined')module.exports=api
})(globalThis)
