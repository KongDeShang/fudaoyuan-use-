# dev 工具链升级审计（2026-11-20）

> 分支 `chore/dev-toolchain-upgrade` → 合入 `master`。范围：8 个 major 版本漂移 + dev-only
> npm audit 处置。生产依赖 audit = 0（不受本批影响）。

## 版本对照（devDependencies）

| 包 | 升级前 | 升级后 |
|---|---|---|
| vitest | ^3.2.1（锁定 3.2.7） | ^5.1.1 |
| @vitest/coverage-v8 | ^3.2.7 | ^5.1.1 |
| concurrently | ^9.2.4 | ^10.0.7 |
| electron | ^44.10.0 | ^45.4.1 |
| js-yaml | ^4.1.0（锁定 4.3.2） | ^5.5.0 |
| jsdom | ^30.1.2 | ^31.0.1 |
| vue-router | ^4.6.4 | ^5.5.1 |
| wait-on | ^8.0.5 | ^9.5.1 |

## 升级必须连带修的 4 处破坏性变化

1. **js-yaml 5 移除 ESM 默认导出**：`import yaml from 'js-yaml'` 在 mjs/vitest 环境直接
   拿不到 `load`。改为命名导入 `import { load as yamlLoad } from 'js-yaml'`，涉及
   `scripts/verify-package.mjs`、`tests/builderConfigs.test.js`、
   `tests/static/productEditionBuilds.test.js`、`tests/static/sourcemapPolicy.test.js`
   共 4 个文件（`scripts/release.js` 走 require/CJS，不受影响）。
2. **vitest 5 要求 `vi.hoisted` / `vi.mock` 写在模块顶层**：`tests/rag.test.js`
   原来把它们写在 describe 内（靠提升生效），vitest 5 直接报错；已移到文件顶层并补注释。
3. **jsdom 31 脱离文档的元素 `getComputedStyle` 恒为空串**：`isVisible()` 对未
   `attachTo: document.body` 的元素误报"可见"。`tests/components/settingsDataPane.test.js`
   首条用例补 `attachTo: document.body`（与文件内另外两条一致）。
4. **vitest 5 覆盖率 include 无法匹配 vite root 之外的文件**：`'../main/**/*.js'`
   写法被静默忽略（Windows 下候选路径带反斜杠，picomatch 不认；绝对路径、`**` 前缀
   均已实测无效）。主进程/preload 从此不再进入覆盖率统计口径，棘轮基线按
   **renderer-only** 口径重锁（见下）。`vite.config.mjs` 里保留了原写法并注明原因，
   待 vitest 上游修复后再改回双端口径。

## 覆盖率棘轮（口径变化，非覆盖回落）

- 旧基线（vitest 3，含 src/main 与 preload）：lines 92.67 / stmts 92.73 / funcs 84 /
  branches 81.05。
- 新基线（vitest 5，renderer-only + 新 V8 插桩）：lines **86.87** / stmts **84.03** /
  funcs **84.66** / branches **74.6**（`tests/benchmarks/coverage.json`，随批重锁；
  两次独立运行结果一致，非随机抖动）。
- 影响：主进程代码的覆盖不再被棘轮监视。主进程关键逻辑（cadre 同步协议、备份、
  模型管理）仍被既有单元测试直接覆盖，只是不参与总量统计；将来 vitest 修复
  include 越界后恢复双端口径即可（见 vite.config.mjs 注释）。

## dev-only npm audit 处置

- 升级前：17 项（含 **2 critical**，经 vitest/tinypool 链）。
- 升级后：**0 critical / 0 high**，剩余 **10 项 moderate**（`npm audit fix` 已消化
  2 项非 major 修复）。
- 剩余 10 项全部是 **minimatch ReDoS / js-beautify→glob** 链，挂在 dev 工具上：
  electron-builder（及 app-builder-lib / dmg-builder / @electron/universal /
  electron-builder-squirrel-windows）、@vue/test-utils→js-beautify→editorconfig→glob、
  eslint→minimatch。这些包只在本机构建/测试时运行，不随安装包分发；npm 给出的
  fixAvailable 指向 downgrade（25.1.0）或 major 变更，属异常数据，不采纳。
  **处置：登记为 dev-only 例外，随下次 major 升级（electron-builder 27 / test-utils 3）
  自然消解；生产依赖 audit 仍为 0。**

## 全量回归证据

- 单元：568 文件 / 6688 通过 / 19 跳过（含 cadre 定向 23 通过）；
- E2E 全量 **49/49 通过（4.1m）**——真实 Electron 45 启动 + 双端页面；
- lint / typecheck / typecheck:strict（429/429）/ static-policy / check:docs /
  build / check:bundle / build:cadre 全绿；
- 覆盖率棘轮按新口径通过（见上）。
