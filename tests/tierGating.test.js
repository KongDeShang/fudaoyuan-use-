import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { createPinia, setActivePinia } from 'pinia'

/**
 * 门控真的接上了（评审 0.8）。
 *
 * 批次 0 把开关表、判定、路由守卫都写好了，但**一条路由都没挂 meta.featureFlag** ——
 * 于是守卫一次都没拦过人，档位承诺只是一张写着「标准版起」的表。这一组钉住三件事：
 *   ① 声明了 featureFlag 的域，路由自动带上 meta（守卫据此拦）；
 *   ② 写错的 key 不许静默生效（认不出的 key 判定恒为「没有」）；
 *   ③ 档位不够时入口不出现在菜单里 —— 点了又被弹回来比一开始就没有更困惑。
 */

vi.mock('element-plus', () => ({
  ElMessage: { success: () => {}, warning: () => {}, info: () => {}, error: () => {} },
  ElMessageBox: {
    alert: vi.fn(() => Promise.resolve()),
    confirm: vi.fn(() => Promise.resolve())
  }
}))

import { getMenus, getDomains, getRoutes } from '../src/renderer/src/domains/registry.js'
import { featureKeys, featureOf } from '../src/renderer/src/features/featureFlags.js'
import { visibleByTier } from '../src/renderer/src/features/useFeature.js'
import { useTierStore } from '../src/renderer/src/features/tierStore.js'
import { featureGuardDecision } from '../src/renderer/src/features/routeGuard.js'

// 域注册是 side-effect import（与 main.js 里那一串同构），测试里也要自己引一遍
import '../src/renderer/src/domains/home/domain'
import '../src/renderer/src/domains/tasks/domain'
import '../src/renderer/src/domains/students/domain'
import '../src/renderer/src/domains/talks/domain'
import '../src/renderer/src/domains/attendance/domain'
import '../src/renderer/src/domains/dorm/domain'
import '../src/renderer/src/domains/leave/domain'
import '../src/renderer/src/domains/pcontact/domain'
import '../src/renderer/src/domains/stay/domain'
import '../src/renderer/src/domains/discipline/domain'
import '../src/renderer/src/domains/warnhelp/domain'
import '../src/renderer/src/domains/scores/domain'
import '../src/renderer/src/domains/timetable/domain'
import '../src/renderer/src/domains/finance/domain'
import '../src/renderer/src/domains/honor/domain'
import '../src/renderer/src/domains/comp/domain'
import '../src/renderer/src/domains/party/domain'
import '../src/renderer/src/domains/org/domain'
import '../src/renderer/src/domains/meeting/domain'
import '../src/renderer/src/domains/focus/domain'
import '../src/renderer/src/domains/psych/domain'
import '../src/renderer/src/domains/safety/domain'
import '../src/renderer/src/domains/graduate/domain'
import '../src/renderer/src/domains/alumni/domain'
import '../src/renderer/src/domains/policy/domain'
import '../src/renderer/src/domains/feeds/domain'
import '../src/renderer/src/domains/docs/domain'
import '../src/renderer/src/domains/settings/domain'
import '../src/renderer/src/domains/health/domain'
import '../src/renderer/src/domains/ai/domain'
import '../src/renderer/src/domains/logs/domain'
import '../src/renderer/src/domains/models/domain'

beforeEach(() => { setActivePinia(createPinia()) })

const hasPath = (groups, path) => groups.some(g => (g.items || []).some(i => i.path === path))

describe('路由：域上的 featureFlag 会自动变成 meta（守卫据此拦）', () => {
  it('政策智库那条路由带上了 policy.library', () => {
    const route = getRoutes().find(r => r.path === '/policy')
    expect(route).toBeTruthy()
    expect(route.meta && route.meta.featureFlag).toBe('policy.library')
  })

  it('守卫拿这条路由去判：默认档位（基础版）拦下来并指向首页', () => {
    const route = getRoutes().find(r => r.path === '/policy')
    const d = featureGuardDecision(route, k => ({ ok: false, key: k, fallback: 'hide', requiredTierName: '标准版' }))
    expect(d.allow).toBe(false)
    expect(d.key).toBe('policy.library')
    expect(d.redirect).toBe('/home')
  })

  it('没有 featureFlag 的域，路由不带 meta（不然会把整站误伤）', () => {
    const route = getRoutes().find(r => r.path === '/students')
    expect(route).toBeTruthy()
    expect(route.meta && route.meta.featureFlag).toBeUndefined()
  })
})

