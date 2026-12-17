<script setup>
/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 敏感字段的默认脱敏展示（B1-1 · 2026-12-17）。
 *
 * 规则唯一来源：`src/shared/sensitiveMask.mjs`（与主进程诊断包脱敏共用一份）。
 * 只负责"默认打码 + 点开查看"，不做业务判断；**只有辅导员能点开看原文**，
 * 班干部端任何职务都只看到打码结果（`canRevealSensitive` 只对 counselor 返回 true）。
 *
 * 默认打码的字段（需求 39）：手机号、身份证号、家庭情况、心理台账、贫困认定。
 * 姓名/学号不在默认打码范围（列表要靠它们认人），只有手机/证件/上述内容类字段打码。
 *
 * 每次点开查看写一条"查看"日志（不写原值），对应需求 43。
 */
import { computed, ref } from 'vue'
import { maskIdCard, maskPhone } from '@shared/sensitiveMask.mjs'
import { canRevealSensitive } from '../../features/accessControl'
import { useAppStore } from '../../stores/appStore'

const props = defineProps({
  value: { type: [String, Number], default: '' },
  /** 字段 key（如 phone / idCard / family） */
  field: { type: String, default: '' },
  /** 字段中文标签（如 手机号 / 身份证号 / 认定依据） */
  label: { type: String, default: '' },
  /** 所属访问矩阵模块 id（用于判定谁能点开查看） */
  module: { type: String, default: '' },
  /** 日志里显示的模块名（不传时回退到 module） */
  moduleLabel: { type: String, default: '' },
  /** 强制按敏感内容打码（字段名/标签认不出来时由调用方显式声明） */
  sensitive: { type: Boolean, default: false }
})

const store = useAppStore()
const revealed = ref(false)

const text = computed(() => String(props.value ?? ''))

const RE_PHONE_KEY = /^(phone|mobile|tel|telephone|contactphone|parentphone|guardianphone|emergencyphone)$/i
const RE_PHONE_LABEL = /电话|手机|联系方式|联系电话/
const RE_ID_KEY = /^(idcard|idcardno|idnumber|idno|id_no|cardno|passport)$/i
const RE_ID_LABEL = /身份证|证件号|护照/
const RE_CONTENT_KEY = /^(family|familyinfo|psych|psychology|aid|subsid|subsidy|poverty|situation|basis|assessment|intervention)$/i
const RE_CONTENT_LABEL = /家庭|心理|贫困|困难|资助|认定依据|评估|干预|台账|家庭住址/

const kind = computed(() => {
  const key = String(props.field || '')
  const label = String(props.label || '')
  if (RE_ID_KEY.test(key) || RE_ID_LABEL.test(label)) return 'idcard'
  if (RE_PHONE_KEY.test(key) || RE_PHONE_LABEL.test(label)) return 'phone'
  if (RE_CONTENT_KEY.test(key) || RE_CONTENT_LABEL.test(label)) return 'content'
  return ''
})

const PLACEHOLDERS = ['', '—', '-', '未填写', '未登记']
const sensitive = computed(() => (!!kind.value || props.sensitive) && !!text.value && !PLACEHOLDERS.includes(text.value))

const masked = computed(() => {
  if (!sensitive.value) return text.value
  if (kind.value === 'idcard') return maskIdCard(text.value)
  if (kind.value === 'phone') return maskPhone(text.value)
  return '••••••'
})

const canReveal = computed(() => canRevealSensitive(props.module))

function reveal() {
  if (!canReveal.value) return
  revealed.value = true
  const label = props.label || props.field || '敏感字段'
  store.addLog({
    module: props.moduleLabel || props.module || '敏感信息',
    action: '查看',
    target: label,
    detail: `查看敏感字段原文（${label}）`
  })
}
</script>

<template>
  <span v-if="!sensitive || revealed" class="sensitive-text">{{ text }}</span>
  <span v-else class="sensitive-text sensitive-text--masked" :title="canReveal ? '点击查看原文（会记录查看日志）' : '敏感信息已脱敏'">
    <span class="sensitive-text__mask">{{ masked }}</span>
    <el-button
      v-if="canReveal"
      link
      size="small"
      class="sensitive-text__btn"
      :aria-label="`查看${label || field || '敏感字段'}原文`"
      @click.stop="reveal"
    >查看</el-button>
  </span>
</template>

<style scoped>
.sensitive-text--masked {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
}
.sensitive-text__mask {
  font-family: var(--font-mono, ui-monospace, monospace);
  letter-spacing: 0.02em;
  color: var(--text-2, #6b7280);
}
.sensitive-text__btn {
  padding: 0;
  height: auto;
  font-size: 12px;
}
</style>
