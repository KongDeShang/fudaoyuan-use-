/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ==================================================
 *
 * 界面锁（体验打磨）
 * ----------------------
 * 保留原氛围背景和左右构图：左侧悬浮品牌、右侧身份与解锁卡片。
 * PIN 使用单个胶囊外观，底层仍是一个真实 input，保证系统键盘、辅助技术
 * 和测试都走原来的输入通道。
 * 功能逻辑不变：
 *   · PIN 为 4-6 位纯数字；首次设置按“称呼 → PIN → 确认”分步完成
 *   · 已设 PIN：输入 PIN 校验通过才进入；未设 PIN 且已引导：一键进入
 *   · PIN 校验在**主进程**（ebridge → lock.setPin / lock.verify）
 * 开发者信息不出现在这里（只在设置页产品详情可见）。
 */

<template>
  <div class="lock">
    <!-- 静态氛围背景：晨光、空气感光晕、极淡的空间纹理。无视频、无外部大图。 -->
    <div class="lock-scene" aria-hidden="true">
      <span class="scene-aurora scene-aurora--a" />
      <span class="scene-aurora scene-aurora--b" />
      <span class="scene-aurora scene-aurora--c" />
      <span class="scene-arc scene-arc--a" />
      <span class="scene-arc scene-arc--b" />
      <span class="scene-grain" />
    </div>

    <!-- 左侧中央：悬浮项目图标 + 品牌短句 -->
    <div class="lock-float">
      <div class="lock-orb">
        <span class="orb-ring orb-ring--a" aria-hidden="true" />
        <span class="orb-ring orb-ring--b" aria-hidden="true" />
        <span class="orb-glow" aria-hidden="true" />
        <BrandMark size="lg" tint="linear-gradient(145deg,#2f6bff 0%,#2ea8f8 58%,#62d6c8 100%)" />
      </div>
      <p class="lock-tagline">让每一次关注，都有迹可循。</p>
    </div>

    <!-- 右侧浅色毛玻璃卡片：身份区 + 操作区 -->
    <div
      class="lock-card"
      :class="{ 'lock-card--setup': mode === 'setup1' || mode === 'issued' }"
    >
      <div class="lock-identity">
        <div class="lock-avatar" aria-hidden="true">{{ identityInitial }}</div>
        <div class="lock-identity__body">
          <p class="lock-kicker">{{ cardKicker }}</p>
          <h1 class="lock-title" :title="identityTitle">{{ identityTitle }}</h1>
          <p class="lock-meta" :title="identityMeta">{{ identityMeta }}</p>
        </div>
      </div>
      <div class="lock-card__divider" aria-hidden="true" />
      <div class="lock-card__body">
        <div
          v-if="mode === 'setup1' || mode === 'issued'"
          class="setup-progress"
          aria-label="首次设置进度"
          role="list"
        >
          <div
            v-for="step in setupSteps"
            :key="step.id"
            class="setup-progress__step"
            role="listitem"
            :aria-current="setupStep === step.id ? 'step' : undefined"
            :class="{
              'is-current': setupStep === step.id,
              'is-done': setupStep > step.id
            }"
          >
            <span class="setup-progress__dot">{{ step.id }}</span>
            <span class="setup-progress__label">{{ step.label }}</span>
          </div>
        </div>

      <!-- 首次设置：称呼 → PIN → 再输一次，分步完成 -->
      <template v-if="mode === 'setup1'">
        <template v-if="setupStep === 1">
          <div class="lock-lead">
            <p class="lock-body__title">以后怎么称呼您？</p>
            <p class="lock-body__hint">用于本机问候，不会上传到任何地方。</p>
          </div>
          <div class="lock-field">
            <label for="lock-name-input">称呼</label>
            <div class="name-entry">
              <input
                id="lock-name-input"
                ref="nameInputEl"
                v-model="name"
                type="text"
                maxlength="20"
                :placeholder="honorific === '老师' ? '例如：孔老师' : '例如：张三'"
                aria-label="称呼"
                @keyup.enter="nextSetupStep"
              >
              <span class="name-entry__suffix" :class="{ 'is-muted': !name.trim() }">{{ honorific }}</span>
            </div>
            <p v-if="name.trim()" class="field-hint">显示为：{{ displayName }}</p>
          </div>
          <div class="lock-actions">
            <button class="primary" type="button" @click="nextSetupStep">继续</button>
            <button class="text-link" type="button" @click="skipName">跳过称呼</button>
          </div>
        </template>

        <template v-else-if="setupStep === 2">
          <div class="lock-lead">
            <p class="lock-body__title">设置 4–6 位数字 PIN</p>
            <p class="lock-body__hint">以后打开工作台时使用，输入两次确认。</p>
          </div>
          <div class="lock-field">
            <div class="lock-field__head">
              <label for="setup-pin-input">PIN</label>
              <span>4–6 位数字</span>
            </div>
            <div
              class="pin-capsule"
              :class="{ 'has-error': errorText, 'is-shake': shake }"
            >
              <input
                id="setup-pin-input"
                ref="pinInputEl"
                v-model="pin"
                class="pin-capsule__input"
                type="password"
                inputmode="numeric"
                maxlength="6"
                aria-label="PIN（4~6 位数字）"
                autocomplete="current-password"
                @focus="activePin = 'pin'"
                @blur="activePin = ''"
                @input="sanitizePin"
                @keyup.enter="nextSetupStep"
              >
              <span class="pin-capsule__display" aria-hidden="true">
                <span v-if="!pin" class="pin-capsule__placeholder">输入 4–6 位数字</span>
                <span v-else class="pin-dots">
                  <i v-for="index in pin.length" :key="`setup-dot-${index}`" />
                </span>
                <span
                  v-if="activePin === 'pin' && pin.length < 6"
                  class="pin-caret"
                />
              </span>
            </div>
          </div>
          <p class="err" role="alert">{{ errorText }}</p>
          <div class="lock-actions">
            <button
              class="primary"
              type="button"
              :disabled="!pinValid || busy"
              @click="nextSetupStep"
            >继续</button>
            <div class="lock-inline-actions">
              <button class="text-link" type="button" @click="setupStep = 1">返回</button>
              <button class="text-link" type="button" @click="finish">暂不设置，先进入工作台</button>
            </div>
          </div>
        </template>

        <template v-else>
          <div class="lock-lead">
            <p class="lock-body__title">再输一次 PIN</p>
            <p class="lock-body__hint">两次一致后才会启用界面锁。</p>
          </div>
          <div class="lock-field">
            <div class="lock-field__head">
              <label for="setup-pin2-input">确认 PIN</label>
              <span>4–6 位数字</span>
            </div>
            <div
              class="pin-capsule"
              :class="{ 'has-error': errorText, 'is-shake': shake }"
            >
              <input
                id="setup-pin2-input"
                ref="pin2InputEl"
                v-model="pin2"
                class="pin-capsule__input"
                type="password"
                inputmode="numeric"
                maxlength="6"
                aria-label="再输一次 PIN"
                autocomplete="current-password"
                @focus="activePin = 'pin2'"
                @blur="activePin = ''"
                @input="sanitizePin2"
                @keyup.enter="confirmSetup"
              >
              <span class="pin-capsule__display" aria-hidden="true">
                <span v-if="!pin2" class="pin-capsule__placeholder">再输一次 PIN</span>
                <span v-else class="pin-dots">
                  <i v-for="index in pin2.length" :key="`confirm-dot-${index}`" />
                </span>
                <span
                  v-if="activePin === 'pin2' && pin2.length < 6"
                  class="pin-caret"
                />
              </span>
            </div>
            <p v-if="pin2.length >= 4" class="pin-match" :class="{ 'is-ok': pinMatches }">
              {{ pinMatches ? '两次输入一致' : '两次输入还不一致' }}
            </p>
          </div>
          <p class="err" role="alert">{{ errorText }}</p>
          <div class="lock-actions">
            <button
              class="primary"
              type="button"
              :disabled="!canEnable || busy"
              @click="confirmSetup"
            >{{ busy ? '正在设置…' : '启用界面锁并继续' }}</button>
            <div class="lock-inline-actions">
              <button class="text-link" type="button" @click="backToPin">返回修改</button>
              <button class="text-link" type="button" @click="finish">暂不设置，先进入工作台</button>
            </div>
          </div>
          <p class="lock-notice">
            界面锁只保护打开应用时的访问，不加密本机数据；设置后会生成找回码。
          </p>
        </template>
      </template>

      <!-- 设好之后：把找回码交给用户，确认抄下才放行 -->
      <template v-else-if="mode === 'issued'">
        <div class="lock-lead">
          <p class="lock-body__title">请保存这次唯一的找回码</p>
          <p class="lock-body__hint">忘记 PIN 时用它清除界面锁，学生数据不会受影响。</p>
        </div>
        <div class="recovery-code-row">
          <div
            class="lock-code"
            role="textbox"
            aria-readonly="true"
            :aria-label="`找回码 ${recoveryCode}`"
          >{{ recoveryCode }}</div>
          <button class="copy-btn" type="button" @click="copyRecoveryCode">
            {{ copied ? '已复制' : '复制' }}
          </button>
        </div>
        <p v-if="copyFailed" class="copy-help" role="status">请手动抄下这串找回码。</p>
        <div class="lock-actions">
          <button class="primary" type="button" @click="confirmIssued">我已保存，进入工作台</button>
        </div>
        <p class="lock-notice">
          找回码只显示这一次。主进程只保存它的哈希，关闭后将无法再次查看。
        </p>
      </template>

      <!-- 已设 PIN：输入 PIN 解锁 -->
      <template v-else-if="mode === 'enter'">
        <div class="lock-field">
          <div class="lock-field__head">
            <label for="enter-pin-input">PIN</label>
            <span>4–6 位数字</span>
          </div>
          <div
            class="pin-capsule"
            :class="{
              'is-disabled': lockedLeft > 0,
              'has-error': errorText,
              'is-shake': shake
            }"
            data-testid="enter-pin-capsule"
          >
            <input
              id="enter-pin-input"
              ref="pinInputEl"
              v-model="pin"
              class="pin-capsule__input"
              type="password"
              inputmode="numeric"
              maxlength="6"
              aria-label="PIN（4~6 位数字）"
              autocomplete="current-password"
              :disabled="lockedLeft > 0"
              @focus="activePin = 'pin'"
              @blur="activePin = ''"
              @input="sanitizePin"
              @keyup.enter="unlock"
            >
            <span class="pin-capsule__display" aria-hidden="true">
              <span v-if="!pin" class="pin-capsule__placeholder">输入 4–6 位数字</span>
              <span v-else class="pin-dots">
                <i v-for="index in pin.length" :key="`enter-dot-${index}`" />
              </span>
              <span
                v-if="activePin === 'pin' && pin.length < 6 && lockedLeft <= 0"
                class="pin-caret"
              />
            </span>
          </div>
        </div>
        <p class="err" role="alert">{{ errorText }}</p>
        <div class="lock-actions">
          <button
            class="primary"
            type="button"
            :disabled="!pinValid || lockedLeft > 0 || busy"
            @click="unlock"
          >
            <span v-if="busy" class="button-spinner" aria-hidden="true" />
            {{ busy ? '正在解锁…' : lockedLeft > 0 ? `请等待 ${lockedLeft} 秒` : '解锁工作台' }}
          </button>
          <button v-if="lockedLeft <= 0" class="text-link" type="button" @click="openForgot">
            忘记 PIN？
          </button>
          <p v-if="pin.length >= 4 && lockedLeft <= 0 && !busy" class="enter-hint">
            按 Enter 解锁
          </p>
        </div>
      </template>

      <!-- 忘记 PIN：先用找回码（正式出路） -->
      <template v-else-if="mode === 'recovery'">
        <div class="lock-lead">
          <p class="lock-body__title">输入找回码</p>
          <p class="lock-body__hint">大小写、空格和连字符都可以，系统会自动整理。</p>
        </div>
        <div class="lock-field">
          <label for="recovery-input">找回码</label>
          <div class="text-entry" :class="{ 'has-error': errorText }">
            <input
              id="recovery-input"
              v-model="recoveryInput"
              type="text"
              maxlength="16"
              placeholder="例如 K7M2-P9QR"
              aria-label="找回码"
              :disabled="lockedLeft > 0"
              @input="clearError"
              @keyup.enter="useRecovery"
            >
          </div>
        </div>
        <p class="err" role="alert">{{ errorText }}</p>
        <div class="lock-actions">
          <button
            class="primary"
            type="button"
            :disabled="!recoveryInput || lockedLeft > 0 || busy"
            @click="useRecovery"
          >
            {{ busy ? '正在验证…' : lockedLeft > 0 ? `请等待 ${lockedLeft} 秒` : '用找回码解锁' }}
          </button>
          <div class="lock-inline-actions">
            <button class="text-link" type="button" :disabled="busy" @click="backToEnter">
              返回 PIN 输入
            </button>
            <button class="text-link" type="button" :disabled="busy" @click="mode = 'resetConfirm'">
              我也没有找回码
            </button>
          </div>
        </div>
        <div v-if="!hasRecovery" class="lock-notice">
          这台机器的界面锁是旧版本设的，没有找回码，请使用“我也没有找回码”。
        </div>
      </template>

      <!-- 最后一条出路：不校验任何凭据地重置界面锁（说明写清楚，不偷偷留后门） -->
      <template v-else-if="mode === 'resetConfirm'">
        <div class="lock-lead">
          <p class="lock-body__title">确认重置界面锁</p>
          <p class="lock-body__hint">这会取消本机访问保护，但不会删除任何学生数据。</p>
        </div>
        <div class="lock-warning">
          <p>界面锁不是文件加密。你的数据从未被它加密，重置只是把这道门摘掉，学生数据、谈话记录一条都不会动。</p>
          <p>摘掉后，任何能坐到这台电脑前的人都能打开工作台。想重新上锁，可到“设置 → 安全与隐私 → 界面锁”再设一次。</p>
        </div>
        <p class="err" role="alert">{{ errorText }}</p>
        <div class="lock-actions">
          <button class="primary danger" type="button" :disabled="busy" @click="doReset">
            {{ busy ? '正在重置…' : '确认重置界面锁' }}
          </button>
          <button class="text-link" type="button" :disabled="busy" @click="mode = 'recovery'">
            返回
          </button>
        </div>
      </template>

      <!-- 已看完引导且未设 PIN：一键进入 -->
      <template v-else>
        <div class="lock-lead">
          <p class="lock-body__title">这台设备暂未设置界面锁</p>
          <p class="lock-body__hint">可以直接进入工作台，也可以现在设置 PIN。</p>
        </div>
        <div class="lock-actions">
          <button class="primary" type="button" @click="finish">进入工作台</button>
          <button class="text-link" type="button" @click="startSetup">现在设置 PIN</button>
        </div>
      </template>
      </div>
    </div>
  </div>
