import { describe, it, expect } from 'vitest'
import {
  isPsychCrisis, isPsychWatch, psychLevelLabel, psychLevelVariant,
  psychSourceOf, PSYCH_SOURCE_IMPORT, PSYCH_SOURCE_SELF
} from '../src/renderer/src/utils/psych.js'

/**
 * 心理记录的口径。
 *
 * 这个模块存在的理由就是下面这两套 schema：现行写入方（示例数据 + 摸排表单）
 * 写 `riskLevel`，而 `level`（'危机'/'关注'）那套会随**导入的旧备份**回来。
 * 所以任何判断/展示心理等级的地方都得两套都认 —— 只认一套，
 * 对另一套数据就恒为假（首页「心理危机」长期 0，就是踩了这个）。
 *
 * 这里锁的是"两套都认"，防止以后有人图省事又把条件写回单套。
 */
describe('isPsychCrisis', () => {
  it('认示例数据的 level="危机"', () => {
    expect(isPsychCrisis({ level: '危机', relieved: false })).toBe(true)
  })

  it('认心理摸排表单的 riskLevel="高危"', () => {
    expect(isPsychCrisis({ riskLevel: '高危' })).toBe(true)
  })

  it('中危/低危/正常都不算危机', () => {
    expect(isPsychCrisis({ riskLevel: '中危' })).toBe(false)
    expect(isPsychCrisis({ riskLevel: '低危' })).toBe(false)
    expect(isPsychCrisis({ riskLevel: '正常' })).toBe(false)
    expect(isPsychCrisis({ level: '关注' })).toBe(false)
  })

  it('已缓解的不算危机，但要明确写了 relieved=true 才算', () => {
    expect(isPsychCrisis({ level: '危机', relieved: true })).toBe(false)
    expect(isPsychCrisis({ riskLevel: '高危', relieved: true })).toBe(false)
    // 没有这个字段（旧数据 / 表单外的记录）不能当成已缓解
    expect(isPsychCrisis({ riskLevel: '高危' })).toBe(true)
    expect(isPsychCrisis({ riskLevel: '高危', relieved: undefined })).toBe(true)
  })

  it('空对象 / null 不炸', () => {
    expect(isPsychCrisis(null)).toBe(false)
    expect(isPsychCrisis(undefined)).toBe(false)
    expect(isPsychCrisis({})).toBe(false)
  })
})

describe('isPsychWatch', () => {
  it('认「关注」与「中危」', () => {
    expect(isPsychWatch({ level: '关注' })).toBe(true)
    expect(isPsychWatch({ riskLevel: '中危' })).toBe(true)
  })

  it('危机不算观察档（两档互斥，界面上是两种颜色）', () => {
    expect(isPsychWatch({ level: '危机' })).toBe(false)
    expect(isPsychWatch({ riskLevel: '高危' })).toBe(false)
  })

  it('已缓解的不再需要观察', () => {
    expect(isPsychWatch({ riskLevel: '中危', relieved: true })).toBe(false)
  })
})

/**
 * 展示层：Psych.vue 徽章上印的字与颜色。
 *
 * 单独一组，是因为它和 isPsychCrisis 是**两个问题**（报不报警 vs 印什么字）。
 * 以前 Psych.vue 直接写 `rec.riskLevel || '正常'`，导入旧备份后每条都显示
 * 「正常」而在首页却算危机 —— 这次一并收进共用模块。
 */
describe('psychLevelLabel / psychLevelVariant', () => {
  it('现行 riskLevel 原样显示，颜色档位不变（回归：本页显示不应有任何变化）', () => {
    expect(psychLevelLabel({ riskLevel: '高危' })).toBe('高危')
    expect(psychLevelLabel({ riskLevel: '中危' })).toBe('中危')
    expect(psychLevelLabel({ riskLevel: '低危' })).toBe('低危')
    expect(psychLevelLabel({ riskLevel: '正常' })).toBe('正常')
    expect(psychLevelVariant({ riskLevel: '高危' })).toBe('danger')
    expect(psychLevelVariant({ riskLevel: '中危' })).toBe('warning')
    expect(psychLevelVariant({ riskLevel: '低危' })).toBe('info')
    expect(psychLevelVariant({ riskLevel: '正常' })).toBe('success')
  })

  it('旧备份的 level 也显示得出来（这正是以前显示成「正常」的那批）', () => {
    expect(psychLevelLabel({ level: '危机' })).toBe('危机')
    expect(psychLevelLabel({ level: '关注' })).toBe('关注')
    expect(psychLevelVariant({ level: '危机' })).toBe('danger')
    expect(psychLevelVariant({ level: '关注' })).toBe('warning')
  })

  it('两套都在时以 riskLevel 为准（现行 schema 优先）', () => {
    expect(psychLevelLabel({ riskLevel: '低危', level: '危机' })).toBe('低危')
  })

  it('缺字段/空值落到「正常」，不显示 undefined', () => {
    expect(psychLevelLabel({})).toBe('正常')
    expect(psychLevelLabel(null)).toBe('正常')
    expect(psychLevelLabel(undefined)).toBe('正常')
    expect(psychLevelVariant({})).toBe('success')
  })

  it('relieved 不改标签（标签是展示，不代表"当前是否危机"）', () => {
    expect(psychLevelLabel({ riskLevel: '高危', relieved: true })).toBe('高危')
    expect(psychLevelVariant({ riskLevel: '高危', relieved: true })).toBe('danger')
  })
})

/**
 * 这条记录是怎么来的。
 *
 * 批次 4c 起心理摸排有两个入口：辅导员在页面上一条一条录（「本人录入」），
 * 以及待摸排名单发下去、填完导回来（「导入回收」）。「这分数是学生自己填的、
 * 还是我记的」在复盘时是要紧的 —— 一份回收表上写着"高危"，与谈完话记的
 * "高危"，分量不一样。
 *
 * **回落**：批次 4c 之前录的、以及从旧备份导进来的记录都没有 `source` 这一栏，
 * 一律按「本人录入」算（它们本来就只可能是手录的）。加字段不做数据迁移，
 * 与 utils/term.js 的「读时回落」是同一条纪律。
 */
describe('psychSourceOf', () => {
  it('两种来源认得出', () => {
    expect(psychSourceOf({ source: PSYCH_SOURCE_SELF })).toBe('本人录入')
    expect(psychSourceOf({ source: PSYCH_SOURCE_IMPORT })).toBe('导入回收')
  })

  it('没有这一栏（老记录 / 旧备份导进来的）回落成「本人录入」，不显示 undefined', () => {
    expect(psychSourceOf({})).toBe('本人录入')
    expect(psychSourceOf({ studentName: '张三' })).toBe('本人录入')
    expect(psychSourceOf(null)).toBe('本人录入')
    expect(psychSourceOf(undefined)).toBe('本人录入')
  })

  it('两个常量就是页面上印的那两个字（改文案不用翻三个文件）', () => {
    expect(PSYCH_SOURCE_SELF).toBe('本人录入')
    expect(PSYCH_SOURCE_IMPORT).toBe('导入回收')
  })
})
