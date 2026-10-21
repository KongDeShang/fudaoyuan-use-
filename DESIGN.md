---
version: 1.0
name: edu-workbench-design-system
description: "辅导员工作平台设计系统 — 融合 Linear 的极简暗色仪表盘、Stripe 的专业数据密集排版、Notion 的内容友好卡片体系。面向高校辅导员/班主任的桌面端管理工具，核心场景：学生档案、考勤点名、成绩分析、谈话记录、预警看板。纯白底 + 深靛蓝品牌色（单一方案）+ 浅色/深色两态全覆盖。"

# ============================================================
# 设计系统：辅导员工作平台
# 适用场景：高校学生管理桌面端（Electron + Web）
# ============================================================

colors:
  # === 主色（v2.9 品牌深靛蓝；值必须与 src/renderer/src/styles/tokens.css 的 --accent* 一致） ===
  # 唯一配色：纯白底 + 深靛蓝品牌色（浅色方案；深色方案写在 tokens.css 的 :root.dark，
  # 主色转为 #6B8AFF，由 <html class="dark"> 切换）
  pure-accent: "#3B5BDB"
  pure-accent-hover: "#4A6AE6"
  pure-accent-active: "#2E4AC4"
  pure-accent-soft: "rgba(59,91,219,0.08)"
  pure-accent-line: "rgba(59,91,219,0.22)"
  pure-signal: "#666666"
  pure-signal-soft: "rgba(102,102,102,0.08)"
  pure-signal-line: "rgba(102,102,102,0.2)"

  # === 语义色 ===
  danger: "#F87171"
  warn: "#FBBF24"
  ok: "#34D399"
  info: "#6B8AFF"
  danger-soft: "rgba(248,113,113,0.1)"
  warn-soft: "rgba(251,191,36,0.1)"
  ok-soft: "rgba(52,211,153,0.1)"
  info-soft: "rgba(107,138,255,0.1)"
  danger-line: "rgba(248,113,113,0.25)"
  warn-line: "rgba(251,191,36,0.25)"
  ok-line: "rgba(52,211,153,0.25)"
  info-line: "rgba(107,138,255,0.25)"
  danger-ink: "#b33431"
  warn-ink: "#8a5d0a"
  success-ink: "#0b7a51"
  info-ink: "#3d5f9c"

  # === 表面与边界（浅色模式） ===
  canvas: "#f5f5f7"
  card: "#ffffff"
  card-2: "#fafafa"
  line: "#e5e5e5"
  line-2: "#f0f0f0"

  # === 文字层级 ===
  text-1: "#111111"
  text-2: "#444444"
  text-3: "#6e6e6e"
  text-mute: "#707070"   # 白底 4.95:1 / AI 气泡底 4.66:1，最浅一档也过 WCAG AA

  # === AI 回答气泡（v2.5.5）—— 整条回答一块底，圆润、有质感 ===
  chat-ai-bubble-bg: "#f7f8fb"
  chat-ai-bubble-line: "rgba(59,91,219,0.08)"
  chat-ai-bubble-radius: "16px"
  chat-ai-bubble-corner: "6px"   # 左上角收小，给头像那边留"对话尾巴"
  chat-ai-bubble-shadow: "0 1px 3px rgba(0,0,0,0.05)"

  # === 深色模式覆盖 ===
  dark-canvas: "#0a0b14"
  dark-card: "rgba(255,255,255,0.04)"
  dark-card-2: "rgba(255,255,255,0.06)"
  dark-line: "rgba(255,255,255,0.08)"
  dark-text-1: "#e8eefb"
  dark-text-2: "#a7b5cf"
  dark-text-3: "#8899b4"
  dark-text-mute: "#808BA0"   # 浮层底 #191b24 上约 5.00:1，仍弱于 text-3
  dark-chat-ai-bubble-bg: "rgba(255,255,255,0.05)"
  dark-chat-ai-bubble-line: "rgba(255,255,255,0.08)"
  dark-chat-ai-bubble-shadow: "0 1px 2px rgba(0,0,0,0.18)"

