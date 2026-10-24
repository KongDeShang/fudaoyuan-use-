/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * 托盘 + 后台驻留（v2.3 阶段 D）。
 *
 * 用户要的是"退出后台运行后，再次点击打开 → 炫酷开机动画 → 界面锁"。
 * 而"退出后台运行"这件事，在原来 `window-all-closed → app.quit()` 的写法下
 * 根本不成立——点关闭窗口就直接退出了。所以这里先补"最小化到托盘后台驻留"：
 *   · 点窗口关闭按钮 → 不退出，`hide()` 到托盘，进程继续跑（模型常驻、采集心跳照走）；
 *   · 点托盘图标 / 托盘菜单「打开辅导员工作平台」→ 还原窗口（离开过久时先上锁再显示，
 *     见 index.js 的 restoreMainWindow；开机动画只在首次安装出现一次，不重播）；
 *   · 托盘菜单「退出」→ 真正退出（destroy 窗口后 app.quit，走 before-quit 的模型释放）。
 *
 * 托盘图标放 `src/main/assets/tray.png`：`src/main` 下的全部源码会被 electron-builder 打进
 * asar，所以开发 / 打包两条路都能从 `__dirname` 附近取到（build/ 是 buildResources，
 * **不进 asar**，不能拿来当运行时资源）。
 */

const { Tray, Menu, nativeImage } = require('electron')
const path = require('path')

/**
 * @param {Object}   options
 * @param {string}   options.productName      当前产品显示名
 * @param {()=>any}  options.getWindow        取主窗口（可能为 null / 已销毁）
 * @param {Function} options.onOpen           还原窗口（由调用方定义：按需先锁 → show+focus）
 * @param {Function} options.onQuit           真正退出
 * @returns {import('electron').Tray}
 */
function createAppTray({ productName, getWindow, onOpen, onQuit }) {
  const label = String(productName || '').trim() || '应用'
  let icon
  try {
    icon = nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray.png'))
  } catch (_) {
    icon = null
  }
  if (!icon || icon.isEmpty()) {
    // 兜底：一张 16x16 品牌蓝方块，保证托盘至少有个东西可点。
    icon = nativeImage.createFromDataURL(
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAFElEQVR4AWP4z8BQwEBAAnUUChhQAAAkkAHYx0fIhAAAAABJRU5ErkJggg=='
    )
  }

  const tray = new Tray(icon)
  tray.setToolTip(`${label} · 已驻留后台，点击打开`)

  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: `打开${label}`, click: () => onOpen() },
      { type: 'separator' },
      { label: '退出', click: () => onQuit() }
    ])
  )

  // Windows 上单击托盘图标还原窗口。macOS 上 click 语义不同但同样放行。
  tray.on('click', () => onOpen())

  return tray
}

module.exports = { createAppTray }
