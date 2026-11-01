import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const root = new URL('..', import.meta.url)
const read = rel => readFileSync(new URL(rel, root), 'utf8')
const students = read('src/renderer/src/views/Students.vue')

describe('学生页：名单单一视图（B-9）', () => {
  it('不再提供档案卡片切换', () => {
    expect(students).not.toContain('STUDENT_VIEW_KEY')
    expect(students).not.toContain('viewMode')
    expect(students).not.toContain('value="cards"')
    expect(students).toContain('class="student-list-view"')
  })

  it('名单使用 50 人分页，不再保留卡片增量渲染', () => {
    expect(students).toContain('const LIST_PAGE_SIZE = 50')
    expect(students).toContain(':page-size="LIST_PAGE_SIZE"')
    expect(students).not.toContain('CARD_PAGE_SIZE')
    expect(students).not.toContain('useIncrementalList')
  })

  it('不再引入学生身份卡与卡片操作', () => {
    expect(students).not.toContain("import StudentIdentityCard from '../components/student/StudentIdentityCard.vue'")
    expect(students).not.toContain('<StudentIdentityCard')
    expect(students).not.toContain('student-card__dyn--clickable')
    expect(students).not.toContain("el-button link size=\"small\" @click=\"openEdit(student)\">编辑")
  })

  it('切换视图不重置筛选', () => {
    const resetWatch = students.slice(students.indexOf('watch([filterClass'), students.indexOf('watch(() => filteredStudents.value.length'))
    expect(resetWatch).not.toContain('viewMode')
  })

  it('状态/关注/标签收进统一筛选入口，并保留可移除胶囊', () => {
    expect(students).toContain("import FilterBar from '../components/common/FilterBar.vue'")
    expect(students).toContain('<FilterBar')
    expect(students).toContain('const studentFilterChips = computed')
    expect(students).toContain('@remove="removeStudentFilter"')
    expect(students).toContain('clearStudentFilters')
    expect(students).toContain('`筛选学生${studentFilterCount')
    expect(students).toContain('studentFilterChips.length')
    expect(students).not.toContain('class="view-filters"')
  })
})
