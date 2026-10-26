# T3 执行记录

- 分支：feature/2026q4-foundation
- 状态：T3 进行中

## T3-C1 · studentId 迁移预检（part 1）

- utils/studentDataHealth.js 新增 planStudentIdBackfill(store)：只读 dry-run。
  - 分类：valid / fixable / ambiguous / orphan / missingId；
  - 返回逐条 fixes（before/after）、ambiguous、orphans，可导出报告；
  - 与 backfillStudentIds 同一判定口径（students + alumni，唯一姓名才回填）。
- DataCheckPanel 一键回填前先用 plan 预检：
  - 无可安全回填时不再弹确认，直接说明“重名 X 条 / 无主 Y 条”；
  - 有可回填时确认文案带 fixable / ambiguous 数量。
- 新增 tests/studentIdMigration.test.js：
  - 300 / 3000 条 fixture；
  - dry-run 不写库；分类计数守恒；真写后 0 丢失、歧义/孤儿不猜、幂等。
- 门禁：lint / 5651 tests / typecheck / strict（324 文件，71 干净）/ verify / playwright 5 通过。
- 说明：迁移前备份沿用 dataMigration/migrationBackup；studentId 回填本身是幂等安全写，
  写后校验由 auditStudentRelations + DataCheckPanel 重新体检承担。
- 下一步：C2 写入路径强制 ID 审计；C3 体检页导出报告；C4 按集合 IDB。
## T3-C2 · 写入路径唯一 studentId（part 1）

- 新增 utils/studentRelation.js：
  resolveStudent(name, students) → valid / missing / ambiguous；
  studentTarget(store, name) 统一写路径入口。
- EditorModal.resolveIdKeys 改用 resolveStudent：
  - 唯一命中 → 写 studentId；
  - 同名多命中 → 阻止提交并提示先确认具体学生；
  - 找不到 → 仍允许手输姓名（id 留空）。
- writeOps 的 validate / diff / apply 全部改为唯一解析：
  - 同名学生不再取 find 第一条；
  - talks/attendance 及其他学生关联集合统一拒绝歧义；
  - 落库记录写唯一 studentId。
- 测试：studentRelation 4 条；writeOps 新增同名拒绝用例；全量 382 文件 / 5656 用例。
- strict：studentRelation 加入 ts-check，棘轮 71 → 72。
- 门禁：lint / typecheck / test / verify / playwright 5 通过（verify 在 strict 更新后复跑）。
- 下一步：C2 剩余 import / 批量录入路径；C3 体检页歧义处理；C4 按集合 IDB。
## T3-C4 · 按集合 IndexedDB（part 1）

- idb.js v2 结构：
  - col:<part> 每集合一份；
  - _meta { version:2, savedAt, parts }；
  - 旧 blob 不覆盖，保留一版供回滚。
- idbLoad：优先 v2 meta + 集合 key；缺块/无 meta 回落旧 blob（双读）。
- idbSave(data, parts)：
  - 第一次从旧库升级写全量（否则其它集合在新结构里不存在）；
  - 之后只写 parts 里的脏集合 + meta；
  - 等每个 put 的 request 成功，不再依赖事务 oncomplete 时序。
- persistence/store.js 传入本次脏集合 parts。
- 测试：
  - tests/perCollectionIdb.test.js：旧 blob 双读、首次全量、二次只写脏集合、旧 blob 不覆盖、缺块回落；
  - storageMergeBase 的 fake IDB 支持 keyed 存储；settle 60→150ms 适配新增异步。
- 全量 383 文件 / 5659 用例；verify / playwright 5 通过。
- 下一步：C4 完成迁移回滚 UI/文档 + 大样本只写脏集合证明；C5 故障注入；C3 体检入口。
## T3-C4 · 按集合 IDB 回滚 + C5 故障注入（part 2）

- idb.js 新增：
  - idbStorageInfo()：version / hasLegacy / parts，供迁移摘要与测试；
  - idbRollbackToBlob()：删除 v2 meta 与集合 key，保留旧 blob；无旧 blob 返回 false。
