/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * ECharts 实例的生命周期 —— 首页两个图表共用。
 *
 * echarts 是全项目唯一"有状态的外部资源"：一个实例绑一个 DOM，用完必须
 * dispose。这一段以前在 TrendChart 和 StudentDonut 里各写了一遍，两遍都有
 * 同样的三个坑：
 *
 *  1. **异步初始化竞态（G17）**：`await import('echarts')` 之后才拿 ref。
 *     切页快的时候 import 会晚于 `onUnmounted` 返回，此时 ref 已经是 null，
 *     `echarts.init(null)` 抛 "Initialize failed: invalid dom." ——
 *     而且它是 promise 里的异常，表现为控制台的 unhandledrejection，
 *     用户那边只是"图表没出来"，没人知道为什么。更糟的是这次 init 一旦成功，
 *     它创建的实例没有任何人 dispose。
 *     这里用一个自增的 `seq` 作废过期的初始化：卸载 +1、重新初始化 +1，
 *     回来的那次发现自己的号已经过期就直接返回。
 *
 *  2. **数据一变就 dispose + init 重建**：图表会闪一下，而且每次都重新走一遍
 *     echarts 的全量解析。现在实例在就只 `setOption(option, true)`
 *     （notMerge，语义与重建一致）。
 *
 *  3. **不监听容器尺寸**：窗口 resize 好办，但**侧栏折叠**、卡片换列这类布局
 *     变化不会触发 `window.resize`，画布尺寸变了图还是旧的宽度，被拉变形。
 *     ResizeObserver 盯容器本身才是准确信号。
 *
 * @param {import('vue').Ref<HTMLElement|null>} elRef 挂载图表的容器
 * @param {() => object|null} buildOption 构造 option；返回 null 表示这次不画
 * @param {Object} [initOptions] 透传给 `echarts.init` 的第三参（如 `{ renderer }`）
 * @returns {{ chart: import('vue').ShallowRef, render: () => Promise<void> }}
 */
import { nextTick, onMounted, onUnmounted, shallowRef } from 'vue'

export function useEcharts(/** @type {any} */ elRef, /** @type {any} */ buildOption, initOptions = /** @type {any} */ ({})) {
  const chart = /** @type {import('vue').ShallowRef<any>} */ (shallowRef(null))
  // 过期令牌：每次初始化 / 卸载都 +1，用来判断"这次异步 init 还算不算数"
  let seq = 0
  /** @type {any} */
  let observer = null

  async function render() {
    if (!elRef.value) return
    if (!chart.value) {
      const mySeq = ++seq
      // 按需注册的入口（G7）：比全量 import('echarts') 省 600KB+，见 echartsSlim.js。
      // 注意取 .default —— echartsSlim 只 export default 一个命名空间对象，
      // 直接在模块命名空间上找 init 会拿到 undefined（typecheck 抓过这一手）。
      const echarts = (await import('./echartsSlim')).default
      // 等 echarts 加载的这段时间里组件可能已经卸载（切页快时经常发生），
      // 也可能又走过一轮初始化 —— 两种情况下这次的结果都必须丢掉
      if (mySeq !== seq || !elRef.value) return
      // 主题是 init 期参数（名字字符串），换主题只能重建实例，这里不做
      const { theme, ...rest } = initOptions
      chart.value = echarts.init(elRef.value, theme || undefined, rest)
    }
    const option = buildOption()
    if (option) chart.value.setOption(option, true)
  }

  const handleResize = () => chart.value?.resize()

  onMounted(() => {
    // 模板 ref 在 onMounted 里已经有了，但仍让出一帧：父组件的布局（比如
    // 卡片宽度）可能还没最终定下来，太早 init 会拿到一个错误的初始尺寸
    nextTick(render)
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(handleResize)
      if (elRef.value) observer.observe(elRef.value)
    } else {
      // 兜底：没有 ResizeObserver 的老环境只能退回窗口级监听
      window.addEventListener('resize', handleResize)
    }
  })

  onUnmounted(() => {
    seq++ // 作废还在飞的 init
    observer?.disconnect()
    observer = null
    window.removeEventListener('resize', handleResize)
    chart.value?.dispose()
    chart.value = null
  })

  return { chart, render }
}
