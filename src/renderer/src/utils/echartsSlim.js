/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

/**
 * 按需注册的 echarts 入口（2.3.4 · G7）。
 *
 * 全量 `import('echarts')` 打出 1.15MB 的 vendor chunk（gzip 386KB），而本应用
 * 实际只画两种图：折线（TrendChart）与饼图（StudentDonut 环形）。
 * 改走 echarts/core + 显式注册后，没注册的图表/组件会被 tree-shake 掉。
 *
 * ⚠ 新增图表类型时在这里补一行注册 —— 忘了注册**不会报错**，只是图空白：
 *   ① 图表类：BarChart / ScatterChart / GaugeChart …（echarts/charts）
 *   ② 组件类：TitleComponent / DataZoomComponent / MarkLineComponent …（echarts/components）
 *   本应用已核对过的组件面：Grid（坐标折线）、Tooltip、Legend。雷达图（学生对比页）
 *  是手绘 SVG，不经 echarts。
 */
// @ts-check
import * as echarts from 'echarts/core'
import { BarChart, LineChart, PieChart } from 'echarts/charts'
import { GridComponent, TooltipComponent, LegendComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

echarts.use([BarChart, LineChart, PieChart, GridComponent, TooltipComponent, LegendComponent, CanvasRenderer])

export default /** @type {typeof import('echarts/core')} */ (echarts)
