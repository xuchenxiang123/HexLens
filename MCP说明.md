# 用 AI 查询本机海斗数据

HexLens 随源码提供本地只读 MCP 服务。它让支持 stdio 的客户端查询数据、比较候选符文和分析阵容。服务使用与桌面版相同的离线数据和规则，每次只处理客户端传入的局面。它不会读取游戏、窗口内容、个人战绩、桌面版偏好或模型密钥。

**服务本身无需联网和密钥。** 如果客户端使用云端模型，客户端仍可能把提问和查询结果发给模型服务商并消耗额度。不要提交玩家名、账号、密钥或截图。

## 连接本地服务

准备 Node.js 22 或以上版本，将源码包完整解压到固定目录，保持 `app` 和 `mcp` 同级。若使用 Windows 便携包，这两个目录位于解压目录的 `resources` 内。无需 npm 安装或启动桌面程序。下面以 Windows 上的 `D:\Games\HexLens-0.6` 为例，请换成实际解压位置。用 Windows 便携包时，脚本在 `D:\Games\HexLens-0.6\resources\mcp\server.cjs`，相对源码包多一层 `resources`。桌面版的识别、出装、模型分析不依赖 MCP，应用不会自动写入客户端配置。

在 [Codex CLI](https://developers.openai.com/codex/mcp/) 中注册并检查服务。

```powershell
codex mcp add hexlens -- node "D:\Games\HexLens-0.6\mcp\server.cjs"
codex mcp list
```

支持 `mcpServers` 格式的客户端可以合并下方配置。若客户端找不到 `node`，可把 `command` 换成本机 Node 可执行文件的绝对路径。macOS 或 Linux 可将参数改为形如 `/Users/me/HexLens-0.6/mcp/server.cjs` 的绝对路径。

```json
{
  "mcpServers": {
    "hexlens": {
      "command": "node",
      "args": ["D:\\Games\\HexLens-0.6\\mcp\\server.cjs"]
    }
  }
}
```

在客户端重新加载 MCP 配置或打开新会话。试着输入「请用 hexlens 比较前 5% 分段亚索选秘术冲拳、巨人杀手和泰坦的坚决的表现。对面有蒙多医生和蕾欧娜，区分历史胜率和推荐分。」客户端应能列出 6 个本地工具。

## 工具参数

| 工具 | 用法 |
| --- | --- |
| `hexlens_champion` | `hero` 必填。查英雄编号、各档胜率、强化建议、常用成装编号和三件套。可传 `limit`、`band`。 |
| `hexlens_item` | `item` 必填。查装备编号、分类和持有样本。可传 `hero`、`limit`。 |
| `hexlens_augment` | `augment` 必填。查稀有度、常见持有英雄和分段统计。可传 `hero`、`limit`、`band`。 |
| `hexlens_compare` | `hero` 和 `candidates` 必填。比较 2 至 4 张候选，显示统计与规则调整依据。 |
| `hexlens_match` | `hero` 必填。给出选卡、单件和对策装备建议。双方 10 人齐全时提供未经实战校准的阵容估计。 |
| `hexlens_draft` | `pool` 提供 5 至 10 名不同英雄，返回最多三组五人组合。可传 `band`。 |

- 英雄可传游戏英雄编号、中文名、称号、英文代号或无歧义的别名。符文和装备可传完整中文名称或同类编号。字段 `limit` 默认 6，范围 1 至 15。
- `band` 可选 `all` 全体、`low` 娱乐、`mid` 中分和 `high` 前 5%。分段由第三方估算。返回的 `rate` 使用百分数，`games` 为样本数。单件为全体普通成装口径，三件套单独标注分档。符文统计按结算持有计算，推荐分包含本地规则修正。
- `hexlens_compare` 和 `hexlens_match` 保持原有返回结构。候选列表按价值分排序，`score` 可对照[海斗镜评级](算法说明.md#海斗镜评级)读取本局等级，值为 `null` 时不评级。浏览器和桌面端的牌面则按原卡位展示。
- 比较和局面分析可传 `allies` 最多 4 位队友、`enemies` 最多 5 位对手、`items` 最多 6 件已有装备、`picked` 最多 5 个已选强化。局面分析可传 1 至 4 个 `candidates`，省略时显示统计参考。
- 局面分析另可传 `scores`，每行需要英雄 `hero`、击杀 `k`、死亡 `d` 和助攻 `a`。可加 `damage`、`taken`、`gold`、`items`。未传战绩的英雄不评分。本人装备优先使用顶层 `items`。
- `preferences.style` 分为均衡 `balanced`、生存 `defense` 和输出 `damage`。`priority` 最多 6 件本英雄有统计的普通成装，`exclude` 最多 12 件。排除优先于收藏。`counters` 默认为 `true`，关闭可隐藏对策装备。设置只在本次请求中有效。

下面是一次 `hexlens_match` 的实际参数示例。

```json
{
  "hero": "亚索",
  "band": "high",
  "allies": ["墨菲特", "阿狸", "金克丝", "璐璐"],
  "enemies": ["蒙多医生", "蕾欧娜", "索拉卡", "烬", "布兰德"],
  "items": ["破败王者之刃"],
  "candidates": ["秘术冲拳", "巨人杀手", "泰坦的坚决"],
  "preferences": {"style": "defense", "priority": [3031], "exclude": ["收集者"], "counters": true},
  "scores": [{"hero": "亚索", "k": 8, "d": 4, "a": 10}]
}
```

## 离线验证和数据更新

在源码目录运行 `node --test tests/mcp.test.cjs`。测试会真正启动本地进程，检查发现、握手、工具调用、输入错误和超长行恢复。直接运行 `node mcp/server.cjs` 会静默等待标准输入，客户端关闭输入后自动退出。

服务通过 [MCP stdio](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio) 逐行处理 UTF-8 JSON-RPC，每条最多 64 KiB。支持 [2025-11-25 初始化流程](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle) 和 2025-06-18 兼容握手，也支持 [2026-07-28 逐请求元数据与 server/discover](https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning)。结果兼有文本和结构化内容。工具不开放任意文件、执行命令或网络请求。

统计和编号取自 [czgreat / AramHex data-v29](https://github.com/czgreat/aramhex-data/tree/data-v29/patches/16.24/normal)，遵守 [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/deed.zh-hans)。`mcp/catalog.json` 只摘取了装备、强化符文的编号和名称。按[数据说明](NOTICE-data.md)更新数据后请重启服务。若新版本或发布序号与附带编号表不匹配，额外编号表会停用。新版数据工具将符文编号写入统计包，MCP 优先读取该包。桌面识别词库的自动更新独立于 MCP，避免混合不同版本的统计。

## 可选的第三方远程服务

[aramgg 公开说明](https://dtodo.cn/zh-CN/api)提供独立的 Streamable HTTP MCP。免登录地址为 `https://data.dtodo.cn/api/mcp/public?locale=zh-CN`。可查版本、排行榜、强化说明、英雄及对比 2 至 4 张卡。页面列出的查询上限为每个 IP 每分钟 15 次、每小时 30 次、每 24 小时 50 次，全站每分钟共享 60 次。收到 HTTP 429 后按服务指定的等待时间处理。

远程综合对局建议 `recommend_match_decision` 需要该站 API Key 和带鉴权的 `/api/mcp` 端点。MCP 与 REST 共用通用额度，桌面客户端 REST 专用额度不适用。限制可能调整，请以服务商说明为准。远程选项会向第三方发送请求，随附本地服务没有连接它，也未代用户注册或开通。
