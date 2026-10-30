# 辅导员工作平台 · 发版指南（RELEASE_GUIDE）

> 本项目主入口：**`D:\edu-workbench`**（纯 ASCII 路径，**不要迁回中文路径**）。
> 发一个版本，核心就是：**改版本号 → `npm run release` → 提交源码 → `gh release create`**。

## 0. 仓库与关键约定（别改）

| 项 | 值 | 说明 |
|---|---|---|
| 项目根目录 | `D:\edu-workbench` | 必须 ASCII，否则 NSIS 构建静默失败 |
| 源码仓 | `KongDeShang/fudaoyuan-use-` | **私有** |
| 发布仓 | `KongDeShang/fudaoyuan-releases` | **公开**（客户端靠它拉更新） |
| 安装包产物名 | `edu-workbench-${version}-setup.exe` | 必须 ASCII，见 `electron-builder.yml` `win.artifactName` |
| 应用名 | `辅导员工作平台`（productName） | 安装后显示名，不受产物名影响 |
| 数据目录 | `%APPDATA%\edu-workbench\` / `%APPDATA%\class-cadre-workbench\` | 两端独立；覆盖安装和自动更新保留，主动卸载默认彻底删除 |
| 差分更新 | `differentialPackage: true` | 开启；**永远别删旧 Release** |

---

## 1. 开发

在 `D:\edu-workbench` 里改代码、跑测试：
```bash
npm test
```
> `npm run release` 自带全量门禁（eslint + 单测 + 密钥配对），过不去会直接中断，所以平时开发期就该保证测试通过。

---

## 2. 升版本号

改 `package.json` 里的 `version`（如 `5.2.0` → `5.3.0`），同步更新 `package-lock.json`、`CHANGELOG.md`、`scripts/release-changes.js` 与 `RELEASE_NOTES.md`。**版本号是唯一事实源**：
- `release.js` 读取它来命名安装包、写 `latest.yml` 和 `RELEASE_NOTES.md`；
- 客户端 electron-updater 用它判断"有没有新版本"。

---

## 3. 轮换授权密钥（仅在本轮要作废旧授权码时）

平时**不用**做。需要时，**必须在构建之前**：
```bash
node scripts/license-gen.mjs genkeys
npm run check:license-keys
```
- 会重新生成 `scripts/license-keys/private.pem`（本机私钥，已 gitignore）和 `src/main/license-public.pem`（打包进应用的新公钥）。
- 换公钥后，旧激活码全部失效——这是轮换的目的。
- **旧私钥先备份到仓库外**（备份统一放在 `D:\_edu-workbench-keys-backup\`），且绝不要提交进仓库。

---

## 4. 构建（一条命令）

```bash
npm run release
```
自动依次完成：
1. 质量门禁：eslint + 全量单测 + 授权密钥配对；
2. vite 构建 + electron-builder 打包三产物（NSIS，x64）：统一安装包、辅导员更新包、班干部更新包；
3. 产物校验（`verify-package.mjs`：dist 逐字节一致、包内公钥与本机私钥配对、向导文字新于安装包、更新源指向 `fudaoyuan-releases`）；
4. 生成 `release/latest.yml`、`release/SHA256SUMS.txt`、`RELEASE_NOTES.md`。

主要产物：
```
release-unified\edu-workbench-<版本>-setup.exe  # 首次安装，装时选角色
release\edu-workbench-<版本>-setup.exe          # 辅导员自动更新包
release-cadre\class-cadre-workbench-<版本>-setup.exe # 班干部自动更新包
```

> 校验不过会直接失败（fail closed），不要跳过。构建输出目录保持 ASCII（现在是 `D:\edu-workbench\release`，正常）。

### 4.1 发布前视觉与文档检查（每个版本都要做）

发版前刷新视觉基线和文档一致性，防止基线漂移、文档与代码脱节：

```bash
npm run visual:update   # 把视觉快照基线刷新到当前 UI（改过界面就必须做）
npm run check:docs      # 校验 README 域数 / 版本 / 链接 / 字体 一致性
npm run check:static-policy   # 静态策略审计（30/30 才过）
npm audit --omit=dev --registry=https://registry.npmjs.org   # 生产依赖审计，必须 0 漏洞
npm audit --registry=https://registry.npmjs.org              # 全量审计；dev-only 项按 §8.1 例外清单判断
```

全部绿后再走构建与上传。`visual:update` 会让 `tests/visual-baseline/` 出现一批改动，属正常，需一并提交。

⚠️ `npm audit` 默认源是 `registry.npmmirror.com`，它没有实现审计接口（会 404），所以必须显式加 `--registry=https://registry.npmjs.org`。生产依赖（`--omit=dev`）出现任何中/高危即阻断发布；dev-only 的 vitest/undici 等按 §8.1 例外清单判断，不要用 `--force` 一把梭。

