<template>
  <section
    ref="rootEl"
    class="cadre-ob"
    role="dialog"
    aria-modal="true"
    aria-labelledby="cadre-ob-title"
    aria-describedby="cadre-ob-desc"
    tabindex="-1"
    @keydown="onKeydown"
  >
    <div class="cadre-ob__ambient" aria-hidden="true">
      <span class="cadre-ob__glow cadre-ob__glow--a"></span>
      <span class="cadre-ob__glow cadre-ob__glow--b"></span>
      <span class="cadre-ob__grid"></span>
    </div>

    <div class="cadre-ob__shell">
      <header class="cadre-ob__topbar">
        <div class="cadre-ob__brand">
          <span class="cadre-ob__brand-mark" aria-hidden="true">班</span>
          <span>
            <strong>班干部工作平台</strong>
            <small>首次使用介绍</small>
          </span>
        </div>
        <button type="button" class="cadre-ob__skip" @click="finish">跳过介绍</button>
      </header>

      <div class="cadre-ob__body">
        <div class="cadre-ob__copy">
          <div class="cadre-ob__progress" aria-label="首次使用介绍进度">
            <button
              v-for="(item, index) in steps"
              :key="item.eyebrow"
              type="button"
              class="cadre-ob__progress-item"
              :class="{ 'is-active': index === step, 'is-done': index < step }"
              :aria-label="`第 ${index + 1} 步：${item.eyebrow}`"
              :aria-current="index === step ? 'step' : undefined"
              @click="goStep(index)"
            >
              <span class="cadre-ob__progress-index">{{ String(index + 1).padStart(2, '0') }}</span>
              <span class="cadre-ob__progress-label">{{ item.eyebrow }}</span>
            </button>
          </div>

          <Transition name="cadre-ob-slide" mode="out-in">
            <div :key="step" class="cadre-ob__slide">
              <p class="cadre-ob__eyebrow">{{ steps[step].eyebrow }}</p>
              <h1 id="cadre-ob-title">{{ steps[step].title }}</h1>
              <p id="cadre-ob-desc" class="cadre-ob__desc">{{ steps[step].desc }}</p>

              <ul class="cadre-ob__points" aria-label="本页要点">
                <li v-for="point in steps[step].points" :key="point">
                  <span aria-hidden="true"></span>
                  {{ point }}
                </li>
              </ul>
            </div>
          </Transition>
        </div>

        <div class="cadre-ob__visual" aria-hidden="true">
          <Transition name="cadre-ob-visual" mode="out-in">
            <div v-if="step === 0" key="workspace" class="ob-visual ob-visual--workspace">
              <div class="ob-window">
                <div class="ob-window__bar"><i></i><i></i><i></i></div>
                <div class="ob-window__body">
                  <div class="ob-window__rail">
                    <span class="is-active"></span><span></span><span></span><span></span>
                  </div>
                  <div class="ob-window__content">
                    <span class="ob-kicker">当前工作区</span>
                    <strong>你的班级</strong>
                    <div class="ob-window__cards">
                      <span>学生档案</span>
                      <span>日常记录</span>
                      <span>班务进度</span>
                    </div>
                  </div>
                </div>
              </div>
              <span class="ob-float ob-float--one">单班视角</span>
              <span class="ob-float ob-float--two">本机存储</span>
            </div>

            <div v-else-if="step === 1" key="network" class="ob-visual ob-visual--network">
              <div class="ob-network">
                <span class="ob-node ob-node--main">
                  <span class="ob-node__dot"></span>
                  主节点
                </span>
                <span class="ob-node ob-node--a">班委 A</span>
                <span class="ob-node ob-node--b">班委 B</span>
                <span class="ob-node ob-node--c">班委 C</span>
                <svg viewBox="0 0 430 300" fill="none">
                  <path d="M215 150 100 82M215 150l130-72M215 150 98 226M215 150l130 76" />
                  <circle cx="215" cy="150" r="72" />
                  <circle cx="215" cy="150" r="112" />
                </svg>
              </div>
              <p class="ob-network__note">同一班级 · 局域网内增量同步</p>
            </div>

            <div v-else key="handoff" class="ob-visual ob-visual--handoff">
              <div class="ob-package">
                <span class="ob-package__type">EWCLASS</span>
                <strong>班级交接包</strong>
                <small>只包含本次选择的范围</small>
              </div>
              <div class="ob-handoff-line"></div>
              <div class="ob-review">
                <span class="ob-review__check">✓</span>
                <strong>辅导员预览审核</strong>
                <small>确认后进入正式数据</small>
              </div>
              <span class="ob-float ob-float--three">范围可选</span>
              <span class="ob-float ob-float--four">来源可追溯</span>
            </div>
          </Transition>
        </div>
      </div>

      <footer class="cadre-ob__footer">
        <div class="cadre-ob__dots" aria-hidden="true">
          <span v-for="(_, index) in steps" :key="index" :class="{ 'is-active': index === step }"></span>
        </div>
        <div class="cadre-ob__actions">
          <button v-if="step > 0" type="button" class="cadre-ob__button cadre-ob__button--ghost" @click="prev">
            上一步
          </button>
          <button v-if="step < steps.length - 1" type="button" class="cadre-ob__button cadre-ob__button--primary" @click="next">
            下一步
          </button>
          <button v-else type="button" class="cadre-ob__button cadre-ob__button--primary" @click="finish">
            开始绑定班级
          </button>
        </div>
      </footer>
    </div>
  </section>
