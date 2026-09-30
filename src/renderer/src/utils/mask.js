/**
 * 数据脱敏工具
 * 参考辅导员平台 mask.js
 */

/**
 * 手机号脱敏：138****1234
 */
export function maskPhone(phone) {
  if (!phone || phone.length < 7) return phone || ''
  return phone.slice(0, 3) + '****' + phone.slice(-4)
}

/**
 * 身份证脱敏：110***********1234
 */
export function maskIdCard(id) {
  if (!id || id.length < 8) return id || ''
  return id.slice(0, 3) + '*'.repeat(id.length - 7) + id.slice(-4)
}

/**
 * 姓名脱敏：张*、张*明
 */
export function maskName(name) {
  if (!name) return ''
  if (name.length <= 1) return '*'
  if (name.length === 2) return name[0] + '*'
  return name[0] + '*'.repeat(name.length - 2) + name[name.length - 1]
}

/**
 * 地址脱敏：保留前6个字符
 */
export function maskAddress(addr) {
  if (!addr || addr.length <= 6) return addr || ''
  return addr.slice(0, 6) + '*'.repeat(addr.length - 6)
}

/**
 * 通用脱敏：按字段名自动选择策略
 */
export function maskValue(field, value) {
  if (!value) return ''
  const f = field.toLowerCase()
  if (f.includes('phone') || f.includes('tel') || f.includes('手机')) return maskPhone(value)
  if (f.includes('idcard') || f.includes('id_card') || f.includes('身份证')) return maskIdCard(value)
  if (f.includes('name') || f.includes('姓名')) return maskName(value)
  if (f.includes('address') || f.includes('地址')) return maskAddress(value)
  return value
}