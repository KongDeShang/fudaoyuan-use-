# 验证可信度与结构清理优化计划（V/T/C/S/F 系列）

- 状态：**执行中（V 批开工；决策 D-1~D-4 已于 2026-11-03 确认）**
- 计划版本：v1.1
- 日期：2026-11-03
- 当前基线：`master` @ `8e0b1813`（6.0.0 已发布；工作区另有 `launch/` 未提交落地页工作，与本计划无交集、不触碰）
- 上游依据：
  - `AGENTS.md`（§0.8：本计划获批前不改业务代码；§11：每批完成定义）
  - `docs/audits/2026-11-02-full-project-audit.md`（上一轮全项目审计）
  - 2026-11-03 独立复核（本文 §0.2 新增实证，前次审计未覆盖）
- 关联计划：
  - [2026Q4 · 5.x 稳定发布与后续推进计划](2026Q4-5.x-continuation-plan.md)（本文不另立路线，只补它的盲区，任务映射见 §7）
  - [2026Q4-lan-sync-v2-optimization-plan.md](2026Q4-lan-sync-v2-optimization-plan.md)（F-1/F-2 的同步侧上下文）

## 0. 背景与依据

### 0.1 一句话诊断

工程底座（安全、数据契约、双产品边界、发布链路）已达交付水位；短板集中在**验证的可信度**——几道"看起来在拦"的门禁，实际覆盖面比宣称的小。本计划的目标是把这些门禁从"自证"变成"不可绕过的证据链"，再按优先级清理结构债与补能力。

### 0.2 新增实证（2026-11-03 只读复核，均有实测输出）

| 编号 | 发现 | 证据 |
|---|---|---|
| E-1 | **覆盖率门禁完全不覆盖主进程**：`coverage/coverage-summary.json` 里 406 个文件全部位于 `src/renderer`，`src/main`（22,288 行）与 `src/preload` 计入为 **0**。原因：`vite.config.mjs:109` 的 `include: ['src/**/*.js', '../main/**/*.js', ...]` 在 vitest root=`src/renderer` 下 `../main` 相对模式未被解析。实测复现：单独跑 `syncProtocol+license+syncStore`（60 用例全过）并指定临时报告目录，仍为 `0/59476`、main 条目 0 | `vite.config.mjs:104-112`；`coverage/coverage-summary.json`（2026-10-30 生成） |
| E-2 | **163 个 `.vue` 组件零类型检查**：`tsconfig.json` `checkJs:false` 且 include 只列 `.js`；`vue-tsc` 在 devDependencies 但无任何脚本调用。根因已记录：`vue-tsc@3.3.13` 与 `typescript@7.0.2` 不兼容（G-1，`ERR_PACKAGE_PATH_NOT_EXPORTED`） | `tsconfig.json`；`2026-11-02-cadre-usage-fixes-plan.md` 第二轮记录 |
| E-3 | **CI 一半门禁不拦人**：`ci.yml` 中 6 个步骤 `continue-on-error: true`（coverage:ratchet / bench:data / bench:ux / ai:eval / E2E PR / E2E 全量）。绿灯实际只证明 lint+tsc+静态守卫+单测+双端构建 | `.github/workflows/ci.yml` |
| E-4 | **签名仍是自签测试证书**：三个 builder yml 无签名配置；`sign-windows.ps1` 默认口令 `ew-test-cert` 写死、离线不盖时间戳 | `scripts/sign-windows.ps1:18`；`electron-builder*.yml` |
| E-5 | 前次审计 P1 项未闭环：3 个零引用组件（`CadreConflictResolver.vue` 62 行 / `CadreHandoffCenter.vue` 87 行 / `SettingsDetailsPanel.vue` 131 行）、空目录 `domains/importCenter/`、`docs/plans/active/` 26 份计划未收敛、39 视图中 14 个未接 `PageHeader` | `grep -rl` 引用计数 = 0；`ls docs/plans/active` |
| E-6 | 性能不是瓶颈（划边界用，防止无谓优化）：十万级实测 full save P50 82ms / dirty 70ms / load 79ms / 堆 252MB；查询路径全部亚毫秒；AI 首字 8B 档 0.19s、4B 档 1.67s（CPU 现实档） | `tests/benchmarks/storage-100k.json`；ADR-0012；`docs/ai-model-full8b-v2.7.1.md`、`ai-model-full4b-v2.7.1.md` |

