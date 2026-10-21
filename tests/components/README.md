# 组件测试

- 运行：`npm run test:component`（等价于 `vitest run tests/components`）。
- 环境：Vitest 全局是 node；组件测试文件首行写 `// @vitest-environment jsdom`。
- 挂载：优先用 `tests/components/helpers/mountView.js`，它补 Element Plus、路由、store、canvas 与尺寸。
- 断言：只断言可见行为（文本、角色、事件、状态），不锁 CSS 字符串或实现细节。
- 替身：依赖模块用 `vi.mock` 放 `helpers/`，不要在测试文件里复制一份组件逻辑。
