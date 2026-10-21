# tests/e2e

Playwright + Electron 的业务链路测试。T1-A4 起逐步落地 8 条链路。

## 原则

- 启动真实 Electron，使用临时 userData，不污染开发者数据；
- 通过真实 UI 操作，不直接写 IndexedDB；
- 每条用例至少断言一个用户可见结果 + 一个落盘结果（重启后仍在）；
- 测试数据匿名，放在 tests/fixtures/e2e/；
- 失败保留 trace/screenshot/video。

## 运行

~~~bash
npm run test:e2e
~~~

首次运行前需要确保 Electron 已安装（项目 devDependency 已有）。CI 在 Windows job 上跑；PR 只跑核心链路，release 跑全量。

## 测试钩子（T1-A4）

主进程将支持：

- EDU_USER_DATA_DIR：临时 userData；
- EDU_E2E=1：禁用自动更新、外网检查、模型自动下载；
- 预置 lock/onboarded，避免每条用例都过引导。

## 目录

- fixtures/：启动应用、临时目录、固定时钟；
- *.e2e.ts：按业务链路命名（import、backup、ai-query…）；
- artifacts/、report/：运行产物，已 gitignore。
