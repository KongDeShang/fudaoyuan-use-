/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * 政策文件库的附件 IPC（批次七 · 7A）：addFile / openFile / deleteFile / listFiles
 * 与 7C 补上的 readFile（内嵌预览取字节）/ revealFile（在资源管理器里定位）。
 *
 * ── 为什么不是复用 docsIpc ────────────────────────────────────────────
 * 资料库（userData/documents）是**用户自己放东西的地方**，政策附件是**记录的一部分**。
 * 两者共用一个目录会立刻出事：`docs:readAll` 是「把目录里所有文件都列出来」，
 * 政策附件混进去就变成资料库里凭空多出一堆用户没放过的文件；反过来，用户在资料库里
 * 删掉一个文件，会顺手删掉某条政策记录的正文来源 —— 而记录还指着一个不存在的文件。
 *
 * 所以目录分开（userData/policy-files），而**规矩一字不差地复用**：
 * 扩展名白名单、64MB 上限、落点复核全部来自 docsIpc 的导出，
 * 不在这里抄第二份 —— 抄一份就等于以后会有一处漏掉新规矩。
 *
 * ── 实现搬家的说明（批次七 · 7F）─────────────────────────────────────
 * 7F 给竞赛条目加通知文件，需要的是**同一套东西**、只是目录名和通道前缀不同。
 * 于是实现搬到了 recordFilesIpc.js 的工厂里，这里只负责把政策这一份参数传进去。
 * 对外契约（`policy:*` 六个通道、落盘目录、返回值形状、错误话术）一个字没变，
 * tests/policyIpc.test.js 原样通过就是这次搬家的回归证明。
 */
const { registerRecordFilesIpc, safeBaseName } = require('./recordFilesIpc')

/**
 * @param {{ipcMain:any, assertTrusted:(event:any) => void, userDataDir:() => string,
 *   openPath?:(p:string) => Promise<string>, revealPath?:(p:string) => void}} deps
 *   （函数参数一律写**签名**：写成 `Function` 会在透传处报「匹配不上那个签名」—— 本期第 N 次。）
 *   openPath / revealPath 是**可选**的（recordFilesIpc 那边就是这么声明的，缺省用 shell 默认实现）——
 *   不写 JSDoc 时它们从解构里被推成必填，调用方（index.js）就报「少 openPath / revealPath」。
 */
function registerPolicyIpc({ ipcMain, assertTrusted, userDataDir, openPath, revealPath }) {
  return registerRecordFilesIpc({
    ipcMain,
    assertTrusted,
    userDataDir,
    openPath,
    revealPath,
    channelPrefix: 'policy',
    dirName: 'policy-files'
  })
}

module.exports = { registerPolicyIpc, safeBaseName }
