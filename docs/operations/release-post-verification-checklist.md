# 发布后补证检查单（可勾选模板）

> 用途：每个正式版本发布后**逐项勾选留档**。自动化项在发布机上执行，真机项由
> 验收人完成；完成一张表 = 该版本的补证材料。
> 配套：`docs/operations/release-quality-gates.md`（门禁矩阵）、
> `docs/operations/cadre-collab-two-machine-checklist.md`（双机真机演练）、
> `docs/audits/`（逐版本审计留档）。

- 版本：______（如 6.2.0）
- 发布物：辅导员端 / 班委端 / 统一包（勾选本轮实际发布的）
- 验收人：______ · 日期：______

## §0 产物与线上核验（自动 + 人工对照）

- [ ] `npm run check:release`：7+5 项产物齐全、命名/体积合理
- [ ] `npm run verify:package`（辅导员端）与 `npm run verify:package:cadre`（班委端）通过
- [ ] GitHub Releases 两个仓库的 Latest 标签指向本版本，资产数与清单一致
- [ ] 三个直链（辅导员 / 班委 / 统一包）HTTP 200，哈希与审计文档记录一致
- [ ] 落地页（fudaoyuan-landing）版本号与下载链接更新为本版本
- [ ] 版本审计文档落档 `docs/audits/<日期>-release-artifacts-v<版本>.md`（哈希表、门禁证据、遗留项）

## §1 自动化预检（发布机执行，全绿才勾）

- [ ] `npm run verify`（lint + typecheck + strict + 静态策略 + 全量单测 + 双端构建 + bundle）
- [ ] `npm run test:e2e` 全量通过（真实 Electron 启动）
- [ ] `npm run visual:check`（144 张基线一致；本版本有 UI 变更时已 `visual:update` 随刷）
- [ ] `npm run coverage:ratchet`（按当前口径无回落超限）
- [ ] `npm run precheck:upgrade`（旧数据迁移 / 旧备份恢复 / classId 补种 / 角色标记，4 项全过）
- [ ] `npm run precheck:sync`（同步协议与集成 19 文件 + 班委端组件 3 文件全过）
- [ ] `npm run ai:eval`（与目标路由零不一致）+ `npm run check:ai-counselor`（达标）
- [ ] `npm audit --omit=dev --registry=https://registry.npmjs.org`（生产依赖 0 漏洞）
- [ ] dev-only audit 处置：当前剩余项与例外清单已登记（见最近一次工具链审计）

## §2 干净安装演练（真机 / 受控环境）

- [ ] 统一包全新安装 → 选「辅导员」→ 启动、授权、进入工作台
- [ ] 全新安装 → 选「班委」→ 创建/绑定班级 → 单班工作台可用
- [ ] 两种角色 userData 目录隔离（互不串数据、互不串更新通道）
- [ ] 覆盖安装（旧版本目录上再装一次）数据保留
- [ ] 卸载：默认保留数据提示正确；「彻底清理」二次确认后才删

## §3 升级演练（真机，自动化部分见 §1 precheck:upgrade）

- [ ] 从上一正式版覆盖安装本版本：学生/成绩/谈话等数据完整
- [ ] 旧版备份文件在本版本可恢复（选择文件导入路径）
- [ ] 检查更新：latest.yml 通道拉取到本版本（辅导员端与班委端各自通道）
- [ ] 升级前自动备份可见、更新失败可回退（preUpdate 回滚入口）

## §4 双机同步演练（真机，两台及以上同 WiFi Windows 电脑）

- [ ] 按 `docs/operations/cadre-collab-two-machine-checklist.md` 主流程 11 步逐项通过
- [ ] v2 场景（错开/并发/断点/权限交接）逐项通过
- [ ] 每步导出的「同步记录」留档文件随本表一起归档
- [ ] 未完成的项如实标「预览」并写进发布说明（不得当作通过）

## §5 视觉与核心任务人工走查

- [ ] 1024 / 1366 / 1920 三档宽度；125% / 150% 缩放
- [ ] 深色 / 浅色两套主题
- [ ] 键盘可达性抽查（Tab 顺序、回车提交、Esc 关闭）
- [ ] 核心任务各走一遍：导名单 → 记谈话 → 录考勤 → 问 AI → 导出/导入备份

## §6 留档

- [ ] 本表勾选完毕，与同步记录、截图/录屏一并归档到 `docs/audits/<日期>-release-verification-v<版本>/`
- [ ] 发布说明中引用本表结论（通过项 / 预览项 / 遗留项）
