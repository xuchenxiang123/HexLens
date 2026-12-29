'use strict'
// 只允许在前台从系统对话框选一个本地包。渲染器不能指定文件名、缓存位置或待执行字节。
const path=require('node:path')
const {bounded,create}=require('./build-store.cjs')
const {maxBytes}=require('./build-schema.js')
const reference=require('./build-data.js')
require('./data.js')
function handler(dir,win,dialog){
  const store=create(path.join(dir,'builds-v1'),reference,globalThis.HEX_DATA)
  let selecting=false
  const active=()=>!win.isDestroyed()&&win.isVisible()&&!win.isMinimized()&&win.isFocused()
  return async(op,arg)=>{
    try{
      if(op==='read')return await store.run('read')
      if(selecting)throw Error('请先完成本次文件选择')
      if(op==='cancel')return await store.run(op)
      if(!active())throw Error('请在海斗镜主窗前台操作数据包')
      if(op==='choose'){
        selecting=true
        try{
          await store.run('cancel')
          const {canceled,filePaths}=await dialog.showOpenDialog(win,{title:'检查本地流派包',properties:['openFile'],
            filters:[{name:'海斗镜流派包',extensions:['hxb','json']}]})
          if(canceled)return null
          if(filePaths.length!==1||!/\.(hxb|json)$/i.test(filePaths[0]))throw Error('请只选一个 .hxb 或 .json 包')
          const bytes=await bounded(filePaths[0],maxBytes)
          return await store.run('check',{bytes})
        }finally{selecting=false}
      }
      if(op==='apply'||op==='stage')return await store.run(op,{sha256:arg?.sha256,trusted:arg?.trusted})
      if(op==='automatic')return await store.run(op,{enabled:arg?.enabled})
      if(['activate','discard','rollback'].includes(op))return await store.run(op)
      throw Error('没有此流派库操作')
    }catch(e){
      if(e.code)throw Error('本机文件操作失败（'+e.code+'）')
      throw e
    }
  }
}
module.exports={handler}
