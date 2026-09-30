<template>
  <el-dialog
    v-model="visible"
    :title="title"
    :width="width"
    :close-on-click-modal="false"
    destroy-on-close
    @close="onClose"
  >
    <el-form
      ref="formRef"
      :model="formData"
      :rules="computedRules"
      :label-width="labelWidth"
      label-position="right"
    >
      <el-form-item
        v-for="field in fields"
        :key="field.key"
        :label="field.label"
        :prop="field.key"
      >
        <!-- 输入框 -->
        <el-input
          v-if="field.type === 'input' || !field.type"
          v-model="formData[field.key]"
          :placeholder="field.placeholder"
          :maxlength="field.maxlength"
          show-word-limit
        />

        <!-- 文本域 -->
        <el-input
          v-else-if="field.type === 'textarea'"
          v-model="formData[field.key]"
          type="textarea"
          :rows="field.rows || 3"
          :placeholder="field.placeholder"
          :maxlength="field.maxlength"
          show-word-limit
        />

        <!-- 下拉选择 -->
        <el-select
          v-else-if="field.type === 'select'"
          v-model="formData[field.key]"
          :placeholder="field.placeholder"
          clearable
          style="width: 100%"
        >
          <el-option
            v-for="opt in field.options"
            :key="opt.value || opt"
            :label="opt.label || opt"
            :value="opt.value || opt"
          />
        </el-select>

        <!-- 日期 -->
        <el-date-picker
          v-else-if="field.type === 'date'"
          v-model="formData[field.key]"
          type="date"
          :placeholder="field.placeholder || '选择日期'"
          value-format="YYYY-MM-DD"
          style="width: 100%"
        />

        <!-- 日期范围 -->
        <el-date-picker
          v-else-if="field.type === 'daterange'"
          v-model="formData[field.key]"
          type="daterange"
          range-separator="至"
          start-placeholder="开始日期"
          end-placeholder="结束日期"
          value-format="YYYY-MM-DD"
          style="width: 100%"
        />

        <!-- 数字 -->
        <el-input-number
          v-else-if="field.type === 'number'"
          v-model="formData[field.key]"
          :min="field.min"
          :max="field.max"
          :step="field.step || 1"
          style="width: 100%"
        />

        <!-- 开关 -->
        <el-switch
          v-else-if="field.type === 'switch'"
          v-model="formData[field.key]"
        />
      </el-form-item>
    </el-form>

    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="saving" @click="onSubmit">
        {{ submitText }}
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref, reactive, computed, watch } from 'vue'

const props = defineProps({
  title: { type: String, default: '编辑' },
  width: { type: String, default: '560px' },
  labelWidth: { type: String, default: '100px' },
  fields: { type: Array, required: true },
  modelValue: { type: Object, default: () => ({}) },
  rules: { type: Object, default: () => ({}) },
  submitText: { type: String, default: '保存' }
})

const emit = defineEmits(['update:modelValue', 'submit', 'close'])

const visible = ref(false)
const saving = ref(false)
const formRef = ref(null)
const formData = reactive({})

// 从 fields.required 自动生成验证规则，与外部 rules 合并
const computedRules = computed(() => {
  const auto = {}
  for (const f of props.fields) {
    if (f.required) {
      auto[f.key] = [{ required: true, message: `请填写${f.label}`, trigger: f.type === 'select' ? 'change' : 'blur' }]
    }
  }
  return { ...auto, ...props.rules }
})

// 同步外部值
watch(() => props.modelValue, (val) => {
  Object.assign(formData, val || {})
}, { immediate: true, deep: true })

function open(data) {
  if (data) Object.assign(formData, data)
  visible.value = true
}

function close() {
  visible.value = false
}

async function onSubmit() {
  if (!formRef.value) return
  try {
    await formRef.value.validate()
    saving.value = true
    emit('submit', { ...formData })
    visible.value = false
  } catch (_) {
    // 校验失败
  } finally {
    saving.value = false
  }
}

function onClose() {
  emit('close')
}

defineExpose({ open, close })
</script>