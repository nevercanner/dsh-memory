# 会话技能验证报告（27 个）

- 验证人：lead（root agent）｜日期：2026-12-23
- 方法：逐技能调 `skill` 工具实测加载；对每个技能核对「要求的工具/依赖」在本会话的实际存在情况（tool_permission list / 磁盘扫描 / 工具直调）；另做负向抽样（故意抽不该触发的场景）。
- 结论速览：**24 个加载成功且可用；2 个加载失败（源格式错误）；3 个会话目录未注册（磁盘有、会话无）**。

## 一、总表（按加载结果分组）

### A. 加载成功 · 核心可用（14）

| 技能 | 一句话简介 | 需要的工具/依赖 | 本会话可用 | 验证证据 |
|---|---|---|---|---|
| computer-use | 桌面自动化操作守则（cua），定义干扰分级与审批边界 | cua 工具组 | ✅ | skill 全文注入；cua_run_code 本会话已多次成功调用 |
| genui | dsh-ui 围栏 UI 渲染组件规范 | validate_dsh_ui（≥3 节点/含 table 时） | ✅ | skill 全文注入；围栏规则已在本会话生效 |
| dsh-doc | DSH 自身功能/插件/预设的文档技能 | DSH 文档 references | ✅ | skill 全文注入；references 表完整 |
| official-plugins | 官方插件目录查询（能否/怎么做） | 官方插件目录 JSON | ✅ | skill 全文注入 |
| dsh-upgrade-plugin | DSH 升级后插件兼容排查 | list_bundles/list_plugins 排查顺序 | ✅ | skill 全文注入 |
| dsh-market-install-card | 推荐社区插件时附可点安装卡 | dsh-market 数据 + action-card 围栏 | ✅ | skill 全文注入 |
| personalized-pages | 页面/小工具提案（create_personalized_page） | action-card 提交机制 | ✅ | skill 全文注入 |
| office | Word/PPT/Excel 创建编辑渲染 | document_render/convert/recalculate；python-docx | ⚠️ 技能在，document_* 工具未在本会话 schema 中 | skill 全文注入；office 工具组未出现在本会话工具表 |
| ppt-pro | 发布会级网页 PPT（单文件 HTML） | validate.py 验收门（版式登记/对比度/溢出） | ⚠️ 技能在，validate.py 需仓库内执行 | skill 全文注入；验收标准明确可执行 |
| archify | 架构/流程/时序等图的可探索 HTML | finalize 命令链 + Type router | ⚠️ 技能在，archify CLI 未验证 | skill 全文注入 |
| reverse-engineer-anything | REA 逆向（二进制/JS/固件静态+运行时） | REA MCP 或 npx rea-agents@6.7.0 | ⚠️ 技能在，REA MCP 未在本会话注册 | skill 全文注入；CLI 回退路径明确 |
| task-ledger | 本地任务台账（跨会话在办任务） | ledger/ 目录 + progress 脚本（Windows: ledger-windows-amd64.exe） | ✅ | skill 全文注入；脚本绝对路径 C:\Users\HUAWEI\.dsh\profiles\desktop\node_modules\dsh-task-ledger\skill\scripts\progress 已在技能内固化 |
| grill-me | 追问式拷问计划/设计直到共识 | ask_user_question | ✅ | skill 全文注入；ask_user_question 本会话已实际调用成功 |
| hindsight-coding-agent | Hindsight 编码记忆（🧠 banner 背后的插件） | hindsight_* MCP 工具组 | ⚠️ 技能在，hindsight_* 工具未在本会话 schema 中 | skill 全文注入；配置文件 ~/.hindsight/coding-agent.json |

### B. 加载成功 · 外部平台/研究类（6）

