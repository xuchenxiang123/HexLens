'use strict'
// 只解释 0.9 的声明式清单。旧流派已在 HexPaths 中按“任选入口、参考装”求值。
;((root)=>{
  const labels=Object.freeze({verified:'当前版本已验证',theory:'当前机制理论成立',community:'多来源社区案例',
    single:'单一来源待验证',review:'跨版本待复核',invalid:'已确认失效',custom:'个人记录'})
  const trust={verified:4,theory:3,community:2,single:1,review:0,invalid:0,custom:1}
  const ranks=['met','missing','unknown','conflict']
  const states=Object.freeze({met:'已满足',missing:'未满足',unknown:'待核对',conflict:'冲突'})
  const tags=Object.freeze(['当前热门','稳定上分','娱乐整活','英雄特色','近期新玩法','经典流派'])
  // core 各自必需。保留单核心的简写 alt。anyOf 是相互独立的附加任选组。
  const declared=r=>[...(r.alt.length?[[...r.core,...r.alt]]:r.core.map(n=>[n])),...(r.anyOf||[])]
  const allCards=r=>[...declared(r).flat(),...r.side,...r.conflicts]
  // 指定双向互刷为成型目标时，其他替代卡即使能满足原玩法入口，也没有这项返还效果。
  // 模拟与局内共用收窄后的目标组。普通参考试算仍不要求已经持有这张卡。
  function effective(r){
    if(!r.calculators?.some(c=>c.kind==='archmage'&&c.goal==='mutual'))return r
    const groups=declared(r).filter(g=>!g.includes('大法师'))
    const core=[...groups.filter(g=>g.length===1).flat(),'大法师']
    const anyOf=groups.filter(g=>g.length>1)
    const side=r.side.filter(n=>n!=='大法师')
    const ignored=declared(r).filter(g=>g.includes('大法师')).flat().filter(n=>n!=='大法师')
    return {...r,core,alt:[],anyOf,side,ignored:r.ignored||ignored}
  }
  const groupsOf=r=>declared(effective(r))
  const allItems=r=>[...r.gear,...r.swap,...r.order,...(r.gearChoices||[]).flatMap(g=>g.any)]
  const idOf=r=>r.legacyId||r.id
  // 原装可以被升级成品满足，反向不成立。变更前后各取一次，避免换映射或回退时漏掉某一侧。
  // 仅在比对时展开，不改旧库已验证的行依赖和历史摘要。基础规则禁止链式升级。
  function upgradeLinks(before,after){
    const links={}
    for(const base of [before,after]){
      // 玩法只允许直接引用唯一名称。成品来自名称映射，若有同名编号则保留所有可能命中。
      const items=new Map()
      for(const i of base.items){
        if(!items.has(i.name))items.set(i.name,[])
        items.get(i.name).push('item:'+i.id)
      }
      for(const [from,to] of Object.entries(base.upgrades)){
        const targets=items.get(to)
        if(!targets)continue
        for(const id of items.get(from)||[]){
          const list=links[id]??=[]
          for(const target of targets)if(!list.includes(target))list.push(target)
        }
      }
    }
    for(const values of Object.values(links))values.sort()
    return links
  }
  function relatedKeys(dependencies,links={}){
    const keys=new Set(dependencies)
    for(const key of dependencies)if(Object.hasOwn(links,key))for(const target of links[key])keys.add(target)
    return [...keys]
  }
  const via=(items,upgrades,n)=>items.has(n)||(Object.hasOwn(upgrades,n)&&items.has(upgrades[n]))
  // 记录只取本人已确认卡。猜测、候选、同名换编号与已移除条目不能形成进度。
  function evidence(data,s){
    const pool=new Set(s.cardPool||Object.keys(data.rarities))
    for(const n of s.unratedCards||[])pool.delete(n)
    const pending=new Set((s.rounds||[]).filter(r=>r.inferred).map(r=>r.name))
    const picked=(s.picked||[]).filter(n=>pool.has(n)&&Object.hasOwn(data.rarities,n))
    return {pool,confirmed:new Set(picked.filter(n=>!pending.has(n))),pending:new Set(picked.filter(n=>pending.has(n))),
      items:new Set(s.observation?.fresh===false?[]:s.items||[]),offers:new Set(s.candidates||[])}
  }
  function evaluate(source,s,e,book){
    // 只给展示和缓存有效条件，原始声明留在 book 中供复制和编辑。
    const r=effective(source)
    const {confirmed,pending,items,offers,pool}=e
    const groups=declared(r)
    const required=groups.flat(),matches=[...required,...r.side]
    const held=[...new Set(matches)].filter(n=>confirmed.has(n)),hits=required.filter(n=>confirmed.has(n))
    const inferred=[...new Set(matches)].filter(n=>pending.has(n)),offered=allCards(r).filter(n=>pool.has(n)&&offers.has(n))
    const own=n=>via(items,book.upgrades||{},n)
    const owned=[...new Set(allItems(r))].filter(own)
    const observation=s.observation&&root.HexObservation
    const projection=observation?.project(s,r,book)
    const inputs=projection?.inputs||s.buildInputs?.[r.id]||{}
    const checks=[]
    const add=(kind,name,state,detail='',extra)=>checks.push({kind,name,state,detail,...extra})
    // 必需强化为空时不虚构入口。配置替代时核心只能有一个，组内任选。
    for(const group of groups){
      const hit=group.find(n=>confirmed.has(n))
      const uncertain=group.find(n=>pending.has(n))
      const available=group.some(n=>pool.has(n))
      add('card',group.join(' 或 '),hit?'met':uncertain||!available?'unknown':'missing',
        hit||uncertain&&'待确认 · '+uncertain||(!available?'本局词库不匹配':''))
    }
    for(const n of r.conflicts){
      if(confirmed.has(n))add('conflict',n,'conflict','与已选强化冲突')
      else if(pending.has(n))add('conflict',n,'unknown','冲突卡待确认')
    }
    for(const n of r.gear){
      const choices=[n,...(r.gearChoices?.find(g=>g.item===n)?.any||[])]
      const hit=choices.find(own)
      const uncertain=observation&&(!s.observation.fresh||!s.observation.itemsKnown)
      add('item',choices.join(' 或 '),hit?'met':uncertain?'unknown':'missing',
        hit?(items.has(hit)?hit:book.upgrades[hit]):uncertain?'装备读取不完整':'')
    }
    for(const [i,name] of r.need.entries()){
      const v=inputs['check'+i]
      add('check',name,v===true?'met':v===false?'missing':'unknown')
    }
    for(const c of r.conditions||[]){
      const v=inputs[c.key]
      const known=Number.isFinite(v)&&v>=0&&v<=(c.max??1e6)&&(!c.integer||Number.isInteger(v))
      const met=known&&(c.op==='atMost'?v<=c.target:v>=c.target)
      add('value',c.label+(c.op==='atMost'?' ≤ ':' ≥ ')+c.target,!known?'unknown':met?'met':'missing',
        known?'当前 '+v+(met?'':(c.op==='atMost'?'，超出 ':'，还差 ')+Number(Math.abs(c.target-v).toFixed(4))):'未填写或无效',{value:known?v:null})
    }
    const computed=root.HexCalculations?.run(r,book,inputs)||[]
    const metrics=projection?observation.explain(computed,projection):computed
    if(observation&&!s.observation.fresh)add('signal','等待对局恢复','unknown','当前只保留上次可核对的记录')
    const requiredMetrics=(r.calculators||[]).filter(c=>c.goal)
    for(const {goal} of metrics)if(goal)add('metric',goal.name,goal.state,goal.detail)
    if(checks.filter(c=>c.kind==='metric').length!==requiredMetrics.length)add('metric','必需试算','unknown','计算器暂不可用')
    const byState=Object.fromEntries(ranks.map(st=>[st,checks.filter(c=>c.state===st)]))
    const conflict=byState.conflict.map(c=>c.name+'冲突').join('、')
    const blocked=r.status==='invalid'||r.status==='review'
    const base=checks.filter(c=>['card','item','conflict'].includes(c.kind))
    const baseComplete=!blocked&&base.length>0&&base.every(c=>c.state==='met')
    const targets=checks.filter(c=>c.kind==='metric'||c.kind==='value')
    const unmet=targets.find(c=>c.state==='missing')
    const theoretical=!targets.length?'none':unmet?'missing':targets.some(c=>c.state==='unknown')?'unknown':'met'
    const complete=!!checks.length&&!blocked&&byState.met.length===checks.length
    const absent=base.find(c=>c.state==='missing')
    const status=blocked?labels[r.status]:observation&&!s.observation.fresh?'读取中断':conflict?'条件冲突':complete?(theoretical==='met'?'理论达标':'条件已满足'):
      byState.unknown.some(c=>c.kind==='card')?'核心待核对':absent?'缺 '+absent.name:
      unmet?(unmet.name==='双向返还'?unmet.detail:unmet.name+' 未达标'):theoretical==='unknown'?'数值待核对':
      byState.missing.length?'缺 '+byState.missing[0].name:byState.unknown.length?'待核 '+byState.unknown.length+' 项':'仅供参考'
    const summary=checks.length?['met','missing','unknown','conflict'].filter(st=>byState[st].length)
      .map(st=>states[st]+' '+byState[st].length).join(' · '):'没有硬性要求'
    const available=groups.every(g=>g.some(n=>pool.has(n)))
    const eligible=!blocked&&!conflict&&available
    const hasCore=groups.length>0&&groups.every(g=>g.some(n=>confirmed.has(n)))
    const canAuto=eligible&&hasCore&&!byState.unknown.some(c=>c.kind==='conflict')&&['verified','theory'].includes(r.status)
    return {...r,id:idOf(r),uid:r.id,flow:true,evidence:r.status,icon:r.icon||'prism',tip:r.summary,
      status,summary,checks,byState,eligible,available,canAuto,baseComplete,theoretical,complete,metrics,conflict,held,hits,owned,offered,inferred,
      ...(projection?{read:projection.read,overrides:projection.override,expired:projection.expired}:{})}
  }

  // 编号只看该英雄的锁定资料顺序。不能随装备、偏好、冲突过滤或候选排序变化。
  // 名称只用于显示，交接仍核对原 ID、版本和修订。旧局也从当时的构筑表重建。
  function displayNames(book){
    const counts=new Map(),rows=[]
    for(const r of book?.builds||[]){
      if(r.status==='invalid'||r.status==='review'||r.hero!==book.hero||typeof r.name!=='string')continue
      const key=r.name.normalize('NFKC').replace(/\s+/g,'').toLowerCase()
      counts.set(key,(counts.get(key)||0)+1)
      rows.push({r,key})
    }
    const names=new Map()
    for(const custom of [false,true]){
      const shared=rows.filter(({r,key})=>(r.status==='custom')===custom&&counts.get(key)>1)
      shared.forEach(({r},i)=>{
        const tag=(custom?'个人':'内置')+(shared.length>1?i+1:'')
        const item=r.gear?.[0],cue=item||r.core?.[0]||r.name
        names.set(r.id,{displayName:tag+' · '+r.name,shortName:tag+'·'+cue})
      })
    }
    return names
  }
  function combine(data,s,legacy,book,prefs={}){
    if(legacy.reason||!book||s.hero!==book.hero||book.patch!==data.version)return legacy
    const e=evidence(data,s)
    const rows=book.builds.filter(r=>r.hero===s.hero&&r.status!=='invalid'&&r.status!=='review')
      .map(r=>evaluate(r,s,e,book)).filter(r=>r.available)
    const replaced=new Set(book.builds.map(r=>r.legacyId).filter(Boolean))
    const old=legacy.rows.filter(r=>!replaced.has(r.id))
    const stars=new Set(prefs.favorites||[]),names=displayNames(book)
    const priority=new Set(s.preferences?.priority||[]),excluded=new Set(s.preferences?.exclude||[])
    for(const r of rows){
      if(names.has(r.uid))Object.assign(r,names.get(r.uid))
      r.favorite=stars.has(r.uid)
      r.fit=!!(r.hits.length||r.owned.length||r.held.length)&&r.eligible
    }
    // 只作分组排序，不把匹配权重称为强度或成型百分比。候选不参与自动关注。
    const key=r=>[+r.eligible,+r.complete,+r.canAuto,r.hits.length,r.owned.length,r.held.length,+r.favorite,
      r.order.filter(n=>priority.has(n)).length-r.order.filter(n=>excluded.has(n)&&!r.owned.includes(n)).length,
      trust[r.evidence]||0,+r.tags.includes('当前热门'),+r.tags.includes('经典流派')]
    rows.sort((a,b)=>{
      const x=key(a),y=key(b)
      for(let i=0;i<x.length;i++)if(x[i]!==y[i])return y[i]-x[i]
      return 0
    })
    const auto=rows.find(r=>r.canAuto)||old.find(r=>r===legacy.auto)
    const all=rows.concat(old)
    const selected=all.find(r=>r.id===s.pathId)
    return {...legacy,rows:all,auto,active:selected||auto,manual:!!selected,confirmed:[...e.confirmed],
      version:book.version,book,focusedOnly:!!s.observation,unavailable:new Set(book.cards.map(c=>c.name).filter(n=>!e.pool.has(n))),selectionMissing:!!s.pathId&&!selected}
  }

  function card(view,name,legacyCard){
    if(view.reason)return null
    const r=view.active
    if(r?.flow&&view.manual&&view.book){
      if(r.ignored?.includes(name))return null
      const role=r.conflicts.includes(name)?'冲突':r.core.includes(name)?'核心':r.alt.includes(name)?'替代':
        r.anyOf?.some(g=>g.includes(name))?'任选':r.side.includes(name)?'搭配':''
      if(role&&view.book.cards?.some(c=>c.name===name)&&!view.unavailable?.has(name)){
        return {row:r,role,focus:true,conflict:role==='冲突'?'与关注流派冲突':r.conflict,cue:view.book.cards.find(c=>c.name===name)?.cue||''}
      }
    }
    // 新路线只在玩家主动关注后增加局内关系。既有历史评分与旧卡位切换保持原协议。
    const rows=view.rows.filter(r=>!r.flow)
    const fallback=legacyCard({...view,rows,active:r?.flow?undefined:r},name)
    // 全程跟局保留明确冲突，不把其他旧路线的推荐当成指定流派的建议。
    return view.focusedOnly&&view.manual&&r?.flow&&!fallback?.conflict?null:fallback
  }

  // 跟局中的快捷键、首次选择和改选共用本局锁定顺序。购买与候选只影响条件，不改变选项排序。
  function selectable(view){
    if(!view?.book||view.reason)return []
    const allowed=new Map(view.rows.filter(r=>r.flow&&r.eligible&&!r.conflict).map(r=>[r.uid,r]))
    return view.book.builds.map(b=>allowed.get(b.id)).filter(Boolean)
  }

  function query(builds,{hero='',text='',card='',item='',tag='',favorites=[]}={}){
    const needle=text.trim().normalize('NFKC').toLowerCase()
    const stars=new Set(favorites)
    return builds.filter(r=>(!hero||hero===r.hero)&&(!card||allCards(effective(r)).includes(card))&&(!item||allItems(r).includes(item))&&
      (!tag||(tag==='我的收藏'?stars.has(r.uid||r.id):tag==='本局适配'?r.fit:r.tags.includes(tag)))&&
      (!needle||[r.hero,r.name,...r.aliases,...allCards(effective(r)),...allItems(r)].some(n=>n.normalize('NFKC').toLowerCase().includes(needle))))
  }
  const api=Object.freeze({combine,evaluate,evidence,card,selectable,query,allCards,allItems,groupsOf,effective,labels,states,tags,idOf,displayNames,upgradeLinks,relatedKeys})
  root.HexBuildMatch=api
  if(typeof module!=='undefined')module.exports=api
})(globalThis)
