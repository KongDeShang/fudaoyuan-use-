import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

/**
 * 开机动画按产品形态区分的源码守卫：班委端不再显示「辅导员工作平台」。
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const boot = readFileSync(join(root, 'src/renderer/src/components/startup/BootSplash.vue'), 'utf8')
const lock = readFileSync(join(root, 'src/renderer/src/components/startup/LockScreen.vue'), 'utf8')

describe('开机动画 / 锁屏文案按端区分', () => {
  it('BootSplash 消费产品能力上下文，不直接判断 edition', () => {
    expect(boot).toContain('PRODUCT_CAPABILITIES.isCadre')
    expect(boot).toContain('PRODUCT_CAPABILITIES.productName')
    expect(boot).toContain('class-cadre-workbench')
    expect(boot).not.toContain('<span>辅导员工作平台</span>')
  })

  it('LockScreen 的身份首字兜底也用产品名，而不是写死辅导员', () => {
    expect(lock).toContain('displayName.value || productName')
  })
})
