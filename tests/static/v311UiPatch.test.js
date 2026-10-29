import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * v3.1.1 UI 修补的静态守卫。
 *
 * 只钉“结构性事实”，不钉像素：
 *   · 设置只从侧栏拿掉，domain 仍注册；
 *   · 谈话页班级条在优先跟进之前；
 *   · 成绩排名表不再写死 560；
 *   · 顶栏没有铃铛/通知弹层；
 *   · 反馈不再有“问题反馈/优化建议”radio，且有截图区。
 */

const src = (path) => readFileSync(fileURLToPath(new URL('../../src/renderer/src/' + path, import.meta.url)), 'utf8')

describe('v3.1.1 UI 修补静态守卫', () => {
  it('设置域标记 sidebarHidden，侧栏不再重复一行设置', () => {
    expect(src('domains/settings/domain.js')).toContain('sidebarHidden: true')
  })

  it('谈话页按班级条在优先跟进之前', () => {
    const talks = src('views/Talks.vue')
    const strip = talks.indexOf('talk-class-strip')
    const board = talks.indexOf('talk-followup-board')
    expect(strip).toBeGreaterThan(-1)
    expect(board).toBeGreaterThan(-1)
    expect(strip).toBeLessThan(board)
  })

  it('成绩排名表不再写死 max-height=560', () => {
    const scores = src('views/Scores.vue')
    // 排名表（6 张）不再写死；详情抽屉那张可保留 560。
    // OS-3 之后三张「专业排名」换成 MajorRankTable 虚拟滚动，高度改由 :height 传入，
    // 所以两种写法都要算——判据是「都用同一个响应式高度」，不是「都写成 max-height」。
    expect(scores).not.toContain('max-height="560" row-class-name="clickable-row"')
    expect(scores).toContain('scoreRankMaxHeight')
    const maxHeightUses = (scores.match(/:max-height="scoreRankMaxHeight"/g) || []).length
    const componentHeightUses = (scores.match(/:height="scoreRankMaxHeight"/g) || []).length
    expect(maxHeightUses + componentHeightUses).toBeGreaterThanOrEqual(6)
  })

  it('顶栏没有通知铃铛/弹层', () => {
    const header = src('components/layout/AppHeader.vue')
    expect(header).not.toContain('notify-panel')
    expect(header).not.toContain('<Bell')
    expect(header).not.toContain('notifyCenter')
  })

  it('反馈合并为单表单，并提供共享截图组件', () => {
    const about = src('components/settings/SettingsAboutPane.vue')
    expect(about).not.toContain('feedbackKind')
    expect(about).not.toContain('feedback-kind')
    expect(about).toContain('<SupportFeedbackDialog')
    const shared = src('components/feedback/SupportFeedbackDialog.vue')
    expect(shared).toContain('<FeedbackScreenshots v-model="screenshots" />')
    expect(shared).toContain('screenshots: [...screenshots.value]')
    const shots = src('components/feedback/FeedbackScreenshots.vue')
    expect(shots).toContain('feedback-shots')
    expect(shots).toContain('canAddScreenshot')

    const dialog = src('components/feedback/FeedbackDialog.vue')
    expect(dialog).toContain('<FeedbackScreenshots v-model="form.screenshots" />')
    expect(dialog).toContain('screenshots: [...form.screenshots]')
    expect(dialog).toContain('screenshotCount: form.screenshots.length')
  })
})
