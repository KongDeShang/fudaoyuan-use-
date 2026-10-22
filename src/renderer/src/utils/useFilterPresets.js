import { ref } from 'vue'

const KEY_PREFIX = 'edu-workbench.filterPresets.'
const MAX_PRESETS = 8

function read(scope) {
  try {
    const raw = localStorage.getItem(KEY_PREFIX + scope)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter(p => p && p.id && p.name && p.values) : []
  } catch (_) {
    return []
  }
}

function write(scope, list) {
  try {
    localStorage.setItem(KEY_PREFIX + scope, JSON.stringify(list.slice(0, MAX_PRESETS)))
    return true
  } catch (_) {
    return false
  }
}

/**
 * 常用筛选视图：只存用户明确命名的筛选项，不存页面临时展开态。
 * 键集合由调用方给，避免把整个 ui 对象（含 drillIn 等导航态）一起存进去。
 */
export function useFilterPresets(scope, ui, keys) {
  const presets = ref(read(scope))

  function save(name) {
    const clean = String(name || '').trim().slice(0, 20)
    if (!clean) return { ok: false, reason: '请给这个视图起个名字' }
    const values = {}
    for (const key of keys || []) values[key] = ui?.[key]
    const existing = presets.value.find(p => p.name === clean)
    const entry = {
      id: existing?.id || 'p' + Date.now().toString(36),
      name: clean,
      values,
      at: new Date().toISOString()
    }
    const next = existing
      ? presets.value.map(p => p.id === existing.id ? entry : p)
      : [entry, ...presets.value].slice(0, MAX_PRESETS)
    presets.value = next
    if (!write(scope, next)) return { ok: false, reason: '本机存储不可用，没能保存' }
    return { ok: true, preset: entry }
  }

  function apply(preset) {
    if (!preset || !preset.values) return false
    for (const key of keys || []) {
      if (Object.prototype.hasOwnProperty.call(preset.values, key)) ui[key] = preset.values[key]
    }
    return true
  }

  function remove(id) {
    const next = presets.value.filter(p => p.id !== id)
    presets.value = next
    write(scope, next)
  }

  return { presets, save, apply, remove }
}
