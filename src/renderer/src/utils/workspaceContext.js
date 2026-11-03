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
import { isCadreEdition } from '../features/productContext'
import { TERM_OPTIONS } from './dates'
import { termOptions } from './term'

export { isCadreEdition }

/** @param {Record<string, any>|null|undefined} settings */
export function cadreWorkspaceClassName(settings) {
  const value = settings && settings.cadreWorkspace
  return value && typeof value === 'object' ? String(value.name || '') : ''
}

/** @param {Record<string, any>|null|undefined} settings */
export function cadreWorkspaceClassId(settings) {
  const value = settings && settings.cadreWorkspace
  return value && typeof value === 'object' ? String(value.classId || '') : ''
}

/**
 * 单班能力开关（R8）：业务页面只消费这些能力，不自己判断产品名。
 *
 * 编辑的是**构建期常量**，返回普通布尔值（不是 ref），模板里直接用；
 * edition 由构建注入，一次构建里不会变。
 */
export function useWorkspaceCapabilities() {
  const cadre = isCadreEdition()
  return {
    /** 单班工作区：一个实例只绑定一个班，页面默认就是当前班 */
    singleClass: cadre,
    /** 是否渲染班级筛选 / 切换 / 跨班统计这类多班控件 */
    canPickClass: !cadre,
    /** 是否展示跨班汇总（首页「我的班级」、班级数等） */
    showClassSummary: !cadre,
    /** 表格、身份卡等位置是否展示班级列/班级元信息。 */
    showClassColumns: !cadre,
    /** 是否允许班级分组视图；班委端固定为单班，不再需要该层。 */
    showClassGrouping: !cadre,
    /** 学生档案的展示外壳。班委端使用全页，辅导员端保留抽屉。 */
    profilePresentation: cadre ? 'page' : 'drawer',
    /** 记录表默认密度。班委端直接进入紧凑视图。 */
    defaultTableDensity: cadre ? 'compact' : 'standard',
    /** 是否显示“标准/紧凑”密度切换。 */
    showTableDensitySwitch: !cadre,
    /** 侧栏在缺少姓名时的产品化兜底文案。 */
    identityFallback: cadre ? '示例同学' : '未设置姓名'
  }
}

/**
 * 单班工作区没有“按班级”这一层。旧设置里保存过 class 时，在读取阶段就归一到
 * 当前页合法视图，避免模板已经隐藏按钮、分组逻辑却仍按旧值渲染。
 *
 * @param {string} value
 * @param {string[]} allowed
 * @param {string} fallback
 * @param {boolean} [singleClass]
 */
export function normalizeSingleClassViewMode(value, allowed, fallback, singleClass = isCadreEdition()) {
  const mode = String(value || '')
  if (!singleClass) return mode
  return Array.isArray(allowed) && allowed.includes(mode) ? mode : fallback
}

/**
 * 「班级下拉该给哪些候选」的一份口径。
 *
 * 班委端返回绑定班级一个值（或空数组）；辅导员端返回 store.classList。
 * 课表导入范围（utils/dataSheets.js）与全局上下文共用这一份，
 * 这样班委端任何班级下拉都只剩当前班，不会再出现第二份手写清单。
 * @param {Record<string, any>} store
 */
export function classScopeOptions(store) {
  if (isCadreEdition()) {
    const name = cadreWorkspaceClassName(store?.settings)
    return name ? [name] : []
  }
  return Array.isArray(store?.classList) ? store.classList : []
}

/**
 * 写 settings 的唯一入口。只改 settings，不碰任何业务集合。
 * V-3：结构化类型替代 ReturnType<typeof useAppStore>——回写 settings 造成
 * 类型环（TS2502，tsc 5.9）；utils 层本就只应依赖用到的成员。
 * @param {{ settings?: Record<string, any>, markDirty?: (key: string) => void }} store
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

  // 班委端只有一个候选班（绑定班），辅导员端是学生里出现过的全部班级。
  const classOptions = computed(() => classScopeOptions(store))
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
    setSemesterLabel,
    ...useWorkspaceCapabilities()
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

  if (isCadreEdition()) {
    // 班委端：班级是单班工作区边界，不是可清空的筛选器。
    // 「清除筛选」、常用视图或旧预设把页面筛选清空时，立刻拉回绑定班，
    // 保证列表默认当前班且不会因为清筛选掉出单班范围。
    watch(read, (value) => {
      if (String(value ?? '') !== ctx.className.value) write(ctx.className.value)
    }, { flush: 'sync' })
  } else {
    watch(read, (value) => {
      if (applyingFromContext) return
      if (String(value || '') !== ctx.className.value) ctx.className.value = value
    }, { flush: 'sync' })
  }

  return ctx
}
