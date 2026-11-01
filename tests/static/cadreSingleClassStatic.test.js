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
import { readFileSync, readdirSync, statSync } from 'node:fs'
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

  it('「选择班级」类空态文案必须走 canPickClass 分支，不得写成静态 title/description', () => {
    const walk = (dir, out) => {
      for (const name of readdirSync(dir)) {
        const full = path.join(dir, name)
        if (statSync(full).isDirectory()) walk(full, out)
        else if (name.endsWith('.vue')) out.push(path.relative(SRC, full).split(path.sep).join('/'))
      }
      return out
    }
    const files = []
    walk(path.join(SRC, 'views'), files)
    walk(path.join(SRC, 'components'), files)
    // 班委端没有班级下拉，任何「选择班级」提示若写成静态属性就会指向一个不存在的控件。
    const bad = []
    for (const f of files) {
      const src = read(f)
      if (/(?<!:)title="[^"]*(选择班级|全部班级)[^"]*"/.test(src) ||
          /(?<!:)description="[^"]*(选择班级|全部班级)[^"]*"/.test(src)) {
        bad.push(f)
      }
    }
    expect(bad, '这些视图的「选择班级」文案没有按 canPickClass 分支').toEqual([])
  })

  it('「跨辅导员 / 其他辅导员」多班业务词只留在宿舍页，且按 singleClass 门控', () => {
    const walk = (dir, out) => {
      for (const name of readdirSync(dir)) {
        const full = path.join(dir, name)
        if (statSync(full).isDirectory()) walk(full, out)
        else if (name.endsWith('.vue')) out.push(path.relative(SRC, full).split(path.sep).join('/'))
      }
      return out
    }
    const files = []
    walk(path.join(SRC, 'views'), files)
    walk(path.join(SRC, 'components'), files)
    const bad = files.filter(f => f !== 'views/Dorm.vue' && /跨辅导员|其他辅导员/.test(read(f)))
    expect(bad, '这些视图出现了多辅导员业务词').toEqual([])
    expect(read('views/Dorm.vue'), '宿舍的跨辅导员概念没有按 singleClass 门控').toContain('!singleClass && hasOutsider')
  })

  it('首页与学生的空态文案指向「导入本班学生」', () => {
    expect(read('views/Home.vue')).toContain('导入本班学生名单')
    expect(read('views/Students.vue')).toContain('导入本班学生名单')
  })

  it('设置页对班委端开放授权与激活码；恢复出厂保持开放', () => {
    expect(read('views/Settings.vue')).toContain('isCadre: isCadreEdition')
    expect(read('views/Settings.vue')).not.toContain("['sec-license', 'action-add-class']")
    const about = read('components/settings/SettingsAboutPane.vue')
    expect(about).not.toContain('v-if="!isCadre"')
    expect(about).toContain('id="sec-license"')
    // C-8：恢复出厂卡片不再被 isCadre 隐藏。
    expect(about).toContain('id="sec-reset"')
    expect(about).not.toContain('id="sec-reset" shadow="never" class="settings-card" v-if="!isCadre"')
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

  it('首次建班只创建工作区，演示数据统一从进入后的空态入口生成', () => {
    const setup = read('apps/cadre/CadreWorkspaceSetup.vue')
    expect(setup).not.toContain('label="本班数据"')
    expect(setup).not.toContain('先用演示数据看看')
    expect(setup).not.toContain('seedDemo')
    expect(setup).not.toContain('班长主节点')
    expect(setup).not.toContain('本机局域网地址')
    expect(setup).not.toContain('加入已有班级')
  })

  it('班委端隐藏班级分类、班级列与档案抽屉入口', () => {
    expect(read('views/Discipline.vue')).toContain('v-if="!singleClass" v-model="ui.viewMode"')
    expect(read('views/Finance.vue')).toContain('v-if="!singleClass" v-model="effectiveViewMode"')
    expect(read('views/Honor.vue')).toContain('v-if="!singleClass" v-model="effectiveViewMode"')
    expect(read('views/Org.vue')).toContain('v-if="!singleClass" v-model="effectiveViewMode"')
    expect(read('views/Reviews.vue')).toContain('v-if="!singleClass" v-model="viewMode"')
    expect(read('views/Students.vue')).toContain('v-if="showClassColumns" label="班级"')
    expect(read('views/Students.vue')).toContain('const exportStudents = scopedStudents.value')
    expect(read('views/Students.vue')).toContain('.filter(c => !singleClass || c.className === workspaceClass.value)')
    expect(read('views/Focus.vue')).toContain('showClassColumns ? [{ key: \'className\'')
    expect(read('views/Students.vue')).toContain("profilePresentation === 'page'")
    expect(read('domains/students/domain.js')).toContain("path: '/students/:id'")
    expect(read('components/layout/AppSidebar.vue')).toContain('route.meta.activeMenu')
    expect(read('components/layout/AppHeader.vue')).toContain("route.name === 'StudentProfile'")
  })

  it('评议与心理时间线共享同一轨道组件，心理班委端不生成跨班柱图', () => {
    expect(read('components/review/ReviewTimelineStrip.vue')).toContain('HorizontalTimelineRail')
    expect(read('views/Psych.vue')).toContain('HorizontalTimelineRail')
    expect(read('views/Psych.vue')).toContain('if (singleClass) return []')
  })
})
