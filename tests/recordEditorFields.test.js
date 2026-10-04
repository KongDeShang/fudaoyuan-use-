import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { RECORD_EDITOR_FIELDS, getRecordEditor } from '../src/renderer/src/utils/recordEditorFields.js'
import {
  TALK_WAYS,
  PCONTACT_WAYS,
  PCONTACT_RESULTS,
  WARNHELP_STATUS
} from '../src/renderer/src/utils/constants/status.js'

/**
 * B6 · 枚举漂移。
 *
 * 一个字段的**可选值**在项目里有三个地方会出现：栏目页的新增/编辑弹窗、
 * 学生档案抽屉里的编辑弹窗、以及各页面的渲染分支（颜色、统计）。只要其中
 * 一处自己抄了一份，后面就会出现这类静默故障：
 *
 *   · **抽屉里选不到真实存在的值**。`warnhelp.status` 的抽屉那份漏了
 *     「已帮扶」—— 打开一条已帮扶记录、什么都不改直接保存，状态就变成了
 *     「预警中」或「已解除」，页面顶部「已帮扶」的计数跟着少一个。
 *   · **存进去的值页面不认识**。`pcontact.result` 的抽屉那份是
 *     「已联系 / 未接通 / 已反馈」，而 Pcontact.vue 的时间线按
 *     「已解决 / 待跟进」判颜色 —— 抽屉存的值一个都匹配不上。
 *
 * 修法不是把两份抄成一样，而是**只留一份**（utils/constants/status.js），
 * 页面与抽屉都 import 它。所以这里断言的是"同一份"（`toBe` 引用相等），
 * 不是"内容相等"—— 内容相等的两份抄本下次照样会各自漂移。
 */

function optionsOf(domain, key) {
  const field = getRecordEditor(domain)?.fields.find(f => f.key === key)
  return field?.options
}

function viewSource(file) {
  return readFileSync(new URL(`../src/renderer/src/views/${file}`, import.meta.url), 'utf8')
}

describe('档案抽屉的枚举与栏目页同源（B6）', () => {
  it('学业预警状态：含「已帮扶」，与 Warnhelp.vue 同一份', () => {
    const opts = optionsOf('warnhelp', 'status')
    expect(opts).toBe(WARNHELP_STATUS)
    expect(opts).toEqual(['预警中', '已帮扶', '已解除'])
  })

  it('家长联系结果：与 Pcontact.vue 同一份，且不再出现没人写过的值', () => {
    const opts = optionsOf('pcontact', 'result')
    expect(opts).toBe(PCONTACT_RESULTS)
    expect(opts).toEqual(['已联系', '已解决', '待跟进', '无法联系'])
    // 「未接通 / 已反馈」全项目没有任何地方写入过，页面也不认识
    expect(opts).not.toContain('未接通')
    expect(opts).not.toContain('已反馈')
  })

  it('家长联系方式：与 Pcontact.vue 同一份', () => {
    expect(optionsOf('pcontact', 'way')).toBe(PCONTACT_WAYS)
    expect(PCONTACT_WAYS).toContain('微信')
  })

  it('谈话方式：与 Talks.vue 同一份（TALK_WAYS）', () => {
    expect(optionsOf('talks', 'way')).toBe(TALK_WAYS)
  })

  it('栏目页不再就地抄一份枚举（防止下次各自漂移）', () => {
    const warnhelp = viewSource('Warnhelp.vue')
    expect(warnhelp).toContain('WARNHELP_STATUS')
    expect(warnhelp).not.toMatch(/'预警中',\s*'已帮扶'/)

    const pcontact = viewSource('Pcontact.vue')
    expect(pcontact).toContain('PCONTACT_RESULTS')
    expect(pcontact).not.toMatch(/'已联系',\s*'已解决'/)
  })

  it('每个 select 字段的选项都是"能直接渲染"的形状', () => {
    // 两种形状都合法，EditorModal.resolveOptions 都认：
    //   · 字符串/数字     —— value 与 label 同字面（如「警告」「L1」这类本身就是给人看的）
    //   · {label, value} —— 存值和显示分开（如 focus.level 存 L1、显示"一级关注（最高）"）
    // 关键是有 `value`：少了它，el-option 会渲染出一个选中后存 undefined 的空选项。
    for (const [domain, cfg] of Object.entries(RECORD_EDITOR_FIELDS)) {
      for (const f of cfg.fields) {
        if (f.type !== 'select' || typeof f.options === 'function') continue
        expect(Array.isArray(f.options), `${domain}.${f.key} 的 options 不是数组`).toBe(true)
        expect(f.options.length, `${domain}.${f.key} 的 options 是空的`).toBeGreaterThan(0)
        for (const o of f.options) {
          const bare = typeof o === 'string' || typeof o === 'number'
          const paired = !!o && typeof o === 'object' && o.value !== undefined
          expect(bare || paired, `${domain}.${f.key} 的选项形状不对：${JSON.stringify(o)}`).toBe(true)
        }
      }
    }
  })
})
