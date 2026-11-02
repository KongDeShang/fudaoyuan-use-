# 班委端使用问题 + 全项目审查整改计划（2026-11-02 · 待确认 · 未动工）

- 状态：**已执行完成（2026-11-02）**——批次 1–9 全部落地并推 master；明确 defer 项见 §10
- 基线：v5.5.0，`master`
- 来源：① 用户真机使用反馈（含两张截图）；② 本轮四路只读深度审查（架构/UX/安全/性能门禁，709 个源文件）
- **2026-11-02 用户确认**：A（班级职务）**不做**；C 同意「本班学生 + 当前学期」；D = 去掉「已按筛选统计 ×」标识；F **保留下拉入口、界面改全屏**；**新增 G**：学生档案「基础信息」UI 优化
- 约束：每条独立提交；定向测试 + `npm run verify` + 班委 E2E；双端回归；不引入新 token/组件体系；**死代码暂不动**（用户指示）

---

# 第一部分：用户反馈与体验项（B–G）

## A. 班级职务可修改 —— **用户已确认不做**

> 2026-11-02 用户明确「A 不用改了」：设置 → 个人资料 → 编辑里本就能改，保持现状，不排期。
> 实测存档：下拉可用、刷新后保留；当刻页头/侧栏不刷新（如需再修，属 P1 体验项）。

## B. 删除班委端「毕业生就业」（已确认）

班委侧栏有「就业与资料 → 毕业生就业」；`domains/graduate/domain.js` 未声明 `editions`，而 `domains/alumni/domain.js:21` 已是 `editions: ['counselor']`。

**修法**：`graduate/domain.js` 加 `editions: ['counselor']`；域可见性守卫断言班委菜单/路由不含 graduate；班委深链 `/graduate` 重定向首页并提示。**S**

## C. 学业预警可以新增（已复现：保存被静默拦下）—— 口径已确认

**实测**：弹窗能开（学生/学期/学分/类型/课程/日期/原因/措施/状态/备注）；按默认点「保存」→ 弹窗不关、无 toast、列表无记录（校验静默拦截）。

**修法（用户已同意方案）**
1. 校验失败：错误摘要（`role="alert"`）+ 首错标红 + 聚焦（复用 `EditorModal` E-3 能力）。
2. 班委端「学生」改**本班可搜索选择**；「学期」默认当前学期——默认即满足必填。
3. 保存成功 toast + 列表定位/高亮新记录。
4. E2E：建班→新增预警→保存→列表出现。**S–M**

## D. 去掉「已按筛选统计 ×」标识（用户已指名，见截图）

**截图定位**：学业预警页筛选后出现的 `已按筛选统计 ×` 标签（红框处）。组件为 `components/data-display/StatScopeTag.vue:15-30`（文案「已按筛选统计」，`type="warning"`、可关闭），当前使用处：`views/Warnhelp.vue`、`views/Talks.vue`。科创竞赛页的同类标识是 `ActiveFilterTag`（`Comp.vue:120`）与「缺材料筛选」按钮（`:86/:174`）。

**修法**
1. 移除 `StatScopeTag` 在学业预警、谈心谈话两页的渲染（组件保留或删除由是否还有使用方决定；当前仅这两处）。
2. 科创竞赛：`singleClass`（班委端）下不渲染 `ActiveFilterTag`；「缺材料筛选」改为下拉选项或仅在辅导员端显示；班委端直接展示本班明细。
3. 筛选仍生效、仍可在筛选栏清空（现有 popover「清除筛选」），只是不再在统计区挂标识。
4. 守卫：静态测试断言班委端列表页不出现「已按筛选统计」文案；视觉快照覆盖筛选后状态。**S**

## E. 新建评议点不动（已复现，根因定位）

**实测**：菜单能弹（评优/资助）；点击后 `.el-drawer` 在 DOM、`.rr-top` 已渲染但 `visible=false`（宽 0）。

**根因**：`components/review/ReviewRoundsDrawer.vue:8` `size: 'min(760px, 94vw)'`；`el-drawer` 的 size 只吃 px/% → 解析失败 → 宽度 0。

**修法**：随 F 一起改（全屏布局不再用 760 尺寸）。**XS**

## F. 新建班级评议：保留下拉入口，界面改「全屏」

**用户口径**：入口保留下拉（评优/资助），界面需要优化，**布满全屏**。

**现状**：抽屉 760 里一张长表单（标题/日期/学期/状态/成员/备注）+ 分隔线 + 材料 + 关联记录；入口是「新建评议」下拉；保存后停在表单。

