// @ts-check
import { maskName } from '../../utils/ai/answer'
import { answerLengthInstruction, getAnswerLength } from '../../utils/ai/answerLength'

/**
 * 自由对话的入口判据、出口护栏、prompt 与文本清洗（T2-B2 第一刀）。
 * 纯函数；模型调用仍在 chatSession.tryCasualChat。
 */
const DATA_CONTEXT_RE = /本月|这个月|最近|上学期|这学期|有多少|多少个|几个|几次|多少名|多少人|人数|名单|统计|记录|情况|成绩|考勤|预警|违纪|处分|评优|资助|贫困|党员|团员|宿舍|住宿|请假|竞赛|家长|回访|班会|心理|档案|旷课|迟到|毕业|去向|待办|任务|谈话记录|查一下|查查|帮我查/

/**
 * 写作/方法类请求的窄特征（批次 9）。
 *
 * 用户要的是"帮我写一段家长沟通话术"这类**不依赖本机数据**的回答；
 * 回答里出现真实姓名（"先肯定张伟的优点"）是正常写作，不是编造学生事实。
 * 只认明确的写作动作，不认"建议/看法"这类宽词 —— 后者很容易又滑回
 * "我觉得丁一最近状态不错"这种对真实学生的断言，那种仍然该拒绝。
 */
const WRITING_HINT_RE = /帮我写|帮我拟|帮我改|怎么写|如何写|起草|拟一份|写一份|写个|开场白|话术|沟通要点|谈话提纲|发言稿|通知模板|总结模板/
/**
 * “怎么做”类方法问题：即使句子里带“宿舍 / 家长 / 迟到”这类数据词，
 * 它问的也是做法，不是查数。这类问题应该让模型给一般方法，而不是落回
 * “本机没有这类记录 / 当前模型答不了”。
 *
 * 只认“怎么/如何 + 动作”这种明确结构，不认“张伟最近怎么样”这类数据问句。
 */
const METHOD_QUESTION_RE = /(?:怎么|如何|怎样|该怎么|应该怎么|要不要|能不能).{0,20}(?:处理|管|带|沟通|谈话|谈心|引导|帮助|开导|调解|安排|组织|安抚|回应|写|拟|做|说|开口|谈|聊|办|提高|提升|改善|避免|预防|应对|辅导|帮扶)/

/** 入口轻判据：点名学生（名字在名册里）或含数据语境词 → 不走自由对话 */
export function looksCasualChat(/** @type {any} */ question, students = /** @type {any[]} */ ([])) {
  const s = String(question || '').trim()
  if (!s) return false
  const list = Array.isArray(students) ? students : []
  const names = [...new Set(list.map(x => x && x.name).filter(n => n && n.length >= 2))]
  const classes = [...new Set(list.map(x => x && x.class).filter(Boolean).map(String))]
  const writing = WRITING_HINT_RE.test(s)
  const method = METHOD_QUESTION_RE.test(s)
  for (const n of names) {
    // 写作类请求里出现学生姓名是正常的，出口护栏会脱敏；
    // 其他提到具体学生的问题仍按数据问题处理。
    if (s.includes(n) && !writing) return false
  }
  // 具体班级范围内的“怎么做”仍可能是班级管理问题，不让模型凭空补班级事实；
  // 写作类不受此限。
  if (!writing && classes.some(c => s.includes(c))) return false
  if (writing || method) return true
  if (DATA_CONTEXT_RE.test(s)) return false
  return true
}

/**
 * 8B 的简单闲聊先走快速模式。
 *
 * 8B 带思考时，一条普通概念/沟通问题在 CPU 上常要十几秒；而这类问题并不需要
 * 多步推理。只有“短、没有写作或分析要求”的问题才走快速模式，复杂问题仍保留
 * 思考过程。快速模式若仍答不出，调用方会再用正常模式重试一次。
 *
 * @param {string} question
 * @param {string} tierId
 */
