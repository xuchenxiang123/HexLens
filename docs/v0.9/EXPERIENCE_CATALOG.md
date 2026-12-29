# 流派图鉴与局外试算 · E3

在主窗原有滚动区域中各放一个专用容器。两个组件只换容器内的展示，不读存档、不发请求、不注册全局事件。搜索、分页、表单、关注与保存由主窗控制。来源、个人文字和模型假设都用文本节点显示。

## 图鉴与收藏

浏览器依次加载 build-match.js、experience-catalog.js 和 experience-catalog.css。CommonJS 导出同一接口。输入是**库原始行**，保留稳定 ID。不要传给它 [E1 详情](EXPERIENCE_PATHS.md) 使用的求值行，后者的 id、status 和 summary 已有不同含义。

```js
HexExperienceCatalog.render(target, {rows, total, favorites, activeId, hero})
```

- rows 由主窗完成筛选和分页，一页至多 12 条，保留原顺序。total 是全部命中数，favorites 为稳定 ID 数组。hero 为本局英雄或空串，activeId 仅传主动关注路线的稳定 ID。只有 ID 一致且与已给英雄相符才标「本局关注」。收藏、关注、案例和证据等级分开显示。
- 读取 id、name、hero、status、summary、gear、gearChoices、order、sample、popularity。必需装备按 gear 列出，任一可替装备与主装同组。三件套的统计以 order 前三件为准，不能从必需装备反推。展开可见有序或无序、样本分段、三件装备、单卡或案例的原始说明。没有三件套样本时不补零。个人行不沿用原条目的统计。单卡持有、出装人次与社区案例均不能证明完整玩法的强度。
- 三个原生按钮的 data-v 都为库稳定 ID。buildSee 查看详情，buildStarRaw 切换收藏，buildCloneRaw 打开个人草稿。没有设置本局关注的按钮。review、invalid 与未识别证据标为仅查阅，宿主打开只读详情，不能交接、推荐或关注。复制只进入待核个人草稿，经显式确认与再次校验才可另存。主窗按最新状态重绘，不做乐观写入。
- 重新渲染时若焦点仍在列表内部，优先保留同一稳定 ID 的操作和展开状态。当前项消失后取邻行同一操作，空列表回到结果计数。主窗筛选框、页码或关闭键有焦点时不抢焦点。需复用同一 target 才能保留列表内焦点。外部表单和返回路径由宿主管理。

## 强化试算

加载 experience-odds.js 与 experience-odds.css。只传入 [模拟器](../../app/build-probability.js) 的结果。两组件的 render 都返回新增 section，另提供只读 model 便于测试。无结果时传 null，撤下旧数字。模拟器报错由主窗保留原始原因。

```js
HexExperienceOdds.render(target, result)
```

| 玩家要核对的事 | 结果和阅读方式 |
| --- | --- |
| 首排能见到目标吗 | first.row 是初始基准。已输入首排未中时，仍以「未扣除已见卡」注明原始口径 |
| 继续刷一格或一排呢 | first.single 与 first.fullRow 独立比较。first.afterMiss 为按首轮实际设定续刷。首轮升阶与未设置续刷单列，余池不足或假设不成立时保留不适用 |
| 到最后一轮能集齐吗 | any 为至少新获一组，complete 含已经持有的组。逐轮显示 steps 和实际新增格，perGroup 依照输入顺序列出最终持有概率。每轮最多取一组，多组同现按输入顺序取首个未完成组 |

仅处理概率排版。合法非零小值、接近上界的估计用不等式，null 是不适用，非法值待核对。浮点求和偶尔会越过边界，只有越界不超过 8 个 Number.EPSILON 时按边界显示，原始结果不变。单卡胜率、结算持有数不参与试算。假设不覆盖实际权重、保底、操作、装备、完整构筑或胜负。请把目标组和轮次输入留在结果前面，仅在局外显示。

## 复测与证据边界

```sh
node --test tests/experience-catalog.test.cjs tests/build-probability.test.cjs
electron tests/experience-catalog-scenes.cjs ../work/v09/experience/catalog-verify
```

- 包 2026122901 按 12、50、100、173 位英雄依次核对。290 条可交接流派按同轮、版本、模式模拟预选、收藏、三列和四列、确认撤销、装备变化、阵亡复活、复盘与换局。另两条待复核资料保留在图鉴与只读详情中。跨局先重新确认版本，确认后也不续用上一局关注。
- 396 × 480、454 × 756、760 × 756 各用 100%、125%、150%、175%、200% 的设备像素比模拟。每组过一遍 292 行图鉴及 E1 详情，含 2 条隔离行。再检查 5 组图鉴、9 组试算和键盘路径。共 240 组记录、17 张截图，输出到脚本参数给定的本机目录。核对两种 ID、样本顺序、文本溢出、首屏按钮、页底重绘焦点、未授权动作和空结果。示例中的小卡池仅供核算。
- 仅作模块与隔离主窗验证。没有加载真实用户预载、存档、外网和客户端。测试页中注入模拟数据，主窗真实搜索、分页、收藏持久化、个人编辑器、更新和复盘入口由主控接线后再验。Windows 系统缩放、中文字体、焦点、辅助技术与独占全屏仍待实机记录。详情与草稿的交接条件参见 [E1](EXPERIENCE_PATHS.md) 和 [E2](EXPERIENCE_DRAFT.md)。
