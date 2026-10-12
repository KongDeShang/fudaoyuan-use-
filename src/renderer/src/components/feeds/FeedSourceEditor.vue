/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-dialog
    v-model="visible"
    :title="title"
    width="780px"
    :close-on-click-modal="false"
    destroy-on-close
    @close="$emit('close')"
  >
    <el-alert
      v-if="!isEdit"
      class="fs-tip"
      type="info"
      :closable="false"
      show-icon
      title="采集源要自己配：填上列表页地址，再用「测试抓取」当场验证选择器。抓不到条目多数是选择器跟页面对不上，不是网络问题 —— 测试结果会直说是哪一种。"
    />

    <el-form ref="formRef" :model="form" :rules="rules" :label-width="LABEL_W" scroll-to-error>
      <el-row :gutter="12">
        <el-col :span="12">
          <el-form-item label="名称" prop="name">
            <el-input v-model="form.name" placeholder="自己认得出来就行，如「教务处通知」" />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="采集类型">
            <el-select v-model="form.type" style="width: 100%">
              <el-option v-for="t in TYPE_OPTIONS" :key="t.value" :label="t.label" :value="t.value" />
            </el-select>
          </el-form-item>
        </el-col>
      </el-row>

      <el-form-item label="列表页地址" prop="listUrl">
        <el-input v-model="form.listUrl" placeholder="https://…  ，要精确到那个列表页，不要给首页" />
      </el-form-item>

      <el-row :gutter="12">
        <el-col :span="8">
          <el-form-item label="网页编码">
            <el-select v-model="form.encoding" style="width: 100%">
              <el-option v-for="e in ENCODING_OPTIONS" :key="e.value" :label="e.label" :value="e.value" />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="8">
          <el-form-item label="日期写法">
            <el-select v-model="form.dateFormat" style="width: 100%">
              <el-option v-for="d in DATE_OPTIONS" :key="d.value" :label="d.label" :value="d.value" />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="8">
          <el-form-item label="每页条数">
            <el-input-number v-model="form.pageSize" :min="0" :max="500" controls-position="right" style="width: 100%" />
          </el-form-item>
        </el-col>
      </el-row>
      <div class="fs-help fs-help--row" :style="{ marginLeft: LABEL_W }">
        编码不认识就留「自动」；每页条数填 0 表示不限制，填了就是只取列表最前面的 N 条（裁掉多少会在测试结果里写明）。
      </div>

      <div class="fs-sec">
        CSS 选择器
        <span class="fs-sec__hint">留空的栏目会用默认写法（最先那个链接 / 整行文字）</span>
      </div>

      <el-form-item label="条目行" prop="selectors.row">
        <el-input v-model="form.selectors.row" placeholder="一条条目是页面上的哪一块，如 .news-list li" />
      </el-form-item>
      <el-row :gutter="12">
        <el-col :span="8">
          <el-form-item label="标题">
            <el-input v-model="form.selectors.title" placeholder="留空=行内第一个链接" />
          </el-form-item>
        </el-col>
        <el-col :span="8">
          <el-form-item label="链接">
            <el-input v-model="form.selectors.link" placeholder="留空=行内第一个链接" />
          </el-form-item>
        </el-col>
        <el-col :span="8">
          <el-form-item label="日期">
            <el-input v-model="form.selectors.date" placeholder="留空=在整行文字里找" />
          </el-form-item>
        </el-col>
      </el-row>

      <!-- 「内置 1–2 个通用示例源」这件事的落地方式。
           计划里那一条如果照字面做，就得内置一所**真实的**学校地址 —— 那个地址
           不是抄来的，是编出来的，装上去必然抓不到，等于随包发一个注定失败的源。
           所以给的是**一段示例页面的结构**，看得见、套得动，但不填地址。 -->
      <div class="fs-example" :style="{ marginLeft: LABEL_W }">
        <div class="fs-example__head">
          不知道怎么填？下面是一类很常见的列表页 —— 照它的结构套：
        </div>
        <pre class="fs-example__code">&lt;ul class="news-list"&gt;
  &lt;li class="item"&gt;
    &lt;a href="/info/1024/5678.htm"&gt;关于开展 2026 年暑期社会实践的通知&lt;/a&gt;
    &lt;span class="date"&gt;2026-07-01&lt;/span&gt;
  &lt;/li&gt;
  …
