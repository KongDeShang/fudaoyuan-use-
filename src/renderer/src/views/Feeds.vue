/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="feeds-view">
    <div class="page-header">
      <h2 class="page-title">信息采集</h2>
      <div v-if="canEdit" class="header-actions">
        <!-- 「立即检查」（批次八 · 10b）：不看档位、不等定时，点了就现在跑一轮。
             它出现的理由与 10a 的「测试抓取」一样 —— 一个只在后台悄悄跑的
             功能，用户没有任何办法确认它还活着。 -->
        <el-button :loading="checking" @click="checkNow">立即检查</el-button>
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

      <!-- 自动检查现在到底有没有在跑（批次八 · 10b）。
           这一行不是装饰：定时抓取是一个**看不见**的功能，没有它的话
           "在跑"和"早就停了"在界面上完全一样。 -->
      <div class="feeds-auto" :class="{ 'feeds-auto--off': !autoOn }">
        <el-icon class="feeds-auto__icon"><AlarmClock /></el-icon>
        <span class="feeds-auto__text">{{ autoStatus }}</span>
      </div>
    </el-card>

    <!-- 采集到的新条目（批次八 · 10b）。
         「新增条目才提醒」在这里落地：没有新条目时这一整块不出现，
         而不是留一个空列表天天告诉用户"没有新的"。 -->
    <el-card v-if="items.length" shadow="hover" class="feeds-items-card">
      <div class="feeds-sec-title">
        采集到的新条目
        <span class="feeds-sec-title__count">{{ items.length }} 条</span>
        <span v-if="pendingCount" class="feeds-sec-title__pending">其中 {{ pendingCount }} 条还没处理</span>
      </div>
      <div class="feeds-notices">
        <div v-for="it in shownItems" :key="it.id" class="feeds-notice">
          <el-tag size="small" :type="STATUS_TAG[it.status] || 'info'" effect="plain" class="feeds-notice__tag">
            {{ ITEM_STATUS_LABELS[it.status] || '待处理' }}
          </el-tag>
          <span class="feeds-notice__date">{{ it.date || '无日期' }}</span>
          <span class="feeds-notice__title" :title="it.title">{{ it.title }}</span>
          <span class="feeds-notice__from">{{ it.sourceName || '（来源已删除）' }}</span>

          <!-- 三个动作（批次八 · 10c）。只在**待处理**的行上出现：
               下面那句注解说「待处理」就是还没有对它做过任何处置，给已经处理过的行
               留两个按钮，用户会以为自己没点成功。
               归档走的是「分类留空 + 一条直达未分类那一格的链接」，所以处理完的行
               给的是「在政策库」。 -->
          <template v-if="canEdit && !isActioned(it)">
            <el-button link size="small" @click="ignoreItem(it)">忽略</el-button>
            <!-- 归档不挂条件：「没有标题的条目不能归档」这件事，采集侧根本产生
                 不出来（extract 的兜底链是 标题 → 行里第一个链接 → 整行的文字，
                 不存在标题为空的条目），所以这里没有"这条不能归档"那种分支。
                 真正的判据只有一处，在 archiveFeedItem 里；万一哪天它拒了，
                 提示条会把原因说出来，而不是让用户对着一行少了按钮的界面猜。
                 loading 是 10d 才有的：归档现在要等网络（抓原文页 + 下附件），
                 转一下是把"正在发生"告诉用户 —— 不然一个不动的按钮看上去就是没点上。 -->
            <el-button
              link
              size="small"
              type="primary"
              :loading="archiving.has(it.id)"
              @click="archiveItem(it)"
            >归档</el-button>
          </template>
          <template v-else-if="it.status === 'archived'">
            <router-link
              v-if="policyHref(it)"
              class="feeds-notice__link"
              :to="policyHref(it)"
            >在政策库</router-link>
            <span v-else class="feeds-notice__nohint">归档的记录已从政策库删除</span>
          </template>

          <a v-if="safeUrl(it.url)" class="feeds-notice__link" :href="safeUrl(it.url)" target="_blank" rel="noopener">只看原文</a>
          <span v-else class="feeds-notice__nourl">没有链接</span>
        </div>
      </div>
      <div v-if="items.length > shownItems.length" class="feeds-more">
        这里只列了最近 {{ shownItems.length }} 条，下面还有 {{ items.length - shownItems.length }} 条。
      </div>
      <div class="feeds-notice-note">
        同一条通知只会在第一次见到它时出现在这里；之后再检查同一页，即使页面有改动，
        已经列过的也不会重复出现。「待处理」表示你还没有对它做过任何处置 ——
        「归档」把它送进政策库（分类留空，点「在政策库」去归到某一类），
        「忽略」只是留在这一页标一下。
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
            <div class="feeds-item__sched">
              <el-tag size="small" :type="record.enabled ? 'success' : 'info'" effect="plain">
                {{ record.enabled ? '自动检查' : '仅手动' }}
              </el-tag>
              <!-- title 上是**原始那句**（对方返回 403 / 超时…），行里留的是
                   能做的动作（10e）—— 建议按类给，理由见 schedText 与 failAdvice -->
              <span
                class="feeds-item__sched-text"
                :class="{ 'is-fail': isFailing(record) }"
                :title="record.lastError || ''"
              >{{ schedText(record) }}</span>
            </div>
          </div>
          <div v-if="canEdit" class="feeds-item__actions">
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
        <template v-if="canEdit" #action><el-button type="primary" @click="openAdd">新增采集源</el-button></template>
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
import { computed, inject, nextTick, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { useAppStore } from '../stores/appStore'
import { safeUrl } from '../utils/safeUrl'
// 抓取失败的原因由主进程写（"对方站点改了 / 超时"），Electron 会给它套一层壳，
// 直接摆到提示条上用户看不懂 —— 统一在这里剥壳（见 utils/ipcError.js）
import { readableIpcError } from '../utils/ipcError'
import { useCrud } from '../utils/useCrud'
import EmptyState from '../components/feedback/EmptyState.vue'
import FeedSourceEditor from '../components/feeds/FeedSourceEditor.vue'
import { useFeature } from '../features/useFeature'
import { ITEM_STATUS_LABELS, describeCheck, isActioned } from '../utils/feeds/increment'
import { scheduleSummary, FAIL_ALERT_STREAK, failAdvice } from '../utils/feeds/runCheck'
import { hasAutoSources } from '../utils/feeds/autoCheck'
import { netEnabled } from '../utils/netAccess'
import { archiveFeedItem, ignoreFeedItem, archivedPolicyOf, POLICY_UNCLASSIFIED_TO } from '../utils/feeds/archive'
import { enrichPolicyRecord, enrichSummary } from '../utils/feeds/enrich'
import { canWriteRecords } from '../features/accessControl'

/**
 * 信息采集。
 *
 * 10a 做的是**配规则**（地址 + 选择器 + 编码）与**验规则**（测试抓取）；
 * 10b 补上**自动检查**（定时抓取 + 增量检测）以及抓回来之后**看得到**：
 * 新条目列表、每条源的检查状态、一个不看档位也能用的「立即检查」。
 *
 * 「默认不装任何源」是计划里写死的取舍，落到这里就是：新库里 feedSources
 * 是空数组，列表首屏是空状态而不是一份示例源。理由见空状态的说明文案。
 */
const store = useAppStore()
// 普通学生浏览身份只读：不显示新增源、立即检查、测试抓取、编辑、删除等写入口
const canEdit = computed(() => canWriteRecords({ collection: 'feedSources' }))

/**
 * 心跳的持有者在 App.vue（批次八 · 10b）—— 它必须在**别的页也开着**的时候走，
 * 挂在这么个页面组件上等于"用户离开采集页就停止检查"。这里注入同一份实例，
 * 「立即检查」走的就是那条路（同一份重入守卫、同一份写库逻辑），
 * 而不是在页面里再走一遍 runDueChecks。
 *
 * 注入不到时**不抛**：这个页面在单测与故事页里会被单独挂载。注入不到就
 * 退化成"点了没反应"是不能接受的，所以 checkNow 里会对 null 明说一句。
 */
const feedAutoCheck = inject('feedAutoCheck', null)
const checking = ref(false)
/**
 * 正在归档的那些条目 id（10d 起归档要等网络：抓原文页、下附件）。
 *
 * 是个集合而不是一个布尔：归档是**一行一行**的事，用布尔会把整页的归档按钮
 * 一起转起来。它同时兼作重入锁 —— 同一条被点两次时第二次直接返回，不然
 * 会白抓两遍网络（记录那一步 archiveFeedItem 自己挡得住重复，
 * 但"点两下抓两遍原文页"是白花的带宽）。
 */
const archiving = ref(new Set())

/**
 * 档位（批次八 · 10b）。同样**先解构再进模板**：`useFeature` 返回的是一组
 * computed ref，模板只自动解包顶层的 —— 写成 `autoFetch.level` 永远是那个对象，
 * 等于门控没写。判定看 `level === 'full'`，不看 `ok`：基础版的 `ok` 仍是 true
 * （手动检查可用），按 ok 判会显示成"自动检查已开启"而其实没有钟在走。
 */
const { level: autoFetchLevel, upgradeHint: autoFetchHint } = useFeature('policy.autoFetch')
const canAuto = computed(() => autoFetchLevel.value === 'full')

/** 条目列表上那个状态标签的颜色。四个状态都在，缺的退回 info */
const STATUS_TAG = { new: 'primary', notified: 'warning', archived: 'success', ignored: 'info' }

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
    // 自动检查那几栏（10b）。lastChecked 是**只读**的，带进表单只为了在弹窗里
    // 显示"上次什么时候检查的" —— 提交时不会回写（见编辑器的 plainPayload），
    // 否则用户一保存就会把它们刷成表单打开那一刻的旧值。
    enabled: record.enabled === true,
    intervalDays: record.intervalDays,
    lastChecked: Number(record.lastChecked) || 0,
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
  subject: '采集源',
  describe: (r) => r.name,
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
    // deleted 不写：让它走 useCrud 的默认提示（带采集源名字 + 撤销入口）。
    // 「采集源已删除」不说是哪一条，列表里连着删两条时看不出刚删的是谁。
    confirm: '删除这条采集源？已经采过的内容不受影响，只是不再按它抓取。'
  }
})

