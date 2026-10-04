import { describe, it, expect } from 'vitest'
import {
  SELECTION_MAX_LEN, classifySelection, selectionActions
} from '../src/renderer/src/utils/ai/selectionAsk.js'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer.js'
import { makeStore, emptyStore } from './fixtures/aiStore.js'

/**
 * 划中一段字 → 浮层上那几个按钮（批次二 · 2C）。
 *
 * 这一组钉两件事，其余都是细节：
 * ① **认错了那段字**。把「张伟」认成普通文本、把「65.3」认成学生名，两种都不报错、
 *    都答得出话（一句"我暂时答不了"、一句"查无此人"），所以只能靠这一层判断写死、逐条测。
 * ② **`mode: 'send'` 的每一句话都必须真答得出来** —— 与 quickAsks.test.js 同一条规矩：
 *    按钮点下去落回兜底，比没有按钮更伤。这里把名单里**每一个**真人真班都跑一遍
 *    answerQuestion，加人不用自觉，兜底就红。
 *
 * `mode: 'fill'` 的不用跑这一条：它本来就只填进输入框、不替用户按回车
 * （原因见 selectionAsk.js 里那段说明），用户要问的那半句还没写出来，无从验证。
 */

const store = makeStore()
const CTX = {
  studentNames: store.students.map(s => s.name),
  classes: [...new Set(store.students.map(s => s.class))]
}

describe('选中判定 · 认得出什么', () => {
  it('整段正好是一个在册学生姓名 → 学生', () => {
    expect(classifySelection('张伟', CTX)).toEqual({ kind: 'student', value: '张伟' })
  })

  it('整段正好是一个存在的班级名 → 班级', () => {
    expect(classifySelection('计算机2班', CTX)).toEqual({ kind: 'class', value: '计算机2班' })
  })

  it('纯数字（可带单位）→ 数字', () => {
    for (const v of ['65.3', '92%', '92％', '78.5分', '12人', '3条', '-2', '0']) {
      expect(classifySelection(v, CTX), `${v} 没被认成数字`).toEqual({ kind: 'number', value: v })
    }
  })

  it('日期不算数字 —— 看着像，但它不是"一个可以问的数"', () => {
    // 这是最容易被"顺手放宽正则"破坏的一条：收进 '-' 或年月，
    // 「2026-10-05」就会被认成数字，浮层上出现一个问不出所以然的「问这个数」
    expect(classifySelection('2026-10-05', CTX).kind).toBe('text')
    expect(classifySelection('3.5万', CTX).kind).toBe('text')
  })

  it('认不出来的按普通文本给，不猜', () => {
    expect(classifySelection('缺勤', CTX)).toEqual({ kind: 'text', value: '缺勤' })
  })

  it('⚠️ 全等比较，不做包含 —— 「张伟」出现在「张伟明」里时不是同一个人', () => {
    expect(classifySelection('张伟明', CTX).kind).toBe('text')
    expect(classifySelection('计算机1班2', CTX).kind).toBe('text')
  })

  it('前后空白先去掉再判：页面上拖选常常多带一个空格', () => {
    expect(classifySelection('  张伟 ', CTX)).toEqual({ kind: 'student', value: '张伟' })
  })

  it('空 / 全空白 / 超长 / 跨行 → 不给浮层', () => {
    expect(classifySelection('', CTX)).toBeNull()
    expect(classifySelection('   ', CTX)).toBeNull()
    expect(classifySelection(null, CTX)).toBeNull()
    expect(classifySelection(undefined, CTX)).toBeNull()
    expect(classifySelection('张'.repeat(SELECTION_MAX_LEN + 1), CTX)).toBeNull()
    // 刚好到上限还留着
    expect(classifySelection('张'.repeat(SELECTION_MAX_LEN), CTX)).not.toBeNull()
    // 拖过表格两行时最容易出现的形状
    expect(classifySelection('张伟\n丁一', CTX)).toBeNull()
  })

  it('长段不给浮层 —— 拖过一整段话的人多半是想复制，弹一个"问 AI"是打扰', () => {
    const para = '本学期的成绩整体稳定，但计算机1班的张伟在高等数学上出现了不及格，需要重点关注。'
    expect(para.length).toBeGreaterThan(SELECTION_MAX_LEN)
    expect(classifySelection(para, CTX)).toBeNull()
    // 而且这一段里确实含有人名 —— 不设长度上限的话，"按人名匹配"就会认成张伟
    expect(para.includes('张伟')).toBe(true)
  })

  it('没给名单时不乱认：全都退成普通文本', () => {
    expect(classifySelection('张伟').kind).toBe('text')
    expect(classifySelection('张伟', {}).kind).toBe('text')
    expect(classifySelection('张伟', { studentNames: null, classes: undefined }).kind).toBe('text')
  })
})

