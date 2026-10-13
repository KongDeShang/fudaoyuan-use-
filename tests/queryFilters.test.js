import { describe, it, expect } from 'vitest'
import {
  parseTimeRange, extractClassFilter, classTokens, ambiguousClassToken,
  extractGender, extractQueryFilters, studentMatches,
  hasAnyFilter, describeFilters, inRange, studentLookup, rowMatches, applyRowFilters
} from '../src/renderer/src/utils/ai/queryFilters'

/**
 * 筛选参数提取。
 *
 * 这批之前，AI 对"三班的成绩"和"成绩"给出**逐字相同**的回答 —— 用户点了名，
 * 拿到的却是全量。所以这里的每一条断言都分两半：
 *   · 抽得出来的时候必须**准确**（范围闭区间、班级唯一、年份按"最近的那个"算）
 *   · 抽不出来的时候必须**返回 null**（宁可答宽，不能答错）
 *
 * 固定 now = 2026-10-03（周六）。很多用例的正确答案依赖"今天是几号"，
 * 用真实时间写断言会在几周后自己变红，所以一律注入。
 */
const NOW = new Date(2026, 9, 3)

const range = (q) => parseTimeRange(q, NOW)

describe('parseTimeRange：月份与年份', () => {
  it('本月 / 这个月 → 当月的首尾两天（闭区间，含月末）', () => {
    expect(range('本月考勤怎么样')).toMatchObject({ start: '2026-10-01', end: '2026-10-31' })
    expect(range('这个月的谈话')).toMatchObject({ start: '2026-10-01', end: '2026-10-31' })
  })

  it('上个月 → 九月，月末取 30 号（不是硬编码的 31）', () => {
    expect(range('上个月的情况')).toMatchObject({ start: '2026-09-01', end: '2026-09-30' })
  })

  it('二月按当年实际天数算（2025 不是闰年）', () => {
    expect(range('2025-2 的记录')).toMatchObject({ start: '2025-02-01', end: '2025-02-28' })
    expect(range('2024-2 的记录')).toMatchObject({ start: '2024-02-01', end: '2024-02-29' })
  })

  it('写明 年+月 时用写明的年份', () => {
    expect(range('2026年9月的谈话')).toMatchObject({ start: '2026-09-01', end: '2026-09-30' })
    expect(range('2025年12月份的成绩')).toMatchObject({ start: '2025-12-01', end: '2025-12-31' })
  })

  it('只写 年份 → 整年', () => {
    expect(range('2025年的成绩')).toMatchObject({ start: '2025-01-01', end: '2025-12-31' })
  })

  it('今年 / 去年 / 明年 / 前年 按相对年份算', () => {
    expect(range('今年的成绩')).toMatchObject({ start: '2026-01-01', end: '2026-12-31' })
    expect(range('去年的成绩')).toMatchObject({ start: '2025-01-01', end: '2025-12-31' })
    expect(range('明年的计划')).toMatchObject({ start: '2027-01-01', end: '2027-12-31' })
    expect(range('前年的记录')).toMatchObject({ start: '2024-01-01', end: '2024-12-31' })
  })

  it('回归：「去年12月」是那一个月，不是去年全年', () => {
    // 整年分支的正则先匹配到"去年"就把整句吃掉了，月份信息再也找不回来 ——
    // 于是"去年12月挂科的"被答成"去年全年"，数字全对、口径却是另一个。
    expect(range('去年12月的成绩')).toMatchObject({ start: '2025-12-01', end: '2025-12-31' })
    expect(range('去年 12 月份的成绩')).toMatchObject({ start: '2025-12-01', end: '2025-12-31' })
    // 阿拉伯与中文写法等价
    expect(range('去年十二月的成绩')).toMatchObject({ start: '2025-12-01', end: '2025-12-31' })
    expect(range('今年3月的谈话')).toMatchObject({ start: '2026-03-01', end: '2026-03-31' })
    expect(range('前年9月的记录')).toMatchObject({ start: '2024-09-01', end: '2024-09-30' })
    // 越界月份不认：退回整年理解，而不是编一个 13 月出来
    expect(range('去年13月的成绩')).toMatchObject({ start: '2025-01-01', end: '2025-12-31' })
  })

  /**
   * 审计 S5：`2026-09-30` 原先被解析成**整个九月**。
   *
   * 这条正则当时写的是 `(\d{4})-(\d{1,2})(?!\d)` —— `(?!\d)` 挡得住 `2026-090`，
   * 但 `-` 不是数字，所以 `2026-09-30` 照样命中，把"那一天"放大成"那一整月"：
   * 时间条件宽了 30 倍，答案里的数字全是整月的，而回显标签写着 09-01~09-30，
   * 用户多半读成"就是我要的那天"。`2026年9月30日` 也一样（那条「年+月」正则
   * 在"月"处收尾，"30日"被整个丢掉）。日期一旦被放大就不可恢复，
   * 所以必须让"最具体的说法"先认。
   */
  it('回归：完整的某一天不许被放大成整月（2026-09-30 / 2026年9月30日）', () => {
    for (const q of ['2026-09-30 的考勤', '2026/9/30 的考勤', '2026.9.30 的考勤', '2026年9月30日 的考勤', '2026年9月30号 的考勤']) {
      expect(range(q), q).toMatchObject({ start: '2026-09-30', end: '2026-09-30' })
    }
    // 带年份词的那一种
    expect(range('去年9月30日的谈话')).toMatchObject({ start: '2025-09-30', end: '2025-09-30' })
    expect(range('今年10月13日的记录')).toMatchObject({ start: '2026-10-13', end: '2026-10-13' })
  })

  it('某一天的回显带年月日，用户能一眼看出是按哪天算的', () => {
    const r = range('2026-09-30 的考勤')
    expect(r.key).toBe('day:2026-09-30')
    expect(r.label).toContain('2026 年 9 月 30 日')
    expect(r.label).toContain('2026-09-30')
  })

  it('只写年月时仍然是整月（新分支不许把月份抢走）', () => {
    expect(range('2026-09 的成绩')).toMatchObject({ start: '2026-09-01', end: '2026-09-30' })
    expect(range('2026年9月的成绩')).toMatchObject({ start: '2026-09-01', end: '2026-09-30' })
    expect(range('2026年9月份的成绩')).toMatchObject({ start: '2026-09-01', end: '2026-09-30' })
  })

  it('不存在的日期不认（2026-02-30 / 2026-9-31 退回更粗的说法，而不是编一天）', () => {
    expect(range('2026-02-30 的考勤'), '二月没有 30 号').not.toMatchObject({ start: '2026-02-30' })
    expect(range('2026-13-05 的记录'), '十三月不存在').not.toMatchObject({ start: '2026-13-05' })
  })

  it('回归：整年说法本身没被这条新分支抢走', () => {
    expect(range('去年的成绩')).toMatchObject({ start: '2025-01-01', end: '2025-12-31' })
    expect(range('去年的12个班')).toMatchObject({ start: '2025-01-01', end: '2025-12-31' })
  })


  it('光说月份：已过去取今年，还没到取去年（"最近的那个该月"）', () => {
    // 现在 10 月 → "九月"指刚过去的九月
    expect(range('九月份的谈话')).toMatchObject({ start: '2026-09-01', end: '2026-09-30' })
    // "十二月"还没到 → 指去年十二月
    const dec = range('十二月的成绩')
    expect(dec).toMatchObject({ start: '2025-12-01', end: '2025-12-31' })
    // 回显里必须看得见"去年"两个字，否则用户不知道 AI 跨年了
    expect(dec.label).toContain('去年')
  })

  it('中文数字与阿拉伯数字等价，十月/10月/十月份都是十月', () => {
    const a = range('十月的谈话')
    expect(a).toMatchObject({ start: '2026-10-01', end: '2026-10-31' })
    expect(range('10月的谈话')).toMatchObject({ start: a.start, end: a.end })
    expect(range('十月份的谈话')).toMatchObject({ start: a.start, end: a.end })
    // 十一月是中文数字里最容易写错的一个（'十' 后面跟 '一'）
    expect(range('十一月的谈话')).toMatchObject({ start: '2025-11-01', end: '2025-11-30' })
  })

  it('没有时间词就返回 null —— 不猜', () => {
    expect(range('成绩怎么样')).toBeNull()
    expect(range('三班的考勤')).toBeNull()
    expect(range('')).toBeNull()
    // 「最近」后面没有数字不算（"最近有多少学生需要关注"不是时间范围）
    expect(range('最近有多少学生需要关注')).toBeNull()
  })
})

