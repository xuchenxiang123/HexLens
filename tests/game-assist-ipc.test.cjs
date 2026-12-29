'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const {EventEmitter}=require('node:events')

// 主程序和 preload 都在隔离上下文内运行。窗口、网络服务、游戏栏和剪贴板只记录模拟调用。
function harness(){
  const routes={},keys={},writes=[],launches=[]
  let win,api
  const app=Object.assign(new EventEmitter(),{
    setName(){},getPath:()=>'.',requestSingleInstanceLock:()=>true,whenReady:()=>({then:fn=>fn()})
  })
  class Window extends EventEmitter{
    constructor(){
      super()
      win=this
      this.webContents=Object.assign(new EventEmitter(),{
        mainFrame:{},setWindowOpenHandler(){},setBackgroundThrottling(){},isDestroyed:()=>false,send(){}
      })
    }
    setMenu(){} restore(){} show(){}
    isDestroyed(){return false}
    getNormalBounds(){return {}}
    loadURL(url){this.webContents.mainFrame.url=url}
  }
  const relay={
    running:false,publish(){},
    start(){this.running=true;return Promise.resolve('http://127.0.0.1:1/#test-only')},
    stop(){this.running=false}
  }
  const electron={
    app,BrowserWindow:Window,ipcMain:{handle(name,fn){routes[name]=fn}},
    globalShortcut:{register(k,fn){if(keys[k])return false;keys[k]=fn;return true},unregister(k){delete keys[k]}},
    screen:{getPrimaryDisplay:()=>({workArea:{x:0,y:0,width:1920,height:1080}})},
    session:{defaultSession:{setPermissionRequestHandler(){},setPermissionCheckHandler(){}}},
    clipboard:{writeText:url=>writes.push(url)},
    shell:{openExternal:(...args)=>launches.push(args)},
    contextBridge:{exposeInMainWorld:(_,value)=>{api=value}},
    ipcRenderer:{invoke:(name,...args)=>routes[name]({sender:win.webContents,senderFrame:win.webContents.mainFrame},...args)}
  }
  const modules={
    electron,'node:path':path,'node:url':require('node:url'),'node:fs':{readFileSync(){throw Error()},writeFileSync(){}},
    './data.js':{},'../mcp/catalog.json':{},'./game.cjs':{},'./ai.cjs':{vault(){},UserError:Error},
    './controls.cjs':require('../app/controls.cjs'),'./watcher.cjs':{},'./game-assist.cjs':{createGameAssist:()=>relay}
  }
  for(const source of ['assistant','main','preload']){
    const file=require.resolve('../app/'+source+'.cjs')
    const mod={exports:{}}
    vm.runInNewContext(fs.readFileSync(file,'utf8'),{
      module:mod,clearTimeout,clearInterval,__dirname:path.dirname(file),HEX_DATA:{augmentIds:{1:'测试'},rarities:{}},
      require:id=>{assert.ok(Object.hasOwn(modules,id),id);return modules[id]}
    })
    modules['./'+source+'.cjs']=mod.exports
  }
  return {routes,keys,api,win,relay,writes,launches,electron}
}

test('自动识别待命即可复制，IPC 只返回布尔值，启动游戏栏只使用固定协议',async()=>{
  const {routes,api,win,relay,writes,launches,electron}=harness()
  await assert.rejects(api.gameAssist('copy'),/开启本机读取与自动识别/)
  await api.permit(true,false)
  await assert.rejects(api.gameAssist('open'),/开启本机读取与自动识别/)
  await api.permit(true,true)
  const forged={sender:win.webContents,senderFrame:{url:win.webContents.mainFrame.url}}
  assert.match((await routes.gameAssist(forged,'copy')).error,/来源不受信任/)
  await assert.rejects(api.gameAssist('https://example.invalid/'),/操作无效/)
  assert.equal(relay.running,false)
  assert.equal(await api.gameAssist('copy'),true)
  assert.equal(relay.running,true)
  assert.equal(launches.length,0)
  await api.pause()
  assert.equal(relay.running,true)
  await api.gameAssist('open','https://example.invalid/')
  assert.deepEqual(launches,[['ms-gamebar://launch/activate/Microsoft.Edge.GameAssist_8wekyb3d8bbwe_App_EdgeGameAssist']])
  electron.shell.openExternal=()=>{throw Error('private')}
  await assert.rejects(api.gameAssist('open'),/Win \+ G/)
  assert.deepEqual(writes,['http://127.0.0.1:1/#test-only'])
  assert.equal(await api.gameAssist('stop'),false)
  assert.equal(relay.running,false)
})

test('自动识别关闭、窗口关闭或重载、渲染器崩溃、紧急暂停均停服务',async()=>{
  for(const stop of [
    f=>f.api.permit(true,false),f=>f.api.permit(false),
    f=>f.win.emit('close'),f=>f.win.webContents.emit('did-start-navigation'),
    f=>f.win.webContents.emit('render-process-gone'),f=>f.keys['Control+Alt+H']()
  ]){
    const f=harness()
    await f.api.permit(true,true)
    await f.api.gameAssist('copy')
    await stop(f)
    assert.equal(f.relay.running,false)
    await assert.rejects(f.api.gameAssist('copy'),/开启本机读取与自动识别/)
  }
})

test('关闭前未完成的链接不能复活或覆盖新链接，剪贴板失败自动停服务且不回传链接',async()=>{
  const {api,relay,writes,electron}=harness()
  await api.permit(true,true)
  const normal=relay.start
  let resolve
  relay.start=()=>new Promise(done=>{resolve=done})
  const old=api.gameAssist('copy')
  await api.gameAssist('stop')
  relay.start=normal
  await api.gameAssist('copy')
  resolve('stale')
  assert.equal(await old,false)
  assert.deepEqual(writes,['http://127.0.0.1:1/#test-only'])
  assert.equal(relay.running,true)
  electron.clipboard.writeText=link=>{throw Error(link)}
  await assert.rejects(api.gameAssist('copy'),e=>/未能创建或复制/.test(e.message)&&!e.message.includes('test-only'))
  assert.equal(relay.running,false)
})
