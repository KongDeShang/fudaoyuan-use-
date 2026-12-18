/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-drawer
    :model-value="modelValue"
    :title="record ? record.title || '（无标题）' : '政策详情'"
    size="760px"
    @update:model-value="$emit('update:modelValue', $event)"
    @closed="onClosed"
  >
    <div v-if="record" class="pd">
      <!-- 元数据。状态只显示**用户标过的**，没标过就说没标过 ——
           给它补一个「现行」等于替用户下了一个他没下过的判断。 -->
      <div class="pd-meta">
        <div class="pd-meta__row"><span class="pd-meta__k">分类</span><span>{{ record.category || '未分类' }}</span></div>
        <div class="pd-meta__row">
          <span class="pd-meta__k">状态</span>
          <span v-if="record.status">
            <el-tag size="small" :type="record.status === '已废止' ? 'info' : 'success'">{{ record.status }}</el-tag>
          </span>
          <span v-else class="pd-meta__none">未标注</span>
        </div>
        <div class="pd-meta__row"><span class="pd-meta__k">发布单位</span><span>{{ record.issuer || '—' }}</span></div>
        <div class="pd-meta__row"><span class="pd-meta__k">文号</span><span>{{ record.docNo || '—' }}</span></div>
        <div class="pd-meta__row"><span class="pd-meta__k">发布日期</span><span>{{ record.date || '—' }}</span></div>
        <div class="pd-meta__row"><span class="pd-meta__k">生效日期</span><span>{{ record.effectiveDate || '—' }}</span></div>
        <div v-if="tagList.length" class="pd-meta__row">
          <span class="pd-meta__k">标签</span>
          <span class="pd-tags">
            <el-tag v-for="t in tagList" :key="t" size="small" effect="plain">{{ t }}</el-tag>
          </span>
        </div>
        <div v-if="record.notes" class="pd-meta__row"><span class="pd-meta__k">备注</span><span class="pd-meta__wrap">{{ record.notes }}</span></div>
      </div>

      <!-- 外链区。不是 http/https 的值**原样显示成文字**，不放 href：
           点了没反应也是缺陷，而且不该靠主进程的 will-navigate 去兜。 -->
      <div class="pd-section">
        <div class="pd-section__title">来源链接</div>
        <div v-if="!record.sourceUrl" class="pd-none">这条记录没有填来源链接</div>
        <div v-else-if="safeSourceUrl">
          <a :href="safeSourceUrl" target="_blank" rel="noopener">{{ record.sourceUrl }}</a>
        </div>
        <div v-else class="pd-warn">
          「{{ record.sourceUrl }}」不是一个 http/https 地址，不能直接打开（可编辑记录改正它）
        </div>
      </div>

      <div v-if="record.summary" class="pd-section">
        <div class="pd-section__title">摘要</div>
        <div class="pd-summary">{{ record.summary }}</div>
      </div>

      <!-- 附件本体的信息与操作 -->
      <div class="pd-section">
        <div class="pd-section__title">附件</div>
        <div v-if="!record.file" class="pd-none">这条记录没有附件（正文是手打的、粘进来的，或归档时从原文页抓的）</div>
        <template v-else>
          <div class="pd-file">
            <el-icon><Paperclip /></el-icon>
            <span class="pd-file__name">{{ record.file.name }}</span>
            <span class="pd-file__size">{{ sizeText(record.file.size) }}</span>
            <el-button v-if="filePresent" link size="small" @click="openExternally">用系统程序打开</el-button>
            <el-button v-if="filePresent" link size="small" @click="reveal">打开所在文件夹</el-button>
            <el-button v-if="!readonly" link size="small" :loading="replacing" @click="pickReplace">替换文件</el-button>
          </div>
          <!-- 这段**绝不能提「用系统程序打开」**：上面那两个按钮是 v-if="filePresent"，
               附件不在本机时屏幕上根本没有它们。让人去点一个不存在的按钮，
               比什么都不说更糟。只指那个真在的出口。 -->
          <div v-if="!filePresent" class="pd-warn">
            这个附件不在这台电脑上（附件不随备份导出；换台电脑或用备份恢复之后就会是这样）。
            本机没有这个文件，也就打不开它 —— 用「替换文件」重新挂一份，或者回原来那台电脑上处理。
          </div>
        </template>
        <input ref="replaceInput" type="file" class="pd-hidden-input" @change="onReplacePicked" >
      </div>

      <!-- 预览。**看不到就说看不到**：不内嵌预览的类型、提不出正文的扫描件，
           都要说清楚原因并给出下一步，而不是留一个空白框（空白框读起来像"坏了"）。 -->
      <div class="pd-section">
        <div class="pd-section__title">
          预览
          <span v-if="kind === 'pdf' && pdf" class="pd-section__extra">
            第 {{ page }} / {{ pdf.numPages }} 页
          </span>
        </div>

        <!-- 没有附件、但有正文。这一支是批次八 · 10d 之后**必须**在的：
             归档进来的通知很多就是纯网页通知（没有附件），正文是归档时从原文页
             抓回来的。它正是政策问答检索与引用的那一份 —— 藏起来的话，用户点
             AI 的出处进来会看到"没有可预览的内容"，而 AI 刚刚引用了它。
             复用下面正文那一支的渲染（含 AI 引用那一条的高亮与滚动定位）。 -->
        <template v-if="!record.file && pages.length">
          <div class="pd-hint">
            这段正文不是从附件里读的，是<b>归档时从原文页抓回来的</b>（或在编辑里粘进来的）—— 政策问答检索、引用的就是它。
          </div>
          <div ref="textBodyRef">
            <div v-for="(p, i) in highlighted" :key="i" class="pd-page">
              <div v-if="p.n != null" class="pd-page__no">第 {{ p.n }} 页</div>
              <div class="pd-text"><span>{{ p.before }}</span><mark v-if="p.hit" class="pd-hit">{{ p.hit }}</mark><span>{{ p.after }}</span></div>
            </div>
          </div>
        </template>
        <!-- 两样都没有：这句话本身也是判据 —— 搜不到它，政策问答也引不到它 -->
        <div v-else-if="!record.file" class="pd-none">这条记录没有附件，也没有正文（搜不到它，政策问答也引不到它）</div>
        <div v-else-if="loading" class="pd-none">正在读取附件……</div>
        <div v-else-if="loadError" class="pd-warn">{{ loadError }}</div>
        <!-- 附件不在本机时**这一支必须存在**：否则会落到下面画 canvas 的分支，
             渲染出一个永远空白、也不报错的框 —— 那读起来就是"软件坏了"。 -->
        <!-- 原因上一节「附件」已经说过一遍，这里不再抄第二遍：同一段话在同一个抽屉里
             出现两次，读起来像是两件事。这一支只回答"这里为什么是空的"。 -->
        <div v-else-if="!filePresent" class="pd-none">
          附件不在这台电脑上，没有可以预览的内容 —— 怎么办见上面的「附件」。
        </div>

        <template v-else>
          <div v-if="kind === 'pdf'">
            <div class="pd-pager">
              <el-button size="small" :disabled="page <= 1" @click="go(-1)">上一页</el-button>
              <el-button size="small" :disabled="page >= (pdf ? pdf.numPages : 1)" @click="go(1)">下一页</el-button>
            </div>
            <!-- 白底：纸是白的。深色主题下也照旧，跟系统里的 PDF 阅读器一致 -->
            <div class="pd-canvas-wrap"><canvas ref="canvasRef" class="pd-canvas" /></div>
          </div>

          <div v-else-if="kind === 'image'">
            <img v-if="imageUrl" :src="imageUrl" class="pd-image" :alt="record.file.name" >
          </div>

          <div v-else-if="kind === 'text'" ref="textBodyRef">
            <template v-if="pages.length">
              <!-- AI 引用的那一条会在这里被高亮（7D）：正文这一支能真的"翻到那一条"，
                   PDF 那一支是画布上的像素，只能翻到那一页 —— 两种都如实做，不假装。 -->
              <div v-for="(p, i) in highlighted" :key="i" class="pd-page">
                <div v-if="p.n != null" class="pd-page__no">第 {{ p.n }} 页</div>
                <div class="pd-text"><span>{{ p.before }}</span><mark v-if="p.hit" class="pd-hit">{{ p.hit }}</mark><span>{{ p.after }}</span></div>
              </div>
            </template>
            <div v-else class="pd-none">
              <div>{{ noTextReason }}</div>
              <el-button v-if="canExtract && !readonly" link size="small" :loading="extracting" @click="extractNow">现在提取</el-button>
            </div>
          </div>

          <div v-else class="pd-none">
            这一版不能内嵌预览 .{{ ext }} 这类文件（能内嵌的是 PDF、常见图片，
            以及已提取的 Word/文本正文）。用上面的「用系统程序打开」看它。
          </div>
        </template>
      </div>
    </div>
  </el-drawer>
