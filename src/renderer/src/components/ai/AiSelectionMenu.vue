/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <!--
    选中文本后的小浮层（批次二 · 2C）。

    只在真的有选中时才渲染（v-if），不留一个常驻的空节点 ——
    否则页面上永远挂着一份同名 DOM，测试的 querySelector 会取到它，
    断言恒真而界面上什么都没发生。
  -->
  <teleport to="body">
    <div
      v-if="visible"
      ref="barEl"
      class="ai-selection"
      :class="{ 'is-ready': ready }"
      :style="{ left: pos.left + 'px', top: pos.top + 'px' }"
      role="toolbar"
      @mousedown.prevent
    >
      <el-button
        v-for="a in hit.actions"
        :key="a.key"
        size="small"
        :title="a.mode === 'fill' ? '填进输入框，你接着补一句' : ''"
        @click="run(a)"
      >{{ a.label }}</el-button>
    </div>
  </teleport>
</template>

<script setup>
/**
 * 选中文本浮层。判定与坐标都在 useAiSelection 里，这里只画。
 *
 * ── 两处必须说清的地方 ──────────────────────────────────────────
 * · **teleport 到 body 不是偏好**。这一层用 position:fixed 定位，而 fixed 的参照物
 *   是"最近的带 transform 的祖先"。工作台的页面切换动画与各种抽屉都会给祖先挂
 *   transform —— 一旦被套进去，浮层就跟着容器跑，指的是和刚才那段字对不上的位置，
 *   而且是某些页面对、某些页面错。
 * · **`@mousedown.prevent` 是这个组件能工作的前提**。按下按钮的默认行为会清掉文档
 *   选区，而 click 晚于 mousedown —— 不拦住的话，click 那一刻浮层已经因为"没有选区"
 *   收起来了，按钮根本收不到点击。
 */
import { useAiSelection } from '../../utils/ai/useAiSelection'

// 拆成顶层绑定再交给模板：模板只自动解包顶层的 ref，
// 写 `s.visible` 拿到的是 ref 对象本身（恒为真），浮层会永远显示。
const { visible, ready, pos, hit, barEl, run } = useAiSelection()
</script>

<style scoped>
.ai-selection {
  position: fixed;
  z-index: 3000; /* 在抽屉（2000+）之上：抽屉开着时也可能划字 */
  display: flex;
  gap: 6px;
  padding: 6px;
  background: var(--el-bg-color-overlay, #fff);
  border: 1px solid var(--el-border-color-light, #e4e7ed);
  border-radius: 8px;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.14);
  /* 尺寸还没量好之前先藏着：否则浮层会先按占位宽度画一次、再跳到位 */
  visibility: hidden;
}
.ai-selection.is-ready {
  visibility: visible;
}
</style>
