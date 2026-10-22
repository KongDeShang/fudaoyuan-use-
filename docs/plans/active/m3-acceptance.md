# M3 · 数据底座验收记录

> 日期：2026-10-21  
> 分支：feature/2026q4-foundation  
> 结论：**T3 出口标准逐项满足；已于 2026-10-21 签字确认。**

## 1. 出口标准对照

| T3 出口标准 | 证据 | 结果 |
|---|---|---|
| 新写入记录 100% 带 studentId | EditorModal / writeOps / importRows / batchEntry（BatchBar 透传 ids） | ✅ |
| 存量歧义有处理入口 | DataCheckPanel 关联预检：同名逐条选人绑定、无主定位；CSV 导出完整明细 | ✅ |
| 按集合存储稳定，迁移可回滚 | perCollectionIdb：3000 / 10000 条只写脏集合、旧 blob 双读、rollback、put 失败保留旧 meta | ✅ |
| ai-core 边界生效 | 61 个纯模块；ESLint no-restricted-imports；0 越界 | ✅ |
| appStore.js ≤250 行 | 154 行 | ✅ |
| chatSession.js ≤300 行 | 35 行门面 | ✅ |
| strict 清单 ≥100，持续目标 150 | **150 / 333**（清单 150） | ✅ |
| 全部测试绿 | 384 文件 / 5670 用例 | ✅ |
| E2E 绿 | Playwright 8 条 / 54.8s | ✅ |
| 视觉绿 | 30 页 × 2 视口 × 2 主题 = 120 张 | ✅ |
| 打包校验绿 | npm run verify（含 check:bundle） | ✅ |
| CI（GitHub） | run 39617949813：verify / windows-e2e / windows-package 全绿 | ✅ |

## 2. 门禁命令

~~~bash
npm run lint
npm run typecheck
npm run typecheck:strict
npm run test:run
npm run verify
npm run check:docs
npx playwright test
node scripts/visual-snapshot.mjs
~~~

最近一次结果：全部通过。

## 3. 范围外

- 语义检索（第 1 项）—— 另行决策；
- 代码签名 / 静态加密 / 隐私政策 —— P0 另立；
- 记录级 store / SQLite / LAN sync —— G1 决策，本周期不实施。

## 4. 残余风险 / 后续

- GitHub Actions run 39617949813：Ubuntu verify、Windows E2E 8 条、Windows 打包全部通过（2026-10-21）；
- G1 已于 2026-10-21 签字确认：A/B/C 暂缓，保持 v2 本地优先存储；
- C5 的“进程被杀”已在 2026-10-22 补上真实 renderer kill：2000 行导入中断，重启后只允许 0 或完整 2000，连续 3 次通过；
- strict 当前 151；200 作为后续可选目标。

## 5. 签字

| 角色 | 结论 | 日期 |
|---|---|---|
| 项目负责人 | 石家庄铁道大学 机械工程学院 孔德尚（签字） | 2026-10-21 |

## 6. 后续决定

- G1：已于 2026-10-21 签字，**A/B/C 全部暂缓**，保持 v2 本地优先存储。
- 真实进程 kill 测试等优化项：见 [2026Q4 后续优化计划](2026Q4-post-m3-optimization-plan.md)，计划已于 2026-10-22 执行完成并签字。

## 7. 发布

- 版本：**v2.14.3**（tag 指向源码提交 65d7afe）；
- Release：https://github.com/KongDeShang/fudaoyuan-releases/releases/tag/v2.14.3
- 资产 5 个：版本化安装包、blockmap、latest.yml、固定名安装包、SHA256SUMS.txt；
- tag CI run 39756843936：verify（392 文件 / 5712 项）/ windows-e2e 18 条 / windows-package 全绿；
- v2.13.10 的 39718415013、v2.13.9 的 39715502699、v2.13.8 的 39713778599、v2.13.7 的 39707047514、v2.13.6 的 39649412830、v2.13.5 的 39639825596 同样全绿；v2.13.10 / v2.13.9 / v2.13.8 / v2.13.7 / v2.13.6 / v2.13.5 / v2.13.4 / v2.13.3 / v2.13.2 / v2.13.1 / v2.13.0 / v2.12.0 及更早 Release 保留，差分包未删除。