- 测试新增 3 条（tests/perCollectionIdb.test.js，共 6 条）：
  - 回滚：v2 → 删 key → idbLoad 回到旧 blob；
  - 3000 条大样本：第二次保存只写 scores + meta（2 个 put），students 不重写；
  - 故障注入：put 失败时 meta 不变，回读仍是上一版。
- 全量 383 文件 / **5662 用例**；lint / typecheck / strict / verify / playwright 5 通过。
- 下一步：C3 体检页歧义处理/报告导出；C6 决策备忘；T3-B6/B7；T2-A1/A2/A3。
## T3-C6 · 数据底座决策备忘（已签字 2026-10-21）

- 新增 docs/decisions/2026Q4-data-store-options.md：
  - 现状：v2 按集合 IDB + studentId + 备份/回滚；
  - 三个候选：记录级 store（6–8 人周，高风险）、SQLite（8–12 人周，高风险 + 安全前置）、LAN sync（10–16 人周起，很高风险）；
  - 建议 G1：本周期 A/B/C 全部暂缓，保持 v2；
  - 触发重新评估的条件：≥10000 条/P95>2s、整集合卡死、多机协作、签名/加密/隐私政策完成；
  - 2026-10-21 由石家庄铁道大学 机械工程学院 孔德尚签字：A/B/C 暂缓，保持 v2。
- docs/README.md 增加 G1 决策备忘入口（已签字）。
- check-docs 通过（相对链接可解析）。
- 下一步：T3-B6 ai-core 边界、T3-B7 strict 提升、T2-A1/A2/A3。
## T3-B7 · strict 棘轮 72 → 101（完成 M3 的 100 目标）

- 选取 29 个 1–2 个 strict 错误的纯函数/工具文件，补参数注释、泛型与必要 cast：
  - main：dirSize、smtpStore、trust；
  - features：featureFlags、useFeature；
  - ai：answerLength、complexity、compoundQuestion、failureReason、invariants、
    narrateValidators、persona、styleGuard、warmup；
  - utils：batchEntry、constants/school、feeds/autoCheck、focusLevel、formReset、
    formatBytes、graduateStats、ipcError、normalize/talk、normalize/task、pinyin、
    policyRefs、taskAgenda、typewriter、warnhelp。
- 只改类型注释/cast，不改运行时逻辑。
- strict 干净文件：**72 → 101**；存量待修 253 → 224；清单 101。
- 门禁：lint / typecheck / 5663 tests / verify / playwright 8 passed 全绿。
## T3-B6 · headless ai-core（part 1）

- 新建 src/renderer/src/ai-core/，先迁入 6 个零依赖纯模块：
  compoundQuestion / failureReason / invariants / complexity / narrateValidators / persona。
- 旧路径 utils/ai/<name>.js 保留 re-export 兼容层；调用点与测试不改。
- eslint.config.mjs 增加 ai-core 边界：
  禁止 import vue / element-plus / electron / stores / components / llmClient / ebridge。
- 目标最终 60 个纯模块；本周期先建立边界与首批迁移，后续按依赖图继续。
- lint / 5663 tests / strict 101 通过。

## T3-B7 · strict 72 → 101（完成 M3 的 100 目标）

- 29 个 1–2 错误的纯函数/工具文件补参数注释、泛型与必要 cast；
- 只改类型注释，不改运行时逻辑；
- strict 干净文件 72 → 101，存量待修 253 → 224；
- 门禁：lint / typecheck / 5663 tests / verify / E2E 8 passed。
## T3-B6 · headless ai-core（完成）

- ai-core 现含 **61 个纯模块**（≥60 目标），覆盖：
  answer / answerBuilders / answerShape / answerLayout / query / queryFilters / schema /
  readTools / agentLoop / modelQuery / policy / policyLibrary / conversation / writeTools /
  writeOps / demoMask / alertRules 等；
