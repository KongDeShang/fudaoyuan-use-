/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 读工具注册表（第 3 期 · ReAct 的工具层）。
 *
 * ## 为什么是「包一层」而不是重写
 *
 * 这些能力**全都已经存在**：成绩统计在 scoreStats、谈话汇总在 talksStats、
 * 考勤字段口径在 attendanceFields、预警扫描在 alertRules。工具层的职责只是
 * 「把模型给的结构化参数翻译成对这些函数的调用，再把结果装进统一信封」——
 * 一旦这里开始自己算平均分、自己判「缺勤」，就会出现第二份口径，
 * 而那正是这个项目反复踩过的坑（成绩口径曾经在三个文件里各写一遍）。
 *
 * ## 两级路由（小档位的上下文预算）
 *
 * 15+ 个工具的定义本身就要吃掉几百 token，而最小的档位只有 2048 上下文。所以不把整张表塞给模型：
 * candidatesFor(question) 先用关键词选出**最多 5 个**候选工具，只把那几个的定义进 prompt。
 * 一个都选不出来时给默认的一小撮，而不是全部。
 *
 * ## 只读
 *
 * 这里**只有读工具**。写操作（新增/修改/删除）一律走既有的 writeConfirm 确认卡机制，
 * 不进这张表 —— 模型只能「提议写」，用户点了才算。
 */
import { ok, fail } from '../utils/ai/toolResult'
import { latestOf, aggregateRates } from '../utils/scoreStats'
import { talkStats } from '../utils/talksStats'
import { attType } from '../utils/attendanceFields'
import { scanAlerts } from './alertRules'
import { taskOverview } from '../utils/taskStats'
import {
  resolveTimetableContext, dayLessons, courseLessons, courseCredits, formatLesson
} from '../utils/timetableQuery'
import { dayLabel } from '../utils/schedule'
import { normalizeCourseName } from '../utils/courseModel'
import { buildCourseWorkspace, buildCourseRows, buildCourseDetail } from '../utils/courseIndex'
import { isPsychCrisis } from '../utils/psych'

/** 数字给人看的写法：算不出来时是「—」，不是 0（0 会被当成「真的是 0」）
 * @param {any} n
 */
function fmt(n, digits = 1) {
  if (!Number.isFinite(Number(n))) return '—'
  const v = Number(n)
  return Number.isInteger(v) ? String(v) : v.toFixed(digits)
}

/**
 * @param {any} store
 * @param {any} className
 */
function studentsOfClass(store, className) {
  const name = String(className || '').trim()
  if (!name) return []
  return (/** @type {any[]} */ (store && store.students ? store.students : [])).filter((/** @type {any} */ s) => s && s.class === name)
}

/** 这个班的学生姓名集合（考勤/谈话/成绩都按姓名关联） */
/**
 * @param {any} store
 * @param {any} className
 */
function namesOfClass(store, className) {
  return new Set(studentsOfClass(store, className).map((/** @type {any} */ s) => s && s.name).filter(Boolean))
}

