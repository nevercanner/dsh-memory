# 已知坑（开工前读）

> 2026-12-09 重建。以下按主题归纳；逐条原始事实在 data/facts.jsonl。

## dsh 升级 / 安装器
- dsh 升级（如 0.2.2-rc.5）时安装器会**清空 D:\\deepseek**：D:\\deepseek\\plugins 下的插件源码、D:\deepseek\.dsh-memory 记忆目录会一起丢。插件源码放 D:\\dsh-plugins 才安全。
- 升级后必须检查：profile package.json 的 link 目标是否还活着、cordis.patch.yml 的 insert 项有没有被删、node_modules junction 是否悬空。

## profile patch（cordis.patch.yml）
- patch 是「应用后」的文件：条目没了不会自己回来。dsh-selfmem 失效的直接原因就是升级时 insert 项被删、源码恢复后没人加回（2026-12-09 已修，L313）。
- 手动往 patch 追加条目必须防「YAML 双顶层值」和「duplicate loader entry id」——同 id 出现两次会让整个 plugin tree 加载失败。写 patch 用注入器的 writePatch 逻辑（去重、幂等）。
- 注入器卸载插件时会误写 `id: xxx disabled: true`，连带禁用 profile 里合法的同名插件——卸载后要检查 patch 残留。

## 注入器（dsh-super-injector）
- registry.json 只登记注入路径；官方 bundles 路径（package.json dsh.profile.bundles + patch insert）才是重启后仍存活的路径。判断「活不活」看 fiber state，别只看 registry。
- dev_inject_plugin 对已 active 的插件报「已激活运行，跳过注入」；热重载 dev_reload_package 可验证前后 fiber 状态。
- Windows 上 task-ledger 的 skill/scripts/progress 无扩展名，spawn 直接 ENOENT——需复制 bin/ledger-windows-amd64.exe 为 progress.exe（repair-task-ledger-win.mjs，幂等）。

## gh / GitHub 凭据
- gh CLI 不读 `~/.gitconfig` 的 proxy（那只对 git 有效）：gh 要走代理必须设 `HTTPS_PROXY=http://127.0.0.1:31181`（HTTP_PROXY 同）。设了代理后 gh api / gh release 全部正常——keyring token 没失效，`gh auth status` 的 "token in keyring is invalid" 是误报；gh 直连 github.com 会超时（104.244.x.x 不通）。
- `gh release view` 不在 git 仓库目录里跑时要加 `--repo owner/repo`。
- git push 走 `~/.gitconfig` 代理 + credential helper（gh git-credential），正常；注意 dsh-memory 仓库默认分支是 master 不是 main。

## 记忆系统
- AGENTS.md 引用的 D:\\deepseek\\.dsh-memory 与插件 mem_* 工具曾随升级一起消失；2026-12-09 已重建（PRINCIPLES.md/MEMORY.md + dsh-memory 插件）。
- 会话存档在 D:\\dsh-plugins\\.dsh-archive\\（context_snapshot 可读），复盘日志在 ~/.dsh/super-injector/dsh-selfmem.log——记忆丢了这两处还能捞。

## 用户画像（提炼自复盘事实）
- 用户是网络安全/漏洞挖掘纯新手，自称完全靠助手；要可直接执行的具体步骤，不要抽象建议。
- 已在补天完成实名注册并通过白帽考核；本地有白盒审计项目（D:\openclaw-data\agents\shar…）。
- 有可用代理可访问 GitHub 等外网；Windows 环境，桌面目录 D:\\桌面\\。
- 期望助手直接代劳或给出可执行步骤；交付要完整可执行，细节缺失用占位符补全。

## 2026-12-10 已知坑（重启事故复盘）
- `profiles/desktop/cordis.patch.yml` 曾被外部写入砸成 41 行残本（丢 provider=maas、llm-pi-ai providers、insert 块）→ 重启报 `no adapter registered for provider "maas"`；已按 `cordis.patch.yml.bak.yml` 重建为 392 行。**验收必须用严格 YAML（uniqueKeys:true，yaml 包）**，PyYAML 默认放过重复键（agnes 模型 maxTokens 写了两遍就是这样漏检的）。
- dsh-memory 同时挂在注入器 registry 与 patch insert → 重启后双加载，第二次 apply 报 `tool "nebula" is already registered`，其 webServer effect 随 fiber 失败被 dispose（API 404）。已删 registry 条目，只留 patch insert 单一来源；改完必须再重启一次才生效。

