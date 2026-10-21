# tests/unit

新的纯函数/规则/解析/统计测试放这里。现有测试文件仍在 tests/ 根目录，T1-A2 只迁移静态守卫，不做一次性大搬迁。

## 约定

- 文件名与源模块同名，后缀 .test.js；
- 只测试纯逻辑，不挂 Vue 组件、不启动 Electron；
- 共享 fixture 放 tests/fixtures/；
- 运行：npm run test:unit（当前无文件时允许通过）。