typography:
  font-sans: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', 'PingFang SC', 'HarmonyOS Sans SC', 'Microsoft YaHei', 'Noto Sans SC', sans-serif"
  font-display: "'Kaiti SC', 'STKaiti', 'PingFang SC', sans-serif"
  font-mono: "'JetBrains Mono', 'Fira Code', 'Cascadia Code', monospace"

  display:
    fontSize: 32px
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: -0.5px
  h1:
    fontSize: 24px
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: -0.3px
  h2:
    fontSize: 20px
    fontWeight: 700
    lineHeight: 1.35
  h3:
    fontSize: 16px
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.6
  body-sm:
    fontSize: 13.5px
    fontWeight: 400
    lineHeight: 1.5
  caption:
    fontSize: 12.5px
    fontWeight: 400
    lineHeight: 1.4
  micro:
    fontSize: 11px
    fontWeight: 400
    lineHeight: 1.3
  button:
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.2

rounded:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 18px
  xxl: 24px
  pill: 999px

spacing:
  "0": 0
  "1": 4px
  "2": 8px
  "3": 12px
  "4": 16px
  "5": 20px
  "6": 24px
  "7": 28px
  "8": 32px
  "9": 36px
  "10": 40px
  section: 48px

shadows:
  xs: "0 1px 2px rgba(0,0,0,.06)"
  sm: "0 1px 3px rgba(0,0,0,.08)"
  md: "0 2px 8px rgba(0,0,0,.1)"
  lg: "0 4px 16px rgba(0,0,0,.12)"
  xl: "0 8px 32px rgba(0,0,0,.16)"
  card-hover: "0 2px 12px rgba(0,0,0,.08)"

motion:
  ease: "cubic-bezier(.32,.72,0,1)"
  ease-in: "cubic-bezier(.4,0,1,1)"
  ease-out: "cubic-bezier(0,0,.2,1)"
  duration-fast: 130ms
  duration: 200ms
  duration-slow: 320ms

