'use strict'
// 抽卡仅是局外等权模型。用户明确列明品质和剩余刷新，不取胜率、持有率或未经确认的卡作权重。
;((root)=>{
  const rarities=[['silver','白银'],['gold','黄金'],['prismatic','棱彩']]
  function create(ui){
    const {$,esc,note,block,get,pack,B,raw,row,wrap,join,split,tools,small,field,select,input,area,check}=ui
    function open(origin,useCurrent=false){
      const {paths,s}=get()
      const {base,version}=pack()
      const groups=origin?B.groupsOf(origin):[]
      const held=useCurrent?(paths.confirmed||[]).filter(n=>base.cards.some(c=>c.name===n)):[]
      const selected=useCurrent?s.showId||'':''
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
      wrap('抽卡试算','<div class="blLine">'+esc(join(origin?.displayName||origin?.name||'自选目标',useCurrent?'已带入本人确认卡':'空白对局','静态池 '+version))+'</div>'+
        note('同品质等权，单轮不放回，每轮最多拿一张。仅估算强化，不估计实际成型率。')+
        '<div id="blOddsInput">'+field('每行一组，组内用顿号分隔，按行依次优先',area('blGroups',target,'大法师\n灵巧、双刀流','maxlength="4096"'))+
        '<div class="blTools blAddCard">'+select('blCard',[['','选择强化…'],...names],'')+small('buildAddGroup','新增组')+small('buildAddAlt','组内替代')+'</div>'+
        '<div class="blGrid">'+field('演出',select('blShow',[['','普通三列'],...base.shows.map(v=>[v.id,v.name])],selected))+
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
        $('blShowTip').textContent=rule?rule.tip+' 仅按列数、可用轮数和明确填写的升阶试算。':'不模拟随机演出的出现概率。'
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
  root.HexBuildOddsUI=Object.freeze({create})
})(globalThis)
