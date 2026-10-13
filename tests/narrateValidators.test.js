import { describe, it, expect } from 'vitest'
import {
  extractNumbers,
  dedupeLoop,
  verifyNumbersSubset,
  verifyNarrationShape,
  verifyNotPromptEcho,
  verifyNarrationComplete,
  normalizeNarrated
} from '../src/renderer/src/utils/ai/narrateValidators.js'

/**
 * 叙述层校验（纯函数）。
 *
 * 这一组是"可审计 AI"架构里唯一 100% 可单测的资产：给它两段文字就能断言结果，
 * 不需要 store、不需要假模型、不需要 Electron。所以测试密度最高。
 *
 * 下面几条是真正踩过或**明确想过会踩**的坑，不是凑覆盖率 ——
 * 尤其末尾两条"回归"，它们的作用是阻止后人"顺手把规则放宽"。
 */

describe('extractNumbers', () => {
  it('提出所有数字并去重', () => {
    expect(extractNumbers('共 42 人，重点关注 6 人，其中一级 2 人、二级 2 人')).toEqual(['42', '6', '2'])
  })

  it('保留小数与负号', () => {
    expect(extractNumbers('平均得分率 76.4%，环比 -3.2')).toEqual(['76.4', '-3.2'])
  })

  it('空值与非字符串不抛异常', () => {
    expect(extractNumbers('')).toEqual([])
    expect(extractNumbers(null)).toEqual([])
    expect(extractNumbers(undefined)).toEqual([])
    expect(extractNumbers({})).toEqual([])
  })
})

describe('dedupeLoop — 0.5B 的循环重复输出', () => {
  it('短文本原样返回（≤60 字不触发，避免误伤正常的长句）', () => {
    const s = '本月共 42 人。'
    expect(dedupeLoop(s)).toBe(s)
  })

  it('首段二次出现时截断到第二次出现处', () => {
    const head = '甲'.repeat(40)
    const tail = '乙'.repeat(10)
    expect(dedupeLoop(head + tail + head)).toBe(head + tail)
  })

  it('只出现一次的重复前缀不误截', () => {
    const s = '甲'.repeat(50) + '乙'.repeat(50)
    expect(dedupeLoop(s)).toBe(s)
  })
})

describe('verifyNumbersSubset — 内容不变量', () => {
  const conclusion = '共 42 人，重点关注 6 人（一级 2 人），平均得分率 76.4%。'

  it('只复述子集 → 通过', () => {
    expect(verifyNumbersSubset(conclusion, '共 42 人，其中 6 人需要重点关注。').ok).toBe(true)
  })

  it('模型新造数字 → 失败并列出违规项', () => {
    const r = verifyNumbersSubset(conclusion, '共 42 人，其中 7 人需要重点关注。')
    expect(r.ok).toBe(false)
    expect(r.violated).toEqual(['7'])
  })

  it('把原文数字改写（42→43）同样失败', () => {
    const r = verifyNumbersSubset(conclusion, '共 43 人需要重点关注。')
    expect(r.ok).toBe(false)
    expect(r.violated).toEqual(['43'])
  })

  it('原文数字一个不提、全是别的数字 → 失败', () => {
    const r = verifyNumbersSubset(conclusion, '共 100 人。')
    expect(r.ok).toBe(false)
    expect(r.violated).toEqual(['100'])
  })
})