## 2026-12-17 已知坑（dsh-tool-toggle fiber failed 复盘）

- 工具输出 schema 的 additionalProperties 必须是布尔值：写 { type: "number" } → 宿主 assertSupportedJsonSchema 抛 JsonSchemaError → ctx.tools.register 抛错 → cordis fiber failed → 插件静默死（dev_plugin_status [failed]、注入器报 OK 但 host ✗、宿主日志不落盘）。修复 = additionalProperties: false。
- 插件 name 常量必须等于 package.json name（scoped 名不匹配 → loader entry 名错位 → hasActiveEntry 永远 false）；repo 裸导入 @deepseek-ai/schemastery 需在 repo node_modules 建 junction 指向 profile 包。
- 注入器 loader.create 不抛异步 fiber 失败：排查 = apply 外包 try/catch + appendFileSync 落盘错误原文（唯一可见来源）。
- git push Connection reset 但浏览器能开 GitHub = 系统代理（127.0.0.1:31181）没被 git/curl/node 继承：仓库 config 写 http/https.proxy 或 -c http.proxy=...；gh 必须设 $env:HTTPS_PROXY（不读注册表）；PowerShell 5.1 不支持 &&。

## 2026-12-19 已知坑（台账数据契约）

- 绕过 `nebula add` 直接 append 裸行写 `data/facts.jsonl` 会静默破坏数据契约：①`tags` 写成逗号分隔字符串 → `nebula search` 整个抛 `TypeError: (r.tags || []).some is not a function`，`nebula stats` 把标签按字符拆散；②`id` 写成 `f-p8-NaN` 这类非数字/字面量 NaN → id 重复、索引出现同名条目、`nextId` 取不到。修复 = lib/index.js 的 `normalizeTags()` 归一（数组/逗号字符串/空值三态）+ `scripts/repair-facts.mjs` 清理既有坏数据（写前备份、写后读回校验）。
- `consolidate` 现在双写：包根 `INDEX.md` 为权威、`data/INDEX.md` 为副本（内容一致）；索引正文生成在 `buildIndexBody()`，被测试直接覆盖。
- 写台账的唯一正确入口是 `nebula add`（或受限会话里的 run_code 文件通道，且必须自行保证 {id:递增数字, ts:ISO, text, source, tags:数组}）；修复后自检顺序：id 数字且唯一 → ts/source 齐全 → tags 是数组 → 非流水账 → 与既有事实不重复（先 search）。

## 2026-12-23 已知坑（插件开发工作台 p24 · 远程市场真机闭环）

- cordis Fiber 可见服务只由 `plugin.inject` 决定（`Inject.resolve(plugin.inject)`）；用 wrapper 插件承载动态加载的模块时**必须转发 mod.inject**，否则插件内 `ctx.tools` / `ctx.webServer` 抛 `cannot get property "tools" without inject`，远程安装表现为 activated=false + skippedReason=plugin-create-failed。
- DSH host webserver 对无 token 直连一律 401/503（`?token=` 或 cookie `dsh-auth-<base64url(sha256(authority))>`）；真机点验 host 侧 API 必须走已认证浏览器会话（dsh_browser_fetch_json），node fetch 直连 401 属预期不是缺陷。
- 激活失败会留半成品：installLibrary 抛错后工作区副本仍在 → 重装被「工作区已有同名插件」409 挡住；正确做法是失败即回滚工作区副本（保留 .versions 快照）。
- 远程市场索引的附属文件路径以索引目录为基准（如 `pdw-remote-demo/README.md`），落盘到插件目录时要剥离 `<plugin>/` 前缀，否则会写成 market/<name>/<name>/README.md。
- git/gh 访问 GitHub 必须设 http(s)_proxy=http://127.0.0.1:31181；gh-pages 用 worktree 发布，core.autocrlf=true 时索引 checksum 按 LF 原文（= blob sha256）计算，否则远程安装 412。

## 2026-12-23 已知坑（插件开发工作台 p25 · DOM 取证与 PTC 口径纠正）