describe('parseTimeRange：天 / 周 / 半年 / 学期', () => {
  it('今天 / 昨天 / 前天 都是单日闭区间', () => {
    expect(range('今天的谈话')).toMatchObject({ start: '2026-10-03', end: '2026-10-03' })
    expect(range('昨天的考勤')).toMatchObject({ start: '2026-10-02', end: '2026-10-02' })
    expect(range('前天的记录')).toMatchObject({ start: '2026-10-01', end: '2026-10-01' })
  })

  it('最近 N 天含今天，共 N 天（不是 N+1）', () => {
    expect(range('最近7天的谈话')).toMatchObject({ start: '2026-09-27', end: '2026-10-03' })
    expect(range('近1天的记录')).toMatchObject({ start: '2026-10-03', end: '2026-10-03' })
  })

  it('最近 N 周按 7N 天算', () => {
    expect(range('最近2周的谈话')).toMatchObject({ start: '2026-09-20', end: '2026-10-03' })
  })

  it('回归：中文数字也要认（「近三个月」曾经一个条件都抽不出来）', () => {
    // 这条是阶段 3 的**复杂问题判定器顺手撞出来的**：数"筛条件"时发现
    // 「计算机1班男生近三个月缺勤」只抽出 2 个条件（班级 + 性别），时间没了。
    // 查下去是 `(?:最近|近)\s*(\d+)` 只认阿拉伯数字 —— 而中文用户的自然写法是
    // 「近三个月」。后果不只是少一个条件：**没有任何条件被识别**，
    // 于是回答会静默按本月口径给出，连"条件用不上"的提示都不会有。
    expect(range('近三个月的考勤')).toMatchObject({ key: 'last:3m', start: '2026-08-01', end: '2026-10-03' })
    expect(range('最近三周的谈话')).toMatchObject({ key: 'last:3w', start: '2026-09-13', end: '2026-10-03' })
    expect(range('近三天的记录')).toMatchObject({ key: 'last:3d', start: '2026-10-01', end: '2026-10-03' })
    expect(range('最近两周')).toMatchObject({ key: 'last:2w' })
    // 阿拉伯数字那条老路不能因此坏掉
    expect(range('最近7天的谈话')).toMatchObject({ key: 'last:7d' })
  })

  it('本周从周一起算（2026-10-03 是周六）', () => {
    expect(range('这周谈话了几个人')).toMatchObject({ start: '2026-09-28', end: '2026-10-04' })
    expect(range('本周的任务')).toMatchObject({ start: '2026-09-28', end: '2026-10-04' })
  })

  it('上周是本周整体前移 7 天，起止都落在周一到周日', () => {
    expect(range('上周的考勤')).toMatchObject({ start: '2026-09-21', end: '2026-09-27' })
  })

  it('上半年 / 下半年 按自然半年切', () => {
    expect(range('上半年的成绩')).toMatchObject({ start: '2026-01-01', end: '2026-06-30' })
    expect(range('下半年的谈话')).toMatchObject({ start: '2026-07-01', end: '2026-12-31' })
  })

  it('本学期 = 当下所处的那个学期（十月在秋季学期）', () => {
    expect(range('本学期的情况')).toMatchObject({ start: '2026-09-01', end: '2027-01-31' })
  })

  it('上学期 = 前一个学期，十月时指当年 2–8 月（不是去年春天）', () => {
    // 这条是最容易写错的一条：按自然年会把"上学期"算成 2025 年上半年
    expect(range('上学期的成绩')).toMatchObject({ start: '2026-02-01', end: '2026-08-31' })
  })

  it('下学期 = 后一个学期，十月时指 2027 年 2–8 月', () => {
    expect(range('下学期的计划')).toMatchObject({ start: '2027-02-01', end: '2027-08-31' })
  })

  it('三月时：本学期是春季、上学期是刚过去的秋季（跨年）', () => {
    const MAR = new Date(2026, 2, 15)
    expect(parseTimeRange('本学期', MAR)).toMatchObject({ start: '2026-02-01', end: '2026-08-31' })
    expect(parseTimeRange('上学期', MAR)).toMatchObject({ start: '2025-09-01', end: '2026-01-31' })
  })

  it('一月份仍属于秋季学期（学期不按自然年切）', () => {
    const JAN = new Date(2026, 0, 20)
    expect(parseTimeRange('本学期', JAN)).toMatchObject({ start: '2025-09-01', end: '2026-01-31' })
  })
})

