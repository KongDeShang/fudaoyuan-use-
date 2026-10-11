/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-drawer
    :model-value="modelValue"
    :title="record ? record.name || '（未命名赛事）' : '竞赛详情'"
    size="640px"
    @update:model-value="$emit('update:modelValue', $event)"
    @closed="onClosed"
  >
    <div v-if="record" class="cd">
      <!-- 计划里那句「详情页三样并列（类别徽标 / 查看通知文件 / 访问官网）」
           就是这一块。三块**等宽并排**，谁也不会被挤到下一屏去。 -->
      <div class="cd-three">
        <div class="cd-block">
          <div class="cd-block__title">竞赛类别</div>
          <template v-if="record.compClass">
            <div class="cd-class">
              <CompClassTag :code="record.compClass" />
            </div>
            <div class="cd-class__label">{{ classLabel }}</div>
          </template>
          <div v-else class="cd-none">这条记录没有填竞赛类别</div>
        </div>

        <div class="cd-block">
          <div class="cd-block__title">通知文件</div>
          <template v-if="record.notice">
            <div class="cd-file">
              <el-icon><Paperclip /></el-icon>
              <span class="cd-file__name" :title="record.notice.name">{{ record.notice.name }}</span>
            </div>
            <div class="cd-file__size">{{ sizeText(record.notice.size) }}</div>
            <div class="cd-block__actions">
              <el-button v-if="noticePresent" link size="small" @click="openNotice">用系统程序打开</el-button>
              <el-button v-if="noticePresent" link size="small" @click="revealNotice">打开所在文件夹</el-button>
              <el-button link size="small" :loading="busy" @click="pickNotice">替换文件</el-button>
              <el-button link size="small" type="danger" :loading="busy" @click="removeNotice">移除</el-button>
            </div>
            <!-- 这段**绝不能提「用系统程序打开」「打开所在文件夹」**：那两个按钮是
                 v-if="noticePresent"，文件不在本机时屏幕上根本没有它们。
                 只指那个真在的出口（「替换文件」一直在）。 -->
            <div v-if="!noticePresent" class="cd-warn">
              这个文件不在这台电脑上（附件不随备份导出；换台电脑或用备份恢复之后就会是这样）。
              本机没有这个文件，也就打不开它 —— 用「替换文件」重新挂一份，或者回原来那台电脑上处理。
            </div>
          </template>
          <template v-else>
            <div class="cd-none">这条记录没有挂通知文件</div>
            <div class="cd-block__actions">
              <el-button link size="small" :loading="busy" @click="pickNotice">上传通知文件</el-button>
            </div>
          </template>
          <input ref="fileInput" type="file" class="cd-hidden-input" @change="onNoticePicked" >
        </div>

        <div class="cd-block">
          <div class="cd-block__title">官网链接</div>
          <div v-if="!record.url" class="cd-none">这条记录没有填官网链接</div>
          <!-- 不是 http/https 的值**原样显示成文字**，不放 href：点了没反应也是缺陷，
               而且不该靠主进程的 will-navigate 去兜。与政策详情同一套口径。 -->
          <div v-else-if="safeRecordUrl">
            <a :href="safeRecordUrl" target="_blank" rel="noopener" class="cd-link">{{ record.url }}</a>
          </div>
          <div v-else class="cd-warn">
            「{{ record.url }}」不是一个 http/https 地址，不能直接打开（可编辑记录改正它）
          </div>
        </div>
      </div>

      <div class="cd-meta">
        <div class="cd-meta__row"><span class="cd-meta__k">级别</span><span>{{ record.level || '—' }}</span></div>
        <div class="cd-meta__row"><span class="cd-meta__k">主办方</span><span>{{ record.organizer || '未指定' }}</span></div>
        <div class="cd-meta__row"><span class="cd-meta__k">日期</span><span>{{ record.date || '—' }}</span></div>
        <div class="cd-meta__row">
          <span class="cd-meta__k">状态</span>
          <StatusBadge :label="record.status || '进行中'" :variant="record.status === '已结束' ? 'info' : 'warning'" />
        </div>
        <div v-if="record.notes" class="cd-meta__row"><span class="cd-meta__k">备注</span><span class="cd-meta__wrap">{{ record.notes }}</span></div>
      </div>

      <!-- 这个赛事的获奖名单。与页面上其他地方同一条口径：按**赛事名**对上
           （库里没有外键，comp_awards 记的就是名字，见 Comp.vue 的 compClassOf）。
           一条都没对上时如实说没有，不藏起这一节 —— 藏起来读起来像"这功能没有"。 -->
      <div class="cd-section">
        <div class="cd-section__title">这个赛事的获奖名单<span v-if="awards.length" class="cd-section__extra">{{ awards.length }} 人次</span></div>
        <div v-if="awards.length" class="cd-awards">
          <div v-for="a in awards" :key="a.id" class="cd-award">
            <AvatarChip :name="a.studentName" size="small" />
            <span class="cd-award__name">{{ a.studentName }}</span>
            <span v-if="a.authorOrder" class="cd-award__order">{{ a.authorOrder }}</span>
            <span class="cd-award__grade">{{ awardLabel(a) || '未填获奖等级' }}</span>
            <span class="cd-award__date">{{ a.date }}</span>
          </div>
        </div>
        <div v-else class="cd-none">还没有以「{{ record.name }}」登记的获奖记录</div>
      </div>
    </div>
  </el-drawer>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { useAppStore } from '../../stores/appStore'
