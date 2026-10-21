# M3 · 数据底座验收记录

> 日期：2026-10-21  
> 分支：feature/2026q4-foundation  
> 结论：**T3 出口标准逐项满足**；用户已于 2026-10-21 明确表示**不签字**，本记录按验收证据归档，不等同于签字验收。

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
| CI（GitHub） | run 39612042592：verify / windows-e2e / windows-package 全绿 | ✅ |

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

- GitHub Actions run 39612042592：Ubuntu verify、Windows E2E 8 条、Windows 打包全部通过（2026-10-21）；
- G1 决策备忘按用户指示暂缓（未签字），见 docs/decisions/2026Q4-data-store-options.md；
- C5 的“进程被杀”以事务失败 / 缺块回滚 / 旧 meta 保留测试等价覆盖，未做真实进程 kill；
- strict 150 为持续目标（当前 107）。

## 5. 签字

| 角色 | 结论 | 日期 |
|---|---|---|
| 项目负责人 | 石家庄铁道大学 机械工程学院 孔德尚（记录姓名，未签字） | 2026-10-21 |

> 署名仅用于文档归属，不表示已签署验收。
## 6. 后续决定

- G1：按建议 **A/B/C 全部暂缓**，保持 v2 本地优先存储；未签字，但按用户指示执行。
- 真实进程 kill 测试：列入 backlog，不阻塞 M3。
- GitHub Actions Windows E2E / 打包：由维护者推送分支并手动触发。
## 7. 发布

- 版本：**v2.13.1**（tag 指向源码提交 6d7db09）；
- Release：https://github.com/KongDeShang/fudaoyuan-releases/releases/tag/v2.13.1
- 资产 5 个：版本化安装包、blockmap、latest.yml、固定名安装包、SHA256SUMS.txt；
- tag CI run 39617949813：verify / windows-e2e 8 条 / windows-package 全绿；2.13.0 的 39613286253 亦全绿；
- v2.13.0 / v2.12.0 及更早 Release 保留，差分包未删除。
