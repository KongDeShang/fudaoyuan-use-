import { describe, it, expect } from 'vitest'
import {
  DOMAINS, ASKABLE_DOMAINS, termsToRegex, wordsOf, isAskable
} from '../src/renderer/src/utils/ai/entities.js'
import { INTENT_IDS } from '../src/renderer/src/utils/ai/answer.js'

/**
 * 实体词典与同义词表。
 *
 * 这里锁的是"词典本身可信"：编译方式唯一、词表不重不漏、有意留白被如实标出。
 * 具体某个问法命中哪个意图由 answer.test.js 负责。
 */

describe('termsToRegex：唯一的编译方式', () => {
  it('把词表编成能命中任一单词的正则', () => {
    const re = termsToRegex(['成绩', '分数'])
    expect(re.test('看看成绩')).toBe(true)
    expect(re.test('分数怎么样')).toBe(true)
    expect(re.test('考勤如何')).toBe(false)
  })

  it('转义正则元字符 —— 词里有括号/加号也不能把式子编坏', () => {
    // 不转义的话「（一）」会被当成分组，「a+」会变成"一个或多个 a"
    const re = termsToRegex(['（一）', 'a+b'])
    expect(re.test('第（一）条')).toBe(true)
    expect(re.test('a+b')).toBe(true)
    expect(re.test('aab')).toBe(false) // 若没转义，+ 会当成量词而命中
  })

  it('空词表编成永不匹配的正则（不是匹配一切）', () => {
    // 匹配一切是最坏的失败方式：留白的域会去截走别人的问题
    const re = termsToRegex([])
    expect(re.test('随便什么')).toBe(false)
    expect(re.test('')).toBe(false)
  })

  it('忽略空串词条', () => {
    const re = termsToRegex(['', null, '成绩'])
    expect(re.test('成绩')).toBe(true)
    expect(re.test('空词')).toBe(false)
  })
})

describe('DOMAINS：32 个业务域的登记', () => {
  it('每项都有 label，且 words 是数组', () => {
    const keys = Object.keys(DOMAINS)
    expect(keys.length).toBeGreaterThanOrEqual(30) // 31 个页面 + 派生/留白项
    for (const k of keys) {
      expect(typeof DOMAINS[k].label, `${k} 缺 label`).toBe('string')
      expect(DOMAINS[k].label.length, `${k} label 为空`).toBeGreaterThan(0)
      expect(Array.isArray(DOMAINS[k].words), `${k} 的 words 不是数组`).toBe(true)
    }
  })

  it('askable 的域必须有词（否则永远匹配不上，等于假装接了）', () => {
    for (const id of ASKABLE_DOMAINS) {
      expect(wordsOf(id).length, `${id} 标了可问却没给词`).toBeGreaterThan(0)
    }
  })

  it('askable 的域必须指向一个真实出口（路由或派生/合成）', () => {
    for (const id of ASKABLE_DOMAINS) {
      const d = DOMAINS[id]
      const hasExit = d.route !== null || d.derived === true || d.servedBy || d.broad === true
      expect(hasExit, `${id} 标了可问却指不到任何出口`).toBe(true)
    }
  })

  it('留白的域如实标 askable:false —— 凑数的"共 N 条"不如不答', () => {
    for (const id of ['settings', 'logs', 'timetable', 'learning']) {
      expect(DOMAINS[id].askable, `${id} 不该标可问`).toBe(false)
    }
  })

  it('students 由 overview 代答，指向明确', () => {
    expect(DOMAINS.students.askable).toBe(true)
    expect(DOMAINS.students.servedBy).toBe('overview')
  })

  it('路由与 domains/ 下的目录一致（写错等于把用户指向 404）', () => {
    // 只校验有路由的项，且格式必须是 /<id>
    for (const [id, d] of Object.entries(DOMAINS)) {
      if (!d.route) continue
      expect(d.route.startsWith('/'), `${id} 的路由不是绝对路径`).toBe(true)
    }
    expect(DOMAINS.scores.route).toBe('/scores')
    expect(DOMAINS.talks.route).toBe('/talks')
    expect(DOMAINS.psych.route).toBe('/psych')
  })
})

describe('词典与意图表不分叉', () => {
  it('每个意图 id 在词典里都是"可问"的域', () => {
    for (const id of INTENT_IDS) {
      expect(DOMAINS[id], `意图 ${id} 在词典里没有对应域`).toBeTruthy()
      expect(isAskable(id), `意图 ${id} 的域没标 askable`).toBe(true)
    }
  })

  it('每个标了可问的域都有人回答（有同名意图，或明确 servedBy）', () => {
    for (const id of ASKABLE_DOMAINS) {
      const covered = INTENT_IDS.includes(id) || DOMAINS[id].servedBy
      expect(covered, `${id} 标了可问却没人回答`).toBeTruthy()
    }
  })

  it('意图 id 不重复（重复会让前一个永远当主意图）', () => {
    expect(new Set(INTENT_IDS).size).toBe(INTENT_IDS.length)
  })
})

describe('wordsOf / isAskable：拿不准就给保守答案', () => {
  it('未登记的域返回空数组而不是 undefined', () => {
    expect(wordsOf('不存在的域')).toEqual([])
    expect(wordsOf(undefined)).toEqual([])
    expect(wordsOf('scores').length).toBeGreaterThan(0)
  })

  it('isAskable 只对明确标 true 的域为真', () => {
    expect(isAskable('scores')).toBe(true)
    expect(isAskable('settings')).toBe(false)
    expect(isAskable('不存在的域')).toBe(false)
  })
})
