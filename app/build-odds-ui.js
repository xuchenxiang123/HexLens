'use strict'
// 抽卡仅是局外等权模型。用户明确列明品质和剩余刷新，不取胜率、持有率或未经确认的卡作权重。
;((root)=>{
  const rarities=[['silver','白银'],['gold','黄金'],['prismatic','棱彩']]
  // 复盘沿用该局锁定目标。只有原始卡位才可还原“看见过”，不从评级顺序、点击或已持有推回候选。
  function history(s,paths,pack){
    const row=paths?.active,book=paths?.book
    if(!s?.observation?.ended||!s.observation.fresh||!s.buildBook||s.legacyBuilds||!paths?.manual||
       paths.confirm||paths.reason||!row?.flow||!row.eligible||!book||book.hero!==s.hero||
       book.version!==s.buildBook.version||book.patch!==pack.patch||book.patch!==root.HEX_DATA.version)return null
    const B=root.HexBuildMatch,groups=B.groupsOf(row)
    if(!groups.length)return null
    const targets=new Set(groups.flat()),{cards,shows}=pack.base
    const facts=B.evidence(root.HEX_DATA,s)
    const owned=[...facts.confirmed],pending=[...facts.pending]
    const seen=[]
    let recorded=0
    for(const [i,r] of s.rounds.entries()){
      const slots=r.candidates
      if(!Array.isArray(slots)||![3,4].includes(slots.length)||new Set(slots).size!==slots.length||
         slots.some(n=>!facts.pool.has(n)||!Object.hasOwn(root.HEX_DATA.rarities,n)))continue
      recorded++
      slots.forEach((name,j)=>{
        if(targets.has(name))seen.push({record:i+1,slot:j+1,name})
      })
    }
    const show=shows.find(v=>v.id===s.showId)
    const rows=root.HexBuildProbability.oneRow({cards,groups,owned,show:show?.id,shows})
    return {owned,pending,seen,recorded,rows,version:pack.version,source:book.version,show:show?.name,
      manual:s.showManual===true,columns:show?.columns||3,interrupted:s.observation.interrupted===true}
  }
  function review({get,pack,esc}){
    const {s,paths}=get(),m=history(s,paths,pack())
    if(!m)return ''
    const {owned,pending,seen,recorded,rows}=m
    const mark=seen.map(e=>'记录 '+e.record+' · 第 '+e.slot+' 格 '+e.name).join('，')
    const line=(label,content)=>'<p><b>'+label+'</b>'+esc(content)+'</p>'
    const rule=m.show?(m.manual?'手动修正 · ':'')+m.show+' · '+m.columns+' 列':'演出未知，假设普通三列'
    const facts=line('已确认',owned.join('、')||'暂无确认记录')+
      (pending.length?line('推断待核',pending.join('、')+'（未计入持有）'):'')+
      line('原始候选',mark||(recorded?'有记录的完整牌面中未见目标':'没有可核对的完整卡位'))+
      '<small>只列有原始卡位的目标，记录序号不代表实际轮次。'+(m.interrupted?'结束前读取中断。':'')+'</small>'
    const odds=rows.length?'<h4>假设再看一排，能看到任一未满足目标吗？</h4>'+
      '<p>'+esc(rule)+' · 不刷新</p>'+
      rows.map(r=>'<div class="blOddsByRarity"><span><b>'+rarities.find(([key])=>key===r.rarity)[1]+
        '</b>'+r.size+' 张中有 '+r.targets.length+' 张目标</span><strong>'+root.HexExperienceOdds.percent(r.chance)+
        '</strong><small>'+esc(r.targets.join('、'))+'</small></div>').join('')+
      '<small>各品质单独假设，同品质等权、不放回。只扣已确认持有，按推断卡未持有计算。未计英雄限制、实际权重或保底。不能相加，也不代表整套成型率。</small>':
      '<p class="blLine">必需强化已全部确认。装备与技能条件另看本局记录。</p>'
    return '<details class="blFold blReviewOdds"><summary>强化回看 · '+(rows.length?'局外试算':'已确认集齐')+
      '</summary>'+facts+odds+'<small>记录库 '+esc(String(m.source))+(rows.length?' · 静态池 '+esc(String(m.version)):'')+'</small></details>'
  }
  function create(ui){
    const {$,esc,note,block,get,pack,B,raw,row,wrap,join,split,tools,small,field,select,input,area,check}=ui
    function open(origin,useCurrent=false){
      const {paths,s}=get()
      const {base,version}=pack()
      const groups=origin?B.groupsOf(origin):[]
      const held=useCurrent?(paths.confirmed||[]).filter(n=>base.cards.some(c=>c.name===n)):[]
      const selected=useCurrent&&base.shows.some(v=>v.id===s.showId)?s.showId:''
      const source=useCurrent?'记录库 '+paths.version+' · 已带入 '+held.length+' 张确认卡':'空白对局'
      const quality=name=>base.cards.find(c=>c.name===name)?.rarity
      const count=Math.min(4,Math.max(1,groups.filter(g=>!g.some(n=>held.includes(n))).length))
      const left=groups.filter(g=>!g.some(n=>held.includes(n)))
      const rounds=Array.from({length:5},(_,i)=>{
        const group=left[i]||groups[i]||groups[0]
        const rarity=quality(group?.[0])||'gold'
        const numeric='type="number" min="0" step="1" max="'
        return '<section id="blRound'+i+'"><div class="blRound"><b>'+(i+1)+'</b>'+
          field('品质',select('blRarity'+i,rarities,rarity))+
          field('单刷格数',input('blRefresh'+i,0,'',numeric+'100"'))+
          field('整排次数',input('blRedraw'+i,0,'',numeric+'30"'))+'</div>'+
          '<div id="blUpBox'+i+'">'+check('blUpgrade'+i,'本轮首次单刷确定升阶')+'</div></section>'
      }).join('')
      const names=base.cards.map(c=>[c.name,c.name+' · '+rarities.find(([k])=>k===c.rarity)[1]])
      const target=groups.map(g=>g.join('、')).join('\n')
      wrap('抽卡试算','<div class="blLine">'+esc(join(origin?.displayName||origin?.name||'自选目标',source,'静态池 '+version))+'</div>'+
        note('同品质等权，单轮不放回，每轮最多拿一张。仅估算强化，不估计实际成型率。')+
        note('轮数、品质与刷新是可调整的假设。推断和曾见候选不会自动计作持有或排除。')+
        '<div id="blOddsInput">'+field('每行一组，组内用顿号分隔，按行依次优先',area('blGroups',target,'大法师\n灵巧、双刀流','maxlength="4096"'))+
        '<div class="blTools blAddCard">'+select('blCard',[['','选择强化…'],...names],'')+small('buildAddGroup','新增组')+small('buildAddAlt','组内替代')+'</div>'+
        '<div class="blGrid">'+field('演出',select('blShow',[['','假设普通三列'],...base.shows.map(v=>[v.id,v.name])],selected))+
        field('模拟轮数',select('blCount',[1,2,3,4,5],count))+'</div><p id="blShowTip" class="note"></p>'+
        rounds+
        '<details class="blFold"'+(held.length?' open':'')+'><summary>已持有、已见与排除</summary>'+
        field('已持有 · 计入目标',input('blOwned',held.join('、'),'确认记录，用顿号分隔'))+
        field('第一轮已见且未命中',input('blSeen','','至少填一整排同品质卡'))+
        field('全程排除 · 不计入持有',input('blExclude','','例如本次不可用的卡'))+'</details></div>'+
        '<p id="blOddsError" class="warn" role="alert"></p><div id="blOdds"></div>'+
        tools(small('buildBrowse','流派图鉴')+(useCurrent?small('paths','返回流派',origin?.id):'')))
      $('blCard').setAttribute('aria-label','要加入的强化')
      function compute(){
        const show=$('blShow').value,rule=base.shows.find(v=>v.id===show)
        $('blCount').lastElementChild.disabled=rule?.limit!==5
        if(rule?.limit!==5&&$('blCount').value==='5')$('blCount').value='4'
        $('blShowTip').textContent=rule?rule.tip+' 仅按列数、可用轮数和明确填写的升阶试算。':(useCurrent&&!selected?'演出未知，':'')+'按普通三列假设。不模拟随机演出的出现概率。'
        const length=Number($('blCount').value)
        for(let i=0;i<5;i++){
          $('blRound'+i).hidden=i>=length
          const allow=show==='command-line'&&$('blRarity'+i).value!=='prismatic'&&$('blRefresh'+i).valueAsNumber>=1
          $('blUpBox'+i).hidden=!allow
          if(!allow)$('blUpgrade'+i).checked=false
        }
        const groups=$('blGroups').value.split(/\r?\n/).map(split).filter(g=>g.length)
        const rounds=Array.from({length},(_,i)=>({rarity:$('blRarity'+i).value,refresh:$('blRefresh'+i).valueAsNumber,
          redraw:$('blRedraw'+i).valueAsNumber,upgrade:$('blUpgrade'+i).checked}))
        let result=null,error=''
        try{
          if(groups.length)result=root.HexBuildProbability.simulate({cards:base.cards,groups,rounds,show,shows:base.shows,extra:length===5,
            owned:split($('blOwned').value),exclude:split($('blExclude').value),seen:split($('blSeen').value)})
          else error='填写一张目标卡，或从上方选择强化。'
        }catch(e){error=e.message}
        $('blOddsError').textContent=error
        root.HexExperienceOdds.render($('blOdds'),result)
      }
      $('blOddsInput').oninput=compute
      compute()
    }
    function add(alt){
      const name=$('blCard').value
      if(!name)throw Error('请先选择要添加的强化')
      const el=$('blGroups'),prior=el.value.trim()
      if(split(prior).includes(name))throw Error('这张卡已经在目标组中')
      el.value=prior+(prior?(alt?'、':'\n'):'')+name
      $('blCard').value=''
      $('err').textContent=''
      el.dispatchEvent(new Event('input',{bubbles:true}))
    }
    return {buildOdds:()=>open(),buildOddsRaw:id=>open(raw(id)),buildProbability:id=>open(row(id),true),
      buildAddGroup:()=>add(false),buildAddAlt:()=>add(true)}
  }
  root.HexBuildOddsUI=Object.freeze({create,review,history})
})(globalThis)
