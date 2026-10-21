/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 「一串姓名」这种字段的读写 —— 分隔符只在这里定义一次。
 *
 * 宿舍成员（`dorm.members`）、学生多选（EditorModal 的 `student-multi`）都把
 * 若干姓名存成一个字符串。以前读写两端各自写正则，于是：
 *   · 表单保存时按 `/[,，、\s\n]+/` 切、用「、」拼；
 *   · 改名级联（studentDataHealth.js）却只 `split('、')`，逗号分隔的老数据切不开，
 *     而且顺手把逗号全换成了顿号（一次改名悄悄改了用户的数据）。
 * 列表的语法是共享契约，拆开写迟早会有一处不认另一种写法，表现是"改了一半"。
 *
 * 存储格式统一为「、」分隔：两个写入端都这么拼，也让 `beds` 这类按下标对齐的
 * 数组有一个稳定的对应关系。
 */

/** 分隔符：半角/全角逗号、顿号，以及任意空白（`\s` 含换行与制表）。 */
const NAME_SEPARATORS = /[,，、\s]+/

/** 把一个姓名字符串拆成姓名数组（去掉空项）。空值返回空数组。 */
/** @param {any} value */
export function splitNames(value) {
  if (!value) return []
  return String(value)
    .split(NAME_SEPARATORS)
    .map(s => s.trim())
    .filter(Boolean)
}

/** 把姓名数组拼回存储格式。 */
/** @param {any} names */
export function joinNames(names) {
  return (names || []).filter(Boolean).join('、')
}

/**
 * 「一串词」的读写 —— **只按标点分，不切空白**。
 *
 * 与上面那份的区别是真实的、必须存在的：姓名里不会有空格，所以 `张三 李四`
 * 是"两个人的名字粘在一起"；而政策标签里 `教育部 2024` 的空格**是内容的一部分**，
 * 按空白切会把它拆成两个标签，用户看到的标签数量和他输入的不一样。
 *
 * 单独放在这里而不是各页面自己写一个正则：这两种口径将来都会有新字段用，
 * 分开写迟早会有一处用错分隔符，表现是"改了名以后逗号分隔的老数据切不开"。
 */
const TOKEN_SEPARATORS = /[,，、]+/

/** @param {any} value */
export function splitTokens(value) {
  if (!value) return []
  return String(value).split(TOKEN_SEPARATORS).map(s => s.trim()).filter(Boolean)
}

/** @param {any} tokens */
export function joinTokens(tokens) {
  return (tokens || []).filter(Boolean).join('、')
}