</template>

<script setup>
import { ref, computed, watch, onBeforeUnmount, nextTick } from 'vue'
import { ElMessage } from 'element-plus'
import { useAppStore } from '../../stores/appStore'
import { logChangeTo } from '../../utils/operationLog'
import { readableIpcError } from '../../utils/ipcError'
import { safeUrl } from '../../utils/safeUrl'
import { extOf, parseDocumentFile, unsupportedNote } from '../../utils/docParser'
import { openPdfPreview } from '../../utils/pdfView'
import {
  splitTags, sizeText, previewKind, policyPages, parseableExt,
  parsedFromResult, findClauseRange, MAX_ATTACH_MB
} from '../../utils/policy'
import {
  addPolicyFile, deletePolicyFile, openPolicyFile, readPolicyFile, revealPolicyFile
} from '../../utils/ebridge'

/**
 * 政策详情抽屉（批次七 · 7C）。
 *
 * 三件事写在这里，因为它们都只有这一个调用方：元数据、外链、附件预览与替换。
 *
 * 预览为什么是"读字节自己画"而不是给浏览器一个地址：见 utils/pdfView.js 顶部 ——
 * 生产 CSP 里 object-src 'none' 且没有 frame-src，iframe/embed 在打包后必然空白。
 *
 * 「看不到」的三种情况必须分开说，不能都长成一个空白框：
 *   · 这一类文件本来就不内嵌预览（.zip / 老式 .doc）
 *   · 这一类能预览、但这份记录还没有正文（没提取过 / 扫描件）
 *   · 附件根本不在本机（备份恢复、换电脑、被手动删了）
 *
 * 10d 之后多了一种**有正文但没附件**的记录（归档进来的纯网页通知，正文是从
 * 原文页抓的）。它必须显示出来：政策问答检索、引用的就是那一段，藏起来的话
 * 用户点 AI 的出处进来会看到"没有可预览的内容" —— 而 AI 刚刚引用了它。
 */