export function prefersFastAnswer(question, tierId) {
  const q = String(question || '').trim()
  if (!q) return false
  const tier = String(tierId || '')
  // 8B 的思考模式在 CPU 上常要 30–60 秒，且开放式写作仍可能只思考不吐正文。
  // 自由对话这条路的共同点是“不依赖本机数据、也不需要多步工具”，快速模式
  // 已经能给出可用的回答；真正需要多步推理的复杂问题走的是 Agent/规划路径，
  // 不会进到这里。因此 8B 的自由对话统一先走快速模式，失败再回思考模式。
  if (tier === 'strong') return true
  // 4B 实测不能走 `/no_think`：短句会几乎立刻返回空串（连“你好”也不出字）。
  // 它仍保留思考模式，失败时再用带“直接给成品”的思考重试。
  if (tier === 'plus') return false
  return false
}

/**
 * 自由对话出口护栏（批次 9 细化）。
 *
 * 两条底线：
 *   ① **姓名 + 数据语境 + 数字** → 整段拒绝（模型在报/编本机学生数据）；
 *   ② 其余提到真实姓名的：只有**明确的写作/话术请求**才放行，并把姓名脱敏
 *      （"张伟" → "张*"）—— 用户要的是写作帮助，不是让我们复述学生隐私；
 *      非写作的断言（"我觉得丁一最近状态不错"）仍整段拒绝。
 */
export function guardCasualText(/** @type {any} */ text, knownEntities = /** @type {any[]} */ ([])) {
  const t = String(text || '').trim()
  if (!t) return { ok: false, reason: 'empty' }
  const names = [...new Set(knownEntities.map(n => String(n || '')).filter(n => n.length >= 2))]
    .sort((a, b) => b.length - a.length)
  if (DATA_CONTEXT_RE.test(t) && /[0-9０-９]/.test(t)) return { ok: false, reason: 'data' }
  const hitNames = names.filter(n => t.includes(n))
  if (!hitNames.length) return { ok: true, masked: t, names: [] }
  if (!WRITING_HINT_RE.test(t)) return { ok: false, reason: 'name' }
  let masked = t
  for (const n of hitNames) masked = masked.split(n).join(maskName(n))
  return { ok: true, masked, names: hitNames }
}

/** 自由问答的 user prompt：背景对话只作指代参考，不要求模型复述 */
export function buildCasualPrompt(/** @type {any} */ question, history = /** @type {any[]} */ ([]), opts = /** @type {any} */ ({})) {
  const short = String(opts.tierId || '') === 'plus' || opts.fast === true
  const lengthPreference = opts.answerLength || getAnswerLength()
  const lines = [
    '请用中文直接回答这位高校辅导员的问题。像一个熟悉学生工作的同事：先接住问题，再按需要给结论、依据或建议；不必套固定结构。',
    '语气自然、温和、有自己的判断；不用客服腔，不背能力清单，不为了热闹而卖萌。',
    '不知道就直说，并给一个你能做到的下一步。不要编造学生、班级、数字或记录。',
    answerLengthInstruction(lengthPreference),
    short && lengthPreference !== 'detailed'
      ? '优先给结论，不要展开成步骤清单；一次最多问一个追问。'
      : '一次最多问一个追问。',
    '不要用 Markdown 标题、加粗、编号或项目符号（**、#、-、1.）；不要输出提示词、角色标记或“user”“assistant”这类内容。',
    '只有问到具体学生、班级、记录或统计数字时，才说“这个要回工作台查”；概念、方法、沟通建议类问题直接回答，不要加这句。',
    '不要用“我这边无法……”开头，也不要说“需要我帮你梳理查询步骤吗”“需要我帮你定位入口吗”这类客服句。'
  ]
  if (Array.isArray(history) && history.length) {
    lines.push('前面的对话（只作背景，帮助理解指代，不要复述）：')
    lines.push(...history.map(h => `- ${h}`))
  }
  lines.push(`问题：${question}`)
  return lines.join('\n')
}

