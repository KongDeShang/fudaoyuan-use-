/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="ob">
    <div class="ob-bg"><span class="glow g1"></span><span class="glow g2"></span><div class="grid"></div></div>

    <div class="ob-card">
      <transition :name="dir" mode="out-in">
        <div :key="step" class="ob-slide">
          <div class="ob-illu" v-html="steps[step].art"></div>
          <h2 class="ob-title">{{ steps[step].title }}</h2>
          <p class="ob-desc">{{ steps[step].desc }}</p>

          <!-- ① 认识你：称呼 / 学校（可跳过，写入 settings，与侧栏/设置页同一份数据） -->
          <div v-if="step === 0" class="ob-form">
            <input
              v-model="name"
              class="ob-input"
              maxlength="20"
              :placeholder="honorific === '老师' ? '称呼（例如：孔老师）' : '称呼（例如：张三）'"
              aria-label="称呼"
            >
            <input
              v-model="school"
              class="ob-input"
              maxlength="30"
              placeholder="学校（可留空）"
              aria-label="学校"
            >
          </div>

          <!-- ② 把学生名单装进来：两条路，都立即可用（J4 任务流）。
               C-2：班委端是三条路——导入本班名单 / 生成本班演示（40 人）/ 加入已有班级。 -->
          <div v-if="step === 1" class="ob-form ob-form--row">
            <button class="primary" @click="importStudents">导入{{ isCadre ? '本班名单' : '学生名单' }}</button>
            <button class="ghost" :disabled="demoBusy" @click="makeDemo">
              {{ demoBusy ? '生成中…' : (isCadre ? '生成本班演示数据' : '先生成演示数据看看') }}
            </button>
            <button v-if="isCadre" class="ghost" @click="joinMonitor">加入已有班级</button>
          </div>

          <!-- ④（可选）AI 与本地模型：体检 → 推荐档位 → 下载；挪到最后一步，且明说可选 -->
          <div v-if="step === 3" class="ob-scan">
            <p class="os-optional">
              可选：现在不装也能用规则问答（查学生、算统计、看预警）；
              装模型后增加复杂分析与自然语言改数据 —— 随时可在设置里下载。
            </p>
            <template v-if="scanning">
              <span class="os-hint">正在体检本机硬件…</span>
            </template>
            <template v-else-if="modelInfo">
              <div class="os-reco">
                <span class="os-chip">约 {{ modelInfo.ramText }} 内存</span>
                <span class="os-arrow">→</span>
                <span class="os-chip os-chip--rec">{{ modelInfo.name }}</span>
              </div>
              <button
                class="primary ob-scan__btn"
                :disabled="downloading || modelInfo.installed"
                @click="startDownload"
              >
                {{ modelInfo.installed ? '已就绪 · 开始使用' : (downloading ? '已开始下载…' : `下载推荐模型${modelInfo.sizeText || ''}`) }}
              </button>
              <p v-if="downloading" class="os-note">已在后台下载，可在「设置 → 模型与联网」查看进度</p>
            </template>
            <template v-else-if="unreachable">
              <p class="os-note">（浏览器预览无法体检，安装后可自动推荐档位）</p>
            </template>
          </div>
        </div>
      </transition>

      <div class="ob-dots">
        <span v-for="(s, i) in steps" :key="i" v-activate :class="['od', { on: i === step }]" @click="goStep(i)"></span>
      </div>

      <div class="ob-actions">
        <button class="ghost" @click="finish">跳过引导</button>
        <div class="spacer"></div>
        <button v-if="step > 0" class="ghost" @click="prev">上一步</button>
        <button v-if="step < steps.length - 1" class="primary" @click="next">下一步</button>
        <button v-else class="primary" @click="finish">开始使用</button>
      </div>
    </div>
  </div>
</template>

