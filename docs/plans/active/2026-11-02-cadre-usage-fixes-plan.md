# 班委端使用问题 + 全项目审查整改计划（2026-11-02 · 待确认 · 未动工）

- 状态：**待确认 · 未动工**（确认后按 §9 顺序开工）
- 基线：v5.5.0，`master`（计划写入时 HEAD `2a1347bd`）
- 来源：① 用户真机使用反馈 6 条；② 本轮四路只读深度审查（架构/UX/安全/性能门禁，709 个源文件）
- 约束：每条独立提交；定向测试 + `npm run verify` + 班委端 E2E；双端回归；不引入新 token/组件体系；**死代码暂不动**（用户指示）

---

# 第一部分：用户真机反馈（A–F）

## A. 班级职务可修改（已复现「能改但不立刻反映」）

**实测**：设置→个人资料→「编辑」→「班级职务」下拉可用；选完**刷新后保留**（持久化正常）。问题两层：①入口藏在折叠里，无人提示；②改完当刻页头/侧栏身份不变（重启才变）——这是"只有恢复出厂才能改"的体感来源。

**修法**
1. `apps/cadre/cadreWorkspace.js` `setProfile` 后身份摘要改为实时取自 `workspace.profile`（去掉启动快照缓存），页头/侧栏同源。
2. 改完 `ElMessage.success('身份已更新')`；写操作日志（模块「我的身份」，字段前后值）。
3. 设置「个人资料」把「班级」+「班级职务」做成**始终可见**的只读+编辑行；顶栏身份菜单加「修改身份」直达。
4. 测试：改职务→页头即时更新、刷新保留、日志 +1。

**涉及**：`apps/cadre/cadreWorkspace.js`、`components/settings/SettingsProfilePane.vue`、`components/layout/AppHeader.vue`/`AppSidebar.vue`、`utils/workspaceContext.js`。**S**

## B. 删除班委端「毕业生就业」（已确认）

班委侧栏有「就业与资料 → 毕业生就业」；`domains/graduate/domain.js` 未声明 `editions`，而 `domains/alumni/domain.js:21` 已是 `editions: ['counselor']`。

**修法**：`graduate/domain.js` 加 `editions: ['counselor']`；域可见性守卫断言班委菜单/路由不含 graduate；班委深链 `/graduate` 重定向首页并提示。**S**

## C. 学业预警可以新增（已复现：保存被静默拦下）

**实测**：弹窗能开（学生/学期/学分/类型/课程/日期/原因/措施/状态/备注）；按默认点「保存」→ 弹窗不关、无 toast、列表无记录。

**修法**
1. 校验失败：错误摘要（`role="alert"`）+ 首错标红 + 聚焦（复用 `EditorModal` E-3 能力）。
2. 班委端「学生」改本班可搜索选择；「学期」默认当前学期——默认即满足必填。
3. 保存成功 toast + 列表定位/高亮新记录。
4. E2E：建班→新增预警→保存→列表出现。**S–M**

## D. 科创竞赛：班委端直出单班、去掉「已筛选」标识（口径待确认）

**实测**：工具栏只有「赛事/获奖/成果 + 导入/导出/模板/新增」，**无**按班级/班级筛选。界面上的"筛选标识"只有：钻进分组后的 `ActiveFilterTag`「学期：…」(`Comp.vue:120`)、「缺材料筛选」按钮(`:86/:174`)、学期下拉(`:79/:121`)。

**修法（按口径二选一落地）**：singleClass 下 ① 不渲染 `ActiveFilterTag`；②「缺材料筛选」改下拉选项或仅辅导员端显示；③ 保留学期下拉但默认当前学期、直出本班明细；④ 空态文案改"本班暂无记录"。**S**（待确认：你指哪个标识符）

## E. 新建评议点不动（已复现，根因定位）

**实测**：菜单能弹（评优/资助）；点击后 `.el-drawer` 在 DOM、`.rr-top` 已渲染，但 `visible=false`——抽屉开了却宽 0。

**根因**：`components/review/ReviewRoundsDrawer.vue:8` `size: 'min(760px, 94vw)'`；`el-drawer` 的 size 只吃 px/% → 解析失败 → 宽度 0。

**修法**：`size="760"` + 窄屏 CSS 断点；标题按模块显示「评优评议批次/资助评议批次」。**XS**

## F. 新建班级评议的 UI 与交互优化（新增）

**现状**：抽屉里一张长表单（标题/日期/学期/状态/小组成员/备注）→ 分隔线 → 评议材料 → 关联学生记录；入口是「新建评议」下拉二选一；状态区把标签和操作按钮混排；成员是行内输入；保存后停留在表单。

