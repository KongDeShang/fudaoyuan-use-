# 发布质量门禁矩阵

- 更新日期：2026-12-18
- 适用范围：辅导员端、班干部端、统一包

> 2026-12-03（P1-7）：本文档 §2 硬门禁清单已逐条接入 `scripts/release.js`（此前
> smoke / smoke:cadre / check:docs / AI 门禁 / precheck 只在文档里，脚本不跑）。
> `npm run verify` 现在也包含 `build:cadre`（双端构建）与 `npm audit --omit=dev`。
> bench 基线含 Node 版本口径（.nvmrc = 24.16.0）：跨大版本 Node 跑出的回归必须
> 先在基线同版本 `npm run bench:ux -- --write-baseline` 重锁再判定，不能直接记为代码退化。
>
> 2026-12-18（S1-4）：§2 硬门禁拆为「本机 / 打包机 / 显示环境 / 真机」四档，
> 避免把需要外部环境（打包产物、Playwright Chromium、显示、真机）的项与
> 本机一条命令就能跑的项混称「硬门禁」。版本回退预案见
> `docs/runbooks/6.x-rollback-runbook.md` 与 `scripts/rollback-release.mjs`。

## 1. 原则

- CI 绿灯是合并信号，不等于发布签字；
- 发布必须执行本地/受控环境硬门禁；
- `continue-on-error` 的项目只能作为趋势信号，不能作为发布依据；
- 没有真机、干净机或人工评审证据的项目，必须在发布说明里标为预览或遗留项。
- **当前开发环境限制**：本工作区无 `release/` 打包产物、无 Playwright Chromium、
  无图形显示环境，因此 `smoke:cadre`、`visual:check`、`test:e2e` 在本机无法运行，
  必须明确在交付说明里列入「需在打包机 / 真机补证」的清单，不得当作已通过。

## 2. 硬门禁（分两档：本机可跑 / 打包机+真机）

门禁的「档」与可执行环境强相关——不能把「需要打包产物」「需要显示环境」「需要真机」
的项和「本机一条命令就能跑」的项混称硬门禁，否则会出现「文档说硬、实际跑不了」
的假象（2026-12-03 审查 P1-7 已点过此问题）。

### 2.1 本机硬门禁（代码与无环境依赖项，失败直接中止发布）

以下在本机一条命令即可跑，任何一项失败都不得发布：

```text
npm run lint
npm run typecheck
npm run typecheck:strict
npm run check:docs
npm run test:run
npm run check:bundle
npm run check:static-policy
npm run bench:ux
npm run bench:data
npm run check:ai-counselor
npm run ai:eval
npm run precheck:upgrade
npm run precheck:sync
npm audit --omit=dev --registry=https://registry.npmjs.org
node scripts/check-license-keys.js
npm run build
npm run build:cadre
```

### 2.2 打包机硬门禁（产物构建与产物冒烟，失败直接中止发布）

以下需要打包机（Windows + 安装工具链 + 签名证书），产物缺失即失败，不允许
静默降级成开发模式冒烟：

```text
npm run electron:build:unified
npm run electron:build:win
npm run electron:build:cadre
node scripts/check-release-assets.mjs
npm run smoke
npm run smoke:cadre
```

### 2.3 显示环境硬门禁（本机真实显示 + 浏览器）

以下需图形环境，发布前必须硬跑；无显示环境的机器应明确标注「未跑，需在受控机补证」：

```text
npm run test:e2e        # 依赖 Electron + Playwright Chromium 已安装
npm run visual:check    # 依赖显示环境（144+ 快照基线）
```

### 2.4 人工/真机硬门禁（必须逐项签字，未签字的项一律标「预览」或「遗留」）

- 干净机安装统一包；
- 选辅导员角色启动；
- 选班干部角色启动；
- 两端检查更新；
- 旧版本升级；
- 覆盖安装 / 自动更新保留数据；主动卸载默认清理并显示二次确认；
- 双机同步 E4（未完成则标预览，见 `cadre-collab-two-machine-checklist.md`）；
- 视觉和核心任务人工走查（1024/1366/1920、125%/150%、深浅色、键盘）。

> 逐项留档用 `docs/operations/release-post-verification-checklist.md`（可勾选模板）：
> 自动化项 + 真机项合并成一张发布后补证检查单，完成即该版本的补证材料。

## 3. 软信号

以下项目可以暂时是 `continue-on-error`，但发布前必须在本机空闲环境硬跑并留档：

| 项目 | CI 现状 | 发布要求 |
|---|---|---|
| `coverage:ratchet` | 软 | 本机硬跑 |
| `bench:data` | 软 | 本机硬跑 |
| `bench:ux` | 软 | 本机硬跑 |
| AI 单轮 eval | 软 | 本机硬跑；数字/出处阈值硬判 |
| PR E2E 4 条 | 软 | 发布前跑全量 E2E |
| release E2E 全量 | 软 | 发布前硬跑 41/41 |
| 打包产物上传 artifact | 允许忽略 | 用手工/发布脚本复核 |

## 4. 执行顺序

```text
代码与文档检查
→ 全量单测
→ AI 评测
→ E2E
→ 性能基准
→ 三产物构建
→ verify:package
→ check-release-assets
→ smoke / smoke:cadre
→ 干净机安装
→ 双机 E4
→ 发布结论
```

## 5. 失败处理

- 硬门禁失败：停止发布；
- 软信号失败：判断是否真实回归；真实回归进入缺陷台账，不能以“CI 允许失败”关闭；
- 环境争用导致的失败：记录环境与重试结果，不删除原失败；
- 未执行的 E4：在发布说明中标注“预览”或“有条件可用”。

