'use strict'
// 主进程唯一写入者。先保存获准的完整包，再一次性切换索引。预览、审批与实际切换绑定同一组字节。
const path=require('node:path')
const fs=require('node:fs/promises')
const {randomUUID}=require('node:crypto')
const S=require('./build-schema.js'),P=require('./build-package.cjs')
const bundled='bundled'
const hash=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s)
const initial=()=>({active:bundled,previous:null,pending:null,automatic:false})
const reason=e=>e.code?'本机文件操作失败（'+e.code+'）':e.message
async function bounded(file,limit,io=fs){
  const info=await io.lstat(file)
  if(!info.isFile()||info.isSymbolicLink()||info.size>limit||!info.size)throw Error('请选择大小有效的普通文件')
  const h=await io.open(file,'r')
  try{
    const size=(await h.stat()).size
    if(info.size!==size)throw Error('读取时文件已改变，请重新检查')
    const bytes=Buffer.alloc(size+1)
    let offset=0
    while(offset<bytes.length){
      const {bytesRead}=await h.read(bytes,offset,bytes.length-offset,offset)
      if(!bytesRead)break
      offset+=bytesRead
    }
    if(offset!==size)throw Error('文件长度发生变化，请重新检查')
    return bytes.subarray(0,size)
  }finally{await h.close()}
}
function create(dir,reference,data,io=fs){
  const file=ref=>path.join(dir,ref+'.hxb')
  const index=path.join(dir,'state.json')
  let previousVersion=null,comparison=null
  // 主进程只提供两版公开机制的差异。个人行保留在渲染进程，既不参与包校验也不写入索引。
  const changes=({from,to,changed,upgradeLinks})=>({from,to,changed,...(upgradeLinks?{upgradeLinks}:{})})
  let state=initial(),pack=reference,staged=null,loaded=false,notice='',chain=Promise.resolve()
  function serial(work){
    const next=chain.then(work,work)
    chain=next.then(()=>undefined,()=>undefined)
    return next
  }
  async function atomic(dest,bytes){
    await io.mkdir(dir,{recursive:true,mode:0o700})
    const name=dest+'.'+randomUUID()+'.part'
    const h=await io.open(name,'wx',0o600)
    try{
      try{await h.writeFile(bytes);await h.sync()}finally{await h.close()}
      const readback=await bounded(name,S.maxBytes,io)
      if(!bytes.equals(readback))throw Error('写入后校验失败')
      await io.rename(name,dest)
    }catch(e){
      try{await io.unlink(name)}catch(cleanup){if(cleanup.code!=='ENOENT')notice='临时文件清理失败，请检查本机权限'}
      throw e
    }
  }
  async function load(ref){
    if(ref===bundled)return reference
    if(!hash(ref))throw Error('本机流派索引无效')
    const bytes=await bounded(file(ref),S.maxBytes,io)
    if(P.digest(bytes)!==ref)throw Error('获准的流派包已改变')
    return P.decode(bytes,reference,data)
  }
  async function commit(next,current=pack,diff){
    const before=state
    const compared=current===pack?comparison:changes(diff||P.compare(pack,current))
    await atomic(index,Buffer.from(JSON.stringify(next)))
    previousVersion=!next.previous?null:next.previous===before.active?pack.version:previousVersion
    state=next;pack=current;comparison=compared;staged=null;notice=''
    // 仅清理本模块刚刚替换的已知缓存，不扫描或删除用户导入的原文件。
    for(const ref of [before.active,before.previous,before.pending]){
      if(!hash(ref)||[state.active,state.previous,state.pending].includes(ref))continue
      try{await io.unlink(file(ref))}catch(e){if(e.code!=='ENOENT')notice='已应用，旧缓存未清理（'+e.code+'）'}
    }
  }
  async function checkPrevious(){
    if(!state.previous)return
    // 内置引用会随程序更新移动。本地索引仍指向 bundled 时，不能把同一版冒充可回退的旧版。
    if(pack.version<=reference.version){
      state.previous=null
      return
    }
    try{
      const candidate=await load(state.previous)
      if(candidate.version>=pack.version||candidate.version<reference.version)throw Error('超出当前可恢复范围')
      previousVersion=candidate.version
      comparison=changes(P.compare(candidate,pack))
    }catch(e){
      // 已启用的包仍然有效。只更正本次可选的回退目标，不改写用户文件或自动换包。
      state.previous=bundled
      previousVersion=reference.version
      comparison=changes(P.compare(reference,pack))
      notice='上版无法恢复，可改用内置库 '+previousVersion+'。'+reason(e)
    }
  }
  async function activate(){
    if(!state.pending)throw Error('没有已核准的待用包')
    const next=await load(state.pending)
    const diff=P.upgrade(pack,next)
    await commit({...state,active:state.pending,previous:state.active,pending:null},next,diff)
  }
  async function init(){
    if(loaded)return
    try{
      const raw=await bounded(index,2048,io)
      const t=JSON.parse(raw.toString('utf8'))
      if(!t||!(hash(t.active)||t.active===bundled)||!(hash(t.previous)||[bundled,null].includes(t.previous))||
        !(hash(t.pending)||t.pending===null)||typeof t.automatic!=='boolean')throw Error('本机索引格式错误')
      state={active:t.active,previous:t.previous,pending:t.pending,automatic:t.automatic}
    }catch(e){
      if(e.code!=='ENOENT')notice='本机索引不可读，沿用内置库。'+reason(e)
    }
    try{
      const current=await load(state.active)
      if(current.version<reference.version)throw Error('内置库已升级')
      pack=current
    }catch(e){
      notice='当前包无效，已回退。'+reason(e)
      const prior=state.previous
      state=initial()
      if(prior){
        try{
          const fallback=await load(prior)
          if(fallback.version>=reference.version){pack=fallback;state.active=prior}
        }catch(err){notice+=' 上版也不可读，沿用内置库。'+reason(err)}
      }
    }
    await checkPrevious()
    if(state.automatic&&state.pending){
      try{await activate()}
      catch(e){notice='已核准包未生效，仍用原版。'+reason(e)}
    }
    loaded=true
  }
  const status=()=>({version:pack.version,origin:state.active===bundled?'内置':'本地核准',
    previous:!!state.previous,previousVersion,comparison,pending:!!state.pending,automatic:state.automatic,notice,
    pack:state.active===bundled?null:pack})
  async function dispatch(op,arg={}){
    await init()
    if(op==='read')return status()
    if(op==='check'){
      staged=null
      const bytes=Buffer.from(arg.bytes)
      const candidate=P.decode(bytes,reference,data)
      const diff=P.upgrade(pack,candidate)
      const sha256=P.digest(bytes)
      staged={sha256,bytes,candidate}
      const names=new Map(candidate.builds.map(r=>[r.id,r.hero+' · '+r.name]))
      const changedIds=new Set([...diff.added,...diff.invalidated,...diff.restored,...diff.modified,...Object.keys(diff.affected)])
      return {sha256,diff,names:Object.fromEntries([...changedIds].map(id=>[id,names.get(id)])),
        updated:candidate.updated,version:candidate.version,patch:candidate.gamePatch,sources:candidate.sources,
        changed:candidate.builds.filter(r=>changedIds.has(r.id)).map(r=>({id:r.id,status:r.status,note:r.history.at(-1).note,sources:r.sources}))}
    }
    if(op==='apply'||op==='stage'){
      if(!staged||arg.sha256!==staged.sha256||arg.trusted!==true)throw Error('请先检查本地包并确认来源与完整摘要')
      const {sha256,bytes,candidate}=staged
      const diff=P.upgrade(pack,candidate)
      await atomic(file(sha256),bytes)
      if(op==='apply')await commit({...state,active:sha256,previous:state.active,pending:null},candidate,diff)
      else await commit({...state,pending:sha256})
    }else if(op==='automatic'){
      if(typeof arg.enabled!=='boolean')throw Error('请明确选择是否启动时应用')
      await commit({...state,automatic:arg.enabled})
    }else if(op==='activate')await activate()
    else if(op==='discard')await commit({...state,pending:null})
    else if(op==='cancel')staged=null
    else if(op==='rollback'){
      if(!state.previous)throw Error('没有可恢复的上一版')
      const previous=await load(state.previous)
      if(previous.version!==previousVersion||previous.version>=pack.version||previous.version<reference.version)
        throw Error('可恢复版本已变化，请重新核对')
      await commit({...state,previous:null,active:state.previous,pending:null},previous)
    }else throw Error('没有此流派库操作')
    return status()
  }
  return {run:(op,arg)=>serial(()=>dispatch(op,arg))}
}
module.exports={create,bounded}
