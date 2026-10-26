import { describe, it, expect } from 'vitest'
import { FILTER_SPECS } from '../src/renderer/src/utils/ai/answerFilters.js'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer.js'
import { extractNumbers } from '../src/renderer/src/utils/ai/narrateValidators.js'
import { makeStore, MONTH, dayOffset } from './fixtures/aiStore.js'

/**
 * 第 3 刀 · 3a：**筛选参数提取**在回答里的落地。
 *
 * 改之前：`answer.js` 的每个意图都是"取全量 → 按固定口径算 → 逐行输出"，
 * 于是「计算机1班的成绩」和「成绩」得到**逐字相同**的回答 —— 用户点了名，
 * 拿到的是全年级的数。这不是少答一点，是答非所问；而且它看起来完全正常
 * （数字都在、口径也写着），所以谁也不会发现。
 *
 * 这一批加的三件事，每条都要有用例钉着：
 *   ① **筛**：条件真的作用到数字上（且与独立重算一致）
 *   ② **回显**：抽出来的写进第一行（用户能核对 AI 有没有听错月份/班级）
 *   ③ **明说没用上**：栏目吃不下这个条件时**必须报出来**，不许静默按全量答
 */

const byClass = (store, cls) => (store.students || []).filter(s => s.class === cls).map(s => s.name)

/**
 * 审计 M2：成绩筛选的"及格 / 不及格"原先按**绝对分 60** 判。
 *
 * 全站的及格线是**得分率 60%**（`scoreStats.PASS_RATIO`）—— 成绩页、学业预警、
 * AI 的「成绩分布」都读它，而 `aggregateRates` 的文件头专门写过这件事：
 * "两边的及格线一个绝对分一个得分率…同一份数据两个及格率，用户一对就蒙了"。
 * 那一次只修了概览那条路，**筛选这条漏了**。于是同一份数据里，
 * 概览说"及格率 100%"，用"不及格的成绩有哪些"去筛却筛出人来。
 *
 * 这里直接测那张表里的判据函数（比走整句提问更准：判据本身才是被测对象）。
 */
describe('成绩筛选的及格口径（审计 M2）', () => {
  const m = FILTER_SPECS.scores.statusMatch

  it('按得分率判，不是绝对分 60：满分 50 考 30 是及格', () => {
    // 绝对分判会说 30 < 60 → 不及格（错）
    expect(m({ score: 30, fullScore: 50 }, '及格')).toBe(true)
    expect(m({ score: 30, fullScore: 50 }, '不及格')).toBe(false)
    // 满分 150 考 89（得分率 59.3%）才是真的不及格
    expect(m({ score: 89, fullScore: 150 }, '不及格')).toBe(true)
    // 满分 150 考 90（得分率 60%）及格
    expect(m({ score: 90, fullScore: 150 }, '及格')).toBe(true)
    // 未填满分按 100 分制（与 scoreStats.fullScoreOf 同一缺省）
    expect(m({ score: 59 }, '不及格')).toBe(true)
    expect(m({ score: 60 }, '及格')).toBe(true)
  })

  it('没有分数的记录两边都不算（"还没出分"既不是及格也不是不及格）', () => {
    for (const r of [{ score: '' }, { score: null }, { score: '待定' }, {}]) {
      expect(m(r, '及格'), JSON.stringify(r)).toBe(false)
      expect(m(r, '不及格'), JSON.stringify(r)).toBe(false)
    }
  })

  it('记录自带 status 时以 status 为准（与成绩页、工作总结同一口径）', () => {
    expect(m({ score: 80, status: '不及格' }, '不及格')).toBe(true)
    expect(m({ score: 80, status: '已通过' }, '及格')).toBe(true)
    // 补考/重修仍按考试类型或状态字段筛（这条没变）
    expect(m({ examType: '补考' }, '补考')).toBe(true)
    expect(m({ status: '重修中' }, '重修')).toBe(true)
  })
})

