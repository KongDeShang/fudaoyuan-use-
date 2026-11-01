---
version: 1.0
name: edu-workbench-design-system
description: "辅导员工作平台设计系统 — 冷蓝灰画布、深海蓝品牌色与暖白纸感表面。面向高校辅导员/班主任的桌面端管理工具，核心场景：学生档案、考勤点名、成绩分析、谈话记录、预警看板。单一主视觉 + 浅色/深色两态全覆盖。"

# ============================================================
# 设计系统：辅导员工作平台
# 适用场景：高校学生管理桌面端（Electron + Web）
# ============================================================

colors:
  # === 主色（冷蓝灰画布 + 深海蓝品牌色；值必须与 tokens.css 一致） ===
  pure-accent: "#1F4F7A"
  pure-accent-hover: "#173E5F"
  pure-accent-active: "#12334F"
  pure-accent-soft: "rgba(31,79,122,0.09)"
  pure-accent-line: "rgba(31,79,122,0.22)"
  pure-signal: "#2B7F78"
  pure-signal-soft: "rgba(43,127,120,0.09)"
  pure-signal-line: "rgba(43,127,120,0.22)"

  # === 语义色 ===
  danger: "#C94D4D"
  warn: "#B27B28"
  ok: "#2C796D"
  info: "#2F6E9E"
  danger-soft: "rgba(201,77,77,0.10)"
  warn-soft: "rgba(178,123,40,0.10)"
  ok-soft: "rgba(44,121,109,0.10)"
  info-soft: "rgba(47,110,158,0.10)"
  danger-line: "rgba(201,77,77,0.24)"
  warn-line: "rgba(178,123,40,0.24)"
  ok-line: "rgba(44,121,109,0.24)"
  info-line: "rgba(47,110,158,0.24)"
  danger-ink: "#A63D3D"
  warn-ink: "#825C18"
  success-ink: "#2A7267"
  info-ink: "#2F6E9E"

  # === 表面与边界（浅色模式） ===
  canvas: "#F3F6FA"
  card: "#ffffff"
  card-2: "#F8FAFC"
  line: "#DDE5EF"
  line-2: "#EAF0F6"

  # === 文字层级 ===
  text-1: "#142033"
  text-2: "#334155"
  text-3: "#5B6B7F"
  text-mute: "#667085"

  # === AI 回答气泡（v2.5.5）—— 整条回答一块底，圆润、有质感 ===
  chat-ai-bubble-bg: "#F7F9FC"
  chat-ai-bubble-line: "rgba(31,79,122,0.09)"
  chat-ai-bubble-radius: "16px"
  chat-ai-bubble-corner: "6px"   # 左上角收小，给头像那边留"对话尾巴"
  chat-ai-bubble-shadow: "0 1px 3px rgba(0,0,0,0.05)"

  # === 深色模式覆盖 ===
  dark-canvas: "#111722"
  dark-card: "#18212C"
  dark-card-2: "#1D2834"
  dark-line: "#2B3948"
  dark-text-1: "#F1F5F9"
  dark-text-2: "#C5D0DC"
  dark-text-3: "#A7B4C5"
  dark-text-mute: "#8A98AA"
  dark-chat-ai-bubble-bg: "#202B38"
  dark-chat-ai-bubble-line: "rgba(255,255,255,0.08)"
  dark-chat-ai-bubble-shadow: "0 1px 2px rgba(0,0,0,0.18)"

typography:
  font-sans: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', 'PingFang SC', 'HarmonyOS Sans SC', 'Microsoft YaHei', 'Noto Sans SC', sans-serif"
  font-display: "'Kaiti SC', 'STKaiti', 'PingFang SC', sans-serif"
  font-mono: "'Cascadia Code', 'SFMono-Regular', 'Consolas', 'Liberation Mono', monospace"

  # 不随安装包分发 Web 字体；中文使用系统字体，等宽数字使用系统等宽回退。

  display:
    fontSize: 32px
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: -0.5px
  h1:
    fontSize: 28px
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: -0.3px
  h2:
    fontSize: 19px
    fontWeight: 600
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
  xs: 7px
  sm: 10px
  md: 14px
  lg: 18px
  xl: 20px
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
  xs: "0 1px 2px rgba(20,32,51,.04)"
  sm: "0 2px 8px rgba(20,32,51,.05)"
  md: "0 8px 24px rgba(20,32,51,.06)"
  lg: "0 16px 40px rgba(20,32,51,.08)"
  xl: "0 24px 64px rgba(20,32,51,.11)"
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
    width: "clamp(208px, 12.6vw, 236px)"
    width-collapsed: "64px"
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
    width: "clamp(208px, 12.6vw, 236px)"
    width-collapsed: 64px
    breakpoint-collapse: 768px
  content:
    max-width: 1600px
    padding: "24px 28px 48px"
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
