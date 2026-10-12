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

          <!-- 模型步的"一键体检 → 推荐档位 → 下载"交互（项6） -->
          <div v-if="step === 1" class="ob-scan">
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
        <span v-for="(s, i) in steps" :key="i" v-activate :class="['od', { on: i === step }]" @click="step = i"></span>
      </div>

      <div class="ob-actions">
        <button class="ghost" @click="$emit('done')">跳过引导</button>
        <div class="spacer"></div>
        <button v-if="step > 0" class="ghost" @click="prev">上一步</button>
        <button v-if="step < steps.length - 1" class="primary" @click="next">下一步</button>
        <button v-else class="primary" @click="$emit('done')">开始使用</button>
      </div>
    </div>
  </div>
</template>

<script>
import { ref, watch } from 'vue'
import { modelsList, modelsDownload } from '../../utils/modelsClient'

export default {
  name: 'OnboardingGuide',
  emits: ['done'],
  setup() {
    const step = ref(0)
    const dir = ref('right')

    // —— 硬件体检 → 推荐档位（项6）——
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
          // 让「已开始下载…」停留片刻，然后**把按钮放开**。
          //
          // ⚠️ 这里原先是 `setTimeout(() => { /* 注释 */ }, 1200)` —— 回调是**空的**，
          // 只剩一句注释，于是按钮永远停在"下载中"：后台下载要是失败了，
          // 用户连重试都点不了（深度测试里的"死路"那一类）。
          // 放开是安全的：主进程有"同一时间只允许一个下载"的守卫（modelManager.isDownloading），
          // 下载中再点一次会被明确告知"已有模型正在下载"，不会重复下载。
          setTimeout(() => { downloading.value = false }, 1200)
        } else downloading.value = false
      } catch (_) {
        downloading.value = false
      }
    }

    watch(step, (v) => { if (v === 1) runScan() })

    const steps = [
      {
        title: '工作台 · AI 数据大屏',
        desc: '打开就看到的这张屏，把待办、预警、班级情况汇总成一张极简数据大屏；右上角常驻 AI 助手，直接打字问数据、问建议。',
        art: `<svg viewBox="0 0 200 130" width="150" height="98" fill="none"><rect x="20" y="16" width="160" height="98" rx="14" fill="#fff" stroke="rgba(22,119,255,.25)"/><rect x="32" y="30" width="40" height="22" rx="6" fill="url(#o1)"/><rect x="80" y="30" width="40" height="22" rx="6" fill="rgba(22,119,255,.14)"/><rect x="128" y="30" width="40" height="22" rx="6" fill="rgba(22,119,255,.14)"/><rect x="32" y="60" width="136" height="30" rx="9" fill="rgba(238,244,255,.9)"/><rect x="40" y="72" width="60" height="8" rx="4" fill="rgba(22,119,255,.35)"/><rect x="116" y="72" width="36" height="8" rx="4" fill="rgba(22,119,255,.25)"/><circle cx="40" cy="104" r="7" fill="url(#o1)"/><rect x="52" y="100" width="96" height="8" rx="4" fill="rgba(22,119,255,.3)"/><defs><linearGradient id="o1" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#1677ff"/><stop offset="1" stop-color="#38bdf8"/></linearGradient></defs></svg>`
      },
      {
        title: 'AI 助手 + 本地模型',
        desc: '复杂问题交给本地大模型：先拆成查询计划、再查数据、最后组织成结论，回答可溯源。模型按需下载（0.5B / 3B / 7B），完全离线。',
        art: `<svg viewBox="0 0 200 130" width="150" height="98" fill="none"><rect x="30" y="18" width="140" height="94" rx="14" fill="#fff" stroke="rgba(22,119,255,.25)"/><rect x="40" y="30" width="92" height="12" rx="6" fill="rgba(22,119,255,.18)"/><rect x="40" y="50" width="70" height="12" rx="6" fill="rgba(22,119,255,.4)"/><rect x="120" y="50" width="38" height="12" rx="6" fill="rgba(22,119,255,.18)"/><rect x="40" y="72" width="80" height="12" rx="6" fill="rgba(22,119,255,.18)"/><rect x="40" y="92" width="118" height="12" rx="6" fill="url(#o2)"/><defs><linearGradient id="o2" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#1677ff"/><stop offset="1" stop-color="#38bdf8"/></linearGradient></defs></svg>`
      },
      {
        title: '离线 · 数据不出这台电脑',
        desc: '学生档案、谈话记录、成绩数据只存在本机；模型本机推理，默认不联网。断网也能用，隐私和合规都更安心。',
        art: `<svg viewBox="0 0 200 130" width="150" height="98" fill="none"><circle cx="100" cy="65" r="34" fill="rgba(22,119,255,.12)" stroke="rgba(22,119,255,.3)"/><circle cx="100" cy="65" r="15" fill="url(#o3)"/><path d="M100 31 v-12 M100 109 v12 M31 65 H19 M181 65 h-12 M52 35 l-9-9 M148 95 l9 9 M148 35 l9-9 M52 95 l-9 9" stroke="rgba(22,119,255,.35)" stroke-width="3" stroke-linecap="round"/><defs><linearGradient id="o3" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#1677ff"/><stop offset="1" stop-color="#22d3ee"/></linearGradient></defs></svg>`
      },
      {
        title: '意见反馈与自动更新',
        desc: '遇到问题可直接在应用内反馈（自动附带诊断包，一键发到开发者邮箱）；新版本会提示自动更新，并保留回滚备份。',
        art: `<svg viewBox="0 0 200 130" width="150" height="98" fill="none"><rect x="34" y="26" width="120" height="78" rx="12" fill="#fff" stroke="rgba(22,119,255,.25)"/><rect x="48" y="38" width="78" height="10" rx="5" fill="rgba(22,119,255,.25)"/><path d="M52 62 l12 12 22-26" stroke="#10b981" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><rect x="60" y="84" width="70" height="9" rx="4.5" fill="url(#o4)"/><defs><linearGradient id="o4" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#1677ff"/><stop offset="1" stop-color="#38bdf8"/></linearGradient></defs></svg>`
      }
    ]
    function next() { dir.value = 'right'; step.value = Math.min(step.value + 1, steps.length - 1) }
    function prev() { dir.value = 'left'; step.value = Math.max(step.value - 1, 0) }
    return { step, dir, steps, next, prev, scanning, modelInfo, unreachable, downloading, startDownload }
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

.ob-scan { margin-top: 14px; width: 100% }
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