### 0.3 性能结论（约束后续所有批次）

- **不动存储层**。ADR-0012 已按"十万级实测无拐点"接受 IndexedDB v2，复审条件（P95>2s 等）未触发。任何批次不得以"性能"为由启动 SQLite/记录级 store。
- 渲染层已有虚拟列表、增量列表、alertContext 缓存；运行时优化只保留 AI 首响一项（F-6），因为它直接决定 AI 功能"可用感"。

## 1. 目标与非目标

### 目标

1. 修好四道带盲区的门禁：覆盖率口径、Vue 类型检查、CI 分级、签名信任链。
2. 清理结构债：死代码、计划文档多真相、骨架覆盖不均、巨文件。
3. 补齐班委端同步的"敢用"体验（真机签字、冲突 diff、落后明细）。
4. 全程不改业务语义；每批按 AGENTS §11 留测试证据。

### 非目标（明确不做）

- 不迁移 SQLite / 记录级 store（ADR-0012 复审条件未触发）。
- 不引入 embedding / 向量检索（ADR-0016 已冻结；先做 BM25 调参，见 F-7）。
- 不在本计划内做 OS-5 本地重排、跨集合 SQL 查询。
- 不复制任何业务页面/组件；所有改动遵守双产品边界（§2 各批注明影响面）。

## 2. 批次定义

> 每批的验收统一走 AGENTS §11：定向测试 → `npm run verify` → `npm run smoke`（涉 UI 时视觉检查）→ 涉同步/导入/AI 时对应 E2E → 两端回归 → 更新计划与变更说明 → 提交推送。下文只写各批的**定向验收**与特殊项。

### 批次 V · 验证可信度（本周期执行，最高优先）

#### V-1 覆盖率口径修复 + 诚实基线

- **改动点**：
  1. `vite.config.mjs` coverage.include 改绝对路径：`resolve(projectRoot,'src/renderer/src/**/*.js')`、`resolve(projectRoot,'src/main/**/*.js')`、`resolve(projectRoot,'src/preload/**/*.js')`；`exclude` 保留 `src/utils/demo.js` 的等价绝对路径写法。
  2. 跑 `npm run test:coverage`，**验证报告内 `src/main` 文件数 > 0**（预期总行数从 59,256 升至约 81,000）。
  3. `scripts/coverage-ratchet.mjs` 加结构性断言：报告中 main/preload 条目数为 0 时直接失败（防口径再次静默失效）。
  4. `npm run coverage:ratchet -- --update` 一次性重设基线，**预期总覆盖率从 92.67% 降到约 70%**，在本文执行记录里如实写下前后数字；棘轮从诚实数字开始只增不减。
- **复用**：现有 ratchet 机制原样复用，只换口径与基线。
- **影响两端**：否（纯工程配置）。主进程测试 95 个文件已存在，无需补测即可计入。
- **回滚**：还原 `vite.config.mjs` 与 `tests/benchmarks/coverage.json` 即回到旧口径，无数据影响。
- **定向验收**：新增静态测试断言 coverage-summary 含 `src/main/` 条目；`coverage:ratchet` 在人为下调 0.6pt 时能红。

#### V-2 CI 门禁分级

- **改动点**：`ci.yml` 将 4 个可硬步骤（coverage:ratchet / bench:data / bench:ux / ai:eval）改为分级——PR 保持软；`push: master` 与 `tag: v*` 去掉 `continue-on-error`。E2E 两步**保持软**（DSH 沙箱起不了 Electron，是环境约束不是意愿问题），但补一条 tag 触发的 `check-release-assets` 硬步骤核对 E2E/视觉台账已回填。runner 争用问题用串行锁解决：verify job 与 windows-e2e job 之间加 `concurrency: ci-verify`（GitHub 原生并发组），避免同机争抢导致基准误红。
- **影响两端**：否。
- **回滚**：还原 yml。
- **定向验收**：打一个测试 tag（或 workflow_dispatch 模拟）确认硬步骤真的能红（人为改基线触发一次）。

#### V-3 TypeScript 钉回 5.9 + vue-tsc 接入 + 组件棘轮

