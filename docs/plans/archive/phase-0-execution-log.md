# Phase 0 执行记录

- 日期：2026-10-21 12:02 +08:00
- 分支：feature/2026q4-foundation
- 基线提交：7ed06d2
- 环境：Node v24.16.0 / npm 11.13.0 / Playwright 1.64.1
- 状态：Phase 0 完成（只新增计划、文档、测试脚手架与开发依赖；未改产品代码）

## 1. 完成内容

| 项 | 结果 |
|---|---|
| 分支 | feature/2026q4-foundation |
| 计划 | docs/plans/active/2026Q4-foundation-plan.md（v2） |
| 文档骨架 | docs/README.md、docs/adr/README.md、docs/adr/0000-template.md、docs/plans/README.md、CHANGELOG.md |
| 测试目录 | tests/static、tests/e2e、tests/unit |
| Playwright | playwright.config.ts、tests/e2e/scaffold.e2e.ts（skip 占位） |
| 脚本 | test:unit / test:static / test:component / test:e2e / check:docs / coverage:ratchet |
| 开发依赖 | @playwright/test@^1.64.1、fake-indexeddb@^6.2.6、vue-tsc@^3.3.13 |
| gitignore | tests/e2e/report、tests/e2e/artifacts、playwright-report、test-results |

## 2. 门禁结果

| 命令 | 结果 | 备注 |
|---|---|---|
| npm run lint | 通过 | 0 错误 |
| npm run typecheck | 通过 | 0 错误 |
| npm run typecheck:strict | 通过 | 受检 310：干净 68、待修 242 |
| npm run test:run | 通过 | 408 文件 / 5823 用例（新增 static 脚手架 1 文件 3 用例） |
| npm run test:static | 通过 | 1 文件 / 3 用例 |
| npm run test:component | 通过 | 17 文件 / 152 用例 |
| npm run test:unit | 通过 | 当前无文件，passWithNoTests |
| npm run build | 通过 | 首屏 JS 347.0 KB gzip / CSS 58.8 KB |
| npm run check:bundle | 通过 | 首屏预算内 |
| npm run check:docs | 通过 | 骨架检查；根目录仍有 12 份计划（T1-E2 迁移） |
| npm run coverage:ratchet | 跳过 | 尚无 coverage-summary.json；T1-A3 配置 json-summary 后启用 |
| npx playwright test | 通过 | 1 条 skip 占位；配置可加载 |
| npm run verify | 通过 | 上述门禁组合 |

## 3. 发现并修正的问题

1. **Vitest 误收集 Playwright 用例**  
   初版把 Playwright 文件命名为 tests/e2e/scaffold.spec.ts，Vitest 默认把 *.spec.ts 当测试收集，报 “test.skip() can only be called inside test”。  
   处理：Playwright 用例统一命名为 *.e2e.ts，playwright.config.ts 的 testMatch 改为 **/*.e2e.ts；Vitest 不再收集。  
   规则写入 tests/e2e/README.md。

2. **根目录计划计数**  
   check-docs 初版只匹配 EXECUTION_PLAN_*.md，实际还有 DIALOG_EXPERIENCE_PLAN_*.md，共 12 份。已改为匹配 *PLAN*.md，与 T1-E2 的迁移口径一致。

## 4. 未做/留到后续

- 不移动 391 个既有测试文件（T1-A2 只迁移静态守卫）。
- 不迁移 12 份根目录计划（T1-E2）。
- 不实现 Playwright Electron 启动钩子（T1-A4）。
- 不配置 coverage json-summary / 阈值（T1-A3）。
- 不实现 README 模块表、DESIGN 字体、相对链接检查（T1-E4）。
- 不改任何产品源码、视图、store、IPC。

## 5. 下一步

1. 你确认 T1 任务顺序与 D2–D10 的最终选择；
2. 进入 T1-A2（静态守卫收敛）或按你调整后的顺序；
3. 每个任务独立提交，保持可回滚。

> 本记录随 Phase 0 提交；后续 Tranche 另建执行记录，不覆盖本文件。
