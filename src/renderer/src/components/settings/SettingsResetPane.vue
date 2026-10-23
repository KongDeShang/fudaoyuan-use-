<template>
  <el-card id="sec-reset" shadow="never" class="reset-card">
    <div class="reset-hero">
      <span class="reset-hero__icon"><el-icon><WarningFilled /></el-icon></span>
      <div>
        <h2>恢复到初始工作台</h2>
        <p>清除本机的学生、记录、设置、模型、备份、附件、日志和界面锁。授权与试用记录会保留。</p>
      </div>
    </div>

    <div class="reset-preview">
      <section class="reset-preview__section is-delete">
        <h3>将删除</h3>
        <ul>
          <li>学生与全部业务记录 <b>{{ studentCount }} 人 · {{ recordCount }} 条记录</b></li>
          <li>设置、界面偏好、AI 会话与草稿</li>
          <li>本机模型 <b>{{ statText('models') }}</b>、自动备份 <b>{{ statText('backups') }}</b></li>
          <li>附件、照片、资料原件 <b>{{ statText('attachments') }}</b></li>
          <li>日志、诊断、缓存与界面锁</li>
        </ul>
      </section>

      <section class="reset-preview__section is-keep">
        <h3>将保留</h3>
        <ul>
          <li>已激活授权与设备绑定</li>
          <li>试用台账，避免通过重置重复试用</li>
          <li>软件更新源配置</li>
          <li>程序和外部备份目录中的用户文件</li>
        </ul>
      </section>
    </div>

    <div class="reset-warning">
      点击后还会要求输入「删除全部」，并可在确认前先导出一份备份。此操作不可撤销。
    </div>

    <div class="reset-actions">
      <el-button @click="exportData">先备份</el-button>
      <el-button type="danger" @click="factoryReset">恢复出厂设置</el-button>
    </div>
  </el-card>
</template>

<script setup>
import { computed, onMounted, ref, toRefs } from 'vue'
import { factoryResetInfo } from '../../utils/ebridge'

const props = defineProps({ ctx: { type: Object, required: true } })
const { factoryReset, exportData, store, dataStats } = toRefs(props.ctx)
const info = ref(null)

onMounted(async () => {
  try {
    info.value = await factoryResetInfo()
  } catch (_) {
    info.value = null
  }
})

const studentCount = computed(() => Array.isArray(store.value?.students) ? store.value.students.length : 0)
const recordCount = computed(() =>
  Object.entries(dataStats.value || {}).reduce((sum, [label, value]) => {
    if (label === '学生档案') return sum
    return sum + (Number(value) || 0)
  }, 0)
)

function statText(key) {
  const value = info.value?.stats?.[key]
  return Number.isFinite(value) ? `${value} 个` : '无法统计'
}
</script>

<style scoped>
.reset-card {
  border: 1px solid var(--danger-line);
  border-radius: var(--r-lg);
  overflow: hidden;
}
.reset-card :deep(.el-card__body) { padding: 24px; }
.reset-hero {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding-bottom: 20px;
  border-bottom: 1px solid var(--danger-line);
}
.reset-hero__icon {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  flex: none;
  border-radius: var(--r-md);
  background: var(--danger-soft);
  color: var(--danger-ink);
  font-size: 20px;
}
.reset-hero h2 {
  margin: 0;
  color: var(--danger-ink);
  font-size: var(--fs-h2);
  font-weight: var(--weight-sb);
}
.reset-hero p {
  max-width: 760px;
  margin: 6px 0 0;
  color: var(--text-3);
  font-size: var(--fs-sm);
  line-height: 1.65;
}
.reset-preview {
  display: grid;
  grid-template-columns: 1.15fr .85fr;
  gap: 18px;
  padding: 20px 0;
}
.reset-preview__section {
  padding: 16px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-md);
}
.reset-preview__section.is-delete { background: var(--danger-soft); }
.reset-preview__section.is-keep { background: var(--ok-soft); }
.reset-preview__section h3 {
  margin: 0 0 10px;
  color: var(--text-1);
  font-size: var(--fs-xs);
  font-weight: var(--weight-sb);
}
.reset-preview__section ul {
  display: grid;
  gap: 8px;
  margin: 0;
  padding-left: 18px;
  color: var(--text-2);
  font-size: var(--fs-xs);
  line-height: 1.55;
}
.reset-preview__section b {
  margin-left: 4px;
  color: var(--text-3);
  font-weight: var(--weight-md);
  font-variant-numeric: tabular-nums;
}
.reset-warning {
  padding: 11px 14px;
  border-left: 3px solid var(--warn);
  border-radius: var(--r-xs);
  background: var(--warn-soft);
  color: var(--warn-ink);
  font-size: var(--fs-xs);
  line-height: 1.6;
}
.reset-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 20px;
}
@media (max-width: 800px) {
  .reset-preview { grid-template-columns: 1fr; }
}
</style>
