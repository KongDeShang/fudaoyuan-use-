<template>
  <div class="batch-bar">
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
      <el-button type="primary" size="small" :disabled="!selectedIds.length" @click="openDialog">
        <el-icon><Collection /></el-icon> 批量设置
        <el-tag v-if="selectedIds.length" size="small" round style="margin-left:6px">{{ selectedIds.length }} 人</el-tag>
      </el-button>
    </div>

    <!-- 批量表单弹窗：所选学生共填一份字段，提交后回调页面 -->
    <el-dialog v-model="dialogVisible" :title="dialogTitle" width="520px" :close-on-click-modal="false">
      <el-form :model="form" label-width="90px" label-position="right">
        <el-form-item v-for="f in fields" :key="f.key" :label="f.label">
          <el-select v-if="f.type === 'select'" v-model="form[f.key]" :multiple="f.multiple" filterable :allow-create="f.allowCreate" clearable style="width: 100%">
            <el-option v-for="o in f.options || []" :key="o" :label="o" :value="o" />
          </el-select>
          <el-radio-group v-else-if="f.type === 'radio'" v-model="form[f.key]">
            <el-radio v-for="o in f.options || []" :key="o" :value="o">{{ o }}</el-radio>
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
 *   · fields：复用与 EditorModal 一致的字段声明（input/select/radio/date/textarea/switch）
 *   · 提交时 emit('submit', { names, values })，由页面自行生成 N 条记录
 * 假期动向的批量设置弹窗保留原样（已验证），本组件供谈话 / 家长联系等页面复用。
 */
import { ref, computed, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'

const props = defineProps({
  studentOptions: { type: Array, default: () => [] }, // [{ id, name, class, gender }]
  fields: { type: Array, default: () => [] },
  title: { type: String, default: '批量设置' }
})
const emit = defineEmits(['submit'])

const selectedIds = ref([])
const dialogVisible = ref(false)
const form = ref({})

const selectedNames = computed(() =>
  props.studentOptions.filter(s => selectedIds.value.includes(s.id)).map(s => s.name)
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
  if (!selectedIds.value.length) return
  dialogVisible.value = true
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
  emit('submit', { names, values })
  dialogVisible.value = false
  selectedIds.value = [] // 提交成功才清空勾选
}
</script>

<style scoped>
.batch-bar {
  margin-bottom: 12px;
}

.batch-bar__pick {
  display: flex;
  align-items: center;
  gap: 8px;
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
