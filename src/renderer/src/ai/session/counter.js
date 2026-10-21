
/** 会话消息自增 id。persistence 与 sendMessage 共用同一份，避免撞车。 */
export const counters = { msg: 0 }
