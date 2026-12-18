/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
<!-- CollabConflictLedger：有出入的记录台账（R2-1 / B-3 拆出）。
     纯展示：每条冲突给双方值，主节点选保留本机/对方/手动合并——处理经事件回抛。 -->
<script setup>
import { WarningFilled } from '@element-plus/icons-vue'

defineProps({
  conflicts: { type: Array, default: () => [] },
  collectionLabel: { type: Function, default: () => String },
  valueText: { type: Function, default: () => String }
})
const emit = defineEmits(['resolve'])
function onResolve(conflict, mode) { emit('resolve', conflict, mode) }
/** M-3：冲突按字段数组展示，不再依赖拼接出来的伪字段名。 */
function conflictFields(conflict) {
  return Array.isArray(conflict && conflict.fields) ? conflict.fields : []
}
function fieldLabel(conflict) {
  const fields = conflictFields(conflict)
  return fields.length ? fields.join('、') : ''
}
</script>

<template>
  <section v-if="conflicts.length" class="collab__attention">
    <header class="collab__section-head">
      <div>
        <span class="collab__section-kicker">需要处理</span>
        <h3>两台设备改了同一条 <span>{{ conflicts.length }}</span></h3>
        <p>请选一个要保留的版本；处理结果会留痕，之后可以继续同步。</p>
      </div>
      <el-icon class="collab__attention-icon"><WarningFilled /></el-icon>
    </header>
    <div v-for="conflict in conflicts" :key="conflict.id" class="collab__conflict">
      <div class="collab__conflict-head">
        <span class="collab__row-name">{{ collectionLabel(conflict.collection) }} · {{ conflict.recordId }}</span>
        <el-tag size="small" effect="plain" type="warning">
          {{ conflict.kind === 'delete' ? '对方删除了这条' : (fieldLabel(conflict) || '整条记录') }}
        </el-tag>
      </div>
      <div class="collab__conflict-vals">
        <span class="collab__conflict-side"><small>本机</small><b>{{ valueText(conflict.local, conflict.field) }}</b></span>
        <span class="collab__conflict-side">
          <small>对方</small>
          <b>{{ conflict.kind === 'delete' ? '已删除这条记录' : valueText(conflict.remote, conflict.field) }}</b>
        </span>
      </div>
      <div v-if="conflictFields(conflict).length > 1" class="collab__conflict-fields">
        <span v-for="field in conflictFields(conflict)" :key="field">
          {{ field }}：{{ valueText(conflict.remote, field) }}
        </span>
      </div>
      <div class="collab__conflict-actions">
        <el-button size="small" type="primary" plain @click="onResolve(conflict, 'local')">保留本机</el-button>
        <el-button size="small" type="primary" plain @click="onResolve(conflict, 'remote')">
          {{ conflict.kind === 'delete' ? '接受删除' : '保留对方' }}
        </el-button>
        <el-button size="small" @click="onResolve(conflict, 'merge')">手动合并</el-button>
      </div>
    </div>
    <p class="collab__manual-hint">
      保留对方只会改这条记录里真正撞车的那几个字段，不会覆盖其他字段；删除冲突选「接受删除」才会真的删除。
      手动合并请先在对应页面改好，再回来点「手动合并」记录处理。
    </p>
  </section>
</template>

<style scoped>
.collab__attention {
  padding: 20px 22px;
  border: 1px solid var(--warn-line);
  border-radius: var(--r-lg);
  background: color-mix(in srgb, var(--warn-soft) 44%, var(--card));
}
.collab__section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}
.collab__section-head h3 span {
  display: inline-grid;
  min-width: 22px;
  height: 22px;
  margin-left: 4px;
  place-items: center;
  border-radius: var(--r-pill);
  color: var(--warn-ink);
  background: var(--warn-soft);
  font-size: var(--fs-2xs);
}
.collab__attention-icon {
  color: var(--warn-ink);
  font-size: 24px;
}
.collab__conflict {
  margin-top: 14px;
  padding: 14px;
  border: 1px solid color-mix(in srgb, var(--warn-line) 64%, transparent);
  border-radius: var(--r-md);
  background: color-mix(in srgb, var(--card) 82%, transparent);
}
.collab__conflict + .collab__conflict { margin-top: 10px; }
.collab__conflict-head { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }
.collab__row-name { color: var(--text-1); font-size: var(--fs-sm); font-weight: 650; }
.collab__conflict-vals { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.collab__conflict-side { display: flex; min-width: 0; flex-direction: column; gap: 3px; padding: 10px 12px; border-radius: var(--r-sm); background: var(--card-2); }
.collab__conflict-side small { color: var(--text-3); font-size: var(--fs-2xs); }
.collab__conflict-side b { overflow-wrap: anywhere; color: var(--text-1); }
.collab__conflict-actions { margin-top: 10px; }
.collab__conflict-fields { display: flex; flex-wrap: wrap; gap: 6px 14px; margin-top: 8px; color: var(--text-2); font-size: var(--fs-xs); }
.collab__conflict-fields span { overflow-wrap: anywhere; }
.collab__manual-hint { margin: 10px 0 0; color: var(--text-3); font-size: var(--fs-xs); }
</style>