const sources = computed(() =>
  [...(store.feedSources || [])].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'zh'))
)

/** 新条目：最近发现的排前面。**不过滤状态** —— 还没处理过的和已经归过档的都列出来，
 *  用户才不会觉得"我明明归档过的东西怎么还在这儿"（归档后它仍在，只是标着已归档）。 */
const items = computed(() =>
  [...(store.feedItems || [])].sort((a, b) => Number(b.firstSeen || 0) - Number(a.firstSeen || 0))
)

/** 列表最多显示这么多条。再多就把页面撑成一面墙，而这里本来就是个速览 */
const ITEM_LIMIT = 50
const shownItems = computed(() => items.value.slice(0, ITEM_LIMIT))
// 「还没处理」的口径只有一处：increment.js 的 isActioned（已归档/已忽略＝处理过了）。
// 这里原先写的是 `status === 'new'`，与那一处**是同一个意思的两种写法** ——
// 多一个状态（比如 10c 之后的"已提醒"）就会有一处跟着错。
const pendingCount = computed(() => items.value.filter((i) => !isActioned(i)).length)

/** 有自动检查在跑的源有几条 */
const autoCount = computed(() => (store.feedSources || []).filter((s) => s.enabled).length)

/**
 * 自动检查现在到底有没有在跑。**四种状态四句话** ——
 * "档位不够"、"开了但没有源"、"外部网络关着"、"在跑"，在界面上是四种完全
 * 不同的处置：升级、去开一条、去设置里打开开关、什么都不用做。
 * 说成同一句"自动检查"就全都说不清了。
 *
 * 第四种（外部网络关着）是批次八加进来的：开关关着时后台检查会停下来
 * （见 utils/feeds/autoCheck.js 的 run），而那件事**用户从界面上看不出来**
 * —— 不写这一句，他看到的就是"自动检查开着一整天没抓过任何东西"。
 */
