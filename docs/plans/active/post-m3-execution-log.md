# M3 后优化执行记录

## O7 CI Action 升级

- .github/workflows/ci.yml：checkout / setup-node / upload-artifact 升至 v7；
- 目标：去掉 GitHub 的 Node 20 deprecation 警告；
- 合并前需一次 workflow_dispatch 全绿。

## O2 首次升级迁移预检

- 新增 studentIdMigrationPrompt：按 fixable / ambiguous / orphan 计数生成签名；
- App.vue 在 dbReady 后只读预检，出现缺口时显示非阻塞提示条；
- “去体检”进入 /health；“稍后”写入 settings 签名，同一缺口不再重复打扰；
- 不自动写业务记录；测试覆盖无缺口、签名变化、稍后持久化。

## O3 E3 成绩排名 E2E

- 新增 scores-ranking.e2e.ts 与 scores-5.csv；
- 导入 5 名学生 + 10 条成绩，进入成绩页，选择计算机1班；
- 断言人次不及格、加权平均分、及格率、班级排名中的张伟/李娜。
- E4 谈话/待办/撤销仍待补。

## O4 ImportDialog 挂载测试

- 新增 tests/components/importDialogMount.test.js：用轻量 dialog/select/button stubs 绕开 Element Plus 递归；
- 覆盖学生导入初始步骤、模板/文件输入、课表范围步骤与“下一步”禁用态；
- 不加载真实 Element Plus，避免 ElSelect 递归更新。

## O7 CI Action v7

- workflow_dispatch run 39629255048：verify / windows-e2e / windows-package 全绿，Node 20 deprecation 警告消失。

## O1 真实进程 kill 测试

- 新增 tests/e2e/storage-crash.e2e.ts：导入 2000 名学生期间强制崩溃 renderer；
- 重启同一 userData，直接读 IndexedDB _meta/col:students，断言只能是 0 或完整 2000，不允许半批；
- --repeat-each=3 三次全绿（11.7s / 6.7s / 6.6s）。

## O10 存储性能基准

- 新增 scripts/bench-storage.mjs + npm run bench:data；
- 300 名学生 / 10000 条成绩：fullSave 8.2ms、dirtySave 6.3ms、load 7.7ms；
- 基线写入 tests/benchmarks/storage.json，超 120% 失败。

## AI 班级指代澄清（体验补丁）

- 「这个班 / 两个班」在无当前班级时先问具体班级并给候选；不误报“班级不存在”；
- 新增 2 条行为测试，累计 5679（后续 O4 后 5683）。

## O6 首次导入后的下一步

- 学生导入结果页增加“下一步：看学生名单 / 去问 AI”；
- 首页空态主行动仍只有「导入正式名单」，演示数据为次级按钮；
- 不改导入完成前的步骤，避免影响已有导入流。

## O8 发布自动化

- 新增 .github/workflows/release.yml：tag 构建 5 个资产并发布到 fudaoyuan-releases；
- workflow_dispatch dry_run 默认只构建、不创建 Release；
- RELEASE_TOKEN 缺失时 publish job 明确 warning 并保留 artifact；
- release.js 支持 RELEASE_SKIP_TAG=1，dry-run 不移动 tag；
- runbook：docs/runbooks/release-automation.md。

## O5 核心面板 a11y

- 新增 tests/e2e/a11y.e2e.ts：AI 助手、设置、数据体检、批量导入四个页面注入 axe-core；
- 关闭动画后跑 wcag2a/wcag2aa，critical/serious 为 0；
- 数据体检仪表盘补 aria-label="数据健康评分"；
- axe-core 作为 devDependency。

## O3 E4 完成

- tests/e2e/talks-tasks-undo.e2e.ts：AI 写谈话 → 确认写入 → 建待办 → 日志撤销 AI 写入；
- 断言谈话回滚到 0，手动待办保留；
- 全量 E2E 12 条通过（1.4 分钟）。

## O9 决策

- 本周期不纳入 strict 200（可选目标）；当前 151 / 334。

## v2.13.4 发布与 CI 范围

- v2.13.4 tag ea76e24；5 个资产已发布；
- tag CI 39634526781 全绿，E2E 实际运行 12 条；
- 修正 CI 里过时的“release 全量 8 条”标签/注释；
- 最新分支 workflow_dispatch 39635897326 全绿，verify / windows-package / windows-e2e 12 条；
- Release workflow 39634526895 构建成功；RELEASE_TOKEN 未配置时 publish 打印 warning 并跳过。

## 导入入口整合（2026-10-22）

- 批量导入从设置页提升为侧栏「工作台 → 批量导入」；删除设置页顶部和数据卡里的重复入口。
- 首次引导第二步改为「打开批量导入」；首页空库引导改为三步并直达导入中心。
- 导入中心增加分类（基础档案 / 学业 / 日常记录 / 奖助与科创）、搜索和起步顺序。
- 数据类型审计：当前 14 类；待办、宿舍、请假、家长联系、主题班会等暂未开放批量导入，已在页面底部明示。
