import { describe, it, expect } from 'vitest'
import {
  parseShape, describeShape, hasShape, SHAPE_LABELS
} from '../src/renderer/src/utils/ai/queryShape.js'

/**
 * 第 3 刀 · 3b：**输出形态的解析**（问句 → 排名/分组/趋势/对比）。
 *
 * 这一层只做一件事，但做错的代价很大：**把"没说的"认成"说了的"**。
 * 用户问「哪些学生需要重点关注」，如果被认成"排行榜"，他会收到一份把人按
 * 某个指标排序的名单 —— 数字没错、口径也写着，但答的是另一个问题，
 * 而且看不出来。所以这里的用例过半是在钉**不认**的情形。
 *
 * 四个形态各有一个"必须认出来"的典型问法，以及若干"看着像、其实不是"的反例。
 */

/** 两个班名在句子里各出现一次时，classTokens 由 answer.js 抽好传进来 */
const ctx2 = {
  classTokens: [
    { value: '计算机1班', raw: '计算机1班' },
    { value: '计算机2班', raw: '计算机2班' }
  ]
}

describe('① 排名：必须带比较级或「前/后 N」', () => {
  it('「前 3 名」取到数字 3，默认降序', () => {
    const s = parseShape('成绩最好的前3名是谁')
    expect(s.mode).toBe('rank')
    expect(s.n).toBe(3)
    expect(s.dir).toBe('desc')
    expect(s.byGroup).toBeNull()
  })

  it('没有写 N 时默认取 5 名（不是"全部"，也不是 10）', () => {
    expect(parseShape('谁挂科最多').n).toBe(5)
  })

  it('中文数字也认：「前二十名」= 20', () => {
    expect(parseShape('前二十名是谁').n).toBe(20)
  })

  it('「最少 / 最差 / 倒数 / 后 N 名」是升序那一端', () => {
    for (const q of ['谁挂科最少', '成绩最差的是谁', '倒数第三名是谁', '后3名是谁']) {
      expect(parseShape(q).dir).toBe('asc')
    }
    // 升序的反面：带"最多/最好"的一律降序，免得两个方向反过来
    expect(parseShape('谁挂科最多').dir).toBe('desc')
    expect(parseShape('成绩最好的是谁').dir).toBe('desc')
  })

  it('「各班成绩排名」是**按班级排名**，不是"分组"也不是"按人排名"', () => {
    const s = parseShape('各班的成绩排名')
    expect(s.mode).toBe('rank')
    expect(s.byGroup).toBe('class')
  })

  it('「前 N 名」的 N 按用户说的给，**不夹到常数**', () => {
    // 这里原来断言 `前999名 → 50`，即"夹在 1–50，免得打印一整页"。那个上限是
    // 悄悄生效的：问「前100名」和「前150名」都只拿到 50 行，而首行照着 50 印
    // 「取前 50 名」—— 改了用户的数、还不说，屏幕上没有任何一处能察觉。
    // 现在用户要几名就给几名，唯一的天然上限是**库里能排出来的人**，
    // 够不着时由 answerShape 在答案里明写（见 answerShape.test.js 的同名用例）。
    expect(parseShape('前100名').n).toBe(100)
    expect(parseShape('前150名').n).toBe(150)
    expect(parseShape('前999名').n).toBe(999)
    // 四位数不能再被截成「前100」：原来 numStr 正则是 `\d{1,3}`
    expect(parseShape('前1000名').n).toBe(1000)
    // `TOP` 原来用 `\d{1,2}`，于是 TOP100 被读成 TOP10 —— 悄悄少给 10 倍
    expect(parseShape('TOP100 成绩').n).toBe(100)
    // 「第1000名」原来连排名形态都进不去（`第` 后面只许 1–3 位再紧跟"名"），
    // 会退化成一段概览，而不是一份榜
    expect(parseShape('第1000名')).toMatchObject({ mode: 'rank', n: 1000 })
    // 0 仍然夹到 1：一次都不列等于没答（且"前0名"多半是试探，给 1 条最好懂）
    expect(parseShape('前0名').n).toBe(1)
    // 没写 N 才是默认 5
    expect(parseShape('谁成绩最好').n).toBe(5)
  })

  it('「哪个班的成绩最好」是按**班级**排名，不是按学生排名', () => {
    // 不收"哪个班"当分组键的话，它会答出一串人名 —— 用户问的是班
    expect(parseShape('哪个班的成绩最好')).toMatchObject({ mode: 'rank', byGroup: 'class' })
    expect(parseShape('哪科成绩最好')).toMatchObject({ mode: 'rank', byGroup: 'subject' })
  })

  it('⚠️ 复数的「哪几个班」是同一个问题，不能只收单数', () => {
    // 漏了复数时的后果和漏了单数时一模一样：byGroup 空 → 答出一串人名。
    // 而这两种说法在口语里的出现频率差不多，只修单数等于修了一半。
    for (const q of ['哪几个班的成绩最好', '哪几班的成绩最好', '哪几个班级成绩最好']) {
      expect(parseShape(q), q).toMatchObject({ mode: 'rank', byGroup: 'class' })
    }
  })


  it('「第一名 / 冠军 / 榜首 / Top3 / 垫底」也是排名触发词', () => {
    expect(parseShape('谁成绩排第一')).toMatchObject({ mode: 'rank', n: 1, dir: 'desc' })
    expect(parseShape('谈话次数第一名是谁')).toMatchObject({ mode: 'rank', n: 1, dir: 'desc' })
    expect(parseShape('谁谈话最多拿冠军')).toMatchObject({ mode: 'rank', n: 1, dir: 'desc' })
    expect(parseShape('谁荣誉最多是榜首')).toMatchObject({ mode: 'rank', n: 1, dir: 'desc' })
    expect(parseShape('缺勤最多的 Top3 是谁')).toMatchObject({ mode: 'rank', n: 3, dir: 'desc' })
    expect(parseShape('谁垫底')).toMatchObject({ mode: 'rank', dir: 'asc' })
    expect(parseShape('谁倒数第一')).toMatchObject({ mode: 'rank', n: 1, dir: 'asc' })
  })

  it('⚠️ 不认的反例：「谁/哪些」不是排名触发词', () => {
    // 「哪些学生需要重点关注」也带"学生"二字 —— 宽一点就会把它答成排行榜
    expect(parseShape('哪些学生需要重点关注')).toBeNull()
    expect(parseShape('谁需要重点关注')).toBeNull()
    // 「最近」里有"最"，但 RANK_RE 不收光杆的"最"
    expect(parseShape('最近有什么情况')).toBeNull()
  })
})