- 旧路径全部保留 re-export 兼容层，调用点/测试不改；
- eslint.config.mjs 的 ai-core 边界生效：禁止 Vue / Element Plus / Electron / stores /
  components / llmClient / ebridge；实测 0 越界 import；
- 测试 384 文件 / 5663 用例、verify、8 E2E 全绿；
- strict 清单保持 101。
- T2-B3 拆分后 strict 再增 2 个干净文件：**103**（清单 103，存量 230）。
## T3-C2 · 写入路径唯一 studentId（完成）

- EditorModal：同名多命中阻止提交（已有）。
- writeOps：validate/diff/apply 统一唯一解析（已有）。
- 批量录入补齐：
  - BatchBar 提交时同时 emit names + ids；
  - Comp/Honor/Org/Party/Pcontact/Talks 六个页面把 ids 透传给 applyBatchEntry；
  - applyBatchEntry 优先按 studentId 解析，同名不再取第一个；无 id 时才按姓名唯一解析；
  - 同名学生无 id → 抛错要求用选择器按 id 选择；
  - 记录落库带唯一 studentId。
- 测试：batchEntry 17 条（新增同名按 id 区分、同名无 id 拒绝）；全量 384 文件 / 5664 用例。
- strict 103 保持；verify/E2E 8 条通过。
## T3-C5 · 大样本与故障注入（part 2）

- perCollectionIdb 大样本从 3000 提升到 **10000 条**：
  - 第二次保存仍只写 scores + meta（2 个 put）；
  - students 不重写。
- 已有故障注入：put 失败时 _meta 不变，回读仍是上一版。
- 进程被杀/事务中止的等价保护来自：写入 request 失败 → 旧 meta/blob 保留；v2 缺块 → 回落旧 blob。
- 全量 384 文件 / 5664 用例；verify / E2E 8 条通过。
## T3-C3 · 重名/无主记录处理入口（补测试）

- dataQuality 新增 2 条测试：
  - ambiguous-names 问题 manual=true，且每个例子 route='/students'；
  - orphan-* 问题带 backfill-relations fixKey 与可定位例子。
- DataCheckPanel 现有“导出问题清单 / 一键回填 / 定位到学生页”入口不变。
## T3-B7 · TS 核心（10 个模块）

- 10 个 ai-core 纯模块由 .js 改为 .ts：
  invariants / complexity / narrateValidators / persona / compoundQuestion /
  failureReason / numberAssertions / selectionAsk / contextResolution / agentTrace；
- 补显式参数类型、TraceStep 导出类型、索引签名 cast；运行时逻辑不变；
- tsconfig.strict 与 strict-ratchet 现在同时扫 .js（@ts-check）与 .ts；
- strict：97 → **107**（清单 107，存量 226）；
- 全量 5667 用例、verify、8 E2E 全绿。

## T3-C1 · 300/3000 大样本迁移测试

- 新增 300 名学生 / 3000 条记录唯一姓名回填：
  fixed=3000、ambiguousSkipped=0、orphanTotal=0、条数不变。

## T3-C3 · 逐条处理与完整导出（补完）

- DataCheckPanel 新增“关联预检”卡片：同名记录逐条选择学生并绑定；无主记录给对应栏目入口；
- 新增 `bindStudentIdToRecord`，只写 studentId、不改姓名，校验学生/记录仍存在；
- 导出问题清单追加同名 / 无主明细（集合、记录 ID、姓名、同名人数），不再只给前 3 个示例；
- 测试：绑定成功/失败、CSV 明细、面板接线；全量 384 文件 / 5670 用例。

## T3-B7 · strict 107 → 150（达到持续目标）

- 继续修复 43 个存量文件：JSDoc 参数、Array<any>、索引签名 cast、可选值守卫；
- 全部为类型注释/边界守卫，运行时行为不变；
- strict：**150 / 333**（清单 150，存量 183）；
- 全量 384 文件 / 5670 用例、lint、typecheck 通过。
