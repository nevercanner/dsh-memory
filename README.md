# dsh-memory · 星云记忆

WorkBuddy Harness (DSH) 的长期事实台账 + 3D 星图可视化面板。把值得长期保留的事实存成 JSONL，在设置页以"星云"形式呈现：每条事实是一颗星，按主题/标签/来源聚成星团，节点之间连成引力线。

## 功能

- **nebula 工具**：`add` / `search` / `list` / `stats` / `consolidate` / `mirror` / `review_status`
- **3D 星图面板**（设置页 → 星云记忆）：透视投影、自转、拖拽旋转、滚轮缩放、点击飞入、关联子树高亮；821+ 条事实按 8 个主题自动聚类 + 手动标签双视图；漂浮星尘与渐进点亮
- **自动复盘**：参照 Hermes `background_review.py` 的思路，每 8 个用户回合在快照注入提醒，让主 LLM 从对话提炼可复用事实并调用 `nebula add`，再 `review_status complete` 复位
- **Obsidian 镜像**：`nebula mirror` 按标签导出 Markdown，`/vaults` 探测 Obsidian 库并支持 `obsidian://` 深链

## 数据

- 事实库：`profiles/desktop/node_modules/dsh-memory/data/facts.jsonl`（包内 data；可用 `DSH_MEMORY_DIR` 覆盖）
- 手写原则/坑：`PRINCIPLES.md`、`MEMORY.md`（不进 facts）
- 索引与镜像：`INDEX.md`、`facts/`（由 `consolidate` / `mirror` 生成）

## 安装

在 DSH profile 的 `cordis.patch.yml` 里加入：

```yaml
- id: dsh-memory
  name: dsh-memory
  config: {}
```

然后重启 DSH。插件 client 通过 `dsh.client` 声明自动注册到设置页。

## 验收口径（三档）

任何交付项的验收结论只能取以下三档之一，禁止合并口径（例如用「面板真机 ✓」把「仅单测通过」写成「真机通过」）：

| 档位 | 名称 | 判定条件 | 必须附带的证据 |
| --- | --- | --- | --- |
| A | 真机通过 | 在真实运行环境中实际点过 / 跑过，链路端到端成立 | 真机点击记录、截图，或命令原文 |
| B | 仅单测通过 | 隔离单测全部通过，但 GUI / 真机未点 | 单测命令原文与通过行数，并注明「未点」的具体原因 |
| C | 未验 / mock | 接口已就位但通道不可用，或使用了 mock provider | 阻塞点、mock 标记与替代验证方式 |

标注规则：
- B 档必须写明未点的原因（例如 DSH 窗口被并行会话占用、a11y 树漂移、invoke 报 INVALID_ELEMENT）。
- C 档必须写明「接口就位但通道不可用」或「mock provider」，不得含糊表述为「基本可用」。
- 关键状态（git、路由、装载、点验）一律附命令原文或截图，不只给结论。

## 台账数据规范

`data/facts.jsonl` 每行一条 JSON，必须满足：

| 字段 | 要求 |
| --- | --- |
| `id` | 唯一递增的**数字**（不得写 `f-p8-NaN` 这类字面量，也不得重复） |
| `ts` | ISO 8601 时间戳（`new Date().toISOString()`） |
| `text` | 非空，事实正文，一句话讲清可复用的结论 |
| `source` | 非空，写来源（会话标识 / 项目） |
| `tags` | **字符串数组**（`["a","b"]`）；写成逗号分隔字符串会让 `nebula search` 抛 `TypeError: (r.tags || []).some is not a function` |

写入纪律：

- 先读后写：`nebula search` / `nebula list` 查过再 `add`，同一件事不重复记；
- 不要直接 append 裸行绕过 `nebula add`（绕过就会漏掉 id 分配与 tags 归一）；
- 写完重生成索引：`nebula consolidate`（等价于 `lib/index.js` 的 `regenerateIndex()`，包根 `INDEX.md` 为权威、`data/INDEX.md` 为副本，内容一致）；
- 批量修复既有坏数据用 `scripts/repair-facts.mjs`（写前自动备份 `data/facts.jsonl.bak-repair`，写后读回校验条数 / 重复 id / 断号 / 坏 tags）。

验收口径三档见上一节；「新纳入的事实是否符合规范」的自查顺序：id 数字且唯一 → ts/source 齐全 → tags 是数组 → 文本非流水账 → 与既有事实不重复。

## 设计取舍

- 走 patch 通道装配，不注入 super-injector registry（避免双实例）
- `nebula` 工具与 HTTP API 同源，面板和 agent 读写同一份 facts
- 复盘计数 sticky：漏掉的回合不会静默丢弃，只有显式 `complete` 才复位
- 事实去重按文本精确匹配；增量脚本写前备份，不覆盖历史数据