<script>
/**
 * 首次引导（J4 重排）——从"产品说明书"改成"任务流"：
 *   ① 认识你（称呼/学校，可跳过）
 *   ② 把学生名单装进来（导入名单 / 先生成示例数据看看）
 *   ③ 工作台是干什么的（含"数据只在本机"一句）
 *   ④（可选）AI 与本地模型 —— 原来它在第 2 步：一个新用户还没录任何数据，
 *      就被引导去下载约 2.3GB 的模型，顺序反了。现在挪到最后且明说可选；
 *      不装模型也能用规则问答（AI 面板空态里也写了同一句话）。
 * 原有"意见反馈与自动更新"一步撤掉：反馈入口在设置里，不必占引导一步。
 */
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../../stores/appStore'
import { modelsList, modelsDownload } from '../../utils/modelsClient'
import { generateDemoWorkspace } from '../../utils/demoWorkspaceFlow'
import { PRODUCT_CAPABILITIES } from '../../features/productContext'

export default {
  name: 'OnboardingGuide',
  emits: ['done'],
  setup(props, { emit }) {
    const store = useAppStore()
    const router = useRouter()
    const isCadre = PRODUCT_CAPABILITIES.isCadre
    const honorific = PRODUCT_CAPABILITIES.honorific
    const step = ref(0)
    const dir = ref('right')
    /** C-2：班委演示只生成本班（40 人、工作区班名）。 */
    const cadreWorkspaceName = String((store.settings && store.settings.cadreWorkspace && store.settings.cadreWorkspace.name) || '')

    // —— ① 认识你 ——
    const name = ref(String((store.settings && store.settings.userName) || ''))
    const school = ref(String((store.settings && store.settings.school) || ''))

    /** 保存称呼/学校（只在有变化时写，走 settings 的既有落盘） */
    function saveIdentity() {
      const n = name.value.trim()
      const s = school.value.trim()
      if (n === String(store.settings?.userName || '') && s === String(store.settings?.school || '')) return
      store.settings = { ...store.settings, userName: n, school: s }
      store.markDirty('settings')
    }

    // —— ② 把名单装进来 ——
    const demoBusy = ref(false)

    function importStudents() {
      saveIdentity()
      // 先收引导、再跳页：StartupGate 收到 done 会先标记 onboarded，
      // 用户到了学生页也不会再被引导遮住。
      emit('done')
      router.push('/import-center')
    }

    async function makeDemo() {
      if (demoBusy.value) return
      saveIdentity()
      demoBusy.value = true
      try {
        // 首次引导也走统一流程：确认文案、安全备份和按需加载不能因为入口不同而漏掉。
        // C-2：班委端只生成本班演示数据（40 人、工作区班名）。
        if (isCadre) {
          await generateDemoWorkspace(store, {
            studentCount: 40,
            classCount: 1,
            classNames: [cadreWorkspaceName || '本班']
          })
        } else {
          await generateDemoWorkspace(store)
        }
      } finally {
        demoBusy.value = false
      }
    }

    /** C-2：班委「加入已有班级」——跳协作页（B-C3 后为 /cadre-collab）。 */
    function joinMonitor() {
      saveIdentity()
      emit('done')
      router.push('/cadre-collab')
    }

    // —— ④（可选）AI 与本地模型：体检 → 推荐 → 下载（逻辑保持原样）——
    const scanning = ref(false)
    const modelInfo = ref(null)     // { tierId, name, installed, ramText, sizeText }
    const unreachable = ref(false)
    const downloading = ref(false)
    const ranScan = ref(false)

    async function runScan() {
      if (ranScan.value || !window.electronAPI?.hardware?.scan) {
        unreachable.value = true
        return
      }
      ranScan.value = true
      scanning.value = true
      try {
        const hw = await window.electronAPI.hardware.scan()
        const rec = hw && hw.recommendation
        if (!rec || !rec.tierId) {
          modelInfo.value = null
          return
        }
        const list = await modelsList()
        const m = ((list && list.models) || []).find(x => x && x.id === rec.tierId)
        const ramGB = hw && hw.hw && typeof hw.hw.totalMemoryGB === 'number' ? hw.hw.totalMemoryGB : 0
        modelInfo.value = {
          tierId: rec.tierId,
          name: (m && m.name) || rec.tierId,
          installed: !!(m && m.installed),
          ramText: ramGB ? `${Math.round(ramGB)}GB` : '',
          sizeText: (m && m.sizeText) ? `（约 ${m.sizeText}）` : ''
        }
      } catch (e) {
        modelInfo.value = null
      } finally {
        scanning.value = false
      }
    }

    async function startDownload() {
      if (!modelInfo.value || modelInfo.value.installed) return
      downloading.value = true
      try {
        const r = await modelsDownload(modelInfo.value.tierId)
        if (r && r.ok) {
          // 「已开始下载…」停留片刻后**把按钮放开**：后台下载失败时用户还能重试。
          // （主进程有"同一时间只允许一个下载"的守卫，不会重复下载。）
          setTimeout(() => { downloading.value = false }, 1200)
        } else downloading.value = false
      } catch (_) {
        downloading.value = false
      }
    }

    watch(step, (v) => { if (v === 3) runScan() })

    function next() {
      if (step.value === 0) saveIdentity()
      dir.value = 'right'
      step.value = Math.min(step.value + 1, steps.length - 1)
    }
    function prev() {
      dir.value = 'left'
      step.value = Math.max(step.value - 1, 0)
    }
    function goStep(i) {
      if (i === step.value) return
      dir.value = i > step.value ? 'right' : 'left'
      if (step.value === 0) saveIdentity()
      step.value = i
    }
    function finish() {
      saveIdentity()
      emit('done')
    }

    const steps = [
      {
        title: '① 先认识你',
        desc: '称呼会用在侧栏和问候语里，学校/学院可在设置里随时改。这一步可以留空。',
        art: `<svg viewBox="0 0 200 130" width="150" height="98" fill="none"><circle cx="100" cy="46" r="24" fill="url(#p1)"/><path d="M56 112c0-22 20-34 44-34s44 12 44 34" stroke="rgba(22,119,255,.35)" stroke-width="6" stroke-linecap="round"/><rect x="70" y="104" width="60" height="10" rx="5" fill="rgba(22,119,255,.18)"/><defs><linearGradient id="p1" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#1677ff"/><stop offset="1" stop-color="#38bdf8"/></linearGradient></defs></svg>`
      },
      {
        title: '② 把学生名单装进来',
        desc: isCadre
          ? '三条路：导入本班名单、先生成本班演示数据逛逛（40 人、就是你的班名），或者输入主节点的 6 位加入码加入已有班级。导入前先预览、可撤销。'
          : '批量导入支持学生、成绩、课表、考勤、谈话、奖助、宿舍、请假等 28 类记录；导入前先预览、可撤销。也可以先生成一份演示数据逛逛。',
        art: `<svg viewBox="0 0 200 130" width="150" height="98" fill="none"><rect x="34" y="20" width="132" height="92" rx="12" fill="#fff" stroke="rgba(22,119,255,.25)"/><rect x="48" y="34" width="42" height="10" rx="5" fill="url(#l1)"/><rect x="98" y="34" width="54" height="10" rx="5" fill="rgba(22,119,255,.18)"/><rect x="48" y="56" width="104" height="10" rx="5" fill="rgba(22,119,255,.14)"/><rect x="48" y="78" width="104" height="10" rx="5" fill="rgba(22,119,255,.14)"/><path d="M132 96 l10 10 18-22" stroke="#10b981" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><defs><linearGradient id="l1" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#1677ff"/><stop offset="1" stop-color="#38bdf8"/></linearGradient></defs></svg>`
      },
      {
        title: '③ 工作台是干什么的',
        desc: '开机后先看这一屏：今天要办什么、谁需要关注、班里有几件事，一屏看完。数据只存本机，断网也能用。',
        art: `<svg viewBox="0 0 200 130" width="150" height="98" fill="none"><rect x="20" y="16" width="160" height="98" rx="14" fill="#fff" stroke="rgba(22,119,255,.25)"/><rect x="32" y="30" width="40" height="22" rx="6" fill="url(#o1)"/><rect x="80" y="30" width="40" height="22" rx="6" fill="rgba(22,119,255,.14)"/><rect x="128" y="30" width="40" height="22" rx="6" fill="rgba(22,119,255,.14)"/><rect x="32" y="60" width="136" height="30" rx="9" fill="rgba(238,244,255,.9)"/><rect x="40" y="72" width="60" height="8" rx="4" fill="rgba(22,119,255,.35)"/><rect x="116" y="72" width="36" height="8" rx="4" fill="rgba(22,119,255,.25)"/><circle cx="40" cy="104" r="7" fill="url(#o1)"/><rect x="52" y="100" width="96" height="8" rx="4" fill="rgba(22,119,255,.3)"/><defs><linearGradient id="o1" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#1677ff"/><stop offset="1" stop-color="#38bdf8"/></linearGradient></defs></svg>`
      },
      {
        title: '④（可选）AI 与本地模型',
        desc: '复杂问题交给本地大模型：先拆查询计划、再查数据、最后组织成结论，回答可溯源。模型按需下载，完全离线。',
        art: `<svg viewBox="0 0 200 130" width="150" height="98" fill="none"><rect x="30" y="18" width="140" height="94" rx="14" fill="#fff" stroke="rgba(22,119,255,.25)"/><rect x="40" y="30" width="92" height="12" rx="6" fill="rgba(22,119,255,.18)"/><rect x="40" y="50" width="70" height="12" rx="6" fill="rgba(22,119,255,.4)"/><rect x="120" y="50" width="38" height="12" rx="6" fill="rgba(22,119,255,.18)"/><rect x="40" y="72" width="80" height="12" rx="6" fill="rgba(22,119,255,.18)"/><rect x="40" y="92" width="118" height="12" rx="6" fill="url(#o2)"/><defs><linearGradient id="o2" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#1677ff"/><stop offset="1" stop-color="#38bdf8"/></linearGradient></defs></svg>`
      }
    ]

    return {
      step, dir, steps, next, prev, goStep, finish,
      name, school, honorific, isCadre, importStudents, makeDemo, joinMonitor, demoBusy,
      scanning, modelInfo, unreachable, downloading, startDownload
    }
  }
}
</script>

