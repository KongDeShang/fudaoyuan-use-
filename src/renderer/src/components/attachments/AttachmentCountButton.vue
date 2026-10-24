<template>
  <el-button
    v-if="count || !hideWhenEmpty"
    class="att-count-btn"
    link
    size="small"
    :class="{ 'is-missing': missing.length, 'is-empty': !count }"
    :title="missing.length ? `材料 ${count} 个，仍缺：${missing.map(m => m.label).join('、')}` : `材料 ${count} 个`"
    :aria-label="missing.length ? `材料 ${count} 个，仍缺 ${missing.map(m => m.label).join('、')}` : `材料 ${count} 个`"
    @click.stop="$emit('open')"
  >
    <el-icon><Paperclip /></el-icon>
    <span>{{ count ? `材料 ${count}` : '材料' }}</span>
    <span v-if="missing.length" class="att-count-btn__dot" aria-hidden="true"></span>
  </el-button>
</template>

<script setup>
import { computed } from 'vue'
import { Paperclip } from '@element-plus/icons-vue'
import { useAppStore } from '../../stores/appStore'
import { missingCategories } from '../../utils/attachments/policy'

const props = defineProps({
  ownerType: { type: String, required: true },
  ownerId: { type: String, required: true },
  hideWhenEmpty: { type: Boolean, default: false }
})
defineEmits(['open'])
const store = useAppStore()
const items = computed(() => (Array.isArray(store.attachments) ? store.attachments : [])
  .filter(a => a && a.ownerType === props.ownerType && a.ownerId === props.ownerId && !a.deletedAt))
const count = computed(() => items.value.length)
const missing = computed(() => missingCategories(props.ownerType, items.value))
</script>

<style scoped>
.att-count-btn { gap: 3px; }
.att-count-btn.is-missing { color: var(--warn); }
.att-count-btn.is-empty { color: var(--text-3); }
.att-count-btn__dot {
  width: 5px; height: 5px; border-radius: 50%;
  background: currentColor; display: inline-block;
}
</style>