- **改动点**：
  1. `typescript` 从 `^7.0.2` 降到 `~5.9.x`（解决 G-1 工具链阻塞；`vue-tsc@3.3.13` 支持 TS≥5.0）。
  2. 复跑 `npm run typecheck && npm run typecheck:strict`，确认 422 个 strict 文件零回退。
  3. 新增脚本 `typecheck:vue`（`vue-tsc --noEmit -p tsconfig.vue.json`，新配置只 include `.vue`，`strict:false`、`checkJs` 对 SFC 的默认行为）。
  4. **复用 `strict-ratchet.mjs` 范式**扩展出 vue 棘轮：`scripts/strict-vue-files.json` 清单，零错误的 .vue 只增不减；首跑 `--update` 建基线，预期首批约 60–90 个组件入列。
  5. `verify` 串与 CI 均接入 `typecheck:vue` + vue 棘轮。
- **影响两端**：否（类型层）。但 TS 降级影响全体开发流，需在一次提交内完成并全量 `verify`。
- **回滚**：`package.json` 恢复 `typescript@^7.0.2`、删除 vue 配置与清单。
- **定向验收**：`typecheck:strict` 零回退；vue 棘轮在人为给一个入列组件引入类型错误时能红；`ai:eval` 等依赖 vite-node 的脚本在 TS5.9 下正常。

#### V-4 vitest retry 观测

- **改动点**：vitest `retry:1` 保留，但新增 reporter 钩子（或 `onTestRunEnd` 脚本）把"靠重试才过"的用例名写入 `tests/report/flaky.txt`；`check-release-assets` 校验该文件为空才放行发布。
- **影响两端**：否。
- **定向验收**：人为注入一个首次失败二次通过的用例，验证被记录且发布门禁能拦。

### 批次 T · 分发信任链（**整体 defer，2026-11-03 用户决策 D-2**）

#### T-1 正式代码签名（对应既有 R-CERT / G-6 的签名部分）—— **defer**

- **决策**：项目处于自开发内测阶段，暂不采购证书。自签测试证书继续作为发布过渡（现状保持，含 `sign-windows.ps1` 现有口令约定）。
- **重开条件**（满足任一即重启本项）：
  1. 对外公开分发给陌生用户（SmartScreen 成为实际获客障碍）；
  2. 内测成员报告更新包被安全软件拦截且无法绕过；
  3. 启动商业化收费。
- **重开时执行内容**（保留备忘）：
  1. `electron-builder.yml` 增加 `win.certificateFile/certificatePassword`（密码走 CI secret `WIN_SIGNING_PASSWORD`，本地走环境变量）与时间戳服务器。
  2. `scripts/sign-windows.ps1` 删除默认口令与测试证书路径，改读环境变量；测试自签流程保留为 `make:test-cert` 开发用，不再进发布路径。
  3. `scripts/verify-package.mjs` 增加签名校验：`Get-AuthenticodeSignature` Status=Valid + 时间戳存在 + Subject 与 `product-editions.json` 一致。
  4. 干净机（无历史信任）验证 SmartScreen 通过，留档 `docs/audits/`。
- **兼容性/回滚**（重开时适用）：签名只影响新产物；`latest*.yml` 的 sha512 由 electron-builder 重算，客户端差分更新校验哈希，不因换证书失效。回滚 = 切回自签脚本重建三包。

### 批次 C · 结构清理（V 完成后串行执行）

#### C-1 死代码删除 + 引用守卫

- 删除 `SettingsDetailsPanel.vue`（131 行）、`CadreConflictResolver.vue`（62 行）、`CadreHandoffCenter.vue`（87 行，D-1 已确认删除）与空目录 `domains/importCenter/`。
- 同步更新 `docs/architecture/dual-product-boundaries.md` §2.3 的文件清单与变更记录。
- 新增静态守卫 `tests/static/componentReferenced.test.js`：`components/`、`apps/cadre/` 下每个 .vue 必须被引用，未引用者进豁免清单（复用 legacy-allowlist 范式，只减不增）。
- 影响：无（删除前已验证 0 引用）；守卫对两端同时生效。

#### C-2 计划文档收口（执行既有 §3.5，不是新决策）

- `docs/plans/active/README.md` 顶部声明：当前唯一执行主线 = `2026Q4-5.x-continuation-plan.md` + 本计划；其余 24 份按状态迁移——已完成的移 `archive/`，纯草稿移 `archive/drafts/`，被取代的加 `superseded-by:` 头。
- `post-m3-execution-log.md` 移入 archive。
- 定向验收：`npm run check:docs` 通过；active 目录收敛到 ≤3 份。

