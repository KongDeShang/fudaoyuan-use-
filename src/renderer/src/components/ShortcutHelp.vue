/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-dialog
    :model-value="visible"
    title="快捷键帮助"
    width="560px"
    append-to-body
    @update:model-value="$emit('update:visible', $event)"
    @closed="$emit('closed')"
  >
    <div class="shortcut-help">
      <div v-for="group in groups" :key="group.title" class="shortcut-help__group">
        <div class="shortcut-help__group-title">{{ group.title }}</div>
        <div v-for="item in group.items" :key="item.keys" class="shortcut-help__row">
          <div class="shortcut-help__keys">
            <el-tag v-for="k in item.keys.split(' ')" :key="k" size="small" effect="plain">{{ k }}</el-tag>
          </div>
          <span class="shortcut-help__desc">{{ item.desc }}</span>
        </div>
      </div>
    </div>
    <template #footer>
      <span class="shortcut-help__tip">按 <b>Esc</b> 关闭 · <b>Ctrl + K</b> 随时呼出命令面板</span>
    </template>
  </el-dialog>
</template>

<script setup>
/**
 * P13 快捷键帮助面板
 * App.vue 全局监听「?」或 Ctrl+/ 呼出；CommandPalette 零输入列表里也有入口。
 */
import { computed } from 'vue'
import { useAppStore } from '../stores/appStore'
import { getMenus } from '../domains/registry'
import { canAccessDomain } from '../features/accessControl'
import { visibleByTier } from '../features/useFeature'
import { navigationShortcutItems } from '../utils/navigationPrefs'

defineProps({
  visible: { type: Boolean, default: false }
})
defineEmits(['update:visible', 'closed'])

const store = useAppStore()

const navigationItems = computed(() =>
  navigationShortcutItems(getMenus({ allow: visibleByTier, access: canAccessDomain }), store.settings)
    .map((item, index) => ({
      keys: `Alt ${index + 1}`,
      desc: item.label
    }))
)

const groups = computed(() => [
  {
    title: '全局',
    items: [
      { keys: 'Ctrl K', desc: '呼出命令面板（操作 / 页面 / 学生档案 / 内容搜索）' },
      { keys: '? 或 Ctrl /', desc: '打开本帮助面板' },
      { keys: 'Esc', desc: '关闭弹窗 / 抽屉 / 面板' }
    ]
  },
  {
    title: '常用操作（在命令面板里输入即可）',
    items: [
      { keys: '新建任务', desc: '工作任务 → 新增（回车直达）' },
      { keys: '记谈话', desc: '谈心谈话 → 新增谈话' },
      { keys: '生成演示数据', desc: '一键生成 400 人 / 10 班演示' },
      { keys: '清除演示数据', desc: '只删除演示数据' },
      { keys: '导出备份', desc: '下载当前全部数据备份' }
    ]
  },
  {
    title: '本页',
    items: [
      { keys: '/', desc: '聚焦当前页搜索框（如果这一页有搜索）' },
      { keys: 'N', desc: '触发当前页第一个新增 / 新建 / 登记按钮' }
    ]
  },
  {
    title: '页面导航（Alt + 数字，按侧栏顺序）',
    items: navigationItems.value
  }
])
</script>

<style scoped>
.shortcut-help__group {
  margin-bottom: 18px;
}

.shortcut-help__group-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-1, #1a1a1a);
  margin-bottom: 8px;
}

.shortcut-help__row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 5px 0;
}

.shortcut-help__keys {
  display: flex;
  gap: 4px;
  min-width: 130px;
}

.shortcut-help__desc {
  font-size: 13px;
  color: var(--text-2, #555);
}

.shortcut-help__tip {
  font-size: 12px;
  color: var(--text-3, #8a8a8a);
}
</style>
