'use strict'
// 宿主只接收主进程已核准的包。个人记录和数据包各自维护，运行中的局只引用绑定时的英雄切片。
;((root)=>{
  const B=root.HexBuildMatch,S=root.HexBuildSchema,P=root.HexBuildProfile,R=root.HexBuildRuntime
  const reference=root.HEX_LIBRARY,D=root.HEX_DATA
  const empty=()=>({origin:'内置',version:reference.version,previous:false,pending:false,automatic:false,notice:''})
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
  function rebuild(book,hero){
    // 本地复盘可被外部改写。把单英雄快照放回相同补丁的目录中校验，不用更新后的数值覆盖旧值。
    const h=reference.base.heroes.find(v=>v.name===hero)
    if(!h||book.heroId!==h.id||book.hero!==hero||!Array.isArray(book.builds)||!book.builds.length||book.builds.length>3100)
      throw Error('英雄或流派记录不完整')
    const replace=(group,rows)=>{
      if(!Array.isArray(rows)||rows.length>group.length)throw Error('快照引用无效')
      const map=new Map(rows.map(x=>[x.id,x]))
      const known=new Set(group.map(x=>x.id))
      if(map.size!==rows.length||rows.some(x=>!known.has(x.id)))throw Error('快照中有未知或重复编号')
      return [...rows,...group.filter(x=>!map.has(x.id))]
    }
    const base={...reference.base,heroes:reference.base.heroes.map(x=>x.id===h.id?{...h,spells:book.spells}:x),
      cards:replace(reference.base.cards,book.cards),items:replace(reference.base.items,book.items),
      upgrades:book.upgrades,parameters:book.parameters}
    const {version,patch,baseVersion,rulesVersion,updated,season,sources}=book
    const builtins=book.builds.filter(r=>r.status!=='custom')
    const pack={...reference,version,patch,baseVersion,rulesVersion,updated,season,sources,base,builds:builtins}
    if(book.builds.some(r=>r.hero!==hero)||new Set(book.builds.map(r=>r.id)).size!==book.builds.length)
      throw Error('快照中有跨英雄或重复的流派')
    S.validate(pack,reference,D)
    const personal=book.builds.filter(r=>r.status==='custom').map(r=>S.personal(r,pack,r).row)
    const clean=R.slice(pack,hero,personal)
    if(!same(clean.cards,book.cards)||!same(clean.items,book.items))throw Error('快照引用不完整')
    return clean
  }
  function restore(state){
    const s=structuredClone(state)
    if(!s.buildBook){
      delete s.buildInputs
      s.legacyBuilds=true
      return s
    }
    try{
      s.buildBook=rebuild(s.buildBook,s.hero)
      delete s.legacyBuilds
      delete s.buildWarning
    }catch(e){
      // 不让同名旧入口接手新版流派，也不影响已有轮次与评分。
      delete s.pathId
      delete s.buildBook
      delete s.buildInputs
      s.legacyBuilds=true
      s.buildWarning='无法核验存档中的流派，保留原选卡记录。'+e.message
    }
    return s
  }
  function create(legacy,storage,host){
    const runtime=R.create(legacy,reference),profile=P.create(storage,reference)
    let info=empty(),busy=false
    const preferences=()=>{
      const {favorites,available}=profile.state()
      runtime.use(runtime.pack(),available)
      runtime.prefer({favorites})
    }
    preferences()
    function apply(next){
      const pack=next.pack==null?reference:S.validate(next.pack,reference,D)
      if(next.version!==pack.version)throw Error('主进程数据与版本标记不一致')
      const {pack:ignored,...result}=next
      info=result
      profile.refresh(pack)
      runtime.use(pack,profile.state().available)
      runtime.prefer({favorites:profile.state().favorites})
    }
    async function command(op,arg){
      if(!host?.builds)throw Error('本地数据包管理需要桌面版')
      if(busy)throw Error('正在处理上一项操作')
      busy=true
      try{
        const result=await host.builds(op,arg)
        if(op==='choose')return result
        apply(result)
        return info
      }finally{busy=false}
    }
    async function init(){
      if(host?.builds)try{await command('read')}
      catch(e){info={...info,notice:'读取流派库失败，沿用内置版本。'+e.message}}
      return info.notice||profile.state().problem
    }
    return {...runtime,preferences,profile,command,init,info:()=>info,busy:()=>busy,desktop:!!host?.builds}
  }
  const api=Object.freeze({create,restore,rebuild})
  root.HexBuildClient=api
  if(typeof module!=='undefined')module.exports=api
  else{
    const storage={getItem:k=>root.localStorage.getItem(k),setItem:(k,v)=>root.localStorage.setItem(k,v)}
    root.HexBuilds=create(root.HexPaths,storage,root.lens)
    root.HexPaths=root.HexBuilds.paths
  }
})(globalThis)