describe('verifyNarrationShape — 形状守卫', () => {
  it('正常叙述通过', () => {
    const r = verifyNarrationShape('本月共完成 15 人次谈话，其中 3 项任务已经逾期。')
    expect(r.ok).toBe(true)
    expect(r.reason).toBe('')
  })

  it('结尾问号 → shape-question（全角半角都算）', () => {
    expect(verifyNarrationShape('本月谈话记录是否需要补充？').reason).toBe('shape-question')
    expect(verifyNarrationShape('本月谈话记录是否需要补充?').reason).toBe('shape-question')
  })

  it('复读 prompt 本身 → shape-echo', () => {
    expect(verifyNarrationShape('以上内容显示重点关注学生有 2 人。').reason).toBe('shape-echo')
    expect(verifyNarrationShape('上述资料中提到了成绩分布情况。').reason).toBe('shape-echo')
  })

  it('把问题推回给用户 → shape-ask-back', () => {
    expect(verifyNarrationShape('请告知本月谈话记录是否需要补充。').reason).toBe('shape-ask-back')
  })

  it('去标点后过短 → shape-empty', () => {
    expect(verifyNarrationShape('好的。').reason).toBe('shape-empty')
    expect(verifyNarrationShape('').reason).toBe('shape-empty')
  })

  /**
   * 回归：特征表刻意**不含** "根据以上"。
   * 它是正常叙述里的常用连接词（"根据以上数据，建议…"），放进来会把好输出一起打掉。
   * 这条测试的作用就是：后代若"顺手把特征放宽"，这里会红。
   */
  it('回归：正常叙述里的"根据以上分析"必须通过', () => {
    const r = verifyNarrationShape('根据以上分析，建议加大对重点关注学生的谈话频次。')
    expect(r.ok).toBe(true)
    expect(r.reason).toBe('')
  })

  /**
   * 回归：数字校验与形状校验是两件事。
   * 这句反问里的数字全部来自原文（数字校验会放过它），必须靠形状守卫拦下 ——
   * 拦不住就会在屏幕上印一句反问。
   */
  it('回归：数字全部合法但整段在反问，仍被形状守卫拦下', () => {
    const conclusion = '本月谈话 15 人次。'
    expect(verifyNumbersSubset(conclusion, '以上内容中 15 人次的说法是否需要核对？').ok).toBe(true)
    expect(verifyNarrationShape('以上内容中 15 人次的说法是否需要核对？').ok).toBe(false)
  })
})

