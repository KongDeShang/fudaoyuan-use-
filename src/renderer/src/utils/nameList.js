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
export function splitNames(value) {
  if (!value) return []
  return String(value)
    .split(NAME_SEPARATORS)
    .map(s => s.trim())
    .filter(Boolean)
}

/** 把姓名数组拼回存储格式。 */
export function joinNames(names) {
  return (names || []).filter(Boolean).join('、')
}
