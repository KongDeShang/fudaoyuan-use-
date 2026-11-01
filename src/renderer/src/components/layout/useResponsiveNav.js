/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

/**
 * 窄屏导航状态（Phase 1 · 1.1）。
 *
 * 应用最小窗口宽度是 768px（src/main/index.js），DESIGN.md 也把 768px 定为
 * 侧边栏响应式断点。这个断点上，桌面侧栏的响应式常驻宽度 / 64px 折叠不再成立：
 * 768px 下没有空间同时放侧栏和内容，侧栏应当变成按需打开的抽屉。
 *
 * 为什么这里要把两件事分开：
 *   · `desktopCollapsed` 是桌面端用户的**手动折叠偏好**（208–236 ↔ 64）；
 *   · `mobileNavOpen` 是窄屏下「抽屉此刻是否打开」的**瞬时状态**。
 * 如果把两者塞进同一个布尔，从窄屏切回宽屏时会丢失用户原本的折叠偏好，
 * 或者窄屏刚打开就被桌面端的「折叠=收成 68px」语义误关。分开后互不污染。
 *
 * 状态用模块级单例：AppSidebar（侧栏本身）、AppHeader（菜单按钮）、App（遮罩）
 * 三处要读同一份状态，`provide/inject` 会把这件简单事写成三段接线。
 */

import { ref, computed } from 'vue'

const MOBILE_QUERY = '(max-width: 768px)'

const desktopCollapsed = ref(false)
const mobileNavOpen = ref(false)
const isMobile = ref(false)
const EXPANDED_WIDTH = 'var(--sidebar-expanded-width)'
const COLLAPSED_WIDTH = 'var(--sidebar-collapsed-width)'

let mediaQuery = null
let listening = false

/** 首次使用时挂一次媒体查询监听；测试或 SSR 下没有 matchMedia 就按桌面端处理 */
function ensureMedia() {
  if (typeof window === 'undefined' || !window.matchMedia) return
  if (mediaQuery) return
  mediaQuery = window.matchMedia(MOBILE_QUERY)
  isMobile.value = mediaQuery.matches
  if (!listening) {
    listening = true
    mediaQuery.addEventListener('change', (event) => {
      isMobile.value = event.matches
      // 回到宽屏时把抽屉状态清掉：下次再进窄屏从头开始，而不是残留一个开着的抽屉
      if (!event.matches) mobileNavOpen.value = false
    })
  }
}

export function useResponsiveNav() {
  ensureMedia()

  /** 侧栏此刻是否收合：窄屏由抽屉开关决定，桌面端由手动折叠偏好决定 */
  const collapsed = computed(() => (isMobile.value ? !mobileNavOpen.value : desktopCollapsed.value))

  /**
   * 交给 el-aside 的宽度。展开态交给 CSS clamp 随窗口变化，折叠态固定 64px；
   * 窄屏下布局仍由 styles/layout.css 的 `!important` 强制为同一展开宽度。
   */
  const width = computed(() => (desktopCollapsed.value && !isMobile.value ? COLLAPSED_WIDTH : EXPANDED_WIDTH))

  function toggleCollapse() {
    if (isMobile.value) mobileNavOpen.value = !mobileNavOpen.value
    else desktopCollapsed.value = !desktopCollapsed.value
  }

  function openMobileNav() { mobileNavOpen.value = true }
  function closeMobileNav() { mobileNavOpen.value = false }

  return {
    isMobile,
    collapsed,
    width,
    desktopCollapsed,
    mobileNavOpen,
    toggleCollapse,
    openMobileNav,
    closeMobileNav
  }
}

/** 仅测试用：把模块级单例与媒体监听一并复位，避免用例之间串状态 */
export function __resetResponsiveNav() {
  desktopCollapsed.value = false
  mobileNavOpen.value = false
  isMobile.value = false
  mediaQuery = null
  listening = false
}