**问题**
- 一次性暴露 6 类字段，无分组层级；"组员/材料/关联记录"三段全靠分隔线；
- 入口多一次点击（下拉选模块），班委端还不清楚该选哪个；
- 小组成员手输姓名/角色（重复、易错），不联动 `org` 现任班委；
- 标题/日期无默认值，空表单劝退；
- 状态标签与「归档/解锁/重新打开」按钮混排，语义不清；
- 保存后无"下一步"引导（传材料/关联记录）；
- 抽屉宽度问题（E）叠加，体感是"点了没反应"。

**设计（保持现有 tokens/组件，不重做视觉系统）**
1. **入口**：页头主按钮拆成两个显式动作「新建评优评议」「新建资助评议」（或 split-button 主按钮=评优，下拉含资助）；去掉"先点开菜单才知道选什么"的一步。
2. **表单分区**（每组一个 `SectionTitle` 级别小标题，沿用现有 `.rr-form__head` 风格）：
   - 基本信息：标题（默认 `{学期} {模块}评议`）、评议日期（默认今天）、学期（默认当前学期）、备注；
   - 小组成员：表格化（姓名/角色/移除），「从现任班委带入」一键填充（读 `store.org` 未卸任记录），回车添加；
   - 评议材料：拖拽上传 + 材料清单（复用 `AttachmentPanel` compact）；
   - 关联学生记录：按模块筛选（评优/资助）+ 搜索学生 + 批量勾选关联（复用现有关联逻辑）。
3. **状态**：默认「草稿」；状态只读标签 + 右侧「归档/解锁/重新打开」主次分明的按钮（当前混排）。
4. **保存与校验**：标题、日期必填；保存 loading 防重复；失败出错误摘要并聚焦；成功后 toast「批次已创建」+ 自动滚到"材料/关联记录"并提示下一步。
5. **交互细节**：抽屉 760px（E）；Esc 关闭若有未保存内容先确认；Tab 顺序：标题→日期→学期→成员→材料→关联→保存；成员输入支持回车追加；材料支持拖拽；窄屏（1024）抽屉改全宽、分区折叠。
6. **班委端差异**：班级锁定显示为只读文本（不出现班级选择）；默认模块由入口决定（评优/资助），不再让用户二次选。
7. **验收**：1024/1366/1920 + 深浅色视觉快照；E2E：入口→填标题→加组员→保存→列表出现→再打开能编辑；键盘可达；空态/失败态各有明确出路。

**涉及**：`views/Reviews.vue`、`components/review/ReviewRoundsDrawer.vue`、`components/review/*`（如需拆分区子组件）。**M**

---

# 第二部分：深审 P0（数据/安全，建议先于体验项）

| # | 级别 | 问题 | 证据 | 修法 | 量 |
|---|---|---|---|---|---|
| P0-1 | 高 | `.ewclass` 导入 ≥2 名学生必整批失败（opId 全为 `:-1:`） | `utils/cadre/classPackageImport.js:69-72,80-81`；最小复现 `operation-id-conflict` | 用 `rows.entries()` 下标或以记录 id 生成 opId；补 ≥2 人用例 | S |
| P0-2 | 高 | 同步冲突不推进游标：冲突每轮重发、`conflicts` 无界增长 | `apps/cadre/cadreSyncCycle.js:57-71`、`syncStore.js:217-236` | 冲突按 `(collection,recordId,field,peerDeviceId)` 幂等 upsert + 隔离水位 | M |
| P0-3 | 高 | 宿舍 4 条写入绕过 mutation：不同步、不可撤销 | `views/Dorm.vue:360-362,464-473,544-547,563-564` | 子记录提顶层集合或 `updateRecord` patch；删除进回收站 | M |
| P0-4 | 高 | 「加密完整备份」只加密数据文件，附件/照片明文，manifest 标 encrypted | `main/backupArchive.js:163-188,174` | 逐条目加密；短期至少把 manifest/UI 说明改准确 | M |
| P0-5 | 高 | 自动备份明文 ZIP 可写渲染层指定目录 | `main/backupArchive.js:392-403`、`utils/backupFlow.js:486-497` | 复用 `backupIpc` 目录白名单；默认只写 userData/backups | S |
| P0-6 | 高 | 恢复口令错误/取消时明文暂存残留 | `utils/backupFlow.js:399-422`、`main/backupArchive.js:216-244` | 清理放入覆盖所有出口的 finally；启动清扫过期暂存 | S |
| P0-7 | 中 | 授权 deviceId 可删字段绕过；试用 endAt 由渲染层上传 | `main/license.js:237-250`、`licenseIpc.js:67-74`、`trial.js:72-84` | 新码强制 deviceId；endAt 主进程计算并封顶 | M |
| P0-8 | 中 | `print:pdf` 无 CSP 可联网隐藏窗口 | `main/printPdf.js:44-51` | 独立离线 session + CSP `default-src 'none'` | S |
| P0-9 | 中 | ZIP 解压无上限（压缩炸弹） | `main/zip.js:254-285`、`backupArchive.js:447-449` | `inflateRawSync` 加 `maxOutputLength` | XS |

