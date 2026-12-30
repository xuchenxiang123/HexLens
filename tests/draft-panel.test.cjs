'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {EventEmitter}=require('node:events')
const {placement,benchPlacement,validModel,create}=require('../app/draft-panel.cjs')
const rect={x:-1680,y:-100,width:1280,height:720}
const work={x:-1920,y:-200,width:1920,height:1080}
const ready={hero:'艾希',state:'ready',token:1,band:'全体',bandKey:'all',tier:'',version:'16.24',date:'2026-12-23',
  games:50,rate:0,rank:null,total:173,selected:'',message:'',
  paths:[{id:'ashe',name:'大法师居家办公',tip:'',evidence:'社区案例',terms:[{label:'必需强化',value:'大法师',cls:'pkCard'}]}]}

test('选人面板在 5 档缩放、两侧和跨屏时留在客户区与工作区交集，不能遮住正中间',()=>{
  for(const [width,height] of [[1024,576],[1280,720],[1366,768],[1600,900],[1920,1080],[2560,1440],[3840,2160]]){
    for(const dpi of [1,1.25,1.5,1.75,2]){
      for(const left of [false,true]){
        const client={x:-4200,y:-50,width:Math.round(width/dpi),height:Math.round(height/dpi)}
        const b=placement(client,{x:-4300,y:-100,width:4250,height:2400},left)
        assert.ok(b&&b.width/b.zoom>=286&&b.height/b.zoom>=280)
        assert.ok(b.x>=client.x+7&&b.x+b.width<=client.x+client.width-7)
        assert.ok(b.y>=client.y&&b.y+b.height<=client.y+client.height)
        assert.ok(left?b.x+b.width<client.x+client.width/2:b.x>client.x+client.width/2)
      }
    }
  }
  const clipped=placement({...rect,x:-610,y:-300},work)
  assert.ok(clipped.x+clipped.width<0&&clipped.y>=work.y)
  for(const client of [{...rect,y:900},{...rect,x:-340},{...rect,width:NaN},{...rect,height:205}])
    assert.equal(placement(client,work),null)
})

test('只接受当前英雄的展示字段，零胜率不丢失，重复流派、越界和附带笔记拒绝',()=>{
  assert.ok(validModel(ready,'艾希'))
  assert.ok(validModel({...ready,rate:null,games:null},'艾希'))
  for(const change of [{state:'unknown'},{tier:'T0'},{bandKey:'high'},{token:0},{hero:'锤石'},{rate:101},{rate:-1},{games:1.2},
    {paths:[...ready.paths,...ready.paths]},{selected:'other'},{notes:[]},{paths:[{...ready.paths[0],raw:{}}]},
    {paths:[{...ready.paths[0],terms:[{...ready.paths[0].terms[0],source:'hidden'}]}]}])
    assert.equal(validModel({...ready,...change},'艾希'),false)
  const blank={...ready,hero:'',state:'waiting',paths:[],games:null,rate:null}
  assert.ok(validModel(blank,''))
  assert.equal(validModel({...blank,paths:ready.paths},''),false)
  assert.equal(validModel({...blank,games:50},''),false)
})

// 进程和窗口替身只测试协议。实际页面与两套隔离预载由 draft-panel-smoke 单独运行。
function fixture(t,platform='win32'){
  const ipcMain=new EventEmitter(),windows=[],events=[],anchors=[],covers=[]
  let permitted=true
  class Window extends EventEmitter{
    constructor(opts){
      super();windows.push(this)
      assert.equal(opts.focusable,false)
      assert.equal(opts.webPreferences.sandbox,true)
      assert.equal(opts.webPreferences.nodeIntegration,false)
      assert.equal(opts.webPreferences.contextIsolation,true)
      this.box={};this.views=[]
      this.webContents=Object.assign(new EventEmitter(),{
        session:{setPermissionRequestHandler(){},setPermissionCheckHandler(){}},
        setWindowOpenHandler(){},getZoomFactor:()=>1,
        send:(channel,data)=>{assert.equal(channel,'draft-panel-view');this.views.push(data)}
      })
    }
    setMenu(){}
    async loadURL(url){this.webContents.mainFrame={url}}
    setBounds(box){this.box=box}
    getBounds(){return this.box}
    isVisible(){return !!this.visible}
    showInactive(){this.visible=true}
    hide(){this.visible=false}
    isDestroyed(){return !!this.closed}
    destroy(){this.closed=true;this.emit('closed')}
    setAlwaysOnTop(v){this.top=v}
    isAlwaysOnTop(){return this.top}
    moveTop(){this.raised=(this.raised||0)+1}
    report(channel,value,extra={}){
      ipcMain.emit('draft-panel-'+channel,{sender:this.webContents,senderFrame:this.webContents.mainFrame,...extra},value)
    }
  }
  const panel=create({BrowserWindow:Window,platform,ipcMain,send:(...args)=>events.push(args),
    allowed:()=>permitted,cover:on=>covers.push(on),expand:()=>events.push(['expanded']),
    screen:{screenToDipRect:(_,r)=>r,getDisplayMatching:()=>({workArea:work})},
    watch(front,fail){const a={front,fail,stops:0};anchors.push(a);return ()=>a.stops++}})
  t.after(()=>panel.dispose())
  const follow=(round=1,hero='艾希')=>panel.follow({state:'select',hero,round})
  function load(){
    const seq=follow()
    assert.ok(panel.update(seq,ready))
    assert.equal(windows.length,0)
    anchors[0].front(rect)
    const w=windows[0]
    w.webContents.emit('did-finish-load')
    return {seq,w}
  }
  return {panel,anchors,covers,windows,events,follow,load,ipcMain,permit(v){permitted=v;panel.refresh()}}
}

