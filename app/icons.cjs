'use strict'
// 图标只在主进程做局部形状、色度比对。词条、统计和原始像素不会进入特征索引。
const {createHash}=require('node:crypto')
const size=16, dimension=124
const basis=Array.from({length:size},(_,u)=>Float32Array.from({length:size},
  (_,x)=>Math.cos(Math.PI*(x+.5)*u/size)*(u?1:Math.SQRT1_2)))
const modes=Array.from({length:256},(_,i)=>[i>>4,i&15])
  .sort(([a,b],[c,d])=>a*a+b*b-c*c-d*d).slice(1,dimension+1)

// 去除直流分量后保留低、中频形状，减弱视频压缩、背景亮度及细小文字的影响。
function project(gray,out,tmp){
  for(let y=0;y<16;y++)for(let u=0;u<16;u++){
    let total=0
    const weight=basis[u]
    for(let x=0;x<16;x++)total+=gray[y*16+x]*weight[x]
    tmp[y*16+u]=total
  }
  let norm=0
  for(let i=0;i<dimension;i++){
    const [v,u]=modes[i],weight=basis[v]
    let total=0
    for(let y=0;y<16;y++)total+=tmp[y*16+u]*weight[y]
    out[i]=total
    norm+=total*total
  }
  if(norm<1e5)return false
  const inv=1/Math.sqrt(norm)
  for(let i=0;i<dimension;i++)out[i]*=inv
  return true
}

function color(bytes,step){
  let mass=0,rb=0,mg=0,sat=0,purple=0
  for(let i=0;i<bytes.length;i+=step){
    // Electron 返回预乘 alpha 的 BGRA，屏幕采样固定为 RGB。
    const r=bytes[i+(step===4?2:0)],g=bytes[i+1],b=bytes[i+(step===4?0:2)]
    const light=(r+2*g+b)*.25
    if(light<65)continue
    const x=r-b,y=(r+b)*.5-g
    mass+=light;rb+=x;mg+=y;sat+=Math.abs(x)+Math.abs(y)
    if(y>18)purple+=light
  }
  if(!mass)return null
  const clamp=n=>Math.max(-127,Math.min(127,Math.round(n*128/mass)))
  return [rb,mg,sat,purple].map(clamp)
}

function encodeBitmap(bytes,side){
  if(!Number.isInteger(side)||side<16||side>512||side%16||bytes.length!==side*side*4)
    throw new Error('图标尺寸无效。')
  const factor=side/16,gray=new Float32Array(256)
  for(let y=0;y<side;y++)for(let x=0;x<side;x++){
    const i=(y*side+x)*4
    gray[Math.floor(y/factor)*16+Math.floor(x/factor)]+=(bytes[i]+bytes[i+1]*2+bytes[i+2])/(4*factor*factor)
  }
  const signature=new Float32Array(dimension),tone=color(bytes,4)
  if(!tone||!project(gray,signature,new Float32Array(256)))throw new Error('图标缺少有效的形状信息。')
  const result=Buffer.alloc(128)
  for(let i=0;i<dimension;i++)result.writeInt8(Math.round(signature[i]*127),i)
  tone.forEach((n,i)=>result.writeInt8(n,i+dimension))
  return result.toString('base64')
}
function decodeIcon(png){
  const image=require('electron').nativeImage.createFromBuffer(png)
  const {width,height}=image.getSize()
  if(image.isEmpty()||width!==height)throw new Error('图标解码失败。')
  return encodeBitmap(image.toBitmap(),width)
}

function prepare(index,entries){
  const names=new Map(entries.map(e=>[e.id,e.name]))
  return index.groups.map(group=>{
    const bytes=Buffer.from(group.feature,'base64')
    const vector=Float32Array.from({length:dimension},(_,i)=>bytes.readInt8(i))
    const length=Math.hypot(...vector)
    if(!length)throw new Error('图标特征损坏。')
    for(let i=0;i<dimension;i++)vector[i]/=length
    return {names:group.ids.map(id=>names.get(id)),vector,tone:[...new Int8Array(bytes.subarray(dimension))]}
  })
}

// 32×32 截块保留边缘余量。只在小范围校正图标相对卡框的偏移，不搜索全屏。
const windows=[],boardWindows=[]
function addWindow(target,side,dx,dy){
  const coord=offset=>Array.from({length:16},(_,i)=>{
    const v=(i-7.5)*side/16+15.5+offset
    return [Math.floor(v)+4,v-Math.floor(v)]
  })
  const xx=coord(dx),yy=coord(dy)
  target.push(Array.from({length:256},(_,i)=>{
    const [x,a]=xx[i%16],[y,b]=yy[i>>4]
    return [y*40+x,(1-a)*(1-b),a*(1-b),(1-a)*b,a*b]
  }))
}
// 计分板小图标单独校正四个方向的取样与边缘，不扩大卡面搜索范围。
for(const side of [33,35])for(const dy of [0,-1.15,-2.45])for(const dx of [0,-1.25,1.25])
  addWindow(windows,side,dx,dy)
