'use strict'
const {contextBridge,ipcRenderer}=require('electron')
// 仅回传本次布局的编号，不暴露发送任意 IPC 的能力。两次帧回调也不能证明显示器可见。
let latest
contextBridge.exposeInMainWorld('ribbon',{listen:cb=>ipcRenderer.on('ribbon',(_event,payload,id)=>{
  latest=id
  cb(payload)
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(id===latest)ipcRenderer.send('ribbon-layout',id)
  }))
})})