**设计（全屏，保持现有 tokens/组件）**
1. **容器**：`el-dialog fullscreen`（或 `el-drawer size="100%"`）——顶部栏：左「新建评优评议 / 新建资助评议」标题（由下拉入口决定模块），右侧「取消 / 保存批次」主次按钮；底部不再重复操作。
2. **主体两栏**（≥1400 双栏、1024–1400 单栏，可滚动）：
   - **左栏（基本信息）**：标题（默认 `{学期} {模块}评议`）、评议日期（默认今天）、学期（默认当前学期）、备注；下方「小组成员」表格化（姓名/角色/移除），「从现任班委带入」一键填充（读 `store.org` 未卸任记录），回车追加。
   - **右栏（评议内容）**：评议材料（拖拽上传 + 清单，复用 `AttachmentPanel` compact）+ 关联学生记录（模块筛选 + 学生搜索 + 批量勾选关联，复用现有关联逻辑）。
3. **状态**：默认「草稿」；状态只读标签 + 主次分明的「归档/解锁/重新打开」按钮，不与表单字段混排。
4. **保存**：标题/日期必填；保存 loading 防重复；失败错误摘要 + 聚焦；成功后 toast「批次已创建」并自动定位到「材料/关联记录」提示下一步；Esc/取消时若有未保存内容先确认。
5. **班委端差异**：班级锁定为只读文本；模块由入口决定，不再二次选择。
6. **验收**：1024/1366/1920 深浅色视觉快照；E2E：下拉新建→填标题→加组员→保存→列表出现→再打开可编辑；键盘 Tab 顺序合理；Esc 草稿确认生效。**M**

## G. 学生档案「基础信息」UI 优化（新增，见截图二）

**现状**（`components/student/StudentProfileDrawer.vue:161-215`）：四组 `el-descriptions :column="2" border size="small"` 大表格（学籍信息 / 户籍与住址 / 联系方式 / 家庭情况），重边框 + 等宽表格视觉，信息层级扁平；长字段（身份证、住址）与短字段混排；空值直接空着；家庭情况是自造的行内堆叠样式。

**问题**：像"数据库导出表"而非档案卡；视觉重心缺失（学号/姓名/状态与"QQ/生日"同权）；长值撑列导致参差；深色下边框堆叠更重。

**设计（保持 tokens，不新增色板）**
1. **分组卡片**：四组改为无边框卡片 + 细分割线；组标题 `section-title` 加小图标 + 项数（如「学籍信息 · 11 项」）+ 右上「编辑资料」快捷入口（跳现有编辑弹窗并定位到该组）。
2. **两列定义网格**：`label`（小号、`--text-3`、右对齐 88px）+ `value`（`--text-1`，长值 `word-break`）；行高 40px、行间 `--line-2` 细线；去掉 `border` 外框。
3. **关键字段视觉加权**：学号/身份证/手机号用 `tabular-nums`；班级/专业/年级/政治面貌用轻量 chip；学籍状态用 `StatusBadge`；空值统一「未填写」弱化（不占位空白）。
4. **身份证派生**：显示「年龄（由身份证推算）」弱化副文本，方便辅导员扫读（不新增字段，只读展示）。
5. **家庭情况**：成员改为紧凑卡片（角色 tag + 姓名 + 电话 + 健康/工作/备注 chips），首行显示「家庭共 N 人」。
6. **响应式**：≥1400 两列、1024–1400 单列；深色对比度按 tokens 校验；`prefers-reduced-motion` 下无新增动画。
7. **验收**：视觉快照（1024/1366/1920 × 浅/深）；`themeTokens` 守卫通过；键盘可达（编辑入口可 Tab 到）。

**涉及**：`components/student/StudentProfileDrawer.vue`（基础信息 tab + 相关样式）、可能抽 `ProfileBasicsPane.vue`。**M**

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
- A 班级职务可改：**用户已确认不做**；
- 巨文件拆分、cardProps 7 份重复、onBatchSubmit 12 份：留作后续重构批次；
- embedding 启用（BM25 维持）、SQLite 迁移、本地重排：等评测/真实数据；
- 商业化与隐私文案：已闭环，不重复。

---

# 7. 执行顺序（确认后）

| 批次 | 内容 | 目标 |
|---|---|---|
| 1 | B + E + D（毕业生就业、抽屉根因、去「已按筛选统计」与科创筛选标识） | 用户主诉、小改 |
| 2 | C（预警新增） | 用户主诉 |
| 3 | F（新建评议全屏 UI/交互） | 用户主诉 + 体验升级 |
| 4 | G（学生档案基础信息 UI） | 用户主诉 + 体验升级 |
| 5 | P0-1/2/3（导入、同步、宿舍写入） | 数据正确性 |
| 6 | P0-4/5/6/7/8/9（备份恢复/授权/打印/解压） | 数据安全 |
| 7 | G-1..G-11 门禁与边界 | 工程可信度 |
| 8 | U-1..U-13 UX | 体验 |
| 9 | P-1..P-7 性能 | 长期 |

每批：定向测试 → `npm run verify` → 班委 E2E → 双端回归 → 更新计划与变更说明 → 提交推送。

# 8. 待你确认（剩余 2 项）