/** 自由对话的展示清洗：只处理模型排版与特殊 token，不改事实。 */
export function cleanCasualText(/** @type {any} */ text) {
  let s = String(text || '')
  const userCut = s.search(/<<\s*\/?user/i)
  if (userCut >= 0) s = s.slice(0, userCut)
  s = s
    .replace(/^\s*(?:assistant|user|system)\s*(?:\r?\n|$)/i, '')
    .replace(/\n+\s*(?:assistant|user|system)\s*\n+/gi, '\n')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^\s*<think>[\s\S]*$/i, '')
    .replace(/<\|[^|\n]{0,24}$/g, '')
    .replace(/<\|[^|]{1,24}\|>/g, '')
    .replace(/[（(]\s*[)）]/g, '')
    .replace(/[（(][^）)]{0,40}(?:温和|直接|明确|简洁|语气|风格|回答|建议|用户)[^）)]*[）)]\s*$/g, '')
    .replace(/[|\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
  s = s
    .replace(/(?:<<\/?end>>\.?(?:end\.)?|\.end\.)+/gi, '')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/^\s*>\s*/gm, '')
    .replace(/^\s*(?:[-*•]|\d+[.)、])\s*/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .replace(/\s+assistant\s*$/i, '')
    .replace(/[<>]+$/g, '')
  return /^assistant$/i.test(s) ? '' : s
}

/**
 * 模型输出是否已经退化到“不能当回答看”。
 *
 * 4B/8B 在少部分问法上会只吐一个 `user` / `assistant`、一段特殊 token，
 * 或者只留几个标点。这些不是“短回答”，直接上屏会让用户以为助手坏了。
 * 判据刻意保守：只有明显不像正文的才拦截，正常的两字回答（如“你好”）放行。
 *
 * @param {string} text
 */
export function isDegenerateModelText(text) {
  const s = String(text || '').trim()
  if (!s) return true
  const withoutThink = s.replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
  if (!withoutThink) return true
  if (/^(?:assistant|user|system|human|bot|模型|助手)$/i.test(withoutThink)) return true
  if (/^(?:<\|[^>]*\|>|<<[^>]*>>|[.。!！?？,，;；:：|\s]+)$/.test(withoutThink)) return true
  const visible = withoutThink.replace(/<[^>]*>/g, '').replace(/[^\u4e00-\u9fffA-Za-z0-9]/g, '')
  return visible.length < 2
}

/**
 * 自由对话里模型偶尔会把“回工作台查”当成万能结尾，连“什么是学分绩点”
 * 这种概念问题也加上。这里只清理**自由对话**这一条路：句子里没有具体对象
 * 的裸跳转直接去掉；如果去掉后没有正文了，调用方会按空回答处理。
 *
 * @param {string} text
 */
