# tests/static

只放“无法行为化”的静态不变量。目标是把读源码做断言的测试收敛到这里，而不是继续散落在 tests/ 根目录。

## 允许放什么

- CSP、trust origin、路径越界、IPC 来源校验；
- 路由/域注册表与页面文件的一一对应；
- 档位清单、打包配置、更新源、产物命名；
- 禁止私钥入库、禁止用户内容走 v-html；
- 设计令牌深浅两套定义齐全；
- 构建/发布脚本的关键约束。

## 不允许放什么

- 模板结构、class 名、按钮顺序、文案字符串（改用组件测试/视觉快照）；
- 实现细节、注释文本、行号；
- 重复常量的“抄写一致”（改为从单一来源 import 后断言）。

## 元测试

T1-A2 将加入 _policy.test.js：除本目录与 tests/helpers 外，测试文件不得读 src 源码做断言；新增例外必须写理由。

## 运行

~~~bash
npm run test:static
~~~

## 存量清单与预算（T1-A2）

- legacy-allowlist.json：存量“读 src 源码做断言”的测试清单，当前 73 个。
- _policy.test.js：禁止新增；清单不得有失效条目；预算只减不增（硬上限写在测试里）。
- 审计：npm run check:static-policy；迁移/删除后跑 node scripts/static-guard-audit.mjs --update 缩小清单。
- 目标：T1-A2 结束时降到 ≤30，并只保留真正无法行为化的不变量。

