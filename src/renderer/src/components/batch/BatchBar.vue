/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="batch-bar">
    <div class="batch-bar__head">
      <span class="batch-bar__count">
        <template v-if="selectedCount">已选 <b>{{ selectedCount }}</b> 人</template>
        <template v-else><b>选择</b></template>
      </span>
      <span class="batch-bar__hint">{{ selectedCount ? '将为选中的学生各生成 1 条记录' : '从学生名单里选择，或先全选学生名单' }}</span>
      <div class="batch-bar__actions">
        <el-button size="small" :disabled="!allStudentIds.length" @click="selectAllStudents">全选学生名单</el-button>
        <el-button v-if="selectedCount" size="small" @click="clearSelection">清除选择</el-button>
      </div>
    </div>

    <div class="batch-bar__pick">
      <el-select
        v-model="selectedIds"
        filterable
        multiple
        collapse-tags
        collapse-tags-tooltip
        :max-collapse-tags="3"
        placeholder="选择学生（可多选）"
        aria-label="批量选择学生"
        size="small"
        style="width: 320px"
      >
        <el-option v-for="s in studentOptions" :key="s.id" :label="`${s.name} · ${s.class}${s.gender ? ' · ' + s.gender : ''}`" :value="s.id" />
      </el-select>
      <el-button type="primary" size="small" :disabled="!selectedCount" @click="openDialog">
        <el-icon><Collection /></el-icon> 批量设置
        <el-tag v-if="selectedCount" size="small" round style="margin-left:6px">{{ selectedCount }} 人</el-tag>
      </el-button>
    </div>

    <!-- 批量表单弹窗：所选学生共填一份字段，提交后回调页面 -->
    <el-dialog v-model="dialogVisible" :title="dialogTitle" width="520px" :close-on-click-modal="false">
      <el-form :model="form" label-width="90px" label-position="right">
        <el-form-item v-for="f in visibleFields" :key="f.key" :label="f.label">
          <el-select v-if="f.type === 'select'" v-model="form[f.key]" :multiple="f.multiple" filterable :allow-create="f.allowCreate" clearable style="width: 100%">
            <el-option v-for="o in optionsOf(f)" :key="o" :label="o" :value="o" />
          </el-select>
          <el-radio-group v-else-if="f.type === 'radio'" v-model="form[f.key]">
            <el-radio v-for="o in optionsOf(f)" :key="o" :value="o">{{ o }}</el-radio>
          </el-radio-group>
          <el-date-picker v-else-if="f.type === 'date'" v-model="form[f.key]" type="date" value-format="YYYY-MM-DD" style="width: 100%" />
          <el-input v-else-if="f.type === 'textarea'" v-model="form[f.key]" type="textarea" :rows="f.rows || 3" :placeholder="f.placeholder" />
          <el-switch v-else-if="f.type === 'switch'" v-model="form[f.key]" />
          <el-input v-else v-model="form[f.key]" :placeholder="f.placeholder" clearable />
        </el-form-item>
      </el-form>
      <template #footer>
        <div class="batch-bar__footer">
          <span class="batch-bar__footer-hint">将应用到 {{ selectedNames.length }} 名学生</span>
          <div>
            <el-button @click="dialogVisible = false">取消</el-button>
            <el-button type="primary" @click="submit">确定批量设置</el-button>
          </div>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
/**
 * P11 批量操作统一框架
 *
 * 通用「多选学生 → 统一填一份字段 → 批量提交」：
 *   · studentOptions：[{ id, name, class, gender }]
 *   · fields：复用与 EditorModal 一致的字段声明（input/select/radio/date/textarea/switch，
 *     `options` 既可以是数组也可以是 `(form) => [...]`）
 *   · 提交时 emit('submit', { names, values })，由页面自行生成 N 条记录 ——
 *     落地那一步统一走 utils/batchEntry.js 的 applyBatchEntry
 * 假期动向的批量设置弹窗保留原样（已验证）。谈话 / 家长联系 / 荣誉 / 竞赛获奖 /
 * 班团任职 / 党团发展 六个页面共用本组件（审查 C5 补齐了后四个）。
 */