describe('① 筛：条件真的作用到数字上', () => {
  it('班级筛选：结论只算这个班，且与独立重算逐字相同', () => {
    const store = makeStore()
    const a = answerQuestion('计算机1班的成绩情况怎么样', store)

    // 独立重算：从假 store 自己挑出这个班的成绩，别用被测代码挑
    const names = new Set(byClass(store, '计算机1班'))
    const rows = store.scores.filter(s => names.has(s.studentName))
    expect(rows.length).toBe(2)

    expect(a.plain).toContain(`按当前筛选出的 ${rows.length} 条有分数的成绩计算`)
    // 张伟 78.5、丁一 52 → 平均 65.25 → 65.3%；及格 1/2
    expect(a.plain).toContain('平均得分率 65.3%')
    expect(a.plain).toContain('及格率 50%，优秀率 0%')
    // 「已录入」是**全库**口径的说法，筛过之后必须换词，否则"筛选条件：班级 X"
    // 下面跟着"已录入 4 条成绩"，用户会以为这个班只有 4 条
    expect(a.plain).not.toContain('已录入')
  })

  it('性别筛选：走学生档案的 gender，记录上没有这个字段', () => {
    const store = makeStore()
    const a = answerQuestion('女生的成绩怎么样', store)
    // 李四 91、王芳 66
    expect(a.plain).toContain('按当前筛选出的 2 条有分数的成绩计算')
    expect(a.plain).toContain('平均得分率 78.5%')
    expect(a.plain).toContain('及格率 100%，优秀率 50%')
  })

  it('班级 + 性别 同时给：两个条件是"与"不是"或"', () => {
    const store = makeStore()
    const a = answerQuestion('计算机2班女生的成绩怎么样', store)
    expect(a.plain).toContain('按当前筛选出的 2 条有分数的成绩计算')
    // 计算机1班也是 2 条 —— 只看条数分不出筛的是哪个班，所以还要看数字
    expect(a.plain).toContain('平均得分率 78.5%')
    expect(a.plain).not.toContain('平均得分率 65.3%')
  })

  it('时间范围：只要范围内的记录（谈话按 date）', () => {
    const store = makeStore()
    const a = answerQuestion('本月的谈话情况', store)
    // 假数据里 t1/t2 落在本月，t3 是 40 天前（必不在本月，月初月末都一样）
    expect(a.plain).toContain('共 2 条谈话记录')
    expect(a.plain).toContain('本月完成 2 人次')
  })

  it('回归：时段挪到别的年份后，不再冒出一句「本月完成 0 人次」', () => {
    // 「本月完成 N 人次」数的是**当前自然月**，而它上一行是筛后那批的条数。
    // 问句把时段挪到去年以后，筛后这批一条都不落在本月 → 旧写法输出
    // "共 2 条谈话记录" + "本月完成 0 人次"：两个数字当面打架，
    // 用户只能以为自己看错了月份（或以为数据丢了）。
    const y = new Date().getFullYear() - 1
    const store = makeStore({
      talks: [
        { id: 'o1', studentName: '张伟', date: `${y}-03-05`, followUp: false },
        { id: 'o2', studentName: '丁一', date: `${y}-04-11`, followUp: false },
        { id: 't1', studentName: '李四', date: `${MONTH}-05`, followUp: false }
      ]
    })
    const a = answerQuestion('去年的谈话情况', store)
    expect(a.plain).toContain('共 2 条谈话记录')
    expect(a.plain).not.toContain('本月完成')
  })

  it('时段含本月时，「本月完成」照常给（跨月窗口里它是本月的那个子集）', () => {
    const store = makeStore({
      talks: [
        { id: 'a', studentName: '张伟', date: `${MONTH}-01`, followUp: false },   // 本月
        { id: 'b', studentName: '丁一', date: dayOffset(-45), followUp: false }   // 更早，但落在"最近 60 天"里
      ]
    })
    const a = answerQuestion('最近60天的谈话情况', store)
    expect(a.plain).toContain('共 2 条谈话记录')
    // 窗口盖住了今天 → 这行照常，且数是窗口内的本月部分（不是窗口总数）
    expect(a.plain).toContain('本月完成 1 人次')
  })

  it('时间范围也筛心理摸排：只留范围内的那一条', () => {
    const store = makeStore()
    const a = answerQuestion('最近7天的心理摸排', store)
    // p1 在 30 天前、p2 在 2 天前 → 只剩 p2（王芳 · 高危）
    expect(a.plain).toContain('心理摸排共 1 条记录')
    expect(a.plain).toContain('其中 1 条处于高危或危机状态')
    expect(a.plain).not.toContain('持续观察')
  })

  it('只报条数的域也跟着筛，且"条数"与"涉及人数"是同一批记录上的', () => {
    const store = makeStore()
    const a = answerQuestion('计算机1班的处分记录有几条', store)
    // 假数据里只有李四（计算机2班）有处分 → 这个班筛完是空的
    expect(a.plain).toContain('筛完没有记录')
    // 反过来：计算机2班有 1 条
    const b = answerQuestion('计算机2班的处分记录有几条', store)
    expect(b.plain).toContain('共 1 条记录')
    expect(b.plain).toContain('涉及 1 名学生')
  })

  it('筛完一条不剩 ≠ 这个域没数据：话必须说清是条件筛掉的', () => {
    const store = makeStore()
    const a = answerQuestion('2120年12月的成绩情况', store)
    expect(a.isEmpty).toBe(true)
    expect(a.plain).toContain('筛完没有记录')
    // 不能沿用"请先到「成绩管理」录入" —— 数据明明有 4 条，那句话会把用户支去录入
    expect(a.plain).not.toContain('请先到')
    // 反过来，真的没数据时不能说"筛完没有记录"
    const b = answerQuestion('成绩情况', makeStore({ scores: [] }))
    expect(b.plain).toContain('暂无成绩数据')
  })
})

