/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 全局工作范围（当前班级 / 当前学期）。
 *
 * 只保存一个轻量上下文，不新建集合：
 *   - 班级：settings.workspaceClass；空串表示“全部班级”
 *   - 学期：继续复用 settings.semesterLabel，保持全站口径唯一
 *
 * 页面自己的班级筛选不再各存一份真相：`useWorkspaceClassSync` 把页面的
 * `filterClass` 与这里双向同步。这样从任一页面切换班级，其余页面都会跟着走；
 * 页面清空筛选时，全局也回到“全部班级”。
 */
import { computed, isRef, watch } from 'vue'
import { useAppStore } from '../stores/appStore'
import { TERM_OPTIONS } from './dates'
import { termOptions } from './term'

/** 班委版只认单班工作区，不复用“全部班级”的自由范围。 */
function isCadreEdition() {
  return typeof __APP_EDITION__ === 'string' && __APP_EDITION__ === 'cadre'
}

/** @param {Record<string, any>|null|undefined} settings */
export function cadreWorkspaceClassName(settings) {
  const value = settings && settings.cadreWorkspace
  return value && typeof value === 'object' ? String(value.name || '') : ''
}

/**
 * 写 settings 的唯一入口。只改 settings，不碰任何业务集合。
 * @param {ReturnType<typeof useAppStore>} store
 * @param {Record<string, any>} patch
 */
function patchSettings(store, patch) {
  store.settings = { ...(store.settings || {}), ...(patch || {}) }
  if (typeof store.markDirty === 'function') store.markDirty('settings')
}

/**
 * @returns {{
 *   className: import('vue').WritableComputedRef<string>,
 *   semesterLabel: import('vue').WritableComputedRef<string>,
 *   classOptions: import('vue').ComputedRef<string[]>,
 *   semesterOptions: import('vue').ComputedRef<string[]>,
 *   hasClassScope: import('vue').ComputedRef<boolean>,
 *   setClassName: (value: string) => void,
 *   clearClassName: () => void,
 *   setSemesterLabel: (value: string) => void
 * }}
 */
export function useWorkspaceContext() {
  const store = useAppStore()

  const classOptions = computed(() => store.classList || [])
  const cadreClassName = computed(() => isCadreEdition()
    ? cadreWorkspaceClassName(store.settings)
    : String(store.settings?.workspaceClass || '').trim())

  /**
   * 保存的班名可能在改名 / 归档后失效。读的时候做一次校验，失效值不回显；
   * 这样设置页留下旧班名时，页面不会突然只显示一个空列表。
   */
  const className = computed({
    get: () => {
      const saved = cadreClassName.value
      if (isCadreEdition()) return saved
      return saved && classOptions.value.includes(saved) ? saved : ''
    },
    set: (value) => {
      const next = String(value || '').trim()
      if (isCadreEdition()) return
      if (next && !classOptions.value.includes(next)) return
      if (next === className.value) return
      patchSettings(store, { workspaceClass: next })
    }
  })

  const semesterLabel = computed({
    get: () => String(store.settings?.semesterLabel || ''),
    set: (value) => {
      const next = String(value || '').trim()
      if (next === semesterLabel.value) return
      patchSettings(store, { semesterLabel: next })
    }
  })

  const semesterOptions = computed(() => termOptions({
    extra: /** @type {any} */ ([...TERM_OPTIONS, store.settings?.semesterLabel])
  }))

  const hasClassScope = computed(() => !!className.value)

  /** @param {any} value */
  function setClassName(value) {
    className.value = value
  }

  function clearClassName() {
    className.value = ''
  }

  /** @param {any} value */
  function setSemesterLabel(value) {
    semesterLabel.value = value
  }

  return {
    className,
    semesterLabel,
    classOptions,
    semesterOptions,
    hasClassScope,
    setClassName,
    clearClassName,
    setSemesterLabel
  }
}

/**
 * 把一个页面的班级筛选字段接到全局上下文。
 *
 * 支持两种现有写法：
 *   - useViewState 返回的 reactive 对象：useWorkspaceClassSync(ui)
 *   - 页面自己的 ref：useWorkspaceClassSync(filterClass)
 *
 * @param {Record<string, any> | import('vue').Ref<any>} target
 * @param {string} key
 */
export function useWorkspaceClassSync(target, key = 'filterClass') {
  const ctx = useWorkspaceContext()

  const read = () => {
    if (isRef(target)) return String(target.value ?? '')
    return String(target?.[key] ?? '')
  }
  const write = (/** @type {any} */ value) => {
    const next = String(value ?? '')
    if (isRef(target)) target.value = next
    else if (target) target[key] = next
  }

  // 页面首次挂载时先服从全局范围；之后两边任何一侧变化都同步到另一侧。
  if (read() !== ctx.className.value) write(ctx.className.value)

  let applyingFromContext = false
  watch(ctx.className, (value) => {
    if (read() === value) return
    applyingFromContext = true
    write(value)
    applyingFromContext = false
  }, { flush: 'sync' })

  watch(read, (value) => {
    if (applyingFromContext) return
    if (String(value || '') !== ctx.className.value) ctx.className.value = value
  }, { flush: 'sync' })

  return ctx
}
