<template>
  <el-popover
    v-if="tierStore.trial"
    placement="bottom-end"
    :width="300"
    trigger="click"
    popper-class="trial-popover"
  >
    <template #reference>
      <el-button link class="trial-badge" :aria-label="`试用中，剩余 ${tierStore.trialDaysLeft} 天`" title="试用状态">
        <span class="trial-badge__dot" aria-hidden="true"></span>
        <span>试用中 · 剩 {{ tierStore.trialDaysLeft }} 天</span>
      </el-button>
    </template>
    <div class="trial-popover__body">
      <div class="trial-popover__title">30 天标准版全功能试用</div>
      <div class="trial-popover__meta">
        <div>开始：{{ fmtDate(tierStore.trialInfo?.startAt) }}</div>
        <div>结束：{{ fmtDate(tierStore.trialInfo?.endAt) }}</div>
        <div class="trial-popover__tip">试用期录入的数据永久保留；到期后功能回落基础版，数据不丢。</div>
      </div>
      <div class="trial-popover__actions">
        <el-button size="small" type="primary" @click="goUpgrade">输入激活码转正</el-button>
        <el-button size="small" @click="confirmEndTrial">提前结束试用</el-button>
      </div>
    </div>
  </el-popover>
</template>

<script setup>
import { ElMessage, ElMessageBox } from 'element-plus'
import { useRouter } from 'vue-router'
import { useTierStore } from '../../features/tierStore'

const tierStore = useTierStore()
const router = useRouter()

function fmtDate(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 跳设置页授权区输入激活码 */
function goUpgrade() {
  router.push({ path: '/settings', query: { tab: 'sys' } })
}

function confirmEndTrial() {
  ElMessageBox.confirm(
    '结束试用后立即回落到基础版（数据全部保留，仍可随时输入激活码转正）。确认结束？',
    '提前结束试用',
    { confirmButtonText: '结束试用', cancelButtonText: '继续试用', type: 'warning' }
  ).then(() => {
    tierStore.endTrial()
    ElMessage.info('已结束试用，当前为基础版')
  }).catch(() => { /* 用户取消 */ })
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