# ============================================================
# 组件规范
# ============================================================
components:
  # --- 按钮 ---
  button-primary:
    backgroundColor: "{colors.pure-accent}"
    textColor: "#ffffff"
    typography: "{typography.button}"
    rounded: "{rounded.sm}"
    padding: "8px 16px"
    hover: "{colors.pure-accent-hover}"
    active: "{colors.pure-accent-active}"

  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.text-1}"
    border: "1px solid {colors.line}"
    typography: "{typography.button}"
    rounded: "{rounded.sm}"
    padding: "8px 16px"

  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.text-2}"
    typography: "{typography.button}"
    rounded: "{rounded.sm}"
    padding: "6px 12px"
    hover-bg: "{colors.card-2}"

  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "#ffffff"
    typography: "{typography.button}"
    rounded: "{rounded.sm}"
    padding: "8px 16px"

  # --- 卡片 ---
  card:
    backgroundColor: "{colors.card}"
    border: "1px solid {colors.line}"
    rounded: "{rounded.lg}"
    padding: "20px"
    shadow: "{shadows.xs}"
    hover-shadow: "{shadows.card-hover}"

  card-elevated:
    backgroundColor: "{colors.card}"
    border: "none"
    rounded: "{rounded.lg}"
    padding: "20px"
    shadow: "{shadows.sm}"

  # --- 统计卡片 ---
  stat-card:
    backgroundColor: "{colors.card}"
    border: "1px solid {colors.line}"
    rounded: "{rounded.lg}"
    padding: "20px"
    value-fontSize: "28px"
    value-fontWeight: 700
    label-fontSize: "13px"
    label-color: "{colors.text-3}"

  # --- 状态徽标 ---
  status-badge:
    rounded: "{rounded.pill}"
    padding: "2px 10px"
    fontSize: "12px"
    fontWeight: 500
    variants:
      success: { bg: "{colors.ok-soft}", color: "{colors.success-ink}" }
      warning: { bg: "{colors.warn-soft}", color: "{colors.warn-ink}" }
      danger: { bg: "{colors.danger-soft}", color: "{colors.danger-ink}" }
      info: { bg: "{colors.info-soft}", color: "{colors.info-ink}" }

  # --- 输入框 ---
  input:
    backgroundColor: "{colors.canvas}"
    border: "1px solid {colors.line}"
    textColor: "{colors.text-1}"
    placeholderColor: "{colors.text-mute}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "8px 12px"
    focus-border: "{colors.pure-accent}"

  # --- 侧边栏 ---
  sidebar:
    width: "240px"
    width-collapsed: "68px"
    backgroundColor: "var(--sidebar-bg)"
    border-right: "1px solid {colors.line}"
    item-height: "40px"
    item-rounded: "{rounded.sm}"
    item-hover: "{colors.card-2}"
    active-indicator: "3px solid {colors.pure-accent}"

  # --- 列表项 ---
  list-item:
    padding: "14px 16px"
    rounded: "{rounded.sm}"
    hover-bg: "{colors.card-2}"
    hover-shadow: "{shadows.xs}"
    transition: "background 130ms, box-shadow 130ms"

  # --- 表格 ---
  table:
    header-bg: "{colors.card-2}"
    header-fontWeight: 600
    row-border: "1px solid {colors.line-2}"
    row-hover: "{colors.card-2}"
    cell-padding: "12px 16px"

  # --- 进度条 ---
  progress-bar:
    track-bg: "{colors.line}"
    track-height: "8px"
    track-rounded: "{rounded.pill}"
    fill-rounded: "{rounded.pill}"
    fill-shadow: "0 1px 3px rgba(0,0,0,.12)"
    color-ok: "{colors.ok}"
    color-warn: "{colors.warn}"
    color-danger: "{colors.danger}"

  # --- 头像芯片 ---
  avatar-chip:
    size-default: "32px"
    size-small: "24px"
    size-large: "40px"
    rounded: "50%"
    font-weight: 600
    color: "#ffffff"
    male-gradient: "linear-gradient(135deg, #6B8AFF, #8BA3FF)"
    female-gradient: "linear-gradient(135deg, #F87171, #FCA5A5)"

  # --- 空状态 ---
  empty-state:
    padding: "48px 24px"
    icon-size: "48px"
    title-fontSize: "16px"
    title-fontWeight: 600
    desc-fontSize: "14px"
    desc-color: "{colors.text-3}"

  # --- 聊天气泡 ---
  chat-bubble:
    user-bg: "{colors.pure-accent}"
    user-color: "#ffffff"
    assistant-bg: "{colors.card-2}"
    assistant-color: "{colors.text-1}"
    rounded: "12px"
    tail-rounded: "4px"
    padding: "10px 14px"
    max-width: "70%"

  # --- 日历 ---
  calendar:
    cell-minHeight: "60px"
    cell-hover: "{colors.pure-accent-soft}"
    today-bg: "{colors.pure-accent-soft}"
    event-fontSize: "10px"
    event-bg: "{colors.pure-accent-soft}"
    event-color: "{colors.pure-accent}"

  # --- 流水线进度 ---
  pipeline:
    dot-size: "14px"
    dot-border: "2px solid {colors.line}"
    dot-active-bg: "{colors.pure-accent}"
    dot-active-border: "{colors.pure-accent}"
    line-color: "{colors.line}"
    line-active-color: "{colors.pure-accent}"
    label-fontSize: "12px"

# ============================================================
# 布局规范
# ============================================================
layout:
  sidebar:
    width: 240px
    width-collapsed: 68px
    breakpoint-collapse: 768px
  content:
    max-width: 1400px
    padding: "24px"
  grid:
    gutter: 16px
    columns: 12
  breakpoints:
    mobile: 640px
    tablet: 768px
    desktop: 1024px
    wide: 1400px

# ============================================================
# 无障碍规范
# ============================================================
accessibility:
  focus-ring: "2px solid {colors.pure-accent}"
  focus-offset: "2px"
  min-touch-target: "44px"
  min-contrast-ratio: 4.5
  sr-only: "position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0"

# ============================================================
# 动效规范
# ============================================================
animations:
  page-enter: { property: "opacity, transform", duration: "300ms", easing: "{motion.ease}", from: "opacity:0; translateY(8px)" }
  list-item-enter: { property: "opacity, transform", duration: "200ms", easing: "{motion.ease}", from: "opacity:0; translateY(4px)" }
  card-hover: { property: "box-shadow, border-color", duration: "130ms", easing: "{motion.ease}" }
  sidebar-active: { property: "transform, opacity", duration: "130ms", easing: "{motion.ease}" }
  modal-enter: { property: "opacity, transform", duration: "200ms", easing: "{motion.ease}", from: "opacity:0; scale(0.95)" }
  stat-number: { property: "opacity, transform", duration: "400ms", easing: "{motion.ease}", from: "opacity:0; translateY(12px)" }
