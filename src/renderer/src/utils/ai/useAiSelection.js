/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 选中文本 → 浮层（批次二 · 2C 的 DOM 层）。
 *
 * ── 这一层只干三件事 ────────────────────────────────────────────
 * 听 `mouseup`、算浮层该落在哪、把点中的动作交给 chatSession。
 * **判断选中了什么完全不在这一层**（在 selectionAsk.js），因为那是纯函数、
 * 可以逐条测；这里是 DOM 与坐标，测不了，所以越薄越好。
 *
 * ── 几个必须说清的决定 ──────────────────────────────────────────
 * · **不看 `selectionchange`**。它在拖动过程中每挪一个像素就触发一次，浮层会跟着
 *   手指抖；`mouseup` 一次到位，正是"用户已经选完了"的那一刻。
 * · **浮层要翻转**。选区贴着屏幕底部时往下弹会被裁掉，用户看到的是"点了没反应"。
 *   所以下方放不下就翻到选区上方，左右同样夹在视口里。
 * · **滚动 / Esc / 点别处都要收**。浮层是 fixed 定位的，页面一滚它就悬在半空，
 *   指的已经不是刚才那段字了 —— 那比不显示更坏。
 * · **点浮层上的按钮不能把选区弄没**。`mousedown` 默认会清掉文档选区，
 *   所以组件那边必须 `@mousedown.prevent`；这里再兜一层：按下时若目标在浮层内，
 *   就当没发生。
 */
import { ref, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { ElMessage } from 'element-plus'
import { useAppStore } from '../../stores/appStore'
import { selectionActions } from './selectionAsk'

/** 浮层与选区之间的间距 */
const GAP = 8
/** 视口边缘留的空隙（浮层不会贴着屏幕边） */
const EDGE = 8
/** 量出真实尺寸之前的占位尺寸，只用来算第一版位置 */
const GUESS = { width: 240, height: 36 }

export function useAiSelection() {
  const store = useAppStore()
  /** 浮层显示中？ */
  const visible = ref(false)
  /** 尺寸量好了没有 —— 没量好之前先藏着，免得浮层在屏幕上蹦一下 */
  const ready = ref(false)
  /** 浮层左上角（fixed 定位，单位 px） */
  const pos = ref({ left: 0, top: 0 })
  /** 选中了什么、能做什么（selectionActions 的结果） */
  const hit = /** @type {any} */ (ref(null))
  /** 浮层自己的 DOM，用来判"这一下是不是点在浮层上" */
  const barEl = /** @type {any} */ (ref(null))

  function hide() {
    visible.value = false
    ready.value = false
    hit.value = null
  }

  /** 把浮层夹在视口里；下方放不下就翻到选区上方 */
  /** @param {any} rect @param {any} size */
  function place(rect, size) {
    const vw = window.innerWidth
    const vh = window.innerHeight
    const w = size.width
    const h = size.height
    let left = rect.left + rect.width / 2 - w / 2
    left = Math.max(EDGE, Math.min(left, vw - w - EDGE))
    let top = rect.bottom + GAP
    if (top + h > vh - EDGE) {
      const above = rect.top - h - GAP
      // 上方也放不下（选区几乎占满一屏）时退回下方贴着底边 ——
      // 至少还看得见，比翻到屏幕外面强
      top = above >= EDGE ? above : Math.max(EDGE, vh - h - EDGE)
    }
    return { left, top }
  }

  /** 量一下当前选区的矩形；没有可用选区就返回 null */
  function selectionRect() {
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null
    const text = String(sel.toString() || '').trim()
    if (!text) return null
    const rect = sel.getRangeAt(0).getBoundingClientRect()
    // 被 `display:none` 之类藏起来的选区会量出全 0 的矩形，
    // 拿它定位会把浮层甩到左上角（0,0）—— 那看起来就像界面抽风
    if (!rect || (!rect.width && !rect.height)) return null
    return { text, rect }
  }

  async function onMouseUp(/** @type {any} */ e) {
    // 这一下是浮层自己收的，别重新判定（否则点完按钮浮层又弹回来一次）
    if (barEl.value && e.target && barEl.value.contains(e.target)) return
    const found = selectionRect()
    if (!found) { hide(); return }
    const result = selectionActions(found.text, {
      studentNames: store.studentNames || [],
      classes: store.classList || []
    })
    if (!result) { hide(); return }
    hit.value = result
    // 先按占位尺寸挂上去、藏着不显示；等它真的进了 DOM 再量一次真实尺寸并摆好位置。
    // 直接按占位尺寸显示的话，长按钮那几条会顶出右边界，随即跳回左边 ——
    // 浮层在屏幕上蹦一下，用户会以为点歪了。
    ready.value = false
    pos.value = place(found.rect, GUESS)
    visible.value = true
    await nextTick()
    if (!visible.value || !barEl.value) return
    pos.value = place(found.rect, {
      width: barEl.value.offsetWidth || GUESS.width,
      height: barEl.value.offsetHeight || GUESS.height
    })
    ready.value = true
  }

  function onScroll() { if (visible.value) hide() }
  function onKeydown(/** @type {any} */ e) { if (e.key === 'Escape' && visible.value) hide() }
  function onMouseDown(/** @type {any} */ e) {
    if (!visible.value) return
    if (barEl.value && e.target && barEl.value.contains(e.target)) return
    hide()
  }

  /** 点浮层上的动作 */
  async function run(/** @type {any} */ action) {
    if (!action) return
    hide()
    // 主动清掉选区：不清的话浏览器会一直高亮那段字，而我们已经把问题发出去了，
    // 用户以为"选了还没点完"
    window.getSelection()?.removeAllRanges()
    // 只有用户真的点中 AI 动作时才加载会话引擎；监听选区本身必须保持轻量。
    try {
      const { askSelected } = await import('./chatSession')
      return askSelected(action.text, { send: action.mode === 'send' })
    } catch (e) {
      // 失败要有提示，不能让用户以为"点了一下没反应"；具体原因进控制台。
      ElMessage.error('AI 助手打开失败，请重试')
      console.warn('[选区问 AI] 会话引擎加载失败：', e)
    }
  }

  onMounted(() => {
    document.addEventListener('mouseup', onMouseUp)
    document.addEventListener('mousedown', onMouseDown)
    // 捕获阶段听滚动：工作台的滚动容器是内层的 el-main，不挂捕获听不到
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onScroll)
    window.addEventListener('keydown', onKeydown)
  })
  onBeforeUnmount(() => {
    document.removeEventListener('mouseup', onMouseUp)
    document.removeEventListener('mousedown', onMouseDown)
    window.removeEventListener('scroll', onScroll, true)
    window.removeEventListener('resize', onScroll)
    window.removeEventListener('keydown', onKeydown)
  })

  return { visible, ready, pos, hit, barEl, run, hide }
}