describe('② 分组：问的是"按什么分"', () => {
  it('各科 / 各班 / 按性别 / 按状态 各认各的键', () => {
    expect(parseShape('各科成绩怎么样').key).toBe('subject')
    expect(parseShape('各班成绩怎么样').key).toBe('class')
    expect(parseShape('成绩按性别分布').key).toBe('gender')
    expect(parseShape('各状态的任务分布').key).toBe('status')
    expect(parseShape('各优先级有多少任务').key).toBe('priority')
  })

  it('光说"分布"不带"按什么"：键留空，由各域挑默认维度', () => {
    const s = parseShape('成绩分布情况')
    expect(s.mode).toBe('group')
    expect(s.key).toBeNull()
  })

  it('排名优先于分组：「各班成绩排名」答的是排名（见上一条同款用例）', () => {
    expect(parseShape('各班的成绩排名').mode).toBe('rank')
    // 而只说分组时才是分组
    expect(parseShape('各班成绩分布').mode).toBe('group')
  })
})

describe('③ 趋势：单位与桶数', () => {
  it('默认按月、6 个桶', () => {
    const s = parseShape('最近的成绩趋势')
    expect(s.mode).toBe('trend')
    expect(s.unit).toBe('month')
    expect(s.buckets).toBe(6)
  })

  it('「近 N 个月 / 周 / 天」里的 N 直接当桶数', () => {
    expect(parseShape('近3个月的谈话趋势').buckets).toBe(3)
    expect(parseShape('最近7天的记录趋势').buckets).toBe(7)
  })

  it('按周/按天改单位，桶数也有各自的默认值', () => {
    expect(parseShape('按周的考勤趋势').unit).toBe('week')
    expect(parseShape('按周的考勤趋势').buckets).toBe(8)
    expect(parseShape('每天的记录变化').unit).toBe('day')
  })

  it('说了"半年"但没给数字：退回默认 6 个月，不硬猜成 5 或 12', () => {
    expect(parseShape('最近半年的成绩走势').buckets).toBe(6)
  })
})