1. 批次 1 里的 D 是否照此执行：**学业预警 / 谈心谈话 / 科创竞赛三处都不再显示「已按筛选统计」「学期：…」这类筛选标识**（筛选本身保留）；
2. 批次顺序是否按 §7（也可先只做 1–4，其余排队）。

# 10. 完成与遗留（2026-11-02）

## 已完成（本计划范围内）

- 批次1 B+E+D：毕业生就业移除（editions counselor）、新建评议抽屉 size 修复、三处筛选标识移除（StatScopeTag 组件删除 + 守卫）
- 批次2 C：学业预警可新增（本班名册校验 cadreStudentGuard + 学期默认当前 + 守卫）
- 批次3 F：新建评议全屏改造（顶栏操作条/双栏/分区标题/班委一键带入/默认标题学期）
- 批次4 G：学生档案基础信息视觉重做（分组卡片/派生年龄/chip/tnum/家庭成员卡）
- 批次5 P0-1/2/3：班级包导入 opId、同步冲突游标+幂等入账、宿舍写入 mutation 收口
- 批次6 P0-4..9：备份落点闸门、暂存启动清扫、授权设备绑定（新码必绑）、试用 endAt 主进程封顶、打印窗口离线+拦截、ZIP 解压上限、加密范围如实声明
- 批次7 G-2/4/5/7/10/11/3：strict 零存量（422 全干净）、static-policy 入 verify、备份文件名随产品、utils 边界守卫、域声明口径入文档、CI 增班委单测
- 批次8 U-1/2/3/4/5/8/9/11/12/13：考勤课表折叠、撤销导入确认、清空日志文案、名次配色、侧栏对比度、交接导出页头、评议副标题、同步异常反馈、考试必填、加权口径提示
- 批次9 P-5/6：亚毫秒基准新判据、E2E 台账口径更新
- 全量 verify 绿（6475 测试；视觉 144；bundle 通过）；每批独立提交并推送 master

## 发布准备（2026-11-02 晚）`r`n`r`n- 版本升 **5.6.0**（v5.5.0 为内部候选、未公开发布）：CHANGELOG / release-changes / 落地页 / 视觉基线同步`r`n- 全门禁复跑绿：单测 6475、E2E 48/48、视觉 144/144、AI 门禁、bench、audit 0、密钥配对`r`n- `scripts/release.js` 产出三套安装包并打 tag **v5.6.0**（a6970afa）；check-release-assets 全部一致`r`n- 候选审计归档 docs/audits/2026-11-02-release-artifacts-v5.6.0.md；落地页已部署 5.6.0`r`n- **已发布**：辅导员 v5.6.0（6 资产）+ 班委 v5.6.0-cadre（5 资产）均公开且为 Latest；落地页直链 200；触发 tag 的 CI Release 重复任务已取消（避免与手工发布竞态）`r`n`r`n## 第二轮（2026-11-02 傍晚）已再完成`r`n`r`n- 全量 E2E 重跑 **48/48 全绿**（30 spec / 48 test，3.6m），台账已回填`r`n- G-8：班级包学生去重与 Excel 同口径（同学号/唯一同名认人），含回归用例`r`n- G-6：删除 syncProtocol 不生效的合并/裁定死导出，内存兜底拒绝无主记录 update`r`n- P-2：超期（30 天）未同步流水同窗裁剪，syncState 不再无界增长`r`n- G-9：核实 dataSheets 已含 leave/dorm/safety/party/org 等 29 个集合模板（审计信息过时），无需补；曾误加重复键已回退`r`n- G-1：实测 vue-tsc@3.3.13 与仓库 typescript@7.0.2 不兼容（ERR_PACKAGE_PATH_NOT_EXPORTED），类型门禁受阻于工具链——需先固定 typescript@^5.9 或等 vue-tsc 支持 TS7`r`n`r`n## 明确 defer（写入 backlog，不视为未完成）

| 项 | 原因 |
|---|---|
| G-1 vue-tsc 接类型门禁 | 164 个 SFC 存量错误需按白名单棘轮分批次引入（工作量 M，单独一批） |
| G-6 syncProtocol 死代码收编/删除 | 需要与同步测试体系一并重构（M） |
| G-8 班级包导入去重口径统一 | 复用 importRows.signature，需迁移既有 byId 语义（S–M） |
| G-9 dataSheets 补 14 集合模板 | 逐集合定义列与映射（M） |
| U-6 筛选交互统一 / U-7 导入导出文案统一 / U-10 PageHeader 迁移 | 涉及多页交互改动，视觉基线联动（M） |
| P-1 首屏数据层动态 import / P-2 syncState 上界 / P-3 Scores 虚拟化 / P-4 附件缩略图 / P-7 Element Plus 按需 CSS | 性能批 M 级，需基准先行 |
| 全量 E2E 重跑 + 班委 25 场景真机签字 + 发布 | 待用户两台机器与发布窗口（见 docs/operations/e2e-flaky-list.md） |