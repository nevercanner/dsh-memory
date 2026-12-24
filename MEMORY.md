# 已知坑（开工前读）

> L4 原则层（MOIR 五层记忆适配）：只记新根因，同类合并；单条 = 病灶 → 改法。
> 本文件由 scripts/autotrim.mjs 从 data/pitfalls.jsonl 自动生成，**勿手改**；新增坑走 nebula action=pitfall。

> 共 49 条坑，生成于 2026-12-24。

## dsh 升级 / 安装器

- **安装器清空 D:\deepseek**：升级连带删 plugins 源码与旧记忆目录 → 插件源码放 D:\dsh-plugins

## profile patch（cordis.patch.yml）

- **patch 是应用后的文件**：条目被删不会自己回来（dsh-selfmem 曾因此失效） → 恢复源码后补回 insert 项
- **同 id 出现两次整个 plugin tree 加载失败**： → 写 patch 用注入器 writePatch（去重、幂等）
- **卸载器误写 disabled**：连带禁用 profile 合法同名插件 → 卸载后查 patch 残留

## 注入器（dsh-super-injector）

- **registry ≠ 存活**：registry 只登记注入路径，重启存活的是 bundles + patch insert → 看 fiber state
- **dev_inject_plugin 对 active 插件跳过**： → 热重载用 dev_reload_package 验证 fiber
- **task-ledger Windows ENOENT**：progress 无扩展名 spawn 失败 → 复制 bin/ledger-windows-amd64.exe 为 progress.exe（scripts/repair-task-ledger-win.mjs，幂等）

## 2026-12-10 重启事故

- **patch 被砸成 41 行残本**：（丢 provider=maas、llm-pi-ai providers、insert 块） → no adapter registered for provider "maas" → 按 cordis.patch.yml.bak.yml 重建；**验收用严格 YAML（uniqueKeys:true）**，PyYAML 放过重复键
- **双加载**：dsh-memory 同挂 registry 与 patch insert → 重启后 apply 报 tool "nebula" is already registered、webServer effect 被 dispose → 只留 patch insert，改完重启一次

## 2026-12-17 fiber failed

- **additionalProperties 必须是布尔**：写 { type: "number" } → JsonSchemaError → fiber failed 插件静默死 → 写 false
- **插件 name 常量必须等于 package.json name**：不匹配 → loader entry 名错位 → hasActiveEntry 永远 false；schemastery 裸导入需 repo node_modules junction 指向 profile 包
- **loader.create 不抛异步 fiber 失败**： → apply 外包 try/catch + appendFileSync 落盘错误原文
- **git push reset 但浏览器能开 GitHub**：= 代理没被 git/curl/node 继承 → 仓库 config 写 http/https.proxy；gh 设 $env:HTTPS_PROXY；PowerShell 5.1 不支持 &&

## 2026-12-19 台账数据契约

- **绕过 nebula add 裸 append 坏契约**：tags 逗号字符串 → search 抛 TypeError、stats 按字符拆标签；id 写 f-p8-NaN → id 重复、nextId 取不到 → 唯一入口 nebula add（或 run_code 通道自行保证 {id:递增数字, ts:ISO, text, source, tags:数组}）；修复 = normalizeTags() + scripts/repair-facts.mjs（写前备份、写后读回）
- **写前自检五步**：id 数字唯一 → ts/source 齐全 → tags 数组 → 非流水账 → 先 search 查重

## 2026-12-23 插件开发工作台 p24 · 远程市场

- **wrapper 插件必须转发 mod.inject**：Fiber 可见服务只由 plugin.inject 决定，否则 ctx.tools/ctx.webServer 抛 cannot get property without inject → 远程安装 activated=false + skippedReason=plugin-create-failed
- **host webserver 无 token 直连一律 401/503**：（?token= 或 cookie dsh-auth-<base64url(sha256(authority))>） → 真机点验走已认证浏览器会话（dsh_browser_fetch_json），node fetch 401 是预期
- **激活失败留半成品**：installLibrary 抛错后工作区副本仍在 → 重装被 409 挡 → 失败即回滚工作区副本（保留 .versions 快照）
- **远程市场附属文件路径以索引目录为基准**：（如 pdw-remote-demo/README.md） → 落盘剥离 <plugin>/ 前缀，否则写成 market/<name>/<name>/

## 2026-12-23 p25 · DOM 取证与 PTC 口径

- **浏览器 execute gate 是取证开关**：默认 actions.allowExecute=false（~/.dsh/dsh-builtin-browser-host/settings.json） → 置 true 后 dsh_browser_execute 可用；「取证受限」先查它，比换模型便宜一个量级
- **React 受控输入走 native setter**：直接 el.value= 不触发重渲染 → getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,v) + input 事件；<select> 同理 + change
- **工作台二级 tab 是文本节点不是 button**：（📚本地库/⚙️工作流/🕘版本回滚/🌐远程市场/🔗组合编排） → 只能靠 view 状态切换；根容器 .Z7igRG_workbench
- **SVG 像素取证不必截图**：XMLSerializer → Blob → Image → canvas → getImageData 逐点采样，比 image 输入模型稳定
- **PTC 口径**：run_code 内 Object.keys(tools) 实测 ['cua','nebula']、tools.nebula({action:'stats'}) 可用；PtcToolRegistry 决定 bindings，patch 宿主即可让 worker 看到工具 → 「主进程 patch 不跨进程」判断是错的
- **gh CLI 中文参数**：cmd.exe 下 em dash 标题被截断 → spawnSync('gh', [...]) 直传 argv + ASCII 短横线；gh 未登录用 git credential fill 取 token 注 GH_TOKEN

