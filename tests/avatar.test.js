// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { avatarFor, AI_AVATAR } from '../src/renderer/src/utils/avatar.js'

/**
 * 对话动画头像（2.3.4）：按辅导员性别区分男女，默认男；助手固定 AI 形象。
 */

describe('avatarFor（按性别取头像）', () => {
  it('女 → 女性动画头像', () => {
    expect(avatarFor('女')).toBe('/avatar-female.png')
  })

  it('男 → 男性动画头像', () => {
    expect(avatarFor('男')).toBe('/avatar-male.png')
  })

  it('未设置/其他值 → 默认男性头像', () => {
    expect(avatarFor('')).toBe('/avatar-male.png')
    expect(avatarFor(undefined)).toBe('/avatar-male.png')
    expect(avatarFor(null)).toBe('/avatar-male.png')
    expect(avatarFor('未知')).toBe('/avatar-male.png')
  })
})

describe('AI 助手头像', () => {
  it('固定为 AI 形象', () => {
    expect(AI_AVATAR).toBe('/avatar-ai.png')
  })
})
