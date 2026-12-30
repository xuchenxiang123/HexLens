'use strict'
const {contextBridge,ipcRenderer}=require('electron')
// 独立浮层只接收已经计算好的当前英雄摘要，不暴露主窗、读取、文件或网络入口。
contextBridge.exposeInMainWorld('draftPanel',{
  onView(callback){
    ipcRenderer.on('draft-panel-view',(_event,view)=>{
      callback(view)
      ipcRenderer.send('draft-panel-drawn',view.token)
    })
  },
  act({token,action,id}){ipcRenderer.send('draft-panel-click',{token,action,id})}
})