import { logChangeTo } from '../../utils/operationLog'
import { confirmDanger } from '../../utils/confirmDanger'
import { readableIpcError } from '../../utils/ipcError'
import { safeUrl } from '../../utils/safeUrl'
import { sizeText, MAX_ATTACH_MB } from '../../utils/policy'
import { compClassLabel } from '../../utils/compClass'
import {
  addCompNotice, deleteCompNotice, listCompNotices, openCompNotice, revealCompNotice
} from '../../utils/ebridge'
import CompClassTag from './CompClassTag.vue'
import AvatarChip from '../input/AvatarChip.vue'
import StatusBadge from '../data-display/StatusBadge.vue'

/**
 * 赛事详情抽屉（批次七 · 7F）。
 *
 * 三样并列：类别徽标 / 通知文件 / 官网链接。
 *
 * ── 通知文件为什么不走 EditorModal ────────────────────────────────────
 * 弹窗表单里没有"文件"这一档字段，硬塞一个进去就得连 EditorModal 一起改 ——
 * 而那个组件是 24 个列表页共用的（任何一个缺陷都是全局的，7E 刚在它身上
 * 栽过两回）。文件本来就是"这条记录的一部分内容"，挂在看这条记录的地方
 * 才顺手，政策附件的「替换文件」也在同一个位置。
 *
 * ── 两件会静默坏掉的事，这里各有一道门闩 ─────────────────────────────
 *   ① 「文件不在这台电脑上」只在**真的读到过清单**之后才敢说。清单没读到
 *      （IPC 挂了）时一律当成"在"，否则每一条记录都会亮起这句警告，
 *      而真相只是某一问失败了。与 Policy.vue 的 filesKnown 同一条规矩。
 *   ② 落盘与改记录的顺序：上传/替换是**先落盘 → 再改记录 → 最后删旧文件**；
 *      移除是**先改记录 → 再删文件**。两边都让"失败"落在无害的那一侧 ——
 *      绝不允许出现"记录指着一个已经被删掉的文件"。
 */
const props = defineProps({
  modelValue: { type: Boolean, default: false },
  record: { type: Object, default: null }
})
// 只往上报"开关"这一件事：记录是**就地改**的（抽屉拿到的就是 store 里那条对象），
// 上传/替换/移除之后列表自己会跟着变，不需要再往上报一次"改过了"。
defineEmits(['update:modelValue'])

const store = useAppStore()

const fileInput = ref(null)
const busy = ref(false)
/** 本机现有的通知文件落盘名。`filesKnown` = 这一份是不是"真读到过" */
const presentFiles = ref([])
const filesKnown = ref(false)

const classLabel = computed(() => compClassLabel(props.record && props.record.compClass))
const safeRecordUrl = computed(() => safeUrl(props.record && props.record.url))

/**
 * 文件在不在本机。
 * 清单没读到过时返回 true（"不知道"不能说成"丢了"）—— 见文件头 ①。
 */
const noticePresent = computed(() => {
  const n = props.record && props.record.notice
  if (!n || !n.storedName) return false
  if (!filesKnown.value) return true
  return presentFiles.value.includes(n.storedName)
})

/** 这个赛事名下的获奖。按名字对，与页面上其他地方同一条口径 */
const awards = computed(() => {
  const name = props.record && props.record.name
  if (!name) return []
  return store.comp_awards
    .filter((r) => r.compName === name)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
})

function awardLabel(record) {
  return [record.awardLevel, record.awardGrade].filter(Boolean).join(' · ')
}

