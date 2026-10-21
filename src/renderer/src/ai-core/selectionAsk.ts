/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 选中文本 → 这段文本能问什么（批次二 · 2C 的判定层）。
 *
 * ── 为什么单独立一层 ────────────────────────────────────────────
 * 「划一段字，弹出几个能问的问题」里真正会出错的是**认错了那段字**：
 * 把「张伟」认成普通文本，用户点了「问 AI」得到一句"我暂时答不了"；
 * 把「65.3」认成学生名，得到一句"查无此人"。两种都答得出话、都不报错，
 * 所以只能靠这一层把判断写死、逐条测。
 *
 * ── 三条约定 ────────────────────────────────────────────────────
 * 1. **只认有把握的样子**：整段选中正好是一个在册学生的姓名、一个存在的班级名、
 *    或一个纯数字。认不出来就是 `text`，绝不猜（猜错的代价是答非所问）。
 * 2. **长段不给浮层**（`SELECTION_MAX_LEN`）。用户拖过一整段话时想要的多半是复制，
 *    这时候弹一个"问 AI"是打扰；而且长句子里几乎一定含有人名，按人名匹配会认错。
 * 3. **`mode: 'send'` 的问法必须真的答得出来**，`mode: 'fill'` 只填不发 ——
 *    见下面 `selectionActions` 的注释，这是这一层唯一一处刻意的取舍。
 */

/** 超过这么长就不给浮层了（一个姓名最多四五个字，一个数字几个字符） */
export const SELECTION_MAX_LEN = 30

/**
 * 纯数字（可带单位）。
 *
 * 单位只收页面上真会出现的那些：`65.3`、`92%`、`78.5分`、`12人`。
 * 不收"3.5万"这类：本项目的数字都是整数或一位小数，收宽了只会把
 * 「2026-10-05」这种也当成数字（它确实"看着像"）。
 */
const NUMBER_RE = /^-?\d+(?:\.\d+)?\s*(?:%|％|分|门|人|次|条|项|个|天)?$/

/**
 * 认出选中的是什么。
 *
 * @param {string} raw 选中的原文
 * @param {{ studentNames?: string[], classes?: string[] }} [ctx]
 * @returns {{ kind: 'student'|'class'|'number'|'text', value: string }|null}
 *   认不出来（空、太长、多行）返回 null —— 调用方据此不显示浮层
 */
export function classifySelection(raw: any, ctx: any = {}) {
  const value = String(raw == null ? '' : raw).trim()
  if (!value) return null
  if (value.length > SELECTION_MAX_LEN) return null
  // 跨行的选中不是"一个名字"：页面上拖过表格两行时最容易出现，硬认会认错
  if (/[\r\n]/.test(value)) return null

  // 全等比较，不做包含 —— 「张伟」出现在「张伟明」里时不是同一个人，
  // 而"包含即命中"正是把长名字认错的那种错法
  if ((ctx.studentNames || []).includes(value)) return { kind: 'student', value }
  if ((ctx.classes || []).includes(value)) return { kind: 'class', value }
  if (NUMBER_RE.test(value)) return { kind: 'number', value }
  return { kind: 'text', value }
}

/**
 * 这段文本能做什么 —— 浮层上那几个按钮就是它的输出。
 *
 * `mode` 有两种，差别是**要不要替用户按下回车**：
 *   · `'send'` —— 我们已经知道这句话问得通（下面每一条都在
 *     `selectionAsk.test.js` 里拿真实的 answerQuestion 跑过），点了直接发；
 *   · `'fill'` —— **只填进输入框、不发**。数字和普通文本给不出"确定答得出来"
 *     的问话：选中「65.3」时我们并不知道它是什么数（分数？得分率？条数？），
 *     随便凑一句「这个数怎么算的」会落回"我暂时答不了"—— 那正是这一批最要躲的
 *     东西（按钮点下去没反应）。所以这里把"替用户提问"降级成"把这段字放进输入框"，
 *     用户补上他要问的那半句再回车。宁可少发一次，也不发一句答不出来的。
 *
 * @returns {{ kind, value, actions: Array<{key, label, text, mode}> }|null}
 *   认不出来返回 null
 */
export function selectionActions(raw: any, ctx: any = {}) {
  const hit = classifySelection(raw, ctx)
  if (!hit) return null
  const v = hit.value

  if (hit.kind === 'student') {
    return {
      ...hit,
      actions: [
        { key: 'info', label: '查这位学生', text: `${v}的情况怎么样`, mode: 'send' },
        { key: 'records', label: '他的成绩考勤', text: `${v}的成绩和考勤`, mode: 'send' }
      ]
    }
  }
  if (hit.kind === 'class') {
    return {
      ...hit,
      actions: [
        { key: 'scores', label: '这个班成绩', text: `${v}的成绩怎么样`, mode: 'send' },
        { key: 'attendance', label: '这个班考勤', text: `${v}的考勤怎么样`, mode: 'send' }
      ]
    }
  }
  // 数字与普通文本：只填不发，等用户补一句
  return {
    ...hit,
    actions: [{ key: 'ask', label: hit.kind === 'number' ? '问这个数' : '问 AI', text: v, mode: 'fill' }]
  }
}
