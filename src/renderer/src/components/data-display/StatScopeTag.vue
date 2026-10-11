/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <!--
    「顶上这几个数只算当前筛选出来的记录」这件事必须写在脸上。

    谈心谈话 / 学业预警 / 毕业生就业 / 重点学生四个页面，顶部统计从本轮起
    跟着筛选走（审查 C6：以前筛选只作用于下面的列表，顶上那几个数不动，
    同一屏上两个口径并存）。跟着走之后出现了新的误读空间 ——
    筛到「已签约」时就业率显示 100%，用户分不清那是全班真的都签了，
    还是只是把已签约的筛了出来。所以数字旁边常驻这一枚标记，
    把生效中的条件一并写在 title 里，点 ✕ 即清空全部筛选（回到全量口径）。
  -->
  <el-tag
    v-if="active"
    class="stat-scope-tag"
    type="warning"
    effect="plain"
    size="small"
    closable
    :title="title"
    @close="$emit('clear')"
  >
    已按筛选统计
  </el-tag>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  /**
   * 生效中的筛选项：[{ label, value }]。
   * value 为空的项自动忽略 —— 传进来的是 ref 的当前值，不必页面自己先滤一遍。
   */
  filters: { type: Array, default: () => [] }
})
defineEmits(['clear'])

const activeFilters = computed(() => props.filters.filter(f => f && f.value && String(f.value).trim()))
const active = computed(() => activeFilters.value.length > 0)
const title = computed(() => {
  const list = activeFilters.value.map(f => `${f.label} = ${f.value}`).join('、')
  return `顶部数字只统计当前筛选出的记录（${list}）；点 ✕ 清空全部筛选，回到全部数据`
})
</script>

<style scoped>
.stat-scope-tag {
  align-self: center;
  flex-shrink: 0;
}
</style>
