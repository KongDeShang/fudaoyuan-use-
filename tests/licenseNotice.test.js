// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { appGlobal } from './components/helpers/mountView.js'
import { buildLicenseNotice, PERMANENT_LICENSE_DATE } from '../src/renderer/src/utils/licenseNotice.js'
import { today } from '../src/renderer/src/utils/nowTick.js'

describe('到期提醒分支', () => {
  const base = { today: '2026-10-20', activated: true, trial: false, trialDaysLeft: 0 }

  it('授权在 0–7 天内提醒，当天到期明确说今天', () => {
    expect(buildLicenseNotice({
      ...base, exp: '2026-10-25', licenseDaysLeft: 5
    })).toMatchObject({
      kind: 'license',
      title: '授权将于 5 天后到期',
      key: 'license:2026-10-25:2026-10-20'
    })
    expect(buildLicenseNotice({
      ...base, exp: '2026-10-20', licenseDaysLeft: 0
    }).title).toContain('今天')
  })

  it('永久、已过期、未激活、超过 7 天都不显示授权提醒', () => {
    for (const input of [
      { ...base, exp: PERMANENT_LICENSE_DATE, licenseDaysLeft: null },
      { ...base, exp: '2026-10-19', licenseDaysLeft: -1 },
      { ...base, activated: false, exp: '2026-10-25', licenseDaysLeft: 5 },
      { ...base, exp: '2026-10-28', licenseDaysLeft: 8 }
    ]) expect(buildLicenseNotice(input)).toBe(null)
  })

  it('试用在 1–7 天内提醒，并按试用结束时间生成当天的关闭键', () => {
    const notice = buildLicenseNotice({
      today: '2026-10-20', activated: false, trial: true, trialDaysLeft: 3,
      trialEndAt: '2026-11-08T03:00:00.000Z', exp: '', licenseDaysLeft: null
    })
    expect(notice).toMatchObject({
      kind: 'trial',
      title: '试用还剩 3 天',
      key: 'trial:2026-11-08T03:00:00.000Z:2026-10-20'
    })
    expect(notice.message).toContain('数据永久保留')
  })
})

const h = vi.hoisted(() => ({
  state: {
    activated: true,
    trial: false,
    trialInfo: null,
    trialDaysLeft: 0,
    licenseInfo: { exp: '2026-10-25' },
    licenseDaysLeft: 5
  }
}))

vi.mock('../src/renderer/src/features/tierStore', () => ({
  useTierStore: () => h.state
}))

import LicenseNoticeBar from '../src/renderer/src/components/layout/LicenseNoticeBar.vue'

describe('LicenseNoticeBar', () => {
  beforeEach(() => {
    localStorage.clear()
    today.value = '2026-10-20'
  })

  it('显示授权到期文案和去设置按钮', () => {
    const wrapper = mount(LicenseNoticeBar, { global: appGlobal() })
    expect(wrapper.text()).toContain('授权将于 5 天后到期')
    expect(wrapper.text()).toContain('去设置')
    wrapper.unmount()
  })

  it('关闭只静默当天，次日会重新出现', async () => {
    const first = mount(LicenseNoticeBar, { global: appGlobal() })
    await first.find('.el-alert__close-btn').trigger('click')
    expect(localStorage.getItem('edu-workbench:license-notice-dismissed'))
      .toBe('license:2026-10-25:2026-10-20')
    expect(first.find('.license-notice').exists()).toBe(false)
    first.unmount()

    const sameDay = mount(LicenseNoticeBar, { global: appGlobal() })
    expect(sameDay.find('.license-notice').exists()).toBe(false)
    sameDay.unmount()

    today.value = '2026-10-21'
    await nextTick()
    const nextDay = mount(LicenseNoticeBar, { global: appGlobal() })
    expect(nextDay.find('.license-notice').exists()).toBe(true)
    nextDay.unmount()
  })
})
