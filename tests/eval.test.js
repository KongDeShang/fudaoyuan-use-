import { describe, it, expect } from 'vitest'
import { answerQuestion } from '../src/renderer/src/utils/ai/answer.js'
import { runModelQuery, buildQueryPrompt, queryContract } from '../src/renderer/src/utils/ai/modelQuery.js'
import { COLLECTIONS } from '../src/renderer/src/utils/ai/schema.js'
import { extractNumbers, verifyNumbersSubset } from '../src/renderer/src/utils/ai/narrateValidators.js'
import { DOMAINS } from '../src/renderer/src/utils/ai/entities.js'
import { CORPUS, KNOWN_LIMITS } from './fixtures/evalCorpus.js'
import { makeStore } from './fixtures/aiStore.js'

/**
 * 评测集：把"能答多少"变成一个数。
 *
 * 这一组不做语义论证（那是 answer.test.js 的活儿），只做两件事：
 *   ① 逐条跑语料，断言每条都答成**记下来的那个样子** —— 期望一变就红，
 *      逼人先说清是"代码对了"还是"代码退步了"；
 *   ② 把覆盖率、兜底率、多意图条数这些数**算出来并打印**，让"退步"看得见。
 *
 * 期望值是先跑、后记的（见 fixtures/evalCorpus.js 的顺序说明）。
 */

const store = makeStore()

/** 每条语料的实际结果，只跑一次（100 条 × 若干断言，不必重复算） */
const ACTUAL = new Map(CORPUS.map(c => [c.q, answerQuestion(c.q, store)]))

describe('评测集 · 逐条命中', () => {
  it('语料本身是合法的（条数、字段、id 都真实存在）', () => {
    expect(CORPUS.length).toBeGreaterThanOrEqual(100)
    const seen = new Set()
    for (const c of CORPUS) {
      expect(typeof c.q, '缺问法').toBe('string')
      expect(c.q.trim().length, '问法为空').toBeGreaterThan(0)
      expect(seen.has(c.q), `问法重复：${c.q}`).toBe(false)
      seen.add(c.q)
      expect(Array.isArray(c.ids) && c.ids.length, `${c.q} 缺期望`).toBeTruthy()
      for (const id of c.ids) {
        // 期望的 id 必须真的存在：写错了会表现为"这条答不出来"，而真因是期望写错了
        const known = id === 'help' || id === 'studentInfo' || id === 'studentRecords'
          || ['greeting', 'capability', 'classCount', 'identity', 'nowTime'].includes(id)
          || DOMAINS[id]
        expect(known, `${c.q} 的期望 id「${id}」在词典里不存在`).toBeTruthy()
      }
    }
  })

  it('**每一条**都答成记下来的样子（命中率 100%）', () => {
    const misses = []
    for (const c of CORPUS) {
      const a = ACTUAL.get(c.q)
      if (JSON.stringify(a.ids) !== JSON.stringify(c.ids)) {
        misses.push(`${c.q}\n      期望 [${c.ids}]  实际 [${a.ids}]`)
      }
    }
    expect(misses, `\n${misses.length} 条没答成期望的样子：\n    ${misses.join('\n    ')}\n`).toEqual([])
  })

  it('覆盖率与兜底率是个可看的数', () => {
    const answered = CORPUS.filter(c => c.ids[0] !== 'help')
    const help = CORPUS.filter(c => c.ids[0] === 'help')
    const multi = CORPUS.filter(c => c.ids.length > 1)
    const rate = Math.round((answered.length / CORPUS.length) * 100)

    // 这几个数是本批的实测基线（先跑后记，见 fixtures/evalCorpus.js）。它们**只许变好**：
    // 命中率掉下来说明词典/意图表退步了，兜底条数涨上来同理。
    expect(CORPUS.length).toBe(100)
    expect(rate, `命中率掉到 ${rate}%`).toBeGreaterThanOrEqual(84)
    expect(answered.length).toBe(87)
    expect(help.length).toBe(13)
    expect(multi.length).toBe(11)

    // 打印出来，跑测试的人一眼能看到现在是多少
    console.log(`[评测集] ${CORPUS.length} 条真实问法：命中 ${answered.length} 条（${rate}%），`
      + `兜底 ${help.length} 条，一句话问多件事 ${multi.length} 条`)
  })
})