describe('④ 对比：两侧都要点名才算数', () => {
  it('男生 vs 女生：谁写在前面谁当"前者"', () => {
    const a = parseShape('男生和女生的成绩哪个好')
    expect(a.mode).toBe('compare')
    expect(a.sides.map(s => s.value)).toEqual(['男', '女'])
    // 反过来问，方向必须跟着反过来 —— 否则结论会正好说反
    const b = parseShape('女生比男生的成绩高多少')
    expect(b.sides.map(s => s.value)).toEqual(['女', '男'])
  })

  it('两个班级：两侧由 classTokens 给（answer.js 抽好后传进来）', () => {
    const s = parseShape('计算机1班和计算机2班的成绩哪个好', ctx2)
    expect(s.mode).toBe('compare')
    expect(s.sides.map(x => x.value)).toEqual(['计算机1班', '计算机2班'])
  })

  it('⚠️ 「哪个好」不要求后面跟"班"字（最常见的说法就是光杆的）', () => {
    expect(parseShape('计算机1班和计算机2班哪个好', ctx2).mode).toBe('compare')
  })

  it('对比优先于排名：两侧都点名时不再当排行榜', () => {
    // 句子里同时有「谁…好」（像排名）和两个性别（是对比）
    const s = parseShape('男生和女生谁的成绩好')
    expect(s.mode).toBe('compare')
    expect(s.sides).toHaveLength(2)
  })

  it('只说了"对比"没说跟谁比：认出来，但 sides 为空（上层据此提示，不静默降级）', () => {
    const s = parseShape('成绩对比一下')
    expect(s.mode).toBe('compare')
    expect(s.sides).toBeNull()
  })

  it('环比/同比：两侧是**时间段**，各自带区间（否则用户没法核对"上个月"指哪几天）', () => {
    const now = new Date('2026-10-15T10:00:00')
    const s = parseShape('这个月的谈话和上个月比怎么样', { now })
    expect(s.mode).toBe('compare')
    expect(s.rangeCompare).toBe(true)
    expect(s.sides.map(x => x.kind)).toEqual(['range', 'range'])
    // 两侧的出现顺序 = 问句里的顺序（与"男生和女生"同一条约定），跨度写出来
    expect(s.sides.map(x => x.label)).toEqual(['本月', '上个月'])
    expect(s.sides.map(x => x.span)).toEqual(['2026-10', '2026-09'])
    expect(s.sides[0]).toMatchObject({ from: '2026-10-01', to: '2026-10-31' })
    expect(s.sides[1]).toMatchObject({ from: '2026-09-01', to: '2026-09-30' })
  })

  it('只说"和上个月比"：另一侧补成**现在**这一段，且现在排前面', () => {
    const now = new Date('2026-10-15T10:00:00')
    // 「和上个月比怎么样」问的是"现在比起那会儿如何" —— 结论按"本月 比 上个月 多 X"
    // 读才顺。补错方向（补成"8 月"）会得出一句数字全对、却答了另一个问题的结论
    const s = parseShape('谈话和上个月比怎么样', { now })
    expect(s.sides.map(x => x.label)).toEqual(['本月', '上个月'])
    expect(s.sides.map(x => x.span)).toEqual(['2026-10', '2026-09'])
  })

  it('同比是**去年同一段**，不是去年整年（差一个数量级的错）', () => {
    const now = new Date('2026-10-15T10:00:00')
    const s = parseShape('本月的成绩同比怎么样', { now })
    expect(s.sides[1].label).toBe('去年同月')
    expect(s.sides[1]).toMatchObject({ from: '2025-10-01', to: '2025-10-31' })
  })

  /**
   * 审计 M3：「去年同日」原先按 **-365 天** 算。
   *
   * 一整年的天数取决于那一年是不是闰年，365 天只在平年成立。实测（修复前）：
   * 2024-06-15 → 2023-06-16、2024-03-01 → 2023-03-02
   * —— 凡"去年那一整年含 2 月 29 日"的日期全错一天。同比是把两条数据相减，
   * 错一天意味着结论建立在错位的数据上，而回显日期（2023-06-16）看着完全正常。
   */
  it('同比的"去年同日"按**日历年**回退，闰年不多不少一天', () => {
    // 2024 是闰年 → 2024-06-15 的去年同日必须是 2023-06-15（-365 会给出 06-16）
    const a = parseShape('今天的考勤同比怎么样', { now: new Date('2024-06-15T10:00:00') })
    expect(a.sides[1].label).toBe('去年同日')
    expect(a.sides[1]).toMatchObject({ from: '2023-06-15', to: '2023-06-15' })

    // 3 月 1 日同理（-365 会跨到 03-02）
    const b = parseShape('今天的考勤同比怎么样', { now: new Date('2024-03-01T10:00:00') })
    expect(b.sides[1]).toMatchObject({ from: '2023-03-01', to: '2023-03-01' })

    // 平年当然也要对（这条以前就是对的，别被改坏）
    const c = parseShape('今天的考勤同比怎么样', { now: new Date('2023-06-15T10:00:00') })
    expect(c.sides[1]).toMatchObject({ from: '2022-06-15', to: '2022-06-15' })
  })

  it('2 月 29 日的"去年同日"退到 2 月 28 日，**不许溢出到 3 月**', () => {
    // 2023 年没有 2/29：直接 new Date(2023, 1, 29) 会溢出成 3/1，
    // 那会让"去年同日"跨进另一个月（口径直接错位到另一段数据）
    const s = parseShape('今天的考勤同比怎么样', { now: new Date('2024-02-29T10:00:00') })
    expect(s.sides[1]).toMatchObject({ from: '2023-02-28', to: '2023-02-28' })
  })

  it('⚠️「本月和去年比」跨度不明，宁可说清也不猜（猜错是个像样的错数）', () => {
    const now = new Date('2026-10-15T10:00:00')
    // "去年"可能是去年同月（同比）也可能是去年整年 —— 两种都讲得通，
    // 猜错会印出"本月 80 分 vs 去年 79 分"这种看着完全正常的错结论
    const s = parseShape('本月的成绩和去年比怎么样', { now })
    expect(s.sides).toBeNull()
    expect(s.rangeWhy).toContain('跨度不一样')
    expect(s.rangeWhy).toContain('同比')     // 并且告诉他该怎么写
  })

  it('一年比一年（今年 vs 去年）就按整年比，不会缩成同月', () => {
    const now = new Date('2026-10-15T10:00:00')
    const s = parseShape('今年的谈话和去年比怎么样', { now })
    expect(s.sides.map(x => x.span)).toEqual(['2026', '2025'])
  })

  it('⚠️ 两侧颗粒度不一样大时不硬比：认出来，说清为什么比不了', () => {
    const now = new Date('2026-10-15T10:00:00')
    // 一边一个月、一边一整年 —— 差值没有任何含义，但代码"能算出个数"，
    // 所以必须在这里挡住，而不是等它印出一个漂亮的错数
    const s = parseShape('本月和去年对比一下成绩', { now })
    expect(s.mode).toBe('compare')
    expect(s.sides).toBeNull()
    expect(s.rangeWhy).toContain('跨度不一样')
  })

  it('「环比」两个字本身也算点了名：配一个时间段就够', () => {
    const now = new Date('2026-10-15T10:00:00')
    const s = parseShape('这个月的谈话环比怎么样', { now })
    expect(s.mode).toBe('compare')
    expect(s.rangeCompare).toBe(true)
    expect(s.sides.map(x => x.span)).toEqual(['2026-10', '2026-09'])
  })

  it('光说"环比"不给时间段：认出来但没有两侧，理由挂在 rangeWhy 上', () => {
    const s = parseShape('谈话环比一下')
    expect(s.mode).toBe('compare')
    expect(s.sides).toBeNull()
    expect(s.rangeWhy).toContain('没说清跟哪个时间段比')
  })
})

