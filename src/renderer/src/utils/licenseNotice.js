/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/** 签发端用这个日期表示永久授权。 */
export const PERMANENT_LICENSE_DATE = '9999-12-31'

export function isPermanentLicenseDate(/** @type {any} */ exp) {
  return String(exp || '').slice(0, 10) === PERMANENT_LICENSE_DATE
}

/**
 * 生成唯一的“今天已关闭”键。
 *
 * 关闭不是永久隐藏：键里带本地日期，第二天自然换成新键，提醒重新出现。
 * 到期标识变化（续期、重发试用）也会生成新键。
 */
export function licenseNoticeKey(/** @type {any} */ kind, /** @type {any} */ identity, /** @type {any} */ today) {
  return `${kind}:${String(identity || '')}:${String(today || '')}`
}

/**
 * @param {{today:string, activated:boolean, exp?:string, licenseDaysLeft?:number|null,
 *   trial:boolean, trialDaysLeft?:number, trialEndAt?:string}} input
 */
export function buildLicenseNotice({
  today,
  activated,
  exp = '',
  licenseDaysLeft = null,
  trial,
  trialDaysLeft = 0,
  trialEndAt = ''
}) {
  if (activated && !isPermanentLicenseDate(exp) &&
      Number.isInteger(licenseDaysLeft) && licenseDaysLeft != null &&
      licenseDaysLeft >= 0 && licenseDaysLeft <= 7) {
    const title = licenseDaysLeft === 0
      ? '授权今天到期'
      : `授权将于 ${licenseDaysLeft} 天后到期`
    return {
      kind: 'license',
      type: 'warning',
      title,
      message: `${String(exp).slice(0, 10)} 到期后将回到基础版，AI 助手不可用；班级数据不受影响。需要续期请联系作者获取新激活码。`,
      action: '去设置',
      key: licenseNoticeKey('license', exp, today)
    }
  }
  if (!activated && trial && Number.isInteger(trialDaysLeft) &&
      trialDaysLeft >= 1 && trialDaysLeft <= 7) {
    return {
      kind: 'trial',
      type: 'info',
      title: trialDaysLeft === 1 ? '试用到明天' : `试用还剩 ${trialDaysLeft} 天`,
      message: '输入激活码即可转正；试用期录入的数据永久保留。',
      action: '去设置',
      key: licenseNoticeKey('trial', trialEndAt, today)
    }
  }
  return null
}
