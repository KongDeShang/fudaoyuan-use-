/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 辅导员工作平台 - 叙述层校验（纯函数，零依赖）
 *
 * 从 D:\徐工 的渲染端 llmClient 抽出。这一组是整个"可审计 AI"架构里**唯一 100% 可单测**
 * 的部分：不读 window、不 await、不联网、不认识任何业务字段 —— 给它两段文字就能断言结果。
 * 所以它单独成文件、测试密度最高（见 tests/narrateValidators.test.js）。
 *
 * 分工：
 *   verifyNumbersSubset  管**内容**不变量 —— 模型有没有新造数字
 *   verifyNarrationShape 管**形状** —— 这段话到底是不是在复述结论
 * 两者互不替代，理由见各自注释。
 */

/** 从文本中提取数字集合（用于"数字不变量"断言） */
/** @param {string} text */
export function extractNumbers(text: any) {
  const matches = String(text || '').match(/-?\d+(?:\.\d+)?/g)
  return matches ? Array.from(new Set(matches)) : []
}

/** 压缩小模型常见的循环重复输出：找到首个长句的第二次出现位置并截断 */
/** @param {string} text */
export function dedupeLoop(text: any) {
  const t = String(text || '').trim()
  if (t.length <= 60) return t
  const firstClause = t.slice(0, 40)
  const secondIdx = t.indexOf(firstClause, 20)
  if (secondIdx > 20) return t.slice(0, secondIdx).trim()
  return t
}

/**
 * 数字不变量校验：生成结果里的数字必须都来自原结论
 * @param {string} conclusion 原结论纯文本
 * @param {string} generated  模型生成文本
 */
export function verifyNumbersSubset(conclusion: any, generated: any) {
  const src = new Set(extractNumbers(conclusion))
  const gen = extractNumbers(generated)
  const violated = gen.filter((n) => !src.has(n))
  return { ok: violated.length === 0, violated, sourceNumbers: Array.from(src) }
}

/**
 * 叙述形状守卫：模型"接不上"的时候会改成**反问 / 复读 prompt**，而不是复述结论。
 *
 * 与 verifyNumbersSubset 是**两件事**，互不替代：那个管"数字有没有新造"（内容不变量），
 * 这个管"这段话到底是不是在复述结论"（形状）。小模型实测回过：
 *   「根据上述文档内容，以下哪些是需要重点关注的学生？」
 *   「请告知本月谈话记录是否需要补充？」
 * 这两句**数字一个都不违规**（原文里有的数字它照抄），所以数字校验拦不住；
 * 它也不算"生成失败"（非空、没报错、没有异常），于是会原样显示给用户 ——
 * 屏幕上印一句反问，比"回退到规则原文"难看得多。
 *
 * 判据只取**能枚举、能测**的三类特征，不去判断"像不像叙述"：
 *   ① 结尾是问号 —— 复述结论是陈述句。**只看结尾**：结论原文里本身可能有问号
 *      （用户原话、导入的评语），模型的忠实复述不会以它收尾；
 *   ② 指的是 **prompt 本身** 的措辞（"上述/以上文档"、"以下哪些"、"问题中的"）——
 *      叙述要指也是指学生与结论，永远不需要引用"上面那段文字"；
 *   ③ 把问题推回给用户的措辞（"请告知"、"麻烦提供"、"需要我"…）——
 *      后面几个是同一类的泛化，没单独实测过；
 *   ④ 去掉标点后过短（小模型偶尔只吐一句"好的"）。
 *
 * 取舍方向与数字校验一致：**宁可少说，不可说错**。误判的代价只是"这次展示内置结论"
 * （叙述是锦上添花），漏判的代价是屏幕上出现一句答非所问。特征表刻意保持**窄** ——
 * "根据以上"这类会出现在正常叙述里的词就没有放进来（放了会把锦上添花一起打掉）。
 *
 * 如实说明一处边界：输出**中间**夹一句反问、既不收尾、也不含 ②③ 那几类措辞时拦不住。
 * 这是已知的不覆盖，不是"已覆盖"。
 *
 * @param {string} text 已 normalizeNarrated 的文本
 * @returns {{ok: boolean, reason: string, hit: string}}
 */
