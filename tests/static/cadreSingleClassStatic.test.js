/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

/**
 * R8 · 班委端单班 UI 简化 —— 静态守卫。
 *
 * 任何构建都能跑：业务页面不得散写产品判断、班级下拉只能通过
 * canPickClass 能力开关隐藏、空态文案指向「导入本班学生」、
 * 设置页通过 ctx 能力隐藏授权与恢复出厂。
 *
 * 行为那一半在 tests/components/cadreSingleClass.test.js（需要
 * EDU_APP_EDITION=cadre 构建）。
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/renderer/src')
const read = (p) => readFileSync(path.join(SRC, p), 'utf8')
/* ================= 静态守卫（任何构建都跑） ================= */

describe('R8 静态守卫：业务页面产品中立', () => {
  it('除设置外壳外，业务视图不出现 __APP_EDITION__ 判断', () => {
    const files = readdirSync(path.join(SRC, 'views')).filter(f => f.endsWith('.vue'))
    // Settings.vue 是共享外壳（方案 B 已确认允许带 edition/ctx）；其余业务页必须中立。
    for (const f of files) {
      if (f === 'Settings.vue') continue
      expect(read('views/' + f), f + ' 又散写了产品判断').not.toContain('__APP_EDITION__')
    }
    expect(read('views/Home.vue')).toContain('useWorkspaceContext')
  })

  it('班级下拉所在视图都消费 canPickClass 能力开关', () => {
    for (const f of [
      'Attendance.vue', 'Pcontact.vue', 'Stay.vue', 'Discipline.vue', 'Graduate.vue',
      'Focus.vue', 'Talks.vue', 'Leave.vue', 'Org.vue', 'Psych.vue', 'Dorm.vue',
      'Warnhelp.vue', 'Timetable.vue', 'Party.vue'
    ]) {
      expect(read('views/' + f), f + ' 没接单班能力开关').toContain('canPickClass')
    }
    expect(read('views/Scores.vue')).toContain('canPickClass')
    expect(read('views/Students.vue')).toContain('canPickClass')
    expect(read('components/scores/CourseView.vue')).toContain('canPickClass')
  })

  it('首页与学生的空态文案指向「导入本班学生」', () => {
    expect(read('views/Home.vue')).toContain('导入本班学生名单')
    expect(read('views/Students.vue')).toContain('导入本班学生名单')
  })

  it('设置页通过 ctx 能力隐藏授权与恢复出厂', () => {
    expect(read('views/Settings.vue')).toContain('isCadre: isCadreEdition')
    expect(read('views/Settings.vue')).toContain("'sec-license'")
    const about = read('components/settings/SettingsAboutPane.vue')
    expect(about).toContain('v-if="!isCadre"')
    expect(about).toContain('id="sec-license"')
    expect(about).toContain('id="sec-reset"')
  })

  it('课表导入的班级范围走单班锁定声明，不复制第二份班级清单', () => {
    const sheets = read('utils/dataSheets.js')
    expect(sheets).toContain('classScopeOptions')
    expect(sheets).toContain('lockedTo')
  })

  it('交接导出默认完整班级并保留 班名_日期.ewclass 文件名', () => {
    const exp = read('apps/cadre/CadreExportCenter.vue')
    expect(exp).toContain("const mode = ref('full')")
    expect(exp).toContain('.ewclass')
    expect(exp).toContain('辅导员端')
  })
})