export const READ_TOOLS = [
  {
    id: 'student.lookup',
    label: '查学生',
    desc: '按完整姓名查一个学生的基本信息（班级、性别、在校状态）',
    params: [{ name: 'name', type: 'string', required: true, desc: '学生完整姓名' }],
    keywords: ['学生', '同学', '档案', '这个人', '是谁'],
    /** @param {ToolStore} store @param {{name?:string}} [args] 模型给的结构化参数 */
    run(store, { name } = {}) {
      const n = String(name || '').trim()
      if (!n) return fail('student.lookup', '缺少学生姓名')
      const s = (store && store.students ? store.students : []).find(x => x && x.name === n)
      if (!s) return fail('student.lookup', '名册里没有「' + n + '」', { hint: '确认姓名是否写全，或改用班级查询' })
      const bits = [s.class || '未填班级', s.gender || '未填性别', s.status || '']
      return ok('student.lookup', {
        text: s.name + '：' + bits.filter(Boolean).join('，'),
        entities: [s.name, s.class].filter(Boolean),
        meta: { id: s.id }
      })
    }
  },
  {
    id: 'class.score',
    label: '班级成绩',
    desc: '某个班的成绩概览：有成绩科目数、平均分、及格率、不及格科次',
    params: [{ name: 'className', type: 'string', required: true, desc: '班级名，与名册一致' }],
    keywords: ['成绩', '分数', '挂科', '及格', '平均分', '绩点', '考试', '补考'],
    /** @param {ToolStore} store @param {{className?:string}} [args] 模型给的结构化参数 */
    run(store, { className } = {}) {
      const cls = String(className || '').trim()
      if (!cls) return fail('class.score', '缺少班级名')
      const names = namesOfClass(store, cls)
      if (!names.size) return fail('class.score', '名册里没有「' + cls + '」的学生', { hint: '班级名要和名册里一致' })
      const recs = (store.scores || []).filter(r => r && names.has(r.studentName))
      if (!recs.length) return ok('class.score', { text: cls + '还没有成绩记录', entities: [cls] })
      // 口径：**每个学生每科取最新一条**再聚合。不能直接把这些记录丢给
      // computeScoreStats —— 那个函数是按**科目**分组的（它服务于单个学生的
      // 首考/补考），跨学生混在一起会把不同人的同一科并成一条。
      const byKey = new Map()
      for (const r of recs) {
        const k = (r.studentName || '') + '|' + (r.subject || r.course || '未知')
        const list = byKey.get(k)
        if (list) list.push(r)
        else byKey.set(k, [r])
      }
      const latest = [...byKey.values()].map(latestOf).filter(Boolean)
      const st = aggregateRates(latest)
      return ok('class.score', {
        text: cls + '：参与统计 ' + st.total + ' 科次，平均得分率 ' + fmt(st.avgRate, 1) + '%，及格率 ' + fmt(st.passRate, 0) + '%，不及格 ' + st.failed + ' 科次',
        numbers: [
          { value: st.total, unit: '科次', label: '参与统计' },
          { value: st.avgRate, unit: '%', label: '平均得分率' },
          { value: st.passRate, unit: '%', label: '及格率' },
          { value: st.failed, unit: '科次', label: '不及格' }
        ],
        entities: [cls]
      })
    }
  },
  {
    id: 'course.summary',
    label: '课程概览',
    desc: '查一门课程的学分、考核方式、平时/期末占比、人数、均分、及格率和缺分情况',
    params: [{ name: 'course', type: 'string', required: true, desc: '课程名称或课程代码' }],
    keywords: ['课程学分', '课程平均分', '课程及格率', '哪些课程', '这门课', '考核方式', '平时占比', '期末占比'],
    /** @param {ToolStore} store @param {{course?:string}} [args] */
    run(store, { course } = {}) {
      const name = String(course || '').trim()
      if (!name) return fail('course.summary', '缺少课程名称')
      const workspace = buildCourseWorkspace({
        courses: store.courses || [],
        scores: store.scores || [],
        students: store.students || []
      })
      const rows = buildCourseRows(workspace)
      const q = normalizeCourseName(name)
      const hit = rows.find(c => normalizeCourseName(c.name) === q || normalizeCourseName(c.code) === q)
        || rows.find(c => normalizeCourseName(c.name).includes(q) || normalizeCourseName(c.code).includes(q))
      if (!hit) return fail('course.summary', `没有找到课程「${name}」`, { hint: '课程名要和课程视图里一致' })
      const detail = buildCourseDetail(workspace, hit)
      const stats = /** @type {any} */ (detail.stats)
      return ok('course.summary', {
        text: `${hit.name}：${hit.credit || '学分未确认'} 学分，${hit.assessmentMethod || '考核方式未设置'}；覆盖 ${stats.students} 人，均分 ${stats.avg ?? '—'}，及格率 ${stats.passRate == null ? '—' : `${stats.passRate}%`}，不及格 ${stats.failCount} 人，待补分 ${stats.missing} 人`,
        numbers: [
          { value: Number(hit.credit) || 0, unit: '学分', label: '课程学分' },
          { value: stats.avg, unit: '分', label: '平均分' },
          { value: stats.passRate, unit: '%', label: '及格率' },
          { value: stats.failCount, unit: '人', label: '不及格' },
          { value: stats.missing, unit: '人', label: '待补分' }
        ],
        entities: [hit.name]
      })
    }
  },
  {
    id: 'course.student',
    label: '学生课程成绩',
    desc: '查某名学生某门课的平时、期末、总评和是否及格',
    params: [
      { name: 'studentName', type: 'string', required: true, desc: '学生完整姓名' },
      { name: 'course', type: 'string', required: true, desc: '课程名称或课程代码' }
    ],
    keywords: ['课程成绩', '平时成绩', '期末成绩', '课程总评', '这门课'],
    /** @param {ToolStore} store @param {{studentName?:string, course?:string}} [args] */
    run(store, { studentName, course } = {}) {
      const who = String(studentName || '').trim()
      const name = String(course || '').trim()
      if (!who || !name) return fail('course.student', '还缺学生姓名或课程名称')
      const workspace = buildCourseWorkspace({
        courses: store.courses || [],
        scores: store.scores || [],
        students: store.students || []
      })
      const rows = buildCourseRows(workspace)
      const q = normalizeCourseName(name)
      const hit = rows.find(c => normalizeCourseName(c.name) === q || normalizeCourseName(c.code) === q)
        || rows.find(c => normalizeCourseName(c.name).includes(q))
      if (!hit) return fail('course.student', `没有找到课程「${name}」`)
      const row = buildCourseDetail(workspace, hit).rows.find(r => r.name === who)
      if (!row) return fail('course.student', `「${who}」不在「${hit.name}」的覆盖学生里`)
      if (row.score === '') return ok('course.student', { text: `${who} 的「${hit.name}」还没有总评成绩`, entities: [who, hit.name] })
      const parts = row.usualScore === '' && row.finalScore === '' ? '' : `平时 ${row.usualScore === '' ? '未录' : row.usualScore}，期末 ${row.finalScore === '' ? '未录' : row.finalScore}，`
      return ok('course.student', {
        text: `${who} 的「${hit.name}」：${parts}总评 ${row.score}/${row.fullScore}，${row.status}`,
        numbers: [
          { value: row.score, unit: '分', label: '总评' },
          ...(row.usualScore !== '' ? [{ value: row.usualScore, unit: '分', label: '平时' }] : []),
          ...(row.finalScore !== '' ? [{ value: row.finalScore, unit: '分', label: '期末' }] : [])
        ],
        entities: [who, hit.name]
      })
    }
  },
  {
    id: 'course.credits',
    label: '课程学分汇总',
    desc: '按学期和班级汇总课程主数据中的学分，同一门课只算一次',
    params: [
      { name: 'className', type: 'string', required: false, desc: '班级名；不填=全部班级' },
      { name: 'term', type: 'string', required: false, desc: '学期；不填=当前学期' }
    ],
    keywords: ['课程学分', '总学分', '多少学分', '课程数'],
    /** @param {ToolStore} store @param {{className?:string, term?:string}} [args] */
    run(store, { className, term } = {}) {
      const cls = String(className || '').trim()
      const targetTerm = String(term || (/** @type {any} */ (store.settings))?.semesterLabel || '').trim()
      const workspace = buildCourseWorkspace({
        courses: store.courses || [],
        scores: store.scores || [],
        students: store.students || []
      })
      const rows = buildCourseRows(workspace, { term: targetTerm, className: cls })
        .filter((/** @type {any} */ c) => c.status === 'active')
      if (!rows.length) return ok('course.credits', { text: '当前范围内没有课程', entities: cls ? [cls] : [] })
      const total = Math.round(rows.reduce((sum, c) => sum + (Number(c.credit) || 0), 0) * 10) / 10
      return ok('course.credits', {
        text: `${cls || '全部班级'}${targetTerm ? ` · ${targetTerm}` : ''}共 ${rows.length} 门课程、${total} 学分`,
        numbers: [
          { value: rows.length, unit: '门', label: '课程数' },
          { value: total, unit: '学分', label: '总学分' }
        ],
        entities: cls ? [cls] : []
      })
    }
  },
  {
    id: 'class.attendance',
    label: '班级考勤',
    desc: '某个班的考勤异常汇总（缺勤/迟到/请假各多少人次）',
    params: [{ name: 'className', type: 'string', required: true, desc: '班级名，与名册一致' }],
    keywords: ['考勤', '缺勤', '迟到', '请假', '出勤', '旷课'],
    /** @param {ToolStore} store @param {{className?:string}} [args] 模型给的结构化参数 */
    run(store, { className } = {}) {
      const cls = String(className || '').trim()
      if (!cls) return fail('class.attendance', '缺少班级名')
      const ids = new Set(studentsOfClass(store, cls).map(s => s && s.id).filter(Boolean))
      if (!ids.size) return fail('class.attendance', '名册里没有「' + cls + '」的学生', { hint: '班级名要和名册里一致' })
      const recs = (store.attendance || []).filter(a => a && ids.has(a.studentId))
      if (!recs.length) return ok('class.attendance', { text: cls + '没有考勤异常记录', entities: [cls] })
      const byType = new Map()
      for (const r of recs) {
        const t = attType(r) || '其他'
        byType.set(t, (byType.get(t) || 0) + 1)
      }
      const parts = [...byType.entries()].map(([t, n]) => t + ' ' + n + ' 人次')
      return ok('class.attendance', {
        text: cls + '共 ' + recs.length + ' 条考勤异常：' + parts.join('，'),
        numbers: [
          { value: recs.length, unit: '人次', label: '考勤异常总数' },
          ...[...byType.entries()].map(([t, n]) => ({ value: n, unit: '人次', label: t }))
        ],
        entities: [cls]
      })
    }
  },
  {
    id: 'class.talks',
    label: '班级谈话',
    desc: '某个班的谈心谈话汇总：总数、本月数、待回访、逾期回访、涉及学生数',
    params: [{ name: 'className', type: 'string', required: true, desc: '班级名，与名册一致' }],
    keywords: ['谈话', '谈心', '回访', '约谈'],
    /** @param {ToolStore} store @param {{className?:string}} [args] 模型给的结构化参数 */
    run(store, { className } = {}) {
      const cls = String(className || '').trim()
      if (!cls) return fail('class.talks', '缺少班级名')
      const names = namesOfClass(store, cls)
      if (!names.size) return fail('class.talks', '名册里没有「' + cls + '」的学生', { hint: '班级名要和名册里一致' })
      const recs = (store.talks || []).filter(t => t && names.has(t.studentName))
      const st = talkStats(recs)
      return ok('class.talks', {
        text: cls + '：谈话共 ' + st.total + ' 次，本月 ' + st.month + ' 次，待回访 ' + st.followUp + ' 次，逾期 ' + st.overdue + ' 次，涉及 ' + st.students + ' 人',
        numbers: [
          { value: st.total, unit: '次', label: '谈话总数' },
          { value: st.month, unit: '次', label: '本月谈话' },
          { value: st.followUp, unit: '次', label: '待回访' },
          { value: st.overdue, unit: '次', label: '逾期回访' },
          { value: st.students, unit: '人', label: '涉及学生' }
        ],
        entities: [cls]
      })
    }
  },
  {
    id: 'alert.scan',
    label: '预警扫描',
    desc: '扫描预警（可按班）：按严重度汇总条数，并举出前几条',
    params: [{ name: 'className', type: 'string', required: false, desc: '只看这个班；不填=全校' }],
    keywords: ['预警', '风险', '异常', '重点关注', '需要关注', '警示'],
    /** @param {ToolStore} store @param {{className?:string}} [args] 模型给的结构化参数 */
    run(store, { className } = {}) {
      const cls = String(className || '').trim()
      let alerts = /** @type {any[]} */ (scanAlerts(store || {}, {}))
      if (cls) {
        const names = namesOfClass(store, cls)
        if (!names.size) return fail('alert.scan', '名册里没有「' + cls + '」的学生', { hint: '班级名要和名册里一致' })
        alerts = alerts.filter(a => a && names.has(a.studentName))
      }
      const scope = cls || '全校'
      if (!alerts.length) return ok('alert.scan', { text: scope + '当前没有预警', entities: cls ? [cls] : [] })
      const bySeverity = new Map()
      for (const a of alerts) {
        const k = a.severity || '一般'
        bySeverity.set(k, (bySeverity.get(k) || 0) + 1)
      }
      const head = alerts.slice(0, 3).map(a => (a.studentName || '') + '：' + (a.message || a.ruleName || '')).join('；')
      return ok('alert.scan', {
        text: scope + '共 ' + alerts.length + ' 条预警（' + [...bySeverity.entries()].map(([k, v]) => k + ' ' + v).join('，') + '）。例如：' + head,
        numbers: [
          { value: alerts.length, unit: '条', label: '预警总数' },
          ...[...bySeverity.entries()].map(([k, v]) => ({ value: v, unit: '条', label: k }))
        ],
        entities: [cls, ...alerts.slice(0, 3).map(a => a.studentName)].filter(Boolean)
      })
    }
  },
  {
    id: 'task.summary',
    label: '任务总览',
    desc: '工作任务总览：总数、待办、进行中、已完成、完成率、逾期（含高优先级逾期）',
    params: [],
    keywords: ['任务', '待办', '事项', '逾期', '完成率'],
    run(/** @type {any} */ store) {
      const o = taskOverview((store && store.tasks) || [])
      const rate = o.total ? Math.round(o.done / o.total * 100) : null
      return ok('task.summary', {
        text: '任务共 ' + o.total + ' 项：待办 ' + o.todo + '，进行中 ' + o.doing + '，已完成 ' + o.done
          + (rate === null ? '' : '（完成率 ' + rate + '%）')
          + '，逾期 ' + o.overdue + '（其中高优先级 ' + o.overdueHigh + '）',
        numbers: [
          { value: o.total, unit: '项', label: '任务总数' },
          { value: o.todo, unit: '项', label: '待办' },
          { value: o.doing, unit: '项', label: '进行中' },
          { value: o.done, unit: '项', label: '已完成' },
          { value: rate, unit: '%', label: '完成率' },
          { value: o.overdue, unit: '项', label: '逾期' },
          { value: o.overdueHigh, unit: '项', label: '高优先级逾期' }
        ]
      })
    }
  },
  {
    id: 'timetable.day',
    label: '当天课表',
    desc: '查某个班某一天（可限定上午/下午/晚上）有哪些课：节次、课程、地点、教师、学分',
    params: [
      { name: 'className', type: 'string', required: false, desc: '班级名；不填用当前工作区班级' },
      { name: 'day', type: 'number', required: false, desc: '星期 1~7；不填按今天' },
      { name: 'part', type: 'string', required: false, desc: 'morning / afternoon / evening' },
      { name: 'term', type: 'string', required: false, desc: '学期；不填用当前学期' }
    ],
    keywords: ['课表', '有什么课', '上什么课', '几点上课', '今天的课', '明天的课'],
    /** @param {ToolStore} store @param {{className?:string, day?:number, part?:string, term?:string}} [args] */
    run(store, { className, day, part, term } = {}) {
      const ctx = resolveTimetableContext(store, '', new Date())
      const cls = String(className || ctx.className || '').trim()
      if (!cls) return fail('timetable.day', '缺少班级名', { hint: '请说明要查哪个班的课表' })
      const d = Number(day) || ((new Date().getDay() + 6) % 7) + 1
      const periods = part === 'morning' ? [1, 2, 3, 4]
        : part === 'afternoon' ? [5, 6, 7, 8]
          : part === 'evening' ? [9, 10]
            : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
      const lessons = dayLessons(store, {
        ...ctx,
        className: cls,
        term: String(term || ctx.term || ''),
        day: d,
        periods
      })
      if (!lessons.length) {
        return ok('timetable.day', {
          text: `${cls} ${dayLabel(d)}没有课`,
          entities: [cls]
        })
      }
      return ok('timetable.day', {
        text: `${cls} ${dayLabel(d)}：${lessons.map(formatLesson).join('；')}`,
        numbers: [{ value: lessons.length, unit: '节', label: '课程节次' }],
        entities: [cls]
      })
    }
  },
  {
    id: 'timetable.course',
    label: '课程地点',
    desc: '按课程名查上课地点、教师、节次与学分',
    params: [
      { name: 'course', type: 'string', required: true, desc: '课程名' },
      { name: 'className', type: 'string', required: false, desc: '限定班级' },
      { name: 'term', type: 'string', required: false, desc: '限定学期' }
    ],
    keywords: ['在哪上课', '在哪上', '谁教', '任课老师', '课程表'],
    /** @param {ToolStore} store @param {{course?:string, className?:string, term?:string}} [args] */
    run(store, { course, className, term } = {}) {
      const name = String(course || '').trim()
      if (!name) return fail('timetable.course', '缺少课程名')
      const ctx = resolveTimetableContext(store, '', new Date())
      const groups = courseLessons(store, {
        course: name,
        className: String(className || '').trim(),
        term: String(term || ctx.term || '')
      })
      if (!groups.length) return fail('timetable.course', `课表里没有找到「${name}」`)
      const text = groups.map(g => {
        const meta = [g.teacher, g.location, g.credit ? `${g.credit} 学分` : ''].filter(Boolean).join(' · ')
        return `${g.className} ${g.course}${meta ? `（${meta}）` : ''}：${g.slots.map(formatLesson).join('；')}`
      }).join('\n')
      return ok('timetable.course', {
        text,
        entities: groups.map(g => g.className).filter(Boolean)
      })
    }
  },
  {
    id: 'timetable.credits',
    label: '课表学分',
    desc: '按班级和学期汇总课表学分，同一门课多节只算一次',
    params: [
      { name: 'className', type: 'string', required: false, desc: '班级名；不填用当前工作区班级' },
      { name: 'term', type: 'string', required: false, desc: '学期；不填用当前学期' }
    ],
    keywords: ['多少学分', '总学分', '学分'],
    /** @param {ToolStore} store @param {{className?:string, term?:string}} [args] */
    run(store, { className, term } = {}) {
      const ctx = resolveTimetableContext(store, '', new Date())
      const cls = String(className || ctx.className || '').trim()
      if (!cls) return fail('timetable.credits', '缺少班级名', { hint: '请说明要汇总哪个班的学分' })
      const r = courseCredits(store, { className: cls, term: String(term || ctx.term || '') })
      if (!r.courses.length) return ok('timetable.credits', { text: `${cls}的课表还没有录入学分`, entities: [cls] })
      return ok('timetable.credits', {
        text: `${cls}共 ${r.total} 学分，包含 ${r.courses.length} 门课${r.conflicts.length ? `；另有 ${r.conflicts.length} 门课学分冲突未计入` : ''}`,
        numbers: [
          { value: r.total, unit: '学分', label: '总学分' },
          { value: r.courses.length, unit: '门', label: '课程数' }
        ],
        entities: [cls]
      })
    }
  },
  // ── 模型主笔 backlog（2026-11-20）：电话 / 心理 / 家庭三个查询工具。
  // 数字与口径全部复用既有字段与 utils（parentPhone 来自档案、风险口径走
  // utils/psych 的 isPsychCrisis、家庭困难读 finance 集合），这里不新算第二份。
  {
    id: 'student.contact',
    label: '家长联系方式',
    desc: '查一名学生的家长电话（档案登记）与电话联系情况',
    params: [{ name: 'studentName', type: 'string', required: true, desc: '学生完整姓名' }],
    keywords: ['电话', '联系方式', '家长电话', '联系家长', '打给家长', '怎么联系'],
    /** @param {ToolStore} store @param {{studentName?:string}} [args] */
    run(store, { studentName } = {}) {
      const name = String(studentName || '').trim()
      if (!name) return fail('student.contact', '缺少学生姓名')
      const stu = (store.students || []).find((/** @type {any} */ s) => s && s.name === name)
      if (!stu) return fail('student.contact', '名册里没有「' + name + '」', { hint: '先查学生姓名写法，或换个同音字' })
      const phone = stu.parentPhone || stu.phone || ''
      const calls = (store.pcontact || [])
        .filter((/** @type {any} */ r) => r && r.studentName === name && r.way === '电话')
        .sort((/** @type {any} */ a, /** @type {any} */ b) => String(b.date || '').localeCompare(String(a.date || '')))
      const last = calls[0]
      const text = (phone
        ? `${name} 的家长电话：${phone}`
        : `${name} 的档案里没有登记家长电话`)
        + (last ? `；最近一次电话联系：${last.date || '未填日期'}（${last.result || '已联系'}）` : '')
      return ok('student.contact', {
        text,
        numbers: calls.length ? [{ value: calls.length, unit: '次', label: '电话联系次数' }] : [],
        entities: [name]
      })
    }
  },
  {
    id: 'psych.profile',
    label: '心理摸排',
    desc: '查一名学生最近的心理摸排：风险等级、是否已缓解、摸排次数',
    params: [{ name: 'studentName', type: 'string', required: true, desc: '学生完整姓名' }],
    keywords: ['心理', '摸排', '风险等级', '高危', '缓解', '心理危机'],
    /** @param {ToolStore} store @param {{studentName?:string}} [args] */
    run(store, { studentName } = {}) {
      const name = String(studentName || '').trim()
      if (!name) return fail('psych.profile', '缺少学生姓名')
      if (!(store.students || []).some((/** @type {any} */ s) => s && s.name === name)) {
        return fail('psych.profile', '名册里没有「' + name + '」', { hint: '先查学生姓名写法' })
      }
      const recs = (store.psych || [])
        .filter((/** @type {any} */ r) => r && r.studentName === name)
        .sort((/** @type {any} */ a, /** @type {any} */ b) => String(b.date || '').localeCompare(String(a.date || '')))
      if (!recs.length) return ok('psych.profile', { text: `${name} 没有心理摸排记录`, entities: [name] })
      const last = recs[0]
      const risk = last.riskLevel || last.level || '未评级'
      const state = last.relieved === true
        ? '（已缓解）'
        : isPsychCrisis(last) ? '（当前属心理危机，建议尽快跟进）' : ''
      return ok('psych.profile', {
        text: `${name} 最近一次摸排（${last.date || '未填日期'}）：风险 ${risk}${state}；共 ${recs.length} 条摸排记录`,
        numbers: [{ value: recs.length, unit: '条', label: '摸排记录数' }],
        entities: [name]
      })
    }
  },
  {
    id: 'finance.family',
    label: '家庭困难',
    desc: '查一名学生的家庭困难/资助：评定等级、认定状态、记录条数',
    params: [{ name: 'studentName', type: 'string', required: true, desc: '学生完整姓名' }],
    keywords: ['家庭困难', '贫困', '资助', '评定等级', '助学金', '困难认定'],
    /** @param {ToolStore} store @param {{studentName?:string}} [args] */
    run(store, { studentName } = {}) {
      const name = String(studentName || '').trim()
      if (!name) return fail('finance.family', '缺少学生姓名')
      if (!(store.students || []).some((/** @type {any} */ s) => s && s.name === name)) {
        return fail('finance.family', '名册里没有「' + name + '」', { hint: '先查学生姓名写法' })
      }
      const recs = (store.finance || [])
        .filter((/** @type {any} */ r) => r && r.studentName === name)
        .sort((/** @type {any} */ a, /** @type {any} */ b) => String(b.date || '').localeCompare(String(a.date || '')))
      if (!recs.length) return ok('finance.family', { text: `${name} 没有家庭困难/资助记录`, entities: [name] })
      const last = recs[0]
      const level = last.level || '未评定'
      const status = last.status || '已认定'
      const amount = Number.isFinite(Number(last.amount)) ? `，最近金额 ¥${Number(last.amount)}` : ''
      return ok('finance.family', {
        text: `${name} 家庭困难共 ${recs.length} 条记录；最近一次（${last.date || '未填日期'}）：${level}（${status}）${amount}`,
        numbers: [{ value: recs.length, unit: '条', label: '困难/资助记录数' }],
        entities: [name]
      })
    }
  }
]