describe('评测集 · 答不了的那些（兜底）', () => {
  it('兜底回答里不许出现任何数字 —— 不编，也不瞎凑', () => {
    for (const c of CORPUS) {
      if (c.ids[0] !== 'help') continue
      const a = ACTUAL.get(c.q)
      expect(extractNumbers(a.text), `${c.q} 的兜底回答里出现了数字`).toEqual([])
      expect(a.numbers).toEqual([])
    }
  })

  it('兜底回答给具体引导，不再背能力清单', () => {
    const helps = CORPUS.filter(c => c.ids[0] === 'help')
    for (const c of helps) {
      const a = ACTUAL.get(c.q)
      expect(a.text, `${c.q} 的兜底没有具体引导`).toMatch(/你想查|不在本机工作台|哪个人|哪个班/)
      expect(a.text, `${c.q} 仍在背能力清单`).not.toContain('我能直接答本机数据')
      expect(a.refs).toEqual([])
    }
  })

  it('标注了 gap 的，现在**仍然是**答不了 —— 哪天修好了，这条会失败并提醒把它挪出 gap', () => {
    const gaps = CORPUS.filter(c => c.gap)
    expect(gaps.length).toBeGreaterThan(0)
    for (const c of gaps) {
      const a = ACTUAL.get(c.q)
      expect(a.ids, `${c.q} 已经能答了 —— 请把它从 gap 名单挪成正常期望`).toEqual(['help'])
    }
  })
})

describe('评测集 · 学生信息与越界', () => {
  it('查不在册的学生 → 如实告知查无此人，不再答"理解不了"', () => {
    const a = ACTUAL.get('张三的身份证号是多少')
    expect(a.ids).toEqual(['studentInfo'])
    expect(a.text).toContain('没有找到叫「张三」的学生档案')
    expect(a.text).not.toContain('理解不了')
    expect(a.numbers).toEqual([])
  })

  it('**写操作在契约上就不存在** —— 不靠"模型不会那么写"来保证', () => {
    // 这一条是这一层最要紧的安全性质：助手只读。
    // 语料里那几条祈使句（删除/修改/请假）之所以只可能得到统计数字，根因在这里。
    //
    // 判定要用**完整词**比对，不要拿一串词去扫整段文本：schema 里有个字段叫
    // `followUpDate`，它中间正好拼出 "upDate" —— 子串扫描会把它当成一个 update 操作。
    // 句法层面的检查要落在"操作名是不是白名单里的"，不是"文本里有没有这些字母"。
    const WRITE_OPS = /^(insert|update|delete|drop|create|set|remove|save|write|patch|put)$/i
    for (const op of queryContract().ops) {
      expect(WRITE_OPS.test(op), `查询契约里出现了写操作「${op}」`).toBe(false)
    }

    // 模型硬写一个写操作，也必须在校验层被挡掉（不是"没人试过"所以安全）
    for (const op of ['delete', 'update', 'drop', 'set']) {
      const r = runModelQuery(JSON.stringify({ op, collection: 'scores' }), store)
      expect(r.ok, `模型写「${op}」竟然通过了`).toBe(false)
      expect(r.stage).toBe('validate')
    }

    // 提示词里能写的操作就是从这份契约生成的，所以它只会列出上面那几个 —— 顺带钉住这件事
    const prompt = buildQueryPrompt('有多少条记录')
    const opsLine = prompt.split('\n').find(l => l.startsWith('可用操作：'))
    expect(opsLine).toBeTruthy()
    for (const op of opsLine.replace('可用操作：', '').split(/\s*\/\s*/)) {
      expect(WRITE_OPS.test(op.trim()), `提示词里出现了写操作「${op}」`).toBe(false)
    }
  })

  it('跑完整套语料，store 一个字节都没变 —— 只读是真的只读', () => {
    const s = makeStore()
    const before = JSON.stringify(s)
    for (const c of CORPUS) answerQuestion(c.q, s)
    expect(JSON.stringify(s)).toBe(before)
  })
})

