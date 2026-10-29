import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { isPermissionAllowed } = require('../src/main/permissionPolicy.js')

describe('主进程权限白名单（G-8）', () => {
  it('只允许剪贴板读取，其余权限一律拒绝', () => {
    expect(isPermissionAllowed('clipboard-read')).toBe(true)
    expect(isPermissionAllowed('media')).toBe(false)
    expect(isPermissionAllowed('notifications')).toBe(false)
    expect(isPermissionAllowed('geolocation')).toBe(false)
    expect(isPermissionAllowed('')).toBe(false)
  })
})