#### C-3 页面骨架收敛

- 14 个未接 `PageHeader` 的视图迁移（优先 4 个标准管理页：`Tasks`/`Logs`/`Policy`/`Feeds`；其余 10 个按页面性质判断是否豁免并入清单）；`Attendance.vue:22`、`Alumni.vue:14/18` 等写死宽度改 `min-width+flex`。
- 新增静态守卫：新增视图必须接 `PageHeader`（豁免清单制）。
- 影响两端：共享页面，双端回归 + 视觉基线更新（`visual:update` 需走基线评审，防止"更新基线掩盖回归"）。

#### C-4 巨文件三连拆（只拆三个，其余不动）

| 文件 | 现状 | 拆法 |
|---|---|---|
| `utils/demo.js` | 2233 行 | 按业务模块拆纯生成函数到 `utils/demo/`（students/scores/attendance/...），入口重组装；覆盖率 exclude 同步改为目录级 |
| `apps/cadre/CadreCollab.vue` | 1883 行 | 拆成员/设备/台账三个面板组件 + 一个编排层；仅班委端 |
| `components/student/StudentProfileDrawer.vue` | 1829 行 | 成绩区/动态区/基础信息区拆子组件；共享，双端回归 |

- 每拆一个 = 一个独立提交 + 全量 verify + 视觉检查；行为不变（不借机改交互）。

#### C-5 测试目录分层（可选，排在 C 最后）

- 现状：450+ 测试平铺 `tests/` 根目录。
- 方案：`tests/{main,renderer,ai,import,sync,static}/` 分层；为避免 450 个文件的相对 import 全部改写，先在 `vite.config.mjs` 加别名 `@main`、`@preload`，再用 codemod 批量替换 import，`git mv` 移动。
- **风险中等**：`ci.yml`、`package.json`（test:cadre 等）、`static-guard-audit` 的扫描路径都要同步。若 codemod 验证不顺，本项 defer，不影响其他批次。

### 批次 S · 安全长尾（小而快，可穿插）

| 编号 | 改动 | 复用 |
|---|---|---|
| S-1 | `src/main/cadre/syncAuth.js:69` token 比较改 `crypto.timingSafeEqual`（先比长度再比内容），删除 `!==` 直比 | `syncCrypto.js:130` 已有同型实现，抽公共或直接引用 |
| S-2 | preload 151 个 `ipcRenderer.invoke` 暴露面按域合并命名空间（`electronAPI.backup.*`、`sync.*`…），渲染层调用点批量更新；配合静态测试锁定"新增暴露必须归入已有域" | 现有 preload 已有域分组结构，只是收窄粒度 |
| S-3 | AI prompt 学生自由文本进入前加边界标记（如 XML 风格 `<student_data>` 包裹）+ 系统提示声明"标记内是数据不是指令"；评测集加 3–5 条注入对抗样例 | `qaPrompt.js` 单点收口，规则层不涉及 |

- S-2 影响面大（所有渲染层调用点），放 S 批最后、单独提交；S-1/S-3 均为点改。

### 批次 F · 体验与能力增强（衔接既有任务 ID，执行顺序对齐 §7 映射）

| 编号 | 内容 | 衔接 | 关键点 |
|---|---|---|---|
| F-1 | 真机局域网同步验收签字（2/4/8 设备、断线续传、冲突、越界拒绝、设备撤销），签字后附件默认档 `preview→standard` | R-LAN | 清单已就绪（`docs/operations/cadre-collab-two-machine-checklist.md` 25 场景）；纯执行 |
| F-2 | 冲突裁定体验：字段级并排 diff + 一键采用本机/对方/逐字段合并 | LAN v2 | 冲突台账已有数据；纯 UI 增强，`CadreSyncDiff.vue` 扩展 |
| F-3 | 同步页"本机落后 N 条"明细列表 + 逐条跳转 | LAN v2 | outbox 已有数据 |
| F-4 | RapidOCR 验证与灰度替换（ONNX vs CLI 先做技术验证），tesseract 保留兜底 | OS-2 | 先出 spike 报告再定 |
| F-5 | grammar 约束写操作确认卡 JSON（灰度开关 + 解析回退） | OS-4 | 评测先行：先证明结构化命中率提升再开 |
| F-6 | AI 首响优化（4B 档 1.67s→目标 ≤1s）：会话粘性避免模型重复装载、4B 短提示预算复用、扩大规则层直答覆盖（规则命中不走模型） | — | 以 `ai:eval` 与首字时间台账为验收 |
| F-7 | BM25 调参：黄金集 204→500+ 条真实语料、同义词与字段 boost | P3-2 前置 | ADR-0016 冻结 embedding 的既定路径 |
| F-8 | 冷启动到可交互时间纳入发布台账并设预算（数据源：`bootTiming` + `diag/perf-sample`） | — | 复用现有采样，只补台账位 |

