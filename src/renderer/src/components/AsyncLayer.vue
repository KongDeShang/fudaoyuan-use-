/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <teleport to="body">
    <div
      class="async-layer"
      :role="state === 'loading' ? 'status' : 'alert'"
      :aria-busy="state === 'loading' ? 'true' : undefined"
    >
      <div class="async-layer__box">
        <el-icon v-if="state === 'loading'" class="is-loading" aria-hidden="true"><Loading /></el-icon>
        <span>{{ state === 'loading' ? '正在打开…' : '打开失败，请重启应用后重试' }}</span>
      </div>
    </div>
  </teleport>
</template>

<script setup>
/**
 * 全局异步浮层（命令面板 / 快捷键帮助 / 学生档案抽屉）的加载与失败兜底。
 *
 * 不设整页遮罩：这三个入口都是"浮层打开前的短暂等待"，遮住整个页面反而像卡死。
 * 只给一个居中的轻量盒子，loading 时读屏播报 status，失败时播报 alert。
 */
defineProps({
  state: { type: String, default: 'loading' }
})
</script>

<style scoped>
.async-layer {
  position: fixed;
  inset: 0;
  z-index: 1500;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}
.async-layer__box {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 20px;
  border-radius: var(--r-md, 12px);
  background: var(--card, #fff);
  border: 1px solid var(--line, #e5e5e5);
  box-shadow: var(--sh-lg, 0 4px 16px rgba(0, 0, 0, 0.12));
  font-size: 14px;
  color: var(--text-1, #1a1a1a);
  pointer-events: auto;
}
</style>
