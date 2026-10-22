/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-popover
    v-if="tierStore.trial"
    placement="bottom-end"
    :width="300"
    trigger="click"
    popper-class="trial-popover"
  >
    <template #reference>
      <el-button link class="trial-badge" data-visual-mask :aria-label="`试用中，剩余 ${tierStore.trialDaysLeft} 天`" title="试用状态">
        <span class="trial-badge__dot" aria-hidden="true"></span>
        <span>试用中 · 剩 {{ tierStore.trialDaysLeft }} 天</span>
      </el-button>
    </template>
    <div class="trial-popover__body">
      <div class="trial-popover__title">{{ trialOfferTitle }}</div>
      <div class="trial-popover__meta">
        <div>开始：{{ fmtDate(tierStore.trialInfo?.startAt) }}</div>
        <div>结束：{{ fmtDate(tierStore.trialInfo?.endAt) }}</div>
        <div class="trial-popover__tip">试用期录入的数据永久保留；到期后功能回落基础版，数据不丢。</div>
      </div>
      <div class="trial-popover__actions">
        <!-- 批次六起这里不再提供「提前结束试用」—— 那件事一年也点不到一次，
             摆在最显眼的位置只会让人误点（点了就掉档）。真要结束，等它到期即可；
             `tierStore.endTrial()` 本身保留（试用记录里的 expired 语义与测试都还依赖它）。 -->
        <el-button size="small" type="primary" @click="goUpgrade">输入激活码转正</el-button>
      </div>
    </div>
  </el-popover>
</template>

<script setup>
import { useRouter } from 'vue-router'
import { useTierStore } from '../../features/tierStore'
import { TRIAL_TIER, tierName } from '../../features/tierService'

const tierStore = useTierStore()
const router = useRouter()
const trialOfferTitle = `30 天${tierName(TRIAL_TIER)}全功能试用`

function fmtDate(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * 跳设置页「关于」那一栏输入激活码。
 *
 * `tab` 这个查询参数以前是**死链**：设置页从不读 `route.query.tab`（全文件无
 * `route.query`），所以点过来永远落在第一栏。批次六把设置页改成上部导航栏时
 * 顺手接上了它 —— 见 Settings.vue 的 tabFromQuery / 对 route.query.tab 的 watch。
 */
function goUpgrade() {
  router.push({ path: '/settings', query: { tab: 'support', section: 'sec-license' } })
}
</script>

<style scoped>
.trial-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--accent);
  padding: 4px 10px;
  border-radius: var(--r-pill, 999px);
  background: var(--accent-soft, rgba(51,51,51,.08));
}
.trial-badge__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--warn, #fbbf24);
}
.trial-popover__body { padding: 2px 4px; }
.trial-popover__title { font-size: 14px; font-weight: 600; margin-bottom: 8px; }
.trial-popover__meta { font-size: 12px; color: var(--text-2, #444); line-height: 1.9; }
.trial-popover__tip { color: var(--text-3, #777); margin-top: 6px; }
.trial-popover__actions { display: flex; gap: 8px; margin-top: 12px; }
</style>
