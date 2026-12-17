<template>
  <section class="cadre-setup" aria-labelledby="cadre-setup-title">
    <div class="cadre-setup__ambient" aria-hidden="true"></div>

    <header class="cadre-setup__header">
      <div class="cadre-setup__heading">
        <div class="cadre-setup__eyebrow">
          <span class="cadre-setup__eyebrow-dot"></span>
          班干部工作平台 · 单班工作区
        </div>
        <h2 id="cadre-setup-title">创建单班工作区</h2>
        <p>填写班级与本机身份即可开始。这台设备将始终在这个班级内工作。</p>
        <p class="cadre-setup__join-hint">
          第二台及之后的电脑不要在这里新建：创建后进入「班内协作 → 加入班级」，输入主节点地址和 6 位加入码，
          系统会把本机班级编号对齐主节点（S-1）。
        </p>
      </div>
      <div class="cadre-setup__privacy">
        <span class="cadre-setup__privacy-icon"><el-icon><Lock /></el-icon></span>
        <span>
          <strong>数据仅保存在本机</strong>
          <small>离线可用 · 独立数据空间</small>
        </span>
      </div>
    </header>

    <div class="cadre-setup__grid">
      <section class="cadre-setup__panel cadre-setup__panel--create">
        <header class="cadre-setup__panel-head">
          <span class="cadre-setup__panel-icon">
            <el-icon><School /></el-icon>
          </span>
          <span class="cadre-setup__panel-title">
            <span class="cadre-setup__panel-title-row">
              <strong>填写班级与本机身份</strong>
              <span class="cadre-setup__badge">固定班级</span>
            </span>
            <small>这些信息将确定这台设备今后工作的唯一班级。</small>
          </span>
        </header>

        <el-form label-position="top" class="cadre-setup__form" @submit.prevent>
          <div class="cadre-setup__form-grid">
            <el-form-item label="班级名称" class="cadre-setup__field--full">
              <el-input v-model="name" placeholder="例如：机械2401班" maxlength="40" size="large" />
            </el-form-item>
            <el-form-item label="你的姓名">
              <el-input v-model="selfName" placeholder="例如：张三" maxlength="20" size="large" />
            </el-form-item>
            <el-form-item label="学号">
              <el-input v-model="studentNo" placeholder="例如：2024001" maxlength="20" size="large" />
            </el-form-item>
            <el-form-item label="班级职务" class="cadre-setup__field--full">
              <el-select v-model="position" placeholder="选择你在班级中的职务" size="large">
                <el-option v-for="p in CADRE_POSITIONS" :key="p" :label="p" :value="p" />
              </el-select>
            </el-form-item>
            <el-form-item label="班内协同节点" class="cadre-setup__field--full">
              <el-radio-group v-model="nodeRole">
                <el-radio-button value="main">主节点</el-radio-button>
                <el-radio-button value="secondary">副节点</el-radio-button>
                <el-radio-button value="">不填</el-radio-button>
              </el-radio-group>
              <p class="cadre-setup__field-hint">
                主节点负责冲突裁定，不要求是班长；一个班最多一台。不填按副节点处理。
              </p>
            </el-form-item>
          </div>

          <footer class="cadre-setup__actions">
            <p class="cadre-setup__binding-note">
              班级编号创建后不会自动改变。要加入别的班，走「班内协作 → 加入班级」并确认（本机已有学生档案时会先提示）；
              要彻底换班请先导出交接包，再退出班级。
            </p>
            <el-button
              type="primary"
              size="large"
              class="cadre-setup__submit"
              :disabled="!name.trim()"
              @click="submit"
            >
              创建工作区
              <el-icon><ArrowRight /></el-icon>
            </el-button>
          </footer>
        </el-form>
      </section>
    </div>

    <!-- N-1（选项 C）：退出旧班后本机若还留着旧班记录，明确告诉用户它们还在、且属于旧班。 -->
    <el-alert
      v-if="previousClass"
      type="warning"
      show-icon
      :closable="false"
      class="cadre-setup__previous"
      :title="`本机还保留着「${previousClass.name || '旧班级'}」的业务记录`"
      :description="`这些记录（学生 ${previousClass.recordCounts?.students ?? '若干'} 条、考勤 ${previousClass.recordCounts?.attendance ?? '若干'} 条）不会随退出被删除，也不会自动归到新班级；如果你不需要它们，请先导出交接包再处理。`"
    />
  </section>
