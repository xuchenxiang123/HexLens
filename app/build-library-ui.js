'use strict'
// 图鉴查询最新库。只有明确切回“本局条件”才使用已锁定的书与已确认事实。
;((root)=>{
  function create(ui){
    const {$,esc,btn,note,block,get,paint,start,notify,openPaths,builds,profile,pack,B,X,D,raw,row,
      wrap,alert,sourceList,join,tools,small,field,select,input,check}=ui
    let filters={},offset=0,total=0,preview=null
    const size=8
    const data=()=>[...pack().builds,...builds.custom()]
    const scope=()=>get().paths?.manual?get().paths.active?.uid:''
    function browse(reset){
      if(reset){filters={};offset=0}
      wrap('流派图鉴',
        tools(small('buildHero','本局英雄',get().s.hero,false,!get().s.hero)+small('buildListFavorites','我的收藏')+
          small('buildPersonal','个人玩法')+small('buildBrowse','全部'))+
        field('英雄、玩法、强化或装备',input('blSearch',filters.text,'可组合搜索，如 寒冰 大法师 残疫','type="search" maxlength="96"'))+
        '<div class="blGrid">'+field('筛选',select('blTag',[['','所有分类'],'本局适配','我的收藏','个人玩法','有三件套样本',...B.tags],filters.tag))+
        field('证据',select('blEvidence',[['','全部等级'],...Object.entries(B.labels)],filters.evidence))+'</div>'+
        '<div id="blResults" aria-live="polite"></div><div id="blPage"></div>'+note('每条的热度依据按来源单列。相同三件套的人次不代表整个玩法的热度或强度。'))
      for(const id of ['blSearch','blTag','blEvidence'])$(id).oninput=()=>{
        filters={text:$('blSearch').value,tag:$('blTag').value,evidence:$('blEvidence').value}
        offset=0
        results()
      }
      results()
    }
    function results(){
      const {s,paths}=get(),{favorites}=profile.state()
      const {text='',tag='',evidence=''}=filters
      let source=data()
      if(tag==='本局适配'){
        // 锁版行可能和最新图鉴内容不同，只有相同身份及修订才显示为本局适配。
        const matched=new Map(paths.rows?.filter(r=>r.flow&&r.fit).map(r=>[r.uid,r.revision]))
        source=source.filter(r=>matched.get(r.id)===r.revision&&paths.version===pack().version)
      }
      if(tag==='个人玩法')source=source.filter(r=>r.status==='custom')
      if(tag==='有三件套样本')source=source.filter(r=>r.sample?.games)
      const direct=['本局适配','个人玩法','有三件套样本'].includes(tag)?'':tag
      // 先锁定可见范围，再对同一条玩法的多个关键词求交。不要把原始整句交给单词查询提前排除。
      const scoped=B.query(source,{tag:direct,favorites}).filter(r=>!evidence||r.status===evidence)
      const list=root.HexAgentSearch.filter(pack(),scoped,text)
      total=list.length
      offset=total?Math.min(offset,Math.floor((total-1)/size)*size):0
      const rows=list.slice(offset,offset+size)
      const active=paths.active,activeId=paths.version===pack().version&&active?.revision===raw(scope())?.revision?scope():''
      root.HexExperienceCatalog.render($('blResults'),{rows,total,favorites,activeId,hero:s.hero})
      $('blPage').innerHTML=total>size?tools(small('buildPrev','上一页','',false,!offset)+
        '<small>'+(1+offset/size)+' / '+Math.ceil(total/size)+'</small>'+small('buildNext','下一页','',false,offset+size>=total)):''
      if(tag==='本局适配'&&paths.version!==pack().version)$('blPage').innerHTML=note('本局与图鉴版本不同，请回到本局流派查看原条件。')
      else if(!total&&tag==='当前热门')$('blPage').innerHTML=note('尚无足够证据证明整套玩法热门。可查看有三件套样本的路线。')
    }
    function filtered(opts){filters=opts;offset=0;browse(false)}
    function page(n){
      offset=Math.max(0,offset+size*n);results()
      $('inside').scrollTop=0
      $('blSearch').focus({preventScroll:true})
    }
    function see(id){
      const src=raw(id)
      if(!src)throw Error('这条玩法已变更，请重新查询')
      const {paths,s}=get(),book=builds.current(src.hero)
      const current=paths.version===pack().version&&paths.rows.find(r=>r.uid===id&&r.revision===src.revision)
      const theory=B.evaluate(src,{},B.evidence(D,{}),book)
      const disabled=['invalid','review'].includes(src.status)
      const personal=src.status==='custom',star=profile.state().favorites.includes(id)
      const extra=personal?profile.record(id)?.notes:null
      const line=(name,text)=>text&&text!=='暂未补充'?'<p><b>'+esc(name)+'</b> '+esc(text)+'</p>':''
      const when=src.history?.slice().reverse().map(h=>'<p>'+esc(join(h.date,'库 '+h.version,h.note))+'</p>').join('')
      const tags=src.tags.filter(t=>!personal||!['当前热门','稳定上分','近期新玩法'].includes(t))
      wrap(src.hero+' · '+src.name,
        tools(small('buildBack','‹ 图鉴')+small('buildStarDetails',star?'取消收藏':'收藏',id,star)+
          small('buildCloneRaw','复制为个人',id)+(personal?small('buildEdit','编辑',id)+small('buildExport','导出',id):''))+
        '<div class="blLine">'+esc(join('库 '+pack().version,'修订 '+src.revision,...tags))+'</div>'+
        (disabled?alert(B.labels[src.status]+'，仅保留研究记录，不可在局内关注。'):
          current?btn('paths','查看本局条件','primary wide',current.id):
          btn('buildStart','用'+esc(src.hero)+'开始手动局并关注','secondary wide',id))+
        (!current&&!disabled?note(s.hero===src.hero?'本局保留原版，以下按新局预览。':'按空白对局预览，未计入当前装备或强化。'):'')+
        X.detail(current||theory,{open:true,readOnly:true})+
        '<article class="blGroup">'+line('原理',src.mechanism)+line('加点',src.skill)+line('操作',src.play)+line('转型',src.pivot)+
        line('热度依据',src.popularity)+line('最近核对',src.checked)+
        (extra?line('笔记',extra.source.note)+line('待核片段',extra.unknown.join('、'))+line('争议',extra.disputes.join('、')):'')+'</article>'+
        (!disabled&&B.groupsOf(src).length?btn('buildOddsRaw','试算强化出现机会','secondary wide',id):'')+
        sourceList(src.sources)+sourceList(pack().sources,'基础机制与样本')+
        (when?'<details class="blSources"><summary>变更记录</summary>'+when+'</details>':''))
    }
    function star(id){
      profile.star(id);builds.preferences();paint()
      return profile.state().favorites.includes(id)
    }
    function personalImpact(diff){
      if(!diff)return ''
      const {available,held}=profile.state()
      if(!available.length&&!held.length)return ''
      // 仅取已校验的当前依赖。历史记录没有保存来源包版本，不能由这两个端点推断整段历史。
      const changed=new Set(diff.changed)
      const base=pack().base
      function label(key){
        const [kind,id,slot]=key.split(':')
        const rows={card:base.cards,item:base.items,hero:base.heroes,show:base.shows}[kind]
        const name=rows?.find(x=>String(x.id)===id)?.name
        return name?join(name,slot)+' ('+key+')':key
      }
      const affected=[]
      for(const row of available){
        const hits=B.relatedKeys(row.dependencies,diff.upgradeLinks).filter(key=>changed.has(key))
        if(!hits.length)continue
        const reasons=hits.map(key=>{
          if(row.dependencies.includes(key))return label(key)
          const parts=row.dependencies.filter(k=>diff.upgradeLinks?.[k]?.includes(key))
          return parts.map(label).join('、')+' 的升级装备 '+label(key)
        })
        affected.push('<p><b>'+esc(join(row.hero,row.name,'修订 '+row.revision))+
          '</b><br>'+esc(reasons.join('、'))+'</p>')
      }
      return '<details class="blSources" id="blPersonalImpact"'+(affected.length&&affected.length<=5?' open':'')+
        '><summary>个人玩法建议复核 · '+affected.length+'</summary>'+
        note(esc('仅比较 '+diff.from+' → '+diff.to+' 与当前个人玩法引用的机制。未追溯创建时版本，不会改写个人记录。'))+
        affected.join('')+(held.length?note('另有 '+held.length+' 条待核记录未参与比较。'):'')+'</details>'
    }
    function center(){
      preview=null
      const p=pack(),state=builds.info(),profileState=profile.state(),s=get().s
      const stats=Object.entries(B.labels).map(([key,label])=>[label,p.builds.filter(r=>r.status===key).length]).filter(([,n])=>n)
      const datum=(name,value)=>'<div><small>'+esc(name)+'</small><b>'+esc(value)+'</b></div>'
      wrap('流派数据中心',
        '<div id="blCenter" class="blVersion">'+datum('流派库 · '+state.origin,p.version)+datum('适用补丁',p.gamePatch+' 常规')+
        datum('英雄 / 记录',p.base.heroes.length+' / '+p.builds.length)+datum('最近更新',p.updated)+
        datum('基础机制',p.baseVersion)+datum('规则 / 词库',p.rulesVersion+' / '+p.lexicon)+'</div>'+
        note(esc(join('应用 0.9 RC2','客户端 '+p.patch,p.season)))+
        (s.buildBook?note('本局固定在 '+esc(s.buildBook.version)+'。更新与回退从新局生效。'):'')+
        (state.notice?alert(state.notice):'')+(profileState.problem?alert(profileState.problem):'')+
        block('局内流派显示')+
        tools(Object.entries(root.HexBuildProfile.modes).map(([id,label])=>small('buildMode',label,id,profileState.mode===id)).join(''))+
        note('极简只在主动查看时展开。智能显示未满足条件，常驻保留关注摘要。均遵循局内的隐藏与安静设置。')+
        block('离线更新',small('buildBrowse','浏览流派'))+
        (builds.desktop?
          btn('buildCheck','检查并导入本地包','primary wide')+
          tools(small('buildAutomatic',state.automatic?'启动时应用已核准包 · 开':'启动时应用已核准包 · 关','',state.automatic)+
            small('buildRevert','恢复上一版','',false,!state.previous))+
          (state.pending?tools(small('buildActivate','应用已核准包','',true)+small('buildDiscard','取消待用包')):'')+
          note('只读取你选择的 .hxb 或 .json 包。开启后也只在启动时应用已核准的本地包，不联网。'):
          note('网页预览使用内置库。桌面版可以导入、核准、启用和回退本地包。'))+
        personalImpact(state.comparison)+block('依据与证据等级')+note(esc(stats.map(([name,n])=>name+' '+n).join(' · ')))+
        sourceList(p.sources)+note(esc(p.license))+
        tools(small('buildPersonal','个人玩法 · '+profileState.available.length)+small('buildOdds','抽卡试算')))
    }
    async function choose(){
      const marker=$('blCenter')
      const r=await builds.command('choose')
      if(!r)return
      if(!marker?.isConnected){await builds.command('cancel');return}
      preview=r
      const {diff,names}=r
      const group=(label,ids)=>'<details class="blSources"'+(ids.length&&ids.length<=5?' open':'')+'><summary>'+label+' · '+ids.length+'</summary>'+
        ids.map(id=>'<p>'+esc(names[id]||id)+'</p>').join('')+'</details>'
      wrap('核对本地更新',
        '<div class="blLine">'+esc(join(diff.from+' → '+diff.to,r.patch,r.updated))+'</div>'+
        group('新增',diff.added)+group('修改',diff.modified)+group('失效或待核',diff.invalidated)+group('重新启用',diff.restored)+
        group('受机制影响的内置玩法',Object.keys(diff.affected))+personalImpact(diff)+group('机制差异',diff.changed)+
        '<details class="blSources"><summary>逐条说明和来源</summary>'+r.changed.map(x=>'<article><b>'+esc(names[x.id])+
        '</b><p>'+esc(join(B.labels[x.status],x.note))+'</p>'+sourceList(x.sources)+'</article>').join('')+'</details>'+
        sourceList(r.sources,'数据包基础来源')+block('SHA-256')+'<code class="blDigest">'+esc(r.sha256)+'</code>'+
        note('摘要可核对文件是否一致。请与提供者另行公布的完整摘要核对，并确认来源可靠。')+
        check('blTrusted','我信任来源并已核对完整摘要')+tools(small('buildApply','启用新库','',true)+small('buildStage','核准后待用')+small('buildCancelPack','取消')))
    }
    async function update(op){
      const marker=$('blCenter')||$('blTrusted')||$('blRollback')
      const arg=op==='automatic'?{enabled:!builds.info().automatic}:
        ['apply','stage'].includes(op)?{trusted:$('blTrusted')?.checked,sha256:preview?.sha256}:undefined
      if(arg?.trusted===false)throw Error('请核对来源和摘要，确认后才可采用')
      await builds.command(op,arg)
      preview=null;paint()
      if(marker?.isConnected)center()
      notify(op==='cancel'?'已取消检查':'流派库 '+pack().version+' · 已更新本机设置')
    }
    function revert(){
      const {version,previousVersion,comparison}=builds.info()
      const target=Number.isSafeInteger(previousVersion)?'从 '+version+' 恢复到 '+previousVersion+'。':''
      wrap('恢复上一版',note(esc(target+'当前对局和个人记录不变。将取消待用包，下局使用上一版数据。'))+
        (comparison?.from===previousVersion&&comparison?.to===version?
          personalImpact({...comparison,from:version,to:previousVersion}):'')+
        '<div id="blRollback">'+btn('buildRollback','确认恢复','primary wide')+btn('buildCenter','保留当前版本','secondary wide')+'</div>')
    }
    const odds=root.HexBuildOddsUI.create(ui)
    const actions={
      buildBrowse:()=>browse(true),buildBack:()=>browse(false),buildPrev:()=>page(-1),buildNext:()=>page(1),
      buildHero:name=>filtered({text:name}),buildListFavorites:()=>filtered({tag:'我的收藏'}),
      buildListMine:()=>filtered({tag:'个人玩法'}),buildSee:see,buildStart:id=>{
        const src=raw(id)
        if(!src||['review','invalid'].includes(src.status))throw Error('这条记录只能在图鉴查看')
        return start(src.hero,B.idOf(src))
      },
      buildStar:id=>{star(row(id).uid);openPaths(id)},buildStarRaw:id=>{star(id);results()},
      buildStarDetails:id=>{star(id);see(id)},buildCenter:center,
      buildMode:value=>{profile.display(value);builds.preferences();paint();center()},
      buildCheck:choose,buildAutomatic:()=>update('automatic'),buildRevert:revert,buildRollback:()=>update('rollback'),
      buildApply:()=>update('apply'),buildStage:()=>update('stage'),buildActivate:()=>update('activate'),
      buildDiscard:()=>update('discard'),buildCancelPack:()=>update('cancel'),...odds
    }
    function close(){
      if(preview&&!builds.busy())builds.command('cancel').catch(ui.fail)
      preview=null
    }
    return {actions,close}
  }
  root.HexBuildLibraryUI=Object.freeze({create})
})(globalThis)
