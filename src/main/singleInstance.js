/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * 单实例锁。
 *
 * 不加锁的后果不是"多开一个窗口"这么轻：
 *   · 两个实例各自持有一份 IndexedDB 连接、各自的防抖保存定时器，同时往同一个库
 *     上写 —— 后写的那份拿自己读到的旧值当合并底稿，把另一份刚写的整库盖掉，
 *     用户看到"刚录的东西没了"，而且**没有任何报错**（appStore 的合并逻辑本身没错，
 *     错在同时有两个人在改）；
 *   · 备份目录的轮转（20 份 + 最新备份.json）两边同时做，会互相删掉对方刚写的文件；
 *   · 本地模型是独占内存的 mmap，两个进程加载同一份 gguf 轻则各慢一倍、重则失败。
 *
 * 拆成独立模块的理由和 main/trust.js 一样：index.js 一加载就要 require('electron')，
 * 所以写在里面的判断只能靠"打包后跑一遍"来验。这里的判断有分支（拿到锁/没拿到），
 * 正是需要单测的那种。
 *
 * 锁的粒度是 **userData 目录**，所以用 `--user-data-dir=` 单独起一个 profile 的
 * 探针与安装自检不受影响 —— 它们本来就是各自一个 profile 跑的，不会被这个锁拦掉。
 */

/**
 * @param {Object}   options
 * @param {Object}   options.app        Electron 的 app（只用到 quit / requestSingleInstanceLock / on）
 * @param {Function} options.getWindow  返回主窗口（可能还没建出来，或已经销毁）
 * @param {Function} [options.onFocused] 窗口已被带到前台后回调（阶段D：重播开机动画→界面锁）
 * @returns {{gotLock: boolean}} gotLock 为 false 时调用方**不应**再注册任何东西
 */
function createSingleInstanceGuard({ app, getWindow, onFocused }) {
  const appAny = /** @type {any} */ (app)
  const gotLock = appAny.requestSingleInstanceLock()

  if (!gotLock) {
    // 第二个实例立刻退出。这里不是"弹个提示说已经有窗口了"——用户多半就是
    // 没找到那个窗口又点了一次图标，弹窗只会再多一层没用的东西。
    appAny.quit()
    return { gotLock: false }
  }

  appAny.on('second-instance', () => {
    const win = getWindow()
    // 窗口可能还没建出来（第二次双击发生在首个实例刚启动、whenReady 还没跑完时），
    // 也可能已经被用户关掉了。两种都只是"没什么可叫到前面的"。
    if (!win || (typeof win.isDestroyed === 'function' && win.isDestroyed())) return
    // 最小化时 show() 不会把它还原回来，必须先 restore()。
    if (typeof win.isMinimized === 'function' && win.isMinimized()) win.restore()
    win.show()
    win.focus()
    if (typeof onFocused === 'function') onFocused(win)
  })

  return { gotLock: true }
}

module.exports = { createSingleInstanceGuard }
