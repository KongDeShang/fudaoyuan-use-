<template>
  <el-dialog
    :model-value="modelValue"
    :title="course?.id ? '编辑课程' : '新增课程'"
    width="640px"
    destroy-on-close
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <el-form label-position="top" class="course-form" @submit.prevent>
      <div class="course-form__grid">
        <el-form-item label="课程名称" required>
          <el-input v-model="form.name" placeholder="如：高等数学" />
        </el-form-item>
        <el-form-item label="课程代码">
          <el-input v-model="form.code" placeholder="可留空，如：MATH101" />
        </el-form-item>
        <el-form-item label="学期" required>
          <el-select v-model="form.term" filterable allow-create default-first-option placeholder="选择或输入学期">
            <el-option v-for="t in terms" :key="t" :label="t" :value="t" />
          </el-select>
        </el-form-item>
        <el-form-item label="学分" required>
          <el-input-number v-model="form.credit" :min="0.5" :max="50" :step="0.5" controls-position="right" />
        </el-form-item>
        <el-form-item label="考核方式" required>
          <el-select v-model="form.assessmentMethod" placeholder="选择考核方式">
            <el-option v-for="m in ASSESSMENT_METHODS" :key="m" :label="m" :value="m" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="form.assessmentMethod === '其他'" label="自定义考核方式" required>
          <el-input v-model="form.assessmentMethodCustom" placeholder="如：课程设计答辩" />
        </el-form-item>
        <el-form-item label="满分">
          <el-input-number v-model="form.fullScore" :min="1" :max="150" controls-position="right" />
        </el-form-item>
        <el-form-item label="成绩构成">
          <el-radio-group v-model="form.gradeMode">
            <el-radio-button value="total">总分制</el-radio-button>
            <el-radio-button value="components">平时 + 期末</el-radio-button>
          </el-radio-group>
        </el-form-item>
      </div>

      <el-form-item label="覆盖班级">
        <el-select v-model="form.classNames" multiple filterable allow-create default-first-option placeholder="选择或输入班级">
          <el-option v-for="c in classOptions" :key="c" :label="c" :value="c" />
        </el-select>
      </el-form-item>

      <div v-if="form.gradeMode === 'components'" class="course-form__weights">
        <el-form-item label="平时成绩占比">
          <el-input-number v-model="form.usualWeight" :min="0" :max="100" :step="5" controls-position="right" @change="syncFinalWeight" />
          <span>%</span>
        </el-form-item>
        <span class="course-form__plus">+</span>
        <el-form-item label="期末成绩占比">
          <el-input-number v-model="form.finalWeight" :min="0" :max="100" :step="5" controls-position="right" @change="syncUsualWeight" />
          <span>%</span>
        </el-form-item>
        <span class="course-form__sum" :class="{ 'is-bad': weightSum !== 100 }">合计 {{ weightSum }}%</span>
      </div>

      <el-form-item label="备注">
        <el-input v-model="form.notes" type="textarea" :rows="2" />
      </el-form-item>
    </el-form>

    <template #footer>
      <el-button @click="$emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" @click="submit">保存</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
defineOptions({ name: 'CourseEditorDialog' })
import { computed, reactive, watch } from 'vue'
import { ASSESSMENT_METHODS, complementWeight } from '../../utils/courseModel'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  course: { type: Object, default: null },
  classOptions: { type: Array, default: () => [] },
  terms: { type: Array, default: () => [] }
})
const emit = defineEmits(['update:modelValue', 'save'])

const form = reactive({})

function reset() {
  Object.assign(form, {
    id: '',
    name: '',
    code: '',
    term: '',
    credit: 3,
    assessmentMethod: '闭卷考试',
    assessmentMethodCustom: '',
    fullScore: 100,
    gradeMode: 'total',
    classNames: [],
    usualWeight: '',
    finalWeight: '',
    notes: '',
    ...(props.course || {})
  })
}
watch(() => props.modelValue, open => { if (open) reset() }, { immediate: true })
watch(() => props.course, () => { if (props.modelValue) reset() })

const weightSum = computed(() => Number(form.usualWeight || 0) + Number(form.finalWeight || 0))
function syncFinalWeight(value) {
  const next = complementWeight(value)
  if (next !== '') form.finalWeight = next
}
function syncUsualWeight(value) {
  const next = complementWeight(value)
  if (next !== '') form.usualWeight = next
}
function submit() {
  emit('save', { ...form, classNames: [...(form.classNames || [])] })
}
</script>

<style scoped>
.course-form__grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0 16px; }
.course-form__weights { display: flex; align-items: flex-end; gap: 10px; margin-bottom: 18px; }
.course-form__weights :deep(.el-form-item) { margin-bottom: 0; }
.course-form__plus { padding-bottom: 30px; color: var(--text-3); }
.course-form__sum { padding-bottom: 30px; font-size: 12px; color: var(--text-3); }
.course-form__sum.is-bad { color: var(--danger-ink); }
@media (max-width: 700px) {
  .course-form__grid { grid-template-columns: 1fr; }
  .course-form__weights { flex-wrap: wrap; }
}
</style>
