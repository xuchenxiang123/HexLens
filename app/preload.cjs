'use strict'
const {contextBridge,ipcRenderer}=require('electron')
const invoke=channel=>async (...args)=>{
  const res=await ipcRenderer.invoke(channel,...args)
  if(res.error)throw new Error(res.error)
  return res.value
}
contextBridge.exposeInMainWorld('lens',{
  builds:invoke('builds'),info:invoke('info'),lexicon:invoke('lexicon'),control:invoke('window'),permit:invoke('permit'),read:invoke('read'),scan:invoke('scan'),
  configure:invoke('key'),ask:invoke('ask'),cancel:invoke('cancel'),
  watch:invoke('watch'),update:invoke('update'),pause:invoke('pause'),copyPlan:invoke('copyPlan'),
  draft:invoke('draft'),draftPanel:invoke('draftPanel'),gameAssist:invoke('gameAssist'),saveControls:invoke('saveControls'),previewHints:invoke('previewHints'),
  on:handler=>ipcRenderer.on('event',(_e,{kind,value})=>handler(kind,value))
})

