/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 逻辑层的门控（批次 0 · P-03）
 *
 * 组件模板要按档位分支时用 `useFeature(key)`；不想画一个组件、只想在
 * `<script setup>` 里算一个值（"这份报告要不要给 HTML 出口"）时也用它。
 * （2.3.4 G8：平行于它的 `<FeatureGate>` 组件全项目零引用，已删除 ——
 * 两套门控 API 并存正是本文件曾经警告过的"同一份判定分叉"。）
 */
import { computed } from 'vue'
import { useTierStore } from './tierStore'
import { promptUpgrade } from './upgradeGuide'

/**
 * @param {string} key 开关表的 key
 * @returns {{
 *   ok: import('vue').ComputedRef<boolean>,
 *   level: import('vue').ComputedRef<string|null>,
 *   flag: import('vue').ComputedRef<Object|null>,
 *   fallback: import('vue').ComputedRef<string>,
 *   upgradeHint: import('vue').ComputedRef<string>,
 *   requiredTierName: import('vue').ComputedRef<string>,
 *   upgrade: () => Promise<boolean>
 * }}
 */
/**
 * 菜单 / 命令面板用：这个开关在当前档位下要不要出现在导航里。
 * 判定只有 tierStore 一处 —— 界面把这份判定注进 registry 的 getMenus，
 * 而不是让 registry 自己去认档位（它是纯注册表，不认识 Pinia）。
 */
/** @param {any} flag */
export function visibleByTier(flag) {
  if (!flag) return true
  return useTierStore().can(flag)
}

/** @param {string} key */
export function useFeature(key) {
  const tier = useTierStore()
  const c = computed(() => tier.check(key))
  return {
    ok: computed(() => c.value.ok),
    level: computed(() => c.value.level),
    flag: computed(() => c.value.flag),
    fallback: computed(() => c.value.fallback),
    upgradeHint: computed(() => c.value.upgradeHint),
    requiredTierName: computed(() => c.value.requiredTierName),
    /** 主动弹一次升级引导（界面上的"了解更多"按钮点它）*/
    upgrade: () => promptUpgrade(key)
  }
}
