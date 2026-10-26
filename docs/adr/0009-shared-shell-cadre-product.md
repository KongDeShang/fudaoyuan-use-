# 0009 班委端采用共享外壳与独立产品身份

- 状态：已接受
- 日期：2026-10-25
- 决策者：产品负责人（用户确认方案 B）
- 关联：`AGENTS.md`、`docs/architecture/dual-product-boundaries.md`、`docs/plans/archive/2026Q4-v3.3.1-stabilization-hardening-plan.md`

## 背景

班委端最初按独立 `CadreApp.vue` / `CadreSettings.vue` 设计，但实际维护中出现两个问题：

1. 班委端与辅导员端需要同样的侧栏、顶栏、命令面板、设置、AI、导入和备份能力；维护第二套外壳会让相同交互逐渐分叉。
2. 班委端发布后，用户要求它“除了单班和必要设置外，其余与辅导员一致”，而不是功能缩水的轻量端。

继续坚持第二套外壳会让“共享业务核心”只停留在页面层，产品差异反而更难解释。

## 决策

班委端采用**共享应用外壳 + 独立产品身份**：

- 复用 `App.vue`、`Settings.vue`、侧栏、顶栏、命令面板和共享业务域；
- 班委端是独立安装、独立 appId、独立 userData、独立安装包、独立更新源和独立 Release；
- 功能与辅导员端保持一致；只允许单班工作区、必要产品设置和班委协作能力差异；
- 班委端设置页保留完整设置，但班级管理锁定当前班级，不提供新增/取消登记；
- 单班状态、成员设备、交接导出、同步/冲突界面放在 `src/renderer/src/apps/cadre/`；
- 不恢复 `CadreApp.vue` / `CadreSettings.vue`。

## 后果

- 正面：
  - 两个产品的交互和设置保持一致，减少两套外壳分叉。
  - 班委端获得完整业务能力，符合“独立应用”而不是“轻量视图”的定位。
  - 产品身份、数据目录、更新源仍完全隔离。
- 负面：
  - 共享外壳必须通过单班上下文和 capability 表达差异，不能在业务页散写 `isCadre`。
  - 设置页需要持续做产品能力审计，避免把辅导员特有语义误带给班委。
- 需要后续跟进：
  - 班委设置页的班级管理锁定需要测试覆盖；
  - 需要通过 capability/context 统一产品差异；
  - 每次产品能力调整都要同时回归两个端。

## 备选方案

| 方案 | 优点 | 缺点 | 为什么没选 |
|---|---|---|---|
| A. 独立 `CadreApp` / `CadreSettings` | 产品边界直观 | 重复维护外壳，交互持续漂移；与用户“功能一致”的要求冲突 | 用户明确选择 B |
| B. 共享外壳 + 独立产品身份 | 复用成熟外壳，功能一致，身份仍隔离 | 需要 capability/context 纪律 | 已采用 |
| C. 共享外壳但只开部分业务 | 初期实现快 | 变成功能缩水版，不符合产品定位 | 不采用 |

## 复审条件

- 两个产品的导航/设置差异已经无法用单班上下文和 capability 表达；
- 共享外壳导致辅导员端或班委端无法独立发布；
- 产品负责人重新定义班委端范围。

## 关联实现

- `src/renderer/src/entries/cadre.js`
- `src/renderer/src/apps/cadre/CadreWorkspaceGate.vue`
- `src/renderer/src/domains/policy/domain.js`
- `src/renderer/src/domains/feeds/domain.js`
- `src/renderer/src/views/Settings.vue`
- `src/renderer/src/components/settings/SettingsProfilePane.vue`
- `tests/sidebarGroups.test.js`
- `tests/e2e/cadre-shell.e2e.ts`
