# 2026Q4 起 · 工程加固与数据底座计划 v2

> 状态：**已执行至 M3（T1/T2/T3 完成；验收证据见 [m3-acceptance.md](m3-acceptance.md)。用户 2026-10-21 明确不签字；G1 已签字（A/B/C 暂缓）；GitHub Actions run 39617949813 全绿）**  
> 版本：plan-v2 · 2026-10-21  
> v1 → v2 变化：补充实测基线、质量属性、冲刺节奏、关键任务卡、E2E 场景矩阵、数据迁移规格、重构映射、治理与变更控制、成功指标、砍单顺序、开放问题、批准记录。  
> 范围：测试安全网、设置页/应用内手册、chatSession/appStore 拆分与 AI core、数据模型 v2、docs/ADR/视觉基线/README/CHANGELOG  
> 不包含：第 1 项「语义检索改名/混合检索」（单独立项）；代码签名、静态加密、隐私政策（另立 P0）  
> 原则：先测试后重构；先兼容后替换；数据迁移必须可备份、可回滚；每个 Tranche 独立验收  
> 批准方式：确认第 2 节的 D2–D10 后开工；D1（语义检索）另行决定

## 目录

- [0. 这份计划怎么用](#0-这份计划怎么用)
- [1. 基线与假设](#1-基线与假设)
- [2. 开工前需要拍板的事](#2-开工前需要拍板的事)
- [3. 目标、非目标与质量属性](#3-目标非目标与质量属性)
- [4. 路线、冲刺与里程碑](#4-路线冲刺与里程碑)
- [5. 详细工作分解](#5-详细工作分解)
- [6. 关键任务卡](#6-关键任务卡)
- [7. E2E 场景矩阵](#7-e2e-场景矩阵)
- [8. 数据迁移规格](#8-数据迁移规格)
- [9. 重构映射](#9-重构映射)
- [10. 文件级变更](#10-文件级变更)
- [11. 治理、节奏与变更控制](#11-治理节奏与变更控制)
- [12. 验收矩阵](#12-验收矩阵)
- [13. 风险、回滚与停线](#13-风险回滚与停线)
- [14. 排期、缓冲与砍单](#14-排期缓冲与砍单)
- [15. 成功指标](#15-成功指标)
- [16. 开放问题](#16-开放问题)
- [17. 第 1 项「语义检索」决策备忘](#17-第-1-项语义检索决策备忘)
- [18. 确认清单与 Phase 0](#18-确认清单与-phase-0)

---

## 0. 这份计划怎么用

这是一份**执行合同**，不是愿望清单：

- 每个任务有 ID、输入、输出、验收、估算、依赖、回滚点；
- 每个 Tranche 结束有演示与签字，未通过不得进入下一阶段；
- 任何新增需求先进入 backlog，更新本计划并重新估算后才可插入；
- 计划变更要改版本号（v2 → v3），在文末记录变更原因；
- 未确认前不改源码、测试、配置；只允许新增计划/文档骨架。

阅读顺序：先看第 1–4 节，确认范围与节奏；再看第 5–9 节，确认任务与规格；最后看第 18 节，逐项确认。

---

## 1. 基线与假设

### 1.1 当前基线（2026-10-21 实测）

| 项目 | 实测值 | 说明 |
|---|---|---|
| 版本 | 2.12.0 | package.json |
| 提交 | 602 | 单作者 |
| 源码 | 448 文件 / 约 5.4 MB；约 15 万行代码 | src 下 |
| 大文件 | 14 个源文件 >1000 行 | chatSession 2463、AiChatPanel 2416、StudentProfileDrawer 2168、appStore 1412 |
| 测试 | 407 文件 / 5820 用例全绿 | vitest，约 17 秒 |
| 覆盖率 | 语句 93.4% / 分支 82.62% / 函数 86.2% / 行 93.36% | 仅 JS 逻辑，.vue 不计入 |
| 静态测试 | 154/407（38%）读源码文本 | 组件挂载测试 21/407（5%） |
| strict | 68/310 文件干净；242 待修 | 棘轮通过 |
| 首屏 | 347.0 KB gzip JS + 58.8 KB CSS | check:bundle 通过 |
| 视觉基线 | 32 张 / 8 个页面；基线版本仍为 v2.11.0 | 阈值 0.5% |
| 文档 | 根目录 12 份计划 311 KB；docs-archive 8.2 MB | 无 ADR/CHANGELOG |
| CI | Ubuntu only；无 Windows E2E/打包 | .github/workflows/ci.yml |

### 1.2 估算假设与缓冲

- 按 **1 人全职**、每个工作日 6 小时有效产出估算；兼职乘 1.8–2。
- 你（产品负责人）每周可投入 0.5–1 天做评审/文案/验收。
- 所有估算是“专注人日”，不含等待、会议、突发的线上问题。
- 每个 Tranche 加 **15% 缓冲**；总日历时间按 28–34 周理解，不按 31 周卡死。
- 数据规模目标：300–3000 名学生、10,000 条记录；超过 10 万条不在本周期验证范围。
- 环境：Windows 10/11 x64、Node 20.19+、npm 10、Chrome/Electron 当前版本。

### 1.3 角色与职责

| 角色 | 人 | 职责 |
|---|---|---|
| 开发/测试/文档 | 你指定的执行者（我） | 实现、测试、文档、演示、回滚预案 |
| 产品负责人 | 你 | 确认 D1–D10、范围、文案、里程碑验收、砍单决策 |
| 外部评审（可选） | 待定 | 数据迁移、安全、发布链路的关键节点 review |
| 用户代表（可选） | 1–3 位辅导员 | 手册/E2E 场景可用性、后续真人评测 |

### 1.4 质量属性（非功能要求）

| 属性 | 要求 | 验证 |
|---|---|---|
| 正确性 | 迁移 0 丢失；新记录 100% 带 studentId；备份恢复后逐项一致 | 数据迁移测试 + E2E |
| 隐私 | 测试数据全部匿名；E2E 不上传；不新增网络面 | 代码审查 + 网络断言 |
| 性能 | 启动/保存不退化 >10%；按集合写入只写脏集合 | bench:ux + 计时断言 |
| 可维护性 | chatSession.js ≤300 行；appStore.js ≤250 行；ai-core 0 越界 import | 行数检查 + ESLint 边界 |
| 可测试性 | 8 条 E2E；4 个核心面板组件测试；覆盖率棘轮 | CI 门禁 |
| 可访问性 | 设置折叠/帮助中心键盘可达、aria 正确 | 组件测试 + 手工检查 |
| 离线 | 手册/帮助/测试不依赖外网 | CI 断网跑 unit/component |
| 可回滚 | 每个数据变更保留旧路径一版 | 迁移/回滚测试 |

---

## 2. 开工前需要拍板的事

| 编号 | 决策 | 我的建议 | 影响 |
|---|---|---|---|
| D1 | 第 1 项「语义检索」改名 vs 混合检索 | **本计划不含**。建议先改名 + BM25（约 1 周），混合检索等真实评测集后再立项 | 不阻塞本计划；若选混合检索，另加 3–4 周 |
| D2 | 新增开发依赖 | 同意新增 @playwright/test、fake-indexeddb、vue-tsc；dependency-cruiser 可选 | 影响测试与类型检查，不影响运行时依赖 |
| D3 | 测试目录调整 | 新建 tests/static、tests/e2e、tests/components；**不一次性移动 391 个文件**，只移动静态守卫 | 降低大 diff 风险 |
| D4 | AI core 目录与边界 | 新建 src/renderer/src/ai-core/，用 ESLint 禁止其依赖 Vue/Element Plus/store；旧路径保留 re-export | 影响约 60 个 AI 模块的 import 路径 |
| D5 | 数据迁移范围 | 本周期做 studentId 强制 + 按集合拆 IndexedDB blob；**SQLite/记录级 store 只做决策备忘，不实施** | 影响数据层与迁移测试 |
| D6 | 局域网同步 | 本周期不实施；在数据底座验收后做 go/no-go。建议先做「增量包导出/导入」 | 避免在无稳定 ID 时做同步 |
| D7 | Windows CI | 同意增加 Windows E2E job（PR 跑核心 4 条，release 跑全量 8 条） | GitHub Actions 分钟数增加 |
| D8 | 文档搬迁 | 同意把 12 份根目录计划移入 docs/plans/archive/，新增 docs/README.md、docs/adr/ | 根目录变干净，历史保留 |
| D9 | 发布节奏 | 每个 Tranche 结束出一个内部候选版；**重构阶段不改用户可见功能**（设置页/手册除外） | 降低回归风险 |
| D10 | 文案审核 | 设置页/手册中文文案由你最终确认；我先出草稿和截图 | 需要你 1–2 天审稿 |

> 回复方式示例：确认 D2–D10；D3 改为只移动 static；D5 先只做 studentId，按集合存储放下一期。  
> 收到确认后我从 Phase 0 开始，第一周只做基线、测试脚手架和文档骨架，不改产品代码。

**如果全部按建议批准，本计划的最终形态是：**

- T1–T3，31 周含缓冲；T1 可单独批准；
- 新增 3 个 devDeps（Playwright、fake-indexeddb、vue-tsc）；
- 测试目录只移动 static 守卫，不搬 391 个文件；
- 新建 ai-core 边界；chatSession/appStore 拆到目标行数；
- 做 studentId 强制 + 按集合 IDB；不做 SQLite、记录级 store、LAN sync；
- 不做第 1 项语义检索；不做签名/静态加密/隐私政策。

---

## 3. 目标、非目标与质量属性

### 3.1 可验收的目标

1. **业务链路可回归**：8 条 Playwright E2E 覆盖导入、学生档案、成绩、谈话/待办、备份恢复、AI 规则问答、AI 写确认、班级档案包。
2. **测试结构可维护**：静态守卫收敛到 tests/static/（目标 ≤30 个），加元测试防止反弹；组件测试覆盖 4 个核心面板；覆盖率有棘轮。
3. **大文件可维护**：chatSession.js ≤300 行（兼容门面），appStore.js ≤250 行；AI 纯逻辑进入 ai-core，不依赖 Vue/EP/store。
4. **数据身份稳定**：新写入的学生关联记录 100% 带 studentId；存量可回填、歧义可人工处理；按集合存储只写脏集合。
5. **文档可信**：docs/ 有索引与 ADR；根目录无执行计划；README 模块数/字体/版本可由脚本校验；有 CHANGELOG；视觉基线有 manifest 且发布时刷新。
6. **每个阶段都有明确验收门禁**，不通过不进入下一阶段。

### 3.2 明确不做

- 不新增业务功能，不重做 UI（设置页折叠、帮助中心除外）。
- 不改 AI 检索策略（第 1 项另行决定）。
- 不做代码签名、静态加密、隐私政策（建议另立 P0）。
- 不做 SQLite、记录级 IDB store、局域网同步（只做决策备忘与数据前置）。
- 不做全量 TypeScript 迁移（只做核心模块 + 棘轮）。

### 3.3 质量属性

见 1.4。每个 Tranche 的验收都同时看功能与这 8 条非功能要求。

---

## 4. 路线、冲刺与里程碑

~~~ 
S0 (3d) 基线/分支/脚手架
  │
T1 (S1–S4, 8–10 周) 安全网与体验止血
  S1 测试分类/static/覆盖率
  S2 E2E 脚手架 + 3 条 E2E
  S3 设置折叠 + 手册 5 篇 + docs/ADR
  S4 视觉 manifest/check-docs/CHANGELOG + M1
  │
T2 (S5–S9, 9–11 周) 结构重构
  S5 剩余 5 条 E2E + 3 个组件测试 + Windows CI
  S6 chatSession 状态/持久化/闲聊/写入
  S7 sendMessage 管线
  S8 appStore 持久化层
  S9 稳定化 + M2
  │
T3 (S10–S15, 12 周) 数据底座与 AI core
  S10 appStore slice + AI core
  S11 TS 核心 + strict
  S12 studentId 迁移/写入约束
  S13 数据体检 + 按集合存储
  S14 大样本/故障注入
  S15 稳定化 + M3
  │
G1 记录级/SQLite/LAN sync 决策
~~~

每个 Tranche 可独立批准。T1 验收通过后再确认 T2；T2 通过后再确认 T3。

| 里程碑 | 时间 | 通过标准 |
|---|---|---|
| M0 基线 | S0 结束 | 分支建立；基线数据记录；测试脚手架可跑；未改产品代码 |
| M1 安全网+体验 | T1 结束 | 见 5.1 出口标准 |
| M2 结构重构 | T2 结束 | 见 5.2 出口标准 |
| M3 数据底座 | T3 结束 | 见 5.3 出口标准 |
| G1 决策 | T3 后 | 数据/同步方向签字 |

---

## 5. 详细工作分解

### 5.1 T1 · 安全网与体验止血（8–10 周，39 人日；+15% ≈ 45 人日）

#### T1-A 测试安全网

| ID | 任务 | 主要改动 | 验收 | 估算 | 依赖 |
|---|---|---|---|---|---|
| T1-A1 | 测试分类与脚本 | 新建 tests/static、tests/e2e、tests/unit、tests/components 的 README；增加 test:unit、test:static、test:component、test:e2e 脚本 | 脚本可跑；现有 5820 用例全绿；CI 仍绿 | 2d | D2/D3 |
| T1-A2 | 静态守卫收敛 | 盘点 154 个读源码的测试；保留 CSP/路由/档位/打包/安全不变量；迁移到 tests/static/；新增 _policy.test.js | 静态文件 ≤30；元测试能拦住新增的源码读取；无覆盖率下降 | 5d | T1-A1 |
| T1-A3 | 覆盖率棘轮 | scripts/coverage-ratchet.mjs；tests/benchmarks/coverage.json；CI 读取 coverage-summary.json | 覆盖率下降 >0.5% 时失败；基线记录 | 1d | D2 |
| T1-A4 | Playwright / Electron 脚手架 | playwright.config.ts；tests/e2e/fixtures/app.ts；主进程加 EDU_E2E、EDU_USER_DATA_DIR；禁用更新/外网/自动下载；预置 lock/onboarded | 能启动应用、打开首页、退出；本地与 Windows CI 可跑 | 4d | D2/D7 |
| T1-A5 | 前 3 条 E2E | ① 引导 → 导入 5 名学生 → 首页计数；② 导出加密备份 → 恢复出厂 → 导入 → 数据一致；③ AI 规则问答（无需模型） | 3 条稳定通过；失败保留 trace/screenshot | 5d | T1-A4 |
| T1-A6 | AiChatPanel 组件测试 | 空态、消息气泡、确认卡、错误态、搜索命中；mock llmClient/store | 新增 ≥10 个行为断言；不锁 CSS 字符串 | 4d | T1-A1 |

#### T1-D 产品体验

| ID | 任务 | 主要改动 | 验收 | 估算 | 依赖 |
|---|---|---|---|---|---|
| T1-D1 | 设置页折叠 | 4 个 tab 内把「存储/迁移/更新前备份/诊断/恢复出厂/更新策略」收进 el-collapse；标题显示状态摘要；搜索自动展开；错误自动展开；记忆展开状态 | 改称呼/学期/备份 ≤3 次点击；搜索可定位；错误不被折叠隐藏；组件测试通过 | 3d | — |
| T1-D2 | 帮助中心 v1 | 新增隐藏路由 /help；HelpCenter.vue + content/help/；先写 5 个场景：首次导入、记谈话、导出备份、下载模型、AI 提问 | 5 篇可读；每个 relatedRoutes 指向真实路由；顶栏/空态/失败引导有入口 | 5d | D10 |

#### T1-E 文档与发布

| ID | 任务 | 主要改动 | 验收 | 估算 | 依赖 |
|---|---|---|---|---|---|
| T1-E1 | docs 索引 + ADR | docs/README.md；docs/adr/ 模板 + 4 篇 ADR（local-first、rule-first AI、offline license、tiering） | 索引可导航；ADR 模板统一 | 3d | D8 |
| T1-E2 | 归档执行计划 | 12 份根目录 EXECUTION_PLAN* → docs/plans/archive/；docs/plans/README.md 状态表 | 根目录无计划文件；链接不悬空 | 1d | D8 |
| T1-E3 | 视觉基线 manifest + 遮罩 | manifest.json（版本/commit/日期/页面）；版本号、日期、角标等动态区域遮罩；新增 8 个页面浅色基线 | visual:check 通过；版本不一致时警告；无假 diff | 2d | — |
| T1-E4 | check-docs | scripts/check-docs.mjs：README 模块表生成/校验、DESIGN 字体、版本一致性、根目录计划、相对链接 | npm run check:docs 绿；CI 接入 | 3d | T1-E1/E2 |
| T1-E5 | CHANGELOG | CHANGELOG.md（Keep a Changelog）；release 脚本插入当前版本；CI 校验首条版本 | 首条 = package.json；历史可查 | 1d | — |

**T1 出口标准（M1）**

- 3 条 E2E + 1 个组件测试稳定；
- 静态守卫 ≤30 且元测试生效；
- 设置页折叠与 5 篇手册可演示；
- docs/ADR/CHANGELOG/视觉 manifest/check-docs 绿；
- 现有 5820 用例、lint、typecheck、build、bundle 全绿；
- 无用户可见功能变更（设置页/帮助除外）。

---

### 5.2 T2 · 结构重构（9–11 周，40 人日；+15% ≈ 46 人日）

#### T2-A 测试补齐

| ID | 任务 | 验收 | 估算 |
|---|---|---|---|
| T2-A1 | 剩余 5 条 E2E：学生改名级联、成绩排名、谈话/待办/撤销、AI 写确认、班级档案包 | 8 条全绿；总时长 <8 分钟；无 flaky | 7d |
| T2-A2 | 剩余 3 个组件测试：StudentProfileDrawer、Settings、ImportDialog | 每个 ≥8 个行为断言 | 6d |
| T2-A3 | Windows CI + 测试分层 | Ubuntu：unit/static/component/build；Windows：E2E/包冒烟；路径过滤 | 2d |
| T2-A4 | 视觉基线扩展 | 30 页浅色 + 8 页核心深浅/宽屏；动态区域遮罩；release 时刷新 manifest | visual:check 绿；无假 diff；发布前人工确认 | 2d |

#### T2-B 重构

| ID | 任务 | 主要改动 | 验收 | 估算 |
|---|---|---|---|---|
| T2-B1 | chatSession 状态/持久化拆分 | 新建 session/runtime.js、session/persistence.js、session/helpers.js；chatSession.js 只做 re-export | 行为不变；会话落盘/恢复/删除测试绿；文件 <300 行 | 5d |
| T2-B2 | 闲聊/清洗/写入拆分 | session/casual.js、session/writes.js；纯函数单测 | 现有 AI 用例绿；写确认 E2E 绿 | 4d |
| T2-B3 | sendMessage 回合管线 | turn/pipeline.js + stages（prepare/direct/write/rule/model/finalize）；阶段可单测 | 8 条 E2E 绿；无行为差异；bundle +<5% | 8d |
| T2-B4 | appStore 持久化层 | stores/persistence/：idb/legacy/shadow/localStorage；注入 getSnapshot；fake-indexeddb 测试 | 保存/失败/恢复出厂/迁移测试绿；appStore.js 缩短 ≥300 行 | 6d |

**T2 出口标准（M2）**

- 8 条 E2E 全绿，Windows CI 稳定；
- chatSession.js 为兼容门面，核心逻辑在 session/；
- appStore.js 的持久化层已独立，测试可用假 IDB；
- 无用户可见行为变化；
- 所有现有测试与新增测试绿；性能基线不退化超过 10%。

---

### 5.3 T3 · 数据底座与 AI core（12–14 周，关键路径 50 人日；+15% ≈ 58 人日；B7 10 人日可并行）

#### T3-B 继续拆分

| ID | 任务 | 验收 | 估算 |
|---|---|---|---|
| T3-B5 | appStore 领域 slice：students/records/system/navigation | appStore.js ≤250 行；视图不改；全部测试绿 | 8d |
| T3-B6 | headless AI core：60 个纯模块迁入 ai-core/ | ai-core 不 import Vue/EP/store；ESLint 边界生效；AI 测试绿 | 8d |
| T3-B7 | TS 核心 + strict 棘轮 | 10 个核心文件 TS 化；vue-tsc 子集；strict 清单 68→100→150 | 10d（可并行） |

#### T3-C 数据底座

| ID | 任务 | 主要改动 | 验收 | 估算 |
|---|---|---|---|---|
| T3-C1 | studentId 迁移 | 唯一姓名回填；歧义/孤儿报告；迁移前备份 | 300/3000 条 fixture 0 丢失；报告可操作 | 4d |
| T3-C2 | 写入路径强制 ID | useCrud、记录编辑器、导入、AI 写工具；歧义时要求选人 | 新记录 100% 带 ID；同名不串档 | 6d |
| T3-C3 | 数据体检 UI | 缺 ID/歧义/孤儿列表；批量回填；导出报告 | 0 缺失（新）；每条歧义可处理 | 5d |
| T3-C4 | 按集合拆 IDB blob | data store 按集合 key；只写脏集合；旧 blob 双读/回滚 | 大样本只写脏集合；迁移/回滚测试绿 | 12d |
| T3-C5 | 大样本与故障注入 | 300/3000/10000 条；配额满/事务中止/进程被杀 | 0 数据丢失；校验和一致；性能不低于基线 | 5d |
| T3-C6 | 决策备忘 | 记录级 store / SQLite / LAN sync 的选项、成本、风险 | 你签字确认 G1 决策 | 2d |

**T3 出口标准（M3）**

- 新写入记录 100% 带 studentId；存量歧义有处理入口；
- 按集合存储稳定，迁移可回滚；
- ai-core 边界生效，appStore.js 与 chatSession.js 达到目标行数；
- strict 清单至少到 100（150 作为持续目标）；
- 全部测试、E2E、视觉、打包校验绿。

---

## 6. 关键任务卡

### 6.1 T1-A2 静态守卫收敛

- **目标**：把“读源码做断言”的测试压到只保留真正的不变量。
- **步骤**：
  1. 用脚本列出 154 个读源码的测试，按“安全/配置/布局/文案/顺序/重复常量”分类。
  2. 保留：CSP、trust origin、路径越界、路由/域注册、档位清单、打包配置、私钥禁令、设计 token 深浅两套。
  3. 改成行为：模板结构→mount；文案→textContent；按钮顺序→角色/名称；CSS→视觉快照。
  4. 删除：重复常量、注释文本、行号、实现细节。
  5. 建 tests/static/_policy.test.js：除 tests/static 与 tests/helpers 外，禁止读 src 源码；允许清单写理由。
- **产出**：tests/static/ 目录、迁移清单、元测试。
- **验收**：静态文件 ≤30；元测试能拦住新违规；5820 用例仍绿；覆盖率不下降。
- **回滚**：保留原测试在 git 历史；逐批迁移，不一次性删除。

### 6.2 T1-A4/A5 E2E 脚手架与前 3 条链路

- **目标**：能启动真实 Electron、用临时 userData、跑完 3 条业务链路。
- **步骤**：
  1. 主进程加 EDU_USER_DATA_DIR（非打包或 EDU_E2E=1 生效）、EDU_E2E（禁用更新/外网/自动下载）。
  2. 预置 lock.json/onboarded；固定“今天”的时钟；提供测试 CSV。
  3. 用 Playwright _electron.launch；优先 getByRole/getByLabel；缺 aria 的补 aria，不滥加 testid。
  4. 每条用例断言一个可见结果 + 一个落盘结果（重启后仍在）；失败保留 trace/video。
  5. PR 跑核心 4 条（T1 先 3 条），release 跑全量 8 条。
- **验收**：本地与 Windows CI 可跑；连续 10 次无 flake；总时长 <8 分钟。
- **风险**：Electron/Playwright 兼容、CI 桌面会话、原生模块。缓解：先本地跑通，再上 CI；必要时 Windows nightly。

### 6.3 T2-B3 sendMessage 回合管线

- **目标**：把 740 行 sendMessage 拆成可测试的阶段，行为不变。
- **阶段契约**：
  - prepare：归一化、角色、路由、预算 → context；
  - direct：quick/security/failure/clarify → answer 或 null；
  - write：写意图 → 提案/确认卡；
  - rule：answerQuestion → answer；
  - model：agent/plan/RAG/casual 兜底 → answer；
  - finalize：消息、note、refs、telemetry、叙述、持久化。
- **状态机**：idle → busy(local-data) → busy(model) → typing → idle；错误/中止路径必须显式。
- **验收**：8 条 E2E + 现有 AI 用例；无行为差异；bundle +<5%；每个阶段有单测。
- **回滚**：保留旧 sendMessage 在 git；新管线用 feature flag 或直接切换后一键回退。

### 6.4 T2-B4 appStore 持久化层

- **目标**：把 IDB/localStorage/影子库/保存锁从 appStore 抽成独立模块。
- **接口**：
  - createPersistence({ getSnapshot, getParts, onError })；
  - load()/save(parts, options)/destroy()/restore()/scanRecoverable()。
- **失败语义**：两级都失败才抛；读不到底稿拒绝写；代际守卫；未知集合名报错；降级副本节流。
- **测试**：fake-indexeddb；配额满、事务中止、旧副本更新、恢复出厂、迁移失败。
- **验收**：现有持久化测试全绿；appStore 行数减少 ≥300；无视图改动。

### 6.5 T3-C1/C2 studentId 迁移与写入约束

- **目标**：学生关联从“姓名优先”变成“ID 优先，姓名只做显示”。
- **迁移算法**：
  1. 备份。
  2. 建 name → [student] 索引（students + alumni）。
  3. 每条关联记录：有有效 ID → 保留；无 ID 且姓名唯一 → 回填；同名多命中 → 记 ambiguous；无命中 → 记 orphan。
  4. 报告计数；用户确认后再写。
  5. 写回后校验：条数、ID 存在性、抽样字段。
- **写入约束**：useCrud/记录编辑器/导入/AI 写工具必须带 ID；姓名歧义时要求选人；只填姓名的旧路径给明确错误。
- **验收**：新记录 100% 带 ID；300/3000 条 0 丢失；同名不串档；体检页可处理每条歧义。
- **回滚**：保留迁移前备份；不覆盖旧字段；可恢复到旧 blob。

### 6.6 T3-C4 按集合拆 IDB blob

- **目标**：从“整库一个 blob”变成“每个集合一个 key”，只写脏集合。
- **步骤**：
  1. data store 的 key：students/scores/settings/meta…；旧 blob 双读。
  2. save(parts) 只 put 脏 key；load 读所有 key，拼成现有 data 形状。
  3. 迁移：旧 blob → 新 key；写 meta.schemaVersion；校验条数/校验和。
  4. 回滚：保留旧 blob 一版；storageVersion flag；失败恢复旧 blob。
  5. 测试：300/3000/10000；配额满、事务中止、进程被杀、旧副本更新。
- **验收**：只写脏集合（用 spy/计时证明）；迁移/回滚绿；性能不低于基线。
- **风险**：IDB 事务/并发/大对象；缓解：单写队列、保存锁、失败重试。

### 6.7 T1-D1/D2 设置页与帮助中心

- **设置页**：4 tab 内折叠运维项；标题状态摘要；搜索自动展开；错误强制展开；记忆展开状态；键盘可达。
- **帮助中心**：隐藏路由 /help；5 篇场景；每篇“何时用/步骤/结果/出错怎么办”；relatedRoutes 测试；顶栏/空态/AI 失败引导入口。
- **验收**：3 次点击完成常用设置；5 篇无死链；键盘可用；文案你确认。
- **风险**：折叠藏错误、搜索定位不到；缓解：错误区外置、搜索展开逻辑测试。

### 6.8 T1-E3/E4 视觉基线与文档校验

- **视觉**：manifest（版本/commit/日期/页面/视口）；动态区域 data-visual-mask；版本不一致警告；发布时 --update；新增 8 页浅色基线。
- **文档**：scripts/check-docs.mjs 校验 README 模块表、DESIGN 字体、版本一致性、根目录计划、相对链接；CI 接入。
- **验收**：visual:check 绿；check-docs 绿；版本漂移能被发现。

---

## 7. E2E 场景矩阵

| ID | 链路 | 前置 | 关键步骤 | 断言 | 数据 |
|---|---|---|---|---|---|
| E1 | 引导 + 导入 | 空 userData | 完成引导 → 导入 5 名学生 CSV → 首页 | 首页人数/班级正确；重启后仍在 | tests/fixtures/e2e/students-5.csv |
| E2 | 学生改名级联 | 有 1 名学生 + 谈话/成绩 | 改名 → 打开档案抽屉 → 检查关联记录 | 关联记录姓名同步；ID 不变 | 固定 fixture |
| E3 | 成绩排名 | 1 个班 10 人成绩 | 导入成绩 → 班级排名 → 筛选 | 排名/及格率与规则答案一致 | scores-10.csv |
| E4 | 谈话/待办/撤销 | 有学生 | 记谈话 → 建待办 → 首页出现 → 日志撤销 | 记录出现/消失；日志有字段 diff | 固定 fixture |
| E5 | 备份/恢复 | 有学生/成绩/谈话 | 导出加密备份 → 恢复出厂 → 导入备份 | 各集合条数/抽样字段一致 | 固定密码 |
| E6 | AI 规则问答 | 有成绩数据 | 问“计算机1班成绩怎么样” | 回答含正确数字/引用；无模型也成立 | 固定班级名 |
| E7 | AI 写确认 | 有学生 | 说“记一次谈话…” → 确认卡 → 确认/取消 | 确认后记录存在；取消后不变 | 固定话术 |
| E8 | 班级档案包 | 有班级/记录 | 选班 → 导出 ZIP → 解包 | 花名册/记录表/说明存在；行数正确 | 固定 fixture |

**通用规则**：真实 UI 操作；不直接写 IndexedDB；每条至少一个可见断言 + 一个重启后断言；失败保留 trace；测试数据匿名。

---

## 8. 数据迁移规格

### 8.1 源与目标

- 源：IndexedDB data store 的 key = blob；根对象含 _savedAt、各集合数组、settings 等。
- 目标：
  - meta：schemaVersion、appVersion、migratedAt、checksum；
  - 每集合一个 key；记录保留 id；
  - 关联记录带 studentId；
  - 旧 blob 保留一版，供回滚。

### 8.2 迁移步骤

1. 启动时读旧 blob；写迁移前备份（现有 migrationBackup）。
2. Dry-run：建 name→IDs 索引；计算 missing/ambiguous/orphan；不写。
3. 若 dry-run 通过（无不可解释错误），写入新 key；保留旧 blob。
4. 校验：每集合条数、studentId 存在性、抽样字段、checksum。
5. 写 meta；切换 storageVersion；提示用户迁移摘要。
6. 失败：不切换；保留旧 blob；界面给导出/重试。
7. 回滚：删新 key 或忽略；storageVersion 回旧；旧 blob 仍在。

### 8.3 边界情况

- 同名学生（同班/跨班）→ ambiguous，不猜；体检页处理。
- 学生已毕业/删除 → alumni 或 orphan；按规则归属。
- 旧字段 student_id/student_name 下划线 → 归一。
- 记录无姓名无 ID → orphan；保留记录，不删除。
- 姓名含空格/别名 → trim；不做模糊匹配回填。
- 照片/base64 大字段 → 不复制多次；按集合存。
- 迁移中断/进程被杀 → 旧 blob 仍可读；下次重跑幂等。
- 配额满/事务中止 → 不切换；报错；可重试。
- 两份存储（IDB/LS）不一致 → 取较新；迁移前统一。

### 8.4 测试矩阵

| 场景 | 数据 | 期望 |
|---|---|---|
| 正常小样本 | 300 学生/3000 记录 | 0 丢失；ID 回填 |
| 正常大样本 | 3000 学生/10000 记录 | 0 丢失；性能达标 |
| 同名歧义 | 2 个张伟 | 不回填；报告 2 条 |
| 孤儿记录 | 姓名不存在 | 保留；报告 orphan |
| 旧字段 | student_id/student_name | 归一后迁移 |
| 配额满 | mock 抛 QuotaExceeded | 不切换；旧数据可读 |
| 事务中止 | mock abort | 回滚；无半写 |
| 进程被杀 | 迁移中 kill | 重启可重试；旧 blob 完整 |
| 旧 blob 缺失 | 只有新 key | 正常加载 |
| 回滚 | 新 key 写入后 | 切回旧 blob 成功 |

---

## 9. 重构映射

### 9.1 chatSession.js（2463 行）

| 当前行段 | 内容 | 目标文件 |
|---|---|---|
| 83–210 | messages/inputText/busy/live*/llmState/turnSeq/msgCounter/typingAbort | session/runtime.js |
| 275–646 | 会话列表/落盘/恢复/删除/导出/回滚 | session/persistence.js |
| 648–775 | 时间/历史/问题辅助 | session/helpers.js |
| 775–1180 | 闲聊 prompt/清洗/截断/重试 | session/casual.js |
| 1181–1500 | model/agent/plan 兜底 | session/modelFallback.js |
| 1501–1585 | 写确认/取消/回滚 | session/writes.js |
| 1587–2327 | sendMessage 编排 | session/turn/pipeline.js + stages/* |
| 2327–2463 | narrate/外部入口 | session/narrate.js + session/external.js |
| 全文件 | 对外 API | chatSession.js re-export |

### 9.2 appStore.js（1412 行）

| 当前区域 | 内容 | 目标 |
|---|---|---|
| 27–180 | 集合 ref、派生索引、classList | slices/students.js + slices/records.js + slices/system.js |
| 180–880 | actions/导入/备份/恢复/日志/归档 | 各 slice + slices/backup.js |
| 884–1013 | 对外 API | appStore.js（组合） |
| 1016–1406 | IDB/LS/影子/锁/迁移 | stores/persistence/* |

### 9.3 兼容策略

- 旧路径保留 re-export；视图与测试不改 import。
- 每搬一个文件，先加 re-export，再改内部 import，最后删旧实现。
- 用 ESLint 边界：ai-core 禁止 vue/element-plus/stores/components/views。
- 每步跑现有测试 + 新增阶段测试；不混合无关改动。

---

## 10. 文件级变更

### 新增

~~~ 
docs/README.md
docs/adr/README.md + 0001..0008
docs/plans/active/2026Q4-foundation-plan.md
docs/plans/archive/...
docs/runbooks/release.md / key-rotation.md / data-recovery.md
docs/eval/ai-eval.md
CHANGELOG.md
tests/static/...
tests/e2e/...
tests/components/...（新增）
tests/unit/...（新增）
tests/helpers/e2e/...
scripts/coverage-ratchet.mjs
scripts/check-docs.mjs
playwright.config.ts
src/renderer/src/ai-core/...
src/renderer/src/ai/session/...
src/renderer/src/stores/persistence/...
src/renderer/src/stores/slices/...
src/renderer/src/content/help/...
src/renderer/src/views/HelpCenter.vue
src/renderer/src/components/help/...
~~~ 

### 修改

~~~ 
src/renderer/src/utils/ai/chatSession.js        → 兼容门面
src/renderer/src/stores/appStore.js             → 组合 + 兼容 API
src/renderer/src/views/Settings.vue + settings panes
src/renderer/src/views/*                        → 帮助入口（少量）
src/renderer/src/main.js                        → /help 路由/域
src/main/index.js                               → E2E 钩子
src/renderer/src/utils/ai/schema.js             → studentId
src/renderer/src/utils/useCrud.js               → studentId 必填
src/renderer/src/utils/studentDataHealth.js     → 体检/回填
src/renderer/src/utils/ai/writeTools.js / writeOps.js
vite.config.mjs                                 → coverage thresholds/projects
package.json                                    → scripts/devDeps
.github/workflows/ci.yml
scripts/visual-snapshot.mjs
README.md / DESIGN.md / RELEASE_NOTES.md
~~~ 

### 移动/删除

~~~ 
EXECUTION_PLAN_*.md → docs/plans/archive/（12 份）
部分静态守卫 → tests/static/（约 30 个）
约 60 个纯 AI 模块 → src/renderer/src/ai-core/（git mv + re-export）
空的 domains/importCenter/ 目录 → 删除
~~~ 

---

## 11. 治理、节奏与变更控制

### 11.1 分支与提交

- 主分支：master；特性分支：feature/2026q4-foundation。
- 每个任务一个分支或一组小提交：feat/t1-a2-static、refactor/t2-b1-session-runtime。
- 提交前缀：feat/test/refactor/docs/chore；一个提交只做一件事。
- 不混合“重构 + 数据迁移 + 功能”；数据迁移单独分支、单独 PR。

### 11.2 节奏

- 每日：跑 lint/typecheck/相关测试；不把红的留到第二天。
- 每周五：15 分钟演示（一个可用流程/一个门禁结果）；记录风险与下周计划。
- 每个 Tranche 末：M1/M2/M3 验收会；你签字后才进入下一阶段。
- 每两周：更新本计划的状态/剩余估算；偏差 >20% 要说明原因。

### 11.3 变更控制

- 新需求 → backlog；评估影响后再决定是否插入。
- 插入必须：更新计划、加估算、说明砍掉什么、你确认。
- 紧急 bug：可插入，但必须补测试；不当成“顺手重构”。
- 计划版本：v2 → v3，文末记录变更原因/日期。

### 11.4 自检清单（每个 PR）

- [ ] 行为变化是否在预期内？有测试证明吗？
- [ ] 是否新增了源码静态断言？为什么不能行为化？
- [ ] 是否改了数据形状/迁移？有备份/回滚吗？
- [ ] 是否影响首屏/性能？跑过 check:bundle/bench 吗？
- [ ] 是否更新了文档/ADR/README/CHANGELOG？
- [ ] 是否有 console.log/ts-ignore/eslint-disable 新增？
- [ ] 是否能在离线环境跑？

---

## 12. 验收矩阵

| 层级 | 门禁 | 何时跑 | 失败处理 |
|---|---|---|---|
| 静态 | lint、typecheck、strict ratchet、check-docs | 每次提交/CI | 阻断合并 |
| 单元 | 现有 5820 + 新增 | 每次提交/CI | 阻断合并 |
| 静态测试 | tests/static/ + 元测试 | 每次提交/CI | 阻断合并 |
| 组件 | 4 个核心面板 | CI | 阻断合并 |
| E2E | 8 条业务链路 | PR 核心 4 条；release 全量 | 阻断 release |
| 数据迁移 | 300/3000/10000 + 故障注入 | 数据相关 PR | 阻断 release |
| 视觉 | 30 页浅色 + 8 页核心深浅/宽屏 | release/nightly | 人工确认后更新基线 |
| 性能 | bench:ux 不退化 >10% | release | 调查后放行 |
| 打包 | verify:package + smoke | release | 阻断发布 |

**通用 DoD：**

- 代码合并；测试覆盖新增行为；文档更新；无新增 console/ts-ignore；
- 无用户可见行为变化（除批准项）；性能/包体不退化；
- 回滚路径明确；演示通过。

---

## 13. 风险、回滚与停线

| 风险 | 概率 | 影响 | 触发信号 | 缓解 |
|---|---|---|---|---|
| 数据迁移丢数据 | 中 | 高 | 条数/校验和不一致 | 备份、双读、一版回滚、故障注入、不通过不上线 |
| 重构改变行为 | 高 | 中 | E2E/组件测试失败，或人工发现差异 | 先测试、兼容门面、小提交、不混合改动 |
| E2E flaky | 中 | 中 | 连续 2 次失败/重试率高 | 固定时钟/数据、减动画、隔离、重试 1 次 |
| 范围膨胀 | 高 | 高 | 新需求插入、估算上升 | backlog、变更控制、砍单清单 |
| Windows CI 成本 | 中 | 低 | 分钟数/时长超预算 | PR 只跑核心 4 条；全量 nightly/release |
| 单人评审盲区 | 中 | 中 | 关键改动无人 review | ADR、自检清单、阶段演示、关键迁移外部 review |
| 文档再次漂移 | 中 | 低 | check-docs 红 | CI 校验、自动生成模块表 |
| 迁移性能退化 | 中 | 中 | 启动/保存变慢 | 只写脏集合、基准对比、回滚 |

**回滚策略：**

- 每个 Tranche 独立分支/提交序列；不混合“重构 + 数据迁移”。
- 兼容门面：旧 import 路径保留 re-export；视图不改。
- 存储 v2 用 feature flag（storageVersion）灰度；旧 blob 保留一个版本；双读。
- 迁移失败：停止写入、保留旧数据、提示用户导出；提供回滚脚本/入口。
- 任何阶段出现“无法解释的行为差异”，先回滚该任务，不带着问题前进。

**停线标准：**

- 数据迁移出现 1 条不一致；
- E2E 连续 2 次失败且原因不明；
- 测试套件时长翻倍；
- 首屏 bundle 退化 >5%；
- 重构导致用户可见行为变化但未批准。

---

## 14. 排期、缓冲与砍单

### 14.1 排期

| 阶段 | 周 | 主要交付 | 里程碑 |
|---|---:|---|---|
| S0 | 0（3d） | 分支/基线/脚手架/文档骨架 | M0 |
| T1 | 1–2 | 测试分类、static 收敛、覆盖率棘轮、E2E 脚手架 | — |
| T1 | 3–4 | 3 条 E2E、AiChatPanel 测试、设置页折叠 | — |
| T1 | 5–6 | 5 篇手册、docs/ADR/归档、视觉 manifest、check-docs、CHANGELOG | — |
| T1 | 7–8 | 稳定化、演示、M1 | **M1** |
| T2 | 9–10 | 剩余 5 条 E2E、3 个组件测试、Windows CI、视觉扩展 | — |
| T2 | 11–13 | chatSession 状态/持久化/闲聊/写入拆分 | — |
| T2 | 14–16 | sendMessage 管线、appStore 持久化层 | — |
| T2 | 17–18 | 稳定化、M2 | **M2** |
| T3 | 19–21 | appStore slice、AI core、TS 核心 | — |
| T3 | 22–25 | studentId 迁移/写入约束/体检 | — |
| T3 | 26–30 | 按集合存储、大样本、T3 稳定化 | **M3** |
| G1 | 31 | 记录级/SQLite/LAN sync 决策 | **G1** |

> 31 周是含 15% 缓冲的基准；按 **28–34 周**理解（并行度/兼职/风险）。T1 约 8–10 周，可单独批准。

### 14.2 砍单顺序（时间不够时，从上往下砍）

1. 视觉页面从 30 页减到 8 页；
2. 手册从 15 篇减到 8 篇；
3. strict 从 150 减到 100；
4. 组件测试从 4 个减到 2 个；
5. E2E 从 8 条减到 6 条（保留备份恢复、AI 写确认、导入）；
6. Windows CI 改为 nightly，不跑 PR。

**不能砍**：数据迁移测试、备份恢复 E2E、static 元测试、回滚预案、check-docs。

---

## 15. 成功指标

| 维度 | 指标 | 目标 |
|---|---|---|
| 测试 | 8 条 E2E 稳定率 | ≥98%，连续 10 次无 flake |
| 测试 | 单元套件时长 | ≤30 秒 |
| 测试 | 静态守卫数量 | ≤30 |
| 覆盖率 | 全局行/分支 | 不下降；核心目录 ≥85% |
| 重构 | chatSession.js / appStore.js | ≤300 / ≤250 行 |
| 边界 | ai-core 越界 import | 0 |
| 数据 | 新记录 studentId | 100% |
| 数据 | 迁移 300/3000/10000 | 0 丢失 |
| 性能 | 启动/保存 | 不退化 >10% |
| 性能 | 按集合写入 | 只写脏集合（可证明） |
| 文档 | check-docs | 绿 |
| 文档 | 根目录计划文件 | 0 |
| 文档 | README 模块数 | 与 registry 一致 |
| 体验 | 设置常用任务 | ≤3 次点击 |
| 体验 | 手册死链 | 0 |
| 发布 | verify:package/smoke | 绿 |

---

## 16. 开放问题

| 编号 | 问题 | 影响 | 建议/默认 |
|---|---|---|---|
| O1 | 按集合 blob 是否足够，还是直接记录级 IDB？ | 数据层复杂度 | 先按集合；>1 万条或同步时再记录级 |
| O2 | LAN sync 与移动端，哪个优先？ | 专业版方向 | 先做增量包，再看真实需求 |
| O3 | SQLite 能否接受原生依赖/签名成本？ | 打包/签名 | 若不能，长期停在 IDB |
| O4 | 手册 15 篇谁写/谁审？ | 进度 | 我起草，你终审；先 5 篇 |
| O5 | Windows CI 预算？ | PR 速度 | PR 核心 4 条，nightly 全量 |
| O6 | 代码签名/静态加密何时做？ | 商业化 | 另立 P0，与本计划并行评估 |
| O7 | 真实问法采集的授权/脱敏？ | 第 1 项 | 本地存储 + 用户导出 + 脱敏 |
| O8 | 哪些页面先进视觉基线？ | 维护成本 | 8 个核心页 + 30 个浅色 |
| O9 | 什么算“用户可见行为变化”？ | 重构验收 | 任何 DOM/文案/流程变化；设置/帮助除外 |
| O10 | 版本号怎么排？ | 发布 | 不绑定版本；Tranche 出内部候选 |

---

## 17. 第 1 项「语义检索」决策备忘

| 选项 | 内容 | 成本 | 风险 | 建议 |
|---|---|---|---|---|
| A | 改名 + BM25/同义词 | 3–5 天 | 低；不增加模型 | **先做**，避免继续过度承诺 |
| B | 本地 embedding + BM25 混合检索 | 2–4 周 + 评测集 2–3 周 | 中；模型/索引/评测复杂度 | 等真实问法评测集后再决定 |
| C | 保持现状 | 0 | 高；用户可验证“不是语义” | 不建议 |

**建议**：T1 第 1 周先做 A，把“语义检索”从对外文案和 featureFlags 里去掉；B 作为独立项目，在真实问法库达到 100 条后再评估。若你决定做 B，我另出 3–4 周计划，不混入本计划。

---

## 18. 确认清单与 Phase 0

### 18.1 确认清单

- [ ] D2 新增 @playwright/test、fake-indexeddb、vue-tsc
- [ ] D3 测试目录只移动 static，不一次性移动 391 个文件
- [ ] D4 新建 ai-core/ 并用 ESLint 边界
- [ ] D5 本周期做 studentId + 按集合 IDB；SQLite 只做决策备忘
- [ ] D6 LAN sync 在 M3 后 gate，不在本周期实施
- [ ] D7 增加 Windows E2E job
- [ ] D8 把 12 份计划移入 docs/plans/archive/
- [ ] D9 每个 Tranche 独立验收；重构不改用户可见功能
- [ ] D10 你负责设置页/手册文案终审
- [ ] D1 语义检索：A（先改名）/ B（混合检索）/ C（暂缓）——另行决定

### 18.2 批准记录

| 决策 | 选择 | 日期 | 备注 |
|---|---|---|---|
| D1 |  |  |  |
| D2 |  |  |  |
| D3 |  |  |  |
| D4 |  |  |  |
| D5 |  |  |  |
| D6 |  |  |  |
| D7 |  |  |  |
| D8 |  |  |  |
| D9 |  |  |  |
| D10 |  |  |  |

### 18.3 Phase 0（约 3 天，不改产品代码）

1. 建分支 feature/2026q4-foundation；记录基线（当前 407 文件/5820 用例全绿）。
2. 新增 tests/static、tests/e2e、tests/unit、tests/components 的 README 与空目录。
3. 增加 scripts/coverage-ratchet.mjs、scripts/check-docs.mjs 的骨架（可先不启用）。
4. 新增 docs/README.md、docs/adr/、docs/plans/、CHANGELOG.md 骨架。
5. 安装 devDeps（Playwright/fake-indexeddb/vue-tsc），更新 lockfile。
6. 跑 lint/typecheck/test/build/check:bundle，记录结果到执行记录。
7. 提交 chore: plan + test scaffolding；演示 Phase 0。

---

> 本文件是计划，不是开工记录。确认前不会修改源码、测试或配置。  
> 变更记录：v1 2026-10-21 初版；v2 2026-10-21 补充基线、质量属性、冲刺、任务卡、E2E、迁移规格、重构映射、治理、指标、砍单、开放问题、批准记录。