async function refreshFiles() {
  try {
    const list = await listCompNotices()
    presentFiles.value = Array.isArray(list) ? list : []
    filesKnown.value = true
  } catch (err) {
    // 失败时退回"不确定"，不是空集合 —— 否则整屏记录都会亮起"文件不在这台电脑上"
    console.error('[竞赛] 读取通知文件清单失败', err)
    filesKnown.value = false
  }
}

/**
 * 关掉时清掉"读过清单"这件事：下次打开若读失败，不能拿上一次的旧名单
 * 冒充这一次的答案（7E 政策页同一条）。
 */
function onClosed() {
  filesKnown.value = false
  presentFiles.value = []
}

// 换一条记录（点另一行）也要重新读清单：id 是那个"另一条"的判据。
// 抽屉是同一个实例复用的，只看 modelValue 会在"抽屉开着换记录"时留着上一份答案。
watch(
  [() => props.modelValue, () => props.record && props.record.id],
  ([open]) => { if (open) refreshFiles() },
  { immediate: true }
)

function pickNotice() {
  fileInput.value?.click()
}

/**
 * 上传 / 替换通知文件。顺序与 PolicyDetailDrawer 的「替换文件」一字不差：
 *   先落盘 → 再改记录 → 最后删旧文件。
 * 旧文件删失败只是多一份没人引用的文件（无害的那一侧）；反过来先删再改，
 * 一旦改记录失败，记录就指着一个已经不存在的文件了。
 */
async function onNoticePicked(e) {
  const input = e.target
  const f = input?.files && input.files[0]
  if (input) input.value = '' // 同一个文件连选两次也要能触发 change
  if (!f || !props.record) return
  if (f.size > MAX_ATTACH_MB * 1024 * 1024) {
    ElMessage.error(`文件过大：上限 ${MAX_ATTACH_MB}MB（这个文件 ${sizeText(f.size)}）`)
    return
  }

  busy.value = true
  let saved = null
  try {
    const buf = await f.arrayBuffer()
    const res = await addCompNotice({ name: f.name, buffer: new Uint8Array(buf) })
    if (!res || res.ok === false) {
      ElMessage.error('通知文件保存失败：' + (res?.error || '未知原因'))
      return
    }
    saved = res

    const record = props.record
    const oldStored = record.notice && record.notice.storedName
    const oldLabel = (record.notice && record.notice.name) || oldStored || ''
    record.notice = {
      name: saved.name,
      storedName: saved.storedName,
      ext: saved.ext,
      size: saved.size,
      addedAt: new Date().toISOString()
    }
    // 附件换了是**数据改动**，要留痕。不带 before/after 的字段差异：两侧都是
    // 对象时 diff 只会把两份 JSON 截成 300 字糊在日志里，人读不出来；
    // "文件名换成什么了"这句话才是答案。
    logChangeTo(store, {
      collection: 'comp',
      action: oldStored ? '替换通知文件' : '上传通知文件',
      after: { name: record.name },
      extra: { detail: `通知文件：${oldLabel || '（无）'} → ${saved.name}` }
    })
    store.markDirty('comp')

    if (oldStored) {
      try {
        const del = await deleteCompNotice({ storedName: oldStored })
        if (del && del.removed === false) ElMessage.info('旧通知文件早就不在本机了')
      } catch (err) {
        console.error('[竞赛] 旧通知文件删除失败', err)
        ElMessage.warning('已换上新的，但旧文件没删掉：' + readableIpcError(err))
      }
    }
    ElMessage.success(oldStored ? `已替换为：${saved.name}` : `已上传：${saved.name}`)
    await refreshFiles()
  } catch (err) {
    // 记录没改动过（改动在所有可能失败的动作之后），但新文件可能已经落盘了
    if (saved && saved.storedName) {
      try { await deleteCompNotice({ storedName: saved.storedName }) } catch (_) {}
    }
    ElMessage.error('保存失败：' + readableIpcError(err))
  } finally {
    busy.value = false
  }
}

/**
 * 移除通知文件。顺序与上面**相反**：先改记录 → 再删文件。
 * 记录不再引用它之后，删失败只是多一份没人引用的文件；
 * 反过来先删，一旦改记录失败，"记录指着一个已删除的文件"就是我们最不想有的状态。
 */
