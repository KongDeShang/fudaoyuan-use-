<template>
  <section class="cadre-setup">
    <h2>创建单班工作区</h2>
    <p>一个安装实例只绑定一个班级。班级数据只保存在这台设备上。</p>
    <el-form label-width="90px" class="cadre-setup__form" @submit.prevent>
      <el-form-item label="班级名称">
        <el-input v-model="name" placeholder="例如：机械2401班" maxlength="40" />
      </el-form-item>
      <el-form-item label="班级来源">
        <el-radio-group v-model="source">
          <el-radio value="real">真实班级</el-radio>
          <el-radio value="demo">演示班级</el-radio>
        </el-radio-group>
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

const emit = defineEmits(['created'])
const props = defineProps({ create: { type: Function, required: true } })

const name = ref('')
const source = ref('real')

function submit() {
  const result = props.create({ name: name.value, source: source.value })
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
</style>