---

# 第三部分：架构与工程门禁（P1）

| # | 问题 | 证据 | 修法 | 量 |
|---|---|---|---|---|
| G-1 | 164 个 `.vue` 无类型检查（vue-tsc 装了没用） | `tsconfig.json:8`、`package.json` | `typecheck` 接 `vue-tsc --noEmit`（先按文件白名单棘轮） | M |
| G-2 | strict 门禁近乎空转（11 错/2 文件，棘轮只查清单） | `tsconfig.strict.json:2`、`scripts/strict-ratchet.mjs:113-134` | 修 2 个脏文件后改零容忍；删「4000+」过期注释 | S |
| G-3 | CI 六处 `continue-on-error`；13 条班委用例永久 skip | `.github/workflows/ci.yml:60/65/70/75/114/126`、`tests/components/cadreSingleClass.test.js:43` | CI 增 `EDU_APP_EDITION=cadre vitest`；bench/coverage 改硬跑或 nightly | M |
| G-4 | verify 未含 smoke/static-policy/coverage | `package.json` verify 链 | 追加 `check:static-policy`、`smoke:cadre` | S |
| G-5 | 产品身份三份硬编码；备份文件名写死「辅导员工作平台」 | `features/productContext.js:23-25`、`ai-core/persona.ts:37-39`、`utils/backupFlow.js:147/161/218/358` | 统一从 `product-editions.json` 注入；备份名用 productName | S–M |
| G-6 | syncProtocol 的合并/裁定是死代码，生产另写一份 | `syncProtocol.js:82-99,112-116`、`cadreSync.js:186-206`、`syncStore.js:251` | 二选一：收编进协议核心，或删死导出并补真实路径测试 | M |
| G-7 | 边界门禁只扫 views/components，utils 失效 | `tests/static/dualProductBoundary.test.js:33-45`、`utils/workspaceContext.js:46-226` | 扫描扩到 `utils/` + `**/*.js`，allowlist 只留 adapter | S |
| G-8 | 班级包导入去重口径与 Excel 导入不一致（只按 id） | `classPackageImport.js:60,79-88` vs `importRows.js:133-148` | 复用 `signature()`（学号优先/同名认人） | S |
| G-9 | dataSheets 缺 14 个集合的模板/预览 | `utils/dataSheets.js`（15 集合）vs `appStore.js:30-35` | 至少补 leave/dorm/safety/party/org | M |
| G-10 | 域声明与 plan §2.8.4 不一致（policy/feeds 未排除，talks 反被排除） | `domains/*/domain.js` | 对齐计划或补文档理由 | S |
| G-11 | 文档漂移：AGENTS 仍写"维持两个安装包"、boundaries 缺 decisions 行 | `AGENTS.md:43`、`dual-product-boundaries.md:506` | 补变更行 | XS |

---

# 第四部分：UX 高杠杆项（P1，来自 UX 审查）

| # | 问题 | 证据 | 修法 | 量 |
|---|---|---|---|---|
| U-1 | 考勤首屏被两张 10×7 课表占满，异常记录在第三屏 | `Attendance.vue:89-240,243-280` | 课表收进 tabs/折叠，异常卡上移 | S |
| U-2 | 「撤销导入」批量删无二次确认、无条数 | `ImportCenter.vue:156-160`、`ImportDialog.vue:1109-1116` | `confirmDanger` + 条数 | XS |
| U-3 | 「清空操作日志」文案漏掉"撤销凭据" | `Logs.vue:486-495` vs `useCrud.js:217` | 补文案 + danger 样式 | XS |
| U-4 | 成绩前三名用危险红（与不及格同色） | `Scores.vue:1080` vs `:1047/:1081` | 改 accent 色 | XS |
| U-5 | 侧边栏 11px 次要文字对比度 3.57:1 | `tokens.css:169/166`、`layout.css:81/82/129/300` | 改 `--sidebar-text-2` | XS |
| U-6 | 「筛选」三套模型两套页脚 | `Students.vue:19-68`、`Talks.vue:16-48`、`Attendance.vue:13-33`、`Reviews.vue:27-40` | 统一 popover + 即时生效 + 「清除/完成」 | M |
| U-7 | 导入/导出入口四套文案；Scores 真入口藏在 `v-show=false` | `ImportAction.vue:29`、`Scores.vue:46/51/56`、`ExportMenu.vue:10`、`Policy.vue:11` | 统一「导入+对象」；纯导出用 ExportMenu | S |
| U-8 | 班委「班级交接导出」无页头、不受 1600 宽度约束、日期控件无名称 | `CadreExportCenter.vue:2-3/13/14/215`、`layout.css:323` | 加 `-view` 类 + PageHeader + aria-label | S |
| U-9 | `Reviews.vue:5` `<template #subtitle>` 槽不存在（永不渲染） | `PageHeader.vue:11-17` | 改 `subtitle` 属性 | XS |
| U-10 | PageHeader 覆盖率 25/39；Tasks/Docs/Feeds/Logs/Policy 自写页头 | `views/*.vue` | 迁移 + 「新页面必须接骨架」守卫 | S–M |
| U-11 | CadreCollab 校验只弹 toast 不标红聚焦；openJoinCode/discover 无 catch | `CadreCollab.vue:928-957,1121-1123` | 复用 EditorModal 错误呈现 + try/catch | S |
| U-12 | Scores 考试名称无 required + 静默 return（空名"点了没反应"） | `Scores.vue:1006-1011,1029-1031` | required + 可见错误 | XS |
| U-13 | 成绩「加权平均分」无口径说明 | `Scores.vue:92/97/108/178`、`utils/scoreStats.js:65-99` | 加 info tooltip（复用 AI 侧解释文案） | XS |