</template>

<script>
import { ref, computed, onBeforeUnmount, onMounted, nextTick, watch } from 'vue'
import { useAppStore } from '../../stores/appStore'
import { PRODUCT_CAPABILITIES } from '../../features/productContext'
import {
  setLockPin, verifyLockPin, verifyLockRecovery, resetLock
} from '../../utils/ebridge'
import { copyText } from '../../ai/session/helpers'
import BrandMark from './BrandMark.vue'

/**
 * 界面锁的交互。
 *
 * ── 忘记 PIN 的两条出路（2.4 补上，此前一条都没有）────────────
 *   ① **找回码**：设置 PIN 时由主进程签发、**只显示这一次**，落盘的只有哈希。
 *      忘记 PIN 时用它清掉界面锁 —— 不需要旧 PIN，因为它解决的正是"旧 PIN 不记得了"。
 *   ② **重置界面锁**：连找回码也没留下时的最后一条，不校验任何凭据。
 *      它不是后门，而是把一直存在的事实说出来：锁只锁界面、数据从未被加密，
 *      删掉 lock.json 本来就能打开（见 main/startup/lockStore.js 的说明）。
 *      界面上必须把这件事讲明白，而不是留一颗没人看懂的按钮。
 *
 * `mode` 的取值与流转：
 *   setup1（首启设置：称呼 → PIN → 确认）→ issued（交找回码）→ unlocked
 *   enter（输 PIN）→ unlocked ／ → recovery → unlocked
 *   recovery → resetConfirm → unlocked ／ → enter
 *   welcome（未设 PIN 且引导已完成）→ unlocked
 */
