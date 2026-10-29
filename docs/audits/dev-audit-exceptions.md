# 开发依赖安全审计例外清单

> 维护规则：只记录 **dev-only 传递链**上的已知问题；任何能无破坏升级的项必须在升级后移出本清单。
> 生产依赖（`npm audit --omit=dev`，官方源 registry.npmjs.org）必须保持 0 漏洞，已纳入发布脚本硬门禁（S-2）。

| 依赖 | 版本 | 漏洞 | 为何暂不升 | 复查时间 |
|---|---|---|---|---|
| vitest → @vitest/mocker / tinypool | 4.x | moderate–critical（@vitest/mocker 路径遍历/代码注入） | 修复版本 vitest 5.0.5 是大版本破坏性升级（API/插件兼容需回归），且该链只在测试运行时暴露，不进安装包 | 下一发布窗口（2026Q4） |
| undici（jsdom/node-gyp 传递） | 记录于 npm audit | 依 audit 输出 | dev-only 传递依赖；不随应用分发 | 同上 |

## 验证方式

```text
npm audit --omit=dev --registry=https://registry.npmjs.org   # 必须 0
npm audit --registry=https://registry.npmjs.org             # 除上表外无新增
```

## 变更记录

| 日期 | 变更 |
|---|---|
| 2026-10-29 | 建立清单；S-1 nodemailer 已到 ^10.3.1（修复 addressparser 头注入，无需再动）；S-3 vite 已到 ^8.3.5（脱离 8.3.0–8.3.2 漏洞区间）；electron 44.4.5 → 44.10.0（修复 44.0.0-alpha.1–44.9.0 区间高危告警，44 大版本内非破坏） |
