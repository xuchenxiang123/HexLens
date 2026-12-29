'use strict'
// 局外编辑建议。只读当前英雄的有效偏好及已经校验的版本包，不接收存储句柄。
;((root)=>{
  const intent=typeof module==='undefined'?root.HexAgentIntent:require('./agent-intent.js')
  const match=typeof module==='undefined'?root.HexBuildMatch:require('./build-match.js')
  const styleNames={均衡:'balanced',生存:'defense',输出:'damage'}
  function suggest(text,hero,current){
    const {Match,Engine}=root
    const h=Match.getHero(hero)
    if(!h)throw Error('请先选择英雄。')
    const before=Engine.preferences(current),next=Engine.preferences(before)
    const pool=new Set([...h.items.map(i=>i.name),...Match.items])
    const unknown=[]
    for(const part of intent.plain(text).split(/[，,。；;\r\n]+/).map(s=>s.trim()).filter(Boolean)){
      const style=part.match(/^(?:偏好|偏向|风格[:：]?)?(均衡|生存|输出)$/)
      if(style){next.style=styleNames[style[1]];continue}
      if(['开启对策','关闭对策'].includes(part)){next.counters=part==='开启对策';continue}
      if(part==='清空本英雄'){next.priority=[];next.exclude=[];continue}
      const edit=part.match(/^(优先|排除|移除偏好)[\s:：]*(.+)$/)
      if(!edit){unknown.push(part);continue}
      for(const requested of edit[2].split('、').map(s=>s.trim())){
        if(!pool.has(requested)){unknown.push(requested);continue}
        const [name]=Engine.preferences({priority:[requested]}).priority
        // 与推荐设置的手动切换一致，同一件装备只在一组里。重复说“优先”不会取消。
        if(edit[1]==='优先'&&next.priority.includes(name)||edit[1]==='排除'&&next.exclude.includes(name))continue
        next.priority=next.priority.filter(n=>n!==name)
        next.exclude=next.exclude.filter(n=>n!==name)
        if(edit[1]==='优先')next.priority.push(name)
        if(edit[1]==='排除')next.exclude.push(name)
      }
    }
    const after=Engine.preferences(next)
    const changes=Object.keys(after).filter(k=>JSON.stringify(before[k])!==JSON.stringify(after[k]))
      .map(field=>({field,scope:['style','counters'].includes(field)?'global':'hero',before:before[field],after:after[field]}))
    return {heroId:h.id,before,after,changes,unknown}
  }

  function dependency(pack,key){
    const [kind,id,slot]=key.split(':'),b=pack.base
    if(kind==='hero'){
      const hero=b.heroes.find(h=>h.id===Number(id))
      return hero?.spells[slot]&&[hero.name,hero.spells[slot]]
    }
    if(kind==='card')return b.cards.find(c=>c.id===Number(id))
    if(kind==='item'){
      const item=b.items.find(i=>i.id===Number(id))
      return item&&[item,b.upgrades[item.name]??null]
    }
    if(kind==='calc')return [pack.rulesVersion,b.parameters[id]??null]
  }
  function same(a,b){
    if(a===b)return true
    if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false
    const keys=Object.keys(a)
    return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]))
  }
  function review(row,from,to){
    if(row.status!=='custom'||!Array.isArray(row.dependencies)||row.patch!==from.patch)
      throw Error('请使用与原版本一致的已校验个人行。')
    const reasons=[]
    for(const field of ['mode','season','patch','rulesVersion']){
      if(from[field]!==to[field])reasons.push({key:field,reason:'版本或适用范围变化'})
    }
    // 只在本次比较中展开两端的升级成品。保留原行依赖，按真正发生变化的机制键提示。
    const links=match.upgradeLinks(from.base,to.base)
    for(const key of match.relatedKeys(row.dependencies,links)){
      const a=dependency(from,key),b=dependency(to,key)
      if(!a||!b)reasons.push({key,reason:'缺少对应资料'})
      else if(!same(a,b))reasons.push({key,reason:'引用内容或规则有变化'})
      const notes=pack=>pack.base.balance.filter(change=>change.key===key).map(change=>change.note)
      if(!same(notes(from),notes(to)))reasons.push({key,reason:'平衡说明有变化'})
    }
    return {uid:row.id,revision:row.revision,from:from.version,to:to.version,reasons,
      suggestion:reasons.length?'建议核对列出的变化，保留旧记录与本局快照。':'已比较的依赖未发现变化，实战效果仍需另验。'}
  }
  const api=Object.freeze({suggest,review})
  root.HexAgentPersonal=api
  if(typeof module!=='undefined')module.exports=api
})(globalThis)
