/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 诊断包 / 反馈包的**打包口径**（批次四 · 4C + 4B）。
 *
 * 三个入口（设置页的「导出诊断包」、错误弹窗的「导出诊断信息」、反馈对话框的
 * 「保存反馈包」）要交出去的是**同一份**环境画像。每处各拼一遍的下场，是
 * 排查到一半发现"从错误弹窗导出的包里没有操作日志"——而那个包是出问题时
 * 最顺手点的那个。
 *
 * 所以这里只管一件事：把"渲染层知道的那一半"凑齐。主进程补环境与目录占用，
 * 脱敏也在主进程做（见 main/desensitize.js，渲染层不碰脱敏，免得每个调用点
 * 各记一次"洗没洗"）。
 */
import { getRuntimeErrors } from './rendererErrors'
import { APP_VERSION } from './version'
import { bootTiming } from './bootTiming'

/**
 * 各模块条数。是**唯一一份**清单：设置页的数据统计卡片与诊断包里的
 * data-stats.json 用的是它 —— 界面上显示 22 项、包里只有 18 项，
 * 用户会以为导出漏了。
 */
export const DATA_STAT_ITEMS = [
  ['学生档案', 'students'],
  ['工作任务', 'tasks'],
  ['谈话记录', 'talks'],
  ['考勤记录', 'attendance'],
  ['宿舍管理', 'dorm'],
  ['假期动向', 'leave'],
  ['家长联系', 'pcontact'],
  ['校外住宿', 'stay'],
  ['记过处分', 'discipline'],
  ['学业预警', 'warnhelp'],
  ['成绩记录', 'scores'],
  ['家庭困难', 'finance'],
  ['评优榜样', 'honor'],
  ['科创竞赛', 'comp'],
  ['党团发展', 'party'],
  ['班团组织', 'org'],
  ['主题班会', 'meeting'],
  ['重点学生', 'focus'],
  ['心理摸排', 'psych'],
  ['安全事件', 'safety'],
  ['毕业生就业', 'graduate'],
  ['日程表', 'node']
]

/** 各集合的条数（只有条数，没有内容） */
/** @param {any} store */
export function dataStatsOf(store) {
  const out = /** @type {Record<string, any>} */ ({})
  for (const [label, key] of DATA_STAT_ITEMS) {
    const arr = store && store[key]
    out[label] = Array.isArray(arr) ? arr.length : 0
  }
  return out
}

/**
 * 存储状态的一句话摘要。
 *
 * 这几个标记是"卡在哪一层"最快能分辨出来的东西：db 没就绪、写入报错、
 * localStorage 配额降级 —— 三种表现都是"数据看起来不对"，但原因完全不同。
 */
/** @param {any} store */
export function storageStatusOf(store) {
  const s = store || {}
  const parts = []
  parts.push(`IndexedDB：${s.dbReady ? '已就绪' : s.dbError ? `失败（${s.dbError}）` : '未就绪'}`)
  if (s.saveError) parts.push(`最近写入失败：${s.saveError}`)
  if (s.storageDegraded) parts.push(`localStorage 降级：${s.storageDegraded}`)
  return parts.join('；')
}

/**
 * 拼出交给主进程的 payload。
 *
 * ⚠️ **不要**往这里加授权码、密钥、密码。这里送出去的每一个字段最终都会
 * 出现在用户发给别人的文件里。主进程那侧还有一道按 key 名的拦截，
 * 但那道网是为"有人手滑"准备的，不是这里可以不设防的理由。
 *
 * @param {{store?:Record<string, any>, routePath?:string, tierLabel?:string,
 *   activated?:boolean, modelInfo?:object, feedback?:object}} [p]
 *   store 是 appStore（读 logs / settings 与存储状态）；routePath 是当前页面；
 *   tierLabel 是档位名（如「标准版」）；activated 是是否已激活（布尔值，不是授权码）；
 *   modelInfo 是模型相关的少量信息；feedback 是反馈内容（带上它 → 主进程打成「反馈包」）。
 */
export function buildDiagnosticsPayload({
  store, routePath = '', tierLabel = '', activated = false, modelInfo = {}, /** @type {any} */ feedback = /** @type {any} */ (null)
} = {}) {
  return {
    version: APP_VERSION,
    tierLabel,
    activated: activated === true,
    rendererInfo: {
      version: APP_VERSION,
      route: routePath,
      storage: storageStatusOf(store),
      counts: dataStatsOf(store),
      // 启动耗时（J6）：首屏三段打点随诊断带走，"启动慢"有数据可查
      boot: bootTiming(),
      errors: plain(getRuntimeErrors())
    },
    // 日志送**原件**过去，脱敏在主进程统一做
    logs: plain((store && store.logs) || []),
    settings: plain((store && store.settings) || {}),
    modelInfo,
    feedback
  }
}

/**
 * 剥掉 Vue 的响应式外壳，换一份**结构化克隆得了**的普通数据。
 *
 * 这个函数是被一次真机实测逼出来的。第一版直接把 `store.logs` 原样交出去，
 * 单测全绿（单测里的 store 是个普通对象），界面上却是点一次失败一次：
 *
 *     导出失败：An object could not be cloned.
 *
 * 原因是 `store.logs` / `store.settings` 是 reactive 代理，而 **IPC 走的是
 * 结构化克隆，代理不是可克隆类型** —— 报错发生在 contextBridge 那一层，
 * 业务代码根本走不到，于是症状是"按钮点了没反应，只有一句报错"。
 * 单测看不见它，因为单测压根不经过 IPC。`structuredClone(payload)` 这条
 * 用例（见 tests/diagnosticsExport.test.js）就是拿它当闸门的。
 *
 * 用 JSON 往返而不是 `toRaw`：`toRaw` 只脱最外层那一层，嵌套的数组与对象
 * 仍然是代理（本项目的设置里有 `customHolidays` 这类嵌套数组）。这个取舍
 * 与 appStore 落盘时那段"深度净化"是同一个理由、同一个写法。
 *
 * 代价是 Date 会变成字符串、值为 `undefined` 的键会消失 —— 诊断包里本来
 * 存的就是能写进文本的东西，这两样都不影响读；反过来，多带一个克隆不了的
 * 代理，代价是**整个导出功能不可用**。
 */
/** @param {any} value */
function plain(value) {
  if (value == null) return value
  try {
    return JSON.parse(JSON.stringify(value))
  } catch (_) {
    // 循环引用 / 含函数的值：宁可少这一项，也别让整个导出挂掉
    return null
  }
}