test('只有前台、已绘制、本窗主框架、本轮次、本份流派才接受点击，拒绝 A→B→A 的旧回执',t=>{
  const {panel,follow,load,events,anchors,permit,covers,ipcMain}=fixture(t)
  const {seq,w}=load(),click={action:'choose',token:1,id:'ashe'}
  assert.equal(w.isVisible(),false)
  w.report('drawn',1,{senderFrame:{...w.webContents.mainFrame}})
  w.report('click',click)
  assert.equal(w.isVisible(),false)
  w.report('drawn',1)
  assert.equal(w.isVisible(),true)
  assert.equal(covers.at(-1),true)
  w.report('click',click,{sender:{}})
  w.report('click',{...click,id:'other'})
  w.report('click',{...click,token:2})
  w.report('click',{...click,action:'exec'})
  permit(false);w.report('click',click)
  assert.equal(w.isVisible(),false)
  permit(true)
  anchors[0].front(null);w.report('click',click)
  assert.equal(w.isVisible(),false)
  anchors[0].front(rect)
  assert.deepEqual(events,[])
  w.report('click',click)
  assert.deepEqual(events,[['draftPanelChoose',{seq,token:1,id:'ashe'}]])
  follow(1,'锤石')
  assert.equal(w.isVisible(),false)
  const next=follow()
  assert.equal(panel.update(seq,{...ready,token:2}),false)
  assert.ok(panel.update(next,{...ready,token:3}))
  w.report('drawn',1);w.report('click',click)
  assert.equal(w.isVisible(),false)
  w.report('drawn',3);w.report('click',click)
  assert.equal(events.length,1)
  w.top=false;w.box={...w.box,x:0}
  anchors[0].front(rect)
  assert.ok(w.top&&w.box.x<0)
  assert.equal(panel.update(next,{...ready,token:4,hero:'锤石'}),false)
  assert.equal(w.isVisible(),false)
  panel.dispose()
  assert.equal(anchors[0].stops,1)
  assert.equal(ipcMain.listenerCount('draft-panel-click'),0)
  assert.equal(ipcMain.listenerCount('draft-panel-drawn'),0)
})

test('无响应只收回面板，换人不循环启动。明确重试可恢复，旧进程和旧轮次的迟到事件无效',async t=>{
  const {panel,follow,load,events,windows,anchors,covers}=fixture(t)
  const {w}=load()
  w.report('drawn',1)
  w.emit('unresponsive')
  await Promise.resolve()
  assert.equal(w.isDestroyed(),true)
  assert.equal(covers.at(-1),false)
  assert.deepEqual(events.at(-1),['draftPanelIssue',{round:1,issue:'failed'}])
  const seq=follow()
  assert.ok(panel.update(seq,{...ready,token:2}))
  anchors[0].front(rect)
  assert.equal(anchors.length,1)
  assert.ok(panel.resume())
  assert.equal(panel.resume(),false)
  anchors[1].front(rect)
  windows[1].webContents.emit('did-finish-load');windows[1].report('drawn',2)
  anchors[0].front(null);anchors[0].fail();w.emit('closed')
  assert.ok(windows[1].isVisible())
  follow(2)
  assert.ok(windows[1].isDestroyed())
  assert.equal(anchors[1].stops,1)
  panel.follow({state:'playing',round:2,hero:''})
  anchors[2].front(rect)
  assert.equal(anchors[2].stops,1)
  assert.equal(windows.length,2)
})
test('探测进程只在 Windows 已授权选人阶段工作，非选人和非 Windows 全程不触发',t=>{
  for(const platform of ['win32','darwin']){
    const {panel,follow,anchors}=fixture(t,platform)
    for(const state of ['starting','idle','unavailable','playing','off'])assert.equal(panel.follow({state}),0)
    if(platform==='darwin')assert.equal(follow(),0)
    assert.equal(anchors.length,0)
  }
})

test('客户区贴顶、任务栏压缩和负坐标下，备选从一行变两行不覆盖侧栏也不改变侧栏点击位置',()=>{
  for(const [width,height] of [[448,240],[512,248],[640,256],[512,288],[640,360],[1024,576],[1280,720],[1920,1080]]){
    for(const left of [false,true])for(const gap of [0,40,120]){
      const area={x:-width-160,y:-180,width,height:height+gap}
      const client={...area,y:area.y+gap,height}
      const side=placement(client,area,left),max=benchPlacement(client,area,side,10)
      assert.ok(max)
      if(max.x<side.x+side.width&&max.x+max.width>side.x)side.y=Math.max(side.y,max.y+max.height+4)
      assert.ok(side.y+side.height<=client.y+height)
      for(const count of [1,5,6,10]){
        const bar=benchPlacement(client,area,side,count)
        assert.ok(bar.x>=area.x&&bar.y>=area.y&&bar.x+bar.width<=area.x+area.width)
        assert.ok(bar.y+bar.height<=side.y||bar.x+bar.width<=side.x||side.x+side.width<=bar.x)
        assert.ok(bar.width/bar.zoom>=544)
        assert.equal(bar.zoom,max.zoom)
      }
    }
  }
})
