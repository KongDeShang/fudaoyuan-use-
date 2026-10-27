/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

import { computed } from 'vue'

const KEY = 'cadreWorkspace'

/** 生成永不复用的班级主键；旧工作区迁移也走这里。 */
export function newClassId() {
  const uuid = globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function'
    ? globalThis.crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  return `cls_${uuid}`
}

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

  /** @param {any} next */
  function write(next) {
    store.settings = { ...store.settings, [KEY]: next }
    store.markDirty?.('settings')
    return next
  }

  /**
   * @param {{name?:string, source?:string, isMonitor?:boolean, classId?:string,
   *   profile?:{name?:string, studentNo?:string, position?:string}}} [input]
   */
  function createWorkspace({ name, source = 'real', isMonitor = false, classId = '', profile = {} } = {}) {
    const className = String(name || '').trim()
    if (!className) return { ok: false, reason: '请填写班级名称' }
    if (hasWorkspace.value) return { ok: false, reason: '当前实例已经绑定班级，不能切换第二个班' }
    const profileValue = {
      name: String(profile && profile.name || '').trim(),
      studentNo: String(profile && profile.studentNo || '').trim(),
      position: String(profile && profile.position || '').trim()
    }
    const workspaceValue = {
      // D-1：加入已有班级时采用中枢返回的 classId；自建班级才随机生成。
      classId: String(classId || '').trim() || newClassId(),
      name: className,
      source: source === 'demo' ? 'demo' : 'real',
      isMonitor: isMonitor === true,
      profile: profileValue,
      createdAt: new Date().toISOString()
    }
    // 姓名同步到共享的 userName：侧栏/问候语直接显示，避免班干部端「未设置姓名」。
    const nextSettings = { ...store.settings, [KEY]: workspaceValue }
    if (profileValue.name) nextSettings.userName = profileValue.name
    store.settings = nextSettings
    store.markDirty?.('settings')
    return { ok: true, workspace: workspaceValue }
  }

  /** 旧版只有班名的工作区：一次性补上稳定 classId，之后不再改。 */
  function ensureClassId() {
    const current = workspace.value
    if (!current || current.classId) return current
    return write({ ...current, classId: newClassId() })
  }

  function clearWorkspace() {
    const next = { ...store.settings }
    delete next[KEY]
    store.settings = next
    store.markDirty?.('settings')
    return { ok: true }
  }

  /** 班长节点是班内权威：冲突以班长为准，同步进程以班长为节点。 */
  /** @param {any} on */
  function setMonitor(on) {
    const current = workspace.value
    if (!current) return { ok: false, reason: '尚未创建班级工作区' }
    write({ ...current, isMonitor: on === true })
    return { ok: true }
  }

  /** 完善/修改本机身份（姓名、学号、班级职务），与班内同步的来源留痕对齐。 */
  /** @param {any} profile */
  function setProfile(profile) {
    const current = workspace.value
    if (!current) return { ok: false, reason: '尚未创建班级工作区' }
    const profileValue = {
      name: String(profile && profile.name || '').trim(),
      studentNo: String(profile && profile.studentNo || '').trim(),
      position: String(profile && profile.position || '').trim()
    }
    write({
      ...current,
      profile: profileValue
    })
    if (profileValue.name) {
      store.settings = { ...store.settings, userName: profileValue.name }
      store.markDirty?.('settings')
    }
    return { ok: true }
  }

  return {
    workspace,
    hasWorkspace,
    canExport,
    createWorkspace,
    ensureClassId,
    clearWorkspace,
    setMonitor,
    setProfile
  }
}
