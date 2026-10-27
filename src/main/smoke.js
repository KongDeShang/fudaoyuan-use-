/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * 安装冒烟自检（第 5 期 · Electron E2E 的第一步）。
 *
 * ## 为什么需要它
 *
 * 单元测试跑的是**源码里的模块**，而用户拿到的是 asar 里的**构建产物** ——
 * README 里那类「打包后不是新代码 / 打开是白窗口」的事故，单元测试一条都拦不住。
 * 这里换一个角度：**真的把应用启动起来**，看它渲染出东西没有、存储读得回来没有。
 *
 * ## 两阶段（这就是「重启后断言持久化」）
 *
 *   EDU_SMOKE=1  写一次：把一枚记号写进渲染层的 localStorage，报告渲染与写入结果；
 *   EDU_SMOKE=2  读一次：**同一个 userData 目录**再启动一遍，读回那枚记号并比对。
 *
 * 两阶段分开跑是刻意的：它证明的不是「存储 API 可用」，
 * 而是「**关掉再打开，数据还在**」。由 scripts/smoke-electron.mjs 依次启动两次并汇总。
 *
 * ## 与 EDU_LLM_VERIFY 同一套约定
 *
 * 环境变量进、JSON 报告出（写 userData/smoke.json）、跑完 app.quit()。
 * 复用这条通道的理由很实在：它已经被证明能在**打包后**跑起来。
 */
const fs = require('fs')
const path = require('path')

/** 等渲染层加载完；超时不算崩，如实记下来 */
const LOAD_TIMEOUT = 30000
/** 记号存在渲染层的 localStorage 里。它不是业务数据，改动它不影响任何真实数据。 */
const MARKER_KEY = 'edu-workbench:smoke'

/**
 * 等渲染层**真的挂上**（#app 出现），而不是等 did-finish-load。
 *
 * 第一版用的是 `wc.isLoading()` + did-finish-load —— 结果窗口刚建出来时它还没开始导航，
 * `isLoading()` 是 false，于是自检立刻开跑：document 还是 about:blank，
 * `getElementById('app')` 是 null，localStorage 直接**拒绝访问**
 * （Access is denied for this document），所有检查假失败。
 * 换成轮询"#app 在不在"之后，问题就不存在了 —— 那才是真正要等的信号。
 * @param {any} wc
 * @param {any} timeout
 */
function waitForApp (wc, timeout) {
  const sleep = (/** @type {any} */ ms) => new Promise(r => setTimeout(r, ms))
  const deadline = Date.now() + timeout
  return (async () => {
    while (Date.now() < deadline) {
      try {
        if (await wc.executeJavaScript('!!document.getElementById("app")', true)) return true
      } catch (_) { /* 页面还没建立，下一轮再试 */ }
      await sleep(250)
    }
    return false
  })()
}

/** 在渲染层里跑一小段代码，把异常也当结果带回来（不让它炸掉整个自检）
 * @param {any} wc
 * @param {any} code
 */
async function evalInPage (wc, code) {
  try {
    return await wc.executeJavaScript(code, true)
  } catch (e) {
    return 'ERR:' + ((e && e.message) || String(e))
  }
}

/**
 * @param {object} o
 * @param {import('electron').App} o.app
 * @param {() => import('electron').BrowserWindow|null} o.getWindow
 * @param {() => string} o.userDataDir
 * @returns {Promise<object>} 报告（同时写 userData/smoke.json）
 */
async function runSmoke ({ app, getWindow, userDataDir }) {
  const phase = String(process.env.EDU_SMOKE || '')
  const started = Date.now()
  /** @type {Record<string, any>} */
  const report = {
    ok: false,
    phase,
    checks: {},
    error: '',
    ms: 0,
    // 打包后自检的价值一半在这里：**真的是这个 Electron/Chromium 在跑**
    versions: { electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node }
  }
  try {
    const win = getWindow()
    if (!win) throw new Error('没有窗口')
    const wc = win.webContents
    report.checks.loaded = await waitForApp(wc, LOAD_TIMEOUT)
    report.checks.url = wc.getURL()

    // ① 渲染出来了没有 —— 白窗口是这类事故最典型的症状
    const htmlLen = await evalInPage(wc, 'document.getElementById("app") ? document.getElementById("app").innerHTML.length : -1')
    report.checks.appHtmlLength = htmlLen
    report.checks.rendered = typeof htmlLen === 'number' && htmlLen > 0
    report.checks.title = await evalInPage(wc, 'document.title')

    if (phase === '1') {
      const marker = String(process.env.EDU_SMOKE_MARKER || ('smoke-' + Date.now()))
      const back = await evalInPage(wc, '(() => { try { localStorage.setItem(' + JSON.stringify(MARKER_KEY) + ', ' + JSON.stringify(marker) + '); return localStorage.getItem(' + JSON.stringify(MARKER_KEY) + ') } catch (e) { return "ERR:" + e.message } })()')
      report.checks.marker = marker
      report.checks.wroteMarker = back === marker
      report.ok = !!report.checks.rendered && report.checks.wroteMarker
    } else {
      // ② 换一次启动：上一轮写下的记号还在吗 —— 这就是「重启后数据还在」
      const expect = String(process.env.EDU_SMOKE_EXPECT || '')
      const got = await evalInPage(wc, '(() => { try { return localStorage.getItem(' + JSON.stringify(MARKER_KEY) + ') } catch (e) { return "ERR:" + e.message } })()')
      report.checks.expect = expect
      report.checks.got = got
      report.checks.persisted = !!expect && got === expect
      report.ok = !!report.checks.rendered && report.checks.persisted
    }
  } catch (e) {
    report.error = (e && e.message) || String(e)
  }
  report.ms = Date.now() - started
  try {
    fs.writeFileSync(path.join(userDataDir(), 'smoke.json'), JSON.stringify(report, null, 2))
  } catch (_) { /* 报告写不出去也不该把进程留在那儿 */ }
  return report
}

module.exports = { runSmoke, MARKER_KEY }