<style scoped>
.ob { position: fixed; inset: 0; z-index: 9997; display: flex; align-items: center; justify-content: center; background: linear-gradient(165deg,#eef4ff,#e3eeff); overflow: hidden; color: #0b1b3a }
.ob-bg { position: absolute; inset: 0; pointer-events: none }
.glow { position: absolute; border-radius: 50%; filter: blur(58px); opacity: .5; animation: float 7s ease-in-out infinite }
.g1 { width: 400px; height: 400px; left: 6%; top: 8%; background: radial-gradient(circle,#38bdf8,transparent 70%) }
.g2 { width: 480px; height: 480px; right: 5%; bottom: 4%; background: radial-gradient(circle,#1677ff,transparent 70%); animation-delay: 1.8s }
@keyframes float { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-24px)} }
.grid { position: absolute; inset: 0; opacity: .4; background-image: linear-gradient(rgba(22,119,255,.08) 1px,transparent 1px),linear-gradient(90deg,rgba(22,119,255,.08) 1px,transparent 1px); background-size: 54px 54px; -webkit-mask-image: radial-gradient(70% 65% at 50% 42%,#000,transparent 82%); mask-image: radial-gradient(70% 65% at 50% 42%,#000,transparent 82%) }

.ob-card { position: relative; z-index: 2; width: 460px; min-height: 440px; background: rgba(255,255,255,.82); backdrop-filter: blur(18px); border: 1px solid rgba(22,119,255,.16); border-radius: 26px; padding: 34px 30px 24px; text-align: center; box-shadow: 0 34px 80px rgba(16,88,180,.22); animation: obIn .7s cubic-bezier(.2,.9,.3,1.1) both }
@keyframes obIn { from { opacity:0; transform: translateY(26px) } to { opacity:1; transform:none } }

.ob-slide { display: flex; flex-direction: column; align-items: center }
.ob-illu { height: 100px; display: grid; place-items: center; margin-bottom: 8px; filter: drop-shadow(0 12px 22px rgba(22,119,255,.22)) }
.ob-title { font-size: 21px; font-weight: 800; letter-spacing: .5px; margin: 6px 0 10px }
.ob-desc { font-size: 14px; line-height: 1.75; color: #42547a; min-height: 74px }

.ob-form { margin-top: 12px; width: 100%; display: flex; flex-direction: column; gap: 10px }
.ob-form--row { flex-direction: row; justify-content: center; gap: 12px }
.ob-input { width: 100%; padding: 10px 14px; border-radius: 10px; border: 1px solid rgba(22,119,255,.3); background: rgba(255,255,255,.9); font-size: 14px; color: #0b1b3a; outline: none }
.ob-input:focus { border-color: #1677ff; box-shadow: 0 0 0 3px rgba(22,119,255,.15) }
.ob-form--row button { padding: 11px 20px; border-radius: 12px; font-size: 14px; font-weight: 700; cursor: pointer }
.ob-form--row button[disabled] { opacity: .6; cursor: default }

.ob-scan { margin-top: 14px; width: 100% }
.os-optional { font-size: 12.5px; line-height: 1.7; color: #5a76a8; margin: 0 0 12px }
.os-hint { font-size: 13.5px; color: #1677ff; font-weight: 600; }
.os-reco { display: flex; align-items: center; justify-content: center; gap: 10px; margin-bottom: 12px }
.os-chip { padding: 6px 14px; border-radius: 999px; background: rgba(22,119,255,.1); border: 1px solid rgba(22,119,255,.22); font-size: 13px; font-weight: 700; color: #0b3a75 }
.os-chip--rec { background: linear-gradient(120deg,#1677ff,#38bdf8); border: none; color: #fff; box-shadow: 0 6px 16px rgba(22,119,255,.3) }
.os-arrow { color: #1677ff; font-weight: 800 }
.ob-scan__btn { margin-top: 2px }
.ob-scan__btn[disabled] { opacity: .6; cursor: default }
.os-note { font-size: 12.5px; color: #7a8fb0; margin-top: 8px }

.ob-dots { display: flex; justify-content: center; gap: 8px; margin: 16px 0 20px }
.od { width: 9px; height: 9px; border-radius: 50%; background: rgba(22,119,255,.18); cursor: pointer; transition: .25s }
.od.on { width: 26px; border-radius: 5px; background: linear-gradient(90deg,#1677ff,#38bdf8) }

.ob-actions { display: flex; align-items: center; gap: 12px }
.ob-actions .spacer { flex: 1 }
.ob-actions button { padding: 11px 22px; border-radius: 12px; font-size: 14px; font-weight: 700; cursor: pointer; transition: .18s }
.ghost { background: rgba(255,255,255,.85); border: 1px solid rgba(22,119,255,.3); color: #1677ff }
.ghost:hover { background: #fff; box-shadow: 0 8px 18px rgba(22,119,255,.18) }
.primary { background: linear-gradient(120deg,#1677ff,#2ea8f8); border: none; color: #fff; box-shadow: 0 10px 24px rgba(22,119,255,.34) }
.primary:hover { box-shadow: 0 14px 30px rgba(56,189,248,.42) }

.right-enter-active, .right-leave-active, .left-enter-active, .left-leave-active { transition: .35s cubic-bezier(.2,.9,.3,1) }
.right-enter-from { opacity: 0; transform: translateX(40px) }
.right-leave-to { opacity: 0; transform: translateX(-40px) }
.left-enter-from { opacity: 0; transform: translateX(-40px) }
.left-leave-to { opacity: 0; transform: translateX(40px) }
</style>
