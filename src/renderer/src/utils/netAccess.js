/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 「连接外部网络」开关的渲染层门面（批次八 · 8A）。
 *
 * 主进程那一侧（main/netGuard.js）才是真的闸门：四条出网的路都在主进程，
 * 渲染层拦不住任何一条。这里做的是**在动作发出之前先问用户一句**，
 * 并且把"现在能不能联网"变成渲染层能读的一个响应式量。
 *
 * ## 三种调用方，三种姿势
 *
 *   · `netEnabled()`  —— 给 computed 用（同步）。设置页那一栏、资讯页的状态行、
 *     任何"要不要显示这句说明"的判断都读它。
 *   · `ensureNet(kind)` —— 给**用户刚点的那个动作**用（异步）。已开 → true；
 *     关着 → 弹窗（只这一次 / 打开并继续 / 取消）。
 *   · `netEnabled()` 直接判 —— 给**后台**用（心跳、自动补跑）。后台永远不弹窗，
 *     这是这条功能最关键的一条纪律：一个没人看着的定时器弹出一个框，
 *     用户回来时面对的是一个莫名其妙的模态，而且它可能已经在那儿挂了十分钟。
 *
 * ## 非 Electron 环境（npm run dev 的 web 预览）
 *
 * 一律当"开着"。没有主进程就没有任何一处能真的拦住请求 —— 报"关着"只会让
 * 界面显示一个拦不住任何东西的开关；报"开着"则与事实一致：那边确实没有闸门。
 * 这是整个开关唯一管不到的角落，所以它的取舍要明确写在这里而不是默默过去。
 */
import { h, reactive, readonly } from 'vue'
import { isElectron } from './ebridge'
import { getNetState, setNetEnabled as setNetEnabledBridge, grantNetOnce, onNetChanged } from './ebridge'

/** 唯一一份状态。初始值按"非 Electron 就当开着"那条取舍定。 */
const state = reactive({
  enabled: !isElectron(),
  /** 主进程有没有真的把它写进 net-pref.json（写不进去只在本次运行内有效） */
  persisted: true,
  /** 已经问过主进程一次了吗（避免每次读都 invoke） */
  loaded: false
})

export function netEnabled() {
  return state.enabled === true
}

export function netState() {
  return readonly(state)
}

/** 把主进程推/答回来的那份状态写进本地。字段缺失时保持原样，不猜。 */
/** @param {any} next */
function apply(next) {
  if (!next || typeof next !== 'object') return
  if (typeof next.enabled === 'boolean') state.enabled = next.enabled
  if (typeof next.persisted === 'boolean') state.persisted = next.persisted
  state.loaded = true
}

/** 主动问一次主进程（设置页挂载时调）。非 Electron 直接标成已加载。 */
export async function refreshNetState() {
  if (!isElectron()) {
    state.loaded = true
    return netEnabled()
  }
  try {
    const r = await getNetState()
    apply(r && r.state)
  } catch (_) {
    // 问不到就保持原样：这里**不能**顺手改成"开着"或"关着"——
    // 前者会让界面在闸门仍然生效时显示"已允许"，后者会让开关看起来自己关了。
  }
  return netEnabled()
}

/**
 * 改开关（设置页那一栏用）。返回是否成功。
 *
 * 不用 `apply` 的 `persisted` 缺失兜底：主进程那条路一定会回这份信息，
 * 回不来就是没写进磁盘，界面要如实说"重启后会回到关闭"。
 */
export async function setNetEnabled(/** @type {any} */ on) {
  const r = await setNetEnabledBridge(on === true)
  apply(r)
  if (r && typeof r.persisted === 'boolean') state.persisted = r.persisted
  return r ? r.ok !== false : false
}

/**
 * 订阅主进程的开关变化。App.vue 挂载时调一次，返回退订函数。
 *
 * 有这条推送才可能知道"主进程刚替你打开了开关"——外链的原生弹窗里
 * 选「打开并继续」就是这种情况。
 */
export function startNetWatch() {
  return onNetChanged((/** @type {any} */ next) => apply(next))
}