describe('extractClassFilter：唯一才用，不唯一就交回上层', () => {
  const students = [
    { name: '张三', class: '24安全1班', gender: '男' },
    { name: '李四', class: '24安全2班', gender: '女' },
    { name: '王五', class: '24材料1班', gender: '男' },
    { name: '赵六', class: '24材料2班', gender: '女' }
  ]

  it('全名原样出现 → 直接用', () => {
    expect(extractClassFilter('24安全1班的成绩', students)).toMatchObject({ value: '24安全1班' })
  })

  it('去掉年级前缀的简称，唯一时也能用（安全1班）', () => {
    expect(extractClassFilter('安全1班的成绩', students)).toMatchObject({ value: '24安全1班' })
  })

  it('"1班"同时命中两个班 → 返回 ambiguous，交回上层去问', () => {
    const r = extractClassFilter('1班的情况', students)
    expect(r.value).toBeUndefined()
    expect(r.ambiguous).toEqual(['24安全1班', '24材料1班'])
    // 猜一个出来就是错答：正确率 50%，且答错了看起来完全正常
    expect(r.value).toBeUndefined()
  })

  it('问句里没有班级词 → null（"班里"不算班级）', () => {
    expect(extractClassFilter('班里的成绩', students)).toBeNull()
    expect(extractClassFilter('成绩怎么样', students)).toBeNull()
  })

  it('学生表为空时不报错、返回 null', () => {
    expect(extractClassFilter('24安全1班的成绩', [])).toBeNull()
    expect(extractClassFilter('24安全1班', null)).toBeNull()
  })

  // 第 3 刀 · 3b：对比类问法要的是**两个**班（「A班和B班哪个好」），
  // 只抽一个会让"比较"变成"单侧数字"，而且看不出少了一半
  describe('classTokens：抽出全部能确定的班级（对比要用两个）', () => {
    it('两个班名都出现 → 按出现顺序各给一个', () => {
      const t = classTokens('24安全1班和24材料1班的成绩哪个好', students)
      expect(t.map(x => x.value)).toEqual(['24安全1班', '24材料1班'])
    })

    it('⚠️ 重叠要剔掉：全名里本身就含有唯一后缀，不去重会把一个班数成两个', () => {
      // 「24安全1班」里含唯一的「安全1班」，两边都会命中 ——
      // 不去重的后果是「一班和自己对比」（差值为 0，看起来像个结论）
      const t = classTokens('24安全1班的成绩', students)
      expect(t).toHaveLength(1)
      expect(t[0].value).toBe('24安全1班')
    })

    it('同一个班说了两遍只算一次', () => {
      const t = classTokens('24安全1班和24安全1班哪个好', students)
      expect(t).toHaveLength(1)
    })

    it('顺序按句子里真正出现的位置，不按学生表的顺序', () => {
      const t = classTokens('24材料2班比24安全1班高多少', students)
      expect(t.map(x => x.value)).toEqual(['24材料2班', '24安全1班'])
    })

    it('一个都没说 → 空数组（不是 null，调用方直接 map/取长度）', () => {
      expect(classTokens('成绩怎么样', students)).toEqual([])
      expect(classTokens('', students)).toEqual([])
      expect(classTokens('24安全1班', null)).toEqual([])
    })

    it('含糊的「1班」抽不出来，由 ambiguousClassToken 单独回话', () => {
      expect(classTokens('1班的成绩', students)).toEqual([])
      expect(ambiguousClassToken('1班的成绩', students))
        .toEqual({ raw: '1班', options: ['24安全1班', '24材料1班'] })
      // ⚠️ ambiguousClassToken **不判断"用户是不是已经说清了"** ——
      // 「24安全1班」里也含"1班"，所以它照样会报出含糊。判断由调用方做：
      // extractClassFilter 先看 tokens，说清了就轮不到问
      expect(extractClassFilter('24安全1班的成绩', students).value).toBe('24安全1班')
      expect(extractClassFilter('24安全1班的成绩', students).ambiguous).toBeUndefined()
      expect(extractClassFilter('1班的成绩', students).ambiguous).toEqual(['24安全1班', '24材料1班'])
    })
  })
})