const autoOn = computed(() => canAuto.value && hasAutoSources(store.feedSources) && netEnabled())

const autoStatus = computed(() => {
  if (!canAuto.value) {
    return `${autoFetchHint.value || '当前版本不提供自动检查'}。现在可以随时点右上角「立即检查」手动跑一轮。`
  }
  if (!hasAutoSources(store.feedSources)) {
    return '自动检查已开启，但还没有哪条源打开了它 —— 到下面的「编辑规则」里把「自动检查」打开。'
  }
  if (!netEnabled()) {
    return '自动检查已开启，但设置里的「连接外部网络」是关闭的，还没有真正抓过 —— 到「设置 → 模型与联网」打开开关，或点右上角「立即检查」单独放行这一次。'
  }
  const next = nextDueText.value
  return `自动检查已开启：${autoCount.value} 条源按各自频率检查${next}。`
})

/** 最近的一条"下一次什么时候"。没有到期的就什么都不说 */
const nextDueText = computed(() => {
  const list = (store.feedSources || []).filter((s) => s.enabled)
  if (!list.length) return ''
  const soonest = list.reduce((best, s) => {
    const t = Number(s.lastChecked) || 0
    if (!t) return best // 从没检查过的会立刻跑，不用等
    const due = t + Number(s.intervalDays || 1) * 86400000
    return best == null || due < best ? due : best
  }, null)
  if (soonest == null) return '（刚配好，马上会跑一次）'
  const mins = Math.round((soonest - Date.now()) / 60000)
  if (mins <= 0) return '（有源已到期，马上会跑）'
  if (mins < 60) return `，约 ${mins} 分钟后下一次`
  const hours = Math.round(mins / 60)
  return hours < 48 ? `，约 ${hours} 小时后下一次` : `，约 ${Math.round(hours / 24)} 天后下一次`
})

