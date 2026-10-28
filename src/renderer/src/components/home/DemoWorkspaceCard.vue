/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <section class="demo-workspace-card" :class="{ 'is-active': demoActive }" aria-label="演示数据管理">
    <div class="demo-workspace-card__main">
      <span class="demo-workspace-card__icon" aria-hidden="true">
        <el-icon><MagicStick /></el-icon>
      </span>
      <div class="demo-workspace-card__text">
        <div class="demo-workspace-card__title-row">
          <h2>演示数据</h2>
          <span class="demo-workspace-card__state">{{ demoActive ? '本班包含演示数据' : '本班为正式数据' }}</span>
        </div>
        <p v-if="demoActive" class="demo-workspace-card__desc">
          当前包含演示数据，统计和问答可能包含演示记录。
        </p>
        <p v-else class="demo-workspace-card__desc">
          当前为正式工作区，没有演示数据。
        </p>
        <p class="demo-workspace-card__hint">
          <template v-if="demoActive">
            {{ singleClass ? '清除只删除本班演示记录，工作区保留，回到空班。' : '清除只删除演示记录，正式数据保留；学期事项模板将恢复内置默认。' }}
          </template>
          <template v-else>
            当前没有可清除的演示数据；生成后可从这里一键移除。
          </template>
        </p>
      </div>
    </div>

    <div class="demo-workspace-card__actions">
      <el-button
        size="small"
        :type="demoActive ? 'warning' : 'default'"
        plain
        :loading="demoBusy"
        @click="generate"
      >
        <el-icon><MagicStick /></el-icon>
        {{ demoActive ? '重新生成演示数据' : '生成演示数据快速体验' }}
      </el-button>
      <el-button
        size="small"
        plain
        :disabled="!demoActive"
        :loading="demoBusy"
        :title="demoActive ? '清除所有演示数据' : '当前没有可清除的演示数据'"
        @click="clear"
      >
        <el-icon><Delete /></el-icon>
        清除演示数据
      </el-button>
    </div>
  </section>
</template>

<script setup>
/**
 * 首页固定的演示数据管理块。
 *
 * 生成是“整体替换当前业务数据”的危险动作，所以入口必须长期可见、状态明确，
 * 但不放进顶部问候区抢注意力；确认、备份和实际写入统一交给 demoWorkspaceFlow。
 */
import { computed, ref } from 'vue'
import { useAppStore } from '../../stores/appStore'
import { hasDemoData } from '../../utils/demoState'
import { clearDemoWorkspace, generateDemoWorkspace } from '../../utils/demoWorkspaceFlow'

const props = defineProps({
  /** DM-3：班委单班口径——重新生成只重建本班，清除保留工作区。 */
  singleClass: { type: Boolean, default: false },
  className: { type: String, default: '' }
})

const store = useAppStore()
const demoBusy = ref(false)

const demoActive = computed(() => hasDemoData(store))

async function generate() {
  if (demoBusy.value) return
  demoBusy.value = true
  try {
    if (props.singleClass) {
      await generateDemoWorkspace(store, {
        studentCount: 40,
        classCount: 1,
        classNames: [props.className || '本班']
      })
    } else {
      await generateDemoWorkspace(store)
    }
  } finally {
    demoBusy.value = false
  }
}

async function clear() {
  if (demoBusy.value || !demoActive.value) return
  demoBusy.value = true
  try {
    await clearDemoWorkspace(store)
  } finally {
    demoBusy.value = false
  }
}

</script>

<style scoped>
.demo-workspace-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--card);
  box-shadow: var(--sh-xs);
}

.demo-workspace-card.is-active {
  border-color: var(--warn-line);
  background: color-mix(in srgb, var(--warn-soft) 42%, var(--card));
}

.demo-workspace-card__main {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 12px;
}

.demo-workspace-card__icon {
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border-radius: var(--r-sm);
  color: var(--warn-ink);
  background: var(--warn-soft);
}

.demo-workspace-card__text {
  min-width: 0;
}

.demo-workspace-card__title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.demo-workspace-card__title-row h2 {
  margin: 0;
  font-size: 15px;
  color: var(--text-1);
}

.demo-workspace-card__state {
  flex: 0 0 auto;
  padding: 1px 8px;
  border-radius: var(--r-pill);
  font-size: 12px;
  line-height: 18px;
  color: var(--text-3);
  background: var(--card-2);
}

.is-active .demo-workspace-card__state {
  color: var(--warn-ink);
  background: var(--warn-soft);
}

.demo-workspace-card__desc,
.demo-workspace-card__hint {
  margin: 3px 0 0;
  font-size: 12px;
  line-height: 1.5;
}

.demo-workspace-card__desc {
  color: var(--text-2);
}

.demo-workspace-card__hint {
  color: var(--text-3);
}

.demo-workspace-card__actions {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
}

@media (max-width: 900px) {
  .demo-workspace-card {
    align-items: flex-start;
    flex-direction: column;
  }

  .demo-workspace-card__actions {
    justify-content: flex-start;
  }
}

@media (max-width: 560px) {
  .demo-workspace-card__actions,
  .demo-workspace-card__actions .el-button {
    width: 100%;
    margin-left: 0;
  }
}
</style>