describe('extractGender / extractQueryFilters / 回显', () => {
  it('只认「男生 / 女生」这类明确说法', () => {
    expect(extractGender('女生的成绩')).toMatchObject({ value: '女' })
    expect(extractGender('男生宿舍')).toMatchObject({ value: '男' })
    // 「男女比例」问的是分布，不是筛一半人 —— 收进来会答成"男生 119 人"
    expect(extractGender('男女比例')).toBeNull()
    expect(extractGender('成绩怎么样')).toBeNull()
  })

  it('三类条件一次抽齐，并在 raw 里留下是按哪个词理解的', () => {
    const students = [{ name: '张三', class: '24安全1班', gender: '男' }]
    const f = extractQueryFilters('上个月24安全1班女生的谈话', { students, now: NOW })
    expect(f.class).toBe('24安全1班')
    expect(f.gender).toBe('女')
    // 「女生」先于「班级」被抽出？顺序无关，重要的是都在 —— 且原始的月份词留着
    expect(f.range).toMatchObject({ start: '2026-09-01', end: '2026-09-30' })
    expect(f.raw).toContain('上个月')
  })

  it('hasAnyFilter：含糊的班级不算"有条件"（否则会答出一句"条件用不上"）', () => {
    const students = [
      { name: '张三', class: '24安全1班' },
      { name: '李四', class: '24材料1班' }
    ]
    const f = extractQueryFilters('1班的成绩', { students, now: NOW })
    expect(f.class).toBeNull()
    expect(f.ambiguousClass.options.length).toBe(2)
    expect(hasAnyFilter(f)).toBe(false)
    // 但班级名本身仍要抽出来，上层才能回一句"你是指哪个班"
    expect(f.ambiguousClass.raw).toBe('1班')
  })

  it('describeFilters 必须带上范围的两个端点，而不是只说"本月"', () => {
    const students = [{ name: '张三', class: '24安全1班' }]
    const f = extractQueryFilters('本月24安全1班的谈话', { students, now: NOW })
    const text = describeFilters(f)
    expect(text).toContain('24安全1班')
    expect(text).toContain('2026-10-01')
    expect(text).toContain('2026-10-31')
  })
})