## 3. 总执行顺序

```text
V-1 → V-2 → V-3 → V-4        （验证可信度，本周期内完成）
T     （整体 defer：D-2 决策，重开条件见批次 T）
C-1 → C-2 → C-3 → C-4 → (C-5 可选/可 defer)
S-1 → S-3 → S-2               （穿插在 C 批之间做，S-2 最后）
F-1 → F-2 → F-3 → F-6 → F-8   （班委同步闭环优先）
F-4 / F-5 / F-7               （各自带 spike/评测前置，按结果决定是否继续）
```

- V 内部串行；C 与 S 可穿插；F-1 起为产品线，与 C/S 无耦合。
- 涉及共享核心（C-3/C-4、S-2）的批次必须整批一次提交，不允许半途状态过夜。

## 4. 检查点

| 检查点 | 位置 | 必须满足 |
|---|---|---|
| CP-V | V 批完成后 | 覆盖率报告含主进程且棘轮从诚实基线锁起；CI 在 master/tag 上门禁全硬；vue-tsc 棘轮建立；`typecheck:strict` 零回退 |
| CP-T | T-1 完成后 | 三包重签、干净机 SmartScreen 通过、双端安装+自动更新演练留档 |
| CP-C | C 批完成后 | 引用守卫与骨架守卫上线；active 计划 ≤3 份；三个巨文件拆分后全量 verify+E2E+视觉全绿 |
| CP-F1 | F-1~F-3 完成后 | 25 场景签字归档；附件默认档切 standard；同步 UI 有测试与视觉基线 |

## 5. 风险与应对

| 风险 | 概率 | 应对 |
|---|---|---|
| 覆盖率基线重设后真实数字过低（<65%）冲击信心 | 中 | 在执行记录里明确"口径变化≠质量下降"；主进程 95 个测试文件已存在，数字主要反映的是未测分支而非未写测试 |
| TS 降级引发依赖连锁（vitest/eslint 对 TS7 的隐性依赖） | 低 | 降级前在分支跑全量 verify + ai:eval；出问题即回滚（V-3 独立提交） |
| CI 硬化后 runner 争用导致基准误红 | 中 | `concurrency` 串行锁；基准失败信息附机器负载快照（diag 已有）便于甄别 |
| 签名证书采购周期不可控 | 高 | T-1 全程与 V/C/S 并行等待，不阻塞其他批次；自签继续过渡 |
| C-5 测试迁移 codemod 失败 | 中 | 整项 defer，无前置依赖 |
| 拆分巨文件引入行为回归 | 中 | 一文件一提交；行为不变的验收 = E2E+视觉基线不更新（除非布局刻意变化走评审） |

## 6. 决策记录（2026-11-03 用户已确认）

- **D-1 ✅ 删除**：`CadreHandoffCenter.vue` 本周期删除（git 历史可找回）；"接收下发"能力待 F-1 真机验收后再评估需求真实性。
- **D-2 ✅ 暂缓**：内测阶段不采购签名证书，批次 T 整体 defer（重开条件见 §2 批次 T）。
- **D-3 ✅ 分列口径**：对外公示覆盖率改为"主进程 / 渲染层分列"，不再引用单一数字。
- **D-4 ✅ 二分豁免**：标准管理页必须接 `PageHeader`；全屏沉浸页（Ai/Docs/Home 等）豁免，清单入守卫。

## 7. 与既有任务的关系（防重复执行）

