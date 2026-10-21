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