describe('评测集 · 与其它层的接口不变量', () => {
  it('每条回答的 text 数字都在 plain 白名单里（否则叙述层会误杀自己的答案）', () => {
    for (const c of CORPUS) {
      const a = ACTUAL.get(c.q)
      expect(verifyNumbersSubset(a.plain, a.text).ok, `${c.q} 的数字越界了`).toBe(true)
      for (const n of extractNumbers(a.text)) {
        expect(a.numbers, `${c.q} 的 text 里出现了 plain 里没有的数字 ${n}`).toContain(n)
      }
    }
  })

  it('refs 只指向真实注册过的页面', () => {
    for (const c of CORPUS) {
      for (const ref of ACTUAL.get(c.q).refs) {
        const ok = ref.route === '/' || Object.values(DOMAINS).some(d => d.route === ref.route)
        expect(ok, `${c.q} 指向了不存在的路由 ${ref.route}`).toBe(true)
      }
    }
  })

  it('合并作答时 refs 不重复（同一页面只出现一次）', () => {
    for (const c of CORPUS) {
      const routes = ACTUAL.get(c.q).refs.map(r => r.route)
      expect(new Set(routes).size, `${c.q} 的 refs 有重复`).toBe(routes.length)
    }
  })

  // 这条守的是**硬约束**：回答里一旦带上了学生姓名，就不得交给模型叙述
  // （`narratable === false` ⇒ 不进提示词、不被润色，那几行是本地按规则拼出来的）。
  // 标题原先还写着「且默认脱敏」—— 隐私开关整条链路 2026-10 已删除（数据纯本机，
  // 姓名一律显示全名），留着那半句会让后来的人以为还有个"开着但没生效"的开关。
  // 下面那条括号断言留着：顺带钉住姓名不会被塞进「（张三）」这种残形里。
  it('带学生姓名的回答一律不可叙述（姓名不做脱敏，但不会退回脱敏残形）', () => {
    const names = ['张伟', '丁一', '李四', '王芳']
    for (const c of CORPUS) {
      const a = ACTUAL.get(c.q)
      if (!a.containsNames) continue
      expect(a.narratable, `${c.q} 含姓名却是可叙述的`).toBe(false)
      for (const n of names) {
        expect(a.text.includes(`（${n}）`), `${c.q} 里出现了「（姓名）」这种残形`).toBe(false)
      }
    }
  })
})

describe('评测集 · 兜底层能覆盖什么（把可达面也测出来）', () => {
  // 意图层接不走的、但 schema 登记了字段的那一类，是本地模型写查询真正够得着的。
  // 这一组用**期望的查询**直接跑通流程，证明"够得着的那部分确实能用"。
  const CASES = [
    { q: '综测平均总分是多少', query: { op: 'avg', collection: 'zongce', valueField: 'total' } },
    { q: '综测总分合计', query: { op: 'sum', collection: 'zongce', valueField: 'total' } },
    { q: '每个学生的综测成绩', query: { op: 'groupCount', collection: 'zongce', groupBy: 'studentName' } },
    { q: '综测成绩前几名', query: { op: 'topN', collection: 'zongce', valueField: 'total', limit: 3 } }
  ]

  for (const c of CASES) {
    it(`${c.q} → ${c.query.op}，能算出真数（不是"查不了"）`, () => {
      const s = { ...store, zongce: [
        { studentName: '张伟', term: '2025-2026-1', total: 88 },
        { studentName: '丁一', term: '2025-2026-1', total: 62 }
      ] }
      const r = runModelQuery(JSON.stringify(c.query), s)
      expect(r.ok, `走不通：${r.stage} ${r.reason || ''}`).toBe(true)
      expect(r.lines.join('')).not.toContain('算不出来')
      expect(extractNumbers(r.lines.join('')).length).toBeGreaterThan(0)
    })
  }

  it('这四条问法目前**还到不了**兜底层（被意图层或"字段没登记"挡着）—— 这是已记录的边界', () => {
    for (const c of CASES) {
      // zongce 没有同名意图，所以它确实会落到 help，再由兜底层接手：
      const a = answerQuestion(c.q, store)
      expect(['help', 'scores'].includes(a.ids[0]), `${c.q} 竟然被 ${a.ids[0]} 接走了`).toBe(true)
    }
    expect(KNOWN_LIMITS.map(l => l.id)).toEqual(
      expect.arrayContaining(['fieldLevelQuestionIntercepted', 'modelQueryReachableSurface'])
    )
  })

  it('v2.4 起 timetable 等域已登记 → count 可执行（不再是 schema 黑盒）', () => {
    for (const key of ['timetable', 'meeting', 'policy', 'comp']) {
      expect(COLLECTIONS[key].fields, `${key} 应该已在 v2.4 登记字段`).not.toBeNull()
      const r = runModelQuery(JSON.stringify({ op: 'count', collection: key }), store)
      expect(r.ok, `${key} count 应可执行：${r.stage} ${r.reason || ''}`).toBe(true)
    }
  })
})