&lt;/ul&gt;</pre>
        <div class="fs-example__row">
          <el-button link type="primary" size="small" @click="applyExample">
            套用这个例子的选择器
          </el-button>
          <span class="fs-example__note">只填选择器，地址还得你自己到学校网站上找 —— 这个例子里没有真地址</span>
        </div>
      </div>

      <!-- 自动检查（批次八 · 10b）。
           10a 特意没放这两栏：那时定时抓取还没接上，摆一个开关出来它就只能是个
           摆设 —— 用户拨了它什么都不会发生，而"拨了没反应"和"这个功能坏了"长得一样。
           现在钟有了，这两栏与源上的 enabled / intervalDays / lastChecked 一起出现。 -->
      <div class="fs-sec">
        自动检查
        <!-- 这句跟着开关一起出现。基础版没有开关，"关闭时"就没有指代对象了 ——
             同一件事不能一处说不存在、一处又当它存在。 -->
        <span v-if="canAuto" class="fs-sec__hint">关闭时这条源只在「信息采集」页手动点检查</span>
      </div>

      <template v-if="canAuto">
        <el-form-item label="自动检查">
          <el-switch v-model="form.enabled" />
          <span class="fs-help fs-inline">开启后按下面的频率自己去那个页面看有没有新通知</span>
        </el-form-item>
        <el-form-item label="检查频率">
          <el-select v-model="form.intervalDays" style="width: 200px">
            <el-option v-for="o in INTERVAL_OPTIONS" :key="o.value" :label="o.label" :value="o.value" />
          </el-select>
        </el-form-item>
        <div class="fs-help fs-help--row" :style="{ marginLeft: LABEL_W }">
          {{ intervalHint }}
        </div>
      </template>
      <!-- 基础版：自动那一半没给（level 是 'manual'，`ok` 仍为 true —— 手动检查确实可用）。
           这里说清楚为什么没有自动检查、以及现在能做什么，
           而不是摆一个拨不动的开关。 -->
      <el-alert
        v-else
        class="fs-result"
        type="info"
        :closable="false"
        show-icon
        :title="autoFetchHint || '当前版本只支持手动检查'"
      />
    </el-form>

    <!-- ③ 测试抓取 -->
    <div class="fs-test">
      <el-button :loading="testing" @click="runTest">
        <el-icon><Refresh /></el-icon> 测试抓取
      </el-button>
      <span class="fs-test__hint">会真的访问上面那个地址一次，把结果取回来验一遍规则</span>
    </div>

    <!-- 结果块的锚点。它在表单**下面**，而弹窗一屏常常放不下整个表单 ——
         于是"点测试抓取"之后结果落在折叠线下面，用户看到的是没反应。
         收尾时会把这块滚进视野（见 finishTest）。 -->
    <div ref="resultRef">
      <el-alert
        v-if="testError"
        class="fs-result"
        type="error"
        :closable="false"
        show-icon
        :title="testError"
      />
      <el-alert
        v-if="testWarn"
        class="fs-result"
        type="warning"
        :closable="false"
        show-icon
        :title="testWarn"
      />

      <div v-if="testOk" class="fs-result fs-result--ok">
        <div class="fs-sum">
          <span class="fs-sum__ok">匹配 {{ stats.matched }} 行，取到 {{ stats.kept }} 条</span>
          <span v-if="stats.overflow" class="fs-sum__warn">按「每页条数」裁掉了 {{ stats.overflow }} 条</span>
        </div>
        <div class="fs-sum__meta">
          实际地址 {{ finalUrl }}<span v-if="usedEncoding"> · 按 {{ usedEncoding }} 解码</span>
        </div>
        <ul v-if="items.length" class="fs-items">
          <li v-for="(it, i) in shownItems" :key="i" class="fs-item">
            <span class="fs-item__date">{{ it.date || '日期未识别' }}</span>
            <span class="fs-item__title" :title="it.title">{{ it.title }}</span>
            <span v-if="!it.url" class="fs-item__nolink">无链接</span>
          </li>
        </ul>
        <div v-if="items.length > shownItems.length" class="fs-more">
          下面还有 {{ items.length - shownItems.length }} 条没列出来
        </div>
      </div>
    </div>

    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="saving" @click="onSubmit">保存</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref, reactive, computed, watch, nextTick } from 'vue'
