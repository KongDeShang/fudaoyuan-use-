import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

/**
 * 失败提示的口径守卫（v2.5.3 批次 G）。
 *
 * "只有报错、没有出路"是最伤人的一类反馈。这里钉住几处高风险失败路径：
 * 每条都必须给**原因 + 下一步**，且新增的"下一步"文案不回退成裸报错。
 */

const root = new URL('..', import.meta.url)
const read = rel => readFileSync(new URL(rel, root), 'utf8')

const CASES = [
  ['components/input/PhotoUpload.vue', '请换一张再试'],
  ['views/Safety.vue', '可选中后逐条重试'],
  ['components/work/WorkSummaryPanel.vue', '请稍后重试'],
  ['components/import/ImportDialog.vue', '请确认文件里有表头和数据（或者换一份文件）'],
  ['components/model/ModelPanel.vue', '可切到别的页再回来重试'],
  ['utils/settingsDataSection.js', '清除失败：本机存储用不了（可能是隐私模式或磁盘只读）'],
  ['components/feedback/FeedbackDialog.vue', '发送验证码失败'],
  ['components/update/UpdateDialog.vue', '下载没能开始']
]

describe('失败提示都有原因 + 下一步', () => {
  for (const [rel, needle] of CASES) {
    it(`${rel} 里有「${needle}」`, () => {
      expect(read(`src/renderer/src/${rel}`), rel).toContain(needle)
    })
  }
})