describe('normalizeNarrated — 输出侧清洗', () => {
  it('剥掉括号序号', () => {
    expect(normalizeNarrated('(1)本月共 42 人。(2)重点关注 6 人。')).toBe('本月共 42 人。重点关注 6 人。')
  })

  it('剥掉"要点一："/"第一点"前缀', () => {
    expect(normalizeNarrated('要点一：本月共 42 人。')).toBe('本月共 42 人。')
    expect(normalizeNarrated('第一点 重点关注 6 人。')).toBe('重点关注 6 人。')
  })

  it('剥掉行首的阿拉伯数字点序号', () => {
    expect(normalizeNarrated('1. 本月共 42 人。')).toBe('本月共 42 人。')
    expect(normalizeNarrated('情况如下：2、重点关注 6 人。')).toBe('情况如下：重点关注 6 人。')
  })

  it('剥掉对 prompt 的复读段，只保留"改写结果"之后的内容', () => {
    expect(normalizeNarrated('原结论如下：共 42 人。改写结果共 42 人。')).toBe('共 42 人。')
  })

  it('压缩连续空白', () => {
    expect(normalizeNarrated('本月共 42 人。    重点关注 6 人。')).toBe('本月共 42 人。 重点关注 6 人。')
  })

  /**
   * 回归：行首序号规则必须**不能**误伤正文里的小数。
   *
   * ⚠️ 这条用例的老版本只喂了「平均得分率 78.5%」—— 小数前面是**空格**，
   * 而老规则的触发条件要求小数前面是**行首或标点**，所以它天然躲开了缺陷、
   * 一路绿灯。真正会出事的是下面这种**标点紧贴小数**的写法（成绩、得分率、
   * 均分、绩点几乎全是这种），老规则把 `：78.5` 当成"序号 78."吃掉，
   * 输出变成 `本月成绩：5 分，及格率：2%。` —— 数字被改成另一个数，
   * 而改出来的 5/2 若不巧也在原结论的数字集合里，数字校验会判 PASS。
   * 补上这两条：**光有"小数不被误伤"这个名字不够，喂的输入得真的踩在缺陷上**。
   */
  it('回归：正文中的小数不被行首序号规则误伤', () => {
    // 小数前面是空格（老用例的写法，一直是通过的）
    expect(normalizeNarrated('平均得分率 78.5%，及格率 88%。')).toBe('平均得分率 78.5%，及格率 88%。')
    // 小数紧跟在标点之后 —— 这是真正会触发缺陷的写法
    expect(normalizeNarrated('本月成绩：78.5 分，及格率：93.2%。')).toBe('本月成绩：78.5 分，及格率：93.2%。')
    expect(normalizeNarrated('绩点 3.75，均分 88.5。')).toBe('绩点 3.75，均分 88.5。')
    // 行首小数（"1.5 人"不是序号）
    expect(normalizeNarrated('1.5 人未回访。')).toBe('1.5 人未回访。')
    // **换行 + 小数**：结论文本是"每行一条"拼起来的（answer.text 用 \n 连接），
    // 所以"某一行以小数开头"是完全正常的输入，而 \n 也在触发字符类里
    expect(normalizeNarrated('本月共 42 人次\n93.2% 已回访。')).toBe('本月共 42 人次 93.2% 已回访。')
    expect(normalizeNarrated('本月共 42 人次\n93.2% 已回访。')).toContain('93.2%')
  })

  it('序号照旧剥掉：`1.`/`2、`两种写法（中文列表常不带空格，不能只认带空格的）', () => {
    expect(normalizeNarrated('1. 本月共 42 人。')).toBe('本月共 42 人。')
    expect(normalizeNarrated('1.本月共 42 人。')).toBe('本月共 42 人。')
    expect(normalizeNarrated('情况如下：2、重点关注 6 人。')).toBe('情况如下：重点关注 6 人。')
    expect(normalizeNarrated('情况如下：2、重点关注 6 人。').includes('2'), '顿号序号没剥掉').toBe(false)
  })

  /**
   * 已知缺口（如实记录，不假装已覆盖）：
   *
   *   1. `（一）（二）` 形式的**中文数字**括号序号不会被剥掉 ——
   *      规则只认 `[（(]\s*\d+\s*[)）]`（阿拉伯数字），以及 `一、`（顿号）。
   *   2. 而更值得注意的是：**这一条缺口必须保留，不能"顺手补上"**。
   *      教育域大量存在带（一）（二）的**课程名**——"高等数学（一）""大学英语（二）"。
   *      把 `（一）` 加进清洗表会把课程名吃掉半个，那是对内容真实的破坏，
   *      比"输出里留一个（一）"严重得多。宁可留序号，不可改内容。
   *   3. 同理 `[一二三四五六七八九十]{1,3}[、.．]` 在姓名密集文本里有误伤空间
   *      （"丁一、李四" → "丁李四"）。因此含名单的结论不宜走叙述层。
   */
  it('已知缺口：中文数字括号序号不被剥掉（且不应"修复"——会吃掉课程名）', () => {
    const s = '（一）重点关注 6 人。'
    expect(normalizeNarrated(s)).toBe(s)
    expect(normalizeNarrated('高等数学（一）及格率 88%。')).toBe('高等数学（一）及格率 88%。')
  })
})

/**
 * 指令复读守卫。
 *
 * 这一条是**实机跑出来的**：把随包 0.5B 真加载起来连跑几十轮，其中一轮输出整段是
 * prompt 要求句的复读。那串文本不含数字（"生成集 ⊆ 源集"因此恒真）、长度足够、
 * 不是反问 —— 两道既有校验全判 PASS，会作为"润色成功"显示给用户。
 */