describe('inRange / rowMatches / applyRowFilters', () => {
  const r = { start: '2026-09-01', end: '2026-09-30' }

  it('inRange 比到"日"为止，带时间的记录按当天算', () => {
    expect(inRange('2026-09-01', r)).toBe(true)
    expect(inRange('2026-09-30', r)).toBe(true)
    expect(inRange('2026-10-01', r)).toBe(false)
    expect(inRange('2026-08-31', r)).toBe(false)
    // 月末 23:00 的那条属于 9 月，不能被时间部分顶到 10 月去
    expect(inRange('2026-09-30T23:00:00.000Z', r)).toBe(true)
  })

  it('日期读不出来的记录算不匹配 —— 筛选不能越筛越多', () => {
    expect(inRange('', r)).toBe(false)
    expect(inRange(undefined, r)).toBe(false)
    expect(inRange('2026/9/15', r)).toBe(false)   // 斜杠日期：读不懂就是读不懂
  })

  it('条件为空时原样返回（同一个引用，不做无谓复制）', () => {
    const rows = [{ a: 1 }]
    expect(applyRowFilters(rows, null, {}, () => null)).toBe(rows)
  })

  it('班级 / 性别走学生档案；查不到学生的记录一律筛掉', () => {
    const store = {
      students: [
        { name: '张三', class: '24安全1班', gender: '男' },
        { name: '李四', class: '24安全2班', gender: '女' }
      ]
    }
    const lookup = studentLookup(store)
    const spec = { nameField: 'studentName', dateField: 'date' }
    const rows = [
      { studentName: '张三', date: '2026-09-10' },
      { studentName: '李四', date: '2026-09-11' },
      { studentName: '查无此人', date: '2026-09-12' },
      { studentName: '', date: '2026-09-13' }
    ]
    expect(applyRowFilters(rows, { class: '24安全1班' }, spec, lookup).map(x => x.studentName))
      .toEqual(['张三'])
    expect(applyRowFilters(rows, { gender: '女' }, spec, lookup).map(x => x.studentName))
      .toEqual(['李四'])
    expect(applyRowFilters(rows, { class: '24安全1班', gender: '女' }, spec, lookup))
      .toEqual([])
  })

  it('记录自带班级字段时优先用记录自己的（班会记录是这样的）', () => {
    const lookup = studentLookup({ students: [] })
    const spec = { classField: 'class', dateField: 'date' }
    const rows = [{ class: '24安全1班', date: '2026-09-10' }, { class: '24材料1班', date: '2026-09-11' }]
    expect(applyRowFilters(rows, { class: '24安全1班' }, spec, lookup).length).toBe(1)
  })

  it('该域没有日期字段时，带时间条件的记录一条都不留（不静默当全量）', () => {
    const lookup = studentLookup({ students: [{ name: '张三', class: '24安全1班' }] })
    const rows = [{ studentName: '张三' }]
    // spec 里没写 dateField = 这个域没法按时间筛
    expect(rowMatches(rows[0], { range: { start: '2026-01-01', end: '2026-12-31' } }, { nameField: 'studentName' }, lookup))
      .toBe(false)
  })

  it('studentLookup 与 store 的索引同规则：在读优先、同名先到先得、查不到返回 null', () => {
    const lookup = studentLookup({
      students: [{ name: '张三', class: '24安全1班', gender: '男' }],
      alumni: [
        { name: '张三', class: '已毕业', gender: '男' },
        { name: '王五', class: '23级', gender: '男' }
      ]
    })
    expect(lookup('张三').class).toBe('24安全1班')   // 在读优先
    expect(lookup('王五').class).toBe('23级')        // 只在往届里的也查得到
    expect(lookup('查无此人')).toBeNull()
    expect(lookup('')).toBeNull()
  })
})

