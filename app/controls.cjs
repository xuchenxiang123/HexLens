'use strict'
// H/P/R 常驻。J 只在本次授权的自动识别期间注册，K/F/G 仍由局内场景短时申请。
const letters=['H','P','R','J','K','F','G']
function display({scale=100,lift=0,left=false,quiet=false}={}){
  if(!Number.isInteger(scale)||scale<80||scale>125||scale%5||
    !Number.isInteger(lift)||lift<0||lift>4||typeof left!=='boolean'||typeof quiet!=='boolean')
    throw Error('请选择有效的缩放与位置。')
  return {scale,lift,left,quiet}
}
const defaults=()=>({...display(),keys:Object.fromEntries(letters.map(k=>[k,'Control+Alt+'+k]))})
function validate(value){
  const keys={},used=new Set()
  for(const id of letters){
    const key=value?.keys?.[id]
    if(typeof key!=='string'||!/^Control\+(Alt|Shift)\+[A-Z]$/.test(key))throw Error('请选择有效的组合键。')
    if(used.has(key))throw Error(key.replace('Control','Ctrl')+' 重复，请为每个操作选择不同的按键。')
    used.add(key)
    keys[id]=key
  }
  return {...display(value),keys}
}
function createControls(fs,file,shortcuts,actions){
  let current=defaults(),warning='',automatic=false
  try{current=validate(JSON.parse(fs.readFileSync(file,'utf8')))}
  catch(e){if(e.code!=='ENOENT')warning='无法读取局内设置，暂用默认值。原文件未改写。'}
  const bindings=new Map()
  const held=()=>automatic?['H','P','R','J']:['H','P','R']
  function reserve(key){
    if(bindings.has(key))return true
    const invoke=()=>{
      // 按键对调后查询当前用途，已注销的旧回调不能触发新动作。
      if(bindings.get(key)!==invoke)return
      const name=held().find(id=>current.keys[id]===key)
      if(name)actions[name]()
    }
    try{
      if(!shortcuts.register(key,invoke))return false
      bindings.set(key,invoke)
      return true
    }catch{return false}
  }
  function releaseExcept(keep){
    for(const key of bindings.keys())if(!keep.has(key)){
      bindings.delete(key)
      shortcuts.unregister(key)
    }
  }
  function active(on){
    automatic=on
    const wanted=new Set(held().map(id=>current.keys[id]))
    releaseExcept(wanted)
    for(const key of wanted)reserve(key)
  }
  active(false)
  function save(opts){
    const next=validate(opts)
    const original=new Set(bindings.keys())
    const needed=new Set(held().map(id=>next.keys[id]))
    const temp=file+'.'+process.pid+'.'+Date.now()+'.tmp'
    let created=false
    try{
      // 编辑对话框已暂停观察，临时键也逐一实测。旧常驻键在写入完成前一直有效。
      const changed=letters.some(id=>next.keys[id]!==current.keys[id])
      for(const key of changed?Object.values(next.keys):[]){
        if(!reserve(key))throw Error(key.replace('Control','Ctrl')+' 已被占用或系统不允许注册，请换一个。')
      }
      try{
        const fd=fs.openSync(temp,'wx',0o600)
        created=true
        try{fs.writeFileSync(fd,JSON.stringify(next))}finally{fs.closeSync(fd)}
        fs.renameSync(temp,file)
        created=false
      }catch{
        throw Error('局内设置未保存，请检查磁盘空间和写入权限。原按键仍有效。')
      }
      current=next;warning=''
    }finally{
      if(created)try{fs.unlinkSync(temp)}catch{console.warn('局内设置临时文件清理失败')}
      releaseExcept(current===next?needed:original)
    }
  }
  const failed=()=>held().filter(id=>!bindings.has(current.keys[id]))
  return {active,save,display:()=>display(current),key:id=>current.keys[id],failed,snapshot:()=>({controls:current,warning,failed:failed()})}
}
module.exports={createControls,defaults,validate,display}
