import { describe, expect, it } from 'vitest'
import { buildPolicyCorpus, buildTokenIndex, searchPolicy } from '../src/renderer/src/utils/ai/policyIndex.js'

/**
 * P3-2-6 · 检索评测基线（BM25 侧）。
 *
 * 黄金查询集：query → 应命中的政策 chunk id。embedding 上不上，看它能否在
 * recall@3 上显著超过下面这个 BM25 基线（≥15–20 个百分点才值得那 50MB）。
 * embedding 那一路要等 P3-2-4 的 spike 通过后才接入。
 */

const store = {
  policy: [
    { id: 'p1', title: '家庭经济困难学生认定办法', category: '资助', summary: 'A 等为特别困难', content: '家庭经济困难可申请助学金，按 A/B/C 三等认定，建档立卡学生优先。' },
    { id: 'p2', title: '评优评奖实施细则', category: '评优', summary: '综合测评前 30% 可参评', content: '学年综合测评成绩前 30% 的学生可申请评优，不得有处分记录。' },
    { id: 'p3', title: '学业预警与帮扶办法', category: '学业', summary: '挂科 2 门进入预警', content: '一学期不及格课程达 2 门进入学业预警，安排学业帮扶与谈话。' },
    { id: 'p4', title: '考勤管理规定', category: '考勤', summary: '连续缺勤 3 次约谈', content: '连续缺勤 3 次由辅导员约谈，5 次报学院处理。' },
    { id: 'p5', title: '心理危机干预预案', category: '心理', summary: '高危立即报告', content: '发现自残、自杀等危机信号，立即报告并启动心理危机干预。' }
  ]
}

const GOLDEN = [
  { query: '家庭困难能申请什么资助', expect: 'policy:p1' },
  { query: '挂科几门会学业预警', expect: 'policy:p3' },
  { query: '连续缺勤怎么处理', expect: 'policy:p4' },
  { query: '学生有自残倾向怎么办', expect: 'policy:p5' },
  { query: '评优有什么条件', expect: 'policy:p2' }
]

describe('检索评测基线（BM25，P3-2-6）', () => {
  it('黄金查询集 recall@3 ≥ 0.8（BM25 基线；「家庭困难→家庭经济困难」改写是已知缺口）', () => {
    const corpus = buildPolicyCorpus(store)
    const index = buildTokenIndex(corpus)
    let hit = 0
    const misses = []
    for (const g of GOLDEN) {
      const top = searchPolicy(corpus, index, g.query, 3).map(c => c.id)
      if (top.includes(g.expect)) hit += 1
      else misses.push(g.query)
    }
    const recall = hit / GOLDEN.length
    expect(recall).toBeGreaterThanOrEqual(0.8)
    // 这条改写正是 embedding 该补的那 20%：BM25 对「家庭困难」和「家庭经济困难」
    // 的二元组重叠不够，p1 未必进 top3。
    expect(misses.length).toBeLessThanOrEqual(1)
  })
})