describe('② 回显：抽出来的条件必须写在第一行', () => {
  it('时间范围回显的是**两个端点**，不是用户说的那个词', () => {
    const a = answerQuestion('九月份的谈话情况', makeStore(), { now: new Date(2026, 9, 3) })
    expect(a.text.split('\n')[0]).toBe('筛选条件：2026 年 9 月（2026-09-01 ~ 2026-09-30）')
    // 不回显端点的话，用户没法判断 AI 是不是听成了九月以外的月份
    expect(a.text).toContain('2026-09-30')
  })

  it('班级与性别一并回显，顺序固定（班级 / 性别 / 时间）', () => {
    const a = answerQuestion('计算机2班女生的成绩怎么样', makeStore())
    expect(a.text.split('\n')[0]).toBe('筛选条件：班级 计算机2班 · 性别 女')
  })

  it('时间范围回显的两个端点，是解析结果而不是用户那句话', () => {
    const a = answerQuestion('上周的谈话情况', makeStore(), { now: new Date(2026, 9, 3) })
    // 2026-10-03 是周六 → 本周 09-28~10-04，上周 09-21~09-27
    expect(a.text.split('\n')[0]).toBe('筛选条件：上周（2026-09-21 ~ 2026-09-27）')
  })

  it('没有条件时不加这一行（不能给每个回答都顶一句废话）', () => {
    expect(answerQuestion('成绩情况怎么样', makeStore()).text.startsWith('筛选条件')).toBe(false)
    expect(answerQuestion('班里的成绩情况怎么样', makeStore()).text.startsWith('筛选条件')).toBe(false)
  })

  it('回显行也进 plain —— text 与 plain 必须还是同一组 lines 派生的', () => {
    const a = answerQuestion('计算机1班的成绩怎么样', makeStore())
    expect(a.text.split('\n').join('；')).toBe(a.plain)
    expect(a.numbers).toEqual(extractNumbers(a.plain))
  })
})

