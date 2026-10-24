/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-dialog
    v-model="visible"
    title="发现可以恢复的最新备份"
    width="640px"
    append-to-body
    :close-on-click-modal="false"
    :show-close="!busy"
    class="recover-dlg"
  >
    <p class="rec__lead">
      这个工作台现在是<b>空的</b>，但在本应用的备份目录里找到了可以恢复的备份。
      这里只指向<b>最新的一份</b>，更旧的不会再逐份列出。
    </p>

    <!-- 只展示最新一份：用户要的是“把最近的状态找回来”，不是在一堆文件里做选择。
         概况来自这份文件的真实内容，读不出来也如实说。 -->
    <div class="rec__list">
      <div v-for="it in items" :key="it.token" class="rec__item">
        <div class="rec__head">
          <span class="rec__kind" :class="`rec__kind--${it.kind}`">{{ kindLabel(it.kind) }}</span>
          <span class="rec__name" :title="it.name">{{ it.name }}</span>
          <span class="rec__meta">{{ stampText(it.mtimeMs) }} · {{ formatBytes(it.bytes) }}</span>
        </div>
        <!-- 概况来自这份文件的**真实内容**（主进程扫的时候读过一遍），
             不是按文件大小猜的 —— 「这一份里没有任何记录」必须能说出来。 -->
        <div v-if="it.ok" class="rec__sum" :class="{ 'rec__sum--empty': !it.summary?.rows }">
          {{ summarizeText(it) }}
        </div>
        <div v-else class="rec__sum rec__sum--bad">读不出来：{{ it.error }}</div>
        <div class="rec__where" :title="it.dir">{{ it.dir }}</div>
        <div class="rec__acts">
          <el-button size="small" :disabled="!it.ok || busy" @click="restore(it)">恢复这份</el-button>
          <el-button size="small" text :disabled="busy" @click="ignore(it)">忽略</el-button>
        </div>
      </div>
    </div>

    <p class="rec__tip">
      恢复会<b>整体替换</b>当前数据（现在是空的，所以只会填进去）。
      点「恢复这份」之后还会再让你确认一次，那里会列出这一份里到底有什么。
    </p>
    <p v-if="olderCount > 0" class="rec__tip">
      另外还有 <b>{{ olderCount }}</b> 份更旧的备份留在目录里，不在这里逐一列出。
    </p>
    <p v-if="dirs.length > 1" class="rec__tip rec__tip--dim">
      找过这两个地方：{{ dirs.join('；') }}
    </p>

    <template #footer>
      <div class="rec__footer">
        <el-button :disabled="busy" @click="visible = false">以后再说</el-button>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
/**
 * 空库启动时的旧数据检测提示（批次六 · 8b）。
 *
 * ## 为什么是弹窗，而不是首页上的一个提示条
 *
 * 因为这件事的时机只有一次：用户打开应用、发现里面是空的、正准备去别处找备份
 * 或者干脆重新录一遍。首页提示条在"他以为数据没了"的那一刻不一定被看到，
 * 而这个框会把那些文件直接摆到他面前。
 *
 * ## 三条不许破的规矩
 *
 *   ① **不自动恢复**。整库替换不可逆，必须他点。
 *   ② **不静默**。读不出来的文件也列出来，带上原因 —— 让用户知道磁盘上确实
 *      有一个文件、只是坏了，他还能去别处（比如 U 盘原件）再找一份。
 *   ③ **不打扰有数据的人**。库里有东西时这个组件连扫描都不发（见 recoveryFlow）。
 *
 * 关闭窗口不算"忽略"：下次空库启动还会再问一次。用户真的不想再看到某一个文件，
 * 得点那一行的「忽略」—— 那是他明确的表态，且只对那一个文件（内容变了会再问）。
 */
import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import { formatBytes } from '../utils/formatBytes'
import { toDateStr } from '../utils/dates'
import { scanForRecovery, restoreFromRecovery, dismissCandidate, kindLabel, summarizeText } from '../utils/recoveryFlow'

const props = defineProps({
  store: { type: Object, required: true }
})

