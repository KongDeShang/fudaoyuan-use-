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
defineProps({
  visible: { type: Boolean, default: false }
})
defineEmits(['update:visible'])

const groups = [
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
      { keys: '生成示例数据', desc: '一键生成 240 人 / 8 班示例' },
      { keys: '清除示例数据', desc: '一键清空全部演示数据' },
      { keys: '导出备份', desc: '下载当前全部数据备份' }
    ]
  },
  {
    title: '页面导航（Alt + 数字，1 起）',
    items: [
      { keys: 'Alt 1', desc: '首页工作台' },
      { keys: 'Alt 2', desc: '学生档案' },
      { keys: 'Alt 3', desc: '工作任务' },
      { keys: 'Alt 4', desc: '谈心谈话' },
      { keys: 'Alt 5', desc: '成绩管理' },
      { keys: 'Alt 6', desc: '考勤管理' },
      { keys: 'Alt 7', desc: '宿舍管理' },
      // 这里曾经写「Alt 8 通知设置」——本应用没有那个页面，按键落到 /notifications
      // 又被路由兜底重定向回首页，于是"按了没反应"。改成实际存在的设置页，
      // 并补上一直没列出来的 Alt 9（数据体检）。快捷键表必须与 App.vue 的
      // routes 数组逐项一致，两边都以这一段为准。
      { keys: 'Alt 8', desc: '设置' },
      { keys: 'Alt 9', desc: '数据体检' }
    ]
  }
]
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
