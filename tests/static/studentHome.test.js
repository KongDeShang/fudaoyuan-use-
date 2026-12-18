import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

/**
 * 学生「我的」首页（B2-4）源码守卫。
 *
 * 钉住三件容易复发的事：
 *   · 首页分流按角色能力而不是产品判断；
 *   · 学生首页只读（写入口都在各业务页，页面自己不走 mutation）；
 *   · 公告 / 待办 / 提交 / 申请都复用共享纯函数，不另写一套口径。
 */
const HOME_VIEW = readFileSync(new URL('../../src/renderer/src/views/Home.vue', import.meta.url), 'utf8')
const STUDENT_HOME = readFileSync(new URL('../../src/renderer/src/components/home/StudentHome.vue', import.meta.url), 'utf8')
const GATE = readFileSync(new URL('../../src/renderer/src/apps/cadre/CadreAccessGate.vue', import.meta.url), 'utf8')

describe('学生首页 · 分流', () => {
  it('Home.vue 按 viewerRole() 分流，学生只看到学生首页', () => {
    expect(HOME_VIEW).toContain('viewerRole()')
    expect(HOME_VIEW).toContain('<StudentHome v-if="isStudent" />')
    expect(HOME_VIEW).not.toContain('__APP_EDITION__')
  })

  it('登录页明确普通同学是浏览模式（仅浏览）', () => {
    expect(GATE).toContain('仅浏览')
  })
})

describe('学生首页 · 五块与共享口径', () => {
  it('五块齐全，活动报名是占位而不是假入口', () => {
    for (const title of ['公开公告', '我的待办', '我的提交', '快捷申请', '活动报名']) {
      expect(STUDENT_HOME).toContain(title)
    }
    expect(STUDENT_HOME).toContain('后续开放')
  })

  it('公告、待办、提交、申请全部复用共享纯函数', () => {
    expect(STUDENT_HOME).toContain('isAnnouncementVisibleTo')
    expect(STUDENT_HOME).toContain('isAssignedToStudent')
    expect(STUDENT_HOME).toContain('findActiveSubmission')
    expect(STUDENT_HOME).toContain('isTaskClosed')
    expect(STUDENT_HOME).toContain('applicationStatusLabel')
  })

  it('学生首页只读：不直接写业务集合，也不领先产品判断', () => {
    expect(STUDENT_HOME).not.toContain('mutation.createRecord')
    expect(STUDENT_HOME).not.toContain('mutation.updateRecord')
    expect(STUDENT_HOME).not.toContain('__APP_EDITION__')
    expect(STUDENT_HOME).not.toContain('isCadre')
  })
})
