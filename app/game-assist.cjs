'use strict'
const http=require('node:http')
const fs=require('node:fs')
const path=require('node:path')
const {randomBytes,createHash,timingSafeEqual}=require('node:crypto')

const host='127.0.0.1', empty='{"cards":[]}'
const text=s=>typeof s==='string'?s.slice(0,80):''

// 只复制悬浮卡片及其已显示的简评和提示。原始对局数据、进程号和窗口坐标留在主程序。
function snapshot(view){
  if(!Array.isArray(view?.cards)||!view.cards.length||view.cards.length>4)return empty
  const cards=view.cards.map(c=>({
    name:text(c?.name),value:['S','A','B','C','D','—'].includes(c?.value)?c.value:'',
    why:text(c?.why),note:text(c?.note),focus:c?.focus===true,
    rarity:['silver','gold','prismatic'].includes(c?.rarity)?c.rarity:'',
    low:c?.low===true,caution:c?.caution===true
  }))
  return JSON.stringify({cards,brief:text(view.brief),show:text(view.show)})
}

function policy(html){
  function hashes(tag){
    const re=new RegExp('<'+tag+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+tag+'>','gi')
    return Array.from(html.matchAll(re),m=>"'sha256-"+createHash('sha256').update(m[1]).digest('base64')+"'").join(' ')||"'none'"
  }
  return "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; "+
    "connect-src 'self'; script-src "+hashes('script')+'; style-src '+hashes('style')
}

function createGameAssist(){
  let current=null
  function stop(){
    const session=current
    if(!session)return
    current=null
    session.data=empty
    session.abort()
    session.server.close()
    session.server.closeAllConnections()
  }
  function publish(view){
    if(!current)return
    current.data=snapshot(view)
    current.until=Date.now()+4000
  }
  function start(){
    if(current)return current.ready
    const session={data:empty,until:0}
    session.ready=new Promise((resolve,reject)=>{
      // 服务端不把凭据写入 HTML、查询串或磁盘。浏览器只在读取卡片时发送它。
      const token=randomBytes(32).toString('base64url')
      const auth=Buffer.from('Bearer '+token)
      const html=fs.readFileSync(path.join(__dirname,'game-assist.html'),'utf8').replace(/\r\n?/g,'\n')
      const csp=policy(html)
      const server=http.createServer({maxHeaderSize:8192,requestTimeout:5000,headersTimeout:5000},(req,res)=>{
        const deny=code=>{res.writeHead(code,{'Connection':'close','Cache-Control':'no-store'});res.end()}
        const h=req.headers
        if(current!==session||req.socket.remoteAddress!==host||h.host!==session.authority||
          req.headersDistinct.host?.length!==1||
          (h.origin!==undefined&&h.origin!==session.origin)||
          (h.referer!==undefined&&h.referer!==session.origin+'/')||
          (h['sec-fetch-site']!==undefined&&!['same-origin','none'].includes(h['sec-fetch-site'])))return deny(403)
        if(req.method!=='GET'||h['transfer-encoding']!==undefined||
          (h['content-length']!==undefined&&h['content-length']!=='0'))return deny(405)
        if(req.url!=='/'&&req.url!=='/view')return deny(404)
        const page=req.url==='/'
        if(!page){
          const supplied=Buffer.from(h.authorization||'')
          if(req.headersDistinct.authorization?.length!==1||supplied.length!==auth.length||
            !timingSafeEqual(supplied,auth))return deny(401)
        }
        res.writeHead(200,{
          'Content-Type':(page?'text/html':'application/json')+'; charset=utf-8',
          'Content-Security-Policy':csp,'Referrer-Policy':'no-referrer',
          'X-Content-Type-Options':'nosniff','Cache-Control':'no-store',
          'Cross-Origin-Resource-Policy':'same-origin'
        })
        if(Date.now()>=session.until)session.data=empty
        res.end(page?html:session.data)
      })
      server.maxConnections=12
      session.server=server
      session.abort=()=>reject(Object.assign(new Error('局内面板已关闭'),{name:'AbortError'}))
      server.on('error',err=>{
        reject(err)
        if(current===session)stop()
      })
      server.once('listening',()=>{
        // Windows 下停止可能早于异步绑定完成，迟到的监听事件只关闭本轮服务。
        if(current!==session){server.close();return}
        session.authority=host+':'+server.address().port
        session.origin='http://'+session.authority
        resolve(session.origin+'/#'+token)
      })
      server.listen({host,port:0,exclusive:true})
      current=session
    })
    return session.ready
  }
  return {start,stop,publish}
}
module.exports={createGameAssist}