| 本计划 | 既有 ID | 关系 |
|---|---|---|
| T-1 | R-CERT、G-6（publisherName 部分） | 执行 R-CERT；G-6 的 feed/publisherName 随 T-1 一并收口，完成后在 continuation plan §3 标 ✅ |
| C-2 | continuation plan §3.5 | 执行其既定决策，非新决策 |
| F-1 | R-LAN | 执行 |
| F-4 / F-5 | OS-2 / OS-4 | 执行，带 spike 前置 |
| F-7 | P3-2 前置调参 | 执行；embedding 本身维持 ADR-0016 冻结 |
| V-3 | G-1（工具链受阻） | 解除阻塞并完成 |
| V-1/V-2/V-4、C-1/C-3/C-4/C-5、S-1/S-2/S-3、F-2/F-3/F-6/F-8 | 无既有 ID | 新增（2026-11-03 复核产出） |

## 8. 完成定义（对齐 AGENTS §11）

每批提交前：定向测试 + `npm run verify` + `npm run smoke`（含 UI 改动时视觉检查与 `visual:update` 走评审）+ 涉同步/导入/AI 时对应 E2E + 两端产品回归 + 本文件执行记录回填 + CHANGELOG。**没有测试证据不得声称完成；V-1 的覆盖率数字与 V-3 的入列组件数必须原文记录。**

## 9. 执行记录

### 2026-11-03 · V 批（验证可信度）与 C-1 / S-1

- **V-1 ✅**：`vite.config.mjs` coverage 改 `allowExternal: true` + 仓库根绝对路径 glob（正斜杠）；实测根因是 @vitest/coverage-v8 默认丢弃 vite root（src/renderer）之外的**一切**文件，此前任何 include 写法都不可能生效。修复后全量报告 **86 个 `src/main` 文件入账**，总行数 59,256 → **78,887**；诚实基线 **lines 89.9 / statements 89.97 / functions 81.68 / branches 77.94**（原 92.67 / 92.73 / 84 / 81.05，口径只统计渲染层）。`coverage-ratchet.mjs` 加结构断言（main 条目 0 即失败，--update 前校验）。preload 不进覆盖率（需要 Electron contextBridge，由 tests/static/preload.test.js 沙箱守卫），口径已注释说明。
- **V-2 ✅**：ci.yml 加 workflow 级 `concurrency`（单 runner 串行）；覆盖率棘轮 / bench:data / bench:ux / ai:eval 改为「PR 软、master/tag 必红」（`continue-on-error: ${{ github.event_name == 'pull_request' }}`）；E2E 维持软并更新注释说明本机 48/48 是硬门禁。
- **V-3 ✅**：`typescript` 7.0.2 → **~5.9.0**（G-1 工具链阻塞解除）；修复 TS5.9 下 4 个存量类型错误（feedback/photoStore/useViewState/workspaceContext 的 JSDoc 标注收紧）+ ModelSession strict 错误（`this.tier || {}` 收窄为 `{}`，显式断言恢复）。新增 `tsconfig.vue.json` + `scripts/strict-vue-ratchet.mjs`（复用 strict-ratchet 范式），**163/163 个 .vue 在 strict 下全部零错误**，首跑即全量入列（存量 0，比预估好得多）；`typecheck:vue` 接入 verify 串与 CI。
- **V-4 ✅**：`scripts/vitest-retry-observer.mjs`（vitest 3.x 类导出 reporter，经 `TestModule.moduleId + children` 遍历、`node.diagnostic().retryCount` 取计数）→ `tests/report/flaky-retries.txt`；`scripts/check-flaky-retries.mjs` 挂入 `check:release`。定向验收：临时"首败次成"用例被记录为 `retry x1` 且门禁 exit=1（能拦）；干净运行通过。备注：reporter 结构需 `moduleId`/`children` 而非文档直觉的 `name`/`tasks`，已注释在脚本内。
- **C-1 ✅**：删除 `CadreConflictResolver.vue`(62) / `CadreHandoffCenter.vue`(87) / `SettingsDetailsPanel.vue`(131)（D-1 决策）与空目录 `domains/importCenter/`；新增 `tests/static/componentReferenced.test.js` 引用守卫（121/121 组件全被引用，豁免清单为空）。
- **S-1 ✅**：`syncAuth.authorize` token 比较改 `crypto.timingSafeEqual`（长度先短路），syncAuth 测试 5/5 通过。
- **批次 T**：整体 defer（D-2），重开条件见 §2 批次 T。
- **待办**：smoke 双端、CHANGELOG 工程条目、分批提交推送。