/**
 * 这条源是不是"连续抓不到"了（阈值见 runCheck.js 的 FAIL_ALERT_STREAK）。
 *
 * 单独一个函数，是因为**同一件事**有两个用处：那句话说什么（schedText）、
 * 以及那行字要不要变成警告色。判据写在两处的话，迟早会出现"说的是警告、
 * 颜色却还是灰的"，而那种不一致没人会去查。
 */
function isFailing(record) {
  return !!record.enabled && (Number(record.failStreak) || 0) >= FAIL_ALERT_STREAK
}

/**
 * 一条源现在的检查状态。**失败要说出来** ——
 * 一条连续抓不到的源在列表上必须看得出来，否则"规则过期了"和"一切正常"
 * 长得一模一样，而用户会一直以为通知还在进来。
 *
 * 说什么由 failAdvice 决定（10e）：以前这里写死一句「请重新测试规则」，
 * 而被反爬挡下来的源改规则是没有用的 —— 规则本来就没写错。原始那句
 * `lastError` 挂在 title 上给想知道细节的人看，行里留的是**能做的动作**。
 */
function schedText(record) {
  if (isFailing(record)) {
    return `已连续 ${Number(record.failStreak) || 0} 次抓不到 · ${failAdvice(record.lastFailKind)}`
  }
  if (!record.enabled) {
    return record.lastChecked
      ? `只手动检查 · 上次 ${new Date(record.lastChecked).toLocaleString('zh-CN')}`
      : '只手动检查 · 还没检查过'
  }
  return scheduleSummary(record)
}

