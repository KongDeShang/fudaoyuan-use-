# 开发依赖安全审计例外清单

> 维护规则：只记录 **dev-only 传递链**上的已知问题；任何能无破坏升级的项必须在升级后移出本清单。
> 生产依赖（`npm audit --omit=dev`，官方源 registry.npmjs.org）必须保持 0 漏洞，已纳入发布脚本硬门禁（S-2）。

| 依赖 | 版本 | 漏洞 | 为何暂不升 | 复查时间 |
|---|---|---|---|---|
| vitest → @vitest/mocker | 3.2.7 | moderate（路径遍历 / mock 注册代码注入） | 修复版本 vitest 5.0.5 是大版本破坏性升级（API/插件兼容需回归），且该链只在测试运行时暴露，不进安装包 | 下一发布窗口（2026Q4） |
| vitest → tinypool | 1.1.1 | critical（原型污染 gadget，影响测试 worker 选项） | 同上；项目不接收不受信任的 vitest worker 配置，发布前测试仅在受控本机运行 | 下一发布窗口（2026Q4） |
| glob / minimatch 开发链 | 10.x | moderate（超时取消绕过 / globparts 放大） | 分布在 Vitest coverage、Vue Test Utils、ESLint 和 electron-builder 构建链；修复涉及测试框架或构建工具大版本迁移，不进入安装包运行时 | 下一发布窗口（2026Q4） |

## 验证方式

```text
npm audit --omit=dev --registry=https://registry.npmjs.org   # 必须 0
npm audit --registry=https://registry.npmjs.org             # 除上表外无新增
```

## 变更记录

| 日期 | 变更 |
|---|---|
| 2026-10-29 | 建立清单；S-1 nodemailer 已到 ^10.3.1（修复 addressparser 头注入，无需再动）；S-3 vite 已到 ^8.3.5（脱离 8.3.0–8.3.2 漏洞区间）；electron 44.4.5 → 44.10.0（修复 44.0.0-alpha.1–44.9.0 区间高危告警，44 大版本内非破坏） |
| 2026-10-30 | 5.3.0 发版准备：生产依赖审计 0 漏洞；非破坏性 `npm audit fix` 已更新 concurrently / shell-quote / undici / follow-redirects / fast-uri / glob / 内嵌 vite。剩余仅 vitest 3.x 测试链 4 项，强制修复需跨到 vitest 5，留待独立升级回归 |
| 2026-11-01 | 5.4.0 发版准备：生产依赖审计 0 漏洞；`joi` 已升级到 18.3.1，消除高危告警。完整审计剩余 29 项均为开发/构建工具链传递依赖，其中 2 项 critical、27 项 moderate；强制修复需要 Vitest 5 及构建工具大版本迁移，留待独立回归 |
| 2026-11-02 | 5.5.0 发版准备：生产依赖审计 0 漏洞；完整审计仍为 29 项开发/构建工具链传递依赖（2 critical / 27 moderate），无新增运行时风险，Vitest 5 升级继续留待独立回归 |
| 2026-12-03 | 生产依赖出现 2 项告警（2026-11-20 后新增公告）：`cross-spawn@7.0.6` critical（GHSA-ghv9-86vm-4v8m / CVE-2026-137199，修复版本 7.1.0）与 `tar@7.5.22` high × 15+（多项 GHSA，全部公告修复于 8.0.2），引入链均为 `node-llama-cpp → cmake-js`。处置：package.json overrides 固定 `cross-spawn ^7.1.0` / `tar ^8.0.2`，实测生效版本 7.1.2 / 8.1.0；`npm audit --omit=dev` 回到 0；node-llama-cpp（89 exports）与 cmake-js 在 tar 8 下加载冒烟通过。该命令已加入 `npm run verify`（真门禁，不再只是文档口径） |