/**
 * 读工具能看到的 store 切面 —— 只列这一层真正会读的集合，不是整个 appStore。
 * 写窄一点有好处：哪天某个工具偷偷去读 `store.domestic`，类型检查会当场拦下。
 * @typedef {{students?:any[], courses?:any[], scores?:any[], attendance?:any[], talks?:any[], tasks?:any[],
 *   timetable?:any[], settings?:any, classList?:any[], psych?:any[], finance?:any[], pcontact?:any[]}} ToolStore
 */

const BY_ID = new Map(READ_TOOLS.map(t => [t.id, t]))

/** 按 id 取工具；不认识的返回 null（调用方必须处理，不许静默当成没有） */
/** @param {any} id */
export function findTool(id) {
  return BY_ID.get(String(id || '')) || null
}

/**
 * 两级路由的第一级：按关键词选出**最多 max 个**候选工具。
 * 一个都命中不了时给默认的一小撮（READ_TOOLS 的前 max 个），而不是全表。
 *
 * ── 复杂问题的路由（阶段 3 · 比较 / 趋势）────────────────────────
 * `complex: true` 时**给全部候选**（顺序仍是关键词命中多的在前）。
 * 为什么需要这一档：这些工具都是**按班级**查的（`className` 必填），所以一句
 * 「男生和女生的考勤对比」在关键词上只命中 `class.attendance` 一个 —— 模型拿到
 * 单一工具时，另一侧（另一个班 / 另一个域）没有可用的手，只能反复失败或干脆编。
 * 把其余工具一并摆出来，它才有"换一把"的余地；顺序不变，所以简单问题那档
 * 的行为一个字没变（top-max 仍是同一批、同一个次序）。
 *
 * @param {string} question
 * @param {{max?:number, complex?:boolean}} [o]
 */