describe('⑤ 没有形态词 → null（调用方据此逐字答概览）', () => {
  it('「成绩怎么样」这类纯概览问法一律返回 null', () => {
    for (const q of ['成绩怎么样', '本月谈话情况', '就业落实率怎么样', '心理摸排情况']) {
      expect(parseShape(q)).toBeNull()
    }
  })

  it('空串 / 非字符串不会炸', () => {
    expect(parseShape('')).toBeNull()
    expect(parseShape(null)).toBeNull()
    expect(parseShape(undefined)).toBeNull()
  })
})

describe('⑥ 度量提示：问句点名了哪个量', () => {
  it('挂科 → 不及格记录数；次数 → 条数；得分率 → 率', () => {
    expect(parseShape('谁挂科最多').metric).toBe('failCount')
    expect(parseShape('谁谈话次数最少').metric).toBe('count')
    expect(parseShape('各科得分率怎么样').metric).toBe('rate')
    expect(parseShape('谁平均分最高').metric).toBe('avg')
  })

  it('没点名 → metric 为空，由各域挑默认度量', () => {
    expect(parseShape('各班的排名').metric).toBeNull()
  })
})

describe('⑦ 回显：形态要能写成人话', () => {
  it('每种形态各有说法，且带上用户给的条件', () => {
    expect(describeShape(parseShape('成绩最好的前3名是谁'))).toContain('前 3 名')
    expect(describeShape(parseShape('成绩最差的后2名'))).toContain('后 2 名')
    expect(describeShape(parseShape('各科成绩怎么样'))).toBe('按科目分组')
    expect(describeShape(parseShape('最近的成绩趋势'))).toContain('近 6 个月的')
    expect(describeShape(parseShape('男生和女生的成绩哪个好'))).toContain('男生 与 女生')
    expect(describeShape(parseShape('每人平均几门不及格'))).toBe('按人摊开算人均')
  })

  it('没形态 / 没说清两侧时，不编一句像模像样的说明', () => {
    expect(describeShape(null)).toBe('')
    expect(describeShape(parseShape('成绩对比一下'))).toBe('对比')
  })

  it('hasShape 与 SHAPE_LABELS 是上层判断"要不要走形态"的唯一入口', () => {
    expect(hasShape(parseShape('各科成绩怎么样'))).toBe(true)
    expect(hasShape(parseShape('成绩怎么样'))).toBe(false)
    expect(hasShape(null)).toBe(false)
    // 这批加了 percapita（人均）。这张表同时是"档位提示语"的取词处，
    // 多一个少一个都会让某个形态在某处变成无名氏（见 answer.js 的 shapeGateNote）
    expect(Object.keys(SHAPE_LABELS)).toEqual(['rank', 'group', 'trend', 'compare', 'percapita'])
  })
})