## 2026-12-23 dsh-memory v0.4.5 · 主分支同步与打包

- **默认分支与开发分支可能不同**：只推 master → Release 有新 tag 但按默认分支克隆是旧版 → 发布 git push origin master:main（或两分支同一 commit）
- **git 忽略与 npm 打包分开**：data/ 要 git 忽略但必须进 tarball → .gitignore 排除 data/ .local/ .archived-*/，.npmignore 只排除 .local/ .archived-*/，npm pack --dry-run 确认

## 2026-12-23 dsh-stream-index-guard v0.1.1 · bundle patch 与 asar

- **市场启动校验要求 bundle patch 声明**：package.json "dsh": {"bundle": {"patch": "./cordis.patch.yml"}} 且 files 含它 → 否则组合安装整份被拒
- **asar 内包不能被普通 Node 当目录读**：junction 的 existsSync 返 false → 自检假失败；用 ELECTRON_RUN_AS_NODE=1 读（不能写盘，base64 打 stdout 由外部 Node 落盘）。Electron 不认 --no-sandbox
- **删 junction 只能 unlink**：rmSync(...,{recursive:true}) 连带清空目标目录（曾清空 _asar/dsh-tools） → fs.unlinkSync
- **git fetch tag 冲突**：（would clobber existing tag，非致命） → --no-tags 或单独拉分支
- **gh api 用 gh 不用 curl.exe**：（token 特殊字符 curl 失败） → gh api + GH_TOKEN（git credential fill 的 password）+ HTTPS_PROXY=http://127.0.0.1:31181

## 2026-12-23 发布纪律审计

- **上游仓库下线**：先 gh api 确认 404（连 org 也 404），merge-base --is-ancestor 判断能否纯 fast-forward → 能则推到 origin/main 再补 tag + Release（实例：limitlessprojects/Go-Hybrid 404 → nevercanner/Go-Hybrid 快进补发 v0.1.1；抢救副本 ssmurfgg04-gif/Go-Hybrid）
- **gh release create 远端自动建 tag**：本地 git tag -a 失败（identity unknown）不影响；git fetch origin --tags 才看得到 → 报错用仓库级 git config user.name/email 修
- **gh release upload 被代理阻断**：（uploads.github.com TLS 不通） → .tgz git add -f 提交进仓库，notes 给 raw.githubusercontent.com 链接
- **opencode2dsh 跑测三坑**：EBADPLATFORM（wasm32 devDep） → --omit=dev；ERR_MODULE_NOT_FOUND @opencode2dsh/pi-ai-0.87（devDep 别名）→ 空目录装别名后拷进 packages/plugin/node_modules；测试要 lib/index.js → 先 build。处理完 npm test = 434 pass / 0 fail

## 2026-12-23 schedule 存储定位

- **schedule 记录就在 JSON 文件里**：~/.dsh/storages/schedule.json（顶层 {unit, global, tables:{tasks:{<id>:{record, status, involvedSessionIds, ...}}}}） → 之前「扫 533 个 sqlite 没找到」是错的（只扫了 db/sqlite）；cua_run_code 直接读写 = 全套 schedule_list/view/edit 等价能力
- **读安全写有风险**：dsh-schedule 可能持内存态、外部写被 flush 覆盖 → 读完全安全；写要么走有工具的新会话，要么先备份再写并告知风险

## 2026-12-23 PTC 工具消失

- **根因（registry-ptc 源码）**：run_code 是 PTC 唯一可直调工具，其余经 SDK 绑定 tools.<name>（PtcToolRegistry.bindingEntries 按 toolStep WeakMap 快照） → 本会话绑定实测只有 {cua, nebula}，schedule_* 注册在全局 ctx.tools 但没进本会话快照 → 直调 UNKNOWN_TOOL、会话级死锁，原地重启不重绑
- **GitHub 检索在本沙箱不可达**：（三域名全 ECONNRESET，gh 未认证） → 检索命令留给用户在有认证终端跑

## 2026-12-23 会话重启重播（未解）

- **原地重启不重播（两次实证）**：end-seed 落库 + 重启后 projcache 仍无新 session id、旧会话原地存活（isSeeded=false）、工具表冻结 → 「end-seed 已存在 → 重播」假设被证伪（12-19/12-20 那批确实重播过：session-f03f1d28 isSeeded=true inherited=2972，差异变量未确定）

## 2026-12-23 工具可见性机制