const props = defineProps({
  modelValue: { type: Boolean, default: false },
  record: { type: Object, default: null },
  /** 附件在不在本机 —— 由列表页算好传进来（那边已经读过一次清单了） */
  filePresent: { type: Boolean, default: false },
  /** AI 答案的出处点进来时要说清"引的是第几页、第几条"（批次七 · 7D） */
  focusPage: { type: Number, default: null },
  focusClause: { type: String, default: '' },
  /** 只读模式（普通学生浏览）：隐藏替换文件、提取正文等写入口 */
  readonly: { type: Boolean, default: false }
})
const emit = defineEmits(['update:modelValue', 'replaced'])

const store = useAppStore()

const loading = ref(false)
const loadError = ref('')
const page = ref(1)
const pdf = ref(null)
const imageUrl = ref('')
const replacing = ref(false)
const extracting = ref(false)
const canvasRef = ref(null)
const textBodyRef = ref(null)
const replaceInput = ref(null)

const tagList = computed(() => splitTags(props.record && props.record.tags))
const pages = computed(() => policyPages(props.record))

/**
 * 正文按「AI 引用的那一条」切开：命中的那一段包在 <mark> 里。
 *
 * 定位用的是 utils/policy.js 的 findClauseRange —— 与切条款、拼出处同一份口径。
 * 找不到（比如记录换过附件，页码/条号已经对不上了）就**一个字都不高亮**：
 * 随便高亮一段看起来像的东西，比不高亮更坏。
 */
