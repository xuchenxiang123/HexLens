'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {compile}=require('../tools/build-catalog.cjs')
for(const name of ['engine','session','insights','card-tips','paths','build-runtime'])require('../app/'+name+'.js')
const legacy=HexPaths,pack=compile(),runtime=HexBuildRuntime.create(legacy,pack)
globalThis.HexPaths=runtime.paths
const draft=require('../app/draft.js'),hud=require('../app/hud.js')
const B=HexBuildMatch,D=HEX_DATA
const pilots=compile({pilot:true}),first=[...new Set(pilots.builds.map(r=>r.heroId))]
const heroes=first.concat(pack.base.heroes.map(h=>h.id).filter(id=>!first.includes(id)).sort((a,b)=>a-b))
const frame=(hero,time,items=[],isDead=false)=>({time,mode:'KIWI',gamePatch:'26.24',blue:[{name:hero,items,itemIds:[]}],red:[],isDead})
const view=s=>HexPaths.evaluate(D,s)
for(const [start,end] of [[0,12],[12,50],[50,100],[100,heroes.length]]){
  test('第 '+(start+1)+' 至 '+end+' 位按每条流派走预选、确认、买卖、撤销、复盘与新局',t=>{
    const subset=new Set(heroes.slice(start,end))
    const good=new Set(),counts={rows:0,review:0,card:0,item:0,conflict:0,manual:0,reverse:0}
    for(const r of pack.builds.filter(r=>subset.has(r.heroId))){
      const msg=r.id,hero=r.hero,pathId=B.idOf(r)
      const start=draft.paths(D,hero).rows.find(x=>x.id===pathId)
      if(['review','invalid'].includes(r.status)){
        assert.equal(start,undefined,msg);counts.review++;continue
      }
      assert.equal(start?.uid,msg,msg)
      const choice={hero,round:5,edition:HexPaths.edition,name:r.name,pathId}
      let s=Match.live(frame(hero,1),Match.blank())
      runtime.pin(s)
      const link=draft.handoff(D,choice,s,{state:'playing',round:5})
      assert.equal(link.pathId,pathId,msg)
      s.pathEdition=link.edition;s.pathId=link.pathId
      assert.equal(view(s).manual,true,msg)
      assert.ok(!view(s).active.complete,msg)
      for(const [key,names] of [['card',B.allCards(r)],['item',new Set(B.allItems(r))]])for(const name of names){
        assert.ok(B.query(pack.builds,{[key]:name}).some(x=>x.id===msg),msg+' '+name)
        counts.reverse++
      }
      for(const group of B.groupsOf(r)){
        const first=group[0]
        s.candidates=[first,...Object.keys(D.rarities).filter(n=>!s.picked.includes(n)&&n!==first).slice(0,2)]
        const res=Engine.analyze(D,s)
        assert.deepEqual(res,Engine.analyze(D,{...s,pathId:''}),msg)
        const panel=hud.build(s,res,view(s),{names:s.candidates})
        assert.deepEqual(panel.cards.map(c=>c.name),s.candidates,msg)
        Match.pick(s,first,res)
        assert.ok(Match.undoPick(s));assert.equal(view(s).active.complete,false,msg)
        Match.pick(s,first,res);counts.card++
      }
      const v={}
      for(const [i] of r.need.entries())v['check'+i]=true
      for(const c of r.conditions)v[c.key]=c.target
      for(const f of HexCalculations.inputs(r,s.buildBook))v[f.key]??=f.key.startsWith('rank')?f.max:Math.min(f.max,1000)
      s.buildInputs={[msg]:v}
      s=Match.live(frame(hero,5,r.gear,true),s)
      const active=view(s).active
      assert.equal(active.complete,true,msg+' '+active.status)
      assert.ok(active.metrics.every(m=>m.values),msg)
      const panel=hud.build(s,Engine.analyze(D,s),view(s))
      assert.ok(panel.dead&&panel.status.includes(active.status),msg)
      const archive=JSON.parse(JSON.stringify(s))
      assert.deepEqual(view(archive).active.checks,active.checks,msg)
      assert.equal(view(archive).active.evidence,r.status,msg)
      for(const [i,n] of r.gear.entries()){
        const sold=Match.live(frame(hero,6,r.gear.filter(x=>x!==n)),s)
        assert.equal(view(sold).active.complete,false,msg+' 卖出 '+i)
        counts.item++
      }
      for(const [i] of r.need.entries()){
        delete v['check'+i];assert.equal(view(s).active.complete,false,msg)
        v['check'+i]=true;counts.manual++
      }
      for(const n of r.conflicts){
        const blocked=view({...s,picked:[...s.picked,n]}).active
        assert.ok(blocked.conflict&&!blocked.complete&&!blocked.eligible,msg+' '+n)
        counts.conflict++
      }
      assert.equal(hud.build({...s,isDead:false},Engine.analyze(D,s),view(s)).dead,false)
      const fresh=Match.live(frame(hero,1),s);runtime.pin(fresh)
      assert.ok(!fresh.pathId&&!fresh.buildInputs&&!fresh.picked.length,msg)
      if(!B.groupsOf(r).length&&r.sample&&r.status==='theory')good.add(r.heroId)
      counts.rows++
    }
    assert.equal(good.size,end-start)
    t.diagnostic(JSON.stringify(counts))
  })
}
