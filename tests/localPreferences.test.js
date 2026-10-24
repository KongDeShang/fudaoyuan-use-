import { describe, expect, it } from 'vitest'
import { collectLocalPreferences, applyLocalPreferences } from '../src/renderer/src/utils/localPreferences.js'

function fakeStorage(initial = {}) {
  const data = { ...initial }
  return {
    getItem: k => (Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v) },
    removeItem: k => { delete data[k] },
    key: i => Object.keys(data)[i] ?? null,
    get length() { return Object.keys(data).length },
    _data: data
  }
}

describe('localPreferences：换机偏好随备份走', () => {
  it('收集界面偏好，但排除整库副本、授权和照片桶', () => {
    const s = fakeStorage({
      'edu-workbench:theme-pref': 'dark',
      'edu-workbench:ai-answer-length': 'long',
      'wb:templates:student': '[{"a":1}]',
      'edu-workbench:data': 'huge',
      'edu-workbench:tier': 'pro',
      'edu-workbench:trial': '{}',
      'wb:photos': '{"s1":"data:image/png"}',
      'edu-workbench:lastBootId': 'pid'
    })
    const prefs = collectLocalPreferences(s)
    expect(prefs.values).toEqual({
      'edu-workbench:theme-pref': 'dark',
      'edu-workbench:ai-answer-length': 'long',
      'wb:templates:student': '[{"a":1}]'
    })
    expect(prefs.version).toBe(1)
  })

  it('写回时只写受管键，并清掉旧偏好', () => {
    const s = fakeStorage({
      'edu-workbench:theme-pref': 'light',
      'edu-workbench:old-pref': 'old',
      'edu-workbench:tier': 'pro',
      'other-key': 'keep'
    })
    const applied = applyLocalPreferences({
      version: 1,
      values: {
        'edu-workbench:theme-pref': 'dark',
        'wb:alertTrend': '[]',
        'edu-workbench:tier': 'free'
      }
    }, s)
    expect(applied).toBe(2)
    expect(s.getItem('edu-workbench:theme-pref')).toBe('dark')
    expect(s.getItem('wb:alertTrend')).toBe('[]')
    expect(s.getItem('edu-workbench:old-pref')).toBeNull()
    expect(s.getItem('edu-workbench:tier')).toBe('pro')
    expect(s.getItem('other-key')).toBe('keep')
  })
})
