# T1 执行记录

- 日期：2026-10-21
- 分支：feature/2026q4-foundation
- 状态：T1 进行中

## T1-A2 · 静态守卫收敛（part 1）

### 已完成

- 新增 tests/static/sourceReadPolicy.mjs：唯一判据，只看 readFileSync 的实参，不把普通 import 路径算进来。
- 新增 tests/static/_policy.test.js：
  - 禁止新增源码读取测试；
  - 清单不得有失效条目；
  - 预算只减不增，硬上限写在测试里。
- 新增 tests/static/legacy-allowlist.json：存量 73 个文件，预算 73。
- 新增 scripts/static-guard-audit.mjs + npm run check:static-policy：
  - 默认检查新增/失效/超预算；
  - --update 在迁移后缩小清单。
- tests/static/README.md 补充存量清单与预算说明。

### 检测口径修正

初版判据只要文件里出现 src 就命中，结果把“从 src 导入模块”的行为测试也算了进来（157 个）。
改为只看 readFileSync(...) 实参是否引用 src/SRC/VIEW_DIR/RENDERER_SRC，存量降到 73 个。

### 门禁

| 命令 | 结果 |
|---|---|
| npm run test:static | 2 文件 / 6 用例通过 |
| npm run check:static-policy | 73 / 预算 73 通过 |
| npm run lint | 通过 |

### 剩余

- 73 → ≤30：把 CSP、preload、路由/档位、主题/对比度、记录字段等真正不变量迁入 tests/static；
- 其余 UI Polish/布局/文案类静态测试：能行为化的改 mount/视觉，重复的删除；
- 每批迁移后跑 static-guard-audit --update，缩小预算，并同步 _policy.test.js 的 HARD_CAP。

### 下一步

T1-A2 part 2：按“安全/配置 → 路由/档位 → 主题/布局 → AI UI”顺序迁移，目标 ≤30。