- **tool_permission on 后同一轮内直接调用即可生效**：on handler 写完 bucket 后同步 applyTo（dsh-tool-toggle/lib/index.js:2113），restrict 是持久 filter → on 返回后的每一次模型请求都带该工具；正确序列 = on → 结果返回 → 同轮内直接调
- **「轮」的边界不是人类消息**：turnScoped 临时开关在 agent/turn-stopping 或 agent/status idle 兜底回收（lib/index.js:666-685、endTurnScope :1213-1228） → 「on 返回后的下一次请求生效」

## 2026-12-23 ETF 池动态化铁律

- **活链 7 文件去硬编码**：fetch_real_etf.py / run_paper_daily.py / paper_daily_wrapper.py（9 → POOL_N 就绪校验+LEVEL+信号翻转门槛）/ paper_daily_report.py（池数/数据就绪分母/MA代理/站上MA20只数全动态）/ deviation_report.py / live_risk_params.py / run_ffill_audit.py
- **实测**：临时 yaml 加 510050 → 池 2 只纯配置生效；yaml 删除 → 兜底 9 只；全链路 paper_daily_auto.py 重跑通过 → 12-23 轮动应持 512690（白酒，唯一站上 MA20），MA择时代理 512100，两码事勿混

## 2026-12-23 sidechat 打开链路

- **宿主侧 fork 的子会话客户端不认识**：fork 放在宿主路由建出的子会话，客户端 session manager 不认，retain 抛 unknown session → 改用客户端 ctx.get('sessions').fork({sessionId, origin:'side', increaseTitle:true})
- **openResourceIn 空会话 id 会静默失败**：openResourceIn('') 时 actionsFor('') 返回 undefined，控制器静默无动作也不报错 → 传真实会话 id；打开后用 sidebarRight.openTabs 快照校验 contentId 一致再报成功
- **CUA 可访问性树可做桌面端真机点验**：本机模型不支持图像时 getScreenshot 不可用，无法靠截图验收 GUI 交互 → 用 getAccessibilityTree + invoke(elementId) 驱动 GUI，按树中文案计数与 TabItem selected 判定验收

## 宿主 / 插件运行时

- **Electron 宿主模块在 app.asar 内**：Electron 打包宿主（DeepSeek Harness.exe）的 node_modules 在 resources/app.asar/dsh/node_modules，普通 node 看不到归档内部，定位路径永远失败 → 判定宿主模块存在性用「路径含 .asar 且归档文件存在」，import 用 pathToFileURL(resolved).href；验证时用 ELECTRON_RUN_AS_NODE=1 重跑宿主 Electron

- **定位宿主模块别用「固定往上三层」**：`dirname(anchor)` 往上三层再拼 `node_modules` 只对 installAnchor（`<runtimeDir>/node_modules/@deepseek-ai/dsh/package.json`）成立。argv[1]（`.../app.asar/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/index.js`）会拼出 `node_modules/node_modules`（不存在）；profile 目录 `C:/Users/<user>/.dsh/profiles/desktop` 会拼出 `C:/Users/<user>/node_modules` —— **真实存在但完全无关的假命中**。正确口径：按路径里**最后一个** `node_modules` 段认模块根，没有该段就返回 undefined（dsh-vendor-bypass v0.1.7 的 `modulesRootFromPath`）。

- **注册表 `NO_PROXY` 不会热更新到已运行的宿主**：`HKCU\Environment\NO_PROXY` 只在 explorer.exe 启动时被新进程继承，已运行的宿主进程不重读注册表 → 改注册表对现役宿主无效。可安全删除该值：dsh-vendor-bypass 在**每个宿主进程启动时**自行把 21 个厂商域写进 `process.env.NO_PROXY` 并重装 undici dispatcher，注册表值只是冗余保险（备份见 `D:/桌面/_audit/repos/dsh-vendor-bypass/.local/registry-NO_PROXY.backup.txt`）。

- **判断「厂商 API 是否真直连」要看连接对端，不能只看请求成功**：经代理与直连都返回 401/404，状态码一模一样。判定口径二选一：宿主内用 `@deepseek-ai/dsh-http-proxy` 的 `proxyRouteFor(new URL(u))` 看 `proxied` 布尔（厂商域 false、GitHub/npm 等对照域 true）；或抓 socket `remoteAddress`（直连 api.deepseek.com = 公网 IPv6 `240e:90:2011:0:44::18`，走代理 = `127.0.0.1:31181`）。最强证据是**黑洞代理实验**：把 `HTTP_PROXY/HTTPS_PROXY` 指到 `127.0.0.1:9`（必然失败），全新宿主仍能 `loaded 2 model(s)` 且 netstat 无一条连向 `:9`。

- **插件 apply 的 info 日志不落 stdout/stderr**：宿主插件 logger 另有落点，`C:/Users/HUAWEI/.dsh/logs` 里也搜不到 vendor-bypass/直连 字样 → 「日志里没看到直连提示」**不能**当插件未生效的证据，判定改用 `dev_plugin_status`（entry 是否 active）+ 宿主内路由/fetch 取证。