const focusTarget = computed(() => (props.focusClause ? { label: props.focusClause } : null))
const highlighted = computed(() => pages.value.map(p => {
  const range = focusTarget.value ? findClauseRange(p.text, focusTarget.value) : null
  if (!range) return { n: p.n, before: p.text, hit: '', after: '' }
  return {
    n: p.n,
    before: p.text.slice(0, range.start),
    hit: p.text.slice(range.start, range.end),
    after: p.text.slice(range.end)
  }
}))
const safeSourceUrl = computed(() => safeUrl(props.record && props.record.sourceUrl))
/** 这份附件怎么预览（'pdf' | 'image' | 'text' | 'none'）—— 口径在 utils/policy.js */
const kind = computed(() => previewKind(props.record && props.record.file && props.record.file.name))
const ext = computed(() => extOf(props.record && props.record.file && props.record.file.name))
/** 提得出正文的类型才给「现在提取」—— 其余的点下去必然失败，那种按钮比没有更糟 */
const canExtract = computed(() => !!props.record?.file && parseableExt(props.record.file.name))

/**
 * 「这里为什么没有正文」。
 *
 * 有解析记录就照抄它自己记下来的那句话（列表页读的是同一个字段）——
 * 扫描件 PDF 解析成功但一个字都没有，与"压根没解析过"是两件事，
 * 用户看到前一句才知道该去要一份电子版，而不是重装软件。
 */
const noTextReason = computed(() => {
  const note = props.record && props.record.parsed && props.record.parsed.note
  if (note) return `这份文件里的正文没提出来：${note}`
  return '这份文件还没有提取到正文 —— 政策问答的检索也就搜不到它。'
})

/** 关掉抽屉时收尾：PDF 从 worker 里放掉、图片的 blob URL 释放 */
function teardown() {
  if (pdf.value) { pdf.value.release(); pdf.value = null }
  if (imageUrl.value) { URL.revokeObjectURL(imageUrl.value); imageUrl.value = '' }
}

function onClosed() {
  teardown()
  loadError.value = ''
  page.value = 1
}

onBeforeUnmount(teardown)

/** 一次渲染的令牌：翻页翻得快时，旧的那次结果不许覆盖新的 */
let renderToken = 0

async function renderCurrent() {
  if (!pdf.value || !canvasRef.value) return
  const token = ++renderToken
  try {
    await pdf.value.renderPage(page.value, canvasRef.value, {
      // 容器的实际宽度（抽屉宽度固定，所以量出来是个稳定的数）
      maxWidth: Math.max(240, (canvasRef.value.parentElement?.clientWidth || 700) - 24)
    })
  } catch (err) {
    if (token === renderToken) loadError.value = '这一页画不出来：' + readableIpcError(err)
  }
}