import { ElMessage } from 'element-plus'
import { fetchFeedPage } from '../../utils/ebridge'
import { validateRule, extractItems, DATE_FORMATS } from '../../utils/feeds/extract'
import {
  INTERVAL_OPTIONS, DEFAULT_INTERVAL_DAYS, clampIntervalDays, scheduleSummary
} from '../../utils/feeds/runCheck'
import { useFeature } from '../../features/useFeature'

/**
 * 采集源编辑器（批次八 · 10a）。
 *
 * ── 为什么单独一个组件，不走 EditorModal ─────────────────────────────
 * EditorModal 的字段是**扁平的**（`fields` 里每个 key 对应 formData 上的一个值），
 * 而这里的选择器本身是一层对象（`selectors.row/title/link/date/pageSize`）。
 * 硬塞进去就得改 EditorModal 的取值与校验逻辑 —— 而那是 24 个列表页共用的，
 * 7E 已经在它身上栽过两回。何况这个弹窗还要容纳一段示例、一块测试结果，
 * 本来就不是"一堆表单项"的形状。
 *
 * ── 这个弹窗要守住的一件事 ───────────────────────────────────────────
 * 「测试抓取」的结果**必须区分"抓不到页面"和"抓到了但一条都没匹配上"**。
 * 两者在界面上都会表现为空列表，但前者要去查网络/地址，后者要去改选择器。
 * 所以失败分 kind 展示（见 utils/feeds/extract.js 的文件头），并给出下一步该改什么。
 */
const props = defineProps({
  modelValue: { type: Object, default: () => ({}) },
  isEdit: { type: Boolean, default: false }
})
const emit = defineEmits(['update:modelValue', 'submit', 'close'])

const TYPE_OPTIONS = [
  { value: 'policy', label: '政策文件' },
  { value: 'competition', label: '竞赛通知' },
  { value: 'notice', label: '通知公告' }
]
const ENCODING_OPTIONS = [
  { value: 'auto', label: '自动识别（推荐）' },
  { value: 'utf-8', label: 'UTF-8' },
  { value: 'gbk', label: 'GBK' },
  { value: 'gb18030', label: 'GB18030' },
  { value: 'big5', label: 'Big5' },
  { value: 'latin1', label: 'Latin-1' }
]
// 取值来自引擎那一份 DATE_FORMATS，只在这里补上给人看的写法示例 ——
// 再手抄一遍取值，就会出现"下拉里有、引擎不认"这种只在保存后才发现的错位。
const DATE_LABELS = {
  auto: '自动（常见写法都认）',
  iso: '2026-07-01',
  cn: '2026年7月1日',
  slash: '2026/07/01'
}
const DATE_OPTIONS = DATE_FORMATS.map((v) => ({ value: v, label: DATE_LABELS[v] || v }))

/** 结果里最多列这么多条。全列出来会把弹窗撑成一面墙 */
const TEST_LIMIT = 20

/**
 * 标签栏宽度，**只在这里定义一处**。
 *
 * 三处读它：el-form 的 label-width，以及两条缩进说明文字（编码提示、示例块）。
 * 以前三处各写一个 96px，结果「列表页地址」这个五字标签在 96px 里放不下、
 * 折成了「列表页地」+「址」两行 —— 截图里一眼就能看见，但没有任何断言会失败。
 * 缩进用内联 marginLeft 而不是 CSS 里的 96px，就是为了不让它和这个常量
 * 各改各的（CSS 里的字面量没有任何东西能提醒它该跟着改）。
 */