/**
 * 「立即检查」：现在就去把每一条配好的源抓一遍。
 *
 * **不看间隔、不看「自动检查」那个开关** —— 按钮上写着"立即"，回一句
 * "还没到期"是说不通的。`enabled:false` 那一档在界面上写的是「仅手动」，
 * 也就是"只在你点名的时候抓"，所以它也该被抓。定时那一侧才克制（见
 * runCheck.js 的 isDue / checkableSources 两个名单）。
 *
 * 结果当场说出来：四种结果在界面上是四种不同的话（见 increment.js 的
 * describeCheck），说成一句"检查完成"就又把"没抓到"和"没有新的"混成一件事了。
 */
async function checkNow() {
  if (!feedAutoCheck) {
    // 注入不到只可能是这个页面被单独挂载（测试/演示）。**明说**，不静默 ——
    // 静默的话按钮看起来能用，点了什么都不发生。
    ElMessage.warning('检查器没接上，请从首页打开应用后再试')
    return
  }
  checking.value = true
  try {
    const summary = await feedAutoCheck.checkNow()
    if (!summary || !summary.ran) {
      ElMessage.info(
        (store.feedSources || []).length
          ? '这些源都还没填完整（要么缺地址，要么缺「条目行」），先去补上。'
          : '还没有配置采集源，先新增一条。'
      )
      return
    }
    if (summary.added > 0) {
      ElMessage.success(describeCheck('added', { count: summary.added }))
    }
    for (const f of summary.failed || []) {
      ElMessage.warning(`${f.name || '采集源'}：${describeCheck('failed', { error: f.error })}`)
    }
    // 跑了但一条新的都没有：把"页面没变"和"变了但没有新的"分开说。
    // 这两句都必须说出来 —— 用户点了按钮，总得知道刚才那一下换回了什么。
    if (!summary.added && !(summary.failed || []).length) {
      const kinds = [...new Set((summary.results || []).map((r) => r.outcome))]
      ElMessage.info(kinds.map((k) => describeCheck(k)).join('；') || '检查完成')
    }
  } catch (err) {
    ElMessage.error('检查出错：' + readableIpcError(err))
  } finally {
    checking.value = false
  }
}

/**
 * 归档一条（批次八 · 10c）：在政策库里建一条记录，再补抓正文与附件（10d）。
 *
 * 落点是**未分类**那一格（判据与理由见 utils/feeds/archive.js 的文件头）——
 * 提示里就不说"已归档"这种听着像完事了的说法，而是说清它落在哪儿、以及
 * 下一步要做什么（去归类）。用户点完看不到分类的话，下一次他会自己把
 * 未分类当成"归档没生效"。
 *
 * 两段是**分开**的，顺序也不能换（理由见 utils/feeds/enrich.js 的文件头）：
 * 先落记录（同步、一定成功），再去原文页补正文与附件（异步、可能失败）。
 * 补全失败不改结果 —— 提示条照旧说"已归档"，只是后面跟一句没抓到什么；
 * 那句话同时也写进了记录的备注，用户过几天回来能在详情里看到。
 */
async function archiveItem(it) {
  if (archiving.value.has(it.id)) return // 同一条点了两次：第二次什么都不做，别再抓一遍
  const res = archiveFeedItem(store, it, { sourceName: it.sourceName })
  if (!res.ok) {
    ElMessage.warning(res.reason || '这条归档失败')
    return
  }
  if (res.already) {
    ElMessage.info('这条已经归档过了，点右边的「在政策库」能找到它')
    return
  }
  // 记录已经进库了，后面这一步只是"锦上添花"，所以先把它说出来 ——
  // 万一补抓这一步卡住（学校站点慢），用户也不该觉得点下去什么都没发生。
  archiving.value.add(it.id)
  try {
    const rich = await enrichPolicyRecord(store, res.record, it, { sourceName: it.sourceName })
    ElMessage.success(`已归档到政策库的「未分类」：${it.title}${enrichSummary(rich)}`)
  } finally {
    archiving.value.delete(it.id)
  }
}