</template>

<script setup>
import { ref, onMounted } from 'vue'

const emit = defineEmits(['done'])
const rootEl = ref(null)
const step = ref(0)

const steps = [
  {
    eyebrow: '单班工作区',
    title: '一个班，一台电脑，一套清楚的数据',
    desc: '班干部工作平台只服务你绑定的这个班级。学生、考勤、谈话、评议和班务记录都围绕同一个班级展开。',
    points: ['只显示当前班级，不跨班筛选', '数据优先保存在本机，断网也能用', '绑定后长期固定，换班需要恢复出厂']
  },
  {
    eyebrow: '班内协作',
    title: '班委一起维护，数据留在局域网里',
    desc: '同一班级的班委电脑可以互相发现并增量同步。主节点负责协作与冲突确认，任何一台已绑定电脑都可以担任。',
    points: ['同步的是变更，不覆盖整份数据', '主节点与班长职务相互独立', '每次同步都能看到来源与处理结果']
  },
  {
    eyebrow: '交接给辅导员',
    title: '只交需要交接的内容，不让数据失去边界',
    desc: '需要汇总时，按模块或时间范围生成班级交接包。辅导员端先预览、审核，再进入正式业务数据。',
    points: ['按模块和时间范围选择内容', '导入前预览、去重并处理冲突', '交接来源与处理结果可追溯']
  }
]

function next() {
  step.value = Math.min(step.value + 1, steps.length - 1)
}

function prev() {
  step.value = Math.max(step.value - 1, 0)
}

function goStep(index) {
  step.value = index
}

function finish() {
  emit('done')
}

function onKeydown(event) {
  if (event.key === 'ArrowRight') {
    event.preventDefault()
    next()
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault()
    prev()
  } else if (event.key === 'Home') {
    event.preventDefault()
    goStep(0)
  } else if (event.key === 'End') {
    event.preventDefault()
    goStep(steps.length - 1)
  }
}

onMounted(() => rootEl.value?.focus())
</script>

<style scoped>
.cadre-ob {
  position: fixed;
  inset: 0;
  z-index: 9997;
  display: grid;
  place-items: center;
  overflow: hidden;
  padding: 24px;
  color: var(--text-1);
  background:
    radial-gradient(circle at 16% 12%, color-mix(in srgb, var(--accent) 12%, transparent), transparent 34%),
    radial-gradient(circle at 88% 82%, color-mix(in srgb, var(--signal) 10%, transparent), transparent 34%),
    var(--bg);
  outline: none;
}

.cadre-ob__ambient {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
}

.cadre-ob__glow {
  position: absolute;
  border-radius: 50%;
  filter: blur(80px);
  opacity: .42;
}

.cadre-ob__glow--a {
  top: -18%;
  left: 8%;
  width: 520px;
  height: 520px;
  background: color-mix(in srgb, var(--accent) 38%, transparent);
}

.cadre-ob__glow--b {
  right: 2%;
  bottom: -24%;
  width: 620px;
  height: 620px;
  background: color-mix(in srgb, var(--signal) 26%, transparent);
}

