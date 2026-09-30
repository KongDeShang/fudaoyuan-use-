import { defineStore } from 'pinia'
import { ref } from 'vue'

/**
 * UI 状态管理
 * 管理侧栏、主题、搜索、模态框等 UI 相关状态
 */
export const useUiStore = defineStore('ui', () => {
  // 侧栏
  const sidebarCollapsed = ref(false)
  const sidebarPinned = ref([])

  // 主题
  const themePref = ref(localStorage.getItem('edu-workbench:theme-pref') || 'dark')
  const themeColor = ref(localStorage.getItem('edu-workbench:theme-color') || 'glass')

  // 搜索
  const globalSearchQuery = ref('')
  const globalSearchOpen = ref(false)

  // 模态框
  const activeModal = ref(null)
  const modalData = ref(null)

  // 右侧栏
  const rightRailOpen = ref(false)
  const rightRailContent = ref(null)

  // 移动端
  const mobileNavOpen = ref(false)

  // 方法
  function toggleSidebar() {
    sidebarCollapsed.value = !sidebarCollapsed.value
  }

  function setTheme(pref) {
    themePref.value = pref
    localStorage.setItem('edu-workbench:theme-pref', pref)
  }

  function setColor(color) {
    themeColor.value = color
    localStorage.setItem('edu-workbench:theme-color', color)
  }

  function openModal(name, data = null) {
    activeModal.value = name
    modalData.value = data
  }

  function closeModal() {
    activeModal.value = null
    modalData.value = null
  }

  function openRightRail(content) {
    rightRailContent.value = content
    rightRailOpen.value = true
  }

  function closeRightRail() {
    rightRailOpen.value = false
    rightRailContent.value = null
  }

  return {
    sidebarCollapsed, sidebarPinned,
    themePref, themeColor,
    globalSearchQuery, globalSearchOpen,
    activeModal, modalData,
    rightRailOpen, rightRailContent,
    mobileNavOpen,
    toggleSidebar, setTheme, setColor,
    openModal, closeModal,
    openRightRail, closeRightRail
  }
})