/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 辅导员工作平台 - 回答底部追问引导（2.6 AI 智能度）
 *
 * 每条回答末尾给「可以再问我…」的可点问法，让对话能往下走：
 *   · 问法模板按**意图域**给 —— 问完「考勤」顺手能问「请假/缺勤分布」，
 *     而不是甩一句万能的「还能问什么」（那种按钮点下去还是帮助页）。
 *   · 模板问法一律不带具体人名/班级 —— 它要通用、可点、现算。
 *   · 与原问题重复的问法会去掉（用户刚问过「这个月考勤怎么样」，
 *     按钮里再放「这个月考勤怎么样」就是死按钮）。
 *   · 上限 3 条：一行放得下、不喧宾夺主（ui-ux-pro-max：建议 ≤3 且可点）。
 *
 * 这一层是**纯函数、零依赖**（不引 store/路由），node 可直接测。
 */

/** 意图域 → 延伸问法（每条 {label, text}，text 是真正发出去的问题）。 */
const FOLLOWUP_TEMPLATES = {
  students: [
    { label: '查他的成绩', text: '的成绩怎么样' },
    { label: '查他的近期动态', text: '最近有什么记录' },
    { label: '查他的宿舍', text: '的宿舍和床位情况' }
  ],
  scores: [
    { label: '谁挂科最多', text: '谁挂科最多' },
    { label: '班级排名', text: '按班级排一下成绩' },
    { label: '各科平均分', text: '各科平均分是多少' }
  ],
  courses: [
    { label: '课程学分', text: '这学期课程一共多少学分' },
    { label: '挂科较多的课程', text: '哪些课程不及格人数最多' },
    { label: '课程总评', text: '这门课的平时、期末和总评怎么样' }
  ],
  attendance: [
    { label: '缺勤名单', text: '这个月谁缺勤了' },
    { label: '请假情况', text: '请假人次有多少' },
    { label: '缺勤占比', text: '各班缺勤占比怎么样' }
  ],
  talks: [
    { label: '待回访名单', text: '哪些学生待回访' },
    { label: '谈话主题', text: '最近的谈话都是什么主题' },
    { label: '谈话次数', text: '每个人谈过几次话' }
  ],
  tasks: [
    { label: '待办任务', text: '还有哪些待办任务' },
    { label: '逾期任务', text: '任务逾期情况' },
    { label: '已完成任务', text: '这个月完成了多少任务' }
  ],
  warnhelp: [
    { label: '预警名单', text: '学业预警的学生有哪些' },
    { label: '红色预警', text: '红色预警的学生有谁' },
    { label: '预警标准', text: '学业预警的标准是什么' }
  ],
  focus: [
    { label: '重点关注名单', text: '重点关注学生名单' },
    { label: '心理关注', text: '心理关注的学生有哪些' }
  ],
  alerts: [
    { label: '当前预警', text: '现在有哪些预警' },
    { label: '高风险学生', text: '哪些学生风险高' }
  ],
  worksummary: [
    { label: '本月总结', text: '帮我总结这个月的工作' },
    { label: '重点工作', text: '下阶段工作重点是什么' }
  ],
  brief: [
    { label: '本月简报', text: '本月工作简报' },
    { label: '上周简报', text: '上周工作简报' }
  ],
  summary: [
    { label: '本月简报', text: '本月工作简报' },
    { label: '本月谈话', text: '这个月谈话情况' }
  ],
  honor: [
    { label: '荣誉名单', text: '这个学期有哪些荣誉' },
    { label: '三好学生', text: '获得三好学生的有哪些' }
  ],
  finance: [
    { label: '困难认定', text: '家庭困难认定名单' },
    { label: '助学金', text: '助学金发放情况' }
  ],
  dorm: [
    { label: '卫生检查', text: '最近一次宿舍卫生检查结果' },
    { label: '混宿情况', text: '哪些宿舍是混宿' }
  ],
  comp: [
    { label: '竞赛获奖', text: '这个学期竞赛获奖情况' },
    { label: '论文专利', text: '学生论文和专利情况' }
  ],
  party: [
    { label: '党员名单', text: '党员学生有哪些' },
    { label: '团员名单', text: '团员学生有多少' }
  ],
  meeting: [
    { label: '班会记录', text: '这个月的主题班会' },
    { label: '团日活动', text: '团日活动记录' }
  ],
  psych: [
    { label: '心理摸排', text: '最近的心理摸排情况' },
    { label: '心理关注', text: '心理关注的学生有哪些' }
  ],
  stay: [{ label: '校外住宿名单', text: '校外住宿的学生有哪些' }],
  leave: [{ label: '假期去向', text: '这个假期学生去向' }],
  pcontact: [{ label: '家长联系记录', text: '最近家长联系情况' }],
  discipline: [{ label: '处分记录', text: '记过处分的学生有哪些' }],
  org: [{ label: '班委名单', text: '班委任职情况' }],
  safety: [{ label: '安全事件', text: '最近的安全事件记录' }]
}