const LABEL_W = '112px'

/**
 * 自动检查的档位（批次八 · 10b）。
 *
 * 这里必须**先解构出来**再进模板：`useFeature` 返回的是一组 computed ref，
 * 而模板只会自动解包**顶层**的 ref —— 写成 `autoFetch.level` 取到的是那个
 * ComputedRef 对象本身，永远是真，门控等于没写。这个坑在 App.vue 里
 * 已经踩过一次，注释还在那儿。
 *
 * 判定用 `level === 'full'` 而不是 `ok`：基础版的降级策略是 `manual`，
 * `ok` **仍然是 true**（手动检查确实可用），按 ok 判会让基础版也露出
 * 一栏"自动检查"开关 —— 拨了它没有任何东西会动。
 */
const { level: autoFetchLevel, upgradeHint: autoFetchHint } = useFeature('policy.autoFetch')
const canAuto = computed(() => autoFetchLevel.value === 'full')

const visible = ref(false)
const saving = ref(false)
const formRef = ref(null)
/** 测试结果那一块的容器：收尾时要把它滚进视野 */
const resultRef = ref(null)

const form = reactive({
  name: '',
  type: 'policy',
  listUrl: '',
  encoding: 'auto',
  dateFormat: 'auto',
  pageSize: 0,
  // 自动检查（10b）。新源默认**不开**：定时抓取是会对别人的服务器产生实际
  // 请求的行为，默认打开等于"用户什么都没做就对外发请求了"。
  // 但默认值要给个正常的频率，免得用户拨开开关时下拉是空的。
  enabled: false,
  intervalDays: DEFAULT_INTERVAL_DAYS,
  /** 只读，用来在弹窗里显示"上次什么时候检查的"。不参与提交 */
  lastChecked: 0,
  selectors: { row: '', title: '', link: '', date: '' }
})

/**
 * 频率那一栏下面的说明。
 *
 * 三件事按用户此刻最想知道的顺序排：这一档多久看一次、上次是什么时候看的、
 * 没开自动检查时会发生什么。**不能只说"每天"** —— 用户最常问的是
 * "它到底跑没跑过"，那个问题只有上次检查时间能回答。
 */
const intervalHint = computed(() => {
  const days = clampIntervalDays(form.intervalDays)
  const opt = INTERVAL_OPTIONS.find((o) => o.value === days)
  const per = opt ? opt.label : `每 ${days} 天`
  if (!form.enabled) {
    return `已关闭自动检查：这条源不会被定时访问，只在你手动点「立即检查」时抓一次。`
  }
  const last = Number(form.lastChecked)
  if (!last) return `开启后${per}去那个页面看一次；保存后它会立刻先看一次。`
  return `${per}看一次。上次检查：${new Date(last).toLocaleString('zh-CN')}（${scheduleSummary({
    lastChecked: last,
    intervalDays: days
  })}）`
})

const rules = {
  name: [{ required: true, message: '给这个采集源起个名字', trigger: 'blur' }],
  listUrl: [{ required: true, message: '请填写列表页地址', trigger: 'blur' }],
  'selectors.row': [{ required: true, message: '请填写「条目行」选择器', trigger: 'blur' }]
}

const title = computed(() => (props.isEdit ? '编辑采集源' : '新增采集源'))

// —— 测试抓取的状态 ——
const testing = ref(false)
const testError = ref('')
const testWarn = ref('')
const testOk = ref(false)
const items = ref([])
const stats = ref({ matched: 0, kept: 0, overflow: 0, noTitle: 0, noLink: 0, noDate: 0, miss: { title: 0, link: 0, date: 0 }, badSelectors: [] })
const finalUrl = ref('')
const usedEncoding = ref('')
const shownItems = computed(() => items.value.slice(0, TEST_LIMIT))