import { ref, computed, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { batchOptionIds, batchSelectedNames } from '../../utils/batchSelection'

const props = defineProps({
  studentOptions: { type: Array, default: () => [] }, // [{ id, name, class, gender }]
  fields: { type: Array, default: () => [] },
  title: { type: String, default: '批量设置' }
})
const emit = defineEmits(['submit'])

const selectedIds = ref([])
const dialogVisible = ref(false)
const form = ref({})

const allStudentIds = computed(() => batchOptionIds(props.studentOptions))
const selectedNames = computed(() =>
  batchSelectedNames(props.studentOptions, selectedIds.value)
)
const selectedCount = computed(() => selectedNames.value.length)

/**
 * 下拉/单选的候选项：静态数组，或按当前表单值求值的函数 —— 与 EditorModal 的
 * `field.options` 同一份契约。有了它，栏目页可以直接把编辑弹窗那份字段声明
 * 拿来给批量用（去掉「学生」那一项），不必再抄一份只有一半选项的副本；
 * 而"两份字段声明必然漂移"正是这个项目反复吃过亏的地方。
 */
function optionsOf(f) {
  const raw = f.options
  return typeof raw === 'function' ? (raw(form.value) || []) : (raw || [])
}

/**
 * 要画出来的字段：`hidden` 同样与 EditorModal 一个意思（按当前表单值判定，
 * 例如成果的「级别」在「类型 = 论文」时不适用）。不认它的话，
 * 批量表单会比编辑弹窗多出几个本不该出现的格子。
 */
const visibleFields = computed(() =>
  props.fields.filter(f => !(typeof f.hidden === 'function' ? f.hidden(form.value) : f.hidden))
)

const dialogTitle = computed(() =>
  `${props.title}（${selectedNames.value.length} 人）`
)

// 打开时清空表单；**关闭时不清 selectedIds** —— 以前点一下遮罩（或取消）就把
// 已勾选的几十个学生一起清掉，用户得从头再选一遍。选中名单只在"提交成功后"清除。
watch(dialogVisible, (v) => {
  if (v) {
    form.value = {}
    for (const f of props.fields) {
      form.value[f.key] = f.type === 'switch' ? false : ''
    }
  }
})

function openDialog () {
  if (!selectedCount.value) return
  dialogVisible.value = true
}

function selectAllStudents() {
  selectedIds.value = allStudentIds.value
}

function clearSelection() {
  selectedIds.value = []
}

const isEmptyValue = (v) => v === '' || v == null || (Array.isArray(v) && !v.length)

async function submit () {
  const missing = props.fields.filter(f => f.required && isEmptyValue(form.value[f.key]))
  if (missing.length) {
    ElMessage.warning(`请先填写：${missing.map(f => f.label).join('、')}`)
    return
  }
  if (props.fields.every(f => isEmptyValue(form.value[f.key]))) {
    ElMessage.warning('请至少填写一项后再批量设置')
    return
  }
  const names = [...selectedNames.value]
  const ids = [...selectedIds.value]
  try {
    await ElMessageBox.confirm(
      `将为 ${names.length} 名学生各生成 1 条记录，确认继续？`,
      '批量设置',
      { confirmButtonText: '确认设置', cancelButtonText: '再想想', type: 'warning' }
    )
  } catch (_) {
    return // 用户取消，保留勾选与表单
  }
  const values = { ...form.value }
  emit('submit', { names, ids, values })
  dialogVisible.value = false
  selectedIds.value = [] // 提交成功才清空勾选
}
</script>

<style scoped>
.batch-bar {
  margin-bottom: 12px;
}

.batch-bar__head {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 8px 12px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm, 8px);
  background: var(--card-2, #fafafa);
}

.batch-bar__count {
  font-size: 13px;
  color: var(--text-1);
}

.batch-bar__count b {
  color: var(--accent-ink);
}

.batch-bar__hint {
  font-size: 12px;
  color: var(--text-mute);
}

.batch-bar__actions {
  margin-left: auto;
  display: flex;
  gap: 8px;
}

.batch-bar__pick {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
}

.batch-bar__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
}

.batch-bar__footer-hint {
  font-size: 12px;
  color: var(--text-3, #8a8a8a);
}
</style>
