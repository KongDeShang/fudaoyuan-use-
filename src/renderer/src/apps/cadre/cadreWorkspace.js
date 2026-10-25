/* ==================================================
 * 本地班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

import { computed } from 'vue'

const KEY = 'cadreWorkspace'

/**
 * 单班工作区状态。一个安装实例只绑定一个班级，状态随 settings 持久化。
 *
 * @param {Record<string, any>} store
 */
export function useCadreWorkspace(store) {
  const workspace = computed(() => {
    const value = store.settings?.[KEY]
    return value && typeof value === 'object' ? value : null
  })

  const hasWorkspace = computed(() => !!workspace.value)
  const canExport = computed(() => workspace.value?.source === 'real')

  function write(next) {
    store.settings = { ...store.settings, [KEY]: next }
    store.markDirty?.('settings')
    return next
  }

  /**
   * @param {{name?:string, source?:string}} [input]
   */
  function createWorkspace({ name, source = 'real' } = {}) {
    const className = String(name || '').trim()
    if (!className) return { ok: false, reason: '请填写班级名称' }
    if (hasWorkspace.value) return { ok: false, reason: '当前实例已经绑定班级，不能切换第二个班' }
    const workspaceValue = {
      name: className,
      source: source === 'demo' ? 'demo' : 'real',
      createdAt: new Date().toISOString()
    }
    write(workspaceValue)
    return { ok: true, workspace: workspaceValue }
  }

  function clearWorkspace() {
    const next = { ...store.settings }
    delete next[KEY]
    store.settings = next
    store.markDirty?.('settings')
    return { ok: true }
  }

  return { workspace, hasWorkspace, canExport, createWorkspace, clearWorkspace }
}