/** 忽略一条：留在列表里，只是不再算「待处理」 */
function ignoreItem(it) {
  ignoreFeedItem(store, it)
  ElMessage.success('已忽略：不会再提醒，也不再算待处理')
}

/**
 * 「在政策库」那条链接该指向哪 —— 只在库里那条记录还在时才给。
 *
 * 用户完全可能在政策库里把归档进来的那条删掉（比如发现重复了、或者不想要）。
 * 那时候条目上还留着「已归档」，链接照给的话点过去落在「未分类」那一格，
 * 那儿什么都没有 —— 一个点了没用的按钮，和"归档没生效"长得一样。
 * 所以记录没了就不给链接，照实说这条已经不在库里了。
 */
function policyHref(it) {
  return archivedPolicyOf(store, it) ? POLICY_UNCLASSIFIED_TO : null
}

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
.feeds-view { max-width: var(--content-max-wide); margin: 0 auto; }
.feeds-intro { margin-bottom: 12px; }
.feeds-intro__text { font-size: 13px; color: var(--text-2); line-height: 1.7; }

/* 自动检查的状态行。关着的时候整体压暗一点 —— 颜色是"它在不在跑"最快的读法 */
.feeds-auto {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--line-2, #f0f0f0);
  font-size: 13px;
  color: var(--text-2);
}
.feeds-auto--off { color: var(--text-3); }
.feeds-auto__icon { flex: none; font-size: 15px; }
.feeds-auto__text { line-height: 1.6; }

.feeds-items-card { margin-bottom: 12px; }
.feeds-sec-title {
  display: flex;
  align-items: baseline;
  gap: 10px;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-1);
  margin-bottom: 10px;
}
.feeds-sec-title__count { font-size: 13px; font-weight: 400; color: var(--text-3); }
.feeds-sec-title__pending { font-size: 12px; font-weight: 400; color: var(--el-color-primary, #409eff); }

.feeds-notices { display: flex; flex-direction: column; gap: 2px; }
.feeds-notice {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 6px 8px;
  border-radius: var(--r-sm, 8px);
  font-size: 13px;
}
.feeds-notice:hover { background: var(--card-2, #fafafa); }
.feeds-notice__tag { flex: none; }
/* 日期定宽，列才看得齐；比来源定宽更值得，因为按日期竖着扫是最常用的读法 */
.feeds-notice__date { flex: none; width: 96px; font-size: 12px; color: var(--text-3); }
.feeds-notice__title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text-1); }
.feeds-notice__from { flex: none; max-width: 140px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; color: var(--text-3); }
.feeds-notice__link { flex: none; font-size: 12px; color: var(--accent); text-decoration: none; }
.feeds-notice__link:hover { text-decoration: underline; }
.feeds-notice__nourl { flex: none; font-size: 12px; color: var(--text-3); }
/* 顶替按钮位置的那句说明（「归档的记录已从政策库删除」）。
   它占的是「在政策库」那条链接的位置，所以尺寸、外边距都跟着链接走 ——
   不然已归档的行和没归档的行在右侧会差开几个像素，看着像没对齐 */
.feeds-notice__nohint { flex: none; font-size: 12px; color: var(--text-3); }
.feeds-more { font-size: 12px; color: var(--text-3); margin-top: 8px; }
.feeds-notice-note { font-size: 12px; color: var(--text-3); line-height: 1.6; margin-top: 10px; }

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
.feeds-item__sched { display: flex; align-items: center; gap: 8px; margin-top: 6px; }
.feeds-item__sched-text { font-size: 12px; color: var(--text-3); }
/* 连续抓不到的那句要在这一行里**跳出来**：它左边是浅绿的「自动检查」标签，
   同字号同灰度并排的话，"这条源坏了"会被当成一句普通的排期说明读过去。
   颜色只加这一层 —— 措辞仍然只由 schedText / failAdvice 决定。 */
.feeds-item__sched-text.is-fail { color: var(--el-color-warning, #e6a23c); }
.feeds-item__actions { display: flex; gap: 4px; flex: none; }
</style>
