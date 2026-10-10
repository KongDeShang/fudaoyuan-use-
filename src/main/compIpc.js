/* ==================================================
 * 教育工作台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

/**
 * 竞赛条目的通知文件 IPC（批次七 · 7F）：addFile / openFile / deleteFile /
 * listFiles / readFile / revealFile，落在 userData/comp-files。
 *
 * 与政策附件（policyIpc.js）是同一套实现（recordFilesIpc.js 的工厂），
 * 只换了目录名与通道前缀。**为什么仍要分两个目录**：
 * `comp:listFiles` 是"把 comp-files 里所有文件列出来"，政策附件混进来
 * 就会让竞赛详情页把一个政策 PDF 认成自己的通知文件（反之亦然）——
 * 两个列表都是按"这个名字在我这一批里存不存在"来判断"文件还在不在本机"的。
 *
 * 分开的是**归属**，共用的是**规矩**。
 */
const { registerRecordFilesIpc } = require('./recordFilesIpc')

function registerCompIpc({ ipcMain, assertTrusted, userDataDir, openPath, revealPath }) {
  return registerRecordFilesIpc({
    ipcMain,
    assertTrusted,
    userDataDir,
    openPath,
    revealPath,
    channelPrefix: 'comp',
    dirName: 'comp-files'
  })
}

module.exports = { registerCompIpc }
