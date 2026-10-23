<template>
  <el-card id="sec-reset" shadow="never" class="settings-card reset-card">
    <template #header>
      <div class="card-head">
        <span class="card-title">恢复出厂设置</span>
        <span class="card-badge">危险操作</span>
      </div>
    </template>

    <div class="reset-copy">
      <p>清除本机的学生、业务记录、设置、模型、备份、附件、日志与界面锁，恢复到初始工作台。</p>
      <ul>
        <li>会保留：安装程序、已激活授权与设备授权状态、软件更新通道。</li>
        <li>不会删除：用户自行选择并保存在应用目录之外的文件。</li>
        <li>执行前会展示真实影响预览，并要求再次确认。</li>
      </ul>
    </div>

    <div class="reset-action">
      <el-button type="danger" @click="factoryReset">恢复出厂设置</el-button>
    </div>
  </el-card>
</template>

<script setup>
import { toRefs } from 'vue'

const props = defineProps({ ctx: { type: Object, required: true } })
const { factoryReset } = toRefs(props.ctx)
</script>

<style scoped>
.settings-card {
  border: 1px solid var(--danger-line);
  border-radius: var(--r-lg);
  overflow: hidden;
}
.settings-card :deep(.el-card__header) {
  padding: 14px 18px;
  border-bottom: 1px solid var(--danger-line);
  background: var(--danger-soft);
}
.settings-card :deep(.el-card__body) { padding: 18px; }
.card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.card-title { color: var(--danger-ink); font-weight: 650; }
.card-badge {
  padding: 2px 9px;
  border-radius: var(--r-pill);
  background: var(--danger-soft);
  color: var(--danger-ink);
  font-size: 11.5px;
}
.reset-copy { max-width: 760px; color: var(--text-2); font-size: 13px; line-height: 1.7; }
.reset-copy p { margin: 0 0 8px; }
.reset-copy ul { margin: 0; padding-left: 18px; color: var(--text-3); }
.reset-action { margin-top: 18px; }
</style>