async function removeNotice() {
  const record = props.record
  const n = record && record.notice
  if (!n) return
  // 「移除」在界面上就紧挨着「替换文件」，两个都是小号按钮 —— 点错一下
  // 通知文件就没了，而文件删除**不进回收站**，重新拿到只能回原处重下。
  // 所以这里先问一句，并把文件名写进标题里（同一屏上可能开着好几条记录）。
  if (!await confirmDanger(
    `将把「${n.name || n.storedName}」从这条赛事记录上移除，本机的那份文件也会一起删掉，`
    + '删除后无法恢复（不进回收站，操作日志也撤不回来）。',
    '确认移除通知文件')) return
  busy.value = true
  try {
    record.notice = null
    logChangeTo(store, {
      collection: 'comp',
      action: '移除通知文件',
      after: { name: record.name },
      extra: { detail: `通知文件：${n.name || n.storedName} → （无）` }
    })
    store.markDirty('comp')

    try {
      const del = await deleteCompNotice({ storedName: n.storedName })
      if (del && del.removed === false) ElMessage.info('这个文件早就不在本机了')
    } catch (err) {
      console.error('[竞赛] 移除时删文件失败', err)
      ElMessage.warning('已从记录上移除，但文件没删掉：' + readableIpcError(err))
    }
    ElMessage.success('已移除通知文件')
  } finally {
    busy.value = false
  }
}

async function openNotice() {
  try {
    // 主进程这一支要么 {ok:true} 要么抛，所以判"失败"只看异常；
    // 多写一个 res.ok === false 的分支是永远走不到的死路。
    await openCompNotice({ storedName: props.record.notice.storedName })
  } catch (err) {
    ElMessage.error('打开失败：' + readableIpcError(err))
  }
}

async function revealNotice() {
  try {
    await revealCompNotice({ storedName: props.record.notice.storedName })
  } catch (err) {
    ElMessage.error('打开文件夹失败：' + readableIpcError(err))
  }
}
</script>

<style scoped>
/* 三样并排。用 grid 而不是 flex，是为了让三块**真的等宽** ——
   "通知文件"那个块里文件名可能很长，flex 下它会挤扁旁边两块。 */
.cd-three {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 18px;
}
.cd-block {
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  padding: 12px;
  background: var(--card);
  min-width: 0;
}
.cd-block__title { font-size: 12px; color: var(--text-3); margin-bottom: 8px; }
/* 竖着排。横排在这 190px 出头的列里会**按字数随机折行**：
   「用系统程序打开 / 打开所在文件夹 替换文件 / 移除」—— 截图上一眼看得出
   那个断点是碰巧的。四个动作竖着排是"本来就该这样"，且以后标签再长也不会
   换一种断法。 */
.cd-block__actions { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; margin-top: 8px; }
.cd-block__actions :deep(.el-button + .el-button) { margin-left: 0; }
.cd-block__actions :deep(.el-button) { padding: 0 4px; height: auto; }

/* 徽标自己带了 margin-left: 8px（列表里要跟标题隔开），这里在第一列，去掉 */
.cd-class :deep(.comp-class-tag) { margin-left: 0; }
.cd-class__label { font-size: 13px; color: var(--text-2); margin-top: 6px; }

.cd-file { display: flex; align-items: center; gap: 6px; min-width: 0; }
.cd-file__name {
  font-size: 13px; color: var(--text-1);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.cd-file__size { font-size: 12px; color: var(--text-3); margin-top: 4px; }
.cd-link { font-size: 13px; word-break: break-all; }

.cd-none { font-size: 13px; color: var(--text-3); line-height: 1.6; }
/* 用 EP 自己的变量：深浅两套主题它都跟着变，不需要我们再维护一个色值 */
.cd-warn { font-size: 13px; color: var(--el-color-warning, #e6a23c); line-height: 1.6; margin-top: 6px; }
.cd-hidden-input { display: none; }

.cd-meta { display: flex; flex-direction: column; gap: 6px; }
.cd-meta__row { display: flex; gap: 10px; font-size: 13px; color: var(--text-2); align-items: center; }
.cd-meta__k { min-width: 68px; color: var(--text-3); flex: none; }
.cd-meta__wrap { white-space: pre-wrap; }

.cd-section { margin-top: 18px; }
.cd-section__title { font-size: 13px; font-weight: 600; color: var(--text-1); margin-bottom: 8px; }
.cd-section__extra { font-weight: 400; color: var(--text-3); margin-left: 8px; }
.cd-awards { display: flex; flex-direction: column; gap: 6px; }
.cd-award {
  display: flex; align-items: center; gap: 10px;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  font-size: 13px;
}
.cd-award__name { font-weight: 600; color: var(--text-1); }
.cd-award__order {
  font-size: 12px; color: var(--text-2);
  border: 1px solid var(--line);
  border-radius: 999px; padding: 1px 8px;
}
.cd-award__grade { color: var(--text-2); flex: 1; min-width: 0; }
.cd-award__date { color: var(--text-mute); font-size: 12px; }
</style>
