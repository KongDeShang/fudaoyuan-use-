<!-- 通用记录详情抽屉：按 collection 渲染字段与材料区，业务页点行打开 -->
<template>
  <el-drawer
    :model-value="modelValue"
    :title="title"
    size="min(720px, 94vw)"
    append-to-body
    class="record-detail"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div v-if="record" class="rd">
      <div class="rd__head">
        <div class="rd__title">
          <StatusBadge v-if="badge" :label="badge" :variant="badgeVariant" />
          <span class="rd__name">{{ headline }}</span>
        </div>
        <div v-if="studentName" class="rd__meta">{{ studentName }}<span v-if="recordClass"> · {{ recordClass }}</span></div>
        <!-- C-12：谁最后改的、什么时候改的（同步来的显示原作者，不显示成「本机」）。 -->
        <div v-if="lastChange" class="rd__meta rd__meta--muted">
          最后修改：{{ lastChange.actor }}<span v-if="lastChange.originNote"> · {{ lastChange.originNote }}</span>
          <time v-if="lastChange.atText"> · {{ lastChange.atText }}</time>
        </div>
      </div>

      <div class="rd__fields">
        <div v-for="f in fields" :key="f.key" class="rd__row">
          <span class="rd__k">{{ f.label }}</span>
          <span class="rd__v">
            <SensitiveText
              :value="textOf(f.key, record)"
              :field="String(f.key || '')"
              :label="String(f.label || '')"
              :module="f.module || collection"
              :sensitive="!!f.sensitive"
            />
          </span>
        </div>
      </div>

      <div v-if="roundText" class="rd__review">
        <span class="rd__k">所属评议</span>
        <span class="rd__v">{{ roundText }}</span>
        <el-button v-if="canJump" link size="small" @click="$emit('open-review')">查看评议</el-button>
      </div>

      <div class="rd__section">
        <div class="rd__section-title">材料</div>
        <AttachmentPanel :owner-type="resolvedOwner" :owner-id="recordId" :readonly="!canEdit" compact />
      </div>

      <div class="rd__footer">
        <el-button v-if="studentName" link size="small" @click="$emit('open-timeline')">查看学生时间线</el-button>
        <span class="rd__spacer" />
        <template v-if="canEdit">
          <el-button link size="small" @click="$emit('edit')">编辑</el-button>
          <el-button v-if="deletable" link size="small" type="danger" @click="$emit('delete')">删除</el-button>
        </template>
      </div>
    </div>
    <el-empty v-else description="记录不存在或已被删除" />
  </el-drawer>
</template>

<script setup>
import AttachmentPanel from '../attachments/AttachmentPanel.vue'
import SensitiveText from '../common/SensitiveText.vue'
import { useAppStore } from '../../stores/appStore'
import { computed } from 'vue'
import { formatBeijingShort } from '@shared/beijingTime.mjs'
import { canWriteRecords } from '../../features/accessControl'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  collection: { type: String, required: true },
  recordId: { type: String, default: '' },
  record: { type: Object, default: null },
  title: { type: String, default: '记录详情' },
  fields: { type: Array, default: () => [] },       // [{ key, label }]
  headline: { type: String, default: '' },
  studentName: { type: String, default: '' },
  recordClass: { type: String, default: '' },
  badge: { type: String, default: '' },
  badgeVariant: { type: String, default: 'info' },
  roundText: { type: String, default: '' },
  canJump: { type: Boolean, default: false },
  deletable: { type: Boolean, default: true },
  ownerType: { type: String, default: '' },
  /** 只读模式（普通学生浏览）：隐藏编辑、删除与材料增删入口 */
  readonly: { type: Boolean, default: false }
})

const emit = defineEmits(['update:modelValue', 'open-review', 'open-timeline', 'edit', 'delete'])

const resolvedOwner = props.ownerType || props.collection
// 浏览身份（学号进入）整站只读；辅导员 / 班干部按矩阵可写
const canEdit = computed(() => !props.readonly && canWriteRecords({ collection: props.collection }))

// C-12：最后修改人与时间（同步来的改动优先显示原作者 originActor）。
const store = useAppStore()
const lastChange = computed(() => {
  const log = store.mutations && typeof store.mutations.changeLog === 'function'
    ? store.mutations.changeLog()
    : []
  const hit = log.find((/** @type {any} */ c) =>
    c && String(c.collection) === props.collection && String(c.recordId) === props.recordId)
  if (!hit) return null
  const actor = String(hit.originActor || hit.actor || '未记录')
  const at = String(hit.timestamp || '')
  return {
    actor,
    originNote: hit.originDeviceId ? '由对方修改' : '',
    atText: formatBeijingShort(at)
  }
})

function textOf(key, rec) {
  const v = rec?.[key]
  if (v == null || v === '') return '—'
  if (typeof v === 'boolean') return v ? '是' : '否'
  return String(v)
}
</script>

<style scoped>
.rd { display: flex; flex-direction: column; gap: 16px; }
.rd__head { padding-bottom: 10px; border-bottom: 1px solid var(--line); }
.rd__title { display: flex; align-items: center; gap: 8px; }
.rd__name { font-size: 15px; font-weight: 700; color: var(--text-1); }
.rd__meta { margin-top: 4px; font-size: 12px; color: var(--text-3); }
.rd__fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 16px; }
.rd__row { display: flex; flex-direction: column; gap: 2px; }
.rd__k { font-size: 11px; color: var(--text-3); }
.rd__v { font-size: 13px; color: var(--text-1); word-break: break-all; }
.rd__review { display: flex; align-items: center; gap: 8px; padding: 8px 10px; background: var(--accent-soft, rgba(31,79,122,.09)); border-radius: var(--r-sm, 8px); }
.rd__section { padding-top: 4px; }
.rd__section-title { font-size: 12px; color: var(--text-3); margin-bottom: 6px; }
.rd__footer { display: flex; align-items: center; padding-top: 10px; border-top: 1px solid var(--line); }
.rd__spacer { flex: 1; }
@media (max-width: 640px) { .rd__fields { grid-template-columns: 1fr; } }
</style>
