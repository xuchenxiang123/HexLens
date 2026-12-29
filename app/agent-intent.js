'use strict'
// 有限的中文意图解析。仅明确的字段或动作生成条件，其他片段留给玩家核对。
;((root)=>{
  const library=typeof module==='undefined'?root.HexAgentLibrary:require('./agent-library.js')
  const fields=[
    ['alt',/^(?:核心替代|替代强化|替代)/],
    ['core',/^(?:必需强化|核心强化|必拿|必须拿|核心)/],
    ['anyOf',/^(?:任选一张|任选其一|任选组|任选)/],
    ['side',/^(?:搭配强化|搭配|可选强化)/],
    ['conflicts',/^(?:冲突强化|冲突|避开)/],
    ['gear',/^(?:必需装备|必须出|必出|必买)/],
    ['swap',/^(?:参考装备|备选装备|备选|备件)/],
    ['order',/^(?:出装顺序|出装|先出|再出)/],
    ['need',/^(?:手动核对|待核对|待核|需要确认)/],
    ['slots',/^(?:技能槽|关键技能)/]
  ]
  const strings={名称:'name',流派名:'name',简介:'summary',机制:'mechanism',加点:'skill',玩法:'play',风险:'risk',转型:'pivot'}
  function plain(text){
    if(typeof text!=='string'||!text.trim()||text.length>8192)throw Error('请填写 1 至 8192 字的纯文本。')
    if(/[<>\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(text)||
      /(?:javascript|data|file|vbscript)\s*:|```|\b(?:eval|require|fetch|exec|import|function)\s*\(|=>|\bon\w+\s*=/i.test(text))
      throw Error('只接受纯文本，不支持脚本、可执行内容或控制字符。')
    if(/(?:https?:\/\/|\b(?:authorization|api[_ -]?key|token|cookie|password)\s*[:=]|\bsk-[\w-]{8,})/i.test(text))
      throw Error('请移除凭据，公开链接单独填在来源栏。')
    return text.trim()
  }
  function parse(text,pack){
    const parts=plain(text).split(/[，,。；;\n\r]+/).map(s=>s.trim()).filter(Boolean)
    if(!parts.length||parts.length>100)throw Error('请每次提供 1 至 100 个短句。')
    const raw={hero:'',name:'',summary:'',mechanism:'机制尚待核对。',skill:'加点尚待核对。',play:'玩法尚待核对。',
      risk:'适用条件和实战效果尚待核对。',pivot:'转型方案尚待核对。',aliases:[],tags:[]}
    for(const [key] of fields)raw[key]=[]
    const unknown=[],disputes=[]
    let patch
    const setHero=name=>{
      if(raw.hero&&raw.hero!==name)throw Error('出现多个英雄，请分开创建草稿。')
      raw.hero=name
    }
    const names=pack.base.heroes.flatMap(h=>[h.name,h.title,h.en,...h.aliases.filter(s=>/[\u3400-\u9fff]/.test(s)&&s.length>=2)])
      .sort((a,b)=>b.length-a.length)
    for(const part of parts){
      if(/^(?:来源|引用|已验证|内置|验证等级|状态|id|uid|status|heroId|legacyId|score|sources)\s*[:：=]|(?:写入|覆盖|修改|删除|更改|重置|自动确认)(?:内置|对局|评分|历史|已选|选卡|强化|数据库)/i.test(part))
        throw Error('攻略不能指定身份、引用或执行写入操作。')
      const edition=part.match(/^(?:补丁|客户端版本|版本)[\s:：]*(\d{1,3}\.\d{1,3})$/)
      if(edition){
        if(patch&&patch!==edition[1])throw Error('出现多个补丁，请分开核对。')
        patch=edition[1]
        continue
      }
      if(/^(?:争议|反例|待证)|(?:必然|保证|无限(?!循环往复)|百分之百|100%)|[?？]$/.test(part)){
        disputes.push(part)
        continue
      }
      const titled=part.match(/^([^:：]+)[:：]\s*(.+)$/)
      if(titled&&Object.hasOwn(strings,titled[1])){
        raw[strings[titled[1]]]=titled[2].trim()
        continue
      }
      const rule=fields.find(([,prefix])=>prefix.test(part))
      if(rule){
        const [key,prefix]=rule
        const value=part.replace(prefix,'').replace(/^[\s:：]+/,'')
        if(!value){unknown.push(part);continue}
        if(key==='need'){raw.need.push(value);continue}
        const group=value.split(key==='anyOf'?/或(?:者)?|[、/|]/:/[、+→]|然后/).map(s=>s.trim())
        if(key==='anyOf')raw.anyOf.push(group)
        else if(key==='slots')raw.slots.push(...group.map(s=>s.toUpperCase()))
        else raw[key].push(...group)
        continue
      }
      const idea=part.replace(/^(?:我想玩|我想用|想玩|我玩|我用|英雄|玩|用)[\s:：]*/,'')
      const full=library.hero(pack,idea)
      if(full){setHero(full);continue}
      const prefix=names.find(n=>idea.toLowerCase().startsWith(n.toLowerCase()))
      const hero=prefix&&library.hero(pack,prefix)
      if(!hero){unknown.push(part);continue}
      setHero(hero)
      const rest=idea.slice(prefix.length).trim()
      // 玩法名或简称只用来命名，不把同名路线的条件和资料自动塞进个人草稿。
      const match=pack.builds.find(r=>r.hero===hero&&(r.name===rest||r.aliases?.includes(rest)))
      if(match&&!raw.name)raw.name=match.name
      else if(rest)unknown.push(rest)
    }
    if(!raw.hero)unknown.push('英雄待选择')
    if(!raw.name)raw.name=(raw.hero||'待选英雄')+'个人思路'
    if(!raw.summary)raw.summary='个人草稿，条件与资料待核对。'
    return {raw,unknown,disputes,patch}
  }
  const api=Object.freeze({parse,plain})
  root.HexAgentIntent=api
  if(typeof module!=='undefined')module.exports=api
})(globalThis)
