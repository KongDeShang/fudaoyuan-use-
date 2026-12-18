/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/** AI 会话门面（T2-B1/T2-B3）：状态在 session/，流程在 send/modelCalls/finalize。 */
export {
  messages, inputText, aiContext, setAiContext, lastTask, busy, waitPhase, busySince,
  liveThinking, liveAnswer, liveProgress, noModel, llmState, llmTierId, llmTag,
  refreshStatus, refreshModelPresence
} from '../../ai/session/runtime'
export { copyText, getTimeStr } from '../../ai/session/helpers'
export {
  looksCasualChat, prefersFastAnswer, guardCasualText, buildCasualPrompt, cleanCasualText, isDegenerateModelText, stripCasualRedirect, trimIncompleteTail, trimUnclosedTail, trimDegenerateRepetition, stripModelMetaReasoning, limitFollowupQuestions, casualFailureText, needsHistoryContext
} from '../../ai/session/casual'
export { buildTurnHistory } from '../../ai/session/helpers'
export { confirmWriteProposal, cancelWriteProposal, rollbackWriteProposal, writePending } from '../../ai/session/writes'
export {
  uploadImportFile, refineFileImport, confirmFileImport,
  cancelFileImport, rollbackFileImport, isImportPending as importPending
} from '../../ai/session/fileImports'
export { narrateMessage } from '../../ai/session/narrateMessage'
export { sendMessage } from '../../ai/session/send'
export {
  CASUAL_RETRY_SUFFIX, continueMessage, currentTierHasPlan, currentModelTierId,
  tryAgent, tryCasualChat, tryModelPlan, tryModelQuery
} from '../../ai/session/modelCalls'
export {
  activeSessionId, sessionList, searchSessions, activeTitle, activeTruncated,
  ensureActiveSession, syncWriteQueue, persistConversation, restoreConversation,
  newSession, openSession, deleteSession, renameSession, clearConversation, exportConversation, rollbackTo
} from '../../ai/session/persistence'
export { generating, stopGenerating } from '../../ai/session/stop'
export { initSession } from '../../ai/session/init'
export { copyAnswer, materializeReportCards } from '../../ai/session/answerActions'
export { quickAsk, continueLastTask, openRequest, askSelected, sendLens } from '../../ai/session/shortcuts'
