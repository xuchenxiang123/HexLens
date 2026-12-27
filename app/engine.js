// 输入是当前界面或最新一次对局的快照。引擎不保存玩家、局次或上次运算的结果。
(function (root) {
  'use strict';
  const arr = input => Array.isArray(input) ? input : [];
  const clean = value => typeof value === 'string' ? value.trim() : '';
  const names = list => [...new Set(arr(list).map(clean).filter(Boolean))];
  const clip = (number, lo, hi) => Math.max(lo, Math.min(hi, number));
  const round = n => Math.round(n * 10) / 10;
  const sign = n => (round(n) > 0 ? '+' : '') + round(n);
  const valid = n => Number.isFinite(n) && n >= 0;
  const count = n => Number.isSafeInteger(n) && n >= 0;
  const validStats = s => Array.isArray(s) && count(s[0]) && count(s[1]) && s[1] > 0 && s[0] <= s[1];
  const rateOf = ([wins, games]) => 100 * wins / games;
  const asStats = row => [row?.wins, row?.games];
  const bandNames = {all: '全体', low: '娱乐', mid: '中分', high: '前 5%'};

  // 按常见玩法标注的阵容特点，允许多标签。未收录的新英雄不给默认伤害类型。
  const traits = new Map();
  function group(tag, ids) {
    for (const id of ids.split(' ').map(Number)) {
      if (!traits.has(id)) traits.set(id, []);
      traits.get(id).push(tag);
    }
  }
  group('物理', '2 5 6 11 14 15 18 21 22 23 29 39 41 42 48 51 56 58 59 62 64 67 72 75 78 80 81 83 86 91 92 104 107 114 119 120 121 122 126 133 141 150 157 164 166 200 202 203 221 222 233 234 235 236 238 240 246 254 266 360 420 421 429 498 523 555 777 799 804 875 895 897 901 904 950');
  group('混合', '10 19 24 35 36 77 96 98 102 106 110 145 223 412');
  group('魔法', '1 3 4 7 8 9 12 13 16 17 20 25 26 27 28 30 31 32 33 34 37 38 40 43 44 45 50 53 54 55 57 60 61 63 68 69 74 76 79 82 84 85 89 90 99 101 103 105 111 112 113 115 117 127 131 134 136 142 143 147 154 161 163 201 245 267 268 350 427 432 497 516 517 518 526 711 800 805 876 887 888 893 902 910');
  group('前排', '2 3 5 6 12 14 19 20 24 27 31 32 33 36 39 44 48 50 53 54 57 58 59 62 72 75 77 78 79 82 83 86 89 98 106 111 113 120 122 131 150 154 201 223 233 240 254 266 412 420 421 497 516 526 799 875 897');
  group('先手', '1 3 5 9 12 14 19 20 22 32 33 53 54 56 57 59 62 72 79 85 89 111 113 120 127 131 147 150 154 201 254 267 412 497 516 518 526 711 777 875 897');
  group('控制', '1 3 4 5 6 7 9 12 13 14 16 18 19 20 22 24 25 26 27 28 31 32 33 34 35 37 40 43 44 45 50 53 54 57 58 59 60 61 62 63 64 67 69 72 74 77 78 79 80 85 89 90 92 98 99 101 103 106 110 111 112 113 115 117 119 120 122 126 127 131 133 134 136 142 143 147 150 154 157 161 163 164 201 202 222 223 233 235 240 245 246 254 266 267 268 412 421 427 432 497 498 516 518 526 555 711 777 800 875 876 888 897 902 910');
  group('回复', '8 9 16 19 20 36 37 40 44 50 58 75 76 106 114 122 141 147 154 203 233 234 235 266 267 350 420 432 497 517 887 902');
  group('护盾', '1 3 14 25 37 40 43 44 61 64 72 78 82 92 98 99 117 131 147 201 223 235 427 497 518 875 888 902');
  group('普攻', '2 5 10 11 15 17 18 19 21 22 23 24 29 39 42 48 51 56 67 75 77 81 96 102 104 106 110 114 119 133 145 157 166 200 202 203 221 222 233 234 235 236 360 429 498 523 777 804 887 895');
  group('突进', '5 7 11 19 24 28 38 39 54 55 56 58 59 62 64 80 84 89 91 92 102 105 107 120 121 131 141 154 157 164 200 233 234 238 240 245 246 254 360 421 497 517 555 711 777 799 805 895 897 904 950');
  group('保护', '16 25 26 37 40 43 44 61 98 117 147 201 223 235 267 350 412 427 432 497 888 902');
  function profile(hero) {
    return [...(traits.get(Number(hero?.id ?? hero)) || [])];
  }

  function indexHeroes(data) {
    const index = new Map();
    for (const hero of arr(data?.champions)) {
      if (!hero?.name) continue;
      for (const key of [hero.name, hero.title, hero.en, hero.id]) {
        if (key) index.set(String(key).trim().toLowerCase(), hero);
      }
    }
    return name => index.get(String(name ?? '').trim().toLowerCase());
  }

  function side(players, resolve) {
    const heroes = players.map(p => resolve(p.name));
    const counts = Object.create(null);
    const n = key => counts[key] || 0;
    for (const hero of heroes) {
      for (const tag of profile(hero)) counts[tag] = n(tag) + 1;
    }
    const physical = n('物理') + n('混合') / 2;
    const magic = n('魔法') + n('混合') / 2;
    const tags = [
      '前排 ' + n('前排') + ' · 先手 ' + n('先手'),
      '控制 ' + n('控制') + ' · 保护 ' + n('保护'),
      '物理 ' + n('物理') + ' · 魔法 ' + n('魔法') + ' · 混合 ' + n('混合')
    ];
    // 只给阵容结构很明显的短板少量扣分，避免重复放大单英雄强度。
    const gaps = [];
    let cost = 0;
    if (physical + magic === 5) {
      if (!n('前排')) { gaps.push('缺前排'); cost += 1.5; }
      if (!n('先手')) { gaps.push('缺先手'); cost += 0.7; }
      if (Math.min(physical, magic) < 1) {
        gaps.push(physical > magic ? '物理集中' : '魔法集中');
        cost += 1;
      }
    }
    return {heroes, players, n, tags, cost, gaps, physical, magic};
  }

  function compatiblePool(data, state) {
    if (state.nonStandard || state.mode && !['KIWI','ARAM_MAYHEM'].includes(String(state.mode).toUpperCase())) return false;
    if (state.cardPatch && state.cardPatch !== data?.version) return false;
    // 公告补丁 26.24 和资源版本 16.24 已核对，其他版本不自行换算。
    return !state.gamePatch || state.gamePatch === data?.version ||
      (state.gamePatch === '26.24' && data?.version === '16.24');
  }
  function context(data, state = {}) {
    const resolve = indexHeroes(data);
    function slots(list) {
      return Array.from({length: 5}, (_, i) => {
        const p = list?.[i];
        return typeof p === 'string' ? {name: p} : {...p};
      });
    }
    const blue = slots(state.blue), red = slots(state.red);
    const hero = resolve(state.hero || blue[0].name);
    if (state.hero && resolve(blue[0].name) !== hero) blue[0] = {name: state.hero};
    if (hero) blue[0].name = hero.name;
    const items = names(state.items ?? blue[0].items);
    const picked = names(state.picked);
    const band = Object.hasOwn(bandNames, state.band) ? state.band : 'all';
    // 本局牌池随快照固定。只有同版本、同名、同编号的牌能使用离线统计。
    const cardPool = Array.isArray(state.cardPool) ? new Set(state.cardPool) : null;
    const outOfDate = !compatiblePool(data, state);
    const unrated = new Set(arr(state.unratedCards));
    // 区分成装和方向明确的散件。仅持有散件时，不套用完整成装的权重。
    const gear = items.filter(name => !components.has(name) && arr(hero?.items).some(row => row?.name === basic(name)));
    const parts = items.filter(name => components.has(name));
    return {data, hero, band, items, gear, parts, picked, cardPool, outOfDate, unrated, blue: side(blue, resolve), red: side(red, resolve),
      preferences: preferences(state.preferences)};
  }

  function matchup({blue, red, band}) {
    const result = {rate: null, blue: blue.tags, red: red.tags, reasons: []};
    const all = [...blue.heroes, ...red.heroes];
    if (!all.every(Boolean)) {
      result.reasons.push('补齐双方各五名英雄后估算');
      return result;
    }
    if (new Set(all).size !== 10) {
      result.reasons.push('阵容有重复英雄，请核对');
      return result;
    }
    // 两边必须使用同一个统计口径，避免混入不同分段的基准差。
    const source = all.every(h => validStats(h.stats?.[band])) ? band : 'all';
    if (!all.every(h => validStats(h.stats?.[source]))) {
      result.reasons.push('部分英雄缺少胜率统计');
      return result;
    }
    const average = team => team.heroes.reduce((sum, h) => sum + rateOf(h.stats[source]), 0) / 5;
    const left = average(blue), right = average(red);
    const edge = left - right - blue.cost + red.cost;
    result.rate = round(100 / (1 + Math.exp(-edge / 25)));
    result.band = source;
    const label = source === band ? bandNames[source] : '回退全体';
    result.reasons.push(label + '英雄均胜率 ' + round(left) + '% 对 ' + round(right) + '%');
    for (const [heading, team] of [['我方', blue], ['敌方', red]]) {
      if (team.gaps.length) result.reasons.push(heading + team.gaps.join('、'));
    }
    result.reasons.push('规则估算，未经实战校准');
    return result;
  }

  function draft(data, state = {}) {
    const {blue, red, band} = context(data, state);
    const resolve = indexHeroes(data);
    const bench = arr(state.bench).slice(0, 5).map(resolve);
    const pool = [...new Set([...blue.heroes, ...bench])].filter(h => h && !red.heroes.includes(h));
    if (pool.length < 5) return [];
    const source = pool.every(h => validStats(h.stats?.[band])) ? band : 'all';
    if (!pool.every(h => validStats(h.stats?.[source]))) return [];
    const rows = [];
    // 最多十选五共 252 种。每一组都用相同分段，保证排序口径一致。
    function visit(start, team) {
      if (team.length === 5) {
        const names = team.map(h => h.name);
        const avg = team.reduce((sum, h) => sum + rateOf(h.stats[source]), 0) / 5;
        const info = side(team, resolve);
        const label = source === band ? bandNames[source] : '回退全体';
        const traits = info.gaps.length ? info.gaps.join('、') : '前排 ' + info.n('前排') + ' · 先手 ' + info.n('先手');
        rows.push({names, reason: label + '英雄均胜率 ' + round(avg) + '% · ' + traits, score: avg - info.cost});
        return;
      }
      for (let i = start; i <= pool.length - (5 - team.length); i++) visit(i + 1, [...team, pool[i]]);
    }
    visit(0, []);
    return rows.sort((a, b) => b.score - a.score).slice(0, 3).map(({names, reason}) => ({names, reason}));
  }

  // 协同只调整推荐分。历史胜场和胜率始终保持原始统计口径。
  const health = ['坦克引擎','歌利亚巨人','钢化你心','星界躯体'];
  const conversion = ['重量级打击手','由心及物'];
  const frequent = ['循环往复','无限循环往复','面包和黄油','面包和果酱','面包和奶酪','急速之追求'];
  const onSpell = ['魔法飞弹','炼狱导管','精怪魔法','虚幻武器'];
  const components = new Set(['遗失的章节','增幅典籍','爆裂魔杖','无用大棒','恶魔法典','海克斯科技发电机','女神之泪','冰川圆盾',
    '万世催化石','反曲之弓','狂热','灵巧披风','正午箭袋','巨人腰带','燃烧宝石','考尔菲德的战锤','耀光']);
  const sustainedCasting = types => types.includes('Mana') && types.includes('AbilityHaste') && types.includes('SpellDamage');
  // 选卡与出装共用搭配条件。只匹配完整卡名，避免将名称相近的不同卡误归到同一组。
  // pair 指定互补组，例如频繁施法与技能命中效果。没有指定时只看同组的其他卡。
  const routes = [
    {cards: ['台风','灵巧','双刀流','踢踏舞','神射法师','战争交响乐','点亮他们！','火上浇油','缩小射线',
      '万用瞄准镜','更万用的瞄准镜','最万用的瞄准镜'],
      label: '已有普攻组合', amount: 1.5, gear: '普攻', bonus: 3,
      fits: (name, types) => name !== '炽热香炉' && (types.includes('AttackSpeed') || types.includes('OnHit'))},
    {cards: ['珠光护手','关键暴击','暴击律动','升级：无尽之刃','易损','会心防御','灵魂虹吸','升级：收集者'],
      label: '已有暴击路线', amount: 1.5, gear: '暴击', bonus: 3,
      fits: (_, types) => types.includes('CriticalStrike')},
    {cards: ['大法师','巫师式思考','尤里卡','超凡邪恶','沃格勒特的巫师帽','超强大脑','升级：风暴狂涌'],
      label: '已有法强路线', amount: 1, gear: '法强', bonus: 2,
      fits: (name, types) => types.includes('SpellDamage') && !['斯塔缇克电刃','鬼索的狂暴之刃'].includes(name)},
    {cards: ['急救用具','风语者的祝福','加固护盾','天音爆','会心治疗','全心为你','拯救','升级：花晓之剑'],
      label: '已有治疗护盾路线', amount: 1, gear: '治疗护盾', bonus: 3,
      fits: name => ['月石再生器','海力亚的回响','黎明核心','流水法杖','炽热香炉','救赎','米凯尔的祝福','花晓之剑'].includes(name)},
    {cards: ['蓝色屏障','溢流','由心及物'],
      label: '已有法力值路线', amount: 1, gear: '法力值', bonus: 2,
      fits: (_, types) => types.includes('Mana')},
    // 装甲冲击的施法后普攻伤害受额外护甲加成。纯生命值装备不满足此条件。
    {cards: ['装甲冲击'],
      label: '已有护甲装备', amount: 1, gear: '护甲', bonus: 2,
      fits: (_, types) => types.includes('Armor')},
    {cards: frequent, pair: onSpell,
      label: '已有技能触发效果', amount: 1, gear: '频繁施法', bonus: 2,
      fits: name => ['兰德里的折磨','黯炎火炬','卢登的回声','瑞莱的冰晶节杖','三相之力','巫妖之祸','冰脉护手'].includes(name)},
    {cards: onSpell, pair: frequent,
      label: '已有技能急速', amount: 1, gear: '技能急速', bonus: 2,
      fits: (_, types) => types.includes('AbilityHaste')},
    {cards: ['终极循环往复','终极刷新','终极唤醒','终极不可阻挡','最终形态'],
      label: '已有终极技能路线', amount: 1, gear: '终极技能', bonus: 2,
      fits: name => ['公理圆弧','残疫'].includes(name)}
  ];
  const routeFor = new Map(routes.flatMap(rule => rule.cards.map(name => [name, rule])));
  const defense = /防护面纱|巨像的勇气|逃跑计划|升级：中娅|歌利亚巨人|自适应防护/;
  const upgrades = {
    '钢化你心': ['心之钢'], '升级：中娅': ['中娅沙漏'], '升级：献祭': ['日炎圣盾'],
    '升级：耀光': ['三相之力', '巫妖之祸', '冰脉护手']
  };
  function upgradeTargets(name) {
    if (Object.hasOwn(upgrades, name)) return upgrades[name];
    return name.startsWith('升级：') ? [name.slice(3)] : [];
  }
  function synergy(ctx, name) {
    const {red, items, picked, hero} = ctx;
    const tags = profile(hero);
    const reasons = [];
    let total = 0;
    function add(amount, why) {
      reasons.push(why + ' ' + sign(amount));
      total += amount;
    }
    const target = upgradeTargets(name).find(item => items.includes(item));
    if (target) add(2.5, '已有' + target);
    const route = routeFor.get(name);
    const fits = n => route.fits(n, itemTypes(ctx, n));
    const casting = n => sustainedCasting(itemTypes(ctx, n));
    // 同一组合只计一次。升级已有装备时优先展示专属加分，不重复奖励其通用属性。
    if (conversion.includes(name) && (picked.some(n => health.includes(n)) ||
        items.some(n => ['心之钢','狂徒铠甲','霸王血铠'].includes(n)) ||
        ctx.gear.some(n => itemTypes(ctx, n).includes('Health')))) add(2, '已有生命值路线');
    else if (health.includes(name) && picked.some(n => conversion.includes(n))) add(1.5, '配合已选生命转化');
    else if (route && !target) {
      if (picked.some(n => n !== name && (route.pair || route.cards).includes(n)) || ctx.gear.some(fits))
        add(route.amount, route.label);
      else if (frequent.includes(name) && ctx.gear.some(casting)) add(1, '已有法力与急速');
      else if (frequent.includes(name) && ctx.parts.some(casting)) add(0.5, '已有法力与急速散件');
      else if (ctx.parts.some(fits)) add(0.5, '已有' + route.gear + '散件');
    } else if (name === '重量级打击手' && ctx.parts.some(n => itemTypes(ctx, n).includes('Health')))
      add(0.5, '已有生命值散件');
    if (/巨人杀手|穿针引线/.test(name) && red.n('前排') >= 2) add(2, '敌方多前排');
    if (/风语者的祝福|急救用具/.test(name) && tags.includes('保护')) add(1, '适合保护队友');
    if (red.n('突进') >= 2 && !tags.includes('前排')) {
      if (defense.test(name)) add(1.5, '应对多人突进');
      if (name === '玻璃大炮') add(-2, '多人突进威胁生存');
    }
    if (red.n('控制') >= 3 && /防护面纱|终极不可阻挡/.test(name)) add(1, '敌方控制多');
    return {adjustment: total, reasons};
  }

  // 按用户可见的价值分独立评级，候选数量和排名不影响档位；缺少有效样本时不定级。
  function grade(score) {
    if (!Number.isFinite(score)) return null;
    if (score >= 65) return 'S';
    if (score >= 55) return 'A';
    if (score >= 45) return 'B';
    if (score >= 35) return 'C';
    return 'D';
  }
  const cardScore = value => round(clip(50 + 3 * value, 0, 100));
  const smooth = (delta, games) => delta * games / (games + 300);

  function cardFor(ctx, name) {
    const {hero, band} = ctx;
    const stats = hero?.augments?.[name];
    const source = validStats(stats?.[band]) && validStats(hero?.stats?.[band]) ? band : 'all';
    const sample = stats?.[source], base = hero?.stats?.[source];
    const result = {name, rate: null, games: 0, band: source, baseRate: null, delta: null,
      score: null, baseScore: null, grade: null, baseGrade: null, value: null, adjustment: 0, reasons: []};
    if (ctx.outOfDate || ctx.unrated.has(name) || (ctx.cardPool && !ctx.cardPool.has(name))) {
      result.versionMismatch = true;
      result.reasons.push('暂无同版样本');
      return result;
    }
    if (!validStats(sample) || !validStats(base)) {
      result.reasons.push(!hero ? '请先选择英雄' : '缺少有效样本');
      return result;
    }
    const delta = rateOf(sample) - rateOf(base);
    const {adjustment, reasons} = synergy(ctx, name);
    // 两次换算都使用未舍入的差值。先截断基础分再叠加适配会改变极端样本的原始评分。
    const baseline = smooth(delta, sample[1]);
    const value = baseline + adjustment;
    const baseScore = cardScore(baseline), score = cardScore(value);
    if (source !== band) result.reasons.push('本段缺数据，使用全体');
    result.reasons.push('较英雄基准 ' + sign(delta) + ' 个百分点');
    if (sample[1] < (ctx.data?.lowSample ?? 300)) result.reasons.push('小样本，已降低权重');
    result.reasons.push(...reasons);
    return {...result, rate: round(rateOf(sample)), games: sample[1], baseRate: round(rateOf(base)),
      delta: round(delta), adjustment, value: round(value), baseScore, score,
      baseGrade: grade(baseScore), grade: grade(score)};
  }

  function recommendCards(ctx, candidates) {
    const options = names(candidates);
    const pool = options.length ? options : Object.keys(ctx.hero?.augments || {});
    const rows = pool.filter(name => !ctx.picked.includes(name)).map(name => cardFor(ctx, name));
    rows.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || b.games - a.games);
    return options.length ? rows : rows.filter(row => row.score !== null).slice(0, 3);
  }

  const families = [
    ['魔切', '魔宗'], ['大天使之杖', '炽天使之拥'], ['凛冬之临', '末日寒冬'],
    ['凡性的提醒', '多米尼克领主的致意', '赛瑞尔达的怨恨', '黑色切割者', '界弓'],
    ['虚空之杖', '蜕生', '放血者的诅咒', '界弓'],
    ['不朽盾弓', '斯特拉克的挑战护手', '玛莫提乌斯之噬'],
    ['亵渎九头蛇', '贪欲九头蛇', '巨型九头蛇', '挺进破坏者'],
    ['巫妖之祸', '三相之力', '冰脉护手']
  ];
  const transformed = new Map([['魔切', '魔宗'], ['炽天使之拥', '大天使之杖'], ['末日寒冬', '凛冬之临']]);
  const basic = name => transformed.get(name) || name;
  // 上层只传当前英雄的有效偏好。归一化不反写设置，故切局时可以复用同一份收藏。
  function preferences(input) {
    const exclude = [...new Set(names(input?.exclude).map(basic))];
    const blocked = new Set(exclude);
    const priority = [...new Set(names(input?.priority).map(basic))].filter(name => !blocked.has(name));
    const style = ['damage', 'defense'].includes(input?.style) ? input.style : 'balanced';
    return {style, priority, exclude, counters: input?.counters !== false};
  }
  function available(owned, name) {
    return !owned.includes(name) && !families.some(row => row.includes(name) && row.some(item => owned.includes(item)));
  }
  function itemTypes(ctx, name) {
    return arr(ctx.data?.itemTypes?.[name]);
  }
  function matchesStyle(ctx, name) {
    const types = itemTypes(ctx, name);
    if (ctx.preferences.style === 'defense') {
      return types.some(t => ['Health', 'Armor', 'MagicResist', 'SpellBlock', 'Tenacity'].includes(t))
        || ['不朽盾弓', '炽天使之拥'].includes(name);
    }
    if (ctx.preferences.style === 'damage') {
      return types.some(t => ['Damage', 'SpellDamage', 'AttackSpeed', 'CriticalStrike', 'ArmorPenetration', 'MagicPenetration', 'OnHit'].includes(t));
    }
    return false;
  }
  function itemFit(ctx, name) {
    const types = itemTypes(ctx, name);
    for (const pick of ctx.picked) {
      if (upgradeTargets(pick).includes(name)) return {bonus: 25, why: '匹配' + pick, upgrade: true};
    }
    let fit = {bonus: 0, why: ''};
    for (const pick of ctx.picked) {
      if ((health.includes(pick) || conversion.includes(pick)) && types.includes('Health'))
        return {bonus: 3, why: '叠生命配合' + pick};
      const route = routeFor.get(pick);
      if (route && route.bonus > fit.bonus && (route.fits(name, types) || (frequent.includes(pick) && sustainedCasting(types))))
        fit = {bonus: route.bonus, why: route.gear + '配合' + pick};
    }
    return fit;
  }

  // 散件只提供属性方向。离线包没有商店合成树，不能据此断言能合成某件装备。
  function partMatch(ctx, name) {
    const types = itemTypes(ctx, name);
    return ctx.parts.find(part => {
      const tags = itemTypes(ctx, part).filter(t => ['Health','AbilityHaste','Mana','AttackSpeed','CriticalStrike','OnHit','SpellDamage'].includes(t));
      return tags.length > 0 && tags.every(t => types.includes(t));
    });
  }

  function recommendations(ctx, skipped) {
    const {hero, items, preferences: prefs} = ctx;
    const gear = [];
    if (!hero) return gear;
    const owned = items.map(basic);
    const blocked = new Set(prefs.exclude);
    const favorites = new Map(prefs.priority.map((name, i) => [name, i]));
    const stats = new Map(arr(hero.items).filter(item => item?.name).map(item => [item.name, item]));
    const plans = new Map();
    // 最先匹配已出路线，再按样本、顺序和强化适配比较。持有胜率易受顺风局偏差影响。
    function plan(name, priority, why) {
      if (blocked.has(basic(name)) || !available(owned, name)) return;
      const fit = itemFit(ctx, name);
      priority += fit.bonus;
      if ((plans.get(name)?.priority ?? -Infinity) < priority) {
        plans.set(name, {priority, upgrade: !!fit.upgrade, reason: [why, fit.why].filter(Boolean).join(' · ')});
      }
    }
    let route;
    for (const row of arr(hero.builds)) {
      const parts = names(row?.items);
      const matches = parts.filter(item => owned.includes(item)).length;
      if (!parts.length || !validStats(asStats(row))) continue;
      if (parts.some(item => !owned.includes(item) && (blocked.has(basic(item)) || !available(owned, item)))) continue;
      const synergy = parts.reduce((sum, name) => sum + itemFit(ctx, name).bonus, 0);
      const aligned = parts.some(item => !owned.includes(item) && partMatch(ctx, item));
      const favored = parts.some(item => !owned.includes(item) && favorites.has(item));
      const priority = 8 * matches + Math.log10(row.games) + (rateOf(asStats(row)) - 50) * 0.12 + synergy * 0.4
        + (favored ? 3 : 0) + (aligned ? 1 : 0);
      if (!route || priority > route.priority) route = {parts, matches, priority, row};
    }
    // 一次只选一套核心路线，避免把同一英雄的物理与法术方案混成一套。
    if (route) {
      const {parts, matches, row} = route;
      parts.filter(item => !owned.includes(item)).forEach((name, i) => {
        const order = row.ordered !== false;
        const part = partMatch(ctx, name);
        const why = matches ? '衔接已有出装' : part ? '属性契合' + part : (row.band === 'high' ? '前 5% 常用组合' : '常用组合');
        plan(name, 20 - (order ? i * 3 : 0), why);
      });
    }
    for (const row of stats.values()) {
      if (!validStats(asStats(row))) continue;
      // 低频的通用成装只在已有对应强化时考虑，避免少量娱乐出装主导榜单。
      const upgraded = ctx.picked.some(p => upgradeTargets(p).includes(row.name));
      if (row.games < Math.min(300, (hero.stats?.all?.[1] || 0) / 1000) && !upgraded) continue;
      const priority = Math.log10(row.games) + (rateOf(asStats(row)) - 50) * 0.08;
      plan(row.name, priority, upgraded ? '' : '常见成装');
    }
    const sequence = [...plans].sort((a, b) => b[1].priority - a[1].priority);
    // 只提升一件符合风格的核心件或高频成装，防止整个列表被单一属性占据。
    // 已有升级强化的目标优先于偏好。没有偏好时完全沿用原先的分数顺序。
    const styled = prefs.style === 'balanced' ? undefined : sequence.find(([name]) =>
      matchesStyle(ctx, name) && (route?.parts.includes(name) ||
        stats.get(name)?.games >= (hero.stats?.all?.[1] || 0) * 0.01))?.[0];
    if (styled || favorites.size) {
      const index = name => favorites.get(name) ?? (name === styled ? favorites.size : favorites.size + 1);
      sequence.sort(([a, left], [b, right]) =>
        Number(right.upgrade) - Number(left.upgrade) || index(a) - index(b));
    }
    for (const [name, plan] of sequence) {
      if (!available(owned, name)) continue;
      const row = asStats(stats.get(name));
      const validRow = validStats(row);
      const label = favorites.has(name) ? '个人优先' : name === styled
        ? (prefs.style === 'defense' ? '生存偏好' : '输出偏好') : '';
      gear.push({name, rate: validRow ? round(rateOf(row)) : null,
        games: validRow ? row[1] : 0, reason: label ? label + ' · ' + plan.reason : plan.reason});
      owned.push(name);
      if (gear.length === 3) break;
    }
    if (skipped) {
      const purchased = items.map(basic);
      for (const name of prefs.priority) {
        if (gear.some(row => row.name === name)) continue;
        const reason = purchased.includes(name) ? '已购或已升级'
          : !available(purchased, name) ? '与已购装备互斥'
          : !available(owned, name) ? '与优先级更高的建议互斥'
          : !validStats(asStats(stats.get(name))) ? '缺少该英雄的成装样本'
          : !plans.has(name) ? '持有场次不足' : '本次未进入前三';
        skipped.push({name, reason});
      }
    }
    return gear;
  }

  function counterItems(ctx) {
    const {hero, red, items, picked} = ctx;
    if (!hero || !ctx.preferences.counters) return [];
    const tags = profile(hero);
    const frontline = tags.includes('前排');
    const types = items.flatMap(item => itemTypes(ctx, item));
    const attack = types.filter(t => t === 'Damage').length;
    const magic = types.filter(t => t === 'SpellDamage').length;
    // 单件装备可能同时带暴击与法强，只有出装倾向明确后才覆盖英雄默认定位。
    const ap = Math.abs(magic - attack) >= 2 ? magic > attack : tags.includes('魔法');
    const tank = frontline && !attack && !magic && !tags.includes('普攻');
    const onHit = tags.includes('普攻') || types.includes('OnHit');
    const opposing = red.players.map(p => names(p.items));
    const countBuild = f => opposing.filter(build => build.some(f)).length;
    const healing = red.n('回复') >= 2 || countBuild(name => /饮血剑|无穷饥渴|焚天|振奋盔甲|月石再生器/.test(name)) >= 2;
    const armor = countBuild(name => itemTypes(ctx, name).includes('Armor'));
    const resist = countBuild(name => itemTypes(ctx, name).includes('SpellBlock'));
    const carries = countBuild(name => itemTypes(ctx, name).includes('CriticalStrike'));
    const counters = [], owned = [...items];
    function add(name, reason) {
      if (ctx.preferences.exclude.includes(basic(name)) || !available(owned, name)) return;
      if (/靴$/.test(name) && (Number(hero.id) === 69 || owned.some(i => /靴$|胫甲$/.test(i)))) return;
      counters.push({name, reason});
      owned.push(name);
    }
    if (healing && !items.some(i => /莫雷洛秘典|荆棘之甲|凡性的提醒|炼金朋克链锯剑/.test(i))) {
      if (tank && red.n('普攻') >= 2) add('荆棘之甲', '多回复，承受普攻时施加重伤');
      else if (ap && !tank) add('莫雷洛秘典', '对方回复多，魔法伤害挂重伤');
      else if (!tank) add(frontline ? '炼金朋克链锯剑' : '凡性的提醒', '对方回复多，物理伤害挂重伤');
    }
    if (armor >= 2 && !ap && !tank) add(frontline ? '黑色切割者' : '多米尼克领主的致意', '多名敌方英雄已堆护甲');
    if (resist >= 2 && ap && !tank) add('虚空之杖', '多名敌方英雄已堆魔抗');
    if (red.n('护盾') >= 2 && !ap && !tank) add('巨蛇之牙', '敌方护盾来源多，考虑破盾');
    if (red.n('前排') >= 2 && !tank) {
      if (onHit && !ap) add('破败王者之刃', '多前排，用普攻处理高生命目标');
      else if (ap) add('兰德里的折磨', '多前排，持续技能消耗');
      else add('黑色切割者', '多前排，持续物理伤害削甲');
    }
    if (frontline && carries >= 2) add('兰顿之兆', '多人已出暴击装备');
    if (red.physical >= 3 || red.n('普攻') >= 3) {
      if (tank || (frontline && red.n('普攻') >= 3)) add('冰霜之心', '敌方普攻压力高，贴身减攻速');
      else if (ap) add('中娅沙漏', '物理或普攻压力高，保留金身');
      else add(frontline ? '死亡之舞' : '铁板靴', '防范物理伤害和普攻');
    }
    if (red.magic >= 3) {
      if (tank || (frontline && !attack && !magic)) {
        add(tags.includes('回复') || picked.includes('急救用具') ? '振奋盔甲' : '自然之力', '敌方法术伤害多，补魔抗');
      } else add(ap ? '女妖面纱' : '玛莫提乌斯之噬', '敌方法术伤害多，补魔抗');
    }
    if (red.n('突进') >= 2 && !frontline) add(ap ? '中娅沙漏' : '不朽盾弓', '应对多人突进的爆发');
    if (red.n('控制') >= 3 && !items.some(i => itemTypes(ctx, i).includes('Boots')) && Number(hero.id) !== 69)
      add('水银之靴', '控制多时考虑韧性，击飞除外');
    return counters.slice(0, 3);
  }

  function equipment(data, state = {}) {
    const ctx = context(data, state);
    const skipped = ctx.hero ? [] : ctx.preferences.priority.map(name => ({name, reason: '请先选择英雄'}));
    const gear = recommendations(ctx, skipped);
    return {gear, counters: counterItems(ctx), preferences: ctx.preferences, skipped};
  }

  // 生成客户端手动导入的单页精简格式，不读写客户端配置。两类建议是可替换的选项。
  function itemSet(data, state = {}) {
    const ctx = context(data, state);
    const id = ctx.hero?.id;
    if (!count(id) || !id) throw new Error('请先选择有效英雄。');
    const gear = recommendations(ctx);
    const counters = counterItems(ctx);
    // 成装列表不包含鞋子，补充本版本两种对策鞋的标准编号。无映射时拒绝导出，防止漏项。
    const ids = new Map([['铁板靴', 3047], ['水银之靴', 3111]]);
    const pending = new Set([...gear, ...counters].map(item => item.name));
    for (const hero of arr(data.champions)) {
      for (const item of arr(hero?.items)) {
        if (!pending.has(item?.name) || !count(item.id) || !item.id) continue;
        if (ids.has(item.name) && ids.get(item.name) !== item.id)
          throw new Error('装备编号存在冲突，请核对数据包。');
        ids.set(item.name, item.id);
      }
    }
    const blocks = [];
    for (const [type, rows] of [['装备建议', gear], ['对策备选', counters]]) {
      const items = [];
      for (const {name} of rows) {
        if (!pending.delete(name)) continue;
        if (!ids.has(name)) throw new Error('缺少装备编号，无法导出「' + name + '」。');
        items.push({id: String(ids.get(name)), count: 1});
      }
      if (items.length) blocks.push({items, type});
    }
    if (!blocks.length) throw new Error('暂无可导出装备，请检查已购与排除列表。');
    return {title: '海斗镜 · ' + ctx.hero.name, associatedMaps: [12], associatedChampions: [id], blocks};
  }

  // 只有五人字段齐全时才使用队内占比，缺项不按 0 补齐。近期战绩不替代当局表现。
  function scoreboard(side) {
    const {players, heroes} = side;
    function total(field) {
      if (!players.every(p => p.name && valid(p[field]))) return null;
      return players.reduce((sum, p) => sum + p[field], 0);
    }
    const kills = total('k'), damage = total('damage'), taken = total('taken'), gold = total('gold');
    return players.map((p, i) => {
      const row = {name: heroes[i]?.name || clean(p.name), score: null, reason: '等待本局击杀、死亡和助攻'};
      if (!row.name || ![p.k, p.d, p.a].every(count)) return row;
      if (!p.k && !p.d && !p.a && !(p.damage > 0 || p.taken > 0)) {
        row.reason = '暂无交战数据';
        return row;
      }
      const contribution = p.k + 0.5 * p.a;
      let score = 50 + 28 * (contribution - p.d) / (contribution + p.d + 4);
      const reasons = [p.k + '/' + p.d + '/' + p.a];
      if (kills && p.k + p.a <= kills) {
        const participation = (p.k + p.a) / kills;
        score += 10 * (participation - 0.6);
        reasons.push('参团 ' + Math.round(participation * 100) + '%');
      }
      const front = profile(heroes[i]).includes('前排');
      if (damage) {
        const share = p.damage / damage;
        score += (front ? 8 : 14) * clip(5 * share - 1, -1, 1);
        reasons.push('输出 ' + Math.round(share * 100) + '%');
        if (gold && p.gold > 0) {
          const efficiency = share / (p.gold / gold);
          score += 5 * clip(efficiency - 1, -1, 1);
          row.efficiency = round(efficiency);
          reasons.push('输出/经济 ' + row.efficiency + '×');
        }
      }
      if (taken) {
        const share = p.taken / taken;
        score += (front ? 12 : 5) * clip(5 * share - 1, -1, 1);
        reasons.push('承伤 ' + Math.round(share * 100) + '%');
      }
      row.reason = reasons.join(' · ');
      row.score = round(clip(score, 0, 100));
      return row;
    });
  }

  function analyze(data, state = {}) {
    const ctx = context(data, state);
    return {
      cards: recommendCards(ctx, state.candidates),
      gear: recommendations(ctx),
      counters: counterItems(ctx),
      team: matchup(ctx),
      players: [...scoreboard(ctx.blue), ...scoreboard(ctx.red)]
    };
  }
  const Engine = Object.freeze({profile, analyze, draft, preferences, equipment, itemSet, grade, compatiblePool,
    sampleWeight: games => smooth(1, games),
    // 无历史样本时只核对当前搭配，不生成分数或把条件写入历史评分。
    cardContext(data, state, name) {
      const ctx = context(data, state);
      if (!ctx.hero || ctx.outOfDate || ctx.unrated.has(name) || !Object.hasOwn(data.rarities || {}, name) ||
          (ctx.cardPool && !ctx.cardPool.has(name))) return [];
      return synergy(ctx, name).reasons.map(reason => reason.replace(/ [+-][\d.]+$/, ''));
    },
    card: (data, state, name) => cardFor(context(data, state), clean(name))});
  if (typeof module !== 'undefined' && module.exports) module.exports = Engine;
  root.Engine = Engine;
})(globalThis);