</template>

<script setup>
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { ArrowRight, Lock, School } from '@element-plus/icons-vue'
import { CADRE_POSITIONS } from '../../utils/constants/status'
import { useAppStore } from '../../stores/appStore'

const emit = defineEmits(['created'])
const props = defineProps({
  create: { type: Function, required: true }
})

const store = useAppStore()
// N-1（选项 C）：上一班退出时留下的标记，提示「本机还有旧班记录」。
const previousClass = computed(() => store.settings?.cadrePreviousClass || null)
const name = ref('')
const selfName = ref('')
const studentNo = ref('')
const position = ref('')
const nodeRole = ref('')

function submit() {
  const result = props.create({
    name: name.value,
    nodeRole: nodeRole.value,
    profile: { name: selfName.value, studentNo: studentNo.value, position: position.value }
  })
  if (!result.ok) {
    ElMessage.warning(result.reason)
    return
  }

  ElMessage.success('班级工作区已创建')
  emit('created', result.workspace)
}
</script>

<style scoped>
.cadre-setup {
  position: relative;
  isolation: isolate;
  width: 100%;
  max-width: 1240px;
  margin: 0 auto;
  padding: clamp(24px, 3.4vw, 48px);
  overflow: hidden;
}

.cadre-setup__ambient {
  position: absolute;
  z-index: -1;
  inset: 6px;
  background:
    radial-gradient(circle at 92% 2%, var(--accent-soft), transparent 30%),
    radial-gradient(circle at 4% 92%, color-mix(in srgb, var(--accent-soft) 58%, transparent), transparent 26%);
  pointer-events: none;
}

.cadre-setup__ambient::after {
  content: "";
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(var(--line-2) 1px, transparent 1px),
    linear-gradient(90deg, var(--line-2) 1px, transparent 1px);
  background-size: 44px 44px;
  opacity: .22;
  mask-image: linear-gradient(120deg, #000 0%, transparent 42%, transparent 100%);
}

.cadre-setup__header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 32px;
  max-width: 980px;
  margin-right: auto;
  margin-left: auto;
  margin-bottom: 28px;
  animation: cadre-setup-enter 360ms var(--ease) both;
}

.cadre-setup__heading {
  min-width: 0;
}

.cadre-setup__eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
  color: var(--accent-ink);
  font-size: var(--fs-xs);
  font-weight: 600;
  letter-spacing: .06em;
}

.cadre-setup__eyebrow-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--accent);
  box-shadow: 0 0 0 4px var(--accent-soft);
}

.cadre-setup__heading h2 {
  margin: 0;
  color: var(--text-1);
  font-size: clamp(25px, 2.4vw, 31px);
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -.035em;
}

.cadre-setup__heading p {
  max-width: 650px;
  margin: 10px 0 0;
  color: var(--text-3);
  font-size: var(--fs-body);
  line-height: 1.65;
}

.cadre-setup__privacy {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 208px;
  padding: 11px 14px;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: color-mix(in srgb, var(--card) 88%, transparent);
  box-shadow: var(--sh-xs);
  backdrop-filter: blur(12px);
}

.cadre-setup__privacy-icon {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: var(--r-sm);
  color: var(--accent-ink);
  background: var(--accent-soft);
}

