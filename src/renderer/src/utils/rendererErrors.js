/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 渲染层的运行期错误收集。
 *
 * 要解决的问题很具体：用户说"某页点一下没反应"或"闪一下就白屏"，
 * 而打包后的应用没有控制台可看 —— 现场的报错信息随窗口一起消失。
 * 这里把 Vue 组件错误、window 的 error / unhandledrejection 记进一个固定
 * 大小的环形缓冲，导出诊断信息时（见 Settings.vue）一并带走。
 *
 * 两点刻意的克制：
 *   · **只记最近 N 条**。这类错误一旦发生往往每帧一次（模板里抛错会连着刷），
 *     不封顶会把内存吃掉，而前 50 条里的信息量和前 5 万条是一样的。
 *   · **不弹窗、不打断**。记录本身不是给用户看的（用户看不懂栈），
 *     它不是一种"提示"，只是留给事后诊断的样本；界面照常往下降级。
 */

const MAX_ERRORS = 50

/** 环形缓冲：满了就丢最旧的，永远保留最近 MAX_ERRORS 条 */
/** @type {any[]} */
let errors = []
// 已挂钩子的目标集合。按**目标**记而不是一个全局布尔量：
// 全局标记会让"给第二个 target 装钩子"静默失效（第一个已经把它置位了），
// 这既是测试互相串味的原因，也是真实的坑 —— 边界面（如弹出窗口）各有各的 window。
const installed = new WeakSet()
let clock = () => new Date()

/**
 * 订阅"刚刚记了一条错误"（批次四 · 4B）。
 *
 * 给反馈入口用的：出错时弹一次「要不要反馈 / 导出诊断信息」。
 * 订阅者**不是**用来显示错误的 —— 这个模块的设计原则是"不弹窗、不打断"
 * （见文件头），订阅者只在它自己判断值得打断时才动，而且"每次会话只打断
 * 一次"这件事必须由订阅者自己负责（这个模块不替它记）。
 */
const listeners = new Set()

export function subscribeErrors(/** @type {any} */ cb) {
  if (typeof cb !== 'function') return () => {}
  listeners.add(cb)
  return () => listeners.delete(cb)
}

/** @param {any} entry */
function push(entry) {
  errors.push(entry)
  if (errors.length > MAX_ERRORS) errors = errors.slice(-MAX_ERRORS)
  // 订阅者报错不能反过来影响记录本身：这里已经落进缓冲区了，
  // 它是"事后能查"的唯一来源，不该被一个监听器的异常带走。
  for (const cb of listeners) {
    try {
      cb(entry)
    } catch (e) {
      console.error('[错误订阅] 监听器抛错', e)
    }
  }
}

/** 归一化：任何值都可能被 throw（字符串、对象、undefined），报告里不该出现 "[object Object]" */
/** @param {any} error */
function describe(error) {
  if (error instanceof Error) return { message: error.message, stack: error.stack }
  if (typeof error === 'string') return { message: error, stack: '' }
  try {
    return { message: JSON.stringify(error), stack: '' }
  } catch (_) {
    return { message: String(error), stack: '' }
  }
}

/**
 * 装上报错钩子。返回卸载函数。
 *
 * onError 用于把错误同时交给既有的提示链路（如 ElMessage）；缺省只在控制台留一行 ——
 * 无论有没有 onError，**记录都会发生**。这一点是刻意的：诊断信息的完整性
 * 不该取决于调用方记不记得传回调。
 *
 * @param {{onError?:Function, target?:any, now?:() => Date}} [o]
 *   onError 把错误同时交给提示链路；target 默认 window（测试里可塞假件）；now 注入时钟
 */
export function installRendererErrorHandlers({ onError, target = typeof window !== 'undefined' ? window : null, now } = {}) {
  if (now) clock = now
  if (!target) return () => {}
  if (installed.has(target)) return () => {}
  installed.add(target)

  const onWindowError = (/** @type {any} */ event) => {
    const { message, stack } = describe((event && event.error) || (event && event.message) || '未知错误')
    push({
      time: clock().toISOString(),
      source: 'window',
      message,
      stack: stack || '',
      where: `${(event && event.filename) || ''}:${(event && event.lineno) || 0}`
    })
  }

  const onRejection = (/** @type {any} */ event) => {
    const { message, stack } = describe(event && event.reason)
    push({ time: clock().toISOString(), source: 'promise', message, stack })
  }

  target.addEventListener('error', onWindowError)
  target.addEventListener('unhandledrejection', onRejection)

  return () => {
    target.removeEventListener('error', onWindowError)
    target.removeEventListener('unhandledrejection', onRejection)
    installed.delete(target)
  }
}

/**
 * 给 Vue 的 app.config.errorHandler 用。Vue 的组件错误**不会**冒泡到 window.error，
 * 没有这个钩子的话，模板/生命周期里的报错一条都收不到 —— 而那恰好是最常见的一类。
 */
export function recordVueError(/** @type {any} */ error, /** @type {any} */ instance, /** @type {any} */ info) {
  const { message, stack } = describe(error)
  push({
    time: clock().toISOString(),
    source: 'vue',
    message,
    stack,
    where: String(info || '')
  })
}

/** 记录一条由业务代码主动上报的失败（如存储写入失败） */
export function recordError(/** @type {any} */ source, /** @type {any} */ error, /** @type {any} */ extra) {
  const { message, stack } = describe(error)
  push({ time: clock().toISOString(), source: String(source || 'app'), message, stack, where: extra ? String(extra) : '' })
}

/** 取一份快照（拷贝，调用方改不动内部缓冲） */
export function getRuntimeErrors() {
  return errors.map((/** @type {any} */ e) => ({ ...e }))
}

/** 清空（测试用；界面上不提供，免得用户误点把现场清了） */
export function clearRuntimeErrors() {
  errors = []
}
