# ADR-010：单安装包 + 安装时选角色（辅导员 / 班干部）

- 日期：2026-10-26
- 状态：已决定（总纲 v2 定位 B：双端对等 + 数据单向）
- 关联：AGENTS.md §1/§4、docs/architecture/dual-product-boundaries.md、docs/plans/active/2026Q4-master-implementation-plan-v2.md §9.2

## 背景

当前发布形态是两个独立安装包（辅导员工作平台 / 班干部工作平台），分别构建、分别更新。总纲 v2 重定位后，产品口径收敛为：**一个安装包，安装时选角色**；装后两个角色各自独立 userData、更新源与 Release，禁止安装后切换角色。

## 决策

1. **一个安装包**：NSIS 向导增加「选择角色」页（辅导员 / 班干部），先于安装目录页；
2. **安装时选定即固化**：向导把角色写入安装目录下的 `edition.json`（机器级，安装目录内，不进 userData）；
3. **运行时按角色取身份**：应用启动早期（`app.whenReady()` 前）读取 `edition.json`，据此设置：
   - `productName` / `appId` / `userData` 目录名（仍来自 `product-editions.json`，按角色取对应条目）；
   - 更新源 feed 地址（辅导员 → `fudaoyuan-releases`，班干部 → `fudaoyuan-cadre-releases` 的 `latest.yml`）；
   - 渲染层按角色加载对应 edition 构建产物（双端 bundle 同包携带，按角色入口选择）；
4. **共享只放一份**：模型运行时（dll/.node/OCR）仍由 extraResources 放一份，两角色共用安装目录，不重复打包；
5. **禁止安装后切换角色**：应用内不提供角色切换；要换角色 = 卸载重装（数据目录不删，卸载向导已有说明）；`edition.json` 被改写的防御属于"防君子不防拆包"范围，不作为安全边界；
6. **更新源保持两个、Release 保持两个**：合并只影响「首次下载安装」这一步；装后自动更新各走各的 latest.yml，两端可独立发版，不锁同一版本号；
7. **旧包继续可更新**：存量已装的旧包照常通过各自更新源升级，不需要迁移到新包。

## 实施顺序（对应计划 §9.2）

1. 本 ADR；
2. AGENTS.md / 架构文档同步（已完成：禁止安装后切换角色、独立 userData/更新源已写入 AGENTS.md §1/§4）；
3. NSIS：`customRolePage`（二选一 radio，写入 `$INSTDIR\edition.json`）；
4. 主进程：`identity` 模块在 `app.whenReady` 前读安装目录 `edition.json`，按角色应用 product-editions 条目与更新 feed；
5. 构建：单包携带双端渲染产物（`dist/` 与 `dist-cadre/`），按角色入口加载；
6. 验收：干净机器装两个角色各自可用、更新源各自正确、userData 隔离、体积增量可控、旧包更新不回归。

## 风险与回滚

- 运行时身份切换出错会导致「装成辅导员、更新却走班委源」：以 `verify-package` 产物检查 + 干净机器实机冒烟为门禁；
- 单包体积增大（双端渲染层 + 两份入口）：以「体积增量可控」为验收，超出再评估按需下载方案；
- 回滚：保留双包构建脚本，新包可作为独立入口与旧包并存（计划 §9.2 第 6 条）。
