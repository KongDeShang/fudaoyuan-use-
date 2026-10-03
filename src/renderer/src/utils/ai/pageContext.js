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
 * ── 两条规矩 ────────────────────────────────────────────────────
 * 1. **这里只放真的答得出来的问法。** 按钮点下去落回"这个问题我暂时还答不了"
 *    比没有按钮更伤:用户会以为整排按钮都是摆设。`quickAsks.test.js` 拿真实的
 *    answerQuestion 逐条跑，兜底就红 —— 加问法时不用靠自觉。
 * 2. **顺序即优先级**，且由本文件决定，不留给调用方。调用方只传路由。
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
  { label: '成绩分析', text: '班里的成绩情况怎么样' },
  { label: '考勤情况', text: '这个月考勤怎么样' },
  { label: '重点学生', text: '哪些学生需要重点关注' },
  { label: '心理关注', text: '有没有心理危机的学生' },
  { label: '逾期任务', text: '有多少待办任务逾期了' },
  { label: '工作总结', text: '生成一份本月的工作总结' }
]

/**
 * 每个页面的贴身问法。**问法取自评测集里已经跑通的句子**（tests/fixtures/evalCorpus.js），
 * 不在这里现编 —— 现编的句子没人验证过能不能答。
 */
export const PAGE_ASKS = {
  '/home': [
    { label: '整体情况', text: '整体情况怎么样' },
    { label: '风险提醒', text: '有什么风险提醒吗' },
    { label: '重点学生', text: '哪些学生需要重点关注' },
    { label: '逾期任务', text: '有多少待办任务逾期了' }
  ],
  '/students': [
    { label: '重点关注', text: '哪些学生需要重点关注' },
    { label: '班级概况', text: '班级概况' },
    { label: '风险提醒', text: '有什么风险提醒吗' }
  ],
  '/scores': [
    { label: '成绩分析', text: '班里的成绩情况怎么样' },
    { label: '不合格人数', text: '有多少人不及格' },
    { label: '学业预警', text: '学业预警的学生有几个' }
  ],
  '/warnhelp': [
    { label: '预警人数', text: '学业预警的学生有几个' },
    { label: '重点关注', text: '哪些学生需要重点关注' },
    { label: '成绩分析', text: '班里的成绩情况怎么样' }
  ],
  '/attendance': [
    { label: '本月考勤', text: '这个月考勤怎么样' },
    { label: '经常缺勤', text: '谁经常缺勤' },
    { label: '考勤与谈话', text: '考勤和谈话情况' }
  ],
  '/psych': [
    { label: '心理危机', text: '有没有心理危机的学生' },
    { label: '摸排结果', text: '心理摸排结果' },
    { label: '心理与关注', text: '心理和重点关注' }
  ],
  '/focus': [
    { label: '重点名单', text: '重点学生名单' },
    { label: '重点关注', text: '哪些学生需要重点关注' },
    { label: '心理与关注', text: '心理和重点关注' }
  ],
  '/tasks': [
    { label: '逾期任务', text: '有多少待办任务逾期了' },
    { label: '完成情况', text: '任务完成情况' },
    { label: '风险提醒', text: '有什么风险提醒吗' }
  ],
  '/talks': [
    { label: '待回访', text: '有哪些谈话需要回访' },
    { label: '谈话记录', text: '谈话记录有多少' },
    { label: '谈话与回访', text: '谈话和回访情况' }
  ],
  '/graduate': [
    { label: '就业率', text: '就业率多少' },
    { label: '未就业人数', text: '还有多少人没就业' },
    { label: '签约情况', text: '签约情况' }
  ],
  '/dorm': [
    { label: '宿舍检查', text: '宿舍检查情况' },
    { label: '查寝结果', text: '查寝结果' },
    { label: '校外住宿', text: '校外住宿有多少人' }
  ],
  '/stay': [
    { label: '校外住宿', text: '校外住宿有多少人' },
    { label: '宿舍检查', text: '宿舍检查情况' }
  ],
  '/leave': [
    { label: '请假情况', text: '请假情况' },
    { label: '请假人数', text: '有多少人请假' }
  ],
  '/discipline': [
    { label: '处分情况', text: '处分情况' },
    { label: '处分条数', text: '有多少处分记录' }
  ],
  '/honor': [
    { label: '评优情况', text: '评优情况' },
    { label: '荣誉奖励', text: '荣誉奖励有多少' }
  ],
  '/finance': [
    { label: '困难生', text: '困难生有几个' },
    { label: '资助情况', text: '资助情况' }
  ],
  '/pcontact': [
    { label: '家长联系', text: '家长联系记录' },
    { label: '联系情况', text: '联系家长的情况' }
  ],
  '/party': [
    { label: '党员发展', text: '党员发展情况' }
  ],
  '/org': [
    { label: '班团组织', text: '班团组织情况' }
  ],
  '/safety': [
    { label: '安全事件', text: '安全事件' },
    { label: '异常提醒', text: '有没有什么异常' }
  ],
  '/comp': [
    { label: '竞赛获奖', text: '竞赛获奖情况' }
  ],
  '/meeting': [
    { label: '班会次数', text: '班会开了几次' },
    { label: '班会情况', text: '主题班会情况' }
  ],
  '/alumni': [
    { label: '往届校友', text: '往届校友情况' }
  ]
}

/** 一排按钮的个数上限：再多就挤成两行了，而"试试"本来就是给个引子用的 */
export const QUICK_ASK_LIMIT = 6

/**
 * 把路由归一成 PAGE_ASKS 的键。
 *
 * 去查询串、去 hash、去末尾斜杠；空串归一成 '/'。
 * 子路由（如 `/students/123`）**不**向父级回退：学生详情页想知道的是"这个人怎么样"，
 * 而那类问法要靠姓名指代，属于查询层还没做的部分（第 3 刀），这里给通用清单比给一份
 * 指向别的页面的问法更诚实。
 */
export function normalizeRoute(route) {
  let s = String(route == null ? '' : route)
  const cut = s.search(/[?#]/)
  if (cut >= 0) s = s.slice(0, cut)
  if (s.length > 1 && s.endsWith('/')) s = s.replace(/\/+$/, '')
  return s || '/'
}

/**
 * 取某个页面该给的快捷问法。
 *
 * @param {string} route 当前路由，传 `route.path`（本项目是 hash 模式，`route.path`
 *   给的是 `/scores` 这类**不带 #** 的路径；传 `location.hash` 会带上 `#`，对不上号）
 * @param {number} [max] 最多几个，默认 QUICK_ASK_LIMIT
 * @returns {Array<{label: string, text: string}>} 新数组，调用方随便改不会污染这里
 */
export function quickAsksFor(route, max = QUICK_ASK_LIMIT) {
  const page = PAGE_ASKS[normalizeRoute(route)] || []
  const out = []
  const seen = new Set()
  for (const q of [...page, ...DEFAULT_QUICK_ASKS]) {
    if (!q || !q.text || seen.has(q.text)) continue
    seen.add(q.text)
    out.push({ ...q })
    if (out.length >= max) break
  }
  return out
}

/** 某条路由有没有贴身问法（没有就给通用清单）。给测试和界面提示用。 */
export function hasPageAsks(route) {
  return !!PAGE_ASKS[normalizeRoute(route)]
}
