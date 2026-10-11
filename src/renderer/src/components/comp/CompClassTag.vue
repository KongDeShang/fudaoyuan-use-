/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <!-- 徽标上印的是**库里那个编码**（A1/B2…）：用户填的就是它，导出的文件里也这么写。
       可读的那份跟在后面（或悬停时给出），两者都在，谁也不用猜。 -->
  <span v-if="code" class="comp-class-tag" :class="`comp-class-tag--${tone}`" :title="full">
    {{ code }}<span v-if="showLabel && full" class="comp-class-tag__label">{{ full }}</span>
  </span>
</template>

<script setup>
import { computed } from 'vue'
import { compClassLabel, compClassTone } from '../../utils/compClass'

/**
 * 竞赛类别徽标（批次七 · 7F）。
 *
 * 抽成组件而不是在两处各写一段样式：类别徽标在赛事列表、获奖行、科创时间线、
 * 赛事详情四处都出现，散着写四份必然漂移（本页此前与全局样式就发生过这种漂移）。
 *
 * 只传 `code` 也能用：认不出的编码（老数据里允许是自由文本）走默认配色，
 * 原样显示，**不猜**它属于哪一类。
 */
const props = defineProps({
  /** 库里的编码，如 'A1' */
  code: { type: String, default: '' },
  /** 是否把可读的那份（'A 类 · 1 级'）也印在徽标里 */
  showLabel: { type: Boolean, default: false }
})

const tone = computed(() => compClassTone(props.code))
const full = computed(() => compClassLabel(props.code))
</script>

<style scoped>
.comp-class-tag {
  display: inline-block;
  margin-left: 8px;
  padding: 1px 8px;
  font-size: 11px;
  font-weight: 600;
  color: #fff;
  background: linear-gradient(135deg, #6B8AFF, #8BA3FF);
  border-radius: 999px;
  vertical-align: 2px;
  white-space: nowrap;
}
/* 三档底色。认不出编码时不加档位类，落在上面那个默认色上 */
.comp-class-tag--b { background: linear-gradient(135deg, #3FBFA0, #62D2B6); }
.comp-class-tag--c { background: linear-gradient(135deg, #E0A34E, #F0BE74); }
.comp-class-tag__label { margin-left: 6px; font-weight: 500; opacity: .92; }
</style>
