'use strict'
// 只把宿主给出的本局指定行和可靠事实转成已有 idle 栏的一行。授权、时效及显示优先级归宿主。
;((root)=>{
  const common=typeof module!=='undefined'&&module.exports
  const match=common?require('./build-match.js'):null
  const list=v=>Array.isArray(v)?v:[]
  const text=v=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u2028-\u202e\u2066-\u2069]/g,' ').trim():''
  const names=v=>list(v).map(text).filter(Boolean)
  // 520 像素还需保留标签、分隔线和内边距。按 16 像素正文预留，兼顾 IPC 的 80 单元上限。
  const advance=c=>c===' '?0.35:/[\p{M}\u200d]/u.test(c)?0:1
  const fits=s=>s.length<=80&&Array.from(s).reduce((width,c)=>width+advance(c),0)<=26.5
  const segments=new Intl.Segmenter('zh-CN',{granularity:'grapheme'})

  function opening({row,hero,showName,showManual}){
    const name=text(row.displayName)||text(row.name),show=text(showName)
    const tail=show?' · '+(showManual===true?'城邦修正 ':'城邦 ')+show:''
    const prefix=text(hero)+' · '
    const line=title=>prefix+title+tail
    if(!text(hero))return null
    if(fits(line(name)))return {tag:'开场',status:line(name)}
    // 个人名称常在末尾区分方案。仅缩写名称，保留首尾、完整英雄与城邦，避免切断组合字符。
    const parts=Array.from(segments.segment(name),p=>p.segment)
    for(let keep=Math.min(2,parts.length-2);keep>=0;keep--){
      const end=keep?parts.slice(-keep).join(''):''
      for(let n=Math.min(80,parts.length-keep-1);n>0;n--){
        const status=line(parts.slice(0,n).join('').trimEnd()+'…'+end)
        if(fits(status))return {tag:'开场',status}
      }
    }
    // 一个组合字就可能超过剩余宽度。仍要交代本局英雄与城邦，不能因此撤掉整行。
    const fallback=line(row.evidence==='custom'?'个人流派':'已选流派')
    return fits(fallback)?{tag:'开场',status:fallback}:null
  }

  function equipment(row){
    const source=match||root.HexBuildMatch
    const gear=names(row.gear)
    const gearChoices=list(row.gearChoices).filter(g=>gear.includes(g?.item)&&Array.isArray(g.any))
    const relevant=new Set(source.allItems({gear,gearChoices,swap:names(row.swap),order:names(row.order)}))
    // 单次移除升级件时，当前槽位已无原件。只查本局绑定的升级关系，不借用安装目录里的新库。
    for(const name of [...relevant]){
      const upgraded=Object.hasOwn(row.upgrades||{},name)&&text(row.upgrades[name])
      if(upgraded)relevant.add(upgraded)
    }
    for(const c of list(row.checks)){
      if(c?.kind==='item'&&c.state==='met'&&text(c.detail))relevant.add(text(c.detail))
    }
    return relevant
  }

  function summary(groups){
    const full=groups.map(([label,values])=>label+' '+values.join('、'))
    const all=full.join(' · ')
    if(fits(all))return all
    // 先为每种变化保留数量，再按升级、增减的顺序补回完整名称。不能截断箭头或漏掉移除。
    const short=groups.map(([label,values])=>label+values.length+'件')
    for(const [i,[label,values]] of groups.entries()){
      const choices=[full[i]]
      if(values.length>1)choices.push(label+' '+values[0]+'等'+values.length+'件')
      for(const choice of choices){
        const next=short.slice()
        next[i]=choice
        if(fits(next.join('　'))){short[i]=choice;break}
      }
    }
    return short.join('　')
  }

  function gear({row,items,itemsKnown,change,showGear}){
    if(showGear!==true||itemsKnown!==true||!change||!Array.isArray(items)||items.some(n=>!text(n)))return null
    const current=new Set(names(items)),relevant=equipment(row)
    const paired=new Set(),upgraded=[]
    // 观察层已按相邻两次完整读数配对。这里只核对当前方向，绝不把任意一增一减拼成升级。
    for(const pair of list(change.upgraded)){
      if(!Array.isArray(pair)||pair.length!==2)continue
      const [from,to]=pair.map(text)
      if(!from||!to||current.has(from)||!current.has(to)||paired.has(from)||paired.has(to))continue
      if(!relevant.has(from)&&!relevant.has(to))continue
      paired.add(from)
      paired.add(to)
      upgraded.push(from+'→'+to)
    }
    const direct=(values,held)=>[...new Set(names(values))].filter(n=>!paired.has(n)&&relevant.has(n)&&current.has(n)===held)
    const groups=[['升级',upgraded],['新增',direct(change.added,true)],['移除',direct(change.removed,false)]]
      .filter(([,values])=>values.length)
    return groups.length?{tag:'装备',status:summary(groups)}:null
  }

  function brief(input){
    const {kind,row,hero,mode='smart'}=input||{}
    if(!['smart','always'].includes(mode)||!text(row?.name)||row.flow===false||row.available===false||
      ['invalid','review'].includes(row.evidence)||list(row.checks).some(c=>c?.kind==='signal'))return null
    if(text(hero)&&text(row.hero)&&text(hero)!==text(row.hero))return null
    return kind==='opening'?opening(input):kind==='gear'?gear(input):null
  }
  const api=Object.freeze({brief})
  root.HexExperienceSignal=api
  if(common)module.exports=api
})(globalThis)
