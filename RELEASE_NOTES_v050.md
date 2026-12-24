# v0.5.0 —— MEMORY.md 自动瘦身（autotrim）

**病灶**：MEMORY.md 手写堆积到 14.8KB，每会话注入系统提示前缀，token 越多每轮越慢；坑条目只增不减。

**用户会看到什么**：新会话注入的 MEMORY.md 从 14.8KB 降到 6.7KB（45 条坑全部保留，只砍过程叙述）；新增坑不再手写本文件。

**改了什么**：
- lib/autotrim.mjs：坑注册表 data/pitfalls.jsonl 为唯一事实源，MEMORY.md 由它确定性重生成（勿手改）；旧版自动归档为 MEMORY.archive-*.md
- nebula 新增 action=pitfall（记坑：topic/rootCause/fix/since）、action=autotrim（手动 regen/seed/check）
- 自动触发：nebula add 每累计 100 条事实（env DSH_MEMORY_TRIM_THRESHOLD 可调）自动重生成 MEMORY.md
- scripts/autotrim.mjs CLI：--seed 一次性迁移现有坑 / --check / 默认 regenerate
- HTTP API 同步：POST /dsh-memory/api/pitfall、/autotrim

**怎么验证**：
```bash
cd dsh-memory
node scripts/autotrim.mjs --seed   # 迁移现有坑
node scripts/autotrim.mjs          # 重生成（幂等）
node --test                        # 12/12
```
L4 原则层参考 openclaw MOIR 五层记忆：只记新根因、同类合并、单条=病灶→改法。