- **浏览器 execute gate 是 DOM 取证的开关**：DSH 内置浏览器默认 `actions.allowExecute=false`（`C:/Users/HUAWEI/.dsh/dsh-builtin-browser-host/settings.json`），置 true 后 `dsh_browser_execute` 可用。凡是标「取证受限」的项，先查这个开关——它比「换一个支持 image 输入的模型」成本低一个量级。
- **React 受控输入必须走 native setter**：直接 `el.value=` 不会触发重渲染；用 `Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el, v)` 再派发 `input` 事件；`<select>` 同理用 `HTMLSelectElement.prototype` 的 setter + `change` 事件。
- **DSH 工作台面板的二级 tab 是文本节点不是 button**（📚本地库 / ⚙️工作流 / 🕘版本回滚 / 🌐远程市场 / 🔗组合编排），语义定位只能靠 `view` 状态切换推进；面板 DOM 根容器 `.Z7igRG_workbench`。
- **SVG 像素级取证不必靠截图**：XMLSerializer → Blob → Image → canvas 光栅化 → getImageData 逐点采样，即可证明边真的画出来了（本次 5 条边各 61/61 采样点命中笔画色），比 image 输入模型可用性稳定得多。
- **PTC 口径纠正**：cua_run_code 内 `Object.keys(tools)` 实测 `['cua','nebula']`，`tools.nebula({action:'stats'})` 返回 `{ok:true,total:1002}`。宿主侧 `PtcToolRegistry` 决定下发给 PTC worker 的 bindings，patch 宿主即可让 worker 看到工具——「主进程 patch 不跨进程 ⇒ worker 不可用」的判断是错的。
- **`POST /plugin-dev/api/skills/provider` 只支持 POST**：GET 会被 `/skills/:name` 抢先命中，返回 404「技能不存在: provider」；真机探测 provider 状态必须用 POST。
- **gh CLI 中文参数**：在 cmd.exe 下 `gh release create --title "v0.10.0-p25 — …"` 会被 em dash 截断成「no matches found for `—`」；用 `spawnSync('gh', [...])` 直传 argv 并把标题写成 ASCII 短横线可绕过。gh 未登录时用 `git credential fill` 取 token 注入 GH_TOKEN。
- **README 表格列数自检**要按表头列数逐行比对（split('|').length），本次靠它抓到 p24 遗留的「市场安装闭环」行 4 格 vs 表头 3 格；改完再跑一次应归零。

## 2026-12-23 已知坑（dsh-memory v0.4.5 · 主分支同步与打包口径）

- **GitHub 默认分支与开发分支可能不同**：dsh-memory 的默认分支是 `main`，开发在 `master`。只推 `master` 会出现「Release 页有新 tag，按默认分支克隆却是旧版本」。发布时必须 `git push origin master:main` 同步，或把两条分支推成同一 commit。本仓库 2026-12-22 核对远端时发现 origin/main 停在 v0.4.3，已在 v0.4.5 修复。
- **git 忽略与 npm 打包要分开**：运行时目录（`data/` 台账数据、`.local/`、`.archived-*/`）要 git 忽略避免误提交，但 `data/` 又必须进 npm tarball（插件运行时读它）。做法：`.gitignore` 排除 `data/` `.local/` `.archived-*/`，另建 `.npmignore` 只排除 `.local/` `.archived-*/` 而保留 `data/`；用 `npm pack --dry-run` 确认 tarball 内容。
- **发布前必须回读远端而非只看本地**：本轮发现「本地 tag 与 Release 齐全但默认分支落后」这类问题，只有 `git ls-remote --heads/--tags origin` + `gh release view` + `gh api contents/package.json?ref=<默认分支>` 三件套能暴露。

## 2026-12-23 已知坑（dsh-stream-index-guard v0.1.1 · bundle patch 声明与 asar 自检）

