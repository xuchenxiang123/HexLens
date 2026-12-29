'use strict'
;(() => {
  const list=value=>Array.isArray(value)?value:[]
  const sorted=values=>[...list(values)].sort()
  const idle=Object.freeze({event:'',focus:''})
  const antiheal=new Set(['荆棘之甲','凡性的提醒','炼金朋克链锯剑','莫雷洛秘典'])
  // 对策列表有时已被更高优先级的三项占满。仍关注会改变续航、穿透和生存判断的关键成装。
  const threats=new Set([...antiheal,'饮血剑','无穷饥渴','焚天','振奋盔甲','月石再生器',
    '心之钢','狂徒铠甲','兰顿之兆','冰霜之心','自然之力','千变者贾修','中娅沙漏',
    '无尽之刃','灭世者的死亡之帽','破败王者之刃','多米尼克领主的致意','虚空之杖','巨蛇之牙'])

  // 同一局轮询时接口可能调整玩家顺序和物品栏顺序。只比较英雄和其持有的装备。
  function roster(rows) {
    return list(rows).filter(p=>p?.name).map(p=>[p.name,sorted(p.items)]).sort(([a],[b])=>a<b?-1:a>b?1:0)
  }
  const names=team=>team.map(([name])=>name)
  const recommendations=rows=>list(rows).map(r=>[r.name,r.reason])
  const scores=rows=>list(rows).map(r=>[r.name,r.band,r.score,r.baseScore,r.grade,r.baseGrade,r.rate,r.games,r.reasons])

  function complete(candidates,picked) {
    return [3,4].includes(candidates.length)&&new Set(candidates).size===candidates.length&&
      candidates.every(n=>typeof n==='string'&&n.trim()&&!picked.includes(n))
  }

  // 仅比较同一批英雄，前后按英雄名排序。描述与触发依据共用同一份差异，避免错配到上次轮询。
  function equipmentChange(before,next) {
    // 只从连续完整读数推导变化，恢复后首帧重新建基准，不能把缺槽当作移除。
    if(!before.reliable||!next.reliable)return ''
    const changes=[]
    function compare(owner,old,now) {
      const added=now.filter(i=>!old.includes(i)),removed=old.filter(i=>!now.includes(i))
      if(added.length)changes.push(owner+'新增'+added.join('、'))
      if(removed.length)changes.push(owner+'移除'+removed.join('、'))
    }
    compare('你',before.own,next.own)
    const wounds=items=>items.filter(item=>antiheal.has(item))
    next.blue.forEach(([name,items],i)=>{
      if(name!==next.hero)compare('队友'+name,wounds(before.blue[i][1]),wounds(items))
    })
    next.red.forEach(([name,items],i)=>{
      const old=before.red[i][1]
      if(items.some(item=>threats.has(item)&&!old.includes(item)))compare('对手'+name,old,items)
    })
    // 自身换装也会改变本地对策，避免将同一帧无关的小件当成触发原因。
    if(!changes.length&&next.counters!==before.counters)
      next.red.forEach(([name,items],i)=>compare('对手'+name,before.red[i][1],items))
    return changes.join('，').slice(0,150)
  }

  // 缓存按决策条件区分。时间、KDA 和补刀会持续变化，不用于判定再次请求。
  function key(s,res,{focus,provider,model,question='',recent,partial,scope}={}) {
    const preferences=s.preferences||{}
    const candidates=partial?[]:list(s.candidates)
    const rounds=list(s.rounds).map(r=>[r.name,r.inferred,r.band,r.version,r.candidates,scores(r.options)])
    const earlier=recent?[recent.candidates,scores(recent.cards)]:null
    return JSON.stringify([
      focus,provider,model,question.trim(),s.hero,s.band,s.mode,s.cardPatch,s.cardRelease,s.showId,
      sorted(s.items),roster(s.blue),roster(s.red),s.picked,rounds,
      !!partial,candidates,candidates.length?scores(res.cards):null,earlier,
      preferences.style||'balanced',preferences.counters!==false,list(preferences.priority),sorted(preferences.exclude),
      recommendations(res.gear),recommendations(res.counters),globalThis.Match?.projected?.(s,scope).key||''
    ])
  }

  function create() {
    let previous
    const answers=new Map(),attempts=new Set()
    function observe(s,res,{partial,review}={}) {
      if(!s.hero){previous=undefined;return idle}
      const before=previous
      const blue=roster(s.blue),red=roster(s.red)
      const picked=[...list(s.picked)],candidates=list(s.candidates)
      const ready=s.source==='本机对局'||(blue.length===5&&red.length===5&&new Set([...names(blue),...names(red)]).size===10)
      const signal=globalThis.Match?.reading?.(s)
      const next={
        reliable:!signal||signal==='fresh',
        ready,hero:s.hero,team:JSON.stringify([names(blue),names(red)]),picked,
        offer:!partial&&complete(candidates,picked)?JSON.stringify(candidates):'',
        review:!!review&&(picked.length>0||list(s.rounds).length>0),
        own:sorted(s.items),blue,red,counters:JSON.stringify(recommendations(res.counters))
      }
      previous=next
      // 一帧至多一个主题。记录快照而非持有输入引用，兼容手动编辑及原地记录强化。
      if(next.offer&&next.offer!==before?.offer)return {event:'offer',focus:'cards'}
      if(before&&picked.some(n=>!before.picked.includes(n)))return {event:'pick',focus:'gear'}
      if(next.review&&!before?.review)return {event:'review',focus:'review'}
      if(ready&&!before?.ready)return {event:'start',focus:'team'}
      if(!before)return idle
      if(next.team!==before.team||next.hero!==before.hero)return ready?{event:'team',focus:'team'}:idle
      const change=equipmentChange(before,next)
      return change?{event:'equipment',focus:'gear',change}:idle
    }
    function set(k,answer) {
      if(!k||typeof answer!=='string'||!answer.trim())return
      answers.set(k,answer)
      if(answers.size>32)answers.delete(answers.keys().next().value)
    }
    // 仅在自动请求真正发出前预留。失败、取消或答案缓存淘汰都不释放本局配额。
    function reserve(k,limit) {
      if(!k||!Number.isSafeInteger(limit)||attempts.size>=limit||attempts.has(k)||answers.has(k))return false
      attempts.add(k)
      return true
    }
    function reset(){previous=undefined;answers.clear();attempts.clear()}
    return {observe,key,get:k=>answers.get(k)||'',set,reserve,used:()=>attempts.size,reset}
  }
  globalThis.HexCoach=Object.freeze({create})
})()
