'use strict'
const {contextBridge,ipcRenderer}=require('electron')
// 备选席没有操作入口，页面只能接收展示行，回执只能确认同一次渲染。
contextBridge.exposeInMainWorld('draftBench',{
  onView(callback){
    ipcRenderer.on('draft-bench-view',(_event,view)=>{
      callback(view)
      ipcRenderer.send('draft-bench-drawn',view.token)
    })
  }
})
