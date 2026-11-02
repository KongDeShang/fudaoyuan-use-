/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-dialog
    :model-value="modelValue"
    title="工作总结生成"
    width="720px"
    top="6vh"
    destroy-on-close
    :close-on-click-modal="false"
    @update:model-value="(v) => $emit('update:modelValue', v)"
  >
    <div class="ws-panel">
      <!-- 生成参数 -->
      <div class="ws-toolbar">
        <el-radio-group v-model="mode" size="small">
          <!-- 用 value 不用 label（审计 U2）：全项目其它页面的 el-radio-button 都是 value=，
               只剩这里还是 2.6 之前的写法。Element Plus 2.14 会回落到 label 所以现在还能用，
               但每次渲染打一条弃用警告，且 3.0 起回落被移除后——「本学期总结」会**静默**
               变成月度总结（点了没反应、还继续按月生成，用户看不出哪里错了）。 -->
          <el-radio-button value="month">本月总结</el-radio-button>
          <el-radio-button value="semester">本学期总结</el-radio-button>
        </el-radio-group>
        <el-button size="small" type="primary" :loading="generating" @click="generate">
          生成总结
        </el-button>
      </div>

      <!-- 预览 / 编辑 -->
      <div v-if="summary" class="ws-body">
        <div class="ws-title">{{ summary.title }}</div>
        <div
          v-for="(block, bi) in summary.blocks"
          :key="bi"
          class="ws-block"
        >
          <el-input
            v-model="block.heading"
            class="ws-block__head"
            size="small"
            placeholder="章节标题"
          />
          <div v-for="(item, ii) in block.items" :key="ii" class="ws-block__item">
            <el-input
              v-model="block.items[ii]"
              size="small"
              placeholder="内容"
            />
          </div>
          <el-button
            link
            size="small"
            type="primary"
            @click="block.items.push('')"
          >＋ 加一行</el-button>
          <el-button
            v-if="block.items.length > 1"
            link
            size="small"
            type="danger"
            @click="block.items.pop()"
          >删末行</el-button>
        </div>

        <div class="ws-actions">
          <el-button size="small" @click="saveHistory">保存到历史</el-button>
          <el-button size="small" @click="exportAs('md')">导出 Markdown</el-button>
          <el-button size="small" type="primary" @click="exportAs('docx')">导出 Word(.docx)</el-button>
        </div>

        <!-- 批 4：本地模型撰写版。与上方结构化区并列：权威（可编辑/导出/存历史）仍是
             结构化 blocks，这里只是流畅文本 + 单独复制；被守卫拦下时如实说明原因。 -->
        <div v-if="narrative.state === 'running' || narrative.state === 'done' || narrative.state === 'fallback'" class="ws-narrative">
          <div class="ws-narrative__head">
            <span class="ws-narrative__title">本地模型撰写版</span>
            <span v-if="narrative.state === 'running'" class="ws-narrative__state">正在基于上方数据撰写…</span>
            <el-button v-else-if="narrative.state === 'done'" link size="small" type="primary" @click="copyNarrative">复制</el-button>
          </div>
          <div v-if="narrative.state === 'done'" class="ws-narrative__text">{{ narrative.text }}</div>
          <div v-else-if="narrative.state === 'fallback' && narrative.label" class="ws-narrative__hint">{{ narrative.label }}；导出与历史始终以上方可编辑内容为准。</div>
        </div>
        <div class="ws-hint">
          数字全部来自本平台真实数据；导出 Word 需在桌面版中使用，网页预览环境可导出 Markdown。
        </div>
      </div>

      <!-- 历史 -->
      <div class="ws-history">
        <div class="ws-history__title">历史总结（{{ history.length }}）</div>
        <div v-if="!history.length" class="ws-history__empty">还没有保存过总结</div>
        <div v-for="h in history" :key="h.id" class="ws-history__row">
          <div class="ws-history__meta">
            <div class="ws-history__name">{{ h.title }}</div>
            <div class="ws-history__time">{{ h.createdAt }}</div>
          </div>
          <div class="ws-history__ops">
            <el-button link size="small" @click="loadHistory(h)">载入</el-button>
            <el-button link size="small" type="danger" @click="removeHistory(h)">删除</el-button>
          </div>
        </div>
      </div>
    </div>
  </el-dialog>
</template>

<script setup>
/**
 * 工作总结生成面板（1.3）。
 *
 * 流程：选模式（本月/本学期）→ collectWorkData 聚合 8 维 →
 * buildSummary 出分节正文 → 行内可编辑（每个标题/每行内容都可改）→
 * 导出 docx/md（主进程生成落盘并打开）/ 存历史（store.workSummaries）。
 *
 * 数字口径与各页面共用同一批工具（workSummary.js 聚合），
 * 面板本身不算任何数 —— 模型润色（aiPolish）不在这里，见计划 1.3。
 */