// 外部表单值 → 本地副本（与 EditorModal 同一套做法：不改 props，
// 取消时也不会把半填的内容留在 store 的记录上）
watch(() => props.modelValue, (val) => {
  const v = val || {}
  Object.assign(form, {
    name: v.name || '',
    type: v.type || 'policy',
    listUrl: v.listUrl || '',
    encoding: v.encoding || 'auto',
    dateFormat: v.dateFormat || 'auto',
    pageSize: Number(v.pageSize) || 0,
    // 编辑一条**旧记录**时这两个字段是 undefined（10a 时期存下的源）——
    // 落到下面的或值上就是"没开自动检查 + 每天"，与 10a 时的行为一致：
    // 那时它本来就只会在手动点的时候抓一次。
    enabled: v.enabled === true,
    intervalDays: clampIntervalDays(v.intervalDays),
    lastChecked: Number(v.lastChecked) || 0,
    selectors: {
      row: (v.selectors && v.selectors.row) || '',
      title: (v.selectors && v.selectors.title) || '',
      link: (v.selectors && v.selectors.link) || '',
      date: (v.selectors && v.selectors.date) || ''
    }
  })
}, { immediate: true, deep: true })

/** 去掉选择器里各栏的首尾空白。合起来成一个纯对象交给上层 */
function plainSelectors() {
  const s = form.selectors
  return {
    row: String(s.row || '').trim(),
    title: String(s.title || '').trim(),
    link: String(s.link || '').trim(),
    date: String(s.date || '').trim(),
    pageSize: Number(form.pageSize) || 0
  }
}

function plainPayload() {
  const payload = {
    name: String(form.name || '').trim(),
    type: form.type,
    listUrl: String(form.listUrl || '').trim(),
    encoding: form.encoding,
    dateFormat: form.dateFormat,
    selectors: plainSelectors()
  }
  // 档位不够时**连字段都不提交**：一方面界面本来就没画那个开关（拨不到），
  // 另一方面即使有人从别处调这个组件，也不会把 enabled:true 写进库里 ——
  // 那样会存下一条"看起来开了自动检查、实际没有钟"的源，是假承诺。
  if (canAuto.value) {
    payload.enabled = form.enabled === true
    payload.intervalDays = clampIntervalDays(form.intervalDays)
  }
  return payload
}

function applyExample() {
  form.selectors.row = '.news-list li.item'
  form.selectors.title = 'a'
  form.selectors.link = 'a'
  form.selectors.date = '.date'
  ElMessage.success('已套用示例选择器')
}

function resetTest() {
  testError.value = ''
  testWarn.value = ''
  testOk.value = false
  items.value = []
  stats.value = { matched: 0, kept: 0, overflow: 0, noTitle: 0, noLink: 0, noDate: 0, miss: { title: 0, link: 0, date: 0 }, badSelectors: [] }
  finalUrl.value = ''
  usedEncoding.value = ''
}

/**
 * 抓取失败时该说什么。**不同的失败要指向不同的下一步** ——
 * 一句笼统的"抓取失败"用户只能反复重试。
 */
function fetchErrorText(res) {
  const base = (res && res.error) || '未知原因'
  switch (res && res.kind) {
    case 'timeout':
      return `抓取失败：${base}。可以稍后再试；如果一直这样，多半是校园网外访问不了这个地址。`
    case 'http':
      return `抓取失败：${base}。这个地址可能要登录、或者不允许直接访问 —— 换一个公开的列表页试试。`
    case 'protocol':
      return `抓取失败：${base}`
    case 'network':
      // 断流（C3）：主进程那句正文已经说清"不完整、没当成成功"，这里只补下一步。
      // 其余新 kind（host / too-large / blocked / rate-limit）的正文本身就是
      // 一整句带动作的话，落到下面的 default 原样显示即可，不叠第二句。
      return `抓取失败：${base}。稍后再试；如果反复如此，这个地址可能对校外或非浏览器访问不稳定。`
    case 'redirect':
      return `抓取失败：${base}。作者链接可能是个需要脚本跳转的中间页，直接填最终那个列表页地址。`
    case 'env':
      return base
    default:
      return `抓取失败：${base}`
  }
}

