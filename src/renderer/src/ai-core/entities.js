/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 辅导员工作平台 - 实体词典与同义词表
 *
 * 把"用户嘴里的词"翻译成"系统里的域"。分两层：
 *   · DOMAINS —— 32 个业务域各有哪些说法（同义词表），以及它落在哪个集合、哪个页面
 *   · termsToRegex —— 把一组词编成匹配用正则（**唯一的编译方式**）
 *
 * ── 为什么要把词从正则里搬出来 ─────────────────────────────────────
 * 原先匹配式直接写在 `answer.js` 的意图表里：`/成绩|分数|得分率|及格|优秀|平均分/`。
 * 想加个"挂科"就得改意图表、还得记住别和别的意图撞词；更要命的是**同一个域的说法
 * 散在多处**（首页 KPI 一套、AI 助手一套），谁也说不清"挂科"到底归不归成绩。
 * 现在词只写在这里一份：意图匹配、模型写查询的词表、帮助文案都从这一处取。
 *
 * ── 加词的两条规矩 ────────────────────────────────────────────────
 * 1. **同义词只加在"用户真会那么说"的词上**。别为了显得全而把近义词一网打尽
 *    —— 每多一个词就多一次误命中（见下条），而误命中的代价是答非所问。
 * 2. **跨域重复的词要想清楚归谁**。已在下面标注了已知的几组：
 *    · 「请假」归 leave（假期动向），不归 attendance（考勤）—— 请假是审批事项，
 *      缺勤才是考勤结果，两者数据在不同表里。
 *    · 「毕业」归 graduate（毕业生就业），「往届/校友」归 alumni —— 在校毕业生的
 *      就业去向和已经离校的往届生是两拨人、两张表。
 *    · 「关注」归 focus，「风险/提醒」归 alerts —— 这条是**顺序依赖**的：
 *      意图表里 focus 必须排在 alerts 前面（见 answer.js 意图表注释）。
 *    新增重叠词之前先想清楚这条，再决定顺序。
 */

/**
 * 把一组词编成匹配正则。词里的正则元字符会转义，避免「（一）」这类词把式子编坏。
 *
 * **空词表返回永不匹配的正则**，不是 `new RegExp('')` —— 后者匹配一切，
 * 是最坏的失败方式：留白的域会去截走所有别人的问题（tests/entities.test.js 钉住这条）。
 */
