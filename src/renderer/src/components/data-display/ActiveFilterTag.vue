/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <!--
    仍在生效、但控件已经看不见的筛选条件。

    为什么需要它：这些页面都是「分组卡片 → 钻进去看明细」的结构，而筛选控件
    （学期/班级下拉）只画在分组那一层。钻进去之后控件消失了，**筛选却还在生效** ——
    明细比预期少，页面上却没有任何东西提示"你还在被一个看不见的条件过滤着"，
    返回再进来也一样（视图状态按 domain 存在组件之外，切页不丢）。
    所以钻取后的返回条上补一个可关闭的标记：看见它、点一下就能清掉。
  -->
  <el-tag
    v-if="value"
    class="active-filter-tag"
    type="warning"
    effect="plain"
    size="small"
    closable
    :title="`仍在生效的筛选：${label} = ${value}（点 ✕ 清除）`"
    @close="$emit('clear')"
  >
    {{ label }}：{{ value }}
  </el-tag>
</template>

<script setup>
defineProps({
  /** 筛选项名字，如「学期」「班级」 */
  label: { type: String, default: '筛选' },
  /** 当前生效的值；为空则整块不渲染 */
  value: { type: String, default: '' }
})
defineEmits(['clear'])
</script>

<style scoped>
.active-filter-tag {
  margin-left: 4px;
  flex-shrink: 0;
}
</style>
