import { test } from '@playwright/test'

// Phase 0 占位：真实 Electron 启动、临时 userData、8 条业务链路见 T1-A4/A5。
// 这条用例保持 skip，确保 Playwright 配置可加载、testDir 正确。
test.skip('Electron E2E harness lands in T1-A4', async () => {
  // 实际实现将使用 _electron.launch，详见 docs/plans/active/2026Q4-foundation-plan.md。
})