.cadre-ob__grid {
  position: absolute;
  inset: 0;
  opacity: .28;
  background-image:
    linear-gradient(var(--line-2) 1px, transparent 1px),
    linear-gradient(90deg, var(--line-2) 1px, transparent 1px);
  background-size: 52px 52px;
  mask-image: radial-gradient(72% 70% at 50% 46%, #000 0%, transparent 82%);
}

.cadre-ob__shell {
  position: relative;
  display: flex;
  flex-direction: column;
  width: min(1160px, calc(100vw - 48px));
  max-height: calc(100vh - 48px);
  overflow: auto;
  border: 1px solid color-mix(in srgb, var(--line) 82%, transparent);
  border-radius: 28px;
  background: color-mix(in srgb, var(--card) 92%, transparent);
  box-shadow:
    0 36px 90px color-mix(in srgb, var(--text-1) 14%, transparent),
    inset 0 1px 0 var(--card-hi, rgba(255, 255, 255, .72));
  backdrop-filter: blur(24px) saturate(1.12);
  animation: cadre-ob-enter 420ms var(--ease) both;
}

.cadre-ob__topbar,
.cadre-ob__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 20px 28px;
}

.cadre-ob__topbar {
  border-bottom: 1px solid var(--line-2);
}

.cadre-ob__brand {
  display: flex;
  align-items: center;
  gap: 12px;
}

.cadre-ob__brand-mark {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border-radius: 12px;
  color: #fff;
  background: var(--accent);
  box-shadow: 0 8px 22px color-mix(in srgb, var(--accent) 28%, transparent);
  font-size: 16px;
  font-weight: 750;
}

.cadre-ob__brand > span:last-child {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.cadre-ob__brand strong {
  font-size: var(--fs-sm);
  font-weight: 650;
}

.cadre-ob__brand small {
  color: var(--text-3);
  font-size: var(--fs-2xs);
}

.cadre-ob__skip {
  padding: 7px 10px;
  border: 0;
  border-radius: var(--r-sm);
  color: var(--text-3);
  background: transparent;
  font: inherit;
  font-size: var(--fs-xs);
  cursor: pointer;
}

.cadre-ob__skip:hover {
  color: var(--text-1);
  background: var(--card-2);
}

.cadre-ob__body {
  display: grid;
  grid-template-columns: minmax(0, .92fr) minmax(380px, 1.08fr);
  gap: clamp(28px, 5vw, 72px);
  align-items: center;
  min-height: 470px;
  padding: clamp(34px, 5vw, 64px) clamp(32px, 5vw, 64px);
}

.cadre-ob__copy {
  min-width: 0;
}

.cadre-ob__progress {
  display: flex;
  gap: 18px;
  margin-bottom: 40px;
}

.cadre-ob__progress-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 0 0 10px;
  border: 0;
  color: var(--text-mute);
  background: transparent;
  font: inherit;
  font-size: var(--fs-2xs);
  cursor: pointer;
}

.cadre-ob__progress-item::after {
  content: "";
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  height: 2px;
  border-radius: 2px;
  background: transparent;
}

.cadre-ob__progress-item.is-active {
  color: var(--text-1);
}

.cadre-ob__progress-item.is-active::after {
  background: var(--accent);
}

.cadre-ob__progress-item.is-done {
  color: var(--accent-ink);
}

.cadre-ob__progress-index {
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: .04em;
}

.cadre-ob__slide {
  min-height: 300px;
}

.cadre-ob__eyebrow {
  margin: 0 0 13px;
  color: var(--accent-ink);
  font-size: var(--fs-xs);
  font-weight: 650;
  letter-spacing: .08em;
}

.cadre-ob h1 {
  max-width: 560px;
  margin: 0;
  color: var(--text-1);
  font-size: clamp(30px, 3.2vw, 44px);
  font-weight: 720;
  line-height: 1.16;
  letter-spacing: -.045em;
}

.cadre-ob__desc {
  max-width: 570px;
  margin: 20px 0 0;
  color: var(--text-2);
  font-size: var(--fs-body);
  line-height: 1.78;
}

.cadre-ob__points {
  display: grid;
  gap: 11px;
  margin: 26px 0 0;
  padding: 0;
  list-style: none;
}

.cadre-ob__points li {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--text-2);
  font-size: var(--fs-sm);
}

.cadre-ob__points li > span {
  flex: 0 0 auto;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--signal);
  box-shadow: 0 0 0 4px var(--signal-soft);
}

.cadre-ob__visual {
  display: grid;
  place-items: center;
  min-width: 0;
}

.ob-visual {
  position: relative;
  width: min(430px, 100%);
  aspect-ratio: 1.2;
  border: 1px solid var(--line);
  border-radius: 26px;
  background:
    radial-gradient(circle at 84% 16%, var(--accent-soft), transparent 36%),
    var(--card-2);
  box-shadow: var(--sh-sm), inset 0 1px 0 var(--card-hi, rgba(255, 255, 255, .58));
  overflow: hidden;
}

.ob-visual::after {
  content: "";
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(var(--line-2) 1px, transparent 1px),
    linear-gradient(90deg, var(--line-2) 1px, transparent 1px);
  background-size: 34px 34px;
  opacity: .24;
  pointer-events: none;
}

