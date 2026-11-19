# ADR-0017：发布线主目录、营销工作区与未合并分支处置

- 日期：2026-11-19
- 状态：已接受
- 关联：`AGENTS.md` §11（测试与完成标准）、`docs/architecture/dual-product-boundaries.md`、`docs/plans/active/2026-11-03-verification-trust-and-cleanup-plan.md`（归档项，见下）、分支 `verify-trust-v-c-s-2026-11-03` / `marketing/2026Q4-launch`

## 背景

2026-11-19 项目体检发现：仓库有两个分叉的工作线，且**默认工作目录不是发布线**。

- `D:\edu-workbench` 停在 `verify-trust-v-c-s-2026-11-03`（v6.0.0，`00cb0dbb`），
  落后 `master` 17 个提交（不含 v6.1.0 的 AI 修复）；该分支还挂着 11 个未合并提交
  （V/C/S 验证门禁 3 个、营销/海报/公众号 8 个）与一批未提交营销 WIP。
- 发布线在 `master`（v6.1.0 已发布，随后又有 AI 面板单班作用域补漏等 6 个未发版提交），
  但 master 的检出被放在仓库内的临时 worktree 里，随时可能被误删。
- 营销产物（原 `launch/product-launch-v2` 视频等）以未跟踪状态躺在工作区，其中
  `promo.mp4` 87.4MB 已逼近 GitHub 单文件 100MB 上限；`git add -A` 一次就会把
  184MB 媒体推上远端。
- 体检还发现两处真实未落地资产：`syncAuth.authorize` 的 token 比较仍是普通
  `!==`（同仓其它密钥比较已用 `timingSafeEqual`）；三个组件在 master 上零引用
  （死代码）。

## 决定

1. **主工作目录 = 发布线**。`D:\edu-workbench` 固定检出 `master`，日常开发、打包、
   发版都在这条线上；不再把工作目录当“某个分支的临时沙盒”。
2. **营销产线独立**。海报/公众号/落地页物料放在 `marketing/2026Q4-launch` 分支与
   `.agents/worktrees/marketing` 工作区；页面/样式/截图/文案入库，**视频、音频、
   抽帧与巡检产物不入库**（`.gitignore` 增补 `launch/**/*.mp4`、`*.wav`、
   `**/_check/`、`**/_frames/`、`**/_live/`），只留本机。
3. **未合并分支归档，只回收两小件**。`verify-trust-v-c-s-2026-11-03` 保留在远程
   （历史可查，分支本身已推 origin），其中：
   - `S-1`（会话 token 常数时间比较）与 `C-1`（删除零引用组件 + 组件引用守卫）
     已单独移植回 `master`（`8417bdd2`、`7c8cc023`）；
   - `V 批验证门禁`（覆盖率纳入主进程、SFC 类型棘轮 `typecheck:vue`、CI 分级、
     flaky 观测）**不整体合并**：基线是 v6.0.0、跨两周主干演进，合并后需重做
     覆盖率/类型基线验收，风险和收益不对等；需要时单独立项重做，不搬旧提交。
4. **单发布线、单一主 worktree**。已经并入 master 的 worktree（record-materials、
   master 临时 worktree）删除；营销工作区是唯一保留的辅助 worktree。
5. **6.1.1 发布范围**：AI 面板单班作用域补漏 + S-1/C-1；营销内容不进安装包。

## 影响

- 运行时行为：仅 S-1 有实现替换（比较结果不变），C-1 为死代码删除 —— 用户可见
  行为不变；营销入库/忽略规则不影响构建产物。
- 发布流程：主目录即发布线，`npm run verify` / 打包直接对着 master 执行，减少
  “对着旧版本打包”的错位风险。
- 仓库体积：去掉 184MB 未跟踪媒体 + 两个冗余 worktree（约 4GB 本机占用）。
- 后续会话：需要在营销物料上工作时，显式进入 `.agents/worktrees/marketing`；
  不要在 master 工作区重新制造未跟踪媒体。

## 回滚

- S-1/C-1 各自独立提交，`git revert` 即可回到原实现；
- 营销分支与旧 worktree 仍在 git 历史/远端，可按需恢复；
- 本 ADR 若被推翻，新增 ADR 标注“被 00XX 替代”，不删除本文。
