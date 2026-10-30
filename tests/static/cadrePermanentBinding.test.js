import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

/**
 * A-2 / A-6：班委单班工作区永久绑定——外壳不再提供退出/换班入口，
 * 创建页明确写清换班只能恢复出厂。
 */
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const gate = readFileSync(join(root, 'src/renderer/src/apps/cadre/CadreWorkspaceGate.vue'), 'utf8')
const setup = readFileSync(join(root, 'src/renderer/src/apps/cadre/CadreWorkspaceSetup.vue'), 'utf8')

describe('班委单班永久绑定', () => {
  it('工作区外壳不再提供退出/换班入口', () => {
    expect(gate).not.toContain('退出班级')
    expect(gate).not.toContain('clearWorkspace')
    expect(gate).not.toContain('cadre-bound__bar')
  })

  it('创建页写清换班只能恢复出厂', () => {
    expect(setup).toContain('恢复出厂设置')
  })
})
