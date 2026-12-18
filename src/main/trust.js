/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * IPC 的两道闸门：**来源是否可信**、**路径是否在允许的目录里**。
 *
 * 拆成独立模块是为了能被单测：它原先写在 main/index.js 的 registerIpc 里，
 * 而 index.js 一加载就要 require('electron')，于是这段安全判定从来没有被测过
 * —— 只有"打包后跑一遍看会不会崩"这一种验证方式。安全判定是最不该靠运气的那部分。
 */
const path = require('path')
const { fileURLToPath } = require('url')

/** 开发模式的渲染页地址（vite dev server）。CI 两个产品各起一个端口。 */
const DEV_ORIGIN = process.env.EDU_DEV_ORIGIN || 'http://localhost:5173'

/**
 * 这个 URL 是不是可信的渲染页。
 *
 * 开发模式：比对 origin（不比对整串）。
 * 不用 `startsWith` 比对整串：`http://localhost:5173@evil.com/` 恰好以它开头，
 * 而它真实的 origin 是 http://evil.com —— 一行"看起来对"的前缀比较就是一个绕过口子。
 *
 * 打包后：必须是 `file:` **且落在本产品自己的渲染目录里**。
 *
 * ## 为什么打包后要收窄（原先只判 `protocol === 'file:'`）
 *
 * 只判协议等于"任何本地 HTML 都算自己人"：机器上随便一个 `file:///D:/x.html`
 * 只要能出现在这个 webContents 里，它拿到的就是全套 IPC（含恢复出厂、导出）。
 * 今天很难走到（will-navigate 拦了导航、setWindowOpenHandler 全 deny、iframe 不注入
 * preload），但这条路是"哪天加了内置预览就自动打开"的那种洞 —— 判定规则必须先站住。
 *
 * `rendererDir` 缺省时**一律拒绝**（宁可开不了，也不放行来历不明的本地页面）：
 * 打包后调用方一定拿得到它（`app.isPackaged` 为真时渲染目录就是打包产物的路径）。
 *
 * @param {any} rawUrl
 * @param {{isPackaged?:boolean, devOrigin?:string, rendererDir?:string}} [o]
 * @returns {boolean}
 */
function isTrustedUrl(rawUrl, { isPackaged, devOrigin = DEV_ORIGIN, rendererDir } = {}) {
  if (!rawUrl) return false
  let u
  try {
    u = new URL(String(rawUrl))
  } catch (_) {
    return false
  }
  if (!isPackaged) {
    let dev
    try {
      dev = new URL(devOrigin)
    } catch (_) {
      return false
    }
    return u.origin === dev.origin
  }
  if (u.protocol !== 'file:') return false
  if (!rendererDir) return false
  try {
    // hash 路由（file:///…/index.html#/students）要先把 hash/query 摘掉再转路径，
    // 否则 fileURLToPath 拿到的是带 # 的一串，永远比不中。
    u.hash = ''
    u.search = ''
    return isInsideDir(fileURLToPath(u), rendererDir)
  } catch (_) {
    // 非法 file: URL（含编码过的分隔符等）——判不可信，不抛给调用方
    return false
  }
}

/**
 * 造一个 assertTrusted(event, channel)。
 *
 * 打包后只认本产品渲染目录下的 file:，开发模式只认 vite 的 origin。
 * 不通过就抛错 —— 抛错而不是静默返回，是因为静默失败会让"IPC 被拒"变成
 * 一个查不出来的空结果。
 *
 * @param {{isPackaged?:boolean, devOrigin?:string, rendererDir?:string}} [o]
 * @returns {(event:any, channel?:string) => void} 不通过就抛
 */
function createAssertTrusted({ isPackaged, devOrigin = DEV_ORIGIN, rendererDir } = {}) {
  return function assertTrusted(event, channel) {
    const url = (event && event.senderFrame && event.senderFrame.url) || (event && event.sender && event.sender.getURL && event.sender.getURL()) || ''
    if (!isTrustedUrl(url, { isPackaged, devOrigin, rendererDir })) {
      throw new Error(`拒绝来自不可信来源的 IPC 调用${channel ? `：${channel}` : ''}`)
    }
  }
}

/**
 * target 是否落在 dir 之内（含 dir 本身）。
 *
 * 必须比到分隔符，否则 `.../userData-evil` 这类**同前缀的兄弟目录**会被判为
 * "在目录里"—— 前缀比较是路径校验里最经典的那个洞。
 * 大小写与短名（8.3）不做处理：Windows 上路径比较本身就有这两处不确定性，
 * 而这里防的是"跑到目录外面去"，宁严勿宽（大小写不同只会被拒，不会放行）。
 */
/** @param {string} target
 * @param {string} dir */
function isInsideDir(target, dir) {
  if (!target || !dir) return false
  const d = path.resolve(String(dir))
  const t = path.resolve(String(target))
  return t === d || t.startsWith(d + path.sep)
}

module.exports = { createAssertTrusted, isTrustedUrl, isInsideDir, DEV_ORIGIN }