/** 解析失败时该说什么 —— 同样是分 kind 的下一步 */
function extractErrorText(res) {
  const base = (res && res.error) || '未知原因'
  switch (res && res.kind) {
    case 'selector':
      // extractItems 已经写明了是「条目行」写错、错在哪，这里不再套一层
      // "选择器写法有问题：" —— 两句话叠起来只会把关键信息挤到后半截
      return base
    case 'empty':
      return `${base}。打开那个页面、右键「检查」，看看一条条目外层真正的标签和类名是什么，照着改「条目行」。`
    case 'empty-page':
      return `${base}。如果这个地址在浏览器里也不是列表页，换一个地址。`
    case 'rule':
      return base
    default:
      return base
  }
}

/** 结果里那些"计数不为零但不算失败"的项，逐条说清楚 */
function buildWarn(res) {
  const s = res.stats || {}
  const parts = []
  if (s.noTitle) parts.push(`${s.noTitle} 条没读出标题`)
  if (s.noLink) parts.push(`${s.noLink} 条没读出链接`)
  if (s.noDate) parts.push(`${s.noDate} 条日期没识别出来（日期写法和「日期写法」一栏对不上时会这样）`)
  const miss = s.miss || {}
  if (miss.title) parts.push(`「标题」选择器有 ${miss.title} 行没匹配到`)
  if (miss.link) parts.push(`「链接」选择器有 ${miss.link} 行没匹配到`)
  if (miss.date) parts.push(`「日期」选择器有 ${miss.date} 行没匹配到`)
  if (s.badSelectors && s.badSelectors.length) {
    parts.push(`这些选择器写法不对：${s.badSelectors.join('、')}`)
  }
  return parts.length ? '取到了条目，但有几处要你看一眼：' + parts.join('；') + '。' : ''
}

/**
 * 一次测试跑完后的收尾。**每条出路都要走到这里**，包括"规则没填全"那条 ——
 * 它在 fetch 之前就返回了，如果不收尾，那种失败的结果块同样落在折叠线下面。
 */
async function finishTest() {
  testing.value = false
  await nextTick()
  const el = resultRef.value
  if (!el) return
  // 结果在表单下面，而弹窗一屏常常放不下整个表单 —— 不滚过去的话，
  // 用户点了「测试抓取」看到的是"什么都没发生"，而失败原因（甚至是"抓到了 12 条"）
  // 就在下面几行。这一条必须由代码保证，不能指望用户自己想到去滚动。
  el.scrollIntoView({ block: 'nearest' })
  // 「最近」这一档对一行高的提示够用；结果块比可视区还高时，它会把最要紧的
  // 摘要那一行顶出上边界，所以再看一眼顶端是不是还在。
  const box = el.parentElement
  if (box && el.getBoundingClientRect().top < box.getBoundingClientRect().top) {
    el.scrollIntoView({ block: 'start' })
  }
}

async function runTest() {
  resetTest()
  const v = validateRule({ listUrl: form.listUrl, selectors: plainSelectors() })
  if (!v.ok) {
    testError.value = v.error
    await finishTest()
    return
  }
  testing.value = true
  try {
    const res = await fetchFeedPage({ url: String(form.listUrl).trim(), encoding: form.encoding })
    if (!res || res.ok === false) {
      testError.value = fetchErrorText(res)
      return
    }
    // 抓回来的**最终**地址才是相对链接的基准（列表页常有跳转）
    finalUrl.value = res.url
    usedEncoding.value = res.encoding
    const ex = extractItems(res.html, { listUrl: res.url, selectors: plainSelectors(), dateFormat: form.dateFormat }, res.url)
    if (!ex.ok) {
      testError.value = extractErrorText(ex)
      return
    }
    items.value = ex.items
    stats.value = ex.stats
    testOk.value = true
    const warns = []
    if (res.truncated) warns.push('这页太大，只读了最前面一段（列表通常在靠前的位置，一般不影响）')
    const w = buildWarn(ex)
    if (w) warns.push(w)
    testWarn.value = warns.join(' ')
  } catch (err) {
    // ebridge 只在"非桌面端"返回 {ok:false}，正常不会抛；抛了就是真出了别的问题
    testError.value = '测试抓取出错：' + ((err && err.message) || '未知原因')
  } finally {
    await finishTest()
  }
}