describe('③ 用不上就说：不静默按全量答', () => {
  it('简称唯一时直接用（"1班"在只有计算机1班的库里就是它）', () => {
    const a = answerQuestion('1班的成绩怎么样', makeStore())
    expect(a.text.split('\n')[0]).toBe('筛选条件：班级 计算机1班')
    expect(a.plain).toContain('按当前筛选出的 2 条有分数的成绩计算')
  })

  it('简称不唯一时不筛，且要报出它同时对应哪几个班', () => {
    // 再加一个同后缀的班，"1班"就成了两个班的共同后缀
    const store = makeStore({
      students: [...makeStore().students, { id: 's9', name: '赵六', class: '电子1班', gender: '男' }]
    })
    const a = answerQuestion('1班的成绩怎么样', store)
    // 全库 4 条 —— 数字没变（没有猜一个班出来），猜中的概率只有一半
    expect(a.plain).toContain('按 4 条有分数的成绩计算')
    expect(a.plain).toContain('「1班」同时对应 计算机1班、电子1班')
    expect(a.plain).toContain('没有按班级筛')
    // 没采用任何条件时，不该出现"筛选条件："那一行（会让人以为筛过了）
    expect(a.text.startsWith('筛选条件')).toBe(false)
  })

  it('考勤的口径天生是本月：说"本月"不算没采用（否则是无中生有的警告）', () => {
    const a = answerQuestion('本月的考勤怎么样', makeStore())
    expect(a.plain).not.toContain('⚠️')
    const store = makeStore()
    const b = answerQuestion('这个月考勤怎么样', store)
    // 与基线逐字相同：这条路径上什么都没变
    expect(b.plain).toContain('本月有考勤记录的学生 2 名，平均缺勤占比 50%')
    expect(b.plain).not.toContain('⚠️')
  })

  it('考勤真的吃不下别的时间范围时，明说，并说清它答的还是全量', () => {
    // 快速提问里就有「近30天的考勤怎么样」这样一条，用户点下去必须看得懂
    const a = answerQuestion('近30天的考勤怎么样', makeStore())
    expect(a.plain).toContain('本月有考勤记录的学生 2 名')
    expect(a.plain).toContain('⚠️')
    expect(a.plain).toContain('不在统计范围内')
    expect(a.plain).toContain('下面的数字为全量统计')
  })

  it('一句话问到几个域时，点名说是哪几个没用上', () => {
    // 成绩能筛班级，规则告警不吃条件（告警由规则引擎现算）
    const a = answerQuestion('计算机1班的成绩和风险提醒', makeStore())
    expect(a.text.split('\n')[0]).toContain('筛选条件：班级 计算机1班')
    expect(a.plain).toContain('「规则告警」里不适用')
    expect(a.plain).toContain('那里的数字为全量统计')
    // 能筛的那个确实筛了
    expect(a.plain).toContain('按当前筛选出的 2 条有分数的成绩计算')
  })

  it('任务不挂学生，所以班级条件在它上面用不了 —— 但时间是能筛的', () => {
    const a = answerQuestion('计算机1班的待办任务', makeStore())
    // 唯一一个栏目都没吃下这条 → 不说"某某没用上"，直接说没有栏目采用，
    // 免得读者以为别的段落生效了
    expect(a.plain).toContain('⚠️ 「班级 计算机1班」不在统计范围内')
    expect(a.plain).toContain('下面的数字为全量统计')
    // 时间那条要真能筛
    const store = makeStore({
      tasks: [
        { id: 'k1', title: '本月的事', status: 'todo', priority: 'P1', dueDate: `${MONTH}-15` },
        { id: 'k2', title: '很久以后的事', status: 'todo', priority: 'P1', dueDate: '2099-01-15' }
      ]
    })
    const b = answerQuestion('本月的待办任务', store)
    expect(b.plain).toContain('工作任务共 1 项')
  })

  it('按姓名取数那条路不吃筛条件，也必须说出来', () => {
    const a = answerQuestion('张伟上个月的谈话记录', makeStore())
    expect(a.plain).toContain('张伟')
    expect(a.plain).toContain('⚠️')
    expect(a.plain).toContain('不在统计范围内')
  })
})