describe('指令复读守卫', () => {
  const CONCLUSION = '当前有 2 条心理高危记录待跟进，本学期已结案 1 条。'

  it('复读 prompt 要求句 → 拦下（且旧的两道校验确实拦不住它）', () => {
    // 实机输出的开头，原样抄下来
    const echoed = '这段已经核实的统计结论，现在可以逐条复述要点，改写成几句通顺的中文说明，'
      + '给高校辅导员看。 原结论中数字与姓名必须原样保留。 重要：不要使用任何序号、编号或项目符号。'
    expect(verifyNotPromptEcho(echoed).ok).toBe(false)
    expect(verifyNotPromptEcho(echoed).reason).toBe('shape-echo-prompt')
    // 证明这个洞是真的：同一段文字，既有两道校验都放行
    expect(verifyNumbersSubset(CONCLUSION, echoed).ok).toBe(true)
    expect(verifyNarrationShape(echoed).ok).toBe(true)
  })

  it('正常的润色结果不受影响', () => {
    const good = [
      '计算机1班共有42名学生，重点关注6名学生（其中一级2名，二级4名），',
      '本月谈话15人次，逾期3项，上学期平均得分率为76.4%，及格率为88%。',
      '本学期已结案的1条记录已完成归档，当前有2条待跟进。',
      '本次统计覆盖全年级，结论以本机数据为准。'
    ]
    for (const s of good) expect(verifyNotPromptEcho(s).ok).toBe(true)
  })

  it('不误伤业务正文里可能出现的近似措辞', () => {
    // "重点""结论""备注"这些词本身不该触发 —— 表里记的是整句指令措辞，不是单词
    for (const s of ['重点关注 6 人。', '结论：及格率 88%。', '备注：名单已更新。', '按要点排布。']) {
      expect(verifyNotPromptEcho(s).ok).toBe(true)
    }
  })

  it('空值安全', () => {
    expect(verifyNotPromptEcho('').ok).toBe(true)
    expect(verifyNotPromptEcho(null).ok).toBe(true)
    expect(verifyNotPromptEcho(undefined).ok).toBe(true)
  })
})

/**
 * 截断守卫。
 *
 * 这是"小档位必须流畅"那条产品要求的护栏：0.5B 的输出上限一度只有 128 token，
 * 被要求复述上千字的结论时必然在中途被掐断 —— 而截断出来的文本
 * **数字是子集、长度够、不是反问**，前三道守卫一起放行，
 * 用户看到的是一句"…其中 3 人未回访，另有"。
 *
 * 两条判据必须一起成立才算截断（宁可不判，不可误判）：
 * 没有句末标点 **且** 长度贴着这一档的输出上限。
 */
describe('截断守卫', () => {
  const BUDGET = 645 // 轻量档：512 token × 1.4 字/token × 0.9

  it('正常收尾（句末标点，含后跟引号/括号）→ 通过', () => {
    for (const s of [
      '本月共完成 15 人次谈话。',
      '及格率 88%。',
      '已完成归档！',
      '“本月共 15 人次。”',
      '结论（详见附表）。',
      '该项暂不处理…'
    ]) {
      expect(verifyNarrationComplete(s, { maxChars: BUDGET }).ok, s).toBe(true)
    }
  })

  it('没有句末标点 + 贴着输出上限 → 判截断（真机上就是这种半句话）', () => {
    const cut = '本月共完成 15 人次谈话，其中 3 人已回访，另有'.padEnd(BUDGET, 'x')
    const r = verifyNarrationComplete(cut, { maxChars: BUDGET })
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('shape-truncated')
    expect(r.hit).toBeTruthy()
  })

  it('没有句末标点但**远没到上限** → 放行（那是文风问题，不该因它丢掉整段润色）', () => {
    expect(verifyNarrationComplete('本月共 15 人次，其中 3 人已回访', { maxChars: BUDGET }).ok).toBe(true)
  })

  it('拿不到输出上限（maxChars 缺省/0）→ 完全静默', () => {
    const longNoStop = 'x'.repeat(BUDGET + 200)
    expect(verifyNarrationComplete(longNoStop).ok).toBe(true)
    expect(verifyNarrationComplete(longNoStop, {}).ok).toBe(true)
    expect(verifyNarrationComplete(longNoStop, { maxChars: 0 }).ok).toBe(true)
  })

  it('空文本 → shape-empty（与形状守卫同一口径）', () => {
    for (const s of ['', '   ', null, undefined]) {
      expect(verifyNarrationComplete(s, { maxChars: BUDGET }).reason).toBe('shape-empty')
    }
  })
})
