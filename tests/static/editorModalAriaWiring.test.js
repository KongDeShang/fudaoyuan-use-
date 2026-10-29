import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

/**
 * EditorModal 校验失败分支的 aria 接线源码守卫（E-3，从
 * tests/components/editorModalValidate.test.js 迁入）。
 *
 * jsdom 里 Element Plus 的 validate() 不 reject（见组件测试文件头说明），
 * aria 挂接发生在校验失败分支，只能源码守卫钉住接线；真浏览器行为留给 E2E。
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const src = readFileSync(join(root, 'src/renderer/src/components/modal/EditorModal.vue'), 'utf8')

describe('EditorModal 错误字段 aria 接线', () => {
  it('校验失败分支把 aria-invalid / aria-describedby 挂到控件并支持清理', () => {
    expect(src).toContain("control.setAttribute('aria-invalid', 'true')")
    expect(src).toContain("control.setAttribute('aria-describedby', msg.id)")
    expect(src).toContain('clearErrorAria()')
    expect(src).toContain('role="alert" aria-live="assertive"')
  })
})
