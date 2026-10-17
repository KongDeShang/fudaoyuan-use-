/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

import { ref } from 'vue'

/**
 * AI 抽屉的跨组件打开信号。
 *
 * 这一层刻意只依赖 Vue：选中文本浮层会在首屏常驻，AiDock 也必须在启动后监听
 * 快捷键；若它们直接 import chatSession，就会把整套问答/规划/模型桥接代码静态
 * 拉进首屏。真正的提问逻辑由用户触发时再动态加载 chatSession，两边通过这个
 * 轻量计数器汇合。计数器而不是布尔值的原因同 chatSession.askSelected：连续两次
 * 请求都必须被抽屉看到。
 */
export const aiDockOpenRequest = ref(0)

export function requestAiDock() {
  aiDockOpenRequest.value += 1
}
