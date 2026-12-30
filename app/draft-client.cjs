'use strict'
// 仅供已获本次授权的主进程使用。没有通用 URL、请求参数、文件路径或鉴权信息的 IPC。
const fs=require('node:fs/promises')
const path=require('node:path')
const https=require('node:https')
const {execFile}=require('node:child_process')
const phasePath='/lol-gameflow/v1/gameflow-phase'
const heroPath='/lol-champ-select/v1/current-champion'
const benchPath='/lol-champ-select/v1/session'
class DraftIssue extends Error{}

// 按当前 Windows 会话和客户端文件名定位安装目录。只在首次连接或断开后查找，
// 不获取命令行或游戏进程内容。多个客户端不猜测归属，网络盘不参与发现。
const locateScript=String.raw`$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$session=[Diagnostics.Process]::GetCurrentProcess().SessionId
$client=@(Get-CimInstance -ClassName Win32_Process -Filter "Name='LeagueClient.exe' AND SessionId=$session" -Property ProcessId,ExecutablePath)
if ($client.Count -ne 1) { return }
$exe=$client[0].ExecutablePath
if (!$exe -or $exe -notmatch '^[A-Za-z]:\\') { return }
$root=[IO.DriveInfo]::new([IO.Path]::GetPathRoot($exe))
if ($root.DriveType -ne [IO.DriveType]::Fixed) { return }
[Console]::WriteLine((@{pid=[int64]$client[0].ProcessId;exe=$exe}|ConvertTo-Json -Compress))`
function location(value){
  const {pid,exe}=value||{}
  if(!Number.isSafeInteger(pid)||pid<=0||typeof exe!=='string'||exe.length>2048||
    !/^[A-Za-z]:\\[^\x00-\x1f/:*?"<>|]+\\LeagueClient\.exe$/i.test(exe)||
    path.win32.normalize(exe)!==exe)throw new DraftIssue('client')
  return {pid,file:path.win32.join(path.win32.dirname(exe),'lockfile')}
}
function discover(signal){
  const powershell=path.win32.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe')
  return new Promise((resolve,reject)=>{
    execFile(powershell,['-NoLogo','-NoProfile','-NonInteractive','-Command',locateScript],
      {windowsHide:true,shell:false,signal,timeout:4800,maxBuffer:16384,encoding:'utf8'},(error,stdout)=>{
        if(error)return reject(new DraftIssue('discovery'))
        if(!stdout.trim())return reject(new DraftIssue('client'))
        try{resolve(location(JSON.parse(stdout)))}
        catch{reject(new DraftIssue('discovery'))}
      })
  })
}
async function readLocal(file){
  const entry=await fs.lstat(file)
  if(!entry.isFile()||entry.isSymbolicLink()||entry.size>512||
    (await fs.realpath(file)).toLowerCase()!==file.toLowerCase())throw new DraftIssue('connection')
  const handle=await fs.open(file,'r')
  const buffer=Buffer.alloc(513)
  try{
    const {bytesRead}=await handle.read(buffer,0,buffer.length,0)
    if(bytesRead!==entry.size||bytesRead>512)throw new DraftIssue('connection')
    return buffer.subarray(0,bytesRead)
  }catch(e){buffer.fill(0);throw e}
  finally{await handle.close()}
}
function credentials(bytes,pid){
  // 只接受本次定位的客户端实例。只读 HTTPS 端口，主机始终固定为 IPv4 回环。
  try{
    const fields=/^LeagueClient:([1-9]\d{0,9}):([1-9]\d{3,4}):([A-Za-z0-9+_\/=-]{8,256}):https(?:\r?\n)?$/i.exec(bytes.toString('latin1'))
    if(!fields||Number(fields[1])!==pid||+fields[2]<1024||+fields[2]>65535)throw new DraftIssue('connection')
    return {port:+fields[2],auth:'riot:'+fields[3]}
  }finally{bytes.fill(0)}
}
// 只取公开备选席的两种已知格式。不以队伍、交换请求或英雄库存推测备选。
function benchIds(session){
  if(session?.benchEnabled===false)return []
  if(session?.benchEnabled!==true)throw new DraftIssue('invalid')
  function ids(list,objects){
    if(!Array.isArray(list)||list.length>32)throw new DraftIssue('invalid')
    const result=[]
    for(const item of list){
      const id=objects?item?.championId:item
      if(!Number.isSafeInteger(id)||id<=0||id>2147483647||result.includes(id))throw new DraftIssue('invalid')
      result.push(id)
    }
    return result
  }
  const list=session.benchChampions===undefined?null:ids(session.benchChampions,true)
  const values=session.benchChampionIds===undefined?null:ids(session.benchChampionIds,false)
  if(!list&&!values||list&&values&&JSON.stringify(list)!==JSON.stringify(values))throw new DraftIssue('invalid')
  return list||values
}
function fetchValue(options,signal,get=https.get){
  return new Promise((resolve,reject)=>{
    const bench=options.path===benchPath,chunks=[]
    let req,done=false
    const finish=(error,data)=>{
      if(done)return
      done=true
      if(bench)for(const chunk of chunks)chunk.fill(0)
      clearTimeout(timer)
      if(error){req?.destroy();reject(new DraftIssue(error))}
      else resolve(data)
    }
    const timer=setTimeout(()=>finish('timeout'),bench?400:1350)
    // 不使用全局代理或重定向。严格校验证书，错误仅传出预定义分类。
    try{
      req=get({...options,signal,hostname:'127.0.0.1',family:4,method:'GET',
        rejectUnauthorized:true,headers:{Accept:'application/json'},maxHeaderSize:8192},res=>{
        res.on('error',()=>finish('connection'))
        res.on('aborted',()=>finish('connection'))
        if(res.statusCode===404&&options.path===heroPath)return finish('missing')
        if(res.statusCode!==200)return finish(res.statusCode===401||res.statusCode===403?'auth':'endpoint')
        let size=0
        res.on('data',chunk=>{
          if(done)return
          size+=chunk.length
          if(size>(bench?131072:1024)){
            if(bench)chunk.fill(0)
            return finish('invalid')
          }
          chunks.push(chunk)
        })
        res.on('end',()=>{
          if(done)return
          const payload=Buffer.concat(chunks)
          try{
            const value=JSON.parse(payload.toString('utf8'))
            // 会话原文和其他字段止于本机请求边界，只交出校验后的编号。
            finish('',bench?benchIds(value):value)
          }catch{finish('invalid')}
          finally{if(bench)payload.fill(0)}
        })
      })
      req.on('error',e=>finish(/CERT|TLS|SSL|SELF_SIGNED|ISSUER|UNABLE_TO_VERIFY/.test(e.code||'')?'certificate':'connection'))
    }catch{finish('connection')}
  })
}
function createClient({locate=discover,read=readLocal,request=fetchValue,
  loadCa=()=>fs.readFile(path.join(__dirname,'riotgames.pem'))}={}){
  let target,agent,ca,benchReady=false
  function close(){
    target=null;benchReady=false
    agent?.destroy()
    agent=null
  }
  async function sample(signal){
    benchReady=false
    try{
      signal.throwIfAborted()
      const current=target||await locate(signal)
      signal.throwIfAborted()
      target=current
      if(!ca)ca=await loadCa()
      signal.throwIfAborted()
      const connection=credentials(await read(current.file),current.pid)
      signal.throwIfAborted()
      // 每轮只同时保留一个请求，不缓存口令。停止时销毁空闲连接及在途请求。
      agent??=new https.Agent({keepAlive:true,maxSockets:1,maxFreeSockets:1,maxCachedSessions:0,timeout:4000})
      const get=endpoint=>request({...connection,agent,ca,path:endpoint},signal)
      const readPhase=async()=>{
        const value=await get(phasePath)
        signal.throwIfAborted()
        if(typeof value!=='string'||!/^[A-Za-z]{1,48}$/.test(value))throw new DraftIssue('invalid')
        return value
      }
      const phase=await readPhase()
      if(phase!=='ChampSelect')return {phase}
      let id
      try{id=await get(heroPath)}
      catch(e){
        // 两次 GET 之间可能已开局。仅本人英雄接口返回 404 时复查一次阶段，
        // 阶段仍是选人就按技术故障处理，不能凭 404 判断已开局或沿用旧英雄。
        if(!(e instanceof DraftIssue)||e.message!=='missing'||signal.aborted)throw e
        const currentPhase=await readPhase()
        if(currentPhase==='ChampSelect')throw new DraftIssue('endpoint')
        return {phase:currentPhase}
      }
      signal.throwIfAborted()
      if(!Number.isSafeInteger(id)||id<0)throw new DraftIssue('invalid')
      benchReady=true
      return {phase,id}
    }catch(e){
      close()
      throw e instanceof DraftIssue?e:new DraftIssue('connection')
    }
  }
  async function bench(signal){
    // 先得到本轮本人英雄，再在原有轮询间隔内读取备选。不缓存临时凭据，不因此重连。
    if(!benchReady||!target||!agent||!ca)throw new DraftIssue('connection')
    benchReady=false
    const current=target
    signal.throwIfAborted()
    const connection=credentials(await read(current.file),current.pid)
    signal.throwIfAborted()
    if(target!==current||!agent)throw new DraftIssue('connection')
    return request({...connection,agent,ca,path:benchPath},signal)
  }
  return {sample,bench,close}
}
module.exports={createClient,DraftIssue,location,fetchValue,benchIds}
