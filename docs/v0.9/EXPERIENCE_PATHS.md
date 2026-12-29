# 0.9 流派展示 · E1

## 接入约定

先加载 build-match，再加载 experience-paths.js。浏览器全局与 CommonJS 都提供 `HexExperience`，样式在现有 style.css 后加载 experience-paths.css。展示只接 `HexBuildMatch.evaluate` 产生的 flow 行，沿用现有选人、流派弹窗、HUD 和复盘通道。用一次求值结果填充所有可见区域。主控负责把模块接入共享入口、单文件预览、CSP 和便携包。旧档和 0.8 行继续原有核心任选、装备示例语义。

| 位置 | 调用与输出 | 接线要点 |
| --- | --- | --- |
| 选人 | `brief(row,{scene:'start'})` | 标题为流派名，status 是必需、替代、附加组选项或无需核心。gear 非空时 detail 为必需装备，可在摘要并列，否则 detail 为简介。摘要 small 加 xpRequirement 保留组内断行。预选按钮和本局确认由原有逻辑保留 |
| 主窗 | `brief(row,{scene:'main'})` | title、status、detail 是纯文本，放入 textContent 或经宿主转义。已满足基础和未达试算可并列。优先保留冲突与待核，再展示候选和其他说明 |
| 详情 | `detail(row,{active,manual,open,favorite,readOnly})` | 已转义的单个 details.pathItem，name 为 paths。active 传当前行是否为关注项，manual 区分明确关注与自动匹配。readOnly 或 review、invalid 证据不产生按钮。只有 0.8 行保留适用于旧版的说明，避免整页笼统写“核心任选” |
| 战斗 | `brief(row,{scene:'battle',mode})` | 仅对主动关注的 flow 行使用。把非空 title 与 status 合成一行。minimal 不自动显示，smart 在明确完成后收起，always 保留简要状态。空字段不覆盖已有待确认、补记及系统告警。无实时操作指令 |
| 阵亡与查看 | scene 取 dead 或 inspect | 复用原 title、gear、counter 三行，分别对应 title、status、detail。minimal 隐去自动阵亡提示，主动查看仍可用。仅在 isDead 严格为 true 时进入阵亡，复活或标志丢失时还原战斗场景。选卡、补记优先 |
| 复盘 | scene 取 review，详情使用 readOnly | 由主控传已锁定的历史求值结果。版本、来源或条件不可用时保留待核，不拿现包反算旧局 |
| 三、四列 | 继续使用 HexHUD.build 和 HexBuildMatch.card | 点击推断、候选与本轮确认分开。列序、评级、品质和已确认事实由原模块传入。E1 不注册快捷键、不启动采集或增加显示窗口 |

详情按钮 data-a 只含 setPath、buildStar、buildTrack、buildCopy、buildProbability，data-v 都取 row.id。宿主点击时在当前视图查找行，收藏持久化使用 row.uid。避免直接把兼容 ID 当作跨版本身份。当前已手动关注时 setPath 禁用，返回自动匹配仍使用原入口。无核心强化时不显示集卡概率按钮。资料标题只作文本。长名字在战斗中优先缩短，过长条件整项改用主控汇总，完整条件在主窗保留。

### 同景核对

1. 锤石叠甲重击。选人确认，进局后看三列与四列，装甲冲击在候选时仍为未满足。推断显示待确认，确认后保留手动核对，撤销恢复当时卡位。关注与否评分相同。
2. 锤石灯笼接应。没有核心门槛，凛冬之临为必需，其他装备可作参考。升级末日寒冬仍满足，售出退回缺失。索拉卡王冠另需二选一，任取两种转换都不能代替王冠。另一条单核心可替的祈愿路线按替代规则展示。
3. 艾希大法师。模拟 E4 / R3、两槽急速 0、持有大法师与残疫并核对手动项。看见“基础已满足 · R 差 42 秒、E 差 42 秒”。未填写时保留未知，233 / 234 仍有单向缺口，234 / 234 仅理论达标。技能充能和施放间隔分别说明。复盘只读，原条件不随另一次试算改变。
4. Windows 待验。主控接线后从实际选人到开局、三列刷新到四列、撤销与换局，逐项记下主窗、原生、Electron 和 Game Assist 在显示时的差异。当前 Game Assist 只分发非空选卡，不能据此宣称已支持常驻、阵亡或键盘。保持同一设置分别复测无边框与独占的可见性、焦点、穿透和切出恢复，参照 [显示规范](../DESIGN_SYSTEM.md) 与 [玩家操作](../PLAYER_FLOW.md)。不申请新权限。

### 本地复现

```sh
node --test tests/experience-paths.test.cjs
for factor in 1 1.25 1.5 1.75 2
do
  electron tests/experience-scenes.cjs "../work/v09/experience/verify/$factor" "$factor" || exit 1
done
```

脚本复用原始 pilots、mechanics、build-version、legacyId、匹配、预选、对局、计算与 HUD。只在隐藏测试页把组件填进现有容器，键盘输入与 DPR 由该测试页模拟，并核对内宽、像素比、PNG 尺寸、文字溢出、控件命中、焦点、卡位与评级。通过的测试不代表已接入主入口或已获得 Windows 实机证据。未操作系统焦点、游戏或全局快捷键。
