/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="review-round-page">
    <div class="rr-page-head">
      <el-button link @click="goBack">
        <el-icon><ArrowLeft /></el-icon> 返回评议
      </el-button>
      <h2 class="rr-page-title">{{ pageTitle }}</h2>
    </div>
    <ReviewRoundsDrawer
      embedded
      :module="moduleName"
      :class-name="className"
      :term="term"
      :initial-round-id="roundId"
    />
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/appStore'
import ReviewRoundsDrawer from '../components/review/ReviewRoundsDrawer.vue'
import { ArrowLeft } from '@element-plus/icons-vue'

// P-4：评议批次全页（从评议时间线点入；honor/finance 也复用同一路由）。
const props = defineProps({
  module: { type: String, default: 'honor' },
  id: { type: String, default: '' }
})
const store = useAppStore()
const router = useRouter()

const moduleName = computed(() => (props.module === 'finance' ? 'finance' : 'honor'))
const roundId = computed(() => String(props.id || ''))
const round = computed(() => (store.reviewRounds || []).find(r => r && r.id === roundId.value) || null)
const className = computed(() => String(round.value?.className || ''))
const term = computed(() => String(round.value?.term || ''))
const pageTitle = computed(() => {
  if (round.value) return round.value.title || '评议批次'
  return moduleName.value === 'honor' ? '评优评议批次' : '资助评议批次'
})

function goBack() {
  if (window.history.length > 1) router.back()
  else router.push('/reviews')
}
</script>

<style scoped>
.review-round-page { max-width: var(--content-max-wide); margin: 0 auto; }
.rr-page-head { display: flex; align-items: center; gap: 12px; margin-bottom: 10px; }
.rr-page-title { margin: 0; font-size: 18px; color: var(--text-1); }
</style>