export default {
  name: 'LockScreen',
  components: { BrandMark },
  props: {
    hasPin: { type: Boolean, default: false },
    onboarded: { type: Boolean, default: false },
    hasRecovery: { type: Boolean, default: false }
  },
  emits: ['unlocked'],
  setup(props, { emit }) {
    const store = useAppStore()
    const pin = ref('')
    const pin2 = ref('')
    const nameInputEl = ref(null)
    const pinInputEl = ref(null)
    const pin2InputEl = ref(null)
    const activePin = ref('')
    const setupStep = ref(1)
    const setupSteps = [
      { id: 1, label: '称呼' },
      { id: 2, label: '界面锁' },
      { id: 3, label: '找回码' }
    ]
    // 已设 PIN → 输 PIN；已看完引导且跳过 PIN → 纯进入；首次 → 三框设置。
    const mode = ref(props.hasPin ? 'enter' : props.onboarded ? 'welcome' : 'setup1')
    const errorText = ref('')
    const shake = ref(false)
    const busy = ref(false)
    /** 退避剩余秒数（>0 时禁用输入并显示倒计时） */
    const lockedLeft = ref(0)
    let lockTimer = null
    /** 首启设置后拿到的找回码（只在这一刻存在） */
    const recoveryCode = ref('')
    const recoveryInput = ref('')
    const copied = ref(false)
    const copyFailed = ref(false)
    let copyTimer = null
    // 姓名（可选）：只作标识、不做权限拦截；首次设置时存进 settings。
    const name = ref(String((store.settings && store.settings.lockName) || ''))

    const profileName = computed(() => {
      const lockedName = String(name.value || '').trim()
      const userName = String((store.settings && store.settings.userName) || '').trim()
      return lockedName || userName
    })
    const honorific = computed(() => PRODUCT_CAPABILITIES.honorific)
    const productName = PRODUCT_CAPABILITIES.productName
    const displayName = computed(() => {
      const n = profileName.value
      if (!n) return ''
      return n.endsWith(honorific.value) ? n : `${n}${honorific.value}`
    })
    const identityMeta = computed(() => {
      if (mode.value === 'setup1' || mode.value === 'issued') {
        return '界面锁只保护这台设备上的访问'
      }
      if (mode.value === 'recovery' || mode.value === 'resetConfirm') {
        return '本机工作台 · 数据不会离开这台设备'
      }
      const parts = [
        store.settings && store.settings.school,
        store.settings && store.settings.department
      ].map(v => String(v || '').trim()).filter(Boolean)
      return parts.length ? parts.join(' · ') : productName
    })
    const timeGreeting = computed(() => {
      const h = new Date().getHours()
      if (h < 6) return '夜深了，注意休息'
      if (h < 11) return '早上好'
      if (h < 14) return '中午好'
      if (h < 18) return '下午好'
      return '晚上好'
    })
    const cardKicker = computed(() => {
      if (mode.value === 'setup1' || mode.value === 'issued') return '首次使用'
      if (mode.value === 'recovery') return '找回界面锁'
      if (mode.value === 'resetConfirm') return '安全确认'
      return timeGreeting.value
    })
    const identityTitle = computed(() => {
      const n = displayName.value
      if (mode.value === 'setup1') return n ? `你好，${n}` : `欢迎使用${productName}`
      if (mode.value === 'issued') return '保存找回码'
      if (mode.value === 'recovery') return '找回界面锁'
      if (mode.value === 'resetConfirm') return '重置本机界面锁'
      if (mode.value === 'welcome') return n ? `欢迎回来，${n}` : '欢迎回来'
      return n ? `欢迎回来，${n}` : '欢迎回来'
    })
    const identityInitial = computed(() => {
      const source = displayName.value || productName
      return source.slice(0, 1)
    })

    function focusPin(target) {
      const el = target && target.value ? target.value : target
      nextTick(() => el && el.focus && el.focus())
    }
    function focusCurrentPin() {
      if (mode.value === 'setup1') {
        if (setupStep.value === 1) focusPin(nameInputEl)
        if (setupStep.value === 2) focusPin(pinInputEl)
        if (setupStep.value === 3) focusPin(pin2InputEl)
        return
      }
      if (mode.value === 'enter') focusPin(pinInputEl)
    }
    onMounted(focusCurrentPin)
    watch(mode, () => {
      activePin.value = ''
      focusCurrentPin()
    })
    watch(setupStep, () => {
      activePin.value = ''
      errorText.value = ''
      focusCurrentPin()
    })

    /**
     * 退避倒计时。
     *
     * 主进程在连错 5 次后返回 `lockedFor`（秒），**原先渲染层把它整个丢掉**、
     * 一律显示「PIN 不正确，请重试」—— 退避期里输对也进不去，而界面说密码错了。
     * 用户据此得出的结论是"我记错了"，而不是"等一会儿"。所以这个倒计时不是装饰。
     */
    function startCountdown(seconds) {
      const s = Math.ceil(Number(seconds) || 0)
      if (!(s > 0)) return
      lockedLeft.value = s
      clearInterval(lockTimer)
      lockTimer = setInterval(() => {
        lockedLeft.value -= 1
        if (lockedLeft.value <= 0) {
          clearInterval(lockTimer)
          lockTimer = null
          lockedLeft.value = 0
          nextTick(focusCurrentPin)
        }
      }, 1000)
    }
    onBeforeUnmount(() => {
      clearInterval(lockTimer)
      clearTimeout(copyTimer)
    })

    /** PIN 只允许数字，最多 6 位 */
    function sanitizePin() {
      pin.value = String(pin.value || '').replace(/\D/g, '').slice(0, 6)
      clearError()
    }
    function sanitizePin2() {
      pin2.value = String(pin2.value || '').replace(/\D/g, '').slice(0, 6)
      clearError()
    }
    function clearError() {
      if (errorText.value) errorText.value = ''
    }

    const pinValid = computed(() => /^\d{4,6}$/.test(pin.value))
    const pinMatches = computed(() =>
      /^\d{4,6}$/.test(pin2.value) && pin.value === pin2.value
    )

    /** 「启用并进入」可用：两次 PIN 均 4-6 位且一致 */
    const canEnable = computed(() => pinValid.value && pinMatches.value)

    function nextSetupStep() {
      errorText.value = ''
      if (setupStep.value === 1) {
        setupStep.value = 2
        return
      }
      if (setupStep.value === 2) {
        if (!pinValid.value) {
          errorText.value = '请输入 4–6 位数字'
          return
        }
        setupStep.value = 3
      }
    }

    function skipName() {
      name.value = ''
      setupStep.value = 2
    }

    function backToPin() {
      errorText.value = ''
      pin2.value = ''
      setupStep.value = 2
    }

    function startSetup() {
      errorText.value = ''
      pin.value = ''
      pin2.value = ''
      setupStep.value = 1
      mode.value = 'setup1'
    }

    /** 把主进程给的 lockedFor 统一翻译成"还要等多久" */
    function applyLocked(res, fallback) {
      const sec = Number(res && res.lockedFor) || 0
      if (sec > 0) {
        startCountdown(sec)
        errorText.value = `连续输错太多次，请等 ${sec} 秒后再试`
        return true
      }
      errorText.value = fallback
      return false
    }

    async function unlock() {
      if (lockedLeft.value > 0 || busy.value) return
      if (!/^\d{4,6}$/.test(pin.value)) { fail('PIN 需为 4–6 位数字'); return }
      busy.value = true
      const r = await verifyLockPin(pin.value)
      busy.value = false
      if (r && r.ok) { emit('unlocked'); return }
      // 退避期内不给"PIN 不正确"这种误导性的话
      if (!applyLocked(r, 'PIN 不正确，请重试')) pin.value = ''
      shakeIt()
      nextTick(focusCurrentPin)
    }

    async function confirmSetup() {
      if (busy.value) return
      if (!/^\d{4,6}$/.test(pin.value)) { fail('PIN 需为 4–6 位数字'); return }
      if (pin.value !== pin2.value) { fail('两次输入不一致，请重来'); return }
      busy.value = true
      const r = await setLockPin(pin.value)
      busy.value = false
      if (!r || !r.ok) { fail('设置失败，请重试'); return }
      persistLockName()
      // 主进程会随 PIN 签发一张找回码，**只在这一刻返回**。
      // 拿到就必须先让用户抄下来 —— 直接进应用等于把这张码丢掉。
      if (r.recoveryCode) {
        recoveryCode.value = r.recoveryCode
        mode.value = 'issued'
        return
      }
      emit('unlocked')
    }

    /** 免去找回码时的最后一条出路（说明已在界面上写清） */
    async function doReset() {
      busy.value = true
      const r = await resetLock()
      busy.value = false
      if (r && r.ok) { emit('unlocked'); return }
      errorText.value = r && r.reason === 'no-electron'
        ? '网页预览模式没有界面锁'
        : '重置失败，请重试'
    }

    async function useRecovery() {
      if (lockedLeft.value > 0 || busy.value) return
      const code = String(recoveryInput.value || '').trim()
      if (!code) { errorText.value = '请填完整的找回码'; return }
      busy.value = true
      const r = await verifyLockRecovery(code)
      busy.value = false
      if (r && r.ok) { emit('unlocked'); return }
      const reason = (r && r.reason) || ''
      if (reason === 'no-recovery') {
        errorText.value = '这台机器上的界面锁没有找回码，请用「我也没有找回码」'
        return
      }
      if (reason === 'no-electron') { errorText.value = '网页预览模式没有界面锁'; return }
      const msg = reason === 'invalid'
        ? '请填完整的找回码'
        : reason === 'failed'
          ? '校验失败，请重试'
          : '找回码不正确'
      if (!applyLocked(r, msg)) shakeIt()
    }

    function openForgot() {
      errorText.value = ''
      recoveryInput.value = ''
      mode.value = 'recovery'
    }
    function backToEnter() {
      errorText.value = ''
      pin.value = ''
      mode.value = 'enter'
    }
    function confirmIssued() {
      recoveryCode.value = ''
      copied.value = false
      copyFailed.value = false
      emit('unlocked')
    }

    async function copyRecoveryCode() {
      const ok = await copyText(recoveryCode.value)
      copied.value = ok
      copyFailed.value = !ok
      clearTimeout(copyTimer)
      if (ok) {
        copyTimer = setTimeout(() => { copied.value = false }, 2000)
      }
    }

    function persistLockName() {
      const n = String(name.value || '').trim()
      if (n && store.settings && store.settings.lockName !== n) {
        store.settings = { ...store.settings, lockName: n }
        store.markDirty('settings')
      }
    }

    function shakeIt() {
      shake.value = true
      setTimeout(() => (shake.value = false), 500)
    }
    function fail(msg) {
      errorText.value = msg
      shakeIt()
      if (mode.value === 'setup1' && setupStep.value === 3) pin2.value = ''
      else pin.value = ''
      nextTick(focusCurrentPin)
    }
    function finish() {
      persistLockName()
      emit('unlocked')
    }

    return {
      pin, pin2, nameInputEl, pinInputEl, pin2InputEl, activePin, setupStep, setupSteps,
      mode, name, errorText, shake, busy, lockedLeft, copied, copyFailed,
      recoveryCode, recoveryInput, honorific, displayName, identityInitial, identityTitle, identityMeta,
      cardKicker, timeGreeting, pinValid, pinMatches, canEnable,
      focusPin, sanitizePin, sanitizePin2, clearError, nextSetupStep, skipName, backToPin, startSetup,
      unlock, confirmSetup, confirmIssued, copyRecoveryCode, openForgot, backToEnter, useRecovery,
      doReset, finish
    }
  }
}
</script>