.cadre-setup__privacy > span:last-child {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.cadre-setup__privacy strong {
  color: var(--text-1);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.cadre-setup__privacy small {
  color: var(--text-3);
  font-size: var(--fs-2xs);
}

.cadre-setup__grid {
  max-width: 980px;
  margin: 0 auto;
}

.cadre-setup__panel {
  position: relative;
  min-width: 0;
  padding: clamp(20px, 2.3vw, 28px);
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--card-grad, var(--card));
  box-shadow: var(--sh-sm), inset 0 1px 0 var(--card-hi, rgba(255, 255, 255, .55));
  animation: cadre-setup-enter 420ms var(--ease) both;
}

.cadre-setup__panel--create::before {
  content: "";
  position: absolute;
  inset: 0 0 auto;
  height: 3px;
  background: linear-gradient(90deg, var(--accent), var(--accent-line) 62%, transparent);
}

.cadre-setup__panel-head {
  display: flex;
  align-items: flex-start;
  gap: 13px;
}

.cadre-setup__panel-icon {
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: var(--r-md);
  color: var(--accent-ink);
  background: var(--accent-soft);
  box-shadow: inset 0 0 0 1px var(--accent-line);
  font-size: 21px;
}

.cadre-setup__panel-title {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 5px;
  padding-top: 1px;
}

.cadre-setup__panel-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.cadre-setup__panel-title strong {
  color: var(--text-1);
  font-size: var(--fs-h3);
  font-weight: 650;
  line-height: 1.35;
}

.cadre-setup__panel-title small {
  color: var(--text-3);
  font-size: var(--fs-xs);
  line-height: 1.55;
}

.cadre-setup__badge {
  display: inline-flex;
  align-items: center;
  min-height: 21px;
  padding: 1px 8px;
  border: 1px solid var(--accent-line);
  border-radius: var(--r-pill);
  color: var(--accent-ink);
  background: var(--accent-soft);
  font-size: var(--fs-2xs);
  font-weight: 600;
  line-height: 1;
}

.cadre-setup__form {
  margin-top: 24px;
}

.cadre-setup__form-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  column-gap: 16px;
}

.cadre-setup__field--full {
  grid-column: 1 / -1;
}

.cadre-setup :deep(.el-form-item) {
  margin-bottom: 16px;
}

.cadre-setup :deep(.el-form-item__label) {
  height: auto;
  margin-bottom: 7px;
  padding: 0;
  color: var(--text-2);
  font-size: var(--fs-xs);
  font-weight: 600;
  line-height: 1.4;
}

.cadre-setup :deep(.el-input__wrapper),
.cadre-setup :deep(.el-select__wrapper) {
  min-height: 44px;
  border-radius: var(--r-sm);
  background: var(--canvas);
  box-shadow: 0 0 0 1px var(--line) inset;
  transition: box-shadow var(--dur-fast) var(--ease), background var(--dur-fast) var(--ease);
}

.cadre-setup :deep(.el-input__wrapper:hover),
.cadre-setup :deep(.el-select__wrapper:hover) {
  box-shadow: 0 0 0 1px var(--line-strong) inset;
}

.cadre-setup :deep(.el-input__wrapper.is-focus),
.cadre-setup :deep(.el-select__wrapper.is-focused) {
  background: var(--card);
  box-shadow: 0 0 0 1px var(--accent) inset, 0 0 0 3px var(--accent-soft);
}

.cadre-setup :deep(.el-select) {
  width: 100%;
}

.cadre-setup__actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  margin-top: 20px;
  padding-top: 18px;
  border-top: 1px solid var(--line-2);
}

.cadre-setup__binding-note {
  max-width: 520px;
  margin: 0;
  color: var(--text-3);
  font-size: var(--fs-2xs);
  line-height: 1.65;
}

.cadre-setup__field-hint {
  margin: 6px 0 0;
  color: var(--text-3);
  font-size: var(--fs-2xs);
  line-height: 1.6;
}

.cadre-setup__submit {
  min-width: 156px;
  min-height: 44px;
  border-radius: var(--r-sm);
  font-weight: 600;
  box-shadow: 0 7px 18px color-mix(in srgb, var(--accent) 20%, transparent);
}

.cadre-setup__submit .el-icon {
  margin-left: 4px;
}

@keyframes cadre-setup-enter {
  from {
    opacity: 0;
    transform: translateY(9px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (max-width: 720px) {
  .cadre-setup {
    padding: 20px 16px 28px;
  }

  .cadre-setup__header {
    align-items: stretch;
    flex-direction: column;
    gap: 18px;
  }

  .cadre-setup__privacy {
    width: 100%;
  }

  .cadre-setup__form-grid {
    grid-template-columns: 1fr;
  }

  .cadre-setup__field--full {
    grid-column: auto;
  }

  .cadre-setup__actions {
    align-items: stretch;
    flex-direction: column;
  }

  .cadre-setup__submit {
    width: 100%;
  }
}

.cadre-setup__previous { margin-top: var(--sp-3); }

@media (prefers-reduced-motion: reduce) {
  .cadre-setup__header,
  .cadre-setup__panel {
    animation: none;
  }

  .cadre-setup :deep(.el-input__wrapper),
  .cadre-setup :deep(.el-select__wrapper) {
    transition: none;
  }
}
</style>
