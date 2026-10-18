/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-collapse class="data-details about-details">
    <el-collapse-item name="about-details">
      <template #title>
        <span class="details-title">详细信息（开发者 / 版权 / 反馈数据）</span>
      </template>

      <div class="about-line">
        <span v-activate class="version-tap" title="连点 5 次打开高级入口" @click="$emit('tap-version')">
          辅导员工作平台 v{{ appVersion }}
        </span>
        · 离线运行 · 数据在本机
        <span v-if="!isElectronMode">（网页预览：数据存在浏览器里）</span>
        <el-tag v-if="advancedUnlocked" size="small" type="warning" effect="plain">高级入口已解锁</el-tag>
      </div>
      <div class="about-line">
        <span>开发者：石家庄铁道大学 · 机械工程学院 · 孔德尚</span>
        <span> · </span>
        <span>Copyright © 2026 保留所有权利</span>
      </div>
      <div v-if="advancedUnlocked" class="about-line about-line--adv">
        <el-button link type="primary" size="small" @click="$emit('open-feedback')">
          带诊断信息的反馈
        </el-button>
      </div>

      <div class="feedback-config feedback-config--row">
        <span class="config-title">反馈收件邮箱</span>
        <el-input
          :model-value="feedbackEmail"
          placeholder="反馈发到这个邮箱"
          aria-label="接收反馈邮箱"
          class="fb-email-input"
          @update:model-value="$emit('update:feedbackEmail', $event)"
          @change="$emit('save-email')"
        />
        <el-tooltip content="发反馈用你自己的邮箱：首次点「发送验证码」时按提示填一次发件邮箱（SMTP），存在本机，之后不再重复。这里只改「反馈送到哪个信箱」。" placement="top">
          <el-icon class="pref-info"><InfoFilled /></el-icon>
        </el-tooltip>
      </div>

      <div v-if="feedbackList.length" class="fb-list">
        <div v-for="f in feedbackList" :key="String(f.id) + '|' + f.time" class="fb-item">
          <div class="fb-item__head">
            <span class="fb-item__mark" :class="'fb-item__mark--' + f.mark">
              {{ f.mark === 'useful' ? '有用' : '答得不对' }}
            </span>
            <span class="fb-item__time">{{ formatFeedbackTime(f.time) }}</span>
            <el-button link size="small" @click="$emit('remove-feedback', f)">撤回</el-button>
          </div>
          <div class="fb-item__q">{{ f.question || '（未记到原问法）' }}</div>
          <div v-if="f.answer" class="fb-item__a">{{ f.answer }}</div>
        </div>
      </div>
      <div v-else class="fb-empty">还没有标记记录。</div>
      <el-button v-if="feedbackList.length" size="small" plain @click="$emit('copy-feedback-json')">
        <el-icon><CopyDocument /></el-icon> 复制成 JSON（做回归用例）
      </el-button>
    </el-collapse-item>
  </el-collapse>
</template>

<script setup>
defineProps({
  appVersion: { type: String, default: '' },
  isElectronMode: { type: Boolean, default: false },
  advancedUnlocked: { type: Boolean, default: false },
  feedbackEmail: { type: String, default: '' },
  feedbackList: { type: Array, default: () => [] }
})
defineEmits([
  'tap-version', 'open-feedback', 'save-email',
  'update:feedbackEmail', 'remove-feedback', 'copy-feedback-json'
])

/** 反馈时间：只给到分钟，历史列表里够用 */
function formatFeedbackTime(t) {
  if (!t) return ''
  const d = new Date(t)
  const pad = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
</script>

<style scoped>
/* 组件独立后，原来挂在 Settings.vue scoped 样式里的规则必须跟着搬过来 ——
   否则折叠展开后这些文字是"裸"的（视觉快照默认折叠，看不到这一层）。 */
.data-details { margin-top: 12px; }
.about-details { margin-top: 10px; }
.details-title { font-size: 13px; color: var(--text-2); font-weight: var(--weight-md); }
.about-line {
  margin-top: 14px; padding-top: 12px;
  border-top: 1px solid var(--line-2);
  font-size: 12px; color: var(--text-3); line-height: 1.8;
}
.about-line--adv { margin-top: 4px; padding-top: 0; border-top: none; }
.version-tap { cursor: default; user-select: none; }
.version-tap:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; border-radius: 3px; }

.feedback-config .config-title { font-size: 13px; font-weight: 600; color: var(--text-1); margin-bottom: 12px; }
.feedback-config--row { display: flex; align-items: center; gap: 8px; }
.feedback-config--row .config-title { margin-bottom: 0; white-space: nowrap; }
.feedback-config--row .fb-email-input { flex: 1; }
.pref-info { margin-left: 4px; vertical-align: -2px; color: var(--el-text-color-secondary); cursor: help; font-size: 14px; }

.fb-list { display: flex; flex-direction: column; gap: 8px; margin-bottom: 12px; }
.fb-item {
  padding: 10px 12px; border-radius: var(--r-sm, 10px);
  background: var(--card-2, #fafafa); border: 1px solid var(--line, #e5e7eb);
}
.fb-item__head { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }
.fb-item__mark {
  font-size: 11px; font-weight: 600; padding: 1px 8px; border-radius: 999px;
  color: var(--accent-contrast);
}
.fb-item__mark--useful { background: var(--success-ink); }
.fb-item__mark--wrong { background: var(--danger-ink); }
.fb-item__time { font-size: 12px; color: var(--text-3); flex: 1; }
.fb-item__q { font-size: 13px; color: var(--text-1); font-weight: 500; }
.fb-item__a {
  margin-top: 4px; font-size: 12px; color: var(--text-3); line-height: 1.5;
  display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden;
}
.fb-empty { font-size: 13px; color: var(--text-3); padding: 6px 0; }
</style>