.ob-window {
  position: absolute;
  z-index: 1;
  top: 58px;
  right: 42px;
  bottom: 48px;
  left: 42px;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 18px;
  background: var(--card);
  box-shadow: 0 22px 50px color-mix(in srgb, var(--text-1) 10%, transparent);
}

.ob-window__bar {
  display: flex;
  gap: 6px;
  align-items: center;
  height: 36px;
  padding: 0 14px;
  border-bottom: 1px solid var(--line-2);
  background: var(--card-2);
}

.ob-window__bar i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--line-strong);
}

.ob-window__body {
  display: grid;
  grid-template-columns: 72px minmax(0, 1fr);
  min-height: calc(100% - 36px);
}

.ob-window__rail {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 18px 14px;
  border-right: 1px solid var(--line-2);
}

.ob-window__rail span {
  height: 8px;
  border-radius: 99px;
  background: var(--line);
}

.ob-window__rail span.is-active {
  background: var(--accent);
}

.ob-window__content {
  padding: 24px;
}

.ob-kicker {
  display: block;
  margin-bottom: 8px;
  color: var(--text-mute);
  font-size: 10px;
  letter-spacing: .08em;
}

.ob-window__content strong {
  color: var(--text-1);
  font-size: 23px;
  letter-spacing: -.03em;
}

.ob-window__cards {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-top: 22px;
}

.ob-window__cards span {
  padding: 13px 12px;
  border: 1px solid var(--line-2);
  border-radius: 11px;
  color: var(--text-2);
  background: var(--card-2);
  font-size: 11px;
}

.ob-window__cards span:first-child {
  grid-column: 1 / -1;
  border-color: var(--accent-line);
  background: var(--accent-soft);
}

.ob-float {
  position: absolute;
  z-index: 2;
  padding: 6px 10px;
  border: 1px solid var(--line);
  border-radius: var(--r-pill);
  color: var(--text-2);
  background: var(--card);
  box-shadow: var(--sh-xs);
  font-size: 10.5px;
  font-weight: 600;
}

.ob-float--one {
  top: 34px;
  left: 22px;
}

.ob-float--two {
  right: 20px;
  bottom: 25px;
}

.ob-float--three {
  top: 30px;
  right: 24px;
}

.ob-float--four {
  bottom: 28px;
  left: 24px;
}

.ob-network {
  position: absolute;
  z-index: 1;
  inset: 45px 34px 55px;
}

.ob-network svg {
  width: 100%;
  height: 100%;
  stroke: var(--accent-line);
  stroke-width: 1.4;
}

.ob-network > svg circle {
  stroke-dasharray: 4 7;
}

.ob-node {
  position: absolute;
  z-index: 2;
  display: grid;
  place-items: center;
  min-width: 72px;
  height: 42px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: 13px;
  color: var(--text-2);
  background: var(--card);
  box-shadow: var(--sh-sm);
  font-size: 11px;
  font-weight: 600;
}

.ob-node--main {
  top: 50%;
  left: 50%;
  width: 94px;
  height: 58px;
  transform: translate(-50%, -50%);
  border-color: var(--accent-line);
  color: var(--accent-ink);
  background: var(--accent-soft);
}

.ob-node__dot {
  width: 8px;
  height: 8px;
  margin-bottom: 5px;
  border-radius: 50%;
  background: var(--accent);
  box-shadow: 0 0 0 4px var(--accent-soft);
}

.ob-node--a { top: 2%; left: 5%; }
.ob-node--b { top: 2%; right: 4%; }
.ob-node--c { bottom: 0; left: 5%; }

.ob-network__note {
  position: absolute;
  right: 0;
  bottom: -42px;
  left: 0;
  margin: 0;
  color: var(--text-3);
  font-size: 10.5px;
  text-align: center;
}

.ob-package,
.ob-review {
  position: absolute;
  z-index: 2;
  left: 38px;
  width: 178px;
  padding: 18px;
  border: 1px solid var(--line);
  border-radius: 17px;
  background: var(--card);
  box-shadow: var(--sh-sm);
}

.ob-package {
  top: 42%;
  transform: translateY(-50%);
}

.ob-review {
  right: 36px;
  bottom: 42px;
  left: auto;
}

.ob-package__type {
  display: block;
  margin-bottom: 13px;
  color: var(--accent-ink);
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 700;
  letter-spacing: .08em;
}

.ob-package strong,
.ob-review strong {
  display: block;
  color: var(--text-1);
  font-size: 14px;
}

