import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const root = new URL('..', import.meta.url)
const read = (p) => readFileSync(new URL(p, root), 'utf8')
const home = read('src/renderer/src/views/Home.vue')
const setup = read('src/renderer/src/components/home/SetupProgress.vue')

describe('两个版本的首页引导', () => {
  it('首页挂载「继续搭建」进度卡，数据来自 homeSetup', () => {
    expect(home).toContain("import SetupProgress from '../components/home/SetupProgress.vue'")
    expect(home).toContain("import { buildHomeSetupSteps, shouldShowHomeSetup } from '../utils/homeSetup'")
    expect(home).toContain('<SetupProgress')
    expect(home).toContain('v-if="setupVisible"')
    expect(home).toContain(':steps="setupSteps"')
    expect(home).toContain('@go="navigate"')
  })

  it('首次空态按版本给不同三步，班委端不再出现成绩课表', () => {
    expect(home).toContain('const onboardingSteps = computed')
    expect(home).toContain('核对本班信息与班级职务')
    expect(home).toContain('录一次考勤或记一次谈话')
    expect(home).toContain('补充成绩与课表')
    expect(home).toContain('v-for="(step, index) in onboardingSteps"')
  })

  it('班委空态给「核对本班信息」入口，辅导员仍是设置学校与班级', () => {
    expect(home).toContain('先设置学校与班级')
    expect(home).toContain('先核对本班信息与班级职务')
  })

  it('四类空态都有下一步动作', () => {
    expect(home).toContain('去新建待办')
    expect(home).toContain('去学生档案')
    expect(home).toContain('记一次谈话')
    expect(home).toContain('去设置班级')
    expect(home).toContain('class="empty-note__action"')
  })

  it('进度卡有进度条、收起与逐项动作', () => {
    expect(setup).toContain('role="progressbar"')
    expect(setup).toContain('暂时收起')
    expect(setup).toContain('setup-progress__bar')
    expect(setup).toContain("$emit('go', step.to)")
  })
})