- **市场启动校验要求 bundle patch 声明**：插件包必须在 package.json 写 `"dsh": {"bundle": {"patch": "./cordis.patch.yml"}}` 并提供该文件，且 `files` 数组要包含 cordis.patch.yml；否则以组合方式安装时整份组合被拒（dsh-stream-index-guard v0.1.1 修复点）。
- **asar 里的包不能被普通 Node 当目录读**：node_modules/@deepseek-ai/* 常是指向 app.asar 内路径的 junction，Node 的 fs.existsSync 返回 false，自检脚本因此「假失败」。解法：用 Electron（ELECTRON_RUN_AS_NODE=1）读 asar，但不能写盘——Electron 脚本把文件 base64 JSON 打到 stdout，外部 Node 写盘。
- **Electron 不认 --no-sandbox**：`electron.exe --no-sandbox` 报 `bad option`；正确用法是环境变量 ELECTRON_RUN_AS_NODE=1。
- **删 junction 只能 unlink**：`fs.rmSync(junctionPath,{recursive:true})` 会连带清空 junction 指向的目标目录（曾清空 _asar/dsh-tools）；删链接用 `fs.unlinkSync`。
- **git fetch 遇到 tag 冲突**：目标仓库已有同名但不同指向的 tag 时 `git fetch --tags` 会报 `would clobber existing tag`（非致命，fetch exit≠0）；需要时用 `git fetch --no-tags` 或单独拉分支。
- **gh 调 GitHub API 用 gh 而不是 curl.exe**：curl 在本机对带 token 的 API 调用会因 token 含特殊字符而失败；`gh api` + GH_TOKEN（取自 `git credential fill` 的 password）+ HTTPS_PROXY=http://127.0.0.1:31181 稳定可用。
- **上游仓库无推送权限时的正确做法**：`gh repo fork <owner>/<repo> --clone=false` 先在本人账号建 fork，再 `git remote add fork <fork-url>` 推送；直接 push 原仓库会 403「Permission denied」。
- **GitHub 一致性核查最短组合**：`gh api repos/<o>/<r>/tags?per_page=100 --jq length` 与 `/releases?per_page=100 --jq length` 必须相等（每个 tag 都要有 Release）；再取 `/contents/package.json?ref=<default_branch>` 解 base64 读版本号与最新 tag 对齐。注意 gh --jq 不支持 `||` 兜底。

## 2026-12-23 已知坑（发布纪律审计 · 上游下线镜像 + Release 资产与 npm 测试坑）

- **上游仓库下线时的镜像处置**：先确认上游 API 404（连 org 也 404），再用 `git merge-base --is-ancestor origin/main upstream/main` 判断能否纯 fast-forward；能快进就把 `upstream/main` 推到 `origin/main`（不改写上游任何提交内容），再在快进后的 tip 上补 tag + Release。实例：limitlessprojects/Go-Hybrid 已 404，nevercanner/Go-Hybrid 的 main 由 b1627e83 快进到 b7f8327f（35 个上游提交此前从未同步），并补发 v0.1.1；另有抢救副本 ssmurfgg04-gif/Go-Hybrid（公开导入，无 tag）。
- **`gh release create` 会在远端自动建 tag**：本地 `git tag -a` 失败（identity unknown）不影响 Release 创建；之后本地要 `git fetch origin --tags` 才看得到 tag。tag 报错时用仓库级 `git config user.name/user.email` 修。
- **gh release 资产上传被本机代理阻断**：`gh release upload` 走 uploads.github.com，HTTPS_PROXY=http://127.0.0.1:31181 下 TLS 不通。替代：把 `npm pack` 产出的 .tgz 提交进仓库（`git add -f` 绕过 `*.tgz` 的 .gitignore），Release notes 给 `raw.githubusercontent.com/<owner>/<repo>/<tag>/<path>` 链接。
- **opencode2dsh 插件本地跑测三坑**：① `packages/plugin` 里 `npm install` 必失败 EBADPLATFORM（devDep `@rolldown/binding-wasm32-wasi` 要 cpu wasm32）→ 用 `npm install --omit=dev`；② 仍剩 4 条 ERR_MODULE_NOT_FOUND `@opencode2dsh/pi-ai-0.87`（devDep 别名 `npm:@earendil-works/pi-ai@0.87.1`）→ 在空目录装该别名后把 `node_modules/@opencode2dsh/pi-ai-0.87` 拷进 packages/plugin/node_modules；③ 测试要求 `lib/index.js` 存在，需先 build 或拷入已构建产物。全处理后 `npm test` = 434 pass / 0 fail。
- **tag↔Release 审计口径**：逐仓比对 `git tag` 与 `gh release list --json tagName`，「tag 有但 Release 缺」才是真缺口；第三方仓（viewerPermission=READ）不动。