---

## 5. 提交源码

```bash
git add -A
git commit -m "v<版本>：一句话说明"
git push
```
- 推到私有源码仓 `KongDeShang/fudaoyuan-use-`。
- 私钥在 `.gitignore` 里（`scripts/license-keys/`），`git add -A` 不会带上它。提交前可用 `git diff --cached --name-only` 确认 `private.pem` 不在列表里。

---

## 6. 发布分发

```bash
gh release create v<版本> --repo KongDeShang/fudaoyuan-releases \
  --notes-file RELEASE_NOTES.md \
  release/edu-workbench-<版本>-setup.exe \
  release/latest.yml \
  release/edu-workbench-<版本>-setup.exe.blockmap \
  release/edu-workbench-setup.exe \
  release/edu-workbench-unified-setup.exe \
  release/SHA256SUMS.txt

gh release create v<版本>-cadre --repo KongDeShang/fudaoyuan-cadre-releases \
  --title "班干部工作平台 v<版本>" \
  release-cadre/class-cadre-workbench-<版本>-setup.exe \
  release-cadre/latest.yml \
  release-cadre/class-cadre-workbench-<版本>-setup.exe.blockmap \
  release-cadre/class-cadre-workbench-setup.exe \
  release-cadre/SHA256SUMS.txt
```
- 发布后：**老用户**启动应用自动检查更新并差分下载；**新用户**直接给安装包直链：
  `https://github.com/KongDeShang/fudaoyuan-releases/releases/download/v<版本>/edu-workbench-<版本>-setup.exe`
- 辅导员仓需六项资产（含统一固定名副本）；班委仓需五项。缺 `latest.yml` → 客户端查不到更新；缺 `.blockmap` → 差分静默退化成全量下载；缺固定名安装包 → 落地页下载 404。

### 绝对不要
- **删除任何旧 Release**——旧 blockmap 是差分更新的另一半；删了不报错，只会让所有老用户静默变成全量下载。
- 把源码仓改成公开。
- 把 `artifactName` 改回中文（GitHub 会截断非 ASCII 资产名，更新 404）。

---

## 7. 发布后自检（建议）

- 确认 Release 里正好有 5 个资产：版本化 `setup.exe`、`.blockmap`、`latest.yml`、固定名 `edu-workbench-setup.exe`、`SHA256SUMS.txt`；
- 直链可访问（浏览器打开返回文件而不是 404）；
- 有旧版本在用时，可提醒少数用户验证一次自动更新。

---

### 7.1 dev-only 审计例外清单（2026-10-29 起）

全量 `npm audit`（官方源）里剩下的中/高危都属于**开发/测试工具链，不进安装包**，按可达性暂缓，不等同于「不用管」：

| 包 | 来源 | 风险面 | 处置 |
|---|---|---|---|
| `undici` | `jsdom` / `node-gyp` 传递 | 测试与安装脚本内的 HTTP 客户端 | 记录例外；跟随上游升级自动消除 |
| `vitest`（@vitest/mocker） | 测试运行器 | 本地跑测试时的 mock 注册/文件读 | 待 vitest 出修复版后单独升级（一个包一次，读 changelog） |
| `vite`（vite-node/vitest 内嵌的 7.3.6） | 测试/脚本工具内嵌 | 本地 dev server | 项目自身的 `vite` 已升到 8.3.5；内嵌副本跟随工具链升级 |

判断口径：**生产依赖（`--omit=dev`）必须 0 漏洞**；dev-only 项记录在这里并标注复查时间，不要用 `npm audit fix --force` 跨范围升级。

---

## 8. 历史经验（踩过的坑，别重蹈）

1. **中文路径会让构建在 NSIS 卸载器那步静默失败**（`setup.exe process failed 2`，无日志、无杀软拦截）。已通过迁到 `D:\edu-workbench` 解决。
2. **GitHub 上传会截断非 ASCII 资产名**：`辅导员工作平台-2.1.0-setup.exe` 会被传成 `-2.1.0-setup.exe`，与 `latest.yml` 不一致导致更新 404。已通过 ASCII 产物名解决。
3. **旧私钥曾误提交进公开源码仓历史**：已用 `git filter-branch` 清除并强制推送干净历史、仓库转私有、密钥轮换。今后私钥只留在 `D:\edu-workbench\scripts\license-keys\`，绝不入库。
4. 发布仓创建后首次 `gh release create` 会报 `Repository is empty`——先在发布仓推一个初始提交（README）即可。
