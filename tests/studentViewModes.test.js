import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const root = new URL('..', import.meta.url)
const read = rel => readFileSync(new URL(rel, root), 'utf8')
const students = read('src/renderer/src/views/Students.vue')

describe('学生页：名单优先、卡片可选', () => {
  it('首次进入默认名单，并允许切换到档案卡片', () => {
    expect(students).toContain("return localStorage.getItem(STUDENT_VIEW_KEY) === 'cards' ? 'cards' : 'list'")
    expect(students).toContain('value="list"')
    expect(students).toContain('value="cards"')
  })

  it('名单使用 50 人分页，卡片继续使用 60 张增量渲染', () => {
    expect(students).toContain('const LIST_PAGE_SIZE = 50')
    expect(students).toContain('const CARD_PAGE_SIZE = 60')
    expect(students).toContain(':page-size="LIST_PAGE_SIZE"')
    expect(students).toContain('useIncrementalList(filteredStudents, { pageSize: CARD_PAGE_SIZE })')
  })

  it('卡片复用学生身份卡，不再在页面内堆记录和管理按钮', () => {
    expect(students).toContain("import StudentIdentityCard from '../components/student/StudentIdentityCard.vue'")
    expect(students).toContain('<StudentIdentityCard')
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
    expect(students).toContain('筛选\n                <span v-if="studentFilterCount"')
    expect(students).not.toContain('class="view-filters"')
  })
})
