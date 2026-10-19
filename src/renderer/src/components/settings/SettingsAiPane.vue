/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div id="sec-models" class="settings-inline-section">
    <template v-if="aiChatOk">
    <section class="ai-expression-setting">
      <div class="ai-expression-setting__copy">
        <div class="ai-expression-setting__title">AI 回答长度</div>
        <p>控制回答展开多少，不改变事实和统计口径。简单问题可以一两句说清，复杂问题再补依据或下一步。</p>
      </div>
      <el-radio-group v-model="answerLength" size="small" @change="saveAnswerLength">
        <el-radio-button value="short">简短</el-radio-button>
        <el-radio-button value="standard">标准</el-radio-button>
        <el-radio-button value="detailed">详细</el-radio-button>
      </el-radio-group>
    </section>
    <section class="ai-expression-setting">
      <div class="ai-expression-setting__copy">
        <div class="ai-expression-setting__title">AI 表达密度</div>
        <p>只影响欢迎、情绪承接和提醒里的轻量表情；复制、统计、安全和写操作始终不出现表情，功能图标始终保留。</p>
      </div>
      <el-radio-group v-model="expressionDensity" size="small" @change="saveExpressionDensity">
        <el-radio-button value="off">关闭</el-radio-button>
        <el-radio-button value="light">轻量</el-radio-button>
        <el-radio-button value="medium">适中</el-radio-button>
      </el-radio-group>
    </section>
    <!-- 「连接外部网络」开关放在最上面：它的状态在主进程，这一面只是操作面。 -->
    <NetPanel />
    <!-- 与 `/models` 那一页共用同一个组件，避免两份界面各自演化。 -->
    <ModelPanel />
    </template>
    <section v-else class="ai-expression-setting">
      <div class="ai-expression-setting__copy">
        <div class="ai-expression-setting__title">基础版不包含 AI</div>
        <p>当前版本只提供学生工作管理功能。升级到标准版后，可以设置回答长度、表达密度并下载 4B/8B 本地模型。</p>
      </div>
    </section>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import NetPanel from './NetPanel.vue'
import ModelPanel from '../model/ModelPanel.vue'
import { useFeature } from '../../features/useFeature'
import {
  getExpressionDensity,
  setExpressionDensity as persistExpressionDensity
} from '../../utils/ai/expressionDensity'
import {
  getAnswerLength,
  setAnswerLength as persistAnswerLength
} from '../../utils/ai/answerLength'

const expressionDensity = ref(getExpressionDensity())
const answerLength = ref(getAnswerLength())
const { ok: aiChatOk } = useFeature('ai.chat')
function saveExpressionDensity(value) {
  expressionDensity.value = persistExpressionDensity(value)
}
function saveAnswerLength(value) {
  answerLength.value = persistAnswerLength(value)
}
</script>

<style scoped>
.ai-expression-setting {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  margin-bottom: 16px;
  padding: 16px 18px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-md);
  background: var(--card);
}
.ai-expression-setting__title {
  font-size: 14px;
  font-weight: 650;
  color: var(--text-1);
}
.ai-expression-setting__copy p {
  max-width: 640px;
  margin: 6px 0 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-3);
}
@media (max-width: 760px) {
  .ai-expression-setting {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
