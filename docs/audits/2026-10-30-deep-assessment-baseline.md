# 2026-10-30 深度测评基线

- 计划：`docs/plans/active/2026Q4-deep-assessment-and-remediation-plan.md`
- 计划版本：v2.1
- 测评开始时间：2026-10-30
- Git 分支：`master`
- Git HEAD：`6ee590ee5f9caae3714f53fb9770464927273e79`
- package version：`5.1.0`
- 工作区状态：测评开始时仅有计划与文档改动，无业务代码改动
- Node：`v24.16.0`
- npm：`11.13.0`
- OS：Windows 10 Home China / NT 10.0.26300.0 / 64 位
- CPU 逻辑核心：24
- 内存：约 31.4 GiB

## 1. 当前产品与代码基线

| 项目 | 当前值 |
|---|---:|
| 注册域 | 38 |
| 可见域 | 34 |
| Renderer Views | 38 |
| Renderer Components | 116 |
| Main Process 文件 | 95 |
| Preload 文件 | 1 |
| 根测试文件 | 465 |
| `tests/static` 测试文件 | 37 |
| `tests/components` 测试文件 | 34 |
| `tests/e2e` E2E 脚本 | 26 |
| 视觉快照 | 约 140 |

## 2. 当前产品形态

- 辅导员工作平台：`com.edu.workbench`
- 班干部工作平台：`com.edu.workbench.cadre`
- 统一安装包：安装时选择角色（ADR-0010）
- 两产品独立 `userData`、更新源和 Release
- 班委同步当前采用：
  - 增量操作；
  - operationId 幂等；
  - 设备独立 sequence；
  - 班长权威（ADR-0011）；
  - 正式水位口径由本轮 ADR-0015 冻结。

## 3. 本轮使用的真源

优先级从高到低：

1. `AGENTS.md`
2. `docs/adr/0015-cadre-sync-topology-and-authority.md`
3. `docs/architecture/dual-product-boundaries.md`
4. `docs/plans/active/README.md`
5. `docs/plans/active/2026Q4-deep-assessment-and-remediation-plan.md`
6. 当前源码和测试

历史设计计划只作为背景，不作为与本轮冲突时的直接验收依据。

## 4. 本轮已固定的关键口径

- 班内设备可以传输增量操作；
- 班长设备是班级正式水位和最终确认节点；
- 非班长设备之间同步后仍必须等待班长确认；
- 未达到班长水位时不得显示“已是最新”；
- 非班长之间同字段冲突不得用本机时间戳静默裁定；
- 统一安装包选择角色、双端独立数据目录和更新源不变。

## 5. 当前环境限制

- 当前只有执行主机信息；
- 第二台真实 Windows 设备和干净机环境仍需外部提供；
- 真实双机、换机、安装和更新属于 E4，未提供前标记 `blocked-external`，不得用本机单测替代；
- AI 人工盲测人员仍需确定。

## 6. 基线结论

本轮测评可以从静态、自动化和本机桌面端开始；真实双机与人工盲测部分先准备脚本和记录模板，等外部条件满足后执行。

