<!-- ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== -->

<template>
  <div v-if="visibleNotice" class="license-notice">
    <el-alert
      :type="visibleNotice.type"
      :title="visibleNotice.title"
      show-icon
      closable
      @close="dismiss"
    >
      {{ visibleNotice.message }}
      <el-button link type="primary" class="license-notice__action" @click="goSettings">
        {{ visibleNotice.action }}
      </el-button>
    </el-alert>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useTierStore } from '../../features/tierStore'
import { today } from '../../utils/nowTick'
import { buildLicenseNotice } from '../../utils/licenseNotice'

const DISMISS_KEY = 'edu-workbench:license-notice-dismissed'

const tierStore = useTierStore()
const router = useRouter()
const dismissed = ref(readDismissed())

function readDismissed() {
  try { return localStorage.getItem(DISMISS_KEY) || '' } catch (_) { return '' }
}

const notice = computed(() => buildLicenseNotice({
  today: today.value,
  activated: tierStore.activated,
  exp: tierStore.licenseInfo?.exp || '',
  licenseDaysLeft: tierStore.licenseDaysLeft,
  trial: tierStore.trial,
  trialDaysLeft: tierStore.trialDaysLeft,
  trialEndAt: tierStore.trialInfo?.endAt || ''
}))

const visibleNotice = computed(() => notice.value && dismissed.value !== notice.value.key ? notice.value : null)

function dismiss() {
  if (!notice.value) return
  dismissed.value = notice.value.key
  try { localStorage.setItem(DISMISS_KEY, dismissed.value) } catch (_) { /* 隐私模式：本次会话仍已关闭 */ }
}

function goSettings() {
  router.push({ path: '/settings', query: { tab: 'support', section: 'sec-license' } })
}
</script>

<style scoped>
.license-notice {
  margin-bottom: 10px;
}
.license-notice :deep(.el-alert__content) {
  display: block;
  line-height: 1.65;
}
.license-notice__action {
  margin-left: 8px;
  vertical-align: baseline;
}
</style>
