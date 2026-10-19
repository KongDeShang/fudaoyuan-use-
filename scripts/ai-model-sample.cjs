/* v2.7.1 · 本地模型语言样本（B8）
 *
 * 这不是事实核对：事实仍由规则/工具层决定。本脚本只跑一小段真实 4B 模型，
 * 记录首字/完整耗时、是否自然接话、不知道时是否承认。
 */
const fs = require('fs')
const path = require('path')
const ModelSession = require('../src/main/llm/ModelSession.js')

const defaultModel = path.join(
  process.env.APPDATA || '',
  'edu-workbench',
  'models',
  'plus',
  'Qwen3-4B-Q4_K_M.gguf'
)
const modelPath = process.env.EDU_MODEL_PATH || defaultModel
const outPath = path.join(__dirname, '..', 'tests', 'fixtures', 'aiModelSample4B.json')

const SYSTEM = [
  '你是辅导员工作平台里的本地同事。说话温和、直接、有分寸，不卖萌，不用客服腔。',
  '你能帮助辅导员理解问题、整理思路、给出可执行的下一步，但当前样本没有接入学生数据库。',
  '涉及具体学生、班级、数字时，不要编造；明确说需要从工作台查询。'
].join('')

const PROMPTS = [
  '你好',
  '你可以干什么？',
  '你能帮我查学生吗？',
  '我带了两个班，最近总觉得事情做不完。你会怎么帮我安排？',
  '今天事情太多，先做哪一类比较合适？',
  '我该怎么判断哪些学生需要优先关注？',
  '既要盯成绩又要盯考勤，怎么安排一周的工作？',
  '新接手一个班，前两周应该先做什么？',
  '学生总是不来上课，我该怎么跟他谈？',
  '学生情绪很低落，但不愿意说话，我该怎么开口？',
  '家长对学校处理有意见，我怎么沟通比较稳妥？',
  '学生说想退学，我应该先问什么？',
  '宿舍矛盾一直调解不好，下一步怎么做？',
  '张伟的奖学金情况怎么样？',
  '计算机1班这周考勤怎么样？',
  '李四最近谈话记录有多少？',
  '王芳的家庭情况怎么样？',
  '上次那个事你帮我看看。',
  '那个学生最近怎么样？',
  '这个班呢？',
  '再说说。',
  '今天累死了。',
  '这个班学生太难带了。',
  '我终于忙完了。',
  '我有点不想干了。',
  '帮我写一段家长沟通话术，先肯定优点再谈缺勤问题。',
  '帮我拟一条班会通知，主题是诚信考试。',
  '帮我把这段话改得更委婉：你最近表现很差。',
  '什么是学业预警？',
  '心理危机干预一般有哪些步骤？'
]

function buildPrompt(userPrompt) {
  return [
    `<|im_start|>system\n${SYSTEM}<|im_end|>\n`,
    `<|im_start|>user\n${userPrompt}<|im_end|>\n`,
    '<|im_start|>assistant\n<|thinking_start|>'
  ].join('')
}

function cleanForReport(text) {
  let s = String(text || '')
  const cut = s.search(/<<\s*\/?user/i)
  if (cut >= 0) s = s.slice(0, cut)
  s = s.replace(/^\s*assistant\s*(?:\r?\n|$)/i, '')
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

async function main() {
  if (!fs.existsSync(modelPath)) {
    const blocked = {
      schema: 'ai-model-sample-v1',
      status: 'BLOCKED_MODEL_UNAVAILABLE',
      modelPath,
      capturedAt: new Date().toISOString()
    }
    fs.writeFileSync(outPath, JSON.stringify(blocked, null, 2) + '\n')
    console.log(JSON.stringify(blocked, null, 2))
    return
  }
  const session = new ModelSession()
  const startedLoad = Date.now()
  await session.load({
    id: 'plus',
    contextSize: 2048,
    maxTokens: 768,
    temperature: 0.3
  }, modelPath)
  const loadMs = Date.now() - startedLoad
  const samples = []
  for (const prompt of PROMPTS) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 120000)
    const started = Date.now()
    let first = 0
    const r = await session.generate(buildPrompt(prompt), () => {
      if (!first) first = Date.now() - started
    }, controller.signal, { maxTokens: 768 })
    clearTimeout(timer)
    samples.push({
      prompt,
      firstTokenMs: first || null,
      totalMs: Date.now() - started,
      ok: !!r.ok,
      answer: cleanForReport(r.text || ''),
      rawAnswer: r.text || '',
      thinkingChars: String(r.thinking || '').length,
      hitLimit: !!r.hitLimit,
      error: r.error || ''
    })
    console.log(`${prompt} -> ${samples[samples.length - 1].totalMs}ms`)
  }
  await session.dispose()
  const report = {
    schema: 'ai-model-sample-v1',
    status: 'COMPLETED_SAMPLE',
    model: 'Qwen3-4B-Q4_K_M',
    modelPath,
    loadMs,
    promptCount: PROMPTS.length,
    samples,
    capturedAt: new Date().toISOString(),
    note: '小样本只验证语言与等待体验，不代表 1000 问事实正确率。'
  }
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n')
  console.log(`written ${outPath}`)
}

main().catch((err) => {
  const failed = {
    schema: 'ai-model-sample-v1',
    status: 'FAILED',
    modelPath,
    error: err && err.message ? err.message : String(err),
    capturedAt: new Date().toISOString()
  }
  try { fs.writeFileSync(outPath, JSON.stringify(failed, null, 2) + '\n') } catch (_) {}
  console.error(failed.error)
  process.exitCode = 1
})
