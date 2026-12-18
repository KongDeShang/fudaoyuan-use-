import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

/**
 * A-2 / A-6：班委单班工作区永久绑定——外壳不再提供退出/换班入口。
 *
 * 5.3.1 修订：A-6 原话是"换班只能恢复出厂"，但 L-8 已经给了正常出口
 * （班内协同里的「退出班级」，先导出 .ewclass 交接包）。创建页文案随之改成
 * "加入别的班 / 换班先导出交接包" —— 这里改为断言**那段说明还在**，
 * 而不是钉死"只能恢复出厂"这个已被取代的结论。
 * 外壳（gate）那一半不变：从外壳给退出口，等于把"换班"做成一次误点。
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

  it('创建页写清换班路径（导出交接包 + 加入/退出流程）', () => {
    expect(setup).toContain('换班')
    expect(setup).toContain('交接包')
  })
})
