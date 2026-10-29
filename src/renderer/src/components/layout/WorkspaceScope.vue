/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-popover
    v-model:visible="open"
    placement="bottom-start"
    :width="330"
    trigger="click"
    popper-class="workspace-scope__pop"
  >
    <template #reference>
      <button
        type="button"
        class="workspace-scope"
        :aria-label="`当前工作范围：${fullLabel}`"
        :title="fullLabel"
      >
        <span class="workspace-scope__dot" :class="{ 'is-class': hasClassScope }" aria-hidden="true" />
        <Transition name="scope-swap" mode="out-in">
          <span :key="className || 'all'" class="workspace-scope__class">{{ className || (isCadre ? '未绑定班级' : '全部班级') }}</span>
        </Transition>
        <Transition name="scope-swap" mode="out-in">
          <span :key="shortSemester || 'term'" class="workspace-scope__term">{{ shortSemester }}</span>
        </Transition>
        <el-icon class="workspace-scope__chevron" aria-hidden="true"><ArrowDown /></el-icon>
      </button>
    </template>

    <div class="workspace-pop">
      <div class="workspace-pop__head">
        <span class="workspace-pop__title">工作范围</span>
        <span class="workspace-pop__hint">{{ isCadre ? '班级由工作区固定，学期可切换' : '只选一次，全站页面默认跟随' }}</span>
      </div>

      <div v-if="isCadre" class="workspace-pop__fixed">
        <span class="workspace-pop__fixed-label">当前班级</span>
        <span class="workspace-pop__fixed-value">{{ className || '未绑定班级' }}</span>
      </div>
      <template v-else>
      <label class="workspace-pop__label" for="workspace-scope-class">当前班级</label>
      <el-select
        id="workspace-scope-class"
        :model-value="className"
        placeholder="全部班级"
        style="width: 100%"
        @change="onClassChange"
      >
        <el-option label="全部班级" value="" />
        <el-option v-for="c in classOptions" :key="c" :label="c" :value="c" />
      </el-select>
      </template>

      <label class="workspace-pop__label" for="workspace-scope-term">当前学期</label>
      <el-select
        id="workspace-scope-term"
        :model-value="semesterLabel"
        placeholder="选择当前学期"
        style="width: 100%"
        @change="onSemesterChange"
      >
        <el-option v-for="t in semesterOptions" :key="t" :label="t" :value="t" />
      </el-select>
      <p class="workspace-pop__note">
        切换学期会同步影响成绩、考勤、课表和任务页面的默认范围。
      </p>

      <div class="workspace-pop__foot">
        <el-button v-if="!isCadre" link size="small" :disabled="!hasClassScope" @click="clearClass">
          只看全部班级
        </el-button>
      </div>
    </div>
  </el-popover>
</template>

<script setup>
import { computed, ref } from 'vue'
import { ElMessageBox } from 'element-plus'
import { useWorkspaceContext } from '../../utils/workspaceContext'
import { PRODUCT_CAPABILITIES } from '../../features/productContext'

const open = ref(false)
const isCadre = PRODUCT_CAPABILITIES.isCadre
const {
  className,
  semesterLabel,
  classOptions,
  semesterOptions,
  hasClassScope,
  setClassName,
  clearClassName,
  setSemesterLabel
} = useWorkspaceContext()

const fullLabel = computed(() => `${className.value || (isCadre ? '未绑定班级' : '全部班级')} · ${semesterLabel.value || '未设置学期'}`)

/** 顶栏只显示缩短后的学期，完整值仍放在 title 与弹层里。 */
const shortSemester = computed(() => {
  const text = String(semesterLabel.value || '').trim()
  if (!text) return '未设置学期'
  const m = /^(\d{4})-(\d{4})学年(.+)$/.exec(text)
  if (!m) return text
  return `${m[1].slice(2)}–${m[2].slice(2)} ${m[3]}`
})

function onClassChange(value) {
  setClassName(value)
}

async function onSemesterChange(value) {
  const next = String(value || '')
  if (!next || next === semesterLabel.value) return
  try {
    await ElMessageBox.confirm(
      `切换到「${next}」后，成绩、考勤、课表和任务页面会按这个学期显示。确认切换吗？`,
      '切换当前学期',
      { type: 'warning', confirmButtonText: '切换', cancelButtonText: '取消' }
    )
  } catch (_) {
    return
  }
  setSemesterLabel(next)
}

function clearClass() {
  clearClassName()
}
</script>

<style scoped>
.workspace-scope {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 300px;
  min-width: 0;
  padding: 4px 8px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--bg, transparent);
  color: var(--text-2);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  transition: border-color .15s var(--ease), background .15s var(--ease);
}
.workspace-scope:hover {
  border-color: var(--accent-line);
  background: var(--accent-soft);
}
.workspace-scope:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.workspace-scope__dot {
  width: 7px;
  height: 7px;
  flex: 0 0 auto;
  border-radius: 50%;
  background: var(--text-mute);
}
.workspace-scope__dot.is-class { background: var(--accent); }
.workspace-scope__class {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-1);
  font-weight: 600;
}
.workspace-scope__term {
  flex: 0 0 auto;
  color: var(--text-3);
}
.scope-swap-enter-active,
.scope-swap-leave-active {
  transition: opacity 160ms var(--ease), transform 160ms var(--ease);
}
.scope-swap-enter-from { opacity: 0; transform: translateY(3px); }
.scope-swap-leave-to { opacity: 0; transform: translateY(-3px); }
.workspace-scope__chevron {
  flex: 0 0 auto;
  color: var(--text-mute);
  font-size: 11px;
}

.workspace-pop__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 14px;
}
.workspace-pop__title { font-size: 14px; font-weight: 600; color: var(--text-1); }
.workspace-pop__hint { font-size: 11.5px; color: var(--text-mute); }
.workspace-pop__label {
  display: block;
  margin: 10px 0 6px;
  font-size: 12px;
  color: var(--text-2);
}
.workspace-pop__fixed {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  margin: 10px 0 6px;
  padding: 8px 10px;
  border-radius: var(--r-sm);
  background: var(--card-2);
}
.workspace-pop__fixed-label { font-size: 12px; color: var(--text-2); }
.workspace-pop__fixed-value {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-1);
}
.workspace-pop__note {
  margin: 8px 0 0;
  font-size: 11.5px;
  line-height: 1.55;
  color: var(--text-mute);
}
.workspace-pop__foot {
  display: flex;
  justify-content: flex-end;
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--line-2);
}

@media (max-width: 900px) {
  .workspace-scope { max-width: 190px; }
  .workspace-scope__term { display: none; }
}
</style>