.ob-package small,
.ob-review small {
  display: block;
  margin-top: 6px;
  color: var(--text-3);
  font-size: 10.5px;
  line-height: 1.5;
}

.ob-review {
  padding-left: 47px;
}

.ob-review__check {
  position: absolute;
  top: 18px;
  left: 16px;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  color: #fff;
  background: var(--signal);
  font-size: 12px;
  font-weight: 700;
}

.ob-handoff-line {
  position: absolute;
  z-index: 1;
  top: 53%;
  left: 215px;
  width: 110px;
  height: 1px;
  background: linear-gradient(90deg, var(--accent-line), var(--signal-line));
}

.ob-handoff-line::after {
  content: "";
  position: absolute;
  top: -3px;
  right: 0;
  width: 7px;
  height: 7px;
  border-top: 1px solid var(--signal);
  border-right: 1px solid var(--signal);
  transform: rotate(45deg);
}

.cadre-ob__footer {
  border-top: 1px solid var(--line-2);
}

.cadre-ob__dots {
  display: flex;
  align-items: center;
  gap: 7px;
}

.cadre-ob__dots span {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--line-strong);
  transition: width var(--dur) var(--ease), background var(--dur) var(--ease);
}

.cadre-ob__dots span.is-active {
  width: 24px;
  border-radius: var(--r-pill);
  background: var(--accent);
}

.cadre-ob__actions {
  display: flex;
  gap: 10px;
}

.cadre-ob__button {
  min-width: 104px;
  min-height: 42px;
  padding: 0 18px;
  border-radius: var(--r-sm);
  font: inherit;
  font-size: var(--fs-sm);
  font-weight: 600;
  cursor: pointer;
  transition: background var(--dur-fast), border-color var(--dur-fast), box-shadow var(--dur-fast);
}

.cadre-ob__button--primary {
  border: 1px solid var(--accent);
  color: var(--accent-contrast);
  background: var(--accent);
  box-shadow: 0 8px 20px color-mix(in srgb, var(--accent) 22%, transparent);
}

.cadre-ob__button--primary:hover {
  border-color: var(--accent-hover);
  background: var(--accent-hover);
}

.cadre-ob__button--ghost {
  border: 1px solid var(--line);
  color: var(--text-2);
  background: var(--card);
}

.cadre-ob__button--ghost:hover {
  border-color: var(--line-strong);
  background: var(--card-2);
}

.cadre-ob__button:focus-visible,
.cadre-ob__skip:focus-visible,
.cadre-ob__progress-item:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.cadre-ob-slide-enter-active,
.cadre-ob-slide-leave-active,
.cadre-ob-visual-enter-active,
.cadre-ob-visual-leave-active {
  transition: opacity 180ms var(--ease), transform 220ms var(--ease);
}

.cadre-ob-slide-enter-from {
  opacity: 0;
  transform: translateX(14px);
}

.cadre-ob-slide-leave-to {
  opacity: 0;
  transform: translateX(-10px);
}

.cadre-ob-visual-enter-from {
  opacity: 0;
  transform: translateY(10px) scale(.985);
}

.cadre-ob-visual-leave-to {
  opacity: 0;
  transform: translateY(-8px) scale(.99);
}

@keyframes cadre-ob-enter {
  from {
    opacity: 0;
    transform: translateY(14px) scale(.994);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@media (max-width: 900px) {
  .cadre-ob {
    padding: 14px;
  }

  .cadre-ob__shell {
    width: calc(100vw - 28px);
    max-height: calc(100vh - 28px);
  }

  .cadre-ob__body {
    grid-template-columns: 1fr;
    min-height: auto;
    gap: 30px;
    padding: 32px 28px;
  }

  .cadre-ob__visual {
    order: -1;
  }

  .ob-visual {
    width: min(380px, 100%);
    max-height: 270px;
  }

  .cadre-ob__progress {
    margin-bottom: 26px;
  }

  .cadre-ob__slide {
    min-height: 0;
  }
}

@media (max-height: 720px) and (min-width: 901px) {
  .cadre-ob__body {
    min-height: 390px;
    padding-top: 32px;
    padding-bottom: 32px;
  }

  .cadre-ob__progress {
    margin-bottom: 24px;
  }

  .ob-visual {
    max-width: 360px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .cadre-ob__shell,
  .cadre-ob-slide-enter-active,
  .cadre-ob-slide-leave-active,
  .cadre-ob-visual-enter-active,
  .cadre-ob-visual-leave-active {
    animation: none !important;
    transition: none !important;
  }
}
</style>
