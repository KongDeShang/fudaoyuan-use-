/* ==================================================
 * 教育工作台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

/**
 * P14 学生画像标签体系
 *
 * 基于全平台数据自动为学生打「画像标签」：
 * 挂科 / 补考重修 / 心理关注 / 贫困认定 / 获奖 / 班干部 / 宿舍长 / 校外住宿 / 处分 / 待回访
 *
 * · 标签类型映射 el-tag type（danger / warning / success / primary / info）
 * · 同一学生同一类标签只出一个（去重），卡片上最多展示 4 个，其余折叠为 +N
 */
import { latestOf, scoreRatio, PASS_RATIO } from './scoreStats'

const TAG_DEFS = [
  { key: 'fail', label: '挂科', type: 'danger', sort: 0 },
  { key: 'retake', label: '补考/重修', type: 'warning', sort: 1 },
  { key: 'psych', label: '心理关注', type: 'danger', sort: 2 },
  { key: 'poor', label: '贫困认定', type: 'warning', sort: 3 },
  { key: 'honor', label: '获奖', type: 'success', sort: 4 },
  { key: 'cadre', label: '班干部', type: 'primary', sort: 5 },
  { key: 'dormhead', label: '宿舍长', type: 'primary', sort: 6 },
  { key: 'outside', label: '校外住宿', type: 'info', sort: 7 },
  { key: 'discipline', label: '处分', type: 'danger', sort: 8 },
  { key: 'followup', label: '待回访', type: 'warning', sort: 9 }
]

const DEF_BY_KEY = {}
for (const d of TAG_DEFS) DEF_BY_KEY[d.key] = d

/** 计算单个学生的画像标签（按严重度排序）。 */
export function studentTags (store, student) {
  if (!store || !student) return []
  const name = student.name
  const hit = new Set()
  const found = []

  // 1) 挂科 / 补考重修（成绩：取每科最新记录判不及格；有任何补考/重修记录即标记）
  try {
    const recs = (store.scores || []).filter(r => r.studentName === name)
    const latest = []
    const bySubject = new Map()
    for (const r of recs) {
      const key = r.subject || r.course || '未知'
      if (!bySubject.has(key)) bySubject.set(key, [])
      bySubject.get(key).push(r)
    }
    for (const list of bySubject.values()) latest.push(latestOf(list))
    if (latest.some(r => r && (scoreRatio(r) < PASS_RATIO))) hit.add('fail')
    if (recs.some(r => /补考|重修/.test(r.examName || ''))) hit.add('retake')
  } catch (_) { /* 成绩缺失不打断 */ }

  // 2) 心理关注（心理摸排 crisis 或 关注名单 L1+ 且类别心理）
  try {
    const psychHit = (store.psych || []).some(p => (p.studentName || p.student_name) === name &&
      (p.riskLevel === '危机' || p.mood === '雨' || p.crisis))
    const focusHit = (store.focus || []).some(f => (f.studentName || f.student_name) === name &&
      f.level && f.level !== 'L0' && (f.category === '心理' || f.category === '心理危机'))
    if (psychHit || focusHit) hit.add('psych')
  } catch (_) {}

  // 3) 贫困认定
  try {
    if ((store.finance || []).some(f => f.studentName === name && f.level && f.level !== '无' && f.level !== '未认定')) hit.add('poor')
  } catch (_) {}

  // 4) 获奖（荣誉 / 科创获奖 / 科创成果）
  //
  // 这里原先读的是 store.scholarship 与 store.competition —— 两个**store 上根本
  // 不存在**的键（见 stores/appStore.js 导出的集合表）。因为每一步都写了 `|| []`
  // 兜底，它既不报错也不抛，只是「获奖」这个标签**永远数不到科创那两类记录**
  // （评审 0.7）。真实集合名是 compAwards / compWorks。
  try {
    const h = (store.honor || []).some(x => x.studentName === name)
    const a = (store.compAwards || []).some(x => x.studentName === name)
    const w = (store.compWorks || []).some(x => x.studentName === name)
    if (h || a || w) hit.add('honor')
  } catch (_) {}

  // 5) 班干部 / 宿舍长
  try {
    if ((store.org || []).some(o => o.studentName === name && o.position)) hit.add('cadre')
    if ((store.dorm || []).some(d => d.head === name)) hit.add('dormhead')
  } catch (_) {}

  // 6) 校外住宿中
  try {
    if ((store.stay || []).some(x => x.studentName === name && x.status === '校外住宿')) hit.add('outside')
  } catch (_) {}

  // 7) 处分
  try {
    if ((store.discipline || []).some(x => x.studentName === name)) hit.add('discipline')
  } catch (_) {}

  // 8) 待回访（谈话需回访且逾期）
  try {
    const today = new Date().toISOString().slice(0, 10)
    if ((store.talks || []).some(t => t.studentName === name && t.followUp && !t.followUpDone && t.followUpDate && t.followUpDate < today)) hit.add('followup')
  } catch (_) {}

  for (const k of hit) found.push(DEF_BY_KEY[k])
  return found.sort((a, b) => a.sort - b.sort)
}

/** 按标签筛选学生（标签 key → 判定函数）。 */
export function studentHasTag (store, student, tagKey) {
  return studentTags(store, student).some(t => t.key === tagKey)
}

export { TAG_DEFS }
