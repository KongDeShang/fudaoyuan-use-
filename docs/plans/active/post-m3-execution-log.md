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
