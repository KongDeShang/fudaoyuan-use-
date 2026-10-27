/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { ref, watch, onBeforeUnmount } from 'vue'

/**
 * 表单草稿自动保存（P7）
 *
 * 长文本表单（谈话内容 / 研判 / 措施等）输入一半关掉、刷新、误操作，
 * 内容就没了 —— 对辅导员这种"记到一半被打断是常态"的用法尤其伤。
 * 这里把指定字段的草稿自动存到 localStorage：
 *   · 输入后 600ms 防抖保存（只存非空草稿，空表单不留垃圾）；
 *   · `apply()` 在「新增」时把草稿填回表单（**编辑已有记录绝不应用**，
 *     免得把别人的草稿盖到正在改的记录上）；
 *   · `clear()` 由页面在保存成功后调用，或用户主动清除；
 *   · 键按集合名隔离：`wb:draft:talks` / `wb:draft:psych` 互不干扰。
 *   · `collection` 传空串时整体变为 no-op（未启用草稿的弹窗零开销）。
 *
 * @param {string} collection 集合名（也是 markDirty 的键，天然唯一）
 * @param {Record<string, any>} formData   reactive 表单对象（v-model 源）
 * @param {any} fields 要参与草稿的长文本字段。**允许传 computed ref**（EditorModal 就是传
 *   computed 的），下面统一解包成普通数组。
 *   类型给 `any` 是**试过之后的选择**：写 `string[]` 会让 `fields.value` 报 never（已被收窄
 *   成数组）；写 `string[]|{value:string[]}` 又会让后面每一处都吃到这个联合 ——
 *   因为那句 `fields = fields.value || []` 是**重新赋值**，TS 不会因此收窄后续用法。
 *   真要做精确，得把解包结果放进一个新变量并改掉后面每一处引用；这里不值得。
 * @param {Function} [shouldSave] 每次保存前询问（返回 false 则跳过），
 *                               例如编辑已有记录时不想覆盖草稿
 */
export function useFormDraft (collection, formData, fields = [], shouldSave) {
  // fields 允许传 computed ref（EditorModal 就是传 computed 的），
  // 统一解包成普通数组后再判定。
  if (fields && !Array.isArray(fields)) fields = fields.value || []
  const enabled = !!collection && !!formData && fields.length > 0
  const KEY = `wb:draft:${collection}`
  const hasDraft = ref(false)

  function load () {
    if (!enabled) return null
    try {
      const raw = localStorage.getItem(KEY)
      if (!raw) return null
      const d = JSON.parse(raw)
      return fields.some((/** @type {any} */ f) => String(d[f] ?? '').trim()) ? d : null
    } catch (_) {
      return null
    }
  }

  /** 把草稿填回表单（返回是否真的有草稿可恢复） */
  function apply () {
    const d = load()
    if (!d) {
      hasDraft.value = false
      return false
    }
    for (const f of /** @type {any[]} */ (fields)) formData[f] = d[f]
    hasDraft.value = true
    return true
  }

  /** 保存当前表单的长文本字段为草稿（空草稿自动清理） */
  function save () {
    if (!enabled) return
    if (typeof shouldSave === 'function' && !shouldSave()) return
    /** @type {Record<string, any>} */
    const pick = {}
    for (const f of /** @type {any[]} */ (fields)) pick[f] = formData[f]
    if (fields.some((/** @type {any} */ f) => String(pick[f] ?? '').trim())) {
      localStorage.setItem(KEY, JSON.stringify(pick))
      hasDraft.value = true
    } else if (hasDraft.value) {
      localStorage.removeItem(KEY)
      hasDraft.value = false
    }
  }

  /** 清除草稿（保存成功后 / 用户主动清除） */
  function clear () {
    localStorage.removeItem(KEY)
    hasDraft.value = false
  }

  // 输入防抖保存；编辑已有记录时绝不写草稿
  /** @type {ReturnType<typeof setTimeout> | null} */
  let timer = null
  const stop = enabled
    ? watch(
        formData,
        () => {
          if (timer) clearTimeout(timer)
          timer = setTimeout(save, 600)
        },
        { deep: true }
      )
    : () => {}
  onBeforeUnmount(() => {
    if (timer) clearTimeout(timer)
    stop()
  })

  hasDraft.value = !!load()
  return { hasDraft, apply, save, clear }
}
