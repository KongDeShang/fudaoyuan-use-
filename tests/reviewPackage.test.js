import { describe, expect, it } from 'vitest'
import {
  buildMissingText, buildReadme, buildResultCsv, buildReviewPackagePlan,
  csvCell, csvLine, reviewMaterialDir
} from '../src/renderer/src/utils/review/reviewPackage.js'

function store(overrides = {}) {
  return {
    reviewRounds: [
      {
        id: 'rr1', module: 'honor', reviewType: '评优', className: '机械 1 班',
        term: '2026春', reviewDate: '2026-03-01', status: 'reviewed',
        committeeMembers: [{ name: '班长', role: '组长' }], notes: '公示到周五',
        participants: [
          { studentId: 's1', studentNo: '2026001', name: '张三', className: '机械 1 班', status: '参加', decision: '推荐', result: '综合第一' },
          { studentId: 's2', studentNo: '2026002', name: '李四', className: '机械 1 班', status: '请假', decision: '', result: '' }
        ]
      }
    ],
    honor: [
      { id: 'h1', studentId: 's1', studentName: '张三', title: '国家奖学金', roundId: 'rr1' },
      { id: 'h2', studentId: 's2', studentName: '李四', title: '励志奖学金', roundId: 'rr1' }
    ],
    finance: [],
    attachments: [
      { id: 'a1', ownerType: 'reviewRound', ownerId: 'rr1', category: 'reviewPhoto', name: '现场.jpg', storedName: 'p1' },
      { id: 'a2', ownerType: 'reviewRound', ownerId: 'rr1', category: 'committeeSheet', name: '签到.pdf', storedName: 'p2' },
      { id: 'a3', ownerType: 'honor', ownerId: 'h1', category: 'certificate', name: '证书.jpg', storedName: 'p3' }
    ],
    ...overrides
  }
}

describe('评议包纯生成逻辑（§8.8）', () => {
  it('csvCell 中和公式注入，并按 RFC4180 引号包裹', () => {
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)")
    expect(csvCell('+1+1')).toBe("'+1+1")
    expect(csvCell('普通文本')).toBe('普通文本')
    expect(csvCell('含,逗号')).toBe('"含,逗号"')
    expect(csvCell('含"引号')).toBe('"含""引号"')
    expect(csvLine(['=1', 'a,b'])).toBe("'=1,\"a,b\"")
  })

  it('reviewMaterialDir：评议照片/签到记录/公示落到固定目录', () => {
    expect(reviewMaterialDir('reviewPhoto')).toBe('03-现场照片')
    expect(reviewMaterialDir('committeeSheet')).toBe('02-评议表')
    expect(reviewMaterialDir('reviewRecord')).toBe('02-评议表')
    expect(reviewMaterialDir('publicity')).toBe('04-结果公示')
    expect(reviewMaterialDir('other')).toBe('04-结果公示')
  })

  it('buildResultCsv：列头固定，参与学生与决策进 CSV', () => {
    const csv = buildResultCsv(store(), store().reviewRounds[0])
    expect(csv.split('\r\n')[0]).toBe('学号,姓名,班级,参与状态,决策,结果说明,关联记录,材料完整度')
    expect(csv).toContain('2026001,张三,机械 1 班,参加,推荐,综合第一')
    expect(csv).toContain('2026002,李四,机械 1 班,请假,,')
  })

  it('buildReadme / buildMissingText / buildReviewPackagePlan 结构完整', () => {
    const s = store()
    const round = s.reviewRounds[0]
    expect(buildReadme(s, round)).toMatchObject({ title: '', reviewType: '评优', participants: expect.any(Array) })
    expect(buildMissingText(s, round)).toContain('评议包缺失清单')
    const plan = buildReviewPackagePlan(s, round)
    expect(plan.preview).toMatchObject({ participants: 2, linkedRecords: 2, materials: 2 })
    expect(plan.preview.missingBatch).toEqual(['评议记录'])
    expect(plan.entries[0]).toMatchObject({ dir: '03-现场照片' })
  })
})
