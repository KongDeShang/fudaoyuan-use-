/**
 * 响应式工具
 * 参考矿山智工 responsive.js
 */
import { ref, onMounted, onUnmounted } from 'vue'

/**
 * 断点常量
 */
export const BREAKPOINTS = {
  mobile: 768,
  tablet: 1024,
  desktop: 1280,
  wide: 1536
}

/**
 * 响应式断点 composable
 */
export function useBreakpoint() {
  const isMobile = ref(false)
  const isTablet = ref(false)
  const isDesktop = ref(true)
  const isWide = ref(false)

  function update() {
    const w = window.innerWidth
    isMobile.value = w < BREAKPOINTS.mobile
    isTablet.value = w >= BREAKPOINTS.mobile && w < BREAKPOINTS.tablet
    isDesktop.value = w >= BREAKPOINTS.tablet && w < BREAKPOINTS.wide
    isWide.value = w >= BREAKPOINTS.wide
  }

  onMounted(() => {
    update()
    window.addEventListener('resize', update)
  })

  onUnmounted(() => {
    window.removeEventListener('resize', update)
  })

  return { isMobile, isTablet, isDesktop, isWide }
}

/**
 * 媒体查询 composable
 */
export function useMediaQuery(query) {
  const matches = ref(false)
  let mq = null

  function update(e) {
    matches.value = e.matches
  }

  onMounted(() => {
    mq = window.matchMedia(query)
    matches.value = mq.matches
    mq.addEventListener('change', update)
  })

  onUnmounted(() => {
    if (mq) mq.removeEventListener('change', update)
  })

  return matches
}