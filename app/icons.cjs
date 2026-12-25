'use strict'
// 图标只在主进程做局部形状、色度比对。词条、统计和原始像素不会进入特征索引。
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
const windows=[]
for(const side of [33,35])for(const dy of [0,-1.15,-2.45])for(const dx of [0,-1.25,1.25]){
  const coord=offset=>Array.from({length:16},(_,i)=>{
    const v=(i-7.5)*side/16+15.5+offset
    return [Math.floor(v)+4,v-Math.floor(v)]
  })
  const xx=coord(dx),yy=coord(dy)
  windows.push(Array.from({length:256},(_,i)=>{
    const [x,a]=xx[i%16],[y,b]=yy[i>>4]
    return [y*40+x,(1-a)*(1-b),a*(1-b),(1-a)*b,a*b]
  }))
}
function createMatcher(index,entries){
  const templates=prepare(index,entries)
  const signal=new Float32Array(40*40),gray=new Float32Array(256),tmp=new Float32Array(256)
  const vector=new Float32Array(dimension),best=new Float32Array(templates.length)
  return function match(encoded){
    if(typeof encoded!=='string'||encoded.length!==4096||!/^[A-Za-z0-9+/]+$/.test(encoded))return null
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
    for(const window of windows){
      for(let i=0;i<256;i++){
        const p=window[i],j=p[0]
        gray[i]=signal[j]*p[1]+signal[j+1]*p[2]+signal[j+40]*p[3]+signal[j+41]*p[4]
      }
      if(!project(gray,vector,tmp))continue
      for(let i=0;i<templates.length;i++){
        const ref=templates[i].vector
        let dot=0
        for(let n=0;n<dimension;n++)dot+=vector[n]*ref[n]
        if(dot>best[i])best[i]=dot
      }
    }
    let first=-1,second=-1,top=-1
    for(let i=0;i<templates.length;i++){
      const ref=templates[i].tone
      const diff=Math.abs(ref[0]-tone[0])+Math.abs(ref[1]-tone[1])+.5*Math.abs(ref[2]-tone[2])+.25*Math.abs(ref[3]-tone[3])
      const score=best[i]-Math.min(.08,diff*.00065)
      if(score>first){second=first;first=score;top=i}
      else if(score>second)second=score
    }
    if(top<0||first<.84)return null
    const names=templates[top].names
    const margin=first-second
    // 相近轮廓可能只差一个色阶，相关度和领先幅度必须同时达标。并列或同图不自动取第一项。
    const strong=first>=.915&&margin>=(first>=.96 ? .012:.018)
    return {names,score:first,margin,strong}
  }
}
module.exports={createMatcher,encodeBitmap,decodeIcon}
