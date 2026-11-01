import { HONOR_TYPES } from './constants/school'

const MAX_TYPE_LENGTH = 24

/** @param {any} value */
function cleanLabel(value) {
  return String(value || '').replace(/[\s\u3000]+/g, ' ').trim()
}

/** @param {Record<string, any>|null|undefined} settings */
export function customHonorTypes(settings) {
  const source = Array.isArray(settings?.honorCustomTypes) ? settings.honorCustomTypes : []
  const out = []
  const seen = new Set(HONOR_TYPES)
  for (const value of source) {
    const label = cleanLabel(value)
    if (!label || seen.has(label)) continue
    seen.add(label)
    out.push(label)
  }
  return out
}

/** @param {Record<string, any>|null|undefined} settings */
export function honorTypeOptions(settings) {
  return [...HONOR_TYPES, ...customHonorTypes(settings)]
}

/** @param {Record<string, any>|null|undefined} settings */
function withTypes(settings, types) {
  return { ...(settings || {}), honorCustomTypes: types }
}

/** @param {Record<string, any>|null|undefined} settings @param {any} value */
export function addHonorType(settings, value) {
  const label = cleanLabel(value)
  if (!label) return { ok: false, reason: '请输入荣誉类型名称' }
  if (label.length > MAX_TYPE_LENGTH) return { ok: false, reason: `类型名称不能超过 ${MAX_TYPE_LENGTH} 个字` }
  if (honorTypeOptions(settings).includes(label)) return { ok: false, reason: '这个荣誉类型已经存在' }
  const nextTypes = [...customHonorTypes(settings), label]
  return { ok: true, type: label, settings: withTypes(settings, nextTypes) }
}

/** @param {Record<string, any>|null|undefined} settings @param {any} value */
export function removeHonorType(settings, value, records = []) {
  const label = cleanLabel(value)
  if (HONOR_TYPES.includes(label)) return { ok: false, reason: '内置荣誉类型不能删除' }
  if (!customHonorTypes(settings).includes(label)) return { ok: false, reason: '这个自定义类型不存在' }
  const used = (Array.isArray(records) ? records : []).some(record =>
    record && !record.deletedAt && cleanLabel(record.type) === label
  )
  if (used) return { ok: false, reason: '仍有荣誉记录使用这个类型，不能删除' }
  return {
    ok: true,
    settings: withTypes(settings, customHonorTypes(settings).filter(type => type !== label))
  }
}

export { MAX_TYPE_LENGTH }
