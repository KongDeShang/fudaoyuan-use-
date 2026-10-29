/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 主进程全局传输池。每个文件内部已有有序分块队列；这里负责把多个文件
 * 叠加后的网络请求收敛到统一上限，避免 4 个附件 × 4 路并发同时争抢网卡。
 *
 * @param {{maxConcurrent?:number}} [options]
 */
function createTransferPool(options = {}) {
  const maxConcurrent = Math.max(1, Math.min(16, Number(options.maxConcurrent) || 6))
  let active = 0
  /** @type {Array<{task:()=>any,resolve:(value:any)=>void,reject:(reason:any)=>void}>} */
  const queue = []

  function drain() {
    while (active < maxConcurrent && queue.length) {
      const item = queue.shift()
      if (!item) break
      active += 1
      Promise.resolve()
        .then(item.task)
        .then(item.resolve, item.reject)
        .finally(() => {
          active -= 1
          drain()
        })
    }
  }

  /** @param {()=>any} task */
  function run(task) {
    return new Promise((resolve, reject) => {
      queue.push({ task, resolve, reject })
      drain()
    })
  }

  function snapshot() {
    return { active, queued: queue.length, maxConcurrent }
  }

  return { run, snapshot }
}

module.exports = { createTransferPool }
