/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="ai-view">
    <div class="page-header">
      <h2 class="page-title">AI 助手</h2>
      <div class="header-actions">
        <el-button size="small" plain @click="router.push({ path: '/settings', query: { tab: 'ai' } })">
          <el-icon><Setting /></el-icon> 模型与设置
        </el-button>
        <el-button size="small" plain @click="router.push('/help')">
          <el-icon><QuestionFilled /></el-icon> 使用指南
        </el-button>
        <AiSessionMenu />
        <!-- 会话现在会落盘（跟着 appStore 的三层持久化），所以必须给它一个出口：
             存了却清不掉，等于把"我随口问的话"永久写进本机，用户没有反悔的机会。
             ⚠️ 清空清的是**当前这一个**会话，不是全部 —— 全部会话在左边「会话」菜单里
             逐个删。按钮文案必须说清楚这一点，否则用户以为一声令下全没了。 -->
        <el-button v-if="messages.length" size="small" plain @click="clearConversation">
          <el-icon><Delete /></el-icon> 清空本会话
        </el-button>
        <el-button v-if="messages.length" size="small" plain @click="exportConversation">
          <el-icon><Download /></el-icon> 导出
        </el-button>
      </div>
    </div>

    <el-card shadow="never" class="chat-card">
      <AiChatPanel />
    </el-card>
  </div>
</template>

<script setup>
/**
 * AI 助手页 = 页头（导出/清空/引擎徽标）+ 聊天面板。
 *
 * 聊天本身（消息、输入、问与答的全过程）在 utils/ai/chatSession.js，界面在
 * components/ai/AiChatPanel.vue —— 因为同一个会话还要在右下角的**全局抽屉**里
 * 出现（第 2 刀）。这个文件只负责这一页独有的那三样东西，不再自己持一份会话状态。
 */
import { onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AiChatPanel from '../components/ai/AiChatPanel.vue'
import AiSessionMenu from '../components/ai/AiSessionMenu.vue'
import {
  messages, exportConversation, clearConversation, initSession, sendMessage
} from '../utils/ai/chatSession'

const route = useRoute()
const router = useRouter()

// 装载会话（幂等，抽屉那边也会调）。面板自己也会调一次，这里不依赖挂载顺序。
// 其他页面可通过 /ai?ask=... 自动问一次；发送后立刻 replace 掉参数，
// 避免刷新、返回或分享链接时重复提问。
onMounted(async () => {
  await initSession()
  const rawAsk = Array.isArray(route.query.ask) ? route.query.ask[0] : route.query.ask
  const q = String(rawAsk || '').trim()
  if (q) {
    router.replace({ query: { ...route.query, ask: undefined } })
    void sendMessage(q)
  }
})
</script>

<style scoped>
/* 这一页要**铺满整个内容区**（只留侧边栏），所以不再限宽 —— 原来是 900px，
   比设置页那 920 还窄，宽屏上左右各空一大片。正文也不会长到读不下去：
   消息列自己限到 1080px 并居中，见 AiChatPanel 的 .chat-inner。
   这里只保留 .app-main 那 24px 内边距（全站一致）。 */
.ai-view { width: 100%; }

/* el-card / el-input / 禁用按钮的底色取自 Element Plus 的 --el-fill-color-*（默认纯白）。
   这里把聊天卡片用到的三个变量显式接回项目令牌，让输入区和气泡在浅色下是 #fafafa
   而不是刺眼的正白、在深色下跟着卡片走。 */
.chat-card {
  --el-card-bg-color: var(--card);
  --el-fill-color-blank: var(--card-2);
  --el-fill-color-light: var(--card-2);
  height: calc(100vh - 180px);
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}
.chat-card :deep(.el-card__body) { height: 100%; display: flex; flex-direction: column; padding: 0; overflow: hidden; }
</style>