describe('选中判定 · 给出哪些动作', () => {
  it('学生：查情况 / 查成绩考勤，两条都直接发', () => {
    const r = selectionActions('张伟', CTX)
    expect(r.kind).toBe('student')
    expect(r.actions.map(a => a.label)).toEqual(['查这位学生', '他的成绩考勤'])
    expect(r.actions.map(a => a.text)).toEqual(['张伟的情况怎么样', '张伟的成绩和考勤'])
    expect(r.actions.every(a => a.mode === 'send')).toBe(true)
  })

  it('班级：成绩 / 考勤，问法里带上班名（不带就答的是全校）', () => {
    const r = selectionActions('计算机2班', CTX)
    expect(r.kind).toBe('class')
    expect(r.actions.map(a => a.text)).toEqual(['计算机2班的成绩怎么样', '计算机2班的考勤怎么样'])
    for (const a of r.actions) expect(a.text).toContain('计算机2班')
  })

  it('⚠️ 数字与普通文本只填不发 —— 宁可少发一次，也不发一句答不出来的', () => {
    // 选中「65.3」时我们并不知道它是什么数（分数？得分率？条数？），
    // 凑一句「这个数怎么算的」会落回"我暂时答不了"，那正是最该躲的东西。
    for (const v of ['65.3', '缺勤']) {
      const r = selectionActions(v, CTX)
      expect(r.actions).toHaveLength(1)
      expect(r.actions[0].mode, `${v} 不该替用户按回车`).toBe('fill')
      expect(r.actions[0].text).toBe(v)
    }
    expect(selectionActions('65.3', CTX).actions[0].label).toBe('问这个数')
    expect(selectionActions('缺勤', CTX).actions[0].label).toBe('问 AI')
  })

  it('认不出来就整个返回 null（调用方据此不显示浮层）', () => {
    expect(selectionActions('', CTX)).toBeNull()
    expect(selectionActions('张'.repeat(SELECTION_MAX_LEN + 1), CTX)).toBeNull()
  })

  it('每条动作的标签与问法都不为空，key 不重复', () => {
    for (const v of ['张伟', '计算机2班', '65.3', '缺勤']) {
      const r = selectionActions(v, CTX)
      expect(r.actions.length).toBeGreaterThan(0)
      expect(new Set(r.actions.map(a => a.key)).size).toBe(r.actions.length)
      for (const a of r.actions) {
        expect(a.label.trim()).toBeTruthy()
        expect(a.text.trim()).toBeTruthy()
        // 传进去的那段字必须出现在问法里，否则问的是别的东西
        expect(a.text).toContain(v)
      }
    }
  })
})

describe('选中判定 · 直接发出去的那几句必须真答得出来', () => {
  /** 把名单里每个真人真班都过一遍，收集所有 mode==='send' 的动作 */
  const allSendActions = () => {
    const out = []
    for (const name of CTX.studentNames) {
      for (const a of selectionActions(name, CTX).actions) if (a.mode === 'send') out.push(a)
    }
    for (const cls of CTX.classes) {
      for (const a of selectionActions(cls, CTX).actions) if (a.mode === 'send') out.push(a)
    }
    return out
  }

  it('⚠️ 一条都不许落到兜底上（「这个问题我暂时还答不了」比没有按钮更伤）', () => {
    const bad = allSendActions()
      .filter(a => answerQuestion(a.text, store).id === 'help')
      .map(a => `「${a.text}」落到了兜底`)
    expect(bad, `\n  ${bad.join('\n  ')}\n`).toEqual([])
  })

  it('⚠️ 学生名都要真的查出这个人，不能是"查无此人"', () => {
    const bad = []
    for (const name of CTX.studentNames) {
      for (const a of selectionActions(name, CTX).actions) {
        const ans = answerQuestion(a.text, store)
        if (ans.id === 'studentInfo' && ans.isEmpty) bad.push(`「${a.text}」查无此人`)
      }
    }
    expect(bad, `\n  ${bad.join('\n  ')}\n`).toEqual([])
  })

  it('这一组动作确实覆盖到了每一条模板（免得筛选写错，跑了个空循环还是绿的）', () => {
    // 四条模板：学生×2、班级×2
    expect(new Set(allSendActions().map(a => a.key)).size).toBe(4)
    expect(allSendActions().length).toBe((CTX.studentNames.length + CTX.classes.length) * 2)
  })

  it('空库上也不抛错 —— 页面上没数据不是浮层崩掉的借口', () => {
    const s = emptyStore()
    const empty = { studentNames: [], classes: [] }
    // 名单为空时真人真班认不出来，退成文本 → 单条 fill 动作
    expect(() => selectionActions('张伟', empty)).not.toThrow()
    for (const a of selectionActions('张伟', empty).actions) {
      expect(() => answerQuestion(a.text, s)).not.toThrow()
    }
    // 名单还在、别的都清空了（换了学年、数据还没导）—— 这里只要求不炸。
    // 不要求"仍答得出话"：库里一个人都没有时，"这个人的成绩"本来就无从答起，
    // 落回兜底是**对的**，硬撑一句"暂无记录"反倒是在假装成功。
    for (const a of allSendActions()) {
      expect(() => answerQuestion(a.text, s), `「${a.text}」在空库上抛错了`).not.toThrow()
    }
  })
})
