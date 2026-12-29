'use strict'
// 局外模型。每轮从指定品质的静态池等权不放回，跨轮恢复池；不读取单卡胜率或结算持有率。
;((root)=>{
  const rarities=['silver','gold','prismatic']
  const next={silver:'gold',gold:'prismatic'}
  function requireThat(value,message){if(!value)throw Error(message)}
  // 已持有组直接返回 1。其余概率仅消除求和越过端点的舍入误差，保留内侧的微小概率。
  function unit(n){
    const tolerance=32*Number.EPSILON
    requireThat(n>=-tolerance&&n<=1+tolerance,'概率累计异常，请核对卡池和目标')
    return Math.max(0,Math.min(1,n))
  }
  function miss(size,count,draws){
    requireThat([size,count,draws].every(Number.isSafeInteger)&&count>=0&&draws>=0&&size>=count&&size>=draws,'候选数超过当前品质可用池')
    if(draws>size-count)return 0
    let probability=1
    for(let i=0;i<draws;i++)probability*=(size-count-i)/(size-i)
    return probability
  }
  function simulate({cards,groups,rounds,show='',shows=[],extra=false,exclude=[],owned=[],seen=[]}){
    requireThat(Array.isArray(cards)&&cards.length>0&&cards.length<=800,'缺少有效的常规卡池')
    const indexed=new Map()
    for(const c of cards){
      requireThat(typeof c?.name==='string'&&c.name&&rarities.includes(c.rarity)&&!indexed.has(c.name),'强化名称或品质无效')
      indexed.set(c.name,c.rarity)
    }
    const rule=shows.find(v=>v.id===show)
    requireThat(!show||rule,'该版本没有此演出')
    const columns=rule?.columns||3
    requireThat(columns===3||columns===4,'不支持该候选列数')
    requireThat(!extra||rule?.limit===5,'该演出不包含额外轮次')
    requireThat(Array.isArray(rounds)&&rounds.length>=1&&rounds.length<=(extra?5:4),'轮数超出所选演出的范围')
    requireThat(Array.isArray(groups)&&groups.length>0&&groups.length<=5,'请填写 1 至 5 个目标组')
    requireThat(Array.isArray(exclude)&&exclude.length<=cards.length&&exclude.every(n=>indexed.has(n)),'排除卡不在当前卡池')
    requireThat(Array.isArray(owned)&&owned.length<=cards.length&&owned.every(n=>indexed.has(n)),'已持有卡不在当前卡池')
    const held=new Set(owned),omitted=new Set([...exclude,...owned]),targets=new Set(),sizes={silver:0,gold:0,prismatic:0}
    requireThat(held.size===owned.length&&omitted.size===exclude.length+held.size,'排除与持有卡重复')
    requireThat(Array.isArray(seen)&&(!seen.length||seen.length>=columns&&seen.length<=cards.length)&&
      new Set(seen).size===seen.length&&seen.every(n=>indexed.get(n)===rounds[0]?.rarity&&!omitted.has(n)),'本排已见卡须同品质、不重复且至少一整排')
    let initial=0
    for(const [name,rarity] of indexed)if(!omitted.has(name))sizes[rarity]++
    const counts=groups.map((group,i)=>{
      requireThat(Array.isArray(group)&&group.length>0&&group.length<=24,'目标组不能为空，每组至多 24 个替代目标')
      const result={silver:0,gold:0,prismatic:0}
      for(const n of group){
        requireThat(indexed.has(n),'目标不在所用卡池')
        requireThat(!targets.has(n),'同一张卡不能重复列为多个目标')
        targets.add(n)
        if(held.has(n))initial|=1<<i
        if(!omitted.has(n))result[indexed.get(n)]++
      }
      if(initial&(1<<i))return {silver:0,gold:0,prismatic:0}
      requireThat(!group.some(n=>seen.includes(n)),'已看到目标，请按实际命中处理，不能作为未中样本')
      return result
    })
    const full=(1<<groups.length)-1
    let dp=Array(full+1).fill(0)
    dp[initial]=1
    const total=r=>counts.reduce((sum,g)=>sum+g[r],0)
    let first
    const steps=rounds.map(({rarity,refresh=0,upgrade=false,redraw=0},round)=>{
      requireThat(rarities.includes(rarity)&&Number.isInteger(refresh)&&refresh>=0&&refresh<=100,'品质或单张刷新数无效')
      requireThat(Number.isInteger(redraw)&&redraw>=0&&redraw<=30,'整排重抽次数无效')
      requireThat(typeof upgrade==='boolean','升阶选项无效')
      requireThat(!upgrade||(show==='command-line'&&refresh>0&&next[rarity]),'仅命令行的首次单刷可指定升阶，棱彩无更高品质')
      // 已看过而未命中的名字仅从首轮余池移除。未提供名字时另外给出“假设首排落空”的条件概率。
      const observed=round===0?seen.length:0
      const pool={...sizes,[rarity]:sizes[rarity]-observed}
      const ordinary=refresh-Number(upgrade)+redraw*columns
      const draws={[rarity]:(observed?0:columns)+ordinary}
      if(upgrade)draws[next[rarity]]=1
      for(const [r,n] of Object.entries(draws))miss(pool[r],0,n)
      if(!round){
        const n=sizes[rarity],k=total(rarity),passed=observed||columns
        const row=1-miss(n,k,columns)
        const upgradeMiss=upgrade?miss(sizes[next[rarity]],total(next[rarity]),1):1
        const afterMiss=n-passed<k?null:1-miss(n-passed,k,ordinary)*upgradeMiss
        const left=n-passed
        // 原品质有目标却无处容纳时，“首排未中”不成立。仅耗尽原池时仍可按约定从高一档单刷。
        const single=left<k?null:upgrade?1-upgradeMiss:left?k/left:null
        const fullRow=left<Math.max(k,columns)?null:1-miss(left,k,columns)
        first={row,afterMiss,single,fullRow,observed,remaining:left,targets:k,rarity}
        if(upgrade){
          const higher=next[rarity]
          first.upgrade={rarity:higher,size:sizes[higher],targets:total(higher)}
        }
      }
      const after=dp.map(()=>0)
      // 约定同轮命中多组时只记排在最前的未完成组。两个前缀的未命中概率之差是转移概率。
      for(const [mask,mass] of dp.entries()){
        if(mass===0)continue
        const summed={silver:0,gold:0,prismatic:0}
        let prior=1
        for(let i=0;i<groups.length;i++){
          if(mask&(1<<i))continue
          let none=1
          for(const [r,n] of Object.entries(draws)){
            summed[r]+=counts[i][r]
            none*=miss(pool[r],summed[r],n)
          }
          after[mask|(1<<i)]+=mass*(prior-none)
          prior=none
        }
        after[mask]+=mass*prior
      }
      dp=after
      return {draws,any:unit(1-dp[initial]),complete:unit(dp[full])}
    })
    return {sizes,columns,first,steps,any:steps.at(-1).any,complete:steps.at(-1).complete,
      perGroup:groups.map((_,i)=>initial&(1<<i)?1:unit(dp.reduce((sum,p,mask)=>sum+((mask&(1<<i))?p:0),0))),
      assumptions:'同品质等权不放回，排除已持有和手动排除的卡。按组内任选、组间全部需要计算。每轮最多取一组，多组同时出现只记最靠前的未完成组。单刷加一格，假设整排重抽增加一整排不同候选，已见未中只扣首轮，跨轮恢复原池。未计真实权重、保底、英雄限制及动态移除。'}
  }
  // 局后仅比较各品质独立的一排。历史候选不是下次抽取的排除列表，品质之间也不做加权。
  function oneRow({cards,groups,owned,shows,show}){
    const held=new Set(owned)
    const left=groups.filter(g=>!g.some(n=>held.has(n)))
    if(!left.length)return []
    const names=new Set(left.flat())
    const rows=[]
    for(const rarity of rarities){
      const targets=cards.filter(c=>c.rarity===rarity&&names.has(c.name)).map(c=>c.name)
      if(!targets.length)continue
      const result=simulate({cards,groups,owned,shows,show,rounds:[{rarity}]})
      rows.push({rarity,targets,columns:result.columns,size:result.sizes[rarity],chance:result.first.row})
    }
    return rows
  }
  const api=Object.freeze({simulate,miss,oneRow,rarities})
  root.HexBuildProbability=api
  if(typeof module!=='undefined')module.exports=api
})(globalThis)
