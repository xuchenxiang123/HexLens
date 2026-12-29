'use strict'
// 局外图鉴二次筛选。范围、证据等级、收藏与排列都由调用方决定。
;((root)=>{
  const match=typeof module==='undefined'?root.HexBuildMatch:require('./build-match.js')
  const list=a=>Array.isArray(a)?a:[]
  const norm=s=>typeof s==='string'?s.normalize('NFKC').toLowerCase().replace(/[\s,、]+/gu,' ').trim():''

  function terms(base,words){
    const primary=new Map(),aliases=new Map()
    function add(index,value,hero){
      const word=norm(value)
      if(word)index.set(word,index.has(word)&&index.get(word)!==hero?null:hero)
    }
    // 在整个词表里消歧，不能因为当前筛选只剩一位英雄就把重名简称算作唯一命中。
    for(const h of base.heroes){
      if(!norm(h?.name))continue
      for(const name of [h.name,h.title,h.en])add(primary,name,h.name)
      if(Number.isSafeInteger(h.id))add(primary,String(h.id),h.name)
      for(const name of list(h.aliases))add(aliases,name,h.name)
    }
    const cards=new Set(list(base.cards).map(c=>norm(c?.name)))
    const items=new Set(list(base.items).map(i=>norm(i?.name)))
    const result=[]
    for(let i=0;i<words.length;){
      // 优先识别词表中完整的多段名称，例如“鼓声暴起 低音轰鸣”，不能由两个字段各补一半。
      let end=words.length,word
      while(end>i){
        word=words.slice(i,end).join(' ')
        if(end===i+1||primary.has(word)||aliases.has(word)||cards.has(word)||items.has(word))break
        end--
      }
      const hero=primary.has(word)?primary.get(word):aliases.get(word)
      if(hero===null)return []
      result.push({word,hero,card:cards.has(word),item:items.has(word),at:i})
      i=end
    }
    return result
  }

  // “平 A 提莫”“交替攒 S 转大”中的单字母同时是其他英雄的简称。
  // 只豁免完整玩法名内部的那一次出现，额外输入的同一个简称仍须符合英雄。
  function insideTitle(titles,words,at){
    return titles.some(title=>{
      const parts=title.split(' ')
      return parts.length>1&&parts.some((p,j)=>p===words[at]&&parts.every((v,k)=>v===words[at-j+k]))
    })
  }

  function filter(pack,rows,text=''){
    // 对齐个人名称的零宽空格和双向控制符限制，保留合法组合表情中的连接符。
    if(!Array.isArray(rows)||typeof text!=='string'||text.length>96||
      /[\p{Cc}\p{Cs}\u200b\u202a-\u202e\u2066-\u2069\ufeff]/u.test(text))return []
    if(!text.trim())return rows
    const query=norm(text)
    // NFKC 可把单个兼容字符展开为多个词，分词前也按图鉴输入框的上限约束。
    if(!query||query.length>96||!Array.isArray(pack?.base?.heroes))return []
    const words=query.split(' '),tokens=terms(pack.base,words)
    if(!tokens.length)return []
    const single=tokens.length===1
    return rows.filter(r=>{
      if(!r||typeof r!=='object')return false
      const titles=[r.name,...list(r.aliases)].map(norm)
      let cards,items
      return tokens.every(({word,hero,card,item,at})=>{
        if(hero){
          if(r.hero===hero)return true
          return !single&&/^[a-z]$/.test(word)&&insideTitle(titles,words,at)
        }
        if(!cards){
          // 只给主控规则传声明式字段。冲突卡、互刷目标舍弃的替代卡与个人笔记都不参与匹配。
          const effective=match.effective({core:list(r.core),alt:list(r.alt),anyOf:list(r.anyOf).filter(Array.isArray),
            side:list(r.side),conflicts:[],calculators:list(r.calculators).filter(Boolean)})
          cards=match.allCards(effective).map(norm)
          items=match.allItems({gear:list(r.gear),swap:list(r.swap),order:list(r.order),
            gearChoices:list(r.gearChoices).filter(g=>Array.isArray(g?.any))}).map(norm)
        }
        // 保留单词的字段内子串查询。组合中明确写出的卡和装备必须是该行的实际引用。
        if(!single&&(card||item))return card&&cards.includes(word)||item&&items.includes(word)
        return norm(r.hero).includes(word)||titles.some(t=>t.includes(word))||
          cards.some(c=>c.includes(word))||items.some(i=>i.includes(word))
      })
    })
  }
  const api=Object.freeze({filter})
  root.HexAgentSearch=api
  if(typeof module!=='undefined')module.exports=api
})(globalThis)
