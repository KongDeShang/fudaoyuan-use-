// @ts-check
import { ElMessage } from 'element-plus'
import { useAppStore } from '../../stores/appStore'
import { demoNamesOf, maskTextForDemo } from '../../ai-core/demoMask'
import { applyExpressionPolicy } from '../../ai-core/expressionDensity'
import { expandCsvCard } from '../../ai-core/moduleExport'
import { copyText } from './helpers'

/** @param {any} msg */
export async function copyAnswer(msg) {
  // 演示模式（第 6 期）：复制按钮本身就是一个出口 —— 屏幕上打了码、剪贴板里是明文，
  // 那这个开关等于没做。这里复制**打码后的那份**。
  const store = useAppStore()
  const demoNames = demoNamesOf(store)
  const copied = applyExpressionPolicy(msg.authority || '', { density: 'off' })
  const text = demoNames.length ? maskTextForDemo(copied, demoNames) : copied
  const ok = await copyText(text)
  if (ok) ElMessage.success('已复制')
  else ElMessage.warning('复制失败，请手动选中复制')
}

/**
 * 报告页要画的卡片：把消息里的卡片过一次「该现生成的就现生成」。
 *
 * 目前只有一种需要展开：模块导出的 csv 卡片 —— 它只记了模块 id 与行数
 * （CSV 正文没进消息，否则整库写盘会被几百 KB 一份的导出撑坏，见 moduleExport
 * 的 csvCard）。展开失败时**不是丢掉卡片**，而是换成一张写明原因的文本卡片：
 * 报告页上少一块而没有任何解释，等于把"完整内容见报告页"那句话变成假话。
 *
 * 放在这里而不是组件里，因为要读 store —— 组件不直接碰 store（同 copyAnswer）。
 */
/** @param {any} cards */
export function materializeReportCards(cards) {
  const list = Array.isArray(cards) ? cards : []
  if (!list.some(c => c && c.kind === 'csv')) return list
  const store = useAppStore()
  return list.map(c => (c && c.kind === 'csv' ? expandCsvCard(store, c) : c))
}