export function termsToRegex(/** @type {any} */ words) {
  const escaped = (words || [])
    .filter(Boolean)
    .map((/** @type {any} */ w) => String(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .filter(Boolean)
  if (!escaped.length) return /(?!)/ // 永不匹配
  // 长词在前：正则交替在同一位置会取先匹配的分支，长词优先能少踩一次
  // 「平均」抢在「平均分」前面的坑（对 test 无影响，但抽取与将来高亮要用）
  escaped.sort((/** @type {any} */ a, /** @type {any} */ b) => b.length - a.length)
  return new RegExp(escaped.join('|'))
}

/**
 * 业务域词典。
 *
 * 字段：
 *   label       页面上的名字（与 domains/<id>/domain.js 的 label 一致）
 *   route       页面路由；派生/无页面时为 null（取数层据此提示"这个没有对应页面"）
 *   collection  store 上的集合键；派生集合不在 store 上（见 schema.js 的 derived）
 *   words       同义词表 —— 用户可能怎么问
 *   askable     是否已接入「问一问」的意图表。
 *               false 不是遗漏，是**有意留白**：设置/日志/课表这类没有可统计口径，
 *               硬加一个"共 N 条记录"的回答只是凑数，反而让人以为助手什么都懂。
 */
export const DOMAINS = {
  students: {
    // 没有独立的 students 意图：「学生有多少人」由 overview（班级概况）回答，
    // 那正是它要给的数（在册人数 + 班级数）。指过来是为了让"域 → 意图"可追。
    label: '学生档案', route: '/students', collection: 'students', askable: true, servedBy: 'overview',
    words: ['学生', '学籍', '档案', '名单', '在册', '学生信息', '花名册']
  },
  scores: {
    label: '成绩管理', route: '/scores', collection: 'scores', askable: true,
    words: ['成绩', '分数', '得分率', '平均分', '及格', '优秀', '不及格', '挂科', '挂了几', '挂了多少', '补考', '绩点', '单科', '考试', '排名前', '前十', '前几']
  },
  courses: {
    label: '课程主数据', route: '/scores', collection: 'courses', askable: true,
    words: [
      '课程设置', '课程代码', '课程学分', '课程平均分', '课程及格率', '课程挂科',
      '哪些课程', '这门课', '课程成绩', '课程情况', '课程怎么样',
      '考核方式', '平时占比', '期末占比', '课程总评'
    ]
  },
  psych: {
    label: '心理摸排', route: '/psych', collection: 'psych', askable: true,
    words: ['心理', '危机', '抑郁', '焦虑', '高危', '心理测评', '摸排', '心理健康']
  },
  attendance: {
    label: '考勤管理', route: '/attendance', collection: 'attendance', askable: true,
    words: ['考勤', '出勤', '出勤率', '缺勤', '旷课', '迟到', '早退', '没来', '未到', '谁没来']
  },
  graduate: {
    label: '毕业生就业', route: '/graduate', collection: 'graduate', askable: true,
    words: ['就业', '毕业', '签约', '考研', '保研', '升学', '去向', '落实率']
  },
  talks: {
    label: '谈心谈话', route: '/talks', collection: 'talks', askable: true,
    words: ['谈话', '谈心', '约谈', '回访', '谈话记录']
  },
  tasks: {
    label: '工作任务', route: '/tasks', collection: 'tasks', askable: true,
    // 「没做完 / 没完成」是口语里最常说的那一种（「有什么没做完的事」），
    // 与「待办 / 逾期」是同一个域的不同说法
    words: ['待办', '任务', '逾期', '事项', '没做完', '没完成', '未完成']
  },
  warnhelp: {
    label: '学业预警', route: '/warnhelp', collection: 'warnhelp', askable: true,
    words: ['预警', '帮扶', '学业预警']
  },
  focus: {
    label: '重点学生', route: '/focus', collection: 'focus', askable: true,
    // 「盯」是单字词，也是这张表里唯一的单字词 —— 收它是因为辅导员确实这么说
    // （「哪些学生要盯一下」），而它只出现在"盯一下 / 盯着 / 盯防"里，
    // 没有别的域会用到。**加单字词要按这个标准想一遍**，别顺手收一堆。
    // 「重点」单字**不在词表**：它是 worksummary（工作总结）的词根 —— "工作重点"
    // 不该被 focus 抢走。要问重点关注就整词「重点关注 / 重点学生」，够用了
    words: ['重点关注', '重点学生', '关注', '一级', 'L1', '盯']
  },
  alerts: {
    // 规则告警没有独立页面，入口在首页；结果由 scanAlerts 现算
    // （'规则' 已交给 alertpanel：单独问「有哪些规则」给的是规则面板，
    //  而不是当前触发的告警列表）
    label: '规则告警', route: '/', collection: 'alerts', askable: true, derived: true,
    words: ['告警', '提醒', '风险', '异常']
  },
  alertpanel: {
    // 预警规则面板：规则的"定义清单"，与 alerts（当前触发哪些告警）互补
    label: '预警规则', route: '/', collection: 'alerts', askable: true, derived: true,
    words: ['预警规则', '告警规则', '规则面板', '规则清单', '规则说明', '规则都是', '规则怎么', '有哪些规则']
  },
  summary: {
    label: '本月总结', route: null, collection: null, askable: true, broad: true,
    words: ['总结', '报告', '概况', '整体情况', '工作小结']
  },
  // 工作简报（任务 4）：时段可选（本周/上周/本月/上月/自定义区间），多域汇总。
  // 放在 summary 之前且**非 broad** —— "工作简报"比"总结"更具体，命中优先
  brief: {
    label: '工作简报', route: null, collection: null, askable: true, derived: true,
    words: ['工作简报', '简报', '周报', '月报', '工作汇报']
  },
  // 工作总结 / 工作重点：比 summary（本月总结）更具体 —— "工作总结"同时含 summary
  // 的「总结」，但意图表里 worksummary 排前且非 broad，命中时 broad 不参与合并
  worksummary: {
    label: '工作总结', route: null, collection: null, askable: true, derived: true,
    words: ['工作总结', '工作重点', '工作要点', '阶段总结', '述职', '本月工作', '本学期工作', '工作梳理', '工作小结', '下一步工作']
  },
  overview: {
    label: '班级概况', route: null, collection: 'students', askable: true, broad: true,
    // 「班里」与「班级」同义（「最近班里怎么样」）—— 宽泛词，只在没有更具体的域时才生效
    words: ['人数', '班级', '学生', '班里']
  },

  /* ── 已接入意图表：只报条数与涉及人数（口径未登记，见 answerBuilders.js makeCountBuilder）── */
  stay: {
    label: '校外住宿', route: '/stay', collection: 'stay', askable: true,
    words: ['校外住宿', '外宿', '走读', '租房']
  },
  dorm: {
    // 词表里**没有**「住宿」：它是 stay 的词，且「住宿」单独出现时含义模糊
    // （是宿舍里住，还是校外住？）。要问宿舍就用「宿舍/寝室/公寓/查寝」。
    label: '宿舍管理', route: '/dorm', collection: 'dorm', askable: true,
    words: ['宿舍', '寝室', '公寓', '查寝']
  },
  leave: {
    label: '假期动向', route: '/leave', collection: 'leave', askable: true,
    words: ['请假', '销假', '假期', '离校', '返校', '动向']
  },
  pcontact: {
    label: '家长联系', route: '/pcontact', collection: 'pcontact', askable: true,
    words: ['家长', '家访', '家长联系', '家校']
  },
  discipline: {
    label: '记过处分', route: '/discipline', collection: 'discipline', askable: true,
    words: ['处分', '记过', '违纪', '警告处分']
  },
  honor: {
    label: '评优榜样', route: '/honor', collection: 'honor', askable: true,
    words: ['评优', '榜样', '荣誉', '奖学金', '表彰', '三好']
  },
  finance: {
    label: '家庭困难', route: '/finance', collection: 'finance', askable: true,
    words: ['家庭困难', '困难生', '资助', '助学金', '贫困', '补助']
  },
  party: {
    label: '党团发展', route: '/party', collection: 'party', askable: true,
    words: ['入党', '党员', '团员', '发展对象', '积极分子', '党团']
  },
  org: {
    label: '班团组织', route: '/org', collection: 'org', askable: true,
    words: ['班团', '班委', '团支部', '干部']
  },
  safety: {
    label: '安全事件', route: '/safety', collection: 'safety', askable: true,
    // '安全' 单字不进表：班名里就有「24安全1班」，问了会误触成安全事件
    words: ['安全事件', '安全隐患', '安全事故', '安全检查', '安全记录', '事件', '事故', '隐患', '违禁电器', '宿舍矛盾', '舍友矛盾']
  },
  comp: {
    label: '科创竞赛', route: '/comp', collection: 'comp', askable: true,
    words: ['竞赛', '科创', '比赛', '获奖']
  },
  meeting: {
    label: '主题班会', route: '/meeting', collection: 'meeting', askable: true,
    words: ['班会', '主题班会', '团日']
  },
  datahealth: {
    // 数据体检：不落在任何单集合上（体检的是全部数据），derived 由规则现算
    label: '数据体检', route: null, collection: null, derived: true, askable: true,
    words: ['数据体检', '数据健康', '数据检查', '数据完整', '数据质量', '缺什么数据']
  },
  alumni: {
    // 已知重叠：「往届毕业生」同时含 alumni 的「往届」与 graduate 的「毕业」，
    // 所以这句话会同时命中两个域并合并作答（在校毕业生的落实率 + 往届生记录数）。
    // 两者确实是"毕业生"这一个大话题的两拨人，合并给出来不算答错，故保留重叠
    // 不作特殊处理 —— 但这是**有意为之**，不是没发现（tests/answer.test.js 钉住）。
    label: '往届毕业生', route: '/alumni', collection: 'alumni', askable: true,
    words: ['往届', '校友', '往届生']
  },

  /*
   * 课表：此前是“有意留白”，因为当时只能报“共 N 条记录”。
   * 现在有按班级/学期/星期/节次/课程/学分的真实查询口径，才接入意图。
   * 词表刻意不单收“课程”（太宽），只收能明确指向课表的短语。
   */
  timetable: {
    label: '课表管理', route: '/timetable', collection: 'timetable', askable: true,
    words: [
      '课表', '课程表', '有什么课', '上什么课', '今天的课', '明天的课',
      '几点上课', '在哪上课', '在哪上', '谁教', '任课老师', '多少学分', '总学分'
    ]
  },

  /* ── 有意留白：没有可统计口径，不接意图 ── */
  policy: {
    label: '政策智库', route: '/policy', collection: 'policy', askable: false,
    words: ['政策', '文件', '制度']
  },
  logs: {
    // 操作日志：store.addLog 统一写入（AI写入/示例数据/模型管理等），
    // 本域提供 AI 查询视图（模块 5）
    label: '操作日志', route: '/logs', collection: 'logs', askable: true,
    words: ['操作日志', '日志', '操作记录', '最近做了什么', '最近干了什么', '都做了什么']
  },
  drafts: {
    // 写入草稿：确认卡被取消/字段没填全时暂存的 AI 写提案（模块 6）。
    // 无独立页面（derived 出口 = AI 查询视图），数据在 store.drafts
    label: '写入草稿', route: null, collection: 'drafts', derived: true, askable: true,
    words: ['草稿', '我的草稿', '还有草稿', '续填', '接着填']
  },
  moduleexport: {
    // 模块级导出（模块 7）：按栏目单独导出 CSV，记录行带学生标识。
    // 无独立页面（derived 出口 = AI 查询视图），数据现算。
    label: '模块导出', route: null, collection: null, derived: true, askable: true,
    words: ['导出', '导出一份', '下载数据', '模块数据']
  },
  settings: {
    label: '设置', route: '/settings', collection: null, askable: false, words: []
  }
}

/** 已接入意图表的域（answer.js 的意图表应与此集合一一对应） */
export const ASKABLE_DOMAINS = Object.entries(DOMAINS)
  .filter(([, d]) => d.askable)
  .map(([id]) => id)

/** 取某个域的同义词；未登记的域返回空数组（调用方据此不匹配，而不是猜） */
export function wordsOf(/** @type {any} */ domain) {
  const d = (/** @type {any} */ (DOMAINS))[domain]
  return d && Array.isArray(d.words) ? d.words : []
}

/** 域是否已接入问一问 */
export function isAskable(/** @type {any} */ domain) {
  const d = (/** @type {any} */ (DOMAINS))[domain]
  return !!(d && d.askable)
}