/** 每条动作对应的文案。第二人称、无阿拉伯数字（全仓兜底话术都守这条）。 */
const KIND_TEXT = {
  model: {
    title: '需要连接外部网络',
    body: '「下载本地模型」要从外部地址把模型文件取回来。现在「连接外部网络」是关闭的。'
  },
  update: {
    title: '需要连接外部网络',
    body: '「检查软件更新」要连到更新地址看一眼有没有新版本。现在「连接外部网络」是关闭的。'
  },
  feed: {
    title: '需要连接外部网络',
    body: '这一步要打开你填的页面、把通知抓回来。现在「连接外部网络」是关闭的。'
  },
  link: {
    title: '需要连接外部网络',
    body: '这个链接要用系统浏览器打开。现在「连接外部网络」是关闭的。'
  },
  mailto: {
    title: '需要连接外部网络',
    body: '「发送反馈建议」要调起系统邮件把内容发出去。现在「连接外部网络」是关闭的。取消的话，你写的内容还留在反馈窗口里，不会丢。'
  },
  feedback: {
    title: '需要连接外部网络',
    body: '「直接发送反馈」要由应用从中继邮箱把内容投递出去。现在「连接外部网络」是关闭的。取消的话，你写的内容还留在反馈窗口里，不会丢。'
  }
}

export function netKindText(/** @type {any} */ kind) {
  return (/** @type {any} */ (KIND_TEXT))[kind] || KIND_TEXT.link
}

/**
 * 用户刚点的这个动作能不能出网。**后台路径不许调这个**（会弹窗），
 * 后台一律用 `netEnabled()` 直接判 —— 见文件头。
 *
 * @returns {Promise<boolean>}
 */
export async function ensureNet(/** @type {any} */ kind) {
  if (netEnabled()) return true
  // 没有主进程 = 没有闸门，见文件头
  if (!isElectron()) return true

  const choice = await askNet(kind)
  if (choice === 'confirm') {
    // 「只这一次」：放行这一条，**开关保持关闭**，什么都不落盘。
    await grantNetOnce(kind)
    return true
  }
  if (choice === 'close') {
    await setNetEnabled(true)
    return true
  }
  return false
}

/**
 * 弹那个三选一的框，返回 'confirm'（只这一次）/ 'close'（打开并继续）/ 'cancel'。
 *
 * Element Plus 没有三按钮的 API，不要硬塞。做法是：消息体里挂一个
 * **内联按钮**（「打开并继续」），同时把另外两条能产生 'close' 的路
 * 全关掉 —— 于是 'close' 只可能来自那颗内联按钮，三种结果一一对应。
 * 少关任何一条（showClose / closeOnClickModal / closeOnPressEscape），
 * 'close' 就会有第二个来路，而两者要做的事**完全不同**：一个只放行这一次、
 * 开关保持关闭，另一个把开关永久打开并落盘。
 */
/**
 * 弹窗正文那个节点。**交出去的必须是 VNode，不是一个 `(h) => h(...)` 渲染函数。**
 *
 * 后者看着"更 Element Plus"，实际是错的，而且是**只在运行时才现形**的错：
 * EP 收到 `message` 是**函数**时，会把它当成 Vue 的 `default` 插槽渲染函数，
 * 并且用**一组动作句柄**去调它 —— `message({ confirm, cancel, close })`，
 * 不是把 `h` 传进来（见 node_modules/element-plus/es/components/message-box/
 * src/messageBox.mjs 里 `isFunction(props.message) ? () => props.message({…})`）。
 * 于是我们那个 `h('div', …)` 里的 `h` 实际是句柄对象 → `TypeError: h is not a
 * function`。后果是**三颗按钮一个都不出现**：弹窗压根没起来，用户点了「下载」
 * 什么反馈都没有。
 *
 * 这条错源码文本里看不出来（`(h) => h(...)` 长得完全正常），单测那一侧当时
 * 又把 `element-plus` 整个 mock 掉了，所以两边一起漏 —— 2026-10-08 在打包产物
 * 上跑探针才抓到（控制台一条 `TypeError: e is not a function`，栈在 vendor-element）。
 * 现在它是个**单独导出、能在 node 里真跑一遍**的纯函数，tests/netAccess.test.js
 * 直接 `isVNode()` 断言形状。
 */
export function netGuardMessage(/** @type {any} */ text, /** @type {any} */ onAlways) {
  return h('div', { class: 'net-guard' }, [
    h('p', { class: 'net-guard__body' }, text.body),
    h('button', {
      type: 'button',
      class: 'net-guard__always',
      onClick: onAlways
    }, '打开并继续（一直开着）')
  ])
}

/** @param {any} kind */
async function askNet(kind) {
  const { ElMessageBox } = await import('element-plus')
  const text = netKindText(kind)
  try {
    await ElMessageBox.confirm(
      netGuardMessage(text, () => ElMessageBox.close()),
      text.title,
      {
        confirmButtonText: '只这一次',
        cancelButtonText: '取消',
        type: 'warning',
        distinguishCancelAndClose: true,
        showClose: false,
        closeOnClickModal: false,
        closeOnPressEscape: false,
        customClass: 'net-guard-box'
      }
    )
    return 'confirm'
  } catch (action) {
    return action === 'close' ? 'close' : 'cancel'
  }
}