async function load() {
  teardown()
  loadError.value = ''
  page.value = 1
  const record = props.record
  if (!record || !record.file) return
  // 附件不在本机就别去读了 —— 读一次必然报错，界面上还会多闪一下"正在读取"
  if (!props.filePresent) return
  if (kind.value !== 'pdf' && kind.value !== 'image') return

  loading.value = true
  try {
    const res = await readPolicyFile({ storedName: record.file.storedName })
    const bytes = new Uint8Array(res.data)
    if (kind.value === 'pdf') {
      pdf.value = await openPdfPreview(bytes)
      // AI 的出处说引自第几页，就翻到第几页。**要夹在范围内**：记录被换过附件之后
      // 那个页码可能已经越界，直接赋值会画到一个不存在的页上（pdfjs 抛错，
      // 界面上是"这一页画不出来"）。
      if (props.focusPage) {
        page.value = Math.min(Math.max(1, Number(props.focusPage) || 1), pdf.value.numPages || 1)
      }
    } else {
      // 类型给对，浏览器才会按图片解 —— 给错了就是一个坏图标
      imageUrl.value = URL.createObjectURL(new Blob([bytes], { type: imageMime(record.file.name) }))
    }
  } catch (err) {
    loadError.value = '读这个附件失败：' + readableIpcError(err)
  } finally {
    loading.value = false
  }

  // 画页面必须等到 canvas **真的挂上 DOM** 之后：loading 还是 true 的时候
  // 渲染的是上面那几支提示，`v-else` 里根本没有 <canvas>，canvasRef 为空，
  // renderCurrent 会一声不响地直接 return —— 留下一个永远空白的框。
  await nextTick()
  if (pdf.value && kind.value === 'pdf') await renderCurrent()
  // 正文那一支：把高亮到的那一条滚进视野（不然用户得自己在几万字里找）
  const hit = textBodyRef.value && textBodyRef.value.querySelector('.pd-hit')
  if (hit && hit.scrollIntoView) hit.scrollIntoView({ block: 'center' })
}

/** 只列我们真的会内嵌预览的那几种（见 utils/policy.js 的 previewKind） */
function imageMime(name) {
  const ext = extOf(name)
  return {
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
    gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp'
  }[ext] || 'application/octet-stream'
}

// 换一条记录（点另一行）也要重新读：id 是那个"另一条"的判据。
// 抽屉是同一个实例复用的，只听 modelValue 会在"抽屉开着换记录"时留着上一份预览。
//
// **`immediate: true` 不是可有可无的**：AI 的出处是「跳到 /policy 并带上 ?policy=」，
// 页面挂载时 `openDetail` 就已经把抽屉置成打开状态了 —— 这个 watch 建成时看到的
// 第一个值就是 true，没有"从关到开"那次变化。少了 immediate，这里的表现是
// **抽屉开着、抬头和附件都在、预览框一片空白**（没有"正在读取"，也没有报错，
// 只有一对上一页/下一页按钮点着没反应）：用户顺着 AI 给的出处点过来，
// 落在第一个空框上。空白框读起来就是"坏了"，而它离真相只差这一次 load()。
watch([() => props.modelValue, () => props.record && props.record.id], ([open]) => {
  if (open) load()
  else teardown()
}, { immediate: true })

function go(step) {
  const total = pdf.value?.numPages || 1
  const next = Math.min(Math.max(page.value + step, 1), total)
  if (next === page.value) return
  page.value = next
  renderCurrent()
}

async function openExternally() {
  try {
    // 主进程这一支要么 {ok:true} 要么抛（见 main/policyIpc.js），
    // 所以判"失败"只看异常；多写一个 res.ok === false 的分支是永远走不到的死路。
    await openPolicyFile({ storedName: props.record.file.storedName })
  } catch (err) {
    ElMessage.error('打开失败：' + readableIpcError(err))
  }
}

async function reveal() {
  try {
    await revealPolicyFile({ storedName: props.record.file.storedName })
  } catch (err) {
    ElMessage.error('打开文件夹失败：' + readableIpcError(err))
  }
}

function pickReplace() {
  replaceInput.value?.click()
}