<style scoped>
.lock {
  position: fixed; inset: 0; z-index: 9998;
  overflow: hidden;
  font-family: -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif;
  color: #17315f;
  background:
    radial-gradient(ellipse at 18% 24%, rgba(78, 153, 255, 0.30), transparent 42%),
    radial-gradient(ellipse at 76% 74%, rgba(79, 215, 199, 0.20), transparent 40%),
    linear-gradient(135deg, #edf4ff 0%, #e3eeff 44%, #eef8ff 100%);
}
.lock::after {
  content: "";
  position: absolute; inset: 0; z-index: 1; pointer-events: none;
  background:
    linear-gradient(90deg, rgba(255,255,255,.16), rgba(255,255,255,.02) 48%, rgba(255,255,255,.22)),
    radial-gradient(ellipse at 50% 50%, transparent 45%, rgba(38, 76, 145, .08));
}

/* ---- 静态氛围背景：没有视频，仍然有环境、光影与材质 ---- */
.lock-scene { position: absolute; inset: 0; z-index: 0; overflow: hidden; pointer-events: none; }
.scene-aurora {
  position: absolute; border-radius: 50%; filter: blur(70px); opacity: .52;
  animation: auroraFloat 12s ease-in-out infinite alternate;
}
.scene-aurora--a { width: 520px; height: 520px; left: -8%; top: -8%; background: radial-gradient(circle, rgba(72, 145, 255, .55), transparent 68%); }
.scene-aurora--b { width: 620px; height: 620px; right: 8%; bottom: -18%; background: radial-gradient(circle, rgba(89, 219, 205, .42), transparent 68%); animation-delay: -4s; }
.scene-aurora--c { width: 360px; height: 360px; left: 43%; top: 8%; background: radial-gradient(circle, rgba(255, 255, 255, .72), transparent 68%); animation-delay: -7s; }
@keyframes auroraFloat {
  from { transform: translate3d(0, 0, 0) scale(1); }
  to { transform: translate3d(22px, -18px, 0) scale(1.08); }
}
.scene-arc {
  position: absolute; border-radius: 50%;
  border: 1px solid rgba(70, 122, 210, .13);
  transform: rotate(-18deg);
}
.scene-arc--a { width: 980px; height: 980px; left: -26%; top: 8%; }
.scene-arc--b { width: 760px; height: 760px; left: -15%; top: 21%; border-color: rgba(67, 191, 183, .12); }
.scene-grain {
  position: absolute; inset: 0; opacity: .20; mix-blend-mode: soft-light;
  background-image:
    repeating-radial-gradient(circle at 0 0, rgba(255,255,255,.55) 0 1px, transparent 1px 3px);
  background-size: 5px 5px;
}

/* ---- 左侧中央：悬浮图标 + 短句 ---- */
.lock-float {
  position: absolute; left: clamp(260px, 24vw, 620px); top: 50%;
  transform: translateY(-50%);
  z-index: 5; display: flex; flex-direction: column; align-items: center; gap: 24px;
  animation: floatIn 1s cubic-bezier(.2,.9,.3,1.05) both;
}
@keyframes floatIn { from { opacity: 0; transform: translateY(calc(-50% + 26px)) } to { opacity: 1; transform: translateY(-50%) } }
.lock-orb {
  position: relative; width: 228px; height: 228px; display: grid; place-items: center;
  border-radius: 54px;
  background:
    linear-gradient(145deg, rgba(255,255,255,.74), rgba(255,255,255,.28)),
    radial-gradient(circle at 35% 25%, rgba(255,255,255,.96), rgba(208,231,255,.32));
  border: 1px solid rgba(255,255,255,.9);
  box-shadow:
    0 34px 70px rgba(41, 86, 169, .22),
    inset 0 1px 0 rgba(255,255,255,.95),
    inset 0 -18px 34px rgba(66, 130, 220, .08);
  backdrop-filter: blur(24px) saturate(1.2);
  -webkit-backdrop-filter: blur(24px) saturate(1.2);
  animation: orbFloat 7s ease-in-out infinite;
}
@keyframes orbFloat {
  0%, 100% { transform: translateY(0) rotate(-1deg) }
  50% { transform: translateY(-19px) rotate(1deg) }
}
.lock-orb :deep(.bm-tile) { box-shadow: 0 18px 44px rgba(30, 105, 232, .36); }
.lock-orb :deep(.bm--lg .bm-tile) { width: 136px; height: 136px; }
.lock-orb :deep(.bm-sheen) { animation-iteration-count: 1; }
.orb-glow {
  position: absolute; width: 276px; height: 276px; border-radius: 50%;
  background: radial-gradient(circle, rgba(74, 155, 255, .30), transparent 68%);
  filter: blur(22px); z-index: -1;
}
.orb-ring { position: absolute; border-radius: 50%; pointer-events: none; }
.orb-ring--a { inset: -28px; border: 1px solid rgba(55, 116, 220, .16); animation: orbSpin 20s linear infinite; }
.orb-ring--b { inset: -48px; border: 1px dashed rgba(74, 193, 189, .16); animation: orbSpin 30s linear infinite reverse; }
@keyframes orbSpin { to { transform: rotate(360deg) } }
.lock-tagline {
  margin: 0; font-size: 19px; font-weight: 650; letter-spacing: 1.4px;
  color: #31517f; text-shadow: 0 1px 0 rgba(255,255,255,.8); white-space: nowrap;
}

/* ---- 右侧浅色透明毛玻璃卡片 ----
   定位安全区：右缘随窗口收缩（clamp）、宽度不超视口、垂直居中、
   矮窗口限高可滚动 —— 任何窗口尺寸都不会掉出屏幕 */
.lock-card {
  --lock-card-x: 0px;
  position: absolute; top: 50%; right: clamp(16px, 6vw, 96px);
  transform: translate(var(--lock-card-x), -50%);
  width: min(420px, calc(100vw - 32px));
  max-height: calc(100vh - 48px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0;
  z-index: 10;
  background:
    linear-gradient(155deg, rgba(255,255,255,.84), rgba(241,247,255,.68));
  border: 1px solid rgba(255, 255, 255, 0.96);
  border-radius: 26px;
  backdrop-filter: blur(26px) saturate(1.28);
  -webkit-backdrop-filter: blur(26px) saturate(1.28);
  box-shadow:
    0 26px 72px rgba(30, 64, 118, 0.16),
    0 2px 8px rgba(30, 64, 118, 0.05),
    inset 0 1px 0 rgba(255,255,255,.96);
  animation: cardIn .7s cubic-bezier(.2, .9, .3, 1.1) backwards;
}
.lock-card--setup { width: min(440px, calc(100vw - 32px)); }
@keyframes cardIn {
  from { opacity: 0; transform: translate(var(--lock-card-x), calc(-50% + 20px)) }
  to   { opacity: 1; transform: translate(var(--lock-card-x), -50%) }
}
.lock-card__divider {
  height: 1px;
  margin: 0 30px;
  background: linear-gradient(90deg, rgba(56, 96, 150, .04), rgba(56, 96, 150, .16), rgba(56, 96, 150, .04));
}
.lock-card__body {
  padding: 24px 30px 30px;
}

/* ---- 身份区与状态提示 ---- */
.lock-identity {
  display: flex;
  align-items: center;
  gap: 14px;
  min-height: 112px;
  padding: 24px 30px 20px;
  background: rgba(234, 243, 255, 0.38);
  border-radius: 26px 26px 0 0;
}
.lock-avatar {
  width: 48px;
  height: 48px;
  border-radius: 999px;
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  color: #fff;
  background: #1F4F7A;
  box-shadow: 0 8px 20px rgba(31, 79, 122, 0.22);
  font-size: 19px;
  font-weight: 700;
}
.lock-identity__body { min-width: 0; flex: 1; }
.lock-kicker {
  margin: 0 0 3px;
  font-size: 12.5px;
  color: #547196;
  font-weight: 600;
}
.lock-title {
  margin: 0;
  color: #14283f;
  font-size: 21px;
  line-height: 1.3;
  font-weight: 650;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.lock-meta {
  margin: 4px 0 0;
  color: #627a98;
  font-size: 12.5px;
  line-height: 1.35;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.lock-sub {
  margin: 0 0 18px;
  color: #385a83;
  font-size: 14px;
  line-height: 1.55;
  font-weight: 500;
}
.lock-sub.is-waiting { color: #8a6520; }

/* ---- 输入框 ---- */
.lock-field { margin-bottom: 18px; }
.lock-field label {
  display: block; font-size: 13px; color: #1b3658; margin-bottom: 8px; font-weight: 600;
}
.lock-field__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
}
.lock-field__head label { margin: 0; }
.lock-field__head > span {
  color: #6f839e;
  font-size: 12px;
  font-weight: 500;
}
.name-entry,
.text-entry {
  display: flex;
  align-items: center;
  min-height: 54px;
  border-radius: 15px;
  background: rgba(255, 255, 255, 0.62);
  border: 1px solid rgba(68, 111, 166, 0.18);
  transition: border-color .18s, background .18s, box-shadow .18s;
}
.name-entry:focus-within,
.text-entry:focus-within {
  border-color: #1F4F7A;
  background: rgba(255, 255, 255, 0.9);
  box-shadow: 0 0 0 3px rgba(31, 79, 122, 0.1);
}
.name-entry input,
.text-entry input {
  flex: 1;
  min-width: 0;
  height: 52px;
  padding: 0 16px;
  border: 0;
  outline: 0;
  background: transparent;
  color: #203b5e;
  font: inherit;
  font-size: 15px;
}
.name-entry__suffix {
  padding: 0 16px 0 4px;
  color: #355679;
  font-size: 14px;
  font-weight: 600;
}
.name-entry__suffix.is-muted { color: #8a9db5; }
.text-entry.has-error {
  border-color: rgba(181, 72, 72, 0.72);
  box-shadow: 0 0 0 3px rgba(181, 72, 72, 0.08);
}
.field-hint {
  margin: 8px 0 0;
  color: #5a789c;
  font-size: 12.5px;
}

.pin-capsule {
  position: relative;
  display: flex;
  align-items: center;
  min-height: 58px;
  padding: 0 18px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.62);
  border: 1px solid rgba(68, 111, 166, 0.18);
  transition: border-color .18s, background .18s, box-shadow .18s, opacity .18s;
  cursor: text;
}
.pin-capsule:focus-within {
  border-color: #1F4F7A;
  background: rgba(255, 255, 255, 0.9);
  box-shadow: 0 0 0 3px rgba(31, 79, 122, 0.1);
}
.pin-capsule.has-error {
  border-color: rgba(181, 72, 72, 0.72);
  box-shadow: 0 0 0 3px rgba(181, 72, 72, 0.08);
}
.pin-capsule.is-disabled { opacity: .58; cursor: not-allowed; }
.pin-capsule.is-shake { animation: pinShake .42s ease; }
.pin-capsule__input {
  position: absolute;
  inset: 0;
  z-index: 2;
  width: 100%;
  height: 100%;
  padding: 0;
  border: 0;
  outline: none;
  opacity: 0;
  cursor: text;
}
.pin-capsule__input:disabled { cursor: not-allowed; }
.pin-capsule__display {
  display: flex;
  align-items: center;
  min-width: 0;
  height: 100%;
  color: #1b3658;
}
.pin-capsule__placeholder {
  color: #7b90ab;
  font-size: 14px;
}
.pin-dots {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  height: 100%;
}
.pin-dots i {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #2f5d87;
}
.pin-caret {
  width: 1.5px;
  height: 22px;
  margin-left: 2px;
  border-radius: 1px;
  background: #1F4F7A;
  animation: caretBlink 1s steps(1) infinite;
}
@keyframes caretBlink { 50% { opacity: 0; } }
@keyframes pinShake {
  0%, 100% { transform: translateX(0); }
  25%, 75% { transform: translateX(-4px); }
  50% { transform: translateX(4px); }
}
.pin-match {
  margin: 8px 0 0;
  color: #9a6b22;
  font-size: 12.5px;
}
.pin-match.is-ok { color: #2C796D; }

/* ---- 首次设置进度 ---- */
.setup-progress {
  display: flex;
  align-items: center;
  gap: 4px;
  margin: 0 0 22px;
}
.setup-progress__step {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  min-width: 0;
  color: #8799ae;
  font-size: 11.5px;
  font-weight: 500;
}
.setup-progress__step:not(:last-child)::after {
  content: "";
  flex: 1;
  height: 1px;
  margin: 0 4px;
  background: rgba(77, 112, 151, 0.16);
}
.setup-progress__dot {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.56);
  border: 1px solid rgba(77, 112, 151, 0.2);
  font-size: 10.5px;
  font-weight: 700;
}
.setup-progress__label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.setup-progress__step.is-current { color: #1F4F7A; }
.setup-progress__step.is-current .setup-progress__dot,
.setup-progress__step.is-done .setup-progress__dot {
  color: #fff;
  background: #1F4F7A;
  border-color: #1F4F7A;
}
.setup-progress__step.is-done { color: #56779b; }
.setup-progress__step.is-done:not(:last-child)::after {
  background: rgba(31, 79, 122, 0.28);
}

.lock-lead { margin: 0 0 18px; }
.lock-body__title {
  margin: 0 0 5px;
  color: #182f4b;
  font-size: 17px;
  font-weight: 650;
  line-height: 1.4;
}
.lock-body__hint {
  margin: 0;
  color: #627a98;
  font-size: 12.5px;
  line-height: 1.6;
}

/* ---- 错误提示 ---- */
.err {
  min-height: 18px;
  margin: -4px 0 10px;
  color: #b54848;
  font-size: 12.5px;
  line-height: 1.45;
}

/* ---- 找回码 ---- */
.recovery-code-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
.lock-code {
  flex: 1;
  min-width: 0;
  padding: 15px 12px;
  color: #17385c;
  background: rgba(255, 255, 255, 0.74);
  border: 1px solid rgba(31, 79, 122, 0.2);
  border-radius: 14px;
  font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
  font-size: 23px;
  font-weight: 700;
  letter-spacing: 1.4px;
  line-height: 1.2;
  text-align: center;
  user-select: all;
  -webkit-user-select: all;
}
.copy-btn {
  flex: 0 0 auto;
  min-width: 62px;
  height: 44px;
  padding: 0 12px;
  color: #2b5378;
  background: rgba(255, 255, 255, 0.58);
  border: 1px solid rgba(65, 104, 151, 0.22);
  border-radius: 12px;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}
.copy-btn:hover { background: rgba(255, 255, 255, 0.9); }
.copy-help {
  margin: 8px 0 0;
  color: #9a6b22;
  font-size: 12px;
}

/* ---- 重置说明 ---- */
.lock-warning {
  padding: 14px 16px;
  border: 1px solid rgba(165, 92, 92, 0.22);
  border-radius: 14px;
  background: rgba(255, 244, 241, 0.56);
  color: #784b4b;
  font-size: 12.5px;
  line-height: 1.65;
}
.lock-warning p + p { margin-top: 8px; }

/* ---- 按钮 ---- */
.lock-actions {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 12px;
  margin-top: 20px;
}
.lock-actions > .primary { width: 100%; }
.primary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 50px;
  padding: 0 18px;
  border: none;
  border-radius: 14px;
  color: #fff;
  background: #1F4F7A;
  box-shadow: 0 8px 20px rgba(31, 79, 122, 0.2);
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
  transition: background .18s, box-shadow .18s;
}
.primary:hover:not(:disabled) {
  background: #173E5F;
  box-shadow: 0 10px 24px rgba(31, 79, 122, 0.24);
}
.primary:disabled {
  opacity: .56;
  cursor: not-allowed;
  box-shadow: none;
}
.primary.danger { background: #A94D4D; }
.primary.danger:hover:not(:disabled) { background: #913F3F; }
.button-spinner {
  width: 14px;
  height: 14px;
  border: 2px solid rgba(255, 255, 255, .45);
  border-top-color: #fff;
  border-radius: 50%;
  animation: spinButton .7s linear infinite;
}
@keyframes spinButton { to { transform: rotate(360deg); } }
.text-link {
  align-self: center;
  width: auto;
  padding: 3px 2px;
  border: none;
  background: transparent;
  color: #54779b;
  font: inherit;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
}
.text-link:hover:not(:disabled) { color: #254d73; text-decoration: underline; }
.text-link:disabled { opacity: .5; cursor: not-allowed; }
.lock-inline-actions {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.enter-hint {
  margin: -4px 0 0;
  color: #7890aa;
  font-size: 11.5px;
  text-align: center;
}

/* ---- 底部说明 ---- */
.lock-notice {
  margin-top: 16px;
  color: #6c82a0;
  font-size: 11.5px;
  line-height: 1.65;
}
.lock-card::-webkit-scrollbar { width: 5px; }
.lock-card::-webkit-scrollbar-thumb {
  background: rgba(71, 104, 143, 0.28);
  border-radius: 99px;
}

@media (max-width: 900px) {
  .lock-float {
    left: 50%;
    top: 88px;
    transform: translateX(-50%);
    gap: 10px;
    animation: none;
  }
  .lock-orb { width: 150px; height: 150px; border-radius: 38px; }
  .lock-orb :deep(.bm--lg .bm-tile) { width: 92px; height: 92px; }
  .orb-glow { width: 190px; height: 190px; }
  .orb-ring--a { inset: -18px; }
  .orb-ring--b { inset: -30px; }
  .lock-tagline { font-size: 15px; letter-spacing: 1px; }
  .lock-card {
    top: 57%;
    left: 50%;
    right: auto;
    --lock-card-x: -50%;
    width: min(400px, calc(100vw - 28px));
    max-height: calc(100vh - 190px);
    padding: 0;
  }
  .lock-card--setup { width: min(420px, calc(100vw - 28px)); }
  .lock-identity {
    min-height: 100px;
    padding: 20px 22px 18px;
    border-radius: 24px 24px 0 0;
  }
  .lock-card__divider { margin: 0 22px; }
  .lock-card__body { padding: 20px 22px 24px; }
  .lock-title { font-size: 19px; }
  .recovery-code-row { align-items: stretch; flex-direction: column; }
  .copy-btn { width: 100%; height: 42px; }
  .lock-notice { font-size: 11px; }
}
@media (max-height: 680px) {
  .lock-float { display: none; }
  .lock-card { top: 50%; max-height: calc(100vh - 24px); }
}

@media (prefers-reduced-motion: reduce) {
  .lock-float,
  .lock-orb,
  .orb-ring,
  .scene-aurora,
  .lock-card,
  .pin-capsule,
  .pin-caret,
  .button-spinner {
    animation: none !important;
  }
}
</style>
