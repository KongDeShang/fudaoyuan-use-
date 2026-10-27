/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check


/**
 * AI 助手的基础问题秒答（批次 1）。
 *
 * 「你好 / 你能干什么 / 我带了几个班 / 我是谁 / 现在几点」这类问题**纯本地、
 * 零模型**就能答，而且应该秒回 —— 它们之前没有规则意图，统一掉进
 * `buildHelp()` 的大段“答不了”文本（再叠加强迫感的档位话术），体验很差。
 *
 * 这里把它们接成一组**快速意图**：命中即返回，不进意图表、不进模型、不兜底。
 * 判据刻意收窄 —— 只认“就是这一句”的形状，不抢数据查询的生意：
 *   · 「你好，这个月考勤怎么样」是**数据问题**，寒暄词只是前缀，照旧落考勤意图；
 *   · 「哪些班有党员」是**学生筛选**，不能因为“哪些班”三个字被当成班级数。
 */
import { assembleAnswer } from './answerDraft'
import { sortClasses } from '../utils/classList'

/** 去掉标点/空白后的“裸句”，给“必须整句相等”的快速意图用（避免误伤带前缀/后缀的句子） */
const bare = (/** @type {any} */ q) => String(q || '').replace(/[！!。.？?，,～~～\s、]+/g, '')

/** @param {any} store */
function userName(store) {
  return String((store && store.settings && store.settings.userName) || '').trim()
}

/** @param {any} h */
function greetingByHour(h) {
  if (h < 6) return '夜深了'
  if (h < 9) return '早上好'
  if (h < 12) return '上午好'
  if (h < 14) return '中午好'
  if (h < 18) return '下午好'
  return '晚上好'
}

/** 班级清单：与学生名单同源（去重 + 自然序），不依赖 store 的 classList getter（测试用纯对象也能跑） */
/** @param {any} store */
function classesOf(store) {
  const list = (store && store.students) || []
  return sortClasses([...new Set(list.map((/** @type {any} */ s) => (s && s.class) || '').filter(Boolean))])
}

const pad2 = (/** @type {number} */ n) => String(n).padStart(2, '0')
const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']
const dateLine = (/** @type {any} */ d) => `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 · 星期${WEEKDAYS[d.getDay()]}`
const timeLine = (/** @type {any} */ d) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`

const GREETINGS = new Set(['你好', '您好', '你好呀', '嗨', '哈喽', 'hello', 'hi', '在吗', '在不在', '早上好', '上午好', '中午好', '下午好', '晚上好'])
const SELF_IDS = new Set(['我是谁', '我姓什么', '我叫什么', '我叫啥', '我的名字', '我是'])
const AI_IDS = new Set(['你是谁', '你叫什么', '你是什么', '你是什么助手', '你叫什么名字'])

/**
 * 命中就返回完整回答（与 answerQuestion 同一装配口），否则返回 null 让原流程继续。
 * @param {string} question
 * @param {Record<string, any>} store
 * @param {Date} [now]
 */
export function quickAnswer(question, store, now = new Date()) {
  const q = String(question || '').trim()
  if (!q) return null
  const b = bare(q).toLowerCase()

  // ① 寒暄：整句就是一句问候，后面不带问题
  if (GREETINGS.has(b)) {
    const g = greetingByHour(now.getHours())
    const nm = userName(store)
    return assembleAnswer('greeting', '问候', {
      lines: [nm ? `${g}，${nm}！今天想先看哪件事？` : `${g}！今天想先看哪件事？`],
      refs: [],
      narratable: false,
      suggest: [
        { label: '你能做什么', text: '你能干什么' },
        { label: '我带了几个班', text: '我带了几个班' }
      ]
    })
  }

  // ② 能力介绍
  if (/(你能干什么|你会什么|你能做什么|你有什么功能|你能帮我做什么|你可以做什么|你可以干什么|你都可以干什么|你能做哪些|你会哪些|怎么用你|你会干啥|你能干啥|你都会啥)/.test(q)) {
    return assembleAnswer('capability', '我能做什么', {
      lines: [
        '平时就帮你查学生档案、成绩、考勤、谈话、预警和待办，也能做各栏目的记录统计。',
        '一句话问几件事也行，比如「成绩和考勤都怎么样」。',
        '要登记或修改记录时，我会先让你确认；你没点头之前，数据不会动。'
      ],
      refs: [],
      narratable: false,
      suggest: [
        { label: '我带了几个班', text: '我带了几个班' },
        { label: '这个月考勤', text: '这个月考勤怎么样' }
      ]
    })
  }

  // ③ 班级数：只问“几个班”本身；带数据语境词（党员/成绩…）的不在这里答
  if (/(几个班|多少班|哪些班|几个班级|多少班级|哪些班级|我的班|我带的班|我管的班|我负责的班|带几个班|管几个班|有哪些班级)/.test(q)
      && !/(成绩|考勤|心理|谈话|预警|处分|党员|团员|宿舍|请假|旷课|迟到|贫困|评优|竞赛|违纪|毕业|资助|就业|名单|学生|记录)/.test(q)) {
    const classes = classesOf(store)
    if (!classes.length) {
      return assembleAnswer('classCount', '我带的班级', {
        lines: ['还没有班级。去「设置 → 班级与学期」先添加你带的班级。'],
        refs: [],
        narratable: false
      })
    }
    return assembleAnswer('classCount', '我带的班级', {
      lines: [`你目前带 ${classes.length} 个班：${classes.join('、')}。`],
      refs: [],
      narratable: false,
      suggest: [
        { label: '在册学生', text: '在册学生有多少' },
        { label: '各班人数', text: '各班人数是多少' }
      ]
    })
  }

  // ④ 身份 / 时间
  if (AI_IDS.has(b)) {
    return assembleAnswer('identity', '我是谁', {
      lines: ['我是这个工作台里的本地助手，平时帮你查学生、班级和各类记录。数据都在你这台电脑上，不联网，也不会上传。'],
      refs: [],
      narratable: false,
      suggest: [{ label: '你能做什么', text: '你能干什么' }]
    })
  }
  if (SELF_IDS.has(b)) {
    const nm = userName(store)
    const school = String((store && store.settings && store.settings.school) || '').trim()
    const dept = String((store && store.settings && store.settings.department) || '').trim()
    if (!nm) {
      return assembleAnswer('identity', '你是谁', {
        lines: ['我还不认识你。去「设置 → 个人资料」填一下姓名，我就能叫出你的名字。'],
        refs: [],
        narratable: false
      })
    }
    const org = [school, dept].filter(Boolean).join(' · ')
    return assembleAnswer('identity', '你是谁', {
      lines: [`你是 ${nm}${org ? `（${org}）` : ''}。`],
      refs: [],
      narratable: false
    })
  }
  if (/(现在几点|几点了|现在时间)/.test(q)) {
    return assembleAnswer('nowTime', '现在时间', {
      lines: [`现在是 ${timeLine(now)}。`],
      refs: [],
      narratable: false
    })
  }
  if (/(今天几号|今天几月几号|今天是几号|今天星期几|今天周几|今天是星期几|今天是几月几号)/.test(q)) {
    return assembleAnswer('nowTime', '今天日期', {
      lines: [`今天是 ${dateLine(now)}。`],
      refs: [],
      narratable: false
    })
  }

  return null
}
