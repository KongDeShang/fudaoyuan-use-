import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (rel) => readFileSync(fileURLToPath(new URL(`../../src/renderer/src/${rel}`, import.meta.url)), 'utf8')

describe('渲染层产品能力边界', () => {
  it('共享设置与启动外壳不直接判断 __APP_EDITION__', () => {
    const files = [
      'App.vue',
      'views/Settings.vue',
      'components/layout/WorkspaceScope.vue',
      'components/startup/StartupGate.vue',
      'components/startup/Onboarding.vue',
      'components/startup/LockScreen.vue',
      'components/startup/BootSplash.vue',
      'apps/cadre/CadreWorkspaceGate.vue'
    ]
    for (const file of files) {
      const src = read(file)
      expect(src, `${file} 应消费 PRODUCT_CAPABILITIES`).toContain('PRODUCT_CAPABILITIES')
      expect(src, `${file} 不应直接判断 edition`).not.toContain('__APP_EDITION__')
    }
  })

  it('产品能力只有一个构建期读取点', () => {
    const src = read('features/productContext.js')
    expect(src).toContain('__APP_EDITION__')
    expect(src).toContain('singleClass')
    expect(src).toContain('showLicense')
    expect(src).toContain('useCounselorOnboarding')
  })
})

