<template>
  <div class="feeds-view">
    <div class="page-header">
      <h2 class="page-title">信息采集</h2>
      <div class="header-actions">
        <el-button type="primary" @click="openAdd">
          <el-icon><Plus /></el-icon> 新增采集源
        </el-button>
      </div>
    </div>

    <el-card shadow="hover" class="feeds-intro">
      <div class="feeds-intro__text">
        这里配的是「去哪个页面、按什么规则把通知抓下来」。默认一条源都没有 ——
        不预置任何学校的地址，因为预置的地址一旦过期就是一条注定失败的源。
        你自己填本校的列表页地址、用「测试抓取」验一遍规则，抓得对才保存。
      </div>
    </el-card>

    <el-card shadow="hover">
      <div v-if="sources.length" class="feeds-list">
        <div v-for="record in sources" :key="record.id" class="feeds-item">
          <div class="feeds-item__main">
            <div class="feeds-item__title">
              <span class="feeds-item__name">{{ record.name || '（未命名采集源）' }}</span>
              <el-tag size="small" :type="TYPE_META[record.type]?.tagType || 'info'" effect="plain">
                {{ TYPE_META[record.type]?.label || '通知公告' }}
              </el-tag>
            </div>
            <div class="feeds-item__url">
              <a v-if="safeUrl(record.listUrl)" :href="safeUrl(record.listUrl)" target="_blank" rel="noopener">{{ hostOf(record.listUrl) }}</a>
              <span v-else class="feeds-item__url-plain" :title="record.listUrl || ''">{{ record.listUrl || '（没填地址）' }}</span>
            </div>
            <div class="feeds-item__rule">{{ ruleSummary(record) }}</div>
          </div>
          <div class="feeds-item__actions">
            <el-button link size="small" @click="testSource(record)">测试抓取</el-button>
            <el-button link size="small" @click="openEdit(record)">编辑规则</el-button>
            <el-button link size="small" type="danger" @click="confirmDelete(record)">删除</el-button>
          </div>
        </div>
      </div>
      <EmptyState
        v-else
        icon="Download"
        title="还没有配置采集源"
        description="采集不等同于「自动就有」：要先告诉它去哪个页面、按什么规则取。配好一条，点「测试抓取」当场就能看到抓到什么。"
      >
        <template #action><el-button type="primary" @click="openAdd">新增采集源</el-button></template>
      </EmptyState>
    </el-card>

    <FeedSourceEditor
      ref="editorRef"
      :model-value="formData"
      :is-edit="!!editingId"
      @submit="onSubmit"
    />
  </div>
</template>

<script setup>
import { computed, nextTick } from 'vue'
import { useAppStore } from '../stores/appStore'
import { safeUrl } from '../utils/safeUrl'
import { useCrud } from '../utils/useCrud'
import EmptyState from '../components/feedback/EmptyState.vue'
import FeedSourceEditor from '../components/feeds/FeedSourceEditor.vue'

/**
 * 信息采集（批次八 · 10a）。
 *
 * 这一版只做两件事：**配规则**（地址 + 选择器 + 编码）与**验规则**（测试抓取）。
 * 定时抓取、增量检测、通知提醒分别在 10b / 10c，这里刻意一点都不做 ——
 * 界面上一旦出现"开了就会自动跑"的开关，用户就会以为它已经在跑。
 *
 * 「默认不装任何源」是计划里写死的取舍，落到这里就是：新库里 feedSources
 * 是空数组，列表首屏是空状态而不是一份示例源。理由见空状态的说明文案。
 */
const store = useAppStore()

const TYPE_META = {
  policy: { label: '政策文件', tagType: 'primary' },
  competition: { label: '竞赛通知', tagType: 'warning' },
  notice: { label: '通知公告', tagType: 'info' }
}

/** 编辑时把记录里的 selectors **深拷一份**进表单 —— 默认的 pick 是按引用取的，
 *  那样在弹窗里改选择器会直接改到 store 里的那条记录上，点「取消」也回不去。 */
