/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="handoff">
    <p class="handoff__lead">
      班内先同步一致，再由班长或班委向辅导员「上交」正式数据；辅导员接收后，班委端不再修改这些记录。
    </p>
    <div class="handoff__cards">
      <div class="handoff__card">
        <h4>上交（班委 → 辅导员）</h4>
        <p>按模块勾选后生成加密的 <code>.ewclass</code> 交接包，交给辅导员导入。</p>
        <el-button type="primary" @click="goExport">前往交接导出</el-button>
      </div>
      <div class="handoff__card">
        <h4>接收（辅导员 → 班委）</h4>
        <p>接收方在辅导员工作平台导入 <code>.ewclass</code>，冲突由接收方人工选择。</p>
      </div>
    </div>
  </div>
</template>

<script setup>
import { useRouter } from 'vue-router'

const router = useRouter()

function goExport() {
  router.push('/cadre-export')
}
</script>

<style scoped>
.handoff { display: flex; flex-direction: column; gap: 14px; }
.handoff__lead { color: var(--text-2); line-height: 1.8; margin: 0; }
.handoff__cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
.handoff__card { padding: 14px 16px; border: 1px solid var(--line); border-radius: var(--r-lg); background: var(--card); }
.handoff__card h4 { margin: 0 0 8px; font-size: var(--fs-sm); color: var(--text-1); }
.handoff__card p { color: var(--text-3); font-size: var(--fs-sm); line-height: 1.7; }
.handoff__card code { background: var(--card-2); padding: 1px 6px; border-radius: 4px; }
</style>