import { ref, computed } from 'vue'
import { ElMessage } from 'element-plus'
import { useAppStore } from '../../stores/appStore'
import { getMutationService } from '../../stores/mutation'
import { collectWorkData, buildSummary, monthRange, semesterRange, summaryToMarkdown, summaryToText, composeNarrativeVersion } from '../../utils/workSummary'
import { exportSummaryNative } from '../../utils/ebridge'
import { confirmDanger } from '../../utils/confirmDanger'
import { logChangeTo } from '../../utils/operationLog'

defineProps({ modelValue: Boolean })
defineEmits(['update:modelValue'])

const store = useAppStore()
const mutation = getMutationService(store)
const mode = ref('month')
const generating = ref(false)
const summary = ref(null)

/** 最新一次生成时保留的原始 range（导出文件名与标题用它） */
const currentRange = ref(null)

async function generate() {
  generating.value = true
  try {
    const range = mode.value === 'semester'
      ? semesterRange(store.settings, new Date())
      : monthRange(new Date())
    currentRange.value = range
    const data = collectWorkData(store, range)
    summary.value = buildSummary(data, mode.value)
    // 行内编辑前把 items 展开成可变数组（buildSummary 返回的已是新数组，直接可改）
    composeNarrativeAsync()
  } catch (e) {
    ElMessage.error(`生成失败：${e && e.message}，请稍后重试`)
  } finally {
    generating.value = false
  }
}

/**
 * 「本地模型撰写版」（批 4）：模板正文秒出（上方结构化区），撰写版异步补在下方。
 * 权威与导出始终是结构化 blocks；撰写版只做并列展示与单独复制。
 * 失败/被拦下时如实给出叙述层的回退文案，模板正文不受任何影响。
 */
const narrative = ref({ state: 'idle', text: '', label: '' })

function composeNarrativeAsync() {
  narrative.value = { state: 'running', text: '', label: '' }
  const roster = ((store && store.students) || [])
    .map((/** @type {any} */ s) => (s && s.name) || '')
    .filter(Boolean)
  composeNarrativeVersion(summaryToText(summary.value), roster)
    .then((/** @type {any} */ r) => { narrative.value = r })
    .catch(() => { narrative.value = { state: 'fallback', text: '', label: '本地改写未完成，已展示原始结论' } })
}

async function copyNarrative() {
  try {
    await navigator.clipboard.writeText(narrative.value.text || '')
    ElMessage.success('已复制撰写版文本')
  } catch (_) {
    ElMessage.error('复制失败，请手动选择文本复制')
  }
}

const history = computed(() => [...(store.workSummaries || [])].reverse())

function cleanBlocks() {
  if (!summary.value) return null
  return {
    title: summary.value.title.trim() || '工作总结',
    blocks: summary.value.blocks
      .map(b => ({
        heading: (b.heading || '').trim(),
        items: (b.items || []).map(i => String(i || '').trim()).filter(Boolean)
      }))
      .filter(b => b.heading || b.items.length)
  }
}

function saveHistory() {
  const doc = cleanBlocks()
  if (!doc || !doc.blocks.length) { ElMessage.warning('总结内容为空，先点「生成总结」'); return }
  const rec = {
    id: `ws-${Date.now()}`,
    title: doc.title,
    blocks: doc.blocks,
    mode: mode.value,
    range: currentRange.value || null,
    createdAt: new Date().toLocaleString('zh-CN', { hour12: false })
  }
  const result = mutation.createRecord({ collection: 'workSummaries', record: rec, reason: 'work-summary:create' })
  if (!result.ok) {
    ElMessage.error(result.conflict?.message || '总结保存失败')
    return
  }
  store.markDirty?.('workSummaries')
  /**
   * ⚠️ **键名不能省。** 写成无参 `markDirty()` 时，`canonicalPart(undefined)`
   * 得到 `undefined` 这个"集合名"，`saveToStorage` 发现快照里没有它、就
   * `unknown.push(part); continue` 跳过 —— 而 `_savedAt` 照常刷新，
   * 于是**调用方看到的是"保存成功"**，重启后这条总结却不见了。
   * 更糟的是删除：内存里删掉、磁盘上那份还在，下次启动又被读回来，
   * 用户会以为"删了的东西自己回来了"。
   * 同样的坑全库只有这一处（grep `markDirty()` 无参只剩这两行），
   * tests/workSummaryPanel.test.js 盯着它。
   */
  ElMessage.success('已保存到历史总结')
}

function loadHistory(h) {
  summary.value = {
    title: h.title,
    blocks: (h.blocks || []).map(b => ({ heading: b.heading, items: [...(b.items || [])] }))
  }
  currentRange.value = h.range || null
  ElMessage.success('已载入')
}