/**
 * 替换附件。
 *
 * 顺序与导入弹窗同一条道理：**先落盘、再改记录、最后删旧文件**。
 *   · 新文件先存下来：存不下就整个不动，记录仍然指着原来那份；
 *   · 改记录失败（理论上不该发生）→ 把新存的那份删掉，别留一个没人引用的文件；
 *   · 旧文件最后删：删失败只是多一份没被引用的文件，而记录已经指向新的了 ——
 *     无害的那一侧。
 */
async function onReplacePicked(e) {
  const input = e.target
  const f = input?.files && input.files[0]
  if (input) input.value = '' // 同一个文件连选两次也要能触发 change
  if (!f || !props.record) return
  if (f.size > MAX_ATTACH_MB * 1024 * 1024) {
    ElMessage.error(`文件过大：上限 ${MAX_ATTACH_MB}MB（这个文件 ${sizeText(f.size)}）`)
    return
  }

  replacing.value = true
  let saved = null
  try {
    const buf = await f.arrayBuffer()
    const res = await addPolicyFile({ name: f.name, buffer: new Uint8Array(buf) })
    if (!res || res.ok === false) {
      ElMessage.error('新附件保存失败：' + (res?.error || '未知原因'))
      return
    }
    saved = res

    // 解析新文件。提不出正文不是失败：附件照样换上，只是没有可检索的正文。
    // 「解析过、一个字都没提出」（扫描件）与"从没解析过"是两件事 ——
    // 这一条规则只住在 parsedFromResult 里，这里不重写一遍。
    const r = await parseDocumentFile(f)
    const parsed = parsedFromResult(r)

    const record = props.record
    const oldName = record.file && record.file.storedName
    const oldLabel = (record.file && record.file.name) || oldName || ''
    record.file = {
      name: saved.name,
      storedName: saved.storedName,
      ext: saved.ext,
      size: saved.size,
      addedAt: new Date().toISOString()
    }
    record.parsed = parsed

    // 附件换了是**数据改动**，要留痕。不带 before/after 的字段差异：
    // 这里两侧都是对象，diff 只会把两份 JSON 截成 300 字糊在日志里，
    // 人读不出来；文件名换成什么了这句话，才是"谁改了什么"的答案。
    logChangeTo(store, {
      collection: 'policy',
      action: '替换附件',
      after: { title: record.title, docNo: record.docNo },
      extra: { detail: `附件：${oldLabel || '（无）'} → ${saved.name}` }
    })
    store.markDirty('policy')

    if (oldName) {
      try {
        const del = await deletePolicyFile({ storedName: oldName })
        if (del && del.removed === false) ElMessage.info('旧附件早就不在本机了')
      } catch (err) {
        console.error('[政策] 旧附件删除失败', err)
        ElMessage.warning('已换上新的，但旧附件没删掉：' + readableIpcError(err))
      }
    }
    ElMessage.success(`已替换为：${saved.name}`)
    if (!r.ok) ElMessage.warning(r.reason === 'unsupported' ? unsupportedNote(f.name) : r.error)
    emit('replaced', record)
    load()
  } catch (err) {
    // 记录没改动过（改动在所有可能失败的动作之后），但新文件可能已经落盘了
    if (saved && saved.storedName) {
      try { await deletePolicyFile({ storedName: saved.storedName }) } catch (_) {}
    }
    ElMessage.error('替换失败：' + readableIpcError(err))
  } finally {
    replacing.value = false
  }
}

/**
 * 给"有附件、但还没有正文"的记录补提取。
 *
 * 这是界面上唯一能救这类记录的地方：7A 的导入流程只对新导入的文件解析，
 * 用户从备份恢复（附件不在）、或早期建的记录，就永远没有正文，
 * 而检索是按正文走的 —— 不让他在**看到这条记录**的地方补上，他就只能猜到"软件坏了"。
 */
