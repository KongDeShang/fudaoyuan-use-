import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import {
  analyzeDataQuality,
  applyDataQualityFix,
  buildQualityCsv,
  normalizeClassName
} from '../src/renderer/src/utils/dataQuality'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PANEL = fs.readFileSync(
  path.join(ROOT, 'src/renderer/src/components/settings/DataCheckPanel.vue'),
  'utf8'
)

function makeStore(overrides = {}) {
  const store = {
    students: [],
    alumni: [],
    talks: [],
    attendance: [],
    courses: [],
    scores: [],
    focus: [],
    psych: [],
    warnhelp: [],
    pcontact: [],
    discipline: [],
    honor: [],
    finance: [],
    compAwards: [],
    compWorks: [],
    party: [],
    org: [],
    graduate: [],
    safety: [],
    leave: [],
    stay: [],
    zongce: [],
    settings: {},
    markDirty: () => {},
    ...overrides
  }
  return store
}

describe('数据质量中心：问题识别', () => {
  it('识别课程学分、权重和成绩关联问题', () => {
    const store = makeStore({
      courses: [
        { id: 'c1', name: '高等数学', term: '', credit: '', gradeMode: 'components', usualWeight: 40, finalWeight: 50 },
        { id: 'c2', name: '大学英语', term: '2025-2026学年第一学期', credit: 2, gradeMode: 'total' }
      ],
      scores: [
        { id: 'sc1', studentName: '张伟', subject: '高等数学', score: 80 },
        { id: 'sc2', studentName: '张伟', subject: '高等数学', courseId: 'c1', score: 120, fullScore: 100 }
      ]
    })
    const { issues } = analyzeDataQuality(store)
    expect(issues.some(i => i.key === 'course-missing-term')).toBe(true)
    expect(issues.some(i => i.key === 'course-missing-credit')).toBe(true)
    expect(issues.some(i => i.key === 'course-bad-weights')).toBe(true)
    expect(issues.some(i => i.key === 'score-unlinked-course')).toBe(true)
    expect(issues.some(i => i.key === 'score-over-full')).toBe(true)
  })

  it('识别学号重复与同名同班重复', () => {
    const store = makeStore({
      students: [
        { id: 's1', name: '张伟', class: '计算机1班', studentNo: '2024001', emergencyPhone: '139', family: { count: 2 } },
        { id: 's2', name: '张伟', class: '计算机1班', studentNo: '2024001', emergencyPhone: '139', family: { count: 2 } },
        { id: 's3', name: '李娜', class: '计算机2班', studentNo: '2024002', emergencyPhone: '139', family: { count: 2 } }
      ]
    })
    const { issues } = analyzeDataQuality(store)
    expect(issues.some(i => i.key === 'duplicate-student-no' && i.count === 1)).toBe(true)
    expect(issues.some(i => i.key === 'duplicate-name-class' && i.count === 1)).toBe(true)
  })

  it('缺字段按类别列出，并带可定位的学生', () => {
    const store = makeStore({
      students: [
        { id: 's1', name: '张伟', class: '计算机1班', studentNo: '', emergencyPhone: '', family: null }
      ]
    })
    const { issues } = analyzeDataQuality(store)
    const no = issues.find(i => i.key === 'missing-student-no')
    expect(no.count).toBe(1)
    expect(no.examples[0].query.profile).toBe('s1')
    expect(issues.some(i => i.key === 'missing-emergency')).toBe(true)
    expect(issues.some(i => i.key === 'missing-family')).toBe(true)
  })

  it('班级名写法可归一，并能安全修复', () => {
    expect(normalizeClassName('计算机 １ 班')).toBe('计算机1班')
    expect(normalizeClassName('机械二班')).toBe('机械2班')
    const store = makeStore({
      students: [
        { id: 's1', name: '张伟', class: '计算机 1 班', studentNo: '1', emergencyPhone: '139', family: { count: 2 } },
        { id: 's2', name: '李娜', class: '计算机1班', studentNo: '2', emergencyPhone: '139', family: { count: 2 } },
        { id: 's3', name: '王芳', class: '计算机1班', studentNo: '3', emergencyPhone: '139', family: { count: 2 } }
      ]
    })
    const { issues } = analyzeDataQuality(store)
    const issue = issues.find(i => i.fixKey === 'normalize-class')
    expect(issue).toBeTruthy()
    const result = applyDataQualityFix(store, issue)
    expect(result.changed).toBe(1)
    expect(store.students[0].class).toBe('计算机1班')
  })

  it('班委单班工作区会提示工作区外学生，但不会自动改写', () => {
    const store = makeStore({
      students: [
        { id: 's1', name: '张伟', class: '机械2401班', studentNo: '1' },
        { id: 's2', name: '李娜', class: '机械2402班', studentNo: '2' }
      ],
      settings: { cadreWorkspace: { name: '机械2401班', classId: 'cls_1' } }
    })
    const { issues } = analyzeDataQuality(store)
    const issue = issues.find(i => i.key === 'cadre-outside-workspace-student')
    expect(issue).toMatchObject({
      count: 1,
      manual: true,
      category: '单班范围'
    })
    expect(issue.examples[0].query.profile).toBe('s2')
    expect(store.students[1].class).toBe('机械2402班')
  })

  it('民族/年级写法只做无歧义归一', () => {
    const store = makeStore({
      students: [
        { id: 's1', name: '张伟', class: '计算机1班', studentNo: '1', emergencyPhone: '139', family: { count: 2 }, nation: '汉', grade: '2024' }
      ]
    })
    const { issues } = analyzeDataQuality(store)
    const nation = issues.find(i => i.fixKey === 'normalize-nation')
    const grade = issues.find(i => i.fixKey === 'normalize-grade')
    expect(nation).toBeTruthy()
    expect(grade).toBeTruthy()
    applyDataQualityFix(store, nation)
    applyDataQualityFix(store, grade)
    expect(store.students[0].nation).toBe('汉族')
    expect(store.students[0].grade).toBe('2024级')
  })

  it('无主记录可走安全回填，并返回变更清单', () => {
    const store = makeStore({
      students: [{ id: 's1', name: '张伟', class: '计算机1班', studentNo: '1', emergencyPhone: '139', family: { count: 2 } }],
      talks: [{ id: 't1', studentName: '张伟', topic: '学业' }]
    })
    const { issues } = analyzeDataQuality(store)
    const orphan = issues.find(i => i.fixKey === 'backfill-relations')
    expect(orphan).toBeTruthy()
    const result = applyDataQualityFix(store, orphan)
    expect(result.changed).toBe(1)
    expect(result.changes[0].recordId).toBe('t1')
    expect(store.talks[0].studentId).toBe('s1')
  })

  it('自定义字段冲突只展示，不自动迁移定义', () => {
    const store = makeStore({
      settings: {
        studentCustomFields: [
          { key: 'cf_a', label: '特长' },
          { key: 'cf_b', label: '特长' }
        ]
      },
      students: [{ id: 's1', name: '张伟', class: '计算机1班', customFields: { cf_x: '篮球' } }]
    })
    const { issues } = analyzeDataQuality(store)
    const conflict = issues.find(i => i.key === 'custom-field-label-conflict')
    const unregistered = issues.find(i => i.key === 'custom-field-unregistered')
    expect(conflict).toBeTruthy()
    expect(unregistered).toBeTruthy()
    const result = applyDataQualityFix(store, conflict)
    expect(result.ok).toBe(false)
    expect(result.reason).toContain('只展示')
  })

  it('问题清单可导出为 CSV', () => {
    const { issues } = analyzeDataQuality(makeStore({
      students: [{ id: 's1', name: '张伟', class: '', studentNo: '', emergencyPhone: '', family: null }]
    }))
    const csv = buildQualityCsv(issues)
    expect(csv.startsWith('\ufeff')).toBe(true)
    expect(csv).toContain('严重度,类别,问题')
    expect(csv).toContain('学号未填写')
  })

  it('导出报告包含同名/无主逐条明细', () => {
    const csv = buildQualityCsv([], {
      ambiguous: [{ collection: 'scores', recordId: 'sc1', name: '张伟', count: 2 }],
      orphans: [{ collection: 'talks', id: 't1', name: '查无此人' }]
    })
    expect(csv).toContain('同名记录,集合,记录ID,学生姓名,同名人数')
    expect(csv).toContain('scores,sc1,张伟,2')
    expect(csv).toContain('无主记录,集合,记录ID,姓名')
    expect(csv).toContain('talks,t1,查无此人')
  })

  it('CSV 公式注入防护：以 = 开头的示例名前置单引号', () => {
    const csv = buildQualityCsv([{
      severity: 'high', category: '重复与串档', label: '重复学生',
      count: 1, unit: '人', impact: '统计重复', detail: '需合并',
      examples: [{ label: '=WEBSERVICE("http://evil")' }]
    }])
    expect(csv).toContain("'=WEBSERVICE")
  })
})

