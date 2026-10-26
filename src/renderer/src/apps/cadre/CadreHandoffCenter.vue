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
        <p>辅导员把名单、审核结果或评议要求打包下发到本班，这里只读查看。</p>
        <el-button plain @click="openDispatch">接收下发（只读）</el-button>
      </div>
    </div>

    <el-dialog v-model="dispatchOpen" title="接收下发（只读）" width="640px">
      <div v-if="!pkg" class="handoff__empty">还没有选择下发包。点击「选择文件」后只读预览。</div>
      <div v-else class="handoff__preview">
        <p class="handoff__source">
          来源：{{ pkg.manifest.exportedBy || '未知' }} · {{ pkg.manifest.exportedAt || '' }}
          <el-tag v-if="pkg.manifest.direction === 'down'" size="small" type="primary" effect="plain">下发</el-tag>
        </p>
        <div v-for="(rows, name) in pkg.modules" :key="name" class="handoff__module">
          <span class="handoff__module-name">{{ name }}</span>
          <span class="handoff__module-count">{{ rows.length }} 条</span>
        </div>
      </div>
      <template #footer>
        <el-button @click="dispatchOpen = false">关闭</el-button>
        <el-button type="primary" @click="chooseDispatch">选择文件</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { openClassPackage } from '../../utils/ebridge'

const router = useRouter()
const dispatchOpen = ref(false)
const pkg = ref(null)

function goExport() {
  router.push('/cadre-export')
}

function openDispatch() {
  dispatchOpen.value = true
}

async function chooseDispatch() {
  const opened = await openClassPackage()
  if (!opened.ok) {
    if (!opened.canceled) ElMessage.error(opened.error || '下发包读取失败')
    return
  }
  pkg.value = { manifest: opened.manifest, modules: opened.modules }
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
.handoff__empty { padding: 12px 0; color: var(--text-3); font-size: var(--fs-sm); }
.handoff__preview { display: flex; flex-direction: column; gap: 10px; }
.handoff__source { margin: 0; color: var(--text-2); font-size: var(--fs-sm); display: flex; align-items: center; gap: 8px; }
.handoff__module { display: flex; justify-content: space-between; padding: 8px 10px; border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--card-2); font-size: var(--fs-sm); }
.handoff__module-name { color: var(--text-1); font-weight: 600; }
.handoff__module-count { color: var(--text-3); }
</style>
