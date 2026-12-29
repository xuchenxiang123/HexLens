'use strict'
// 局外试算只读结果。目标、轮次、选卡约定由调用方和模拟器提供，组件不重跑抽取或推算胜负。
;((root)=>{
  const names={silver:'白银',gold:'黄金',prismatic:'棱彩'}
  const known=n=>Number.isSafeInteger(n)&&n>=0
  const valid=p=>Number.isFinite(p)&&p>=0&&p<=1
  function displayValue(p){
    // 多组概率求和的浮点尾差可能越过端点几个机器精度，仅修正显示，不改原值或合法的极小概率。
    if(!Number.isFinite(p))return p
    if(p>1&&p<=1+8*Number.EPSILON)return 1
    if(p<0&&p>=-8*Number.EPSILON)return 0
    return p
  }
  function percent(value){
    const p=displayValue(value)
    if(p===null)return '不适用'
    if(!valid(p))return '待核对'
    // 两个端点有独立含义，小概率和接近必出的估计不能四舍五入为绝对结论。
    if(p>0&&p<.001)return '<0.1%'
    if(p<1&&p>.999)return '>99.9%'
    return (p*100).toFixed(1).replace(/\.0$/,'')+'%'
  }
  function draws(values){
    const parts=[]
    for(const [rarity,count] of Object.entries(values||{})){
      if(!Object.hasOwn(names,rarity)||!known(count))return '待核对'
      if(count)parts.push(names[rarity]+' × '+count)
    }
    return parts.join('、')||(Object.keys(values||{}).length?'无新增':'待核对')
  }
  function model(result){
    const f=result?.first
    if(!f||![3,4].includes(result.columns)||!Object.hasOwn(names,f.rarity)||
      !Array.isArray(result.steps)||!result.steps.length||!Array.isArray(result.perGroup)||!result.perGroup.length||
      ![f.observed,f.remaining,f.targets,result.sizes?.[f.rarity]].every(known))return null
    const {columns,steps,perGroup}=result
    const initial=names[f.rarity]+'池 '+result.sizes[f.rarity]+' 张 · 其中目标 '+f.targets+' 张'
    const observed=f.observed>0
    const condition=observed?'已见 '+f.observed+' 张未中':'假设首排未中'
    const firstDraws=steps[0]?.draws||{}
    const extra=Object.entries(firstDraws).some(([key,count])=>key!==f.rarity&&count>0)
    const noRefresh=!extra&&firstDraws[f.rarity]===(observed?0:columns)
    const up=f.upgrade
    const upgrade=extra&&f.afterMiss!==null&&up&&Object.hasOwn(names,up.rarity)&&known(up.size)&&
      known(up.targets)&&up.targets<=up.size?'单刷升阶从'+names[up.rarity]+'池 '+up.size+' 张中抽 1 张，目标 '+up.targets+' 张。整排仍按原品质。':''
    return {
      title:columns+' 列 · '+steps.length+' 轮 · '+perGroup.length+' 组',
      basis:observed?condition+'，从剩余候选起算':'从首排起算',
      any:percent(result.any),complete:percent(result.complete),
      initial,row:percent(f.row),firstLabel:observed?'首排命中基准 · 未扣除已见卡':'首排至少看到一张目标',
      condition:f.afterMiss===null?'首排必有目标，落空条件不成立':condition+' · '+names[f.rarity]+'余池 '+f.remaining+' 张',
      refresh:[[extra?'单刷一格 · 升阶':'单刷一格',percent(f.single)],['整排重抽',percent(f.fullRow)],
        [noRefresh?'未设续刷':'按设定续刷',percent(f.afterMiss)]],
      explanation:upgrade+(f.afterMiss===null?'':f.fullRow===null?'余池不足一整排，无法估算整排重抽。':
        noRefresh?'本轮未设续刷。单刷与整排只用于比较。':'单刷与整排分别比较，续刷按本轮的全部设置计算。'),
      steps:steps.map((r,i)=>[String(i+1),draws(r?.draws),percent(r?.any),percent(r?.complete)]),
      groups:perGroup.map(displayValue).map((v,i)=>({label:'第 '+(i+1)+' 组',value:valid(v)?v:null,text:percent(v)})),
      assumptions:typeof result.assumptions==='string'?result.assumptions:'缺少模型假设，请核对计算版本。'
    }
  }
  function render(target,result){
    const doc=target.ownerDocument
    const prior=target.querySelector('.xpOdds details')
    const restore=prior?.contains(doc.activeElement)
    const panel=doc.createElement('section')
    panel.className='xpOdds'
    panel.setAttribute('aria-label','强化目标试算结果')
    function add(parent,tag,text,css){
      const el=doc.createElement(tag)
      if(css)el.className=css
      if(text!==undefined)el.textContent=text
      parent.append(el)
      return el
    }
    const m=model(result)
    if(!m){
      add(panel,'p','暂无试算结果，请核对目标和轮次。','xpOddsEmpty').setAttribute('role','status')
      target.replaceChildren(panel)
      if(restore){panel.tabIndex=-1;panel.focus()}
      return panel
    }
    const head=add(panel,'header')
    add(head,'b','累计结果')
    add(head,'span',m.title)
    add(head,'p',m.basis)
    function values(parent,rows,css){
      const dl=add(parent,'dl',undefined,css)
      for(const [label,value] of rows){
        const cell=add(dl,'div')
        add(cell,'dt',label)
        add(cell,'dd',value)
      }
      return dl
    }
    const summary=values(panel,[['至少新获一组',m.any],['全部集齐 · 含已持有',m.complete]],'xpOddsSummary')
    summary.setAttribute('role','status')
    add(panel,'p','每轮最多取一组。仅估算强化，不预测装备、实战表现或胜负。','xpOddsNote')
    const first=add(panel,'section')
    add(first,'h3',m.firstLabel)
    const row=add(first,'div',undefined,'xpOddsRow')
    add(row,'span',m.initial)
    add(row,'strong',m.row)
    add(first,'p',m.condition,'xpOddsCondition')
    values(first,m.refresh,'xpOddsRefresh')
    if(m.explanation)add(first,'p',m.explanation,'xpOddsNote')
    const rounds=add(panel,'section')
    add(rounds,'h3','逐轮累计')
    const table=add(rounds,'table')
    table.setAttribute('aria-label','各轮新增候选格数与累计概率')
    const top=add(add(table,'thead'),'tr')
    for(const title of ['轮','新增候选','至少新获一组','全部集齐'])add(top,'th',title).scope='col'
    const body=add(table,'tbody')
    for(const [index,...cells] of m.steps){
      const tr=add(body,'tr')
      add(tr,'th',index).scope='row'
      for(const cell of cells)add(tr,'td',cell)
    }
    const groups=add(panel,'section')
    add(groups,'h3','各组最终持有概率')
    add(groups,'p','按输入顺序，含已持有。同轮命中多组时，优先取靠前的未完成组。','xpOddsNote')
    for(const g of m.groups){
      const line=add(groups,'div',undefined,'xpOddsGroup')
      add(line,'span',g.label)
      // 读屏使用相邻文本，避免进度条把极小值读成 0。
      const meter=add(line,g.value===null?'span':'meter')
      meter.setAttribute('aria-hidden','true')
      if(g.value!==null)meter.value=g.value
      add(line,'strong',g.text)
    }
    const details=add(panel,'details')
    const control=add(details,'summary','计算假设与限制')
    add(details,'p',m.assumptions)
    details.open=!!prior?.open
    target.replaceChildren(panel)
    if(restore)control.focus()
    return panel
  }
  const api=Object.freeze({render,model,percent})
  root.HexExperienceOdds=api
  if(typeof module!=='undefined')module.exports=api
})(globalThis)