for(const side of [33,35,36,38]){
  const offsets=side===38?[0,-1,1]:[0,-1,1,-2,2]
  for(const dx of offsets)for(const dy of offsets)addWindow(boardWindows,side,dx,dy)
}
// 只复用确定性的比对计算。键为本次采样的完整摘要，不保留原像素、卡位或帧序号。
// 卡面与计分板各保留至多一排。即使命中，外层仍要核对本帧文字、时间、位置和连续观察。
function recentTiles(capacity,compare){
  const cache=new Map()
  function match(encoded){
    if(typeof encoded!=='string'||encoded.length!==4096||!/^[A-Za-z0-9+/]+$/.test(encoded))return null
    const key=createHash('sha256').update(encoded,'ascii').digest('base64')
    let result=cache.get(key)
    if(result===undefined){
      result=compare(encoded)
      if(cache.size===capacity)cache.delete(cache.keys().next().value)
    }else cache.delete(key)
    cache.set(key,result)
    if(!result)return null
    return {...result,names:[...result.names],...(result.review?{review:[...result.review]}:{})}
  }
  match.clear=()=>cache.clear()
  return match
}
function createMatcher(index,entries){
  const templates=prepare(index,entries)
  // 同一幅图可能对应不同资源路径。计分板按实际特征合并，卡面仍按原逻辑核对文字。
  const shared=new Map()
  for(const {feature,ids} of index.groups){
    if(!shared.has(feature))shared.set(feature,new Set())
    for(const id of ids)shared.get(feature).add(id)
  }
  const board=shared.size===templates.length?templates:
    prepare({groups:Array.from(shared,([feature,ids])=>({feature,ids:[...ids]}))},entries)
  const signal=new Float32Array(40*40),gray=new Float32Array(256),tmp=new Float32Array(256)
  const vector=new Float32Array(dimension),best=new Float32Array(templates.length)
  function compare(encoded,samples,refs=templates){
    const pixels=Buffer.from(encoded,'base64')
    const tone=color(pixels,3)
    if(!tone)return null
    let min=255,max=0
    for(let i=0;i<1024;i++){
      const j=i*3,light=(pixels[j]+2*pixels[j+1]+pixels[j+2])*.25
      signal[((i>>5)+4)*40+4+(i&31)]=light
      min=Math.min(min,light);max=Math.max(max,light)
    }
    if(max-min<55)return null
    best.fill(-1)
    for(const window of samples){
      for(let i=0;i<256;i++){
        const p=window[i],j=p[0]
        gray[i]=signal[j]*p[1]+signal[j+1]*p[2]+signal[j+40]*p[3]+signal[j+41]*p[4]
      }
      if(!project(gray,vector,tmp))continue
      // 每次读一个采样分量，同时累加三份模板。每个点积仍按原顺序求和，
      // 末尾不足三份走同一精度的单模板路径，避免改变相近图案的分差和阈值。
      let i=0
      for(;i+2<refs.length;i+=3){
        const a=refs[i].vector,b=refs[i+1].vector,c=refs[i+2].vector
        let x=0,y=0,z=0
        for(let n=0;n<dimension;n++){
          const v=vector[n]
          x+=v*a[n];y+=v*b[n];z+=v*c[n]
        }
        if(x>best[i])best[i]=x
        if(y>best[i+1])best[i+1]=y
        if(z>best[i+2])best[i+2]=z
      }
      for(;i<refs.length;i++){
        const ref=refs[i].vector
        let dot=0
        for(let n=0;n<dimension;n++)dot+=vector[n]*ref[n]
        if(dot>best[i])best[i]=dot
      }
    }
    let first=-1,second=-1,top=-1
    for(let i=0;i<refs.length;i++){
      const ref=refs[i].tone
      const diff=Math.abs(ref[0]-tone[0])+Math.abs(ref[1]-tone[1])+.5*Math.abs(ref[2]-tone[2])+.25*Math.abs(ref[3]-tone[3])
      const score=best[i]-Math.min(.08,diff*.00065)
      best[i]=score
      if(score>first){second=first;first=score;top=i}
      else if(score>second)second=score
    }
    if(top<0||first<.84)return null
    const names=refs[top].names
    const margin=first-second
    // 相近轮廓可能只差一个色阶，相关度和领先幅度必须同时达标。并列或同图不自动取第一项。
    const strong=first>=.915&&margin>=(first>=.96 ? .012:.018)
    if(samples===boardWindows&&!strong&&first>=.90&&margin<.018){
      // 近似图案只作为人工备选，不把低置信度结果交给自动记录。
      const choices=refs.flatMap((r,i)=>i!==top&&first-best[i]<.018?r.names:[])
      if(choices.length)return {names,score:first,margin,strong,review:[...new Set([...names,...choices])]}
    }
    return {names,score:first,margin,strong}
  }
  const match=recentTiles(4,encoded=>compare(encoded,windows))
  match.board=recentTiles(5,encoded=>{
    const result=compare(encoded,boardWindows,board)
    // 小图标的重采样会降低相关度。仅在唯一卡名且明显领先时接纳，仍要过同一格的多帧核验。
    if(result?.names.length===1&&result.score>=.90&&result.margin>=.05)result.strong=true
    return result
  })
  const clearCards=match.clear
  match.clear=()=>{
    clearCards();match.board.clear()
    signal.fill(0);gray.fill(0);tmp.fill(0);vector.fill(0);best.fill(0)
  }
  return match
}
module.exports={createMatcher,encodeBitmap,decodeIcon}
