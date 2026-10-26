<template>
  <section class="cadre-setup">
    <h2>创建单班工作区</h2>
    <p>一个安装实例只绑定一个班级。班级数据只保存在这台设备上。</p>
    <el-form label-width="90px" class="cadre-setup__form" @submit.prevent>
      <el-form-item label="班级名称">
        <el-input v-model="name" placeholder="例如：机械2401班" maxlength="40" />
      </el-form-item>
      <el-form-item label="你的姓名">
        <el-input v-model="selfName" placeholder="例如：张三" maxlength="20" />
      </el-form-item>
      <el-form-item label="学号">
        <el-input v-model="studentNo" placeholder="例如：2024001" maxlength="20" />
      </el-form-item>
      <el-form-item label="班级职务">
        <el-select v-model="position" placeholder="选择职务" style="width: 100%">
          <el-option v-for="p in CADRE_POSITIONS" :key="p" :label="p" :value="p" />
        </el-select>
      </el-form-item>
      <el-form-item label="班级来源">
        <el-radio-group v-model="source">
          <el-radio value="real">真实班级</el-radio>
          <el-radio value="demo">演示班级</el-radio>
        </el-radio-group>
      </el-form-item>
      <el-form-item label="班长主节点">
        <el-switch v-model="isMonitor" active-text="本机是班长" />
        <span class="cadre-setup__monitor-hint">班长是班内同步的权威节点，冲突以班长为准；一个班只应有一台班长节点。</span>
      </el-form-item>
      <el-form-item>
        <el-button type="primary" :disabled="!name.trim()" @click="submit">创建工作区</el-button>
        <el-button @click="joinPlaceholder">加入已有班级</el-button>
      </el-form-item>
    </el-form>
    <el-alert
      v-if="source === 'demo'"
      title="演示班级不能导出正式交接包"
      type="warning"
      :closable="false"
      show-icon
    />
  </section>
</template>

<script setup>
import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import { CADRE_POSITIONS } from '../../utils/constants/status'

const emit = defineEmits(['created'])
const props = defineProps({ create: { type: Function, required: true } })

const name = ref('')
const selfName = ref('')
const studentNo = ref('')
const position = ref('')
const isMonitor = ref(false)
const source = ref('real')

function submit() {
  const result = props.create({
    name: name.value,
    source: source.value,
    isMonitor: isMonitor.value,
    profile: { name: selfName.value, studentNo: studentNo.value, position: position.value }
  })
  if (!result.ok) {
    ElMessage.warning(result.reason)
    return
  }
  ElMessage.success('班级工作区已创建')
  emit('created', result.workspace)
}

function joinPlaceholder() {
  ElMessage.info('“加入已有班级”需要后续成员设备认证；本批只支持本机创建单班工作区。')
}
</script>

<style scoped>
.cadre-setup {
  padding: 24px;
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--card);
}
.cadre-setup h2 { margin: 0 0 8px; font-size: 19px; }
.cadre-setup p { margin: 0 0 18px; color: var(--text-3); font-size: var(--fs-sm); }
.cadre-setup__form { max-width: 480px; }
.cadre-setup__monitor-hint { margin-left: 10px; color: var(--text-3); font-size: var(--fs-xs); }
</style>
