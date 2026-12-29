# HexLens 数据来源和第三方声明

## 来源与许可

- 海克斯大乱斗统计数据由 [czgreat / AramHex](https://github.com/czgreat/aramhex-data) 发布。随附数据来自 [data-v29 常规模式](https://github.com/czgreat/aramhex-data/tree/data-v29/patches/16.24/normal)，沿用 [CC BY-NC 4.0 署名－非商业性使用](https://creativecommons.org/licenses/by-nc/4.0/deed.zh-hans)。使用、分享和改编数据时请保留来源、许可及变更说明，仅用于非商业用途。
- 英雄英文代号、搜索别名和职业来自[腾讯《英雄联盟》公开英雄目录](https://game.gtimg.cn/images/lol/act/img/js/heroList/hero_list.js)。游戏名称、英雄、装备和强化符文等权利归原权利人。HexLens 与这些机构及数据作者没有隶属或背书关系。
- 本工具按英雄 ID 关联英雄、符文、装备和三件套，补充搜索关键词及职业，精简为离线 JS。英雄与符文保留胜场、出场数，胜率由两者相除得到。装备按持有场次降序排列。原始统计和本工具自行推导的建议应分开理解。

### 许可适用范围

| 文件或内容 | 来源和使用条件 |
| --- | --- |
| `app/data.js` | 将 AramHex 英雄、强化、装备及分段统计关联、精简并转换为 JavaScript，再补充腾讯英雄目录中的名称、别名和职业。AramHex 部分遵循 CC BY-NC 4.0。 |
| `mcp/catalog.json` | 从同一期 AramHex 数据中摘取并重新组织装备和强化的名称及编号。保留 AramHex 署名和非商业使用条件。 |
| `app/icon-index.json` | 依照 [CommunityDragon 16.24 简体中文目录](https://raw.communitydragon.org/16.24/plugins/rcp-be-lol-game-data/global/zh_cn/v1/cherry-augments.json) 对应的游戏资源计算缩略特征，按随包符文编号分组。图标权利归 Riot Games，不含 PNG 原图。 |
| `app/riotgames.pem` | [Riot Games 公开的客户端证书](https://static.developer.riotgames.com/docs/lol/riotgames.pem)，用于校验本机游戏接口的 HTTPS 连接。原权利归 Riot Games。 |
| 游戏名称、商标和第三方资料 | 各归原权利人。项目的 MIT 许可不授予这些内容的使用权。 |
| Windows 便携包中的 Electron 和 Chromium | 运行时自带 `LICENSE` 和 `LICENSES.chromium.html`。再分发时须保留这些文件，不能用项目的 MIT 许可覆盖。 |

引用随附统计时可使用下列署名。改编者还应注明自己的变更，并保留适用的原始声明。

> 海克斯大乱斗统计数据（[czgreat / aramhex-data](https://github.com/czgreat/aramhex-data)），[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)。HexLens 对原表进行了筛选、关联和格式转换。

上述统计的使用受[许可全文](https://creativecommons.org/licenses/by-nc/4.0/legalcode.zh-hans)约束。未经另行授权，不得将这部分数据用于商业目的。导出、打包或改变文件格式不改变原数据许可。商业使用原创代码时，需要移除或替换受限数据，或另行获得相应授权。

## 0.9 流派库

[原始研究行](data/builds/)和[维护工具](tools/build-catalog.cjs)使用上述 data-v29 常规数据核对英雄、装备、三件套顺序与单卡样本。由这些数据派生的统计、研究表和独立数据包同样遵循 czgreat / AramHex 的 [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/deed.zh-hans)。HexLens 新增稳定编号、分组、来源标记、模式校验与成型条件。英雄与技能、强化、装备和演出的事实资料来自[国服与 Riot 公告、Data Dragon 及 CommunityDragon](docs/v0.9/DATA_SOURCES.md)，权利归原权利人。社区链接用于说明证据范围，未打包第三方视频、音频或网页素材。原作者未对本项目背书。

## 随附样本

16.24 常规模式覆盖 2026 年 12 月 10 日至 23 日北京时间 11 时前结束的对局。艾欧尼亚、黑色玫瑰和联盟一区至五区的样本直接合并，包含 64,451,257 场有效对局、173 位英雄。仅有汇总统计，无个人 ID、完整对局或个人隐藏分。

- 全体样本包含未分档玩家。娱乐、中分、前 5% 采用 AramHex 各区自估分，按 12 月 19 日 22 时的分数回溯划分。娱乐低于 1600，中分为 1600 至不足 2400，前 5% 为 2400 及以上。近 30 天有效场次不足 31 或没有评分的玩家只计入全体。这里的分档与官方段位、Hexdata 会员分档不可直接对应。
- 英雄与符文统计取对局结束时持有的符文，同人同 ID 去重。只反映统计关联，无法说明某次选择带来的因果提升。上游把少于 3,000 人次的组合标为低样本。
- 普通成装表使用全体样本中的至少 300 秒对局，并排除规定的装备干扰符文持有者。单件持有胜率受经济、局长及顺逆风影响。不能将英雄出场数直接用作此表的持有率分母。
- 三件套由上游筛选，主要使用前 5% 样本，部分英雄改用全体。第 29 期佛耶戈按组合汇总，工具按数据说明将其标为无序。常规英雄按前三件传说装备的先后顺序统计。

## 识别词库同步

桌面端在「设置 → 海克斯词库与更新」中提供单次检查和可选的自动同步。默认关闭自动检查。启用后，启动时和每小时唤醒一次检查逻辑，仅在本机读取关闭且上次成功检查已满 24 小时或尚未检查时请求。当前进程内失败后自动等待 24 小时，可在 10 秒后手动重试。识别本身没有每日额度。

来源为 [AramHex 公开发布清单](https://raw.githubusercontent.com/czgreat/aramhex-data/main/latest.json)，沿用上面的 CC BY-NC 4.0 条款。只接收常规模式。补丁号和发布序号均不得倒退，更新时按固定 GitHub 标签核验元数据、同步日期、授权、文件长度、SHA-256 和编号名称唯一性。清单、元数据及符文文件上限分别为 64、128 和 256 KiB，合计超时 15 秒。摘要能检测文件损坏或混版，无法独立证明上游身份。新的数据结构或异常词表会提示检查失败，可继续用原词库。

文字词库只按 JSON 解析。词库缓存位于 Electron 用户数据目录的 lexicon.json，先写入临时文件再在同目录替换。检查不会附带对局、截图或模型密钥。新局使用可用的最新词库，已开始的本机对局及其复盘保留原卡池。程序无法从公开实时接口可靠地自动确定本局补丁号，所示版本是词库版本。上游可能晚于游戏更新，活动模式或尚未收录的卡无法保证识别。

词库和图标同步不含胜率或演出规则。词库补丁和统计包补丁不一致时，本机对局的强化评分暂停。同补丁的新增、改名、同名换编号和已移除条目也不会沿用旧分。手动局、网页预览、其他统计以及 MCP 继续使用随包统计数据。

### 图标更新

每次词库检查成功后，按相同补丁、编号与中文名的完整映射查找随包或本地索引。同补丁且映射完全一致时可复用较早发布序号的索引。找不到时才请求 `raw.communitydragon.org` 对应补丁的简体中文目录。只从固定域名下载通过路径校验的图标，不追随重定向。网络请求不携带个人对局、截图或密钥。

目录上限 1 MiB，每张 PNG 上限 256 KiB、最大 512 像素见方。最多并发 3 个请求，单次请求上限 15 秒，整批限制 16 MiB 和 180 秒。原图仅在内存中解码，缓存只保存编号分组、路径和每组 128 字节的特征。校验完成后以临时文件替换用户数据目录的 `icon-index.json`。校验和用于发现缓存损坏。

缺图、改名未对齐、网络超时或缓存损坏时，匹配不到索引的版本仍可用文字识别。上游更新可能滞后，不能把不同补丁的图标混用。局外可点「立即检查」重试，失败后至少等 10 秒。关闭自动同步不会删除已经验证的索引。

## 手动更新

查询随附数据时不需要联网或安装 Python。更新时在 HexLens 源码目录运行以下命令，使用 Python 3.9 或更新版的标准库。

```sh
python3 tools/update_data.py
```

Windows 可用 `py -3 tools/update_data.py`。脚本读取 AramHex 最新常规模式清单，按发布序号读取所需表，核验文件长度、SHA-256 摘要和对局总数，并读取腾讯公开英雄目录。完全退出程序后再更新。数据全部校验通过才替换源码版的 `app/data.js` 或便携版的 `resources/app/data.js`，重新打开生效。单文件预览需要重新生成。若希望预览结果，可加 `--output 另存文件.js`。更新后以新数据内的版本、时间和说明为准。

已有本地快照时，`--source 目录` 可离线打包。目录需包含对应的 `latest.json`、腾讯英雄目录 `hero_list.json` 和常规目录下的 `meta.json`、`heroes.json`、`augments.json`、`hero_augments.json`、`hero_items.json`、`item_metadata.json`、`core_builds.json`。有分段时保留 `bands/casual`、`bands/mid`、`bands/high` 中的 `heroes.json`、`hero_augments.json`。

## HexLens 原创代码许可

下列文本随 Windows 便携包分发，适用于 HexLens 原创代码及原创文档。源码根目录的 `LICENSE` 内容相同。便携包便携包根目录的 `LICENSE` 为本项目许可，`LICENSE.electron.txt` 属于 Electron。

```text
MIT License

Copyright (c) 2026 HexLens contributors

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```
