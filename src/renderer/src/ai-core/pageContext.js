/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 页面上下文 → 快捷问法。
 *
 * ── 为什么要有这个文件 ──────────────────────────────────────────
 * 「试试」那排按钮原来是一份**写死的**清单，六个问题在任何页面都一样。
 * 可是用户站在「考勤」页时想问的多半是考勤，站在「成绩」页时想问的多半是成绩 ——
 * 一份通用清单在最需要它的那一刻恰恰答不上"我现在该问什么"。
 *
 * 这里按路由给一组**更贴身**的问法，排在通用清单前面；不足上限的再用通用清单补齐。
 * 于是每个页面都拿得到一整排按钮，只是前面几个跟着页面走。
 *
 * ── 三条规矩 ────────────────────────────────────────────────────
 * 1. **这里只放真的答得出来的问法。** 按钮点下去落回"这个问题我暂时还答不了"
 *    比没有按钮更伤:用户会以为整排按钮都是摆设。`quickAsks.test.js` 拿真实的
 *    answerQuestion 逐条跑，兜底就红 —— 加问法时不用靠自觉。
 * 2. **顺序即优先级**，且由本文件决定，不留给调用方。调用方只传路由。
 * 3. **没有数据的问法不摆出来**（批次二 · 2A）。「谁经常缺勤」在一条考勤记录
 *    都没有时仍然答得"出来"——答的是"暂无记录"。数字没错、口径也写着，但它
 *    和"这个问题我答不了"给用户的感觉一模一样：按了两下都是空的，第三下他就
 *    不按了。所以每条问法登记自己**特有的**那份数据（`requires`），调用方把
 *    store 传进来，数据为空的那几条直接不出现。
 *    不传 store = 一律照旧全给：老调用方、单测、评测集的行为逐字不变。
 *
 * 路由 → 问法的对应是**整条路径的精确匹配**（先去掉查询串/hash/末尾斜杠）。
 * 名单里没有的页面（设置、本地模型、日志……）一律给通用清单 —— 那些页面本身
 * 没有可统计的业务数据，硬凑一条问法只会指向别处。
 */

/**
 * 通用问法。**一处定义，三处使用**：输入区上方常驻的「试试」、兜底回答里的
 * 建议按钮、以及各页面清单不足时的补齐。
 * 拆成几份就会出现"清单里写了、按钮里没有"的不一致，而用户只看得见按钮。
 */
export const DEFAULT_QUICK_ASKS = [
  { label: '成绩分析', text: '班里的成绩情况怎么样', requires: 'scores' },
  { label: '考勤情况', text: '这个月考勤怎么样', requires: 'attendance' },
  { label: '重点学生', text: '哪些学生需要重点关注', requires: 'focus' },
  { label: '心理关注', text: '有没有心理危机的学生', requires: 'psych' },
  { label: '逾期任务', text: '有多少待办任务逾期了', requires: 'tasks' },
  // 「有任意一份数据就能答」的宽泛问法用 requiresAny，不用 requires ——
  // 写成 requires 时，六份数据少一份它就消失，而它明明还有五份能说
  { label: '工作总结', text: '生成一份本月的工作总结',
    requiresAny: ['talks', 'tasks', 'warnhelp', 'focus', 'psych'] }
]

/**
 * `requires` 只登记**这条问法特有的**那份数据。
 *
 * 学生名册是所有问法共同的前提（名册空了什么也答不出来），登记进去只会让
 * 名册一旦为空、整排按钮一起消失 —— 那是另一个更显眼的问题，不该在这里
 * 被伪装成"这些问法本来就不该出现"。
 * 值可以是字符串（一份）或数组（**每一份**都要有）。
 * `requiresAny` 是"**至少有一份**"：宽泛问法（风险提醒 / 工作总结）本来就是
 * 跨栏目的汇总，少一个栏目它还能说别的，不该跟着消失。
 */

/**
 * 每个页面的贴身问法。**问法取自评测集里已经跑通的句子**（tests/fixtures/evalCorpus.js），
 * 不在这里现编 —— 现编的句子没人验证过能不能答。
 */
/** 风险提醒是跨栏目汇总：八份数据里**任意一份**有内容它就有话可说 */
const RISK_SOURCES = ['scores', 'talks', 'warnhelp', 'focus', 'attendance', 'graduate', 'discipline', 'safety']
/** 整体情况 / 班级概况 / 工作总结同理，看的是这五个栏目 */
const OVERVIEW_SOURCES = ['talks', 'tasks', 'warnhelp', 'focus', 'psych']