export function verifyNarrationShape(text: any) {
  const s = String(text || '').trim()
  const compact = s.replace(/[\s，。、；：…·'"（）()【】]/g, '')
  if (compact.length < 8) return { ok: false, reason: 'shape-empty', hit: compact }

  if (/[？?]\s*$/.test(s)) return { ok: false, reason: 'shape-question', hit: '结尾问号' }

  const echo = s.match(/(上述|以上)(文档|资料|内容|文字|段落|问题)|以下哪些|下列哪些|问题中的|这份(文档|资料)/)
  if (echo) return { ok: false, reason: 'shape-echo', hit: echo[0] }

  const askBack = s.match(/请告知|麻烦(您)?(提供|告知)|需要我|能否提供|您可以(先)?告诉我/)
  if (askBack) return { ok: false, reason: 'shape-ask-back', hit: askBack[0] }

  return { ok: true, reason: '', hit: '' }
}

/**
 * 指令复读守卫：模型把**给它的要求**当成答案吐回来。
 *
 * 实测量到的：小模型跑真实链路时偶发整段输出是 prompt 要求句的复读 ——
 *   「这段已经核实的统计结论，现在可以逐条复述要点，改写成几句通顺的中文说明，
 *     给高校辅导员看。 原结论中数字与姓名必须原样保留。…」
 * 它**不含数字**（数字校验的"生成集 ⊆ 源集"因此恒真）、**长度足够、不是反问**
 * （verifyNarrationShape 那三类别全不命中），于是两道校验都判 PASS，
 * 这串东西会作为"润色成功"显示在回答气泡里 —— 全屏唯一一处看起来像坏了的地方。
 *
 * 判据取的是**只有指令才会有的措辞**，正常叙述绝无可能出现：叙述是在讲学生和统计，
 * 不需要说"给高校辅导员看"，也不会自称"原结论"。所以这是一张窄表，
 * 与 verifyNarrationShape 一样宁窄勿宽：误判的代价只是这次展示内置结论。
 *
 * ⚠️ 与 prompt 的耦合是**刻意**的：这些短语来自 llmEngine 的 SYSTEM_PROMPT 与
 * narrate.js 的 buildNarratePrompt。改动那两处措辞时，这张表要一起看 ——
 * 改的是"模型会复读什么"，这里记的是"复读长什么样"。
 */
const PROMPT_ECHO_MARKERS = [
  '逐条复述', '给高校辅导员看', '给班级班干部看', '原结论中', '原结论如下', '不要使用任何序号',
  '不要提到原结论', '禁止新增', '只输出改写', '改写成几句通顺', '禁止新增任何数字',
  '不得改变原结论的含义', '通顺的中文说明', '数据叙述助理', '硬性要求',
  // 批 2（2026-11-03）撰写模式的措辞：模型复读新 prompt 时靠这几条捕获
  '撰写几句通顺', '基于下面这段已核实的事实', '事实如下', '只依据下面的文本'
]

/**
 * @param {string} text 已 normalizeNarrated 的文本
 * @returns {{ok: boolean, reason: string, hit: string}}
 */
export function verifyNotPromptEcho(text: any) {
  const s = String(text || '')
  const hit = PROMPT_ECHO_MARKERS.filter(m => s.includes(m))
  if (hit.length) {
    return { ok: false, reason: 'shape-echo-prompt', hit: hit.join('、') }
  }
  return { ok: true, reason: '', hit: '' }
}

/**
 * 截断守卫：模型被输出上限掐断时，屏幕上会出现**半句话**。
 *
 * 为什么单列一条：这一条与"数字对不对""像不像复述"都无关 —— 它是**排版事故**。
 * 小档位（旧模型的输出上限一度只有 128 token）复述一段上千字的结论时必然中途截断，
 * 而截断出来的文本：数字是原结论的子集（数字校验过）、长度够（形状校验过）、
 * 也不是反问（复读校验过）—— 三道守卫**一起放行**，用户看到的就是一句
 * "…其中 3 人未回访，另有" 这样的断句。用户对"AI 靠不靠谱"的判断，
 * 有一半就建立在这种细节上，所以宁可退回完整原文。
 *
 * 判据刻意保守（宁可不判，不可误判）：**只有同时满足**下面两条才算截断 ——
 *   ① 结尾没有句末标点（`。！？…；`，允许后面跟引号括号）；
 *   ② 长度已经贴着这一档的输出上限（默认 85% 以上）。
 * 只满足①是文风问题（模型就是不爱写句号）—— 因为它丢掉整段润色是过度惩罚；
 * 只满足②但句子完整收尾，那就是正常结束。
 *
 * `maxChars` 缺省为 0 = **不知道上限就不判**：调用方拿不到模型输出预算时（测试、
 * 浏览器预览）这条守卫必须完全静默，否则它会把每一句没写句号的正常润色都毙掉。
 *
 * @param {string} text 已 normalizeNarrated 的文本
 * @param {{ maxChars?: number }} [opts] maxChars = 这一档一次大约能吐多少字
 * @returns {{ok: boolean, reason: string, hit: string}}
 */
export function verifyNarrationComplete(text: any, { maxChars = 0 } = {}) {
  const s = String(text || '').trim()
  if (!s) return { ok: false, reason: 'shape-empty', hit: '' }
  if (/[。！？…；][”’"）)】」』\s]*$/.test(s)) return { ok: true, reason: '', hit: '' }
  const budget = Number(maxChars) || 0
  if (budget > 0 && s.length >= Math.floor(budget * 0.85)) {
    return { ok: false, reason: 'shape-truncated', hit: s.slice(-12) }
  }
  return { ok: true, reason: '', hit: '' }
}

/**
 * 清理小模型常见的"序号化"输出（无法靠指令禁止，只能在输出侧清洗）：
 * 剥掉括号序号 (1)（2）、"要点一/第X点"前缀与"改写结果"字样，压缩空白。
 * 只影响展示与校验，不参与任何数字计算；正常正文中的数字不受影响。
 *
 * ⚠️ **教育域的两条禁令（移植时最容易"顺手修复"而闯祸的地方）**：
 *
 *   1. **不要**把中文数字括号序号 `（一）（二）` 加进清洗表。
 *      徐工是设备域，加进去只影响序号；教育域里 `（一）（二）` 是**课程名的一部分**
 *      ——"高等数学（一）""大学英语（二）"。补上这条规则会把课程名吃掉半个，
 *      那是对内容真实的破坏，比"输出里留一个（一）"严重得多。
 *      取舍与数字校验一致：宁可留序号，不可改内容。
 *
 *   2. 同理 `[一二三四五六七八九十]{1,3}[、.．]` 在**姓名密集**文本里有误伤空间
 *      （"丁一、李四" → "丁李四"）。这条规则是徐工为"一、二、三、"这种列表残留加的，
 *      保留它是权衡后的选择，但它意味着**含名单的结论不宜送进叙述层**：
 *      把这句话当依据，让带姓名的分支直接展示规则层原文（见 utils/ai/answer.js）。
 *
 * 两条都由 tests/narrateValidators.test.js 钉住，防止后人放宽。
 *
 * @param {string} text
 */
export function normalizeNarrated(text: any) {
  const s = String(text || '')
  // 先剥离模型对 prompt 的复读段（"…改写结果"之后才是真正回答）
  const echoIdx = s.lastIndexOf('改写结果')
  const body = echoIdx >= 0 ? s.slice(echoIdx + 4) : s
  return dedupeLoop(body)
    .replace(/[（(]\s*\d+\s*[)）]/g, '')
    .replace(/(要点[一二三四五六七八九十\d]+|第[一二三四五六七八九十\d]+[点项])[：:，,、\s]*/g, '')
    .replace(/[一二三四五六七八九十]{1,3}[、.．]/g, '')
    // 阿拉伯数字序号（"1. xxx" / "1、xxx"）：两种分隔符分开处理，理由不同 ——
    //   · `[.．]` 必须加 `(?!\d)`：**少了它，`本月成绩：78.5 分` 会被吃成
    //     `本月成绩：5 分`、`及格率：93.2%` 变成 `及格率：2%`**。那不是"清掉一个序号"，
    //     是把权威数字改成另一个数；而改出来的 5/2 若不巧也在原结论的数字集合里，
    //     `verifyNarration` 会判 PASS —— 错的数字就这么上屏了。
    //     实测（修复前）：`本月成绩：78.5 分，及格率：93.2%。` → `本月成绩：5 分，及格率：2%。`
    //   · `、` 不可能出现在小数里（"78、5"不是数），所以 `\d+、` 无条件剥掉。
    //     原先靠 `\s*` 兼收 `1、总体情况` 这种**后面没有空格**的中文列表写法，
    //     改用 `(?=\s|$)` 会让它失效 —— 那是把一个常见写法从清洗表里删掉，不能这么改。
    .replace(/(^|[：:，,、\n])\s*(\d+[.．](?!\d)|\d+、)\s*/g, '$1')
    .replace(/(要点如下|口语化的中文说明|改写结果)[：:，,]?/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}