describe('写错的 key 不许静默生效', () => {
  it('每个域声明的 featureFlag 都是开关表里登记过的 key', () => {
    const known = new Set(featureKeys())
    for (const d of getDomains()) {
      if (!d.featureFlag) continue
      expect(known.has(d.featureFlag), d.id + ' 用了没登记的 key：' + d.featureFlag).toBe(true)
      expect(featureOf(d.featureFlag)).toBeTruthy()
    }
  })

  it('至少有一个域真的挂上了（否则守卫又变回死代码）', () => {
    const gated = getDomains().filter(d => d.featureFlag)
    expect(gated.length).toBeGreaterThan(0)
    expect(gated.map(d => d.id)).toContain('policy')
  })
})

describe('菜单：档位不够的入口不列出来', () => {
  it('不传 allow 时一切照旧（旧调用点与既有测试不受影响）', () => {
    expect(hasPath(getMenus(), '/policy')).toBe(true)
  })

  it('allow 否掉这个 key，入口就消失', () => {
    const groups = getMenus({ allow: (flag) => flag !== 'policy.library' })
    expect(hasPath(groups, '/policy')).toBe(false)
    expect(hasPath(groups, '/feeds')).toBe(true)
  })

  it('allow 只对声明了 featureFlag 的域生效（未声明的模块不被误伤）', () => {
    // 这条同时说明「被滤空的组会消失」为什么造不出来：真实域里「政策与信息」
    // 还挂着未受限的「信息采集」，不会整组空掉。
    const groups = getMenus({ allow: () => false })
    expect(hasPath(groups, '/students')).toBe(true)
    expect(hasPath(groups, '/policy')).toBe(false)
  })

  it('菜单项带上了自己的 featureFlag（界面还要用它做别的判断）', () => {
    const item = getMenus().flatMap(g => g.items).find(i => i.path === '/policy')
    expect(item.featureFlag).toBe('policy.library')
    const plain = getMenus().flatMap(g => g.items).find(i => i.path === '/students')
    expect(plain.featureFlag).toBe(null)
  })
})

describe('visibleByTier：界面注入给 registry 的那份判定', () => {
  it('体验版（试用期）可见；结束试用落回基础版后就不可见', () => {
    // 新装默认在 30 天体验版里（tierStore 会自己开，档位 = 标准版），
    // 所以政策智库默认是看得见的 —— 这正是「默认状态下没有一个功能消失」那条硬约束。
    const store = useTierStore()
    expect(store.effectiveTier).toBe('standard')
    expect(visibleByTier('policy.library')).toBe(true)
    // 结束试用 → 基础版 → 入口与路由一起收起来
    store.setTrial(false)
    expect(store.effectiveTier).toBe('basic')
    expect(visibleByTier('policy.library')).toBe(false)
  })

  it('没有 featureFlag 的入口一律可见（未接线的模块不该被误伤）', () => {
    expect(visibleByTier(null)).toBe(true)
    expect(visibleByTier(undefined)).toBe(true)
    expect(visibleByTier('')).toBe(true)
  })
})

describe('接线：三个菜单消费方都要把判定注进去', () => {
  const files = [
    'src/renderer/src/components/layout/AppSidebar.vue',
    'src/renderer/src/components/CommandPalette.vue',
    'src/renderer/src/components/layout/AppHeader.vue'
  ]

  for (const f of files) {
    it(f.split('/').pop() + ' 传 allow: visibleByTier，并导入了它', () => {
      const src = readFileSync(new URL('../' + f, import.meta.url), 'utf8')
      // 2026-12-03：getMenus 接入身份守卫后多传 access: canAccessDomain（班干部
      // 权限矩阵）。这里守的是"档位判定必须注进去"这个契约本身，不再锁参数个数
      // —— 参数清单继续演进时不该让守卫变红。
      expect(src).toMatch(/getMenus\(\{\s*allow:\s*visibleByTier\b/)
      expect(src).toMatch(/import \{[^}]*visibleByTier[^}]*\} from ['"](?:\.\.\/)+features\/useFeature['"]/)
    })
  }
})

describe('student.profile：画像页签挂了门控（评审 0.8b）', () => {
  const drawer = readFileSync(
    new URL('../src/renderer/src/components/student/StudentProfileDrawer.vue', import.meta.url),
    'utf8'
  )

  it('用 useFeature 判定，且页签按它决定画不画', () => {
    expect(drawer).toContain("useFeature('student.profile')")
    expect(drawer).toContain('v-if="profileFeatureOk"')
  })

  it('默认页签与兜底：不够档位时落到「概览」，不会被留在不存在的页签上', () => {
    // 页签不画了但 activeTab 还指着 profile → 用户打开的是一片空白，比没这个功能更像坏了
    expect(drawer).toContain("ref(profileFeatureOk.value ? 'profile' : 'overview')")
    expect(drawer).toContain("if (t === 'profile' && !profileFeatureOk.value) activeTab.value = 'overview'")
  })
})