const visible = ref(false)
const busy = ref(false)
const items = ref([])
const dirs = ref([])
/** 比最新一份更旧的份数：只用于一句说明，不再逐份列表 */
const olderCount = ref(0)
/** 只查一次：这个组件的 check() 由 App.vue 在数据装载完之后调用 */
let checked = false

/** 本地时间（YYYY-MM-DD HH:mm）。不用 toISOString —— 它走 UTC，东八区会差一天 */
function stampText(ms) {
  const d = new Date(Number(ms) || 0)
  if (!Number.isFinite(d.getTime())) return '时间未知'
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${toDateStr(d)} ${hh}:${mm}`
}

/**
 * 找一遍，有东西才弹。
 *
 * 返回值只用于探针/测试判断"到底检查过没有" —— 界面自己不需要它。
 */
async function check() {
  if (checked) return { skipped: 'already' }
  checked = true
  const r = await scanForRecovery(props.store)
  if (!r.ok) return r
  dirs.value = r.dirs || []
  // 只看最新一份：按修改时间降序，取第一条；更旧的只报个数，不再逐份展示。
  const candidates = (r.items || [])
    .slice()
    .sort((a, b) => (Number(b.mtimeMs) || 0) - (Number(a.mtimeMs) || 0))
  items.value = candidates.slice(0, 1)
  olderCount.value = Math.max(0, candidates.length - 1)
  // 一份都没有（或者全被忽略过）就不弹一个空框 —— 那不叫"不静默"，那叫骚扰。
  if (items.value.length) visible.value = true
  return r
}

async function restore(item) {
  busy.value = true
  try {
    const r = await restoreFromRecovery(props.store, item)
    if (r.ok) {
      visible.value = false
    }
  } finally {
    busy.value = false
  }
}

function ignore(item) {
  if (!dismissCandidate(item)) {
    // 写不进去（配额满/隐私模式）也要如实说：否则用户点完「忽略」、
    // 下次启动又被问一次，只会觉得这个按钮坏了。
    ElMessage.warning('这台机器上记不住"忽略"，下次启动可能还会问你一次')
  }
  items.value = items.value.filter(i => i.token !== item.token)
  if (!items.value.length) visible.value = false
}

defineExpose({ check })
</script>

<style scoped>
.rec__lead {
  margin: 0 0 14px;
  color: var(--text-1);
  line-height: 1.7;
}
.rec__list {
  max-height: 46vh;
  overflow: auto;
}
.rec__item {
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--bg-sunken);
  margin-bottom: 10px;
}
.rec__head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
}
.rec__kind {
  flex-shrink: 0;
  font-size: 12px;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--warn-soft);
  color: var(--warn-ink);
}
/* 「最新备份」是最可能完整的一份，给它一点视觉权重；其余保持中性。
   **刻意不用 danger 那一组颜色**：这个框里另有一处红字写着"读不出来"，
   红色出现在一个建议你点的东西上，读起来像"这一份有问题"。 */
.rec__kind--latest {
  background: var(--accent-soft);
  color: var(--accent);
}
.rec__name {
  font-weight: 600;
  color: var(--text-1);
  word-break: break-all;
}
.rec__meta {
  margin-left: auto;
  color: var(--text-3);
  font-size: 12px;
  white-space: nowrap;
}
.rec__sum {
  margin-top: 6px;
  font-size: 13px;
  color: var(--text-2);
  line-height: 1.6;
}
.rec__sum--empty {
  color: var(--text-3);
}
.rec__sum--bad {
  color: var(--danger);
}
.rec__where {
  margin-top: 2px;
  font-size: 12px;
  color: var(--text-3);
  word-break: break-all;
}
.rec__acts {
  margin-top: 8px;
  display: flex;
  gap: 8px;
}
.rec__tip {
  margin: 8px 0 0;
  font-size: 12px;
  color: var(--text-3);
  line-height: 1.7;
}
.rec__tip--dim {
  opacity: 0.8;
}
.rec__footer {
  display: flex;
  justify-content: flex-end;
}
</style>