export function candidatesFor(question, { max = 5, complex = false } = {}) {
  const q = String(question || '')
  const hit = READ_TOOLS
    .map(t => ({ t, n: t.keywords.filter(k => q.includes(k)).length }))
    .filter(x => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .map(x => x.t)
  // 复杂档：命中多的在前，**其余依次跟上**（一次给全）。
  //
  // ⚠️ 别只把上限抬高就完事 —— 上限管的是"最多给几个"，而命中的往往就那么一两个，
  // slice 之后一个都没多。这一版第一稿就是这么写的，用例当场逮住（`expected 1 to be greater than 1`）。
  if (complex) {
    const rest = READ_TOOLS.filter(t => !hit.includes(t))
    return [...hit, ...rest]
  }
  const limit = Number.isFinite(max) && max > 0 ? Math.floor(max) : 5
  return (hit.length ? hit : READ_TOOLS).slice(0, limit)
}

/**
 * 统一执行入口。**永不抛**：不认识的工具与工具内部异常都变成 fail 结果，
 * 交回循环当 Observation（模型看到「这条路走不通」，可以换一条）。
 */
/**
 * @param {any} id
 * @param {any} store
 * @param {any} args
 */
export function runTool(id, store, args) {
  const tool = findTool(id)
  if (!tool) return fail(String(id || ''), '没有这个工具', { hint: '只能用候选清单里的工具' })
  try {
    return tool.run(store, args || {})
  } catch (e) {
    return fail(tool.id, (e && e.message) || String(e), { hint: '换个参数或换个工具再试' })
  }
}
