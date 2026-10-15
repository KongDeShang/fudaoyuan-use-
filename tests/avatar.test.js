// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { avatarFor, AI_AVATAR } from '../src/renderer/src/utils/avatar.js'

/**
 * 对话动画头像（2.3.4）：按辅导员性别区分男女，默认男；助手固定 AI 形象。
 *
 * ⚠️ 断言只钉**文件名后缀**，不钉完整路径（P0-7）：路径前缀来自
 * import.meta.env.BASE_URL（dev = '/'，打包 = './'）——钉死 '/' 正是
 * "打包后头像 404"那个 bug 的形态，不能把它钉回测试里。
 */

describe('avatarFor（按性别取头像）', () => {
  it('女 → 女性动画头像', () => {
    expect(avatarFor('女')).toMatch(/avatar-female\.png$/)
  })

  it('男 → 男性动画头像', () => {
    expect(avatarFor('男')).toMatch(/avatar-male\.png$/)
  })

  it('未设置/其他值 → 默认男性头像', () => {
    for (const v of ['', undefined, null, '未知']) {
      expect(avatarFor(v)).toMatch(/avatar-male\.png$/)
    }
  })
})

describe('AI 助手头像', () => {
  it('固定为 AI 形象', () => {
    expect(AI_AVATAR).toMatch(/avatar-ai\.png$/)
  })
})