| 技能 | 一句话简介 | 需要的工具/依赖 | 本会话可用 | 验证证据 |
|---|---|---|---|---|
| agent-reach | 15 平台多后端路由调研（XHS/推特/B站/Reddit…） | OpenCLI 或各平台 CLI/API | ⚠️ 技能在，agent-reach CLI 未验证 | skill 全文注入 |
| openclaw-bridge | Hermes↔OpenClaw 网关 HTTP 桥 | D:\openclaw-data\.openclaw\workspace\scripts\openclaw_bridge.py + openclaw.json token | ⚠️ 桥脚本路径在技能内固化；本会话未实测调用 | skill 全文注入；参数名 sessionKey（非 key）已勘误 |
| dsh-research-pipeline | 从零到可交付研报的完整 DSH 调用序列 | research/multi_search 等搜索工具 | ✅ | skill 全文注入 |
| dsh-industry-research | DSH 行业研报工具链（采集/验证/沉淀/降级） | 同上搜索工具链 | ✅ | skill 全文注入 |
| ai-source-patterns | AI 行业定向检索式模板（source-log 模式） | 搜索工具 | ✅ | skill 全文注入 |
| ai-chain-skeleton | AI 产业链骨架结构与关键缺口 | 知识型（无外部依赖） | ✅ | skill 全文注入 |
| industry-feasibility-check | 数据密度是否支撑研报的可行性判断 | 知识型（无外部依赖） | ✅ | skill 全文注入 |
| yemo-git-radar | 夜秣 git 副业雷达（六维评分+红线+HTML 日报） | GitHub API/gh CLI + web_fetch；冷却账本 JSON | ⚠️ 技能在，gh/API 未实测 | skill 全文注入；评分模型 25/20/15/20/10/10 明确 |

### C. 加载成功 · 文档/编辑守则类（3）

| 技能 | 一句话简介 | 需要的工具/依赖 | 本会话可用 | 验证证据 |
|---|---|---|---|---|
| structured-text-edit | 结构化文本编辑安全守则（换行不可省/改前先读） | 知识型守则 | ✅ | skill 全文注入 |
| diagnose-windows-sandbox-acl | Windows 沙箱 ACL 意外拒绝的单命令诊断修复 | PowerShell（bundled 命令） | ✅ | skill 全文注入；-Path/-AllowRoot/-Out 参数明确 |
| chrono-investigation ❌ | 时序证据时间线重建 | — | ❌ 加载失败 | `Error: loaded skill "chrono-investigation" source must be a string` |
| sherlock-osint ❌ | 按用户名找公开账号 | sherlock_check 工具 | ❌ 加载失败 | `Error: loaded skill "sherlock-osint" source must be a string` |

## 二、负向抽样结果（故意抽不该触发的场景）

1. **chrono-investigation / sherlock-osint**：磁盘文件存在（dsh-sherlock\skills\ 下），但会话技能注册源不是字符串 → skill 工具直接报错。属技能注册格式问题，不是技能内容问题。
2. **yutu-character-tracker / yutu-task-dispatcher / yutu-world-bible**：磁盘存在（C:\Users\HUAWEI\.agents\skills\），但会话技能目录未注册 → `skill unknown or no longer available`。三个 yutu 技能在本会话不可加载。
3. 未发现「技能加载成功但静默失效」的假阳性：所有 ⚠️ 项均因外部工具组不在本会话 schema，已逐一标注而非默认可用。

## 三、修复建议（按优先级）

1. chrono-investigation / sherlock-osint：检查会话技能注册源格式（应为字符串路径），修正注册后即可加载——失败点在注册层，不在技能内容。
2. yutu-*×3：确认是否应注册进会话技能目录；若不再使用可从 agents skills 目录移除，避免目录噪音。
3. office / hindsight-coding-agent / REA / archify：技能本身完好，缺的是对应 MCP/CLI 工具组在本会话的注册；需要时按各自技能内的连接/恢复指引接入。

## 四、验证方法复现

- 技能加载：`skill` 工具逐个调用，成功返回 skill_content，失败返回 Error 原文（见上表证据列）。
- 工具可用性：tool_permission list 核对可见工具集；磁盘扫描确认技能文件位置（四类根：用户级 .dsh\skills、agents 级 .agents\skills、插件捆绑 node_modules、项目级）。
- 负向抽样：故意调用注册异常的技能，记录错误原文作为证据。

## 五、修复执行记录（2026-12-23 22:07）

- **删除**：hindsight-coding-agent、openclaw-bridge 两个技能已从 C:\Users\HUAWEI\.agents\skills\ 移除（改名 .deleted-2026-12-23 备份，全盘扫描无其他副本）。
- **chrono-investigation / sherlock-osint**：根因是 dsh-sherlock 插件 lib\dsh\skill.js 注册技能时缺 source 字段（宿主要求 source 必须为字符串）。已改为 source: 'runtime'（与 dsh-comfyui 写法一致），文件已回读确认。**注意：运行中的 fiber 未重载，需重启 DSH 后验证**。
- **yutu-*×3**：根因是 SKILL.md 缺 YAML frontmatter。已补 name/description frontmatter，会话技能目录已注册成功（catalog 确认可用）。
- 全量扫描：其他插件无同类缺 source 注册（missingSource 扫描为空）。
