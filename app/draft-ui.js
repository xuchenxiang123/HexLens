'use strict'
// 选人页有独立的查询和分段。浏览、对比和预选均不改正在编辑的局面。
;((root)=>{
  const proof={verified:'本版已验证',theory:'机制理论',community:'社区案例',single:'单一来源待核',custom:'个人流派'}
  // 选人时没有局内持有状态。按主控的有效条件分组，不把已排除的替代强化、
  // 参考顺序或备选装改写为必需项。每个装备任选组都是独立条件。
  function pickInfo(path){
    const names=kind=>path.checks.filter(c=>c.kind===kind).map(c=>c.name)
    const cards=names('card'),gear=names('item'),checks=names('check')
    const terms=[]
    const add=(label,value,cls='')=>terms.push({label,value,cls})
    const n=path.core.length
    if(n)add(path.alt.length?'核心可替':'必需强化',cards.slice(0,n).join('、'),'pkCard')
    cards.slice(n).forEach((name,i)=>add(n||i?'另选其一':'任选其一',name,'pkCard'))
    if(gear.length){
      const choices=gear.length>1&&path.gearChoices?.length
      const display=gear.map((name,i)=>choices&&path.gearChoices.some(g=>g.item===path.gear[i])?'（'+name+'）':name)
      add('必需装备',display.join('、'),'pkGear')
    }
    if(!cards.length)add('','无必需强化','pkFree')
    if(!gear.length)add('','无必需装备','pkFree')
    for(const name of names('value'))add('数值要求',name)
    for(const name of names('metric'))add('试算目标',name)
    if(checks.length)add('','实战待核 '+checks.length+' 项','pkFree')
    return {terms,checks,evidence:Object.hasOwn(proof,path.evidence)?proof[path.evidence]:'依据待核'}
  }
  function create({$,btn,esc,rate,icon,bands,notify,choice,plan,manual,connect,request,fail,follow,reading,journey=()=>false}){
    const D=root.HEX_DATA, draft=root.HexDraft, panel=$('draft')
    const wide=root.matchMedia('(min-width:730px)')
    let band,board,rows,hero='',pins=[],group='all'
    let watching=false,automatic=false,signal={},lastHero=''
    const lookup=name=>board.rows.find(r=>r.hero.name===name)
    const sample=row=>row.games?row.games.toLocaleString('zh')+(row.eligible?' 局':' · 样本少'):'无样本'
    const label=row=>row.rank?'#'+row.rank:'—'
    const tiers={all:'全部',T0:'T0',T1:'T1',T2:'T2',T3:'T3',bench:'备选'}
    const tierTips={all:'全部英雄',T0:'同分段前 10%',T1:'同分段前 10% 至 30%',T2:'同分段前 30% 至 60%',T3:'同分段后 40%',bench:'当前备选席 · 按同分段胜率排序'}
    const tierMark=row=>row.tier?'<i class="draftTier '+row.tier+'" title="'+tierTips[row.tier]+'">'+row.tier+'</i>':''
    const linked=()=>follow().state==='select'&&!!hero&&hero===follow().hero
    const picking=()=>journey()&&reading()&&linked()
    function panelStatus(){
      const line=$('draftPanelStatus')
      if(!line)return
      const client=follow(),issue=client.state==='select'&&client.panelIssue
      line.hidden=!issue
      line.innerHTML=!issue?'':'<span class="flex">'+(issue==='muted'?'本轮已收起浮层':'浮层暂不可用，可在这里预选')+'</span>'+
        btn('draftResumePanel',issue==='muted'?'恢复浮层':'重试浮层','minor')
    }
    function drawSignal(){
      panelStatus()
      const el=$('draftSignal')
      if(!el)return
      const client=follow()
      if(picking()){
        el.innerHTML='<span class="flex mint">全程跟局 · 选人<span class="pkAnnounce">当前英雄 · '+esc(hero)+'</span></span>'+
          btn('draftList',icon('lens')+'查询与对比','minor','','查英雄、切换分段与对比历史胜率')+
          btn('draftUnfollow','停止跟随','smallBtn')
        return
      }
      if(client.state!=='off'){
        const issues={
          discovery:'客户端定位失败',client:'等待单个联盟客户端',connection:'本机连接中断',timeout:'客户端响应超时',
          auth:'客户端连接已失效',certificate:'本机证书校验失败',invalid:'无法核实客户端状态',endpoint:'选人接口暂不可用'
        }
        const headline={starting:'正在连接联盟客户端…',idle:'跟随已开 · 等待进入选人',
          select:client.hero?'当前英雄 · '+client.hero:client.issue?'英雄暂未收录':'已进入选人 · 等待英雄',
          playing:'本局已开 · 等待下次选人',unavailable:issues[client.issue]||'等待重连'}[client.state]
        const back=client.hero&&!linked()?btn('draftHero','回到当前','minor',client.hero):''
        el.innerHTML='<span class="flex '+(client.hero?'mint':'')+'">'+esc(headline)+'</span>'+back+
          (client.state==='idle'?btn('draftWait','收起待命','minor','','进入选人后自动显示，不抢焦点'):'')+
          (client.state==='unavailable'||client.state==='select'&&!client.hero?btn('draftFallback','改用框选','minor'):'')+
          btn('draftUnfollow','停止跟随','smallBtn')
        return
      }
      const {state,message}=signal
      const info={
        boot:'启动系统文字识别…',waiting:'请在 30 秒内切回联盟选人页',selecting:'拖框选英雄名 · Esc 取消',
        paused:'已暂停 · 切回客户端继续',covered:'名称被遮挡 · 请移开窗口',
        unknown:'未认出完整名称 · 可停止后重框',checking:'核对英雄名…',hero:'识别到 '+(signal.name||'')+' · 请核对'
      }
      const review=state==='paused'&&lastHero&&hero!==lastHero?
        btn('draftHero','查看 '+esc(lastHero),'minor',lastHero):''
      const label=state==='paused'&&hero?'识别暂停 · 手动查阅':info[state]
      el.innerHTML=watching?'<span class="flex">'+esc(label)+'</span>'+review+btn('draftStop','停止','smallBtn'):
        '<span class="flex">'+esc(message||'自动识别英雄并跟随换人')+'</span>'+btn('draftRequest','框选','minor','','单独授权框选英雄名')+
          btn('draftFollowAsk',icon('scan')+' 自动跟随','smallBtn accent')
    }
    function observe(v){
      if(!watching||panel.hidden)return
      signal=v
      if(v.state==='off')watching=false
      if(v.state==='hero'&&lookup(v.name)){
        automatic=true
        lastHero=v.name
        show(v.name)
      }else{
        // 用户转回海斗镜时可以继续查阅刚才的英雄，必须标作手动；其他切出撤回识别结论。
        if(v.state!=='paused')lastHero=''
        if(automatic&&!(v.state==='paused'&&document.hasFocus()))show('')
        automatic=false
      }
      drawSignal()
    }
    async function start(){
      if(watching||panel.hidden||!root.lens?.draft)return
      watching=true
      show('')
      observe({state:'boot'})
      try{await root.lens.draft('start')}
      catch(e){observe({state:'off',message:e.message||'无法启动识别。'})}
    }
    function stop(){
      if(!watching)return
      observe({state:'off'})
      root.lens.draft('stop').catch(fail)
    }
    function compare(name){
      const pinned=pins.includes(name)
      return btn('draftPin',icon(pinned?'check':'plus'),'pinHero'+(pinned?' pinned':''),name,(pinned?'移除对比 · ':'加入对比 · ')+name)
    }
    function ranking(){
      const seats=follow().seats
      if(group==='bench'&&seats===undefined)group='all'
      const options=Object.entries(tiers).filter(([id])=>id!=='bench'||seats!==undefined)
      const buttons=options.map(([id,name])=>'<button data-a="draftTier" data-v="'+id+'" aria-pressed="'+(group===id)+
        '" title="'+tierTips[id]+'">'+name+(id==='bench'&&seats?.length?' '+seats.length:'')+'</button>').join('')
      const list=group==='all'?board.rows:board.rows.filter(r=>group==='bench'?seats?.includes(r.hero.name):r.tier===group)
      rows=draft.search(list,$('draftQuery').value)
      const empty=group==='bench'&&!seats?.length?(seats===null?'备选席暂未读到，正在重试。':'当前备选席为空。'):
        group==='bench'&&!list.length?'当前备选英雄尚未收录。':'没有匹配的英雄，试试其他分档、称号或拼音。'
      return '<div class="draftTiers" role="group" aria-label="分段强度榜">'+buttons+'</div><div class="draftColumns"><span>强度</span><span>英雄</span><span>出场样本</span><span>历史胜率</span><span>对比</span></div>'+
        (rows.map(row=>{
          const h=row.hero
          return '<div class="draftRow'+(hero===h.name?' current':'')+'">'+btn('draftHero','<span>'+tierMark(row)+'<b>'+label(row)+'</b></span><span>'+esc(h.name)+'<small>'+esc(h.title)+'</small></span>'+
            '<small>'+sample(row)+'</small><strong>'+rate(row.rate)+'</strong>','draftColumns',h.name)+compare(h.name)+'</div>'
        }).join('')||'<p class="empty">'+empty+'</p>')
    }
    function option(path,picked,saved,legacy=false){
      return btn('draftChoose',picked?icon('check')+'已选':saved?'改选':'选用','smallBtn '+(picked?'accent':''),path.id,
        (picked?'取消预选':(saved?'改选':'选用')+'并确认国服 26.24 常规海斗')+' · '+(legacy?'旧版参考 · ':'')+(path.displayName||path.name))
    }
    function pickPath(path,saved){
      const picked=saved?.hero===hero&&saved.pathId===path.id
      const {terms,checks,evidence}=pickInfo(path)
      const facts=terms.map(t=>'<span class="pkTerm '+t.cls+'"><span>'+t.label+'</span>'+esc(t.value)+'</span>').join('')
      const detail=(k,v)=>v?'<p><span>'+k+'</span>'+esc(v)+'</p>':''
      const extra=checks.map(name=>detail('实战待核','「'+name+'」')).join('')
      return '<div class="draftPath pkPath'+(path.evidence==='custom'?' pkPersonal':'')+(picked?' picked':'')+'"><details name="draftPaths"><summary>'+
        '<span class="pkHead"><b>'+icon(path.icon)+esc(path.displayName||path.name)+icon('down')+'</b><span class="pkProof" title="'+
        esc(root.HexBuildMatch.labels[path.evidence])+'">'+evidence+'</span></span>'+
        '<span class="pkNeeds">'+facts+'</span><span class="pkHow">'+esc(path.tip)+'</span></summary>'+
        extra+detail('机制',path.mechanism)+detail('潜在冲突',path.conflicts.join('、'))+detail('参考出装',path.order.join(' → '))+
        detail('留意',path.risk)+detail('转型',path.pivot)+'</details>'+option(path,picked,saved)+'</div>'
    }
    function pickDetail(row,view,saved){
      const name=row.hero.name
      // 保持宿主给出的分组内顺序。旧版入口保留原 id，绝不用屏幕位置反查预选。
      const routes=view.rows.filter(p=>p.flow),legacy=view.rows.filter(p=>!p.flow)
      const old=saved?.hero===name&&legacy.find(p=>p.id===saved.pathId)
      const head='<div class="draftSummary pkHero"><div><h2>'+esc(name)+'</h2>'+
        '<small title="历史数据 '+esc(D.version)+' · '+esc(D.date)+'">'+esc(bands[band])+' · '+sample(row)+'</small></div><div><strong>'+label(row)+
        (row.rank?'<em> / '+board.total+'</em>':'')+'</strong><small>'+tierMark(row)+'强度排名</small></div>'+
        '<div><strong>'+rate(row.rate)+'</strong><small>历史胜率</small></div></div>'
      const mine=routes.filter(p=>p.evidence==='custom').length
      const title='<div class="pkTitle"><h3>本版流派 · '+(routes.length-mine)+'</h3>'+
        (mine?'<b>个人 · '+mine+'</b>':'')+'<span>选好后进局沿用 · 可改选</span></div>'
      const current=routes.map(path=>pickPath(path,saved)).join('')||
        '<p class="empty">'+esc(view.reason||'该英雄暂无本版流派。')+'</p>'
      const older=legacy.length?'<details class="pkLegacy"><summary>'+icon('down')+'旧版参考 · '+legacy.length+
        '<span>'+(old?'已选 · '+esc(old.name):'核心任选 · 示例出装')+'</span></summary>'+
        legacy.map(p=>standardPath(p,saved,true,true)).join('')+'</details>':''
      return head+title+'<div class="pkRoutes">'+current+'</div>'+older
    }
    function standardPath(path,saved,current,legacy=false){
      const picked=saved?.hero===hero&&saved.pathId===path.id
      const intro=path.flow&&root.HexExperience.brief(path,{scene:'start'})
      const key=legacy?'核心任选 · ':'核心 · '
      const summary=intro?intro.status:key+path.core.slice(0,3).join('、')
      const guide=intro?'<p>'+esc(intro.status)+'</p>'+(intro.detail!==path.tip?'<p>'+esc(intro.detail)+'</p>':'')+
        '<p>'+esc(root.HexBuildMatch.labels[path.evidence])+(path.order.length?' · 参考 '+esc(path.order.join(' → ')):'')+'</p>':
        '<p>'+key+esc(path.core.join('、'))+'</p>'+(path.gear.length?'<p>'+(legacy?'示例出装 · ':'装备 · ')+esc(path.gear.join('、'))+'</p>':'')
      return '<div class="draftPath'+(picked?' picked':'')+'"><details name="draftPaths"><summary>'+
        '<b>'+icon(path.icon)+esc(path.displayName||path.name)+icon('down')+'</b><small'+(intro?' class="xpRequirement"':'')+'>'+esc(summary)+'</small></summary>'+
        '<p>'+esc(path.tip)+'</p>'+guide+'<p class="goldText">'+esc(path.risk)+'</p></details>'+
        (legacy?option(path,picked,saved,true):btn('draftChoose',picked?icon('check')+'已选':current?'确认预选':'预选','smallBtn '+(picked?'accent':''),path.id,
          (picked?'取消预选':current?'确认本局为国服 26.24 常规海斗并预选':'预选')+' · '+(path.displayName||path.name)))+'</div>'
    }
    function detail(row){
      const h=row.hero,view=draft.paths(D,h.name),saved=choice()
      if(picking())return pickDetail(row,view,saved)
      const current=linked()
      const traits=root.Engine.profile(h).join(' ')
      return '<div class="draftSummary"><div class="spread"><div class="flex"><h2>'+esc(h.name)+'</h2><small>'+esc(h.title)+'</small></div>'+
        '<div><strong>'+label(row)+(row.rank?'<em> / '+board.total+'</em>':'')+'</strong><small>'+tierMark(row)+'强度排名</small></div>'+
        '<div><strong>'+rate(row.rate)+'</strong><small>历史胜率</small></div>'+compare(h.name)+'</div>'+
        '<div class="spread"><span class="draftTraits">'+esc(traits)+'</span><span>'+sample(row)+'</span></div></div>'+
        '<div class="spread routeLabel">'+btn('draftList',wide.matches?'收起详情':'‹ 英雄榜','minor')+'<b>可选流派</b><span>'+
          (current?'确认本局为国服 26.24 常规海斗':'国服 26.24 常规')+'</span></div>'+
        (view.rows.map(path=>standardPath(path,saved,current)).join('')||'<p class="empty">'+esc(view.reason||'该英雄暂无可用流派。')+'</p>')
    }
    function footer(){
      const saved=choice()
      const tip=picking()?(saved?.edition?'26.24 常规海斗 · 开局自动沿用':'选用即确认国服 26.24 常规海斗'):saved?.edition?(reading()?'同英雄同版本，进局自动沿用':'仅跟随选人 · 需开启本机读取'):
        saved&&root.lens?'下局同英雄，确认版本后生效':'按同分段胜率排名 · '+D.date
      $('draftPlan').innerHTML=(saved?
        '<div class="row">'+btn('draftHero','预选 · '+esc(saved.hero)+' / '+esc(saved.name),'flex planned',saved.hero,'查看预选 · '+saved.hero)+btn('draftClear','取消预选','minor')+'</div>':'')+
        '<div class="spread"><small class="flex">'+esc(tip)+'</small>'+
        (hero&&!journey()?btn('draftManual','手动开局','minor','','用当前查阅的'+hero+'手动开局'):'')+(root.lens?btn('draftConnect','对局来源 '+icon('right'),'smallBtn accent'):'')+'</div>'
    }
    function draw(reset=true,locate=reset){
      const list=$('draftList'),pos=reset?0:list.scrollTop
      const pick=picking(),oldOpen=!reset&&list.querySelector('.pkLegacy')?.open
      const focus=pick&&!reset&&document.hasFocus()?document.activeElement:null
      const focusPath=list.contains(focus)&&focus?.closest('.draftPath')?.querySelector('button')?.dataset.v
      const expanded=!reset&&list.querySelector('.draftPath details[open]')?.nextElementSibling?.dataset.v
      panel.classList.toggle('xpPick',pick)
      $('draftBands').innerHTML=Object.entries(bands).map(([k,n])=>btn('draftBand',n,band===k?'chosen':'',k)).join('')
      $('draftPins').innerHTML=pins.map(name=>{
        const row=lookup(name)
        return '<div>'+btn('draftHero',esc(name)+'<small>'+label(row)+' · '+rate(row.rate)+'</small>',name===hero?'current':'',name)+
          btn('draftPin',icon('close'),'unpin',name,'移除对比 · '+name)+'</div>'
      }).join('')
      const side=$('draftSide')
      side.innerHTML=wide.matches&&hero&&!pick?ranking():''
      list.innerHTML=hero?detail(lookup(hero)):ranking()
      // 预选会改变底部高度。先排好页脚再定位，避免对应英雄被遮住。
      footer()
      if(locate)side.querySelector('.current')?.scrollIntoView({block:'center'})
      const older=list.querySelector('.pkLegacy')
      if(older&&oldOpen)older.open=true
      if(expanded){
        const row=[...list.querySelectorAll('details')].find(node=>node.nextElementSibling?.dataset.v===expanded)
        if(row)row.open=true
      }
      list.scrollTop=pos
      // 同轮更新只恢复原控件。换人或窗口失焦时不把回车交给另一个流派。
      if(focusPath){
        const button=[...list.querySelectorAll('[data-a="draftChoose"]')].find(b=>b.dataset.v===focusPath)
        const target=focus.localName==='summary'?button?.parentElement.querySelector('summary'):button
        target?.focus({preventScroll:true})
      }else if(focus?.matches('.pkLegacy>summary'))older?.querySelector('summary').focus({preventScroll:true})
    }
    function show(name){
      hero=name
      $('draftQuery').value=''
      draw()
      drawSignal()
    }
    function open(current,fromClient=false){
      band=current;group='all'
      board=draft.standings(D,band)
      panel.hidden=false
      automatic=false;lastHero='';signal={}
      document.body.classList.add('drafting')
      panel.innerHTML='<div class="draftHeader"><div class="spread"><h2>海斗选人 <em>数据 '+esc(D.version)+'</em></h2><div class="bands" role="group" aria-label="选人统计分段" id="draftBands"></div></div>'+
        (root.lens?.draft?'<div id="draftSignal" class="row" role="status"></div><div id="draftPanelStatus" role="status" hidden></div><div id="draftBenchState" role="status" hidden></div>':'')+
        '<div class="searchHero">'+icon('lens')+'<input id="draftQuery" type="search" maxlength="40" placeholder="英雄、称号、外号或拼音" aria-label="查询英雄" autocomplete="off"></div>'+
        '<div id="draftPins"></div></div><div id="draftBody"><div id="draftSide"></div><div id="draftList"></div></div><div id="draftPlan"></div>'
      drawSignal()
      $('draftQuery').oninput=()=>{
        automatic=false
        // 宽窗只过滤左栏，保留正在核对的流派和阅读位置。
        if(wide.matches&&hero){
          $('draftSide').innerHTML=ranking()
          $('draftSide').scrollTop=0
        }else{hero='';draw()}
        drawSignal()
      }
      panel.onpointerdown=e=>{
        if(automatic&&!e.target.closest('#draftSignal')){automatic=false;signal={state:'paused'};drawSignal()}
      }
      $('draftQuery').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&(!hero||wide.matches&&e.target.value.trim())&&rows.length)show(rows[0].hero.name)}
      show(follow().state==='select'?follow().hero:choice()?.hero||'')
      if(!hero&&!fromClient)$('draftQuery').focus()
    }
    function close(){
      if(panel.hidden)return
      stop()
      panel.onpointerdown=null
      panel.hidden=true
      panel.classList.remove('xpPick')
      panel.replaceChildren()
      document.body.classList.remove('drafting')
      hero='';pins=[]
    }
    function locateChoice(button){
      if(!button)return
      button.focus({preventScroll:true})
      // 长名换行、预选页脚变高时，光让按钮入屏仍会挡住实际条件。
      const row=button.closest('.pkPath'),height=$('draftList').clientHeight
      const anchor=[row,row?.querySelector('summary')].find(el=>el&&el.offsetHeight+8<=height)||button
      anchor.scrollIntoView({block:'nearest'})
    }
    // 主窗和覆盖面板共用预选与版本戳。查阅其他英雄、框选和手动预选仍按原授权交接。
    function choose(name,path,view,current){
      const same=choice()?.hero===name&&choice().pathId===path.id
      const link=follow().state==='select'?{round:follow().round}:{}
      if(current)link.edition=root.HexPaths.edition
      const stamp=path.flow?{uid:path.uid,revision:path.revision,version:view.version}:{}
      plan(same?null:{hero:name,pathId:path.id,name:path.displayName||path.name,...stamp,...link})
    }
    function overlay(defaultBand){
      const client=follow(),name=client.hero
      const bandKey=panel.hidden?defaultBand:band
      const stats=panel.hidden?draft.standings(D,bandKey):board
      const row=stats.rows.find(r=>r.hero.name===name)
      const base={hero:name,band:bands[bandKey],bandKey,tier:row?.tier||'',date:D.date,version:D.version,
        rate:null,games:null,rank:null,total:stats.total,paths:[],selected:'',message:''}
      if(!row)return {data:{...base,state:client.issue?'unknown':'waiting'},stamp:''}
      const view=draft.paths(D,name),saved=choice()
      const paths=view.rows.filter(r=>r.flow)
      // 覆盖面板只收需要展示的文字。本机个人笔记、资料链接和整局状态均留在主窗。
      const options=paths.map(r=>{
        const {evidence,terms}=pickInfo(r)
        return {id:r.id,name:r.displayName||r.name,evidence,terms,tip:r.tip}
      })
      const selected=saved?.hero===name&&paths.some(r=>r.id===saved.pathId)?saved.pathId:''
      const message=!options.length?view.reason||'暂无本版流派，可回主窗查阅其他玩法。':
        saved?.hero===name&&!selected?'已选其他路线 · '+saved.name:!reading()?'仅跟随选人，未开启局内读取':''
      return {data:{...base,state:'ready',rate:row.rate,games:row.games,rank:row.rank,paths:options,selected,message},
        stamp:[view.version,paths.map(r=>[r.uid,r.revision])]}
    }
    function chooseOverlay(id){
      const client=follow()
      if(client.state!=='select'||!client.hero)return
      const view=draft.paths(D,client.hero)
      const path=view.rows.find(r=>r.flow&&r.id===id)
      if(!path)return
      choose(client.hero,path,view,true)
      // 不抢联盟客户端的焦点，不移动玩家在主窗手动查看的其他英雄。
      if(!panel.hidden)draw(false)
    }
    function action(a,v){
      if(panel.hidden)return
      switch(a){
        case 'draftRequest':if(!watching&&root.lens?.draft)return request();return
        case 'draftStop':return stop()
        case 'draftList':{
          const query=picking()
          automatic=false;show('')
          if(query)$('draftQuery').focus()
          return
        }
        case 'draftTier':{
          if(!Object.hasOwn(tiers,v)||v==='bench'&&follow().seats===undefined)return
          group=v
          const view=wide.matches&&hero?$('draftSide'):$('draftList')
          view.innerHTML=ranking();view.scrollTop=0
          view.querySelector('[aria-pressed=true]')?.focus({preventScroll:true})
          return
        }
        case 'draftBand':
          if(!Object.hasOwn(bands,v))return
          band=v;board=draft.standings(D,band);return draw()
        case 'draftHero':{
          if(!lookup(v))return
          if(picking()&&v===hero){
            const picked=$('draftList').querySelector('.draftPath.picked button')
            const older=picked?.closest('.pkLegacy')
            if(older)older.open=true
            if(picked)return locateChoice(picked)
          }
          automatic=false;return show(v)
        }
        case 'draftPin':
          if(!lookup(v))return
          if(pins.includes(v))pins=pins.filter(n=>n!==v)
          else if(pins.length===3)return notify('最多同时对比 3 位英雄，请先移除其中一位。')
          else pins.push(v)
          return draw(false)
        case 'draftChoose':{
          const view=draft.paths(D,hero),path=view.rows.find(r=>r.id===v)
          if(!path||!lookup(hero))return
          choose(hero,path,view,linked())
          draw(false,true)
          const target=[...$('draftList').querySelectorAll('[data-a="draftChoose"]')].find(el=>el.dataset.v===v)
          locateChoice(target)
          return
        }
        case 'draftClear':{
          const at=picking()&&document.hasFocus()&&choice()?.pathId
          plan(null);draw(false)
          if(at){
            const button=[...$('draftList').querySelectorAll('[data-a="draftChoose"]')].find(el=>el.dataset.v===at)
            const group=button?.closest('.pkLegacy:not([open])')||button?.parentElement
            group?.querySelector('summary').focus()
          }
          return
        }
        case 'draftManual':if(lookup(hero))return manual(hero,band);return
        case 'draftConnect':return connect()
      }
    }
    wide.addEventListener('change',()=>{
      if(panel.hidden)return
      if(!wide.matches&&$('draftQuery').value)hero=''
      draw(false,true)
    })
    function benchChanged(){
      // 他人换备选只刷新榜单，不重置本人详情、搜索词、焦点或已经预选的流派。
      if(panel.hidden)return
      const client=follow()
      const note=$('draftBenchState')
      if(note){
        note.hidden=client.seats!==null&&!client.benchIssue&&!(client.seats?.length>10)
        note.textContent=note.hidden?'':client.seats===null?'备选席暂未读到，正在重试。本人跟随不受影响。':
          client.benchIssue?'备选条未能显示，可到英雄榜查看备选。':'备选条显示前 10 名，完整名单见英雄榜的「备选」。'
      }
      const view=$('draftSide').querySelector('.draftTiers')?$('draftSide'):$('draftList')
      const bar=view.querySelector('.draftTiers')
      if(!bar)return
      const b=bar.querySelector('[data-v=bench]')
      if(group!=='bench'&&b&&client.seats!==undefined){
        b.textContent='备选'+(client.seats?.length?' '+client.seats.length:'')
        return
      }
      const pos=view.scrollTop
      const active=bar.contains(document.activeElement)&&document.activeElement.dataset.v
      view.innerHTML=ranking();view.scrollTop=pos
      if(active&&Object.hasOwn(tiers,active))view.querySelector('[data-a=draftTier][data-v="'+active+'"]')?.focus({preventScroll:true})
    }
    function clientChanged(previous){
      if(panel.hidden)return
      const client=follow()
      // 同轮相同读数不重建列表。真实换人或新一轮即使同名也要重置阅读位置。
      if(panel.classList.contains('xpPick')&&picking()&&previous.state==='select'&&previous.round===client.round&&previous.hero===client.hero)return
      if(client.state==='select')show(client.hero)
      else if(previous.state==='select')show('')
      else{drawSignal();footer()}
    }
    function refresh(){
      if(panel.hidden)return
      const changed=panel.classList.contains('xpPick')!==picking()
      draw(changed)
      if(changed)drawSignal()
    }
    return {open,close,action,start,stop,observe,clientChanged,visible:()=>!panel.hidden,refresh,overlay,chooseOverlay,panelStatus,benchChanged}
  }
  root.HexDraftUI={create}
  if(typeof module!=='undefined')module.exports={create,pickInfo}
})(globalThis)
