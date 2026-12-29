'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {join}=require('node:path')
const {version}=require('../app/package.json')
test('桌面、单文件预览、原生层和全屏测试窗口使用相同版本标识',()=>{
  const label=version.replace(/\.0(?:-(rc|dev)\.(\d+))?$/,(_,kind,n)=>kind?' '+kind.toUpperCase()+n:'')
  const read=file=>readFileSync(join(__dirname,'..',file),'utf8')
  const expected=new Map([
    ['app/index.html',['<title>海斗镜 '+label+' · HexLens</title>']],
    ['app/ui.js',['<span>HEXLENS </span>'+label+'</em>']],
    ['app/native.cs',['Caption="HexLens '+label+'"']],
    ['tests/fullscreen-fixture.cs',['Caption="HexLens '+label+' DXGI fullscreen test"','"HexLens '+label+'    /    D3D11']],
    ['tests/fullscreen-readback.ps1',['"LensFullscreen","HexLens '+label+' DXGI fullscreen test"','"powershell","HexLens '+label+'"']],
    ['tests/fullscreen-e2e.cjs',['海斗镜 '+label+' · 内瑟斯 · 全屏验证']]
  ])
  for(const [file,pieces] of expected){
    const text=read(file)
    for(const value of pieces)assert.ok(text.includes(value),file+' 未同步版本 '+label)
  }
})
