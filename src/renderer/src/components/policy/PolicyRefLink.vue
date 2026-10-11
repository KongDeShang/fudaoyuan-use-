/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <!-- 这个模块在这一类下真的有文件时才出现（见 utils/policyRefs.js 的文件头）。
       没有就不出现 —— 一个点进去什么都没有的入口，比没有这个入口更糟。 -->
  <router-link v-if="entry" class="policy-ref" :to="entry.to">
    <el-icon :size="14" aria-hidden="true"><Collection /></el-icon>
    <span class="policy-ref__text">政策依据</span>
    <span class="policy-ref__count">{{ entry.count }}</span>
  </router-link>
</template>

<script setup>
/**
 * 顶栏的「政策依据」入口（批次七 · 7E）。
 *
 * 显示条件与去向都在 utils/policyRefs.js 里算：这一页的模块声明了哪个政策分类、
 * 那一类下有几份文件。这里只负责渲染 —— 判据留在能单测的地方。
 *
 * 自报家门（自己看路由）而不是让 AppHeader 传进来：顶栏对"现在在哪一页"只有
 * 面包屑那一处需要知道，入口自己认路少一层传参。
 */
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useAppStore } from '../../stores/appStore'
import { domainAt } from '../../domains/registry'
import { modulePolicyRef } from '../../utils/policyRefs'

const route = useRoute()
const store = useAppStore()

const entry = computed(() => modulePolicyRef(domainAt(route.path), store.policy))
</script>

<style scoped>
.policy-ref {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: 12px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 12px;
  color: var(--text-2, #606266);
  text-decoration: none;
  background: var(--card-2);
  border: 1px solid var(--line-2, #ebeef5);
}

.policy-ref:hover {
  color: var(--el-color-primary);
  border-color: var(--el-color-primary);
}

/* 份数跟着入口一起露出来：这一页为什么没有入口、有入口的那几页为什么有，
   数字摆在这儿就不用解释了 */
.policy-ref__count {
  color: var(--text-3, #909399);
  font-variant-numeric: tabular-nums;
}

.policy-ref:hover .policy-ref__count {
  color: var(--el-color-primary);
}
</style>