export const PAGE_ASKS = {
  '/home': [
    { label: '整体情况', text: '整体情况怎么样', requiresAny: OVERVIEW_SOURCES },
    { label: '风险提醒', text: '有什么风险提醒吗', requiresAny: RISK_SOURCES },
    { label: '重点学生', text: '哪些学生需要重点关注', requires: 'focus' },
    { label: '逾期任务', text: '有多少待办任务逾期了', requires: 'tasks' }
  ],
  '/students': [
    { label: '重点关注', text: '哪些学生需要重点关注', requires: 'focus' },
    { label: '班级概况', text: '班级概况', requiresAny: OVERVIEW_SOURCES },
    { label: '风险提醒', text: '有什么风险提醒吗', requiresAny: RISK_SOURCES }
  ],
  '/scores': [
    { label: '课程情况', text: '这学期课程情况怎么样', requires: 'courses' },
    { label: '成绩分析', text: '班里的成绩情况怎么样', requires: 'scores' },
    { label: '不合格人数', text: '有多少人不及格', requires: 'scores' },
    // 这一条读的是预警帮扶记录，不是成绩 —— 别按所在页面想当然地登记成 scores
    { label: '学业预警', text: '学业预警的学生有几个', requires: 'warnhelp' }
  ],
  '/warnhelp': [
    { label: '预警人数', text: '学业预警的学生有几个', requires: 'warnhelp' },
    { label: '重点关注', text: '哪些学生需要重点关注', requires: 'focus' },
    { label: '成绩分析', text: '班里的成绩情况怎么样', requires: 'scores' }
  ],
  '/attendance': [
    { label: '本月考勤', text: '这个月考勤怎么样', requires: 'attendance' },
    { label: '经常缺勤', text: '谁经常缺勤', requires: 'attendance' },
    // 两个栏目合成一句：两边都要有，少一边就只剩半句话
    { label: '考勤与谈话', text: '考勤和谈话情况', requires: ['attendance', 'talks'] }
  ],
  '/psych': [
    { label: '心理危机', text: '有没有心理危机的学生', requires: 'psych' },
    { label: '摸排结果', text: '心理摸排结果', requires: 'psych' },
    { label: '心理与关注', text: '心理和重点关注', requires: ['psych', 'focus'] }
  ],
  '/focus': [
    { label: '重点名单', text: '重点学生名单', requires: 'focus' },
    { label: '重点关注', text: '哪些学生需要重点关注', requires: 'focus' },
    { label: '心理与关注', text: '心理和重点关注', requires: ['psych', 'focus'] }
  ],
  '/tasks': [
    { label: '逾期任务', text: '有多少待办任务逾期了', requires: 'tasks' },
    { label: '完成情况', text: '任务完成情况', requires: 'tasks' },
    { label: '风险提醒', text: '有什么风险提醒吗', requiresAny: RISK_SOURCES }
  ],
  '/timetable': [
    { label: '今天的课', text: '计算机1班今天有什么课', requires: 'timetable' },
    { label: '本周学分', text: '计算机1班这学期总学分是多少', requires: 'timetable' }
  ],
  '/talks': [
    { label: '待回访', text: '有哪些谈话需要回访', requires: 'talks' },
    { label: '谈话记录', text: '谈话记录有多少', requires: 'talks' },
    { label: '谈话与回访', text: '谈话和回访情况', requires: 'talks' }
  ],
  '/graduate': [
    { label: '就业率', text: '就业率多少', requires: 'graduate' },
    { label: '未就业人数', text: '还有多少人没就业', requires: 'graduate' },
    { label: '签约情况', text: '签约情况', requires: 'graduate' }
  ],
  '/dorm': [
    { label: '宿舍检查', text: '宿舍检查情况', requires: 'dorm' },
    { label: '查寝结果', text: '查寝结果', requires: 'dorm' },
    // 页面是宿舍，但「校外住宿」读的是 stay 栏目
    { label: '校外住宿', text: '校外住宿有多少人', requires: 'stay' }
  ],
  '/stay': [
    { label: '校外住宿', text: '校外住宿有多少人', requires: 'stay' },
    { label: '宿舍检查', text: '宿舍检查情况', requires: 'dorm' }
  ],
  '/leave': [
    { label: '请假情况', text: '请假情况', requires: 'leave' },
    { label: '请假人数', text: '有多少人请假', requires: 'leave' }
  ],
  '/discipline': [
    { label: '处分情况', text: '处分情况', requires: 'discipline' },
    { label: '处分条数', text: '有多少处分记录', requires: 'discipline' }
  ],
  '/honor': [
    { label: '评优情况', text: '评优情况', requires: 'honor' },
    { label: '荣誉奖励', text: '荣誉奖励有多少', requires: 'honor' }
  ],
  '/finance': [
    { label: '困难生', text: '困难生有几个', requires: 'finance' },
    { label: '资助情况', text: '资助情况', requires: 'finance' }
  ],
  '/pcontact': [
    { label: '家长联系', text: '家长联系记录', requires: 'pcontact' },
    { label: '联系情况', text: '联系家长的情况', requires: 'pcontact' }
  ],
  '/party': [
    { label: '党员发展', text: '党员发展情况', requires: 'party' }
  ],
  '/org': [
    { label: '班团组织', text: '班团组织情况', requires: 'org' }
  ],
  '/safety': [
    { label: '安全事件', text: '安全事件', requires: 'safety' },
    { label: '异常提醒', text: '有没有什么异常', requiresAny: RISK_SOURCES }
  ],
  '/comp': [
    { label: '竞赛获奖', text: '竞赛获奖情况', requires: 'comp' }
  ],
  '/meeting': [
    { label: '班会次数', text: '班会开了几次', requires: 'meeting' },
    { label: '班会情况', text: '主题班会情况', requires: 'meeting' }
  ],
  '/alumni': [
    { label: '往届校友', text: '往届校友情况', requires: 'alumni' }
  ],
  /**
   * 政策库（批次七 · 7D）。三条都只在**库里已经有文件**时出现（requires: 'policy'）——
   * 空库时按它们问，答的是一句"库里还没有文件"，那是句废话，不该主动请人来问。
   *
   * 这三句不在评测集里（上面那条规矩说的是"取自评测集"）。原因不是懒得补：
   * 评测集的期望 id 必须命中 DOMAINS（见 tests/eval.test.js 的校验），而政策问答
   * 的 id（policyLibrary / policyLibraryMiss）和七条制度条目一样不在词典里；
   * 往评测集塞它们要连带改命中率的基线数字，那是批次二那一摊的事。
   * 它们的答案由 tests/aiPolicyLibrary.test.js 逐条钉着。
   */
  '/policy': [
    { label: '保研条件', text: '保研的条件是什么', requires: 'policy' },
    { label: '奖学金评定', text: '奖学金评定办法是怎么规定的', requires: 'policy' },
    { label: '困难认定', text: '家庭经济困难学生的认定条件是什么', requires: 'policy' }
  ]
}