/** 意图域没有专门问法时兜底的两条通用延伸。 */
const GENERIC_FOLLOWUPS = [
  { label: '按班级看看', text: '按班级统计一下' },
  { label: '看详细记录', text: '详细记录有哪些' }
]

/**
 * 按命中的意图域挑追问问法，最多 3 条。
 *
 * @param {string[]} ids 命中的意图 id（answerQuestion 返回的 ids）
 * @param {string} [question] 原问题（去掉与它重复的问法）
 * @param {{memory?:{items?:Array<{kind:string,value:string,count:number,at:number}>}}} [ctx]
 *   批次 8：常问记忆。只放**用户自己说过**的班级/学生（见 memoryExtract），
 *   放在候选最前面 —— 它比模板问法更贴这个人。
 * @returns {Array<{label:string,text:string}>}
 */
export function followUpsFor(ids, question = '', ctx = {}) {
  const q = String(question || '')
  /** @type {Array<{label:string, text:string}>} */
  const out = []
  const seen = new Set()
  const push = (/** @type {any} */ item) => {
    if (!item || !item.label || !item.text) return
    const t = String(item.text)
    if (q && (q.includes(t) || t.includes(q))) return // 重复问法：点了等于重问一遍
    if (seen.has(t)) return
    seen.add(t)
    out.push({ label: String(item.label), text: t })
  }

  // 批次 8：记忆外显 —— 常问的班级/学生优先，做成一句可点的问法
  const items = ctx && ctx.memory && Array.isArray(ctx.memory.items) ? ctx.memory.items : []
  const topOf = (/** @type {any} */ kind) => {
    const list = items.filter(it => it && it.kind === kind)
      .sort((a, b) => (b.count - a.count) || (b.at - a.at))
    return list[0] ? String(list[0].value || '').trim() : ''
  }
  const cls = topOf('class')
  const stu = topOf('student')
  if (cls) push({ label: `常问的 ${cls}`, text: `${cls} 的情况怎么样` })
  else if (stu) push({ label: `再看 ${stu}`, text: `${stu} 最近有什么记录` })

  const list = Array.isArray(ids) ? ids : []
  // 学生信息类回答（id=studentInfo/studentRecords）没有通用模板：
  // 追问应围绕"这个学生"展开，由调用方按人名生成（见 answer.js 的 studentFollowUps）。
  for (const id of list) {
    if (id.startsWith('student')) continue
    for (const tpl of FOLLOWUP_TEMPLATES[/** @type {keyof typeof FOLLOWUP_TEMPLATES} */ (id)] || []) push(tpl)
  }
  if (!out.length) {
    for (const g of GENERIC_FOLLOWUPS) push(g)
  }
  return out.slice(0, 3)
}

/** 学生类回答的追问：围绕某人展开（「X 的成绩」「X 的宿舍」）。 */
export function studentFollowUps(/** @type {any} */ name) {
  const n = String(name || '').trim()
  if (!n) return followUpsFor(['students'])
  return [
    { label: '查成绩', text: `${n} 的成绩怎么样` },
    { label: '查记录', text: `${n} 最近有什么记录` },
    { label: '查宿舍', text: `${n} 的宿舍和床位情况` }
  ]
}