describe('数据质量中心页面接线', () => {
  it('每个问题都能看到严重度、影响、示例与定位入口', () => {
    expect(PANEL).toContain('quality-severity')
    expect(PANEL).toContain('quality-issue__detail')
    expect(PANEL).toContain('quality-examples')
    expect(PANEL).toContain('goExample')
    expect(PANEL).toContain('SEVERITY_LABELS')
  })

  it('支持导出问题清单与安全修复，并展示修复后的变更清单', () => {
    expect(PANEL).toContain('buildQualityCsv')
    expect(PANEL).toContain('bindStudentIdToRecord')
    expect(PANEL).toContain('关联预检')
    expect(PANEL).toContain('downloadFile')
    expect(PANEL).toContain('applyDataQualityFix')
    expect(PANEL).toContain('repair-list')
    expect(PANEL).toContain('changeText')
  })

  it('合并/覆盖类问题只展示，不自动执行', () => {
    expect(PANEL).toContain('首版不自动合并学生、不覆盖字段')
  })
})

describe('T3-C3 重名/无主记录有处理入口', () => {
  it('重名问题标记 manual，每个例子都能跳到学生页', () => {
    const store = makeStore({
      students: [
        { id: 's1', name: '张伟', class: '计算机1班' },
        { id: 's2', name: '张伟', class: '计算机2班' }
      ]
    })
    const q = analyzeDataQuality(store)
    const issue = q.issues.find(i => i.key === 'ambiguous-names')
    expect(issue).toBeTruthy()
    expect(issue.manual).toBe(true)
    expect(issue.examples.length).toBeGreaterThan(0)
    expect(issue.examples.every(e => e.route === '/students')).toBe(true)
  })

  it('无主记录带 backfill fixKey 与可定位例子', () => {
    const store = makeStore({
      students: [{ id: 's1', name: '张伟' }],
      scores: [{ id: 'sc1', studentName: '查无此人' }]
    })
    const q = analyzeDataQuality(store)
    const issue = q.issues.find(i => i.key === 'orphan-scores')
    expect(issue).toBeTruthy()
    expect(issue.fixKey).toBe('backfill-relations')
    expect(issue.examples.length).toBeGreaterThan(0)
  })
})
