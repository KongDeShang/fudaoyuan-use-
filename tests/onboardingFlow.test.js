// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * 首次引导的"任务流"重排（J4）——行为在 Electron 里跑，但**次序**可以钉在源码上：
 * 这些断言对应的都是"新用户第一眼看到什么"，坏了不容易被自动发现。
 */
const here = fileURLToPath(new URL('.', import.meta.url))
const ROOT = join(here, '..')
const read = (p) => readFileSync(join(ROOT, p), 'utf8')

describe('J4 首次引导：任务流与模型步降级', () => {
  const onboarding = read('src/renderer/src/components/startup/Onboarding.vue')
  // 次序断言要落在 **steps 数组**上：模板与注释里也会出现同样的字样（例如
  // 那几行 <!-- ① ... --> 的说明），拿全文 indexOf 会比出错误的先后关系。
  const stepsSrc = onboarding.slice(onboarding.indexOf('const steps = ['))

  it('步骤顺序：认识你 → 装名单 → 看工作台 →（可选）AI，模型步在最后', () => {
    const iName = stepsSrc.indexOf('先认识你')
    const iList = stepsSrc.indexOf('把学生名单装进来')
    const iBoard = stepsSrc.indexOf('工作台是干什么的')
    const iAI = stepsSrc.indexOf('（可选）AI 与本地模型')
    expect(iName).toBeGreaterThan(-1)
    expect(iList).toBeGreaterThan(iName)
    expect(iBoard).toBeGreaterThan(iList)
    expect(iAI).toBeGreaterThan(iBoard)
  })

  it('名单步给两条路（班委三条）：批量导入中心 / 先生成演示数据看看', () => {
    expect(onboarding).toContain('导入{{ isCadre ? \'本班名单\' : \'学生名单\' }}')
    expect(onboarding).toContain("router.push('/import-center')")
    expect(onboarding).toContain('先生成演示数据看看')
    // C-2：班委端多一条「加入班长班级」，且演示只生成本班。
    expect(onboarding).toContain('加入班长班级')
    expect(onboarding).toContain('studentCount: 40')
  })

  it('模型步明说可选，且不再自称"数据大屏"', () => {
    expect(onboarding).toContain('可选：现在不装也能用规则问答')
    expect(onboarding).not.toContain('AI 数据大屏')
  })

  it('评论/反馈那一步撤了（入口在设置里，不占引导一步）', () => {
    expect(stepsSrc).not.toContain('意见反馈与自动更新')
  })
})

describe('J4 预热搬去首次打开 AI', () => {
  it('App.vue 不再在启动时预热', () => {
    expect(read('src/renderer/src/App.vue')).not.toContain('warmUpLocalModel')
  })
  it('chatSession 在会话初始化时预热（只跑一次由 warmup 模块自己保证）', () => {
    const cs = read('src/renderer/src/ai/session/init.js')
    expect(cs).toContain("from '../../utils/ai/warmup'")
    expect(cs).toContain('warmUpLocalModel()')
  })
  it('AI 空态写明"不装模型也能用"', () => {
    // 空态欢迎块已抽到 AiChatWelcome（面板里只剩对它的引用）
    expect(read('src/renderer/src/components/ai/AiChatWelcome.vue')).toContain('不装模型也能用')
  })
})
