'use strict'
// 主窗、预选、HUD、历史快照使用同一接口。旧记录无版本快照时沿用旧解释。
;((root)=>{
  const match=root.HexBuildMatch
  function slice(pack,hero,custom=[]){
    const h=pack.base.heroes.find(h=>h.name===hero)
    if(!h)return null
    const builds=pack.builds.concat(custom).filter(r=>r.heroId===h.id&&r.hero===hero&&r.patch===pack.patch)
    const cards=new Set(builds.flatMap(match.allCards))
    const items=new Set(builds.flatMap(match.allItems))
    const {version,patch,baseVersion,rulesVersion,updated,season}=pack
    return {version,patch,baseVersion,rulesVersion,updated,season,hero,heroId:h.id,spells:h.spells,
      cards:pack.base.cards.filter(c=>cards.has(c.name)),items:pack.base.items.filter(i=>items.has(i.name)),
      upgrades:pack.base.upgrades,parameters:pack.base.parameters,sources:pack.sources,builds}
  }
  function create(legacy,initial){
    let pack=initial,custom=[],preferences={},cached=new Map()
    const current=hero=>{
      if(!cached.has(hero))cached.set(hero,slice(pack,hero,custom))
      return cached.get(hero)
    }
    const use=(next,list=custom)=>{
      pack=next;custom=list;cached=new Map()
    }
    const pin=s=>{
      if(!s.hero||s.legacyBuilds)return
      // 一个对局只在首次绑定和换英雄时取库。换版本时不遍历或改写正在使用的对象。
      if(s.buildBook?.hero===s.hero)return
      delete s.buildInputs
      delete s.inputBasis
      delete s.expiredInputs
      const book=current(s.hero)
      if(book)s.buildBook=book
      else delete s.buildBook
    }
    function evaluate(data,s){
      const old=legacy.evaluate(data,s)
      if(!s.hero||s.legacyBuilds||old.reason)return old
      const book=s.buildBook||current(s.hero)
      return match.combine(data,s,old,book,preferences)
    }
    const paths=Object.freeze({...legacy,evaluate,card:(v,n)=>match.card(v,n,legacy.card)})
    return {paths,pin,use,current,pack:()=>pack,custom:()=>custom,prefer:p=>{preferences=p}}
  }
  const api=Object.freeze({create,slice})
  root.HexBuildRuntime=api
  if(typeof module!=='undefined')module.exports=api
})(globalThis)
