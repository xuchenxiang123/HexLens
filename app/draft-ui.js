'use strict'
// 选人页有独立的查询和分段。浏览、对比和预选均不改正在编辑的局面。
;((root)=>{
  function create({$,btn,esc,rate,icon,bands,notify,choice,plan,manual,connect}){
    const D=root.HEX_DATA, draft=root.HexDraft, panel=$('draft')
    let band,board,rows,hero='',pins=[]
    const lookup=name=>board.rows.find(r=>r.hero.name===name)
    const sample=row=>row.games?row.games.toLocaleString('zh')+(row.eligible?' 局':' · 样本少'):'无样本'
    const label=row=>row.rank?'#'+row.rank:'—'
    function compare(name){
      const pinned=pins.includes(name)
      return btn('draftPin',icon(pinned?'check':'plus'),'pinHero'+(pinned?' pinned':''),name,(pinned?'移除对比 · ':'加入对比 · ')+name)
    }
    function ranking(){
      rows=draft.search(board.rows,$('draftQuery').value)
      return '<div class="draftColumns"><span>强度</span><span>英雄</span><span>出场样本</span><span>历史胜率</span><span>对比</span></div>'+
        (rows.map(row=>{
          const h=row.hero
          return '<div class="draftRow">'+btn('draftHero','<b>'+label(row)+'</b><span>'+esc(h.name)+'<small>'+esc(h.title)+'</small></span>'+
            '<small>'+sample(row)+'</small><strong>'+rate(row.rate)+'</strong>','draftColumns',h.name)+compare(h.name)+'</div>'
        }).join('')||'<p class="empty">没有匹配的英雄，试试称号或拼音。</p>')
    }
    function detail(row){
      const h=row.hero,view=draft.paths(D,h.name),saved=choice()
      const traits=root.Engine.profile(h).join(' · ')
      return '<div class="draftSummary"><div class="spread"><div class="flex"><h2>'+esc(h.name)+'</h2><small>'+esc(h.title)+'</small></div>'+
        '<div><strong>'+label(row)+(row.rank?'<em> / '+board.total+'</em>':'')+'</strong><small>强度排名</small></div>'+
        '<div><strong>'+rate(row.rate)+'</strong><small>历史胜率</small></div>'+compare(h.name)+'</div>'+
        '<div class="spread"><span>'+esc(traits)+'</span><span>'+sample(row)+'</span></div></div>'+
        '<div class="spread routeLabel">'+btn('draftList','‹ 英雄榜','minor')+'<b>可选流派</b><span>国服 26.24 常规</span></div>'+
        (view.rows.map(path=>{
          const picked=saved?.hero===hero&&saved.pathId===path.id
          return '<div class="draftPath'+(picked?' picked':'')+'"><details name="draftPaths"><summary>'+
            '<b>'+icon(path.icon)+esc(path.name)+icon('down')+'</b><small>核心 · '+esc(path.core.slice(0,3).join('、'))+'</small></summary>'+
            '<p>'+esc(path.tip)+'</p><p>核心 · '+esc(path.core.join('、'))+'</p>'+
            (path.gear.length?'<p>装备 · '+esc(path.gear.join('、'))+'</p>':'')+'<p class="goldText">'+esc(path.risk)+'</p></details>'+
            btn('draftChoose',picked?icon('check')+'已选':'预选','smallBtn '+(picked?'accent':''),path.id,(picked?'取消预选':'预选')+' · '+path.name)+'</div>'
        }).join('')||'<p class="empty">'+esc(view.reason||'该英雄暂无可用流派。')+'</p>')
    }
    function footer(){
      const saved=choice()
      $('draftPlan').innerHTML=(saved?
        '<div class="row"><span class="flex">预选 · '+esc(saved.hero)+' / '+esc(saved.name)+'</span>'+btn('draftClear','取消预选','minor')+'</div>':'')+
        '<div class="spread"><small class="flex">'+(saved&&root.lens?'下局同英雄，确认版本后生效':'按同分段胜率排名 · '+esc(D.date))+'</small>'+
        (hero?btn('draftManual','手动开局','minor'):'')+(root.lens?btn('draftConnect','对局来源 '+icon('right'),'smallBtn accent'):'')+'</div>'
    }
    function draw(reset=true){
      const list=$('draftList'),pos=reset?0:list.scrollTop
      const expanded=!reset&&list.querySelector('details[open]')?.nextElementSibling?.dataset.v
      $('draftBands').innerHTML=Object.entries(bands).map(([k,n])=>btn('draftBand',n,band===k?'chosen':'',k)).join('')
      $('draftPins').innerHTML=pins.map(name=>{
        const row=lookup(name)
        return '<div>'+btn('draftHero',esc(name)+'<small>'+label(row)+' · '+rate(row.rate)+'</small>',name===hero?'current':'',name)+
          btn('draftPin',icon('close'),'unpin',name,'移除对比 · '+name)+'</div>'
      }).join('')
      list.innerHTML=hero?detail(lookup(hero)):ranking()
      if(expanded){
        const row=[...list.querySelectorAll('details')].find(node=>node.nextElementSibling?.dataset.v===expanded)
        if(row)row.open=true
      }
      list.scrollTop=pos
      footer()
    }
    function show(name){
      hero=name
      $('draftQuery').value=''
      draw()
    }
    function open(current){
      band=current
      board=draft.standings(D,band)
      panel.hidden=false
      document.body.classList.add('drafting')
      panel.innerHTML='<div class="draftHeader"><div class="spread"><h2>海斗选人 <em>'+esc(D.version)+'</em></h2><div class="bands" role="group" aria-label="选人统计分段" id="draftBands"></div></div>'+
        '<div class="searchHero">'+icon('lens')+'<input id="draftQuery" type="search" maxlength="40" placeholder="英雄、称号、外号或拼音" aria-label="查询英雄" autocomplete="off"></div>'+
        '<div id="draftPins"></div></div><div id="draftList"></div><div id="draftPlan"></div>'
      $('draftQuery').oninput=()=>{hero='';draw()}
      $('draftQuery').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&!hero&&rows.length)show(rows[0].hero.name)}
      show(choice()?.hero||'')
      if(!hero)$('draftQuery').focus()
    }
    function close(){
      if(panel.hidden)return
      panel.hidden=true
      panel.replaceChildren()
      document.body.classList.remove('drafting')
      hero='';pins=[]
    }
    function action(a,v){
      if(panel.hidden)return
      switch(a){
        case 'draftList':return show('')
        case 'draftBand':
          if(!Object.hasOwn(bands,v))return
          band=v;board=draft.standings(D,band);return draw()
        case 'draftHero':if(lookup(v))return show(v);return
        case 'draftPin':
          if(!lookup(v))return
          if(pins.includes(v))pins=pins.filter(n=>n!==v)
          else if(pins.length===3)return notify('最多同时对比 3 位英雄，请先移除其中一位。')
          else pins.push(v)
          return draw(false)
        case 'draftChoose':{
          const path=draft.paths(D,hero).rows.find(r=>r.id===v)
          if(!path||!lookup(hero))return
          const same=choice()?.hero===hero&&choice().pathId===v
          plan(same?null:{hero,pathId:v,name:path.name})
          return draw(false)
        }
        case 'draftClear':plan(null);return draw(false)
        case 'draftManual':if(lookup(hero))return manual(hero,band);return
        case 'draftConnect':return connect()
      }
    }
    return {open,close,action,visible:()=>!panel.hidden,refresh:()=>{if(!panel.hidden)draw(false)}}
  }
  root.HexDraftUI={create}
})(globalThis)