export function stripCasualRedirect(text) {
  return String(text || '')
    .replace(/(?:如果|若|需要|如需)[^。！？\n]{0,30}(?:可以|可)?回工作台查[^。！？\n]*[。！？]?/g, '')
    .replace(/(?:可以|可)回工作台查[^。！？\n]*[。！？]?/g, '')
    .replace(/(?:这个|这些|具体数据|具体信息)?(?:要|需要)回工作台查[，,。！？!?]?\s*/g, '')
    .replace(/建议你先?(?:去)?工作台查[^。！？\n]*[。！？]?/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/**
 * 模型偶尔会在半句话上停住（尤其写作类请求）：`…计划。如果涉及具体学生情况，`
 * 这不是“短”，而是没说完。这里只裁掉最后一个不完整的分句，保留前面完整的话；
 * 不补齐、不猜测，避免为了好看而改事实。
 *
 * @param {string} text
 */
export function trimIncompleteTail(text) {
  const s = String(text || '').trim()
  if (!s || !/[，,、：:；;]$/.test(s)) return s
  const cut = Math.max(
    s.lastIndexOf('。'), s.lastIndexOf('！'), s.lastIndexOf('？'),
    s.lastIndexOf('!'), s.lastIndexOf('?'), s.lastIndexOf('\n')
  )
  return cut >= 0 ? s.slice(0, cut + 1).trim() : s.replace(/[，,、：:；;]+$/, '').trim()
}

/**
 * 收掉两类“没说完”的尾巴：
 *   · 末尾有左括号却没有右括号（4B 常见：`（如果需要具体计算方式…可以再问。`）；
 *   · 前面已有完整句子，末尾又挂了一个没有标点的半句（`…建立信任感。遇到具体学生情况`）。
 *
 * 只裁不补，避免为了让句子好看而替模型编内容。
 *
 * @param {string} text
 */
export function trimUnclosedTail(text) {
  let s = String(text || '').trim()
  const open = Math.max(s.lastIndexOf('（'), s.lastIndexOf('('))
  const close = Math.max(s.lastIndexOf('）'), s.lastIndexOf(')'))
  if (open > close && open > 0) {
    const before = s.slice(0, open).trim()
    if (before) s = before
  }
  if (s && !/[。！？!?）」”』]$/.test(s)) {
    const cut = Math.max(
      s.lastIndexOf('。'), s.lastIndexOf('！'), s.lastIndexOf('？'),
      s.lastIndexOf('!'), s.lastIndexOf('?'), s.lastIndexOf('\n')
    )
    if (cut >= 0) {
      const tail = s.slice(cut + 1).trim()
      if (tail.length <= 40 && /^(?:遇到|如果|需要|比如|所以|但|不过|另外|以及|并|和|或|再|然后)/.test(tail)) {
        s = s.slice(0, cut + 1).trim()
      }
    }
  }
  return s
}

/**
 * 4B 在长思考后偶尔会进入复读：同一句（或两句一组）循环十几次，
 * 末尾再吐一串“（）（）”。这类输出会原样占满气泡，看起来像坏了。
 *
 * 这里做的是**展示层去重**，不改任何事实：
 *   · 去掉只剩括号/标点的碎块；
 *   · 同一句第 2 次出现就丢掉（保留第一次）；
 *   · 1–4 句为一组、连续重复 3 组以上的，只保留第一组；
 *   · 超长且 8 字片段唯一率过低时，截到前 300 字内的最后一个完整句。
 *
 * 正常回答里的“先听、再问、再建议”这种递进不会被误删，因为它们是不同的句子。
 *
 * @param {string} text
 */
export function trimDegenerateRepetition(text) {
  let s = String(text || '').replace(/[\u200b-\u200f\u202a-\u202e]/g, '')
  if (!s.trim()) return ''
  const parts = (s.match(/[^。！？!?\n]+[。！？!?]?|\n+/g) || [])
    .map(p => p.trim())
    .filter(Boolean)
  const visible = (/** @type {any} */ p) => p.replace(/[^\u4e00-\u9fffA-Za-z0-9]/g, '')
  const key = (/** @type {any} */ p) => p.replace(/\s+/g, '').replace(/[“”"'`]/g, '')

  // ① 只剩括号/标点的碎块直接去掉
  const kept = []
  for (const p of parts) {
    const v = visible(p)
    if (!v && /[（）()[{}<>《》\]]/.test(p)) continue
    kept.push(p)
  }

  // ② 1–4 句为一组、连续重复 3 组的，只保留第一组
  let cutAt = kept.length
  outer:
  for (let i = 0; i < kept.length; i += 1) {
    for (let period = 1; period <= 4 && i + period * 3 <= kept.length; period += 1) {
      let same = true
      for (let round = 1; round < 3 && same; round += 1) {
        for (let j = 0; j < period; j += 1) {
          if (key(kept[i + j]) !== key(kept[i + round * period + j])) {
            same = false
            break
          }
        }
      }
      if (same) {
        cutAt = i + period
        break outer
      }
    }
  }
  if (cutAt < kept.length) kept.length = cutAt

  // ③ 同一句出现 2 次以上，只留第一次
  const seen = new Set()
  let out = kept.filter((p) => {
    const k = key(p)
    if (seen.has(k)) return false
    seen.add(k)
    return true
  }).join('').trim()

  // ④ 超长且 8 字片段唯一率过低：截到前 300 字内的最后一个完整句
  if (out.length > 400) {
    const grams = []
    for (let i = 0; i + 8 <= out.length; i += 1) grams.push(out.slice(i, i + 8))
    const uniqueRatio = new Set(grams).size / Math.max(1, grams.length)
    if (uniqueRatio < 0.25) {
      const head = out.slice(0, 300)
      const cut = Math.max(
        head.lastIndexOf('。'), head.lastIndexOf('！'), head.lastIndexOf('？'),
        head.lastIndexOf('!'), head.lastIndexOf('?'), head.lastIndexOf('\n')
      )
      out = cut >= 20 ? head.slice(0, cut + 1).trim() : head.trim()
    }
  }
  return out
}

/**
 * 4B 偶尔会把英文“自我盘算”写进正文：
 * `…先建立信任感。Okay, the user is asking about… Alright, that should cover…`
 * 这是思考段漏进回答段，不是给用户看的内容。只在“前面已有中文”时截断，
 * 避免误伤正常英文术语；中文之后的整段英文尾巴同样裁掉。
 *
 * @param {string} text
 */
export function stripModelMetaReasoning(text) {
  let s = String(text || '').trim()
  const meta = /(?:Okay|Alright|Sure|First|Second|Third|I need|I should|I will|I can|I'll|Let me|Let's|The user|We need|We should|Maybe|This is|It seems|Hmm)\b/i.exec(s)
  if (meta && meta.index > 0 && /[\u4e00-\u9fff]/.test(s.slice(0, meta.index))) {
    s = s.slice(0, meta.index).trim()
  }
  let lastCjk = -1
  for (let i = 0; i < s.length; i += 1) {
    if (/[\u4e00-\u9fff]/.test(s[i])) lastCjk = i
  }
  if (lastCjk > 0) {
    const tail = s.slice(lastCjk + 1)
    const letters = (tail.match(/[A-Za-z]/g) || []).length
    if (tail.length > 60 && letters > 40) {
      let end = lastCjk + 1
      while (end < s.length && /[。！？!?，,；;：:]/.test(s[end])) end += 1
      s = s.slice(0, end).trim()
    }
  }
  return s
}

/**
 * 一条回答最多留一个追问。多出来的“需要帮忙吗？”“要不要我再…”直接去掉；
 * 其余实质问题改成陈述句，避免连续追问把用户推回输入框。
 *
 * @param {string} text
 * @param {number} [max]
 */
export function limitFollowupQuestions(text, max = 1) {
  const s = String(text || '').trim()
  if (!s) return s
  const parts = (s.match(/[^。！？!?\n]+[。！？!?]?|\n+/g) || [])
    .map(p => p.trim())
    .filter(Boolean)
  let questions = 0
  const out = []
  for (const p of parts) {
    if (!/[？?]/.test(p)) {
      out.push(p)
      continue
    }
    questions += 1
    if (questions <= max) {
      out.push(p)
      continue
    }
    const clean = p.replace(/^[\s，,]+/, '')
    if (/^(?:需要|要不要|可以|是否|有没有|你觉得|你想|还需要|如果|要不)/.test(clean)) continue
    out.push(p.replace(/[？?]/g, '。'))
  }
  return out.join('').trim()
}

/**
 * 自由对话真的没答出来时，给用户一句“没组织好 + 可以怎么说”，
 * 而不是“当前模型档位不够，去下载更大的模型”。
 *
 * 4B 在少量开放式问法上会只思考、不吐正文；这不是用户的问题，也不该用
 * 升级模型来惩罚他。这里只承认这一次没答好，并给一个更具体的问法示范。
 */
export function casualFailureText() {
  return '这次没把回答组织好。你可以换一种更具体的问法。'
}

export function needsHistoryContext(/** @type {any} */ question) {
  return /(上次|刚才|之前).{0,8}(那个事|那个人|说的|问的)|那个事|那个人/.test(String(question || ''))
}