describe('否定条件（不是/非/除了）：反向筛选', () => {
  const STUDENTS = [
    { name: '张伟', class: '计算机1班', gender: '男', nation: '汉族', politicalStatus: '共青团员', hometown: '云南·昆明', dormBuilding: '2号楼', dormRoom: '301' },
    { name: '丁一', class: '计算机1班', gender: '男', nation: '汉族', politicalStatus: '中共党员', hometown: '云南·曲靖', dormBuilding: '2号楼', dormRoom: '302' },
    { name: '李四', class: '计算机2班', gender: '女', nation: '回族', politicalStatus: '共青团员', hometown: '贵州·贵阳', dormBuilding: '3号楼', dormRoom: '201' },
    { name: '王芳', class: '计算机2班', gender: '女', nation: '汉族', politicalStatus: '共青团员', hometown: '四川·成都', dormBuilding: '3号楼', dormRoom: '202' }
  ]

  it('抽得出否定：不是计算机1班的女生 → class 带 negations', () => {
    const f = extractQueryFilters('不是计算机1班的女生', { students: STUDENTS })
    expect(f.class).toBe('计算机1班')
    expect(f.gender).toBe('女')
    expect(f.negations).toMatchObject({ class: true })
    // 反向后命中计算机2班的女生
    const matched = STUDENTS.filter(s => studentMatches(s, f))
    expect(matched.map(s => s.name).sort()).toEqual(['李四', '王芳'])
  })

  it('「非」单字与「除了」同样认', () => {
    expect(extractQueryFilters('非计算机1班的学生', { students: STUDENTS }).negations.class).toBe(true)
    expect(extractQueryFilters('除了计算机1班的以外', { students: STUDENTS }).negations.class).toBe(true)
  })

  it('籍贯否定：不是云南的 → 云南籍全被排除', () => {
    const f = extractQueryFilters('不是云南籍的女生', { students: STUDENTS })
    expect(f.student.nativePlace).toBe('云南')
    expect(f.negations.nativePlace).toBe(true)
    const matched = STUDENTS.filter(s => studentMatches(s, f))
    expect(matched.map(s => s.name).sort()).toEqual(['李四', '王芳'])
  })

  it('民族 / 政治面貌 / 宿舍否定也生效', () => {
    const f = extractQueryFilters('非汉族的学生', { students: STUDENTS })
    expect(f.negations.nation).toBe(true)
    expect(STUDENTS.filter(s => studentMatches(s, f)).map(s => s.name)).toEqual(['李四'])

    const p = extractQueryFilters('不是党员的学生', { students: STUDENTS })
    expect(p.negations.political).toBe(true)
    expect(STUDENTS.filter(s => studentMatches(s, p)).map(s => s.name).sort())
      .toEqual(['张伟', '李四', '王芳'])

    const d = extractQueryFilters('不住2号楼的学生', { students: STUDENTS })
    expect(d.negations.dorm).toBe(true)
    expect(STUDENTS.filter(s => studentMatches(s, d)).map(s => s.name).sort())
      .toEqual(['李四', '王芳'])
  })

  it('回显带「非」：班级 非计算机1班 · 性别 女', () => {
    const f = extractQueryFilters('不是计算机1班的女生', { students: STUDENTS })
    expect(describeFilters(f)).toBe('班级 非计算机1班 · 性别 女')
  })

  it('没带否定时照常（不产生 negations，回显不带"非"）', () => {
    const f = extractQueryFilters('计算机1班的女生', { students: STUDENTS })
    expect(f.negations).toBeNull()
    expect(describeFilters(f)).toBe('班级 计算机1班 · 性别 女')
  })

  it('记录行同样支持反向（rowMatches 走 lookup）', () => {
    const lookup = studentLookup({ students: STUDENTS })
    const spec = { nameField: 'studentName', dateField: 'date' }
    const rows = [
      { studentName: '张伟', date: '2026-09-10' },
      { studentName: '李四', date: '2026-09-11' }
    ]
    const f = extractQueryFilters('不是计算机1班的学生', { students: STUDENTS })
    expect(applyRowFilters(rows, f, spec, lookup).map(x => x.studentName)).toEqual(['李四'])
  })
})