async function removeHistory(h) {
  // 以前这里是"点了就没"，连问都不问 —— 而旁边就是一个「载入」按钮，
  // 手一滑点到右边的删除，一份写好的总结当场消失，没有任何提示。
  const when = h.range ? `${h.range.start} ~ ${h.range.end}` : (h.createdAt || '')
  if (!await confirmDanger(
    `将删除历史总结「${h.title || '未命名'}」${when ? `（${when}）` : ''}。`
    + '误删可以在「操作日志」里撤销。',
    '确认删除历史总结')) return
  const list = store.workSummaries || []
  const idx = list.findIndex(x => x.id === h.id)
  let snapshot = null
  try {
    snapshot = JSON.parse(JSON.stringify(h))
  } catch (_) { /* 循环引用之类没法序列化：不留快照，也不因此挡住删除 */ }
  const result = mutation.deleteRecord({
    collection: 'workSummaries',
    id: h.id,
    expectedRevision: h.revision,
    reason: 'work-summary:delete'
  })
  if (!result.ok) {
    ElMessage.error(result.conflict?.message || '历史总结删除失败')
    return
  }
  store.markDirty?.('workSummaries')
  // 与 useCrud 的删除同规矩：留一份快照进日志，日志页那个「撤销删除」才找得回来。
  logChangeTo(store, {
    collection: 'workSummaries',
    action: '删除',
    before: h,
    extra: snapshot
      ? { undoDelete: { collection: 'workSummaries', record: snapshot, index: idx } }
      : undefined
  })
  ElMessage.success(`已删除「${h.title || '未命名'}」，可在「操作日志」里撤销`)
}

async function exportAs(kind) {
  const doc = cleanBlocks()
  if (!doc || !doc.blocks.length) { ElMessage.warning('总结内容为空，先点「生成总结」'); return }
  if (kind === 'md') {
    // Markdown：浏览器/桌面都能给（blob 下载），先走本地下载
    const md = summaryToMarkdown(doc)
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${doc.title}.md`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
    ElMessage.success('已导出 Markdown')
    return
  }
  // Word：走主进程落盘并打开（打包后的桌面版）。
  const r = await exportSummaryNative({ kind: 'docx', name: doc.title, doc })
  if (r && r.ok) {
    ElMessage.success(`已导出并打开：${r.path}`)
  } else if (r && r.path) {
    ElMessage.info(`文件已保存：${r.path}（${r.error || ''}）`)
  } else {
    ElMessage.warning(r && r.error ? `导出失败：${r.error}` : '导出 Word 需要桌面版应用，当前为网页预览环境')
  }
}
</script>

<style scoped>
.ws-panel { display: flex; flex-direction: column; gap: 14px; }
.ws-toolbar { display: flex; align-items: center; gap: 10px; }
.ws-body { border: 1px solid var(--line); border-radius: 10px; padding: 14px; }
.ws-title { font-size: 16px; font-weight: 600; margin-bottom: 10px; }
.ws-block { margin-bottom: 12px; }
.ws-block__head { margin-bottom: 6px; }
.ws-block__item { margin-bottom: 6px; }
.ws-actions { display: flex; gap: 8px; margin-top: 10px; }
.ws-narrative { margin-top: 12px; padding: 10px 12px; border: 1px dashed var(--line); border-radius: 10px; background: var(--card-2, #f8fafc); }
.ws-narrative__head { display: flex; align-items: center; gap: 10px; }
.ws-narrative__title { font-size: 13px; font-weight: 600; color: var(--text-2, #606266); }
.ws-narrative__state { font-size: 12px; color: var(--text-3, #909399); }
.ws-narrative__text { margin-top: 8px; font-size: 13px; line-height: 1.7; white-space: pre-wrap; color: var(--text-1, #303133); }
.ws-narrative__hint { margin-top: 6px; font-size: 12px; color: var(--text-3, #909399); }
.ws-hint { font-size: 12px; color: var(--text-3, #909399); margin-top: 6px; }
.ws-history { border-top: 1px dashed var(--line); padding-top: 10px; }
.ws-history__title { font-size: 13px; color: var(--text-2, #606266); margin-bottom: 8px; }
.ws-history__empty { font-size: 12px; color: var(--text-3, #909399); }
.ws-history__row { display: flex; align-items: center; justify-content: space-between; padding: 6px 4px; border-bottom: 1px solid var(--line-2); }
.ws-history__meta { min-width: 0; }
.ws-history__name { font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ws-history__time { font-size: 11px; color: var(--text-3, #909399); }
.ws-history__ops { display: flex; gap: 4px; }
</style>
