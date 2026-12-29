# 个人草稿预览 · E2

用于局外个人编辑器与攻略学习的共同预览区域。只读查看来源、差异和声明实际对应的条件，不改写原流派、个人记录或在途对局。

## 交给主窗的接口

浏览器先加载 build-calculations、build-match、build-schema、agent-library、agent-intent、agent-draft，再加载 experience-draft.js 和独立样式 experience-draft.css。CommonJS 也导出同一 API。

- `const shown = editor.preview()` 由 A1.3 返回本次不可变结果。`HexExperienceDraft.render(target, shown, {legacy})` 只替换 target 子节点。target 为对话框内独立槽位，编辑和确认按钮放在外面。正常返回新 section。可选 legacy 是相同英雄的 0.8 已求值行，通用路线由宿主保证取自同英雄的旧档。没有旧档可省略第三个参数。
- `HexExperienceDraft.model(shown, {legacy})` 返回用于验收的本地文本对象。原始声明差异、实际必需、未知片段、手填、争议和来源各自分列。使用主控 effective 处理特殊的双向返还约束。时间 0 和零上限保留，发布日期没有则显示未知。来源是未验证的纯文本，未创建可点击外链。模型对象含完整资料，不传给分析服务、缓存、诊断或局内通道。
- 草稿字段改动、确认取消、包切换、来源不符或调用预览抛错时，宿主先清空此槽并撤下原确认入口。另存操作必须使用本次原始 shown 对象。用户确认后由主控调用原 editor.confirm，再按当前包做二次校验和本地保存。无保存接口交给预览组件。个人库、历史锁版、偏好、对局权限不在此模块中改变。

## 复测

```sh
node --test tests/experience-draft.test.cjs tests/agent-draft.test.cjs tests/build-handoff.test.cjs
electron tests/experience-draft-scenes.cjs ../work/v09/experience/draft-verify
```

- 艾希双向返还作为硬条件时，原有替代声明留在对照区，实际必需强化由主控收窄。仅供参考时可保留替代。逐项查看来源时间 0 至 18.5 秒、反例与未识别片段。未知不计为已完成。
- 索拉卡的王冠与转换分两行。独立组逐组取一。装备可替与参考出装、手动数值上限和阈值分别核对。灯笼接应无核心门槛，旧档另列原强化和参考装备。
- 三尺寸、五档模拟 DPR，核对内容与展开后的横向溢出、快捷键焦点、嵌入脚本和链接风险。隐藏主窗仅供 DOM 联调，未启用真实用户配置、主窗保存、外部网络、本机客户端或游戏。Windows 实际光标和辅助技术可用性仍待实测。
