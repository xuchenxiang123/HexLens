'use strict'
const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('ribbon',{listen:cb=>ipcRenderer.on('ribbon',(_event,payload)=>cb(payload))})
