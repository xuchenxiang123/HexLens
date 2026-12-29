'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {createControls,defaults,validate}=require('../app/controls.cjs')

function setup(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hexlens-controls-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const file=path.join(dir,'controls.json'),bound=new Map(),calls=[]
  const sdk={register(key,fn){if(bound.has(key))return false;bound.set(key,fn);return true},
    unregister(key){assert.equal(bound.delete(key),true)}}
  const actions=Object.fromEntries(['H','P','R','J'].map(id=>[id,()=>calls.push(id)]))
  const store=Object.create(fs)
  return {dir,file,store,bound,calls,sdk,open:()=>createControls(store,file,sdk,actions)}
}
test('组合键限制到固定修饰键和单个字母，拒绝重复或无效键，白名单外字段不落盘',()=>{
  for(const key of ['','Alt+R','Control+Alt+1','Control+Alt+G','Control+Alt+F12','Control+Shift+R\n',null]){
    const next=defaults()
    next.keys.R=key
    assert.throws(()=>validate(next))
  }
  const next=defaults()
  next.keys.other='Control+Alt+T'
  assert.deepEqual(validate({...next,auto:true}),defaults())
})
test('按键可交换，旧回调失效，临时键按授权释放，重启只恢复设置',t=>{
  const {open,bound,calls,file}=setup(t),api=open()
  const next=defaults(),old=bound.get(next.keys.R)
  Object.assign(next.keys,{H:'Control+Alt+P',P:'Control+Alt+H',R:'Control+Shift+Y',J:'Control+Alt+R'})
  api.save({...next,auto:true})
  assert.deepEqual(JSON.parse(fs.readFileSync(file)),next)
  assert.equal(bound.size,3)
  bound.get(next.keys.H)();bound.get(next.keys.P)()
  api.active(true);old()
  bound.get(next.keys.J)();bound.get(next.keys.R)()
  const hide=bound.get(next.keys.J)
  api.active(false);hide()
  assert.deepEqual(calls,['H','P','J','R'])
  bound.clear()
  assert.deepEqual(open().snapshot(),{controls:next,failed:[],warning:''})
  assert.equal(bound.has(next.keys.J),false)
})
test('遇到系统占用、注册异常或写入失败不覆盖旧配置，回收试注册和临时文件',t=>{
  const {open,bound,calls,store,file,dir,sdk}=setup(t),api=open(),original=defaults()
  api.save(original)
  const next=defaults()
  next.keys.H='Control+Shift+W'
  next.keys.G='Control+Shift+N'
  bound.set(next.keys.G,'other')
  assert.throws(()=>api.save(next),/Ctrl\+Shift\+N 已被占用/)
  assert.equal(bound.get(next.keys.G),'other')
  bound.delete(next.keys.G)
  const register=sdk.register
  sdk.register=()=>{throw Error('private')}
  assert.throws(()=>api.save(next),/系统不允许/)
  sdk.register=register
  for(const step of ['openSync','writeFileSync','renameSync']){
    store[step]=()=>{throw Error('private')}
    assert.throws(()=>api.save(next),e=>/未保存/.test(e.message)&&!e.message.includes('private'))
    delete store[step]
    assert.deepEqual(fs.readdirSync(dir),['controls.json'])
    assert.equal(bound.size,3)
    assert.deepEqual(JSON.parse(fs.readFileSync(file)),original)
    bound.get(original.keys.H)()
  }
  assert.deepEqual(calls,['H','H','H'])
})
test('损坏的设置保留原文件，启动和开启观察时的按键冲突可见',t=>{
  const {open,bound,file}=setup(t)
  fs.writeFileSync(file,'bad data')
  bound.set('Control+Alt+P','occupied')
  bound.set('Control+Alt+J','occupied')
  const api=open()
  assert.deepEqual(api.failed(),['P'])
  assert.match(api.snapshot().warning,/默认值/)
  api.active(true)
  assert.deepEqual(api.failed(),['P','J'])
  assert.equal(fs.readFileSync(file,'utf8'),'bad data')
  assert.equal(bound.get('Control+Alt+J'),'occupied')
})

test('旧按键文件补齐显示默认值，缩放与位置限界，原有冲突不阻止单独校准',t=>{
  const {open,file,bound}=setup(t)
  fs.writeFileSync(file,JSON.stringify({keys:defaults().keys}))
  bound.set('Control+Alt+P','other')
  const api=open()
  assert.deepEqual(api.display(),{scale:100,lift:0,left:false,quiet:false})
  const selected={scale:125,lift:4,left:true,quiet:true}
  api.save({...defaults(),...selected})
  assert.equal(bound.get('Control+Alt+P'),'other')
  assert.deepEqual(api.failed(),['P'])
  assert.deepEqual(api.display(),selected)
  for(const extra of [{scale:79},{scale:101},{scale:130},{scale:'100'},{lift:-1},{lift:1.5},{lift:5},{left:1},{quiet:'true'}])
    assert.throws(()=>api.save({...defaults(),...extra}),/位置/)
  assert.deepEqual(JSON.parse(fs.readFileSync(file)),{...defaults(),...selected})
})
