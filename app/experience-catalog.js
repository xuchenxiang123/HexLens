'use strict'
// 输入是主窗已经筛选和分页的库原始行。这里不查询本局、不改变排序，也不写收藏。
;((root)=>{
  const node=typeof module!=='undefined'
  const match=node?require('./build-match.js'):null
  const bands={all:'全体',high:'前 5%',mid:'中分',low:'娱乐'}
  const text=s=>typeof s==='string'?s.trim():''
  const list=a=>Array.isArray(a)?a:[]
  const count=n=>Number.isSafeInteger(n)&&n>=0
  const format=n=>n.toLocaleString('zh-CN')
  function sample(r){
    // 个人行不能沿用复制来源的样本身份。参考说明与出装样本均不推导玩法强度。
    if(r.status==='custom')return {title:'个人记录',note:'请自行核对来源和适用补丁。'}
    const s=r.sample
    const matched=count(s?.games)&&s.games>0&&typeof s.ordered==='boolean'
    const title=matched?'三件套'+(s.ordered?'同序':'不分顺序')+' · '+format(s.games)+' 人次':'缺少三件套样本'
    const note=text(r.popularity)||'整套玩法热度未知。'
    // 样本按 order 的前三件核对，不能拿必需装备或备件代替样本内的实际出装。
    const items=list(r.order).slice(0,3).map(text).filter(Boolean)
    const band=matched&&Object.hasOwn(bands,s.band)?bands[s.band]:'分段待核对'
    const order=matched&&items.length===3?band+'样本 · '+items.join(s.ordered?' → ':'、'):''
    return {title,note,order}
  }
  function gear(r){
    return list(r.gear).map(name=>{
      const options=list(r.gearChoices).find(g=>g?.item===name)
      const names=[name,...list(options?.any)].map(text).filter(Boolean)
      return names.length>1?'（'+names.join(' 或 ')+'）':names.join('')
    }).filter(Boolean).join('、')
  }
  function model({rows,total,favorites,activeId,hero}={}){
    const stars=new Set(list(favorites))
    const labels=(match||root.HexBuildMatch)?.labels||{}
    return {total:count(total)?total:null,rows:list(rows).map(row=>{
      const r=row||{},id=text(r.id),sameHero=!!hero&&hero===r.hero
      const known=Object.hasOwn(labels,r.status)
      const readOnly=!known||r.status==='invalid'||r.status==='review'
      return {id,hero:text(r.hero)||'英雄待核对',name:text(r.name)||'未命名流派',summary:text(r.summary),
        gear:gear(r),sample:sample(r),evidence:known?labels[r.status]:'证据待核对',readOnly,
        current:!!id&&id===activeId&&!readOnly&&(!hero||sameHero),sameHero,favorite:!!id&&stars.has(id)}
    })}
  }
  function render(target,input){
    const doc=target.ownerDocument
    const current=doc.activeElement
    const before=target.contains(current)?current.closest('button,summary'):null
    const previous=before?.closest('.xpCatalogEntry')
    const position=previous?Array.from(previous.parentElement.children).indexOf(previous):-1
    const opened=new Set(Array.from(target.querySelectorAll('.xpCatalogEntry details[open]'),el=>el.parentElement.dataset.uid))
    const {total,rows}=model(input)
    const panel=doc.createElement('section')
    panel.className='xpCatalog'
    panel.setAttribute('aria-label','流派查询结果')
    function add(parent,tag,content,css){
      const el=doc.createElement(tag)
      if(css)el.className=css
      if(content!==undefined)el.textContent=content
      parent.append(el)
      return el
    }
    const head=add(panel,'div',undefined,'xpCatalogHead')
    const count=total===null?'本页 '+rows.length+' 条':'共 '+format(total)+' 条'
    add(head,'strong',count).setAttribute('role','status')
    if(rows.length){
      add(head,'span','单卡看持有，三件套看出装，社区案例仅供参考。')
    }else{
      add(panel,'p',total?'本页没有流派，请返回上一页。':'暂无匹配流派，试试其他英雄、装备或筛选条件。','xpCatalogEmpty')
    }
    const entries=add(panel,'div')
    for(const row of rows){
      const el=add(entries,'article',undefined,'xpCatalogEntry')
      el.dataset.uid=row.id
      const title=add(el,'h3')
      add(title,'span',row.hero)
      add(title,'strong',row.name)
      const meta=add(el,'div',undefined,'xpCatalogMeta')
      if(row.current){
        el.classList.add('xpCatalogActive')
        add(meta,'b','本局关注')
      }else if(row.sameHero)add(meta,'b','本局英雄')
      add(meta,'span',row.evidence+(row.readOnly?' · 仅查阅':''),row.readOnly?'xpCatalogReview':'')
      if(row.summary)add(el,'p',row.summary)
      if(row.gear){
        const line=add(el,'div',undefined,'xpCatalogGear')
        add(line,'span','必需装备')
        add(line,'div',row.gear)
      }
      const details=add(el,'details')
      add(details,'summary',row.sample.title).setAttribute('aria-label',row.sample.title+'，查看依据，'+row.hero+' '+row.name)
      if(row.sample.order)add(details,'p',row.sample.order,'xpCatalogOrder')
      add(details,'p',row.sample.note)
      details.open=opened.has(row.id)
      if(!row.id)continue
      const actions=add(el,'div',undefined,'xpCatalogActions')
      function button(action,label,accessible=label){
        const btn=add(actions,'button',label)
        btn.type='button'
        btn.dataset.a=action
        btn.dataset.v=row.id
        btn.setAttribute('aria-label',accessible+'，'+row.hero+' '+row.name)
        return btn
      }
      // 查阅与复制为草稿均不代表关注。仅由主窗决定是否允许在已核对的详情中关注。
      button('buildSee',row.readOnly?'查看资料':'查看详情')
      button('buildStarRaw',row.favorite?'已收藏':'收藏','收藏').setAttribute('aria-pressed',String(row.favorite))
      button('buildCloneRaw','复制为草稿')
    }
    target.replaceChildren(panel)
    // 只在原焦点确实位于本列表时恢复。取消收藏移除了当前行时，转到邻行同一操作。
    if(previous&&position>=0){
      const same=Array.from(entries.children).find(el=>el.dataset.uid===previous.dataset.uid)
      const entry=same||entries.children[Math.min(position,rows.length-1)]
      const next=entry&&Array.from(entry.querySelectorAll('button,summary')).find(el=>el.dataset.a===before.dataset.a)
      if(!next)head.tabIndex=-1
      const control=next||head
      control.focus()
    }
    return panel
  }
  const api=Object.freeze({render,model})
  root.HexExperienceCatalog=api
  if(node)module.exports=api
})(globalThis)