---

# 第五部分：性能与门禁可信度（P2）

| # | 问题 | 实测 | 修法 | 量 |
|---|---|---|---|---|
| P-1 | 首屏背整个数据层：`tierStore` 65.2KB gzip（56 模块） | 首屏 JS 398KB/700KB 预算 | tierStore 只留判定，appStore/持久化动态 import | M |
| P-2 | syncState 只增不减、每次编辑整块重写 | `mutation.js:926/945-999`、`store.js:266-305` | 本地模式给 pending 设上界/归档或拆 append-only | M |
| P-3 | Scores 5 张表无分页/虚拟化，任一写入全页重算 | `Scores.vue:101/146/214/290/409`、`:549-677` | `el-table-v2` 或分页 + 索引分桶 | M |
| P-4 | 附件缩略图=全量原图走 IPC | `AttachmentPanel.vue:283-291`、`attachmentsIpc.js:218-237` | 主进程生成缩略图 + 分批 + file:// 预览 | M |
| P-5 | bench:ux 3 条用例结构上永不失败；基线 rounds 漂移 | `ux-benchmark.mjs:24/154`、`tests/benchmarks/large-workspace.json:6` | 亚毫秒用例改总耗时判据；用当前 ROUNDS 重写基线 | S |
| P-6 | E2E flaky 清单过期（41 条/10-30，现 30 文件/48 用例） | `docs/operations/e2e-flaky-list.md:4` | 发布前重跑并更新 | S |
| P-7 | Element Plus 全量 CSS（47.4KB gzip 占首屏 CSS 74%） | `app/bootstrap.js:11` | 按需引入（视风险分批） | M |

---

# 第六部分：暂不做（明确记录）

- 死代码处置（`CadreConflictResolver`/`CadreHandoffCenter`/`SettingsDetailsPanel`，251 行）：**按用户指示暂不动**；
- 巨文件拆分（15 个 >800 行）、cardProps 7 份重复、onBatchSubmit 12 份：留作后续重构批次；
- embedding 启用（BM25 维持）、SQLite 迁移、本地重排：等评测/真实数据；
- 商业化与隐私文案：已闭环，不重复。

---

# 7. 执行顺序（确认后）

| 批次 | 内容 | 目标 |
|---|---|---|
| 1 | B + E（毕业生就业、抽屉宽度） | 两个 XS/S，先落地 |
| 2 | A（职务可改：实时 + 外显 + 日志） | 用户主诉 |
| 3 | C（预警新增）+ F（新建评议 UI/交互） | 用户主诉 + 体验升级 |
| 4 | D（科创竞赛，口径确认后） | 用户主诉 |
| 5 | P0-1/2/3（导入、同步、宿舍写入） | 数据正确性 |
| 6 | P0-4/5/6/7/8/9（备份恢复/授权/打印/解压） | 数据安全 |
| 7 | G-1..G-11 门禁与边界 | 工程可信度 |
| 8 | U-1..U-13 UX | 体验 |
| 9 | P-1..P-7 性能 | 长期 |

每批：定向测试 → `npm run verify` → 班委 E2E → 双端回归 → 更新计划与变更说明 → 提交推送。

# 8. 待你确认

1. D 的"已筛选的标识符"具体指：学期标签 / 缺材料筛选按钮 / 其他字眼；
2. C 是否同意「班委端学生改本班下拉 + 学期默认当前学期」；
3. A 的「修改身份」入口放顶栏是否可接受；
4. F 的两个显式入口（新建评优/新建资助）是否可接受，或保留下拉；
5. 批次顺序是否按 §7（也可先只做 1–4，其余排队）。