function pickSource(record) {
  const sel = record.selectors || {}
  return {
    name: record.name || '',
    type: record.type || 'notice',
    listUrl: record.listUrl || '',
    encoding: record.encoding || 'auto',
    dateFormat: record.dateFormat || 'auto',
    pageSize: Number(sel.pageSize) || 0,
    selectors: {
      row: sel.row || '',
      title: sel.title || '',
      link: sel.link || '',
      date: sel.date || ''
    }
  }
}

const { editorRef, editingId, formData, openAdd, openEdit, onSubmit, confirmDelete } = useCrud(store, {
  collection: 'feedSources',
  idPrefix: 'feed',
  pick: pickSource,
  defaults: () => ({
    name: '',
    type: 'notice',
    listUrl: '',
    encoding: 'auto',
    dateFormat: 'auto',
    selectors: { row: '', title: '', link: '', date: '', pageSize: 0 }
  }),
  messages: {
    added: '采集源已添加',
    updated: '采集源已更新',
    deleted: '采集源已删除',
    confirm: '删除这条采集源？已经采过的内容不受影响，只是不再按它抓取。'
  }
})

const sources = computed(() =>
  [...(store.feedSources || [])].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'zh'))
)

function hostOf(url) {
  try {
    return new URL(String(url)).host
  } catch (_) {
    return String(url || '')
  }
}

/** 一行摘要：用户扫一眼就知道这条规则大致怎么写的 */
function ruleSummary(record) {
  const sel = record.selectors || {}
  const parts = [`条目行 ${sel.row || '（未填）'}`]
  if (sel.title) parts.push(`标题 ${sel.title}`)
  if (sel.link) parts.push(`链接 ${sel.link}`)
  if (sel.date) parts.push(`日期 ${sel.date}`)
  if (Number(sel.pageSize) > 0) parts.push(`只取前 ${Number(sel.pageSize)} 条`)
  return parts.join(' · ')
}

/**
 * 列表上的「测试抓取」：打开规则弹窗并立刻跑一次。
 *
 * 复用弹窗里那套（同一个 validateRule、同一种结果展示），而不是在列表上再写
 * 一份抓取逻辑 —— 两份逻辑迟早会给出两个不同的答案。
 *
 * 依赖 useCrud.openEdit 已同步写进 formData，而弹窗对 modelValue 的 watch
 * 是 pre-flush 的，所以 nextTick 之后弹窗里的表单已经是这条记录的值了。
 * 万一哪天这个时序变了，runTest 会停下来报「还没填列表页地址」—— 是**看得见**的
 * 失败，不会静默测成一条不存在的规则。
 */
function testSource(record) {
  openEdit(record)
  nextTick(() => editorRef.value?.runTest())
}
</script>

<style scoped>
.feeds-view { max-width: 1200px; margin: 0 auto; }
.feeds-intro { margin-bottom: 12px; }
.feeds-intro__text { font-size: 13px; color: var(--text-2); line-height: 1.7; }

.feeds-list { display: flex; flex-direction: column; gap: 8px; }
.feeds-item {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  padding: 14px 16px;
  border-radius: var(--r-sm, 8px);
  transition: background var(--dur-fast), box-shadow var(--dur-fast);
}
.feeds-item:hover { background: var(--card-2, #fafafa); box-shadow: 0 1px 4px rgba(0, 0, 0, .04); }
.feeds-item__main { flex: 1; min-width: 0; }
.feeds-item__title { display: flex; align-items: center; gap: 8px; }
.feeds-item__name { font-size: 15px; font-weight: 600; color: var(--text-1); }
.feeds-item__url { font-size: 12px; margin-top: 4px; }
.feeds-item__url a { color: var(--accent); text-decoration: none; }
.feeds-item__url a:hover { text-decoration: underline; }
/* 认不出的地址显示成普通文字（而不是一个点了没反应的链接），与学习助手同一口径 */
.feeds-item__url-plain { color: var(--text-3); cursor: help; word-break: break-all; }
.feeds-item__rule { font-size: 12px; color: var(--text-3); margin-top: 4px; word-break: break-all; }
.feeds-item__actions { display: flex; gap: 4px; flex: none; }
</style>