async function onSubmit() {
  if (!formRef.value) return
  try {
    await formRef.value.validate()
  } catch (_) {
    return // 必填项还没填全，错误已经标在字段下面了
  }
  // 引擎与界面用**同一份**判定（extract.js 的 validateRule）：不各写一套，
  // 否则"界面放行、引擎不收"是最难查的一种缺陷
  const v = validateRule({ listUrl: form.listUrl, selectors: plainSelectors() })
  if (!v.ok) {
    ElMessage.error(v.error)
    return
  }
  saving.value = true
  try {
    emit('submit', plainPayload())
    visible.value = false
  } finally {
    saving.value = false
  }
}

function open() {
  resetTest()
  visible.value = true
}

// runTest 也暴露出去：列表页那枚「测试抓取」按钮走的是同一条路 ——
// 打开弹窗并立刻跑一次，不在列表上另写一份抓取逻辑
defineExpose({ open, runTest })
</script>

<style scoped>
.fs-tip { margin-bottom: 14px; }

.fs-sec {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-2);
  letter-spacing: 0.5px;
  margin: 10px 0 12px;
  padding-top: 8px;
  border-top: 1px solid var(--line-2, #f0f0f0);
  white-space: nowrap;
}
.fs-sec__hint { font-weight: 400; color: var(--text-3); }

.fs-help { font-size: 12px; color: var(--text-3); line-height: 1.6; }
/* 跟在开关后面的说明：同一行、与开关留一点距离 */
.fs-inline { margin-left: 10px; }
/* 左边缩进由 LABEL_W 通过内联 marginLeft 给（与 label-width 同一个常量） */
.fs-help--row { margin: -12px 0 6px 0; }

.fs-example {
  border: 1px solid var(--line-2, #f0f0f0);
  border-radius: var(--r-sm, 8px);
  padding: 10px 12px;
  /* 左边缩进同上：由 LABEL_W 给 */
  margin: 0 0 12px 0;
  background: var(--card-2, #fafafa);
}
.fs-example__head { font-size: 12px; color: var(--text-2); margin-bottom: 6px; }
.fs-example__code {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-2);
  white-space: pre;
  overflow: auto;
}
.fs-example__row { display: flex; align-items: center; gap: 8px; margin-top: 6px; }
.fs-example__note { font-size: 12px; color: var(--text-3); }

.fs-test { display: flex; align-items: center; gap: 10px; margin: 4px 0 12px; }
.fs-test__hint { font-size: 12px; color: var(--text-3); }

.fs-result { margin-top: 10px; }
.fs-result--ok { border: 1px solid var(--line-2, #f0f0f0); border-radius: var(--r-sm, 8px); padding: 10px 12px; }
.fs-sum { display: flex; align-items: baseline; gap: 10px; }
.fs-sum__ok { font-size: 13px; font-weight: 600; color: var(--text-1); }
.fs-sum__warn { font-size: 12px; color: var(--el-color-warning, #e6a23c); }
.fs-sum__meta { font-size: 12px; color: var(--text-3); margin-top: 4px; word-break: break-all; }

.fs-items { list-style: none; margin: 8px 0 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.fs-item { display: flex; align-items: baseline; gap: 10px; font-size: 13px; }
.fs-item__date { flex: none; width: 96px; color: var(--text-3); font-size: 12px; }
.fs-item__title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text-1); }
.fs-item__nolink { flex: none; font-size: 12px; color: var(--text-3); }
.fs-more { font-size: 12px; color: var(--text-3); margin-top: 6px; }
</style>