/** 一排按钮的个数上限：4 个刚好一行，"试试"本来就是给个引子用的 */
export const QUICK_ASK_LIMIT = 4

/**
 * 把路由归一成 PAGE_ASKS 的键。
 *
 * 去查询串、去 hash、去末尾斜杠；空串归一成 '/'。
 * 子路由（如 `/students/123`）**不**向父级回退：学生详情页想知道的是"这个人怎么样"，
 * 而那类问法要靠姓名指代，属于查询层还没做的部分（第 3 刀），这里给通用清单比给一份
 * 指向别的页面的问法更诚实。
 * @param {any} route
 */
export function normalizeRoute(route) {
  let s = String(route == null ? '' : route)
  const cut = s.search(/[?#]/)
  if (cut >= 0) s = s.slice(0, cut)
  if (s.length > 1 && s.endsWith('/')) s = s.replace(/\/+$/, '')
  return s || '/'
}

/**
 * 时间信号：某个日子**现在**最值得问的一句。
 *
 * 为什么值得单做一层：辅导员的活儿是按校历走的 —— 周一清积压、月初收尾、
 * 期中过预警名单、期末盯考勤。同一排按钮天天一样，就没人再看它第二眼；
 * 换上一句"今天周一，先把积压的待办清一清"，这一排才重新有用。
 *
 * 三条约束：
 *   · 问法本身**只能从已验证过的句子里挑**（见 PAGE_ASKS / DEFAULT_QUICK_ASKS），
 *     理由放在 `reason` 里 —— 时间信号是"换一句更应景的"，不是"现编一句没试过的"；
 *   · 每条信号自己登记数据依赖，没有数据就往后顺延到下一个信号（周一没有考勤数据
 *     就推不出"盯考勤"这件事）；
 *   · 信号之间**按具体程度排序**（学期节点 > 月初 > 周一）：9 月 1 日既是开学初
 *     又可能正好是周一，只有一条能上，要留最有信息量的那条。
 */
/** @type {Array<{key: string, when: (d: any) => boolean, label: string, text: string, requires?: string, requiresAny?: string[], reason: string}>} */
const TIME_SIGNALS = [
  { key: 'termStart', when: d => [2, 8].includes(d.getMonth()) && d.getDate() <= 10,
    label: '开学摸底', text: '班里的成绩情况怎么样', requires: 'scores',
    reason: '开学初，先把上学期的成绩底摸一遍' },
  { key: 'termEnd', when: d => [0, 5, 6, 11].includes(d.getMonth()),
    label: '期末考勤', text: '这个月考勤怎么样', requires: 'attendance',
    reason: '临近学期末，考勤最容易松，盯一下' },
  { key: 'midterm', when: d => [3, 10].includes(d.getMonth()),
    label: '期中提醒', text: '学业预警的学生有几个', requires: 'warnhelp',
    reason: '正值期中，预警名单该过一遍了' },
  { key: 'monthStart', when: d => d.getDate() <= 3,
    label: '月度总结', text: '生成一份本月的工作总结', requiresAny: OVERVIEW_SOURCES,
    reason: '刚进月初，适合把上个月收个尾' },
  { key: 'monday', when: d => d.getDay() === 1,
    label: '本周待办', text: '有多少待办任务逾期了', requires: 'tasks',
    reason: '今天是周一，先把积压的待办清一清' }
]

/**
 * 取某个页面该给的快捷问法。
 *
 * @param {string} route 当前路由，传 `route.path`（本项目是 hash 模式，`route.path`
 *   给的是 `/scores` 这类**不带 #** 的路径；传 `location.hash` 会带上 `#`，对不上号）
 * @param {number} [max] 最多几个，默认 QUICK_ASK_LIMIT
 * @param {Object} [ctx]
 * @param {Object} [ctx.store] appStore（或任何有同名集合的对象）。传了才按数据有无筛 ——
 *   不传就是老行为，一条不筛
 * @param {Date} [ctx.now] 传了才加时间信号。**不传就不加**：否则同一份代码在周一和
 *   周二给出不同清单，测试没法断言、用户也分不清"清单变了"和"坏了"
 * @returns {Array<{label: string, text: string, reason: string|null}>} 新数组，
 *   调用方随便改不会污染这里。`reason` 只在**为什么现在推这条**不显然时才写
 *   （目前只有时间信号写）：页面问法摆在自己页面里，再写一句"你在成绩页"是废话
 */
export function quickAsksFor(route, max = QUICK_ASK_LIMIT, ctx = {}) {
  const { store = null, now = null } = /** @type {{ store?: any, now?: any }} */ (ctx || {})
  // store 没传 = 不知道有没有数据 → 一律放行（老调用方逐字不变）
  const has = (/** @type {string} */ key) => (store ? Array.isArray(store[key]) && store[key].length > 0 : true)
  const usable = (/** @type {any} */ q) => {
    if (q.requires) {
      const need = Array.isArray(q.requires) ? q.requires : [q.requires]
      if (!need.every(has)) return false
    }
    if (q.requiresAny && !q.requiresAny.some(has)) return false
    return true
  }

  /** @type {Array<{label: string, text: string, reason: string|null}>} */
  const out = []
  const seen = new Set()
  const push = (/** @type {any} */ q) => {
    if (!q || !q.text || seen.has(q.text) || !usable(q)) return
    seen.add(q.text)
    out.push({ label: q.label, text: q.text, reason: q.reason || null })
  }

  const time = now ? TIME_SIGNALS.find(sig => sig.when(now) && usable(sig)) : null
  if (time) push(time)

  const page = (/** @type {any} */ (PAGE_ASKS))[normalizeRoute(route)] || []
  for (const q of [...page, ...DEFAULT_QUICK_ASKS]) {
    if (out.length >= max) break
    push(q)
  }
  return out
}

/** 某条路由有没有贴身问法（没有就给通用清单）。给测试和界面提示用。
 * @param {any} route
 */
export function hasPageAsks(route) {
  return !!(/** @type {any} */ (PAGE_ASKS))[normalizeRoute(route)]
}