describe('顺手修掉的一个答非所问：筛条件的词被当成了人名', () => {
  /**
   * `detectMissingStudent` 靠"的"前面的 2–4 个汉字猜人名，于是任何"××的"都会被
   * 当成"某某的记录"问法。加筛条件之后这类句式变多，撞出两句很扎眼的回答：
   *   「女生的成绩」→「没有找到叫「女生」的学生档案」
   *   「本月的谈话」→「没有找到叫「本月」的学生档案」
   * 两句都在回答"查无此人"，而用户问的是"这个范围的成绩/谈话"。
   */
  it('「女生的成绩」「本月的谈话」不再答成查无此人', () => {
    for (const q of ['女生的成绩怎么样', '本月的谈话情况怎么样', '上周的心理摸排', '去年的处分记录']) {
      const a = answerQuestion(q, makeStore())
      expect(a.plain, q).not.toContain('没有找到叫')
      expect(a.text.split('\n')[0], q).toContain('筛选条件：')
    }
  })

  it('但真的写了个不存在的人名时，还是答"查无此人"（别把好行为一起削掉）', () => {
    const a = answerQuestion('张三丰的成绩怎么样', makeStore())
    expect(a.plain).toContain('没有找到叫「张三丰」的学生档案')
  })

  /**
   * 同一处漏得最狠的一个：「哪个班」「哪科」。
   * 「哪个班的成绩最好」是最自然的排名问法，而"哪个班"长得**完全像**一个
   * 2–4 字人名 —— 于是它被答成「没有找到叫「哪个班」的学生档案」，
   * 一句本该出排行榜的问题，用户收到的是一句查无此人。
   * 判据用字头而不是词表：「哪门课」「哪一班」「哪几个班」都要一起放行，
   * 而它们的共同点只有开头那个"哪"。
   */
  it('「哪个班/哪科」这类**问形态**的词，也不能当人名', () => {
    for (const q of ['哪个班的成绩最好', '哪科成绩最好', '哪几个班的成绩最好']) {
      const a = answerQuestion(q, makeStore())
      expect(a.plain, q).not.toContain('没有找到叫')
      expect(a.plain, q).toContain('排名')
    }
    // 而且问的是"班"，答的就得是班：不许回一串人名
    expect(answerQuestion('哪个班的成绩最好', makeStore()).plain).toContain('按班级')
    expect(answerQuestion('哪几个班的成绩最好', makeStore()).plain).toContain('按班级')
  })

  /**
   * 同一个正则的第二种漏法：**滑动**。
   *
   * `([一-龥]{2,4})的(关键字)` 在某个起点凑不出关键字时不会停，它会往后挪一位再试；
   * 而 `的` 本身也在这个字符类里，于是"挪"出来的名字可以整个含 `的`，
   * 甚至以 `的` 打头：
   *   「已签约的学生的档案有哪些」→ 没有找到叫「约的学生」的学生档案
   *   「未认定的困难生的资料有哪些」→ 没有找到叫「的困难生」的学生档案
   * 两句都是最自然的问法。人名里不可能有「的」，所以这一条是判据不是词表。
   */
  it('滑出来的"名字"含「的」→ 不是人名（如「约的学生」「的困难生」）', () => {
    for (const q of ['已签约的学生的档案有哪些', '未认定的困难生的资料有哪些', '班里的困难生的成绩']) {
      expect(answerQuestion(q, makeStore()).plain, q).not.toContain('没有找到叫')
    }
  })

  /**
   * 第三种漏法：known 词表只查了 DOMAINS（域名词），没查 STATUS_WORDS（状态词）。
   * 于是"状态词 + 的 + 域名词"这个句式里，状态词照样被当成人名 —— 而这正是
   * 各域状态筛选的标准问法：
   *   「未上交的处分记录有哪些」→ 没有找到叫「未上交」的学生档案
   *   「预警中的谈话记录有哪些」→ 没有找到叫「预警中」的学生档案
   * 两张表都是既有的单一真相，判据要一起用（见 answer.js 里那段注释）。
   */
  it('状态词 + 的 + 域名词，状态词不能当人名', () => {
    const cases = {
      '未上交的处分记录有哪些': '记过处分',
      '未完成的记录有哪些': '待办任务',
      '不及格的成绩有哪些': '成绩分布'
    }
    for (const [q, expectTitle] of Object.entries(cases)) {
      const a = answerQuestion(q, makeStore())
      expect(a.plain, q).not.toContain('没有找到叫')
      expect(a.plain, q).toContain('筛选条件：状态')
      expect(a.title, q).toContain(expectTitle)
    }
  })
})

describe('不改口径：没条件的问题逐字不变', () => {
  const UNCHANGED = [
    '班里的成绩情况怎么样',
    '这个月考勤怎么样',
    '谈话和回访情况',
    '有哪些学生需要重点关注',
    '学业预警的学生有几个',
    '本月工作总结',
    '一共有多少学生',
    '宿舍检查情况',
    '班会开了几次',
    '张伟的电话是多少'
  ]

  it('这些问题里一个筛条件都抽不出来，回答不该多出任何一行', () => {
    for (const q of UNCHANGED) {
      const a = answerQuestion(q, makeStore())
      expect(a.text, q).not.toContain('⚠️')
      expect(a.text.startsWith('筛选条件'), q).toBe(false)
    }
  })

  it('契约没被这句话破坏：ids / title / refs 都还在', () => {
    const a = answerQuestion('计算机1班的成绩怎么样', makeStore())
    expect(a.ids).toEqual(['scores'])
    expect(a.title).toBe('成绩分布')
    expect(a.refs).toEqual([{ label: '成绩管理', route: '/scores' }])
    expect(a.narratable).toBe(true)
  })
})