async function extractNow() {
  const record = props.record
  if (!record || !record.file || !props.filePresent) return
  extracting.value = true
  try {
    const res = await readPolicyFile({ storedName: record.file.storedName })
    const bytes = new Uint8Array(res.data)
    const name = record.file.name
    // 必须包成**带 name 的 File**：detectDocKind 是按文件名的扩展名判断类型的，
    // 递一个裸 Blob 进去，名字是空串，任何文件都会被判成"这一版提不出正文"。
    const r = await parseDocumentFile(new File([bytes], name))
    if (!r.ok) {
      ElMessage.error(r.reason === 'unsupported' ? unsupportedNote(name) : r.error)
      return
    }
    record.parsed = parsedFromResult(r)
    store.markDirty('policy')
    // 和「替换附件」同一条理由：正文以万字计，字段差异只会是一团被截断的 JSON。
    // 真正要说的是"这条记录现在有正文了" —— 那句话在 action 与 detail 里。
    logChangeTo(store, {
      collection: 'policy',
      action: '提取正文',
      after: { title: record.title, docNo: record.docNo },
      extra: { detail: `提取正文 ${r.chars} 字` }
    })
    ElMessage.success(`已提取正文：${r.chars} 字`)
    emit('replaced', record)
  } catch (err) {
    ElMessage.error('提取失败：' + readableIpcError(err))
  } finally {
    extracting.value = false
  }
}
</script>

<style scoped>
.pd { display: flex; flex-direction: column; gap: 18px; }
.pd-meta { display: flex; flex-direction: column; gap: 6px; }
.pd-meta__row { display: flex; gap: 10px; font-size: 13px; color: var(--text-2); }
.pd-meta__k { min-width: 68px; color: var(--text-3); }
.pd-meta__wrap { white-space: pre-wrap; }
.pd-meta__none { color: var(--text-3); }
.pd-tags { display: flex; gap: 6px; flex-wrap: wrap; }
.pd-section__title { font-size: 13px; font-weight: 600; color: var(--text-1); margin-bottom: 8px; }
.pd-section__extra { font-weight: 400; color: var(--text-3); margin-left: 8px; }
.pd-none { font-size: 13px; color: var(--text-3); line-height: 1.6; }
/* 「这段正文是从哪来的」那句小字。它跟 .pd-none 不是一回事：那个是"这儿什么都没有"，
   这个是"有东西，但来源跟你以为的不一样" —— 两者长得一样的话，用户会把有正文读成没正文 */
.pd-hint {
  font-size: 12px; color: var(--text-3); line-height: 1.6;
  margin-bottom: 8px; padding: 6px 8px;
  background: var(--el-fill-color-light, #f5f7fa); border-radius: 4px;
}
.pd-warn { font-size: 13px; color: var(--el-color-warning, #e6a23c); line-height: 1.6; }
.pd-summary { font-size: 13px; color: var(--text-2); line-height: 1.6; }
.pd-file { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 13px; color: var(--text-2); }
.pd-file__size { color: var(--text-3); }
.pd-hidden-input { display: none; }
.pd-pager { display: flex; gap: 8px; margin-bottom: 8px; }
.pd-canvas-wrap { overflow: auto; background: var(--card-2, #fafafa); border-radius: var(--r-sm, 8px); padding: 12px; }
.pd-canvas { display: block; box-shadow: 0 1px 6px rgba(0, 0, 0, .12); }
.pd-image { max-width: 100%; border-radius: var(--r-sm, 8px); }
.pd-page { margin-bottom: 12px; }
.pd-page__no { font-size: 12px; color: var(--text-3); margin-bottom: 4px; }
.pd-text { font-size: 13px; color: var(--text-2); line-height: 1.7; white-space: pre-wrap; word-break: break-word; }
/* AI 引用的那一条（7D）：底色要够显眼又不刺眼，正文照旧能读 */
.pd-hit { background: var(--el-color-warning-light-7, #fdf6ec); color: inherit; border-radius: 2px; }
</style>
