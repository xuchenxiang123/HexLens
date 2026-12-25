'use strict'
const {app,globalShortcut}=require('electron')
const path=require('path'),fs=require('fs')
const assert=require('node:assert/strict')
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hexlens-smoke-'))
app.setPath('userData',dir)
app.setPath('sessionData',dir)
app.dock?.hide()
app.disableHardwareAcceleration()
const shortcuts={}
globalShortcut.register=(key,fn)=>{shortcuts[key]=fn;return true}
// 仅在隔离资料目录中模拟对局、OCR、快捷键与模型接口，不操作游戏或调用云端。
const errors=[]
let requests=0,updates=0
let readEvent,stopped=0,mainWindow,overlay
const watcher=require('../app/watcher.cjs')
watcher.run=(labels,onEvent,onFailure,launch,now,match)=>{
  assert.equal(typeof match,'function')
  assert.ok(labels.includes('利刃华尔兹'))
  readEvent=onEvent
  return {stop(){stopped++}}
}
const game=require('../app/game.cjs')
const fakeTeam=names=>names.map(name=>({name,k:2,d:1,a:2,cs:37,items:[],itemIds:[]}))
game.readLive=async()=>({time:123,mode:'KIWI',blue:fakeTeam(['亚索','妮蔻','奥恩','易','阿狸']),red:fakeTeam(['永恩','菲奥娜','蒙多医生','艾希','娑娜'])})
game.scanCards=async(names,match)=>{
  assert.equal(typeof match,'function')
  return ['利刃华尔兹','泰坦的坚决','秘术冲拳']
}
const {net}=require('electron')
net.fetch=async (url,opts)=>{
  if(url==='https://raw.githubusercontent.com/czgreat/aramhex-data/main/latest.json'){
    updates++
    assert.equal(opts.credentials,'omit')
    const {version:patch,seq}=globalThis.HEX_DATA
    const file={size:12,sha256:'1'.repeat(64)}
    return Response.json({schema_version:1,mode:'normal',patch,seq,path:'patches/'+patch+'/normal',
      snapshot_at:'2026-12-23T00:00:00Z',files:{'meta.json':file,'augments.json':file}})
  }
  assert.match(url,/^(https:\/\/api.deepseek.com|http:\/\/127.0.0.1:11434)/)
  if(url.includes('11434'))assert.ok(!opts.headers.Authorization)
  else assert.ok(opts.headers.Authorization)
  assert.ok(!opts.body.includes('dummy-'))
  requests++
  return Response.json({choices:[{message:{content:'测试成功'}}]})
}
app.on('browser-window-created',(_,win)=>{
  win.show=win.showInactive=()=>{}
  const w=win.webContents
  w.on('console-message',(details)=>{if(details.level==='error')errors.push(details.message)})
  if(mainWindow){overlay=w;return}
  mainWindow=win
  win.setSize(454,756)
  w.once('did-finish-load',()=>run(win,w).then(()=>{console.log('SMOKE PASS');app.exit(0)}).catch(e=>{console.error(e,errors);app.exit(1)}))
})
const wait=ms=>new Promise(r=>setTimeout(r,ms))
async function run(win,w){
 const js=src=>w.executeJavaScript(src)
 const click=async(a,v)=>{const b='[data-a="'+a+'"]'+(v===undefined?'':'[data-v="'+v+'"]'); await js('document.querySelector('+JSON.stringify(b)+').click()');await wait(80)}
 const check=async(q,s)=>{const t=await js('document.querySelector('+JSON.stringify(q)+')?.textContent');assert.ok(t?.includes(s),q+' missing '+s+' in '+t?.slice(0,100))}
 const snap=async n=>{await wait(130);const img=await w.capturePage();console.log(n,img.getSize());fs.writeFileSync(path.join(dir,n+'.png'),img.toPNG())}
 await wait(350)
 await check('#page','66.4%')
 console.log('Captured at',dir)
 await snap('cards')
 await click('settings');await click('dictionary')
 await check('#inside','识别词库 '+globalThis.HEX_DATA.version)
 await check('#inside','组图标特征')
 assert.equal(updates,0)
 await click('checkDictionary');await wait(120)
 assert.equal(updates,1)
 assert.ok(fs.existsSync(path.join(dir,'lexicon.json')))
 await click('autoDictionary');await check('#inside','自动同步已开启')
 assert.equal(updates,1)
 await click('autoDictionary');await check('#inside','开启自动同步')
 await snap('dictionary');await click('dismiss')
 await click('trial')
 await check('#inside','两帧一致')
 await click('trySwap')
 await check('#inside','已更新第 2 张')
 await click('tryPick','1')
 await check('#inside','推断已选 · 灵巧')
 await click('trial','4');await snap('trial')
 await click('tryHide');await check('#inside','不记为已选')
 await click('dismiss')
 await check('#page','秘术冲拳')
 await click('tab','gear');await click('build');await click('style','defense')
 await click('priority','无尽之刃');await click('exclude','死亡之舞')
 await snap('prefs')
 await click('saveBuild');await check('#page','推荐 · 生存');await check('#page','个人优先')
 await click('plan')
 const plan=await js("JSON.parse(document.querySelector('#planText').value)")
 assert.ok(plan.blocks[0].items.some(r=>r.id==='3031'))
 assert.ok(plan.blocks.every(b=>b.items.every(r=>r.id!=='6333')))
 await click('dismiss')
 await click('tab','cards')
 await click('band','high')
 await check('#page','68.0%')
 await click('details','秘术冲拳');await check('#inside','12.1 万');await click('dismiss')
 for(const tab of ['gear','team','ten','ai']){await click('tab',tab);await snap(tab)}
 await click('config');await snap('config')
 await js("let f=document.getElementById('apiKey');f.value='dummy-XXXX-non-secret'")
 await click('applyConfig');await check('#page','已配置')
 await click('ask');await check('#page','测试成功')
 await click('config');await click('forget');await click('dismiss')
 await click('preview');await check('#inside','当前英雄');await click('dismiss')
 await click('config')
 await js("let sel=document.getElementById('provider');sel.value='ollama';sel.dispatchEvent(new Event('change'))")
 await click('applyConfig');await click('ask');await check('#page','测试成功')
 assert.equal(requests,2)
 await click('tab','cards');await click('pick','秘术冲拳')
 await check('#page','高价值强化')
 await click('rounds');await check('#inside','秘术冲拳');await click('dismiss')
 await click('archive');await click('new');await check('#page','选择这局')
 await click('hero','blue:0')
 await js("let q=document.querySelector('#search');q.value='剑豪';q.dispatchEvent(new Event('input'))")
 await click('option','亚索')
 await click('more','candidates')
 await click('option','秘术冲拳');await check('#selected','秘术冲拳')
 await click('applyList');await check('#page','候选强化')
 await click('tab','ten');await click('player','blue:0')
 await js("for (let id of ['k','d','a'])document.getElementById('f-'+id).value='3'")
 await click('applyStats');await check('#page','3/3/3')
 await click('scoreMode');await click('player','blue:0')
 await js("document.getElementById('recentData').value='9/2/4'")
 await click('applyRecent');await check('#page','1 局')
 await click('history');await click('load',0);await check('#strip','亚索')
 await click('compact');await wait(3500);await snap('compact');await click('hudtab','gear')
 win.setSize(396,570);await wait(200)
 await snap('small')
 for(const tab of ['gear','team','ten','ai','cards']){
    await click('tab',tab)
    const overflow=await js("['bar','page','strip','tabs','foot'].filter(id=>{let el=document.getElementById(id);return el.scrollWidth>el.clientWidth+1})")
    assert.deepEqual(overflow,[],tab+' horizontal overflow '+overflow)
 }
 await click('connection');await check('#inside','开启本机读取')
 await js("let show=document.getElementById('showRule');show.value='heartsteel';show.dispatchEvent(new Event('change'))")
 await check('#showHint','贴纸')
 await click('toggleLive')
 await wait(350)
 await check('#page','心之钢 · 选中带贴纸')
 await check('#foot','已连接')
 await click('connection');await click('dictionary')
 await check('#inside','锁定本局词库')
 assert.ok(await js("document.querySelector('[data-a=checkDictionary]').disabled"))
 await assert.rejects(js('window.lens.lexicon(true)'),/本机读取期间/)
 assert.equal(updates,1)
 await click('dismiss')
 await click('scan');await wait(450);await check('#page','利刃华尔兹')
 await click('connection');await click('toggleAuto');await wait(350)
 await check('#foot','自动')
 const slots=['巨人杀手','秘术冲拳','泰坦的坚决'].map((name,i)=>({name,x:.30+i*.20,y:.43,via:['icon','text','both'][i]}))
 readEvent({kind:'focus',rect:{x:0,y:0,w:1600,h:900}})
 readEvent({kind:'offer',slots});await wait(270)
 assert.ok(await overlay.executeJavaScript("document.querySelector('footer').textContent.includes('心之钢')"))
 assert.deepEqual(await overlay.executeJavaScript("Array.from(document.querySelectorAll('aside small'),n=>n.textContent.split(' · ')[0])"),['图标','文字','双重确认'])
 assert.deepEqual(await overlay.executeJavaScript("Array.from(document.querySelectorAll('aside b'),n=>n.textContent)"),slots.map(s=>s.name))
 assert.ok(await overlay.executeJavaScript("document.querySelector('aside strong').textContent.length>0"))
 assert.equal(await overlay.executeJavaScript("document.body.innerText.includes('%')"),false)
 readEvent({kind:'partial',slots:slots.map((s,i)=>i===1?{...s,name:''}:s)});await wait(160)
 assert.deepEqual(await overlay.executeJavaScript("Array.from(document.querySelectorAll('aside b'),n=>n.textContent)"),['巨人杀手','识别中','泰坦的坚决'])
 const values=await overlay.executeJavaScript("Array.from(document.querySelectorAll('aside strong'),n=>n.textContent)")
 assert.ok(values[0]&&values[2])
 assert.equal(values[1],'')
 readEvent({kind:'offer',slots});await wait(100)
 readEvent({kind:'uncertain'});await wait(80)
 readEvent({kind:'guess',name:slots[1].name,slots});await wait(180)
 await check('#page','推断待核对 · 秘术冲拳')
 assert.ok(await overlay.executeJavaScript("document.body.innerText.includes('推断已选')"))
 readEvent({kind:'blur'});await wait(80)
 shortcuts['Control+Alt+H']()
 await wait(150)
 assert.equal(stopped,1)
 await check('#foot','已连接')
 await click('rounds');await check('#inside','撤销推断')
 await click('dismiss')
 await click('history');await check('#inside','自动存档');await click('dismiss')
 await click('rounds');await click('undoGuess',0);await check('#inside','还没有记录选卡')
 await click('dismiss')
 assert.equal(await js("JSON.parse(localStorage.getItem('lens.lastAuto')).state.picked.length"),0)
 assert.equal(requests,2)
 await click('connection');await check('#inside','停止读取');await click('toggleLive')
 assert.equal(errors.length,0,errors.join('\n'))
}
setTimeout(()=>{console.error('timeout',errors);app.exit(1)},45000)
require('../app/main.cjs')

