/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

/**
 * 附件分块断点续传的纯逻辑 —— 唯一实现已下沉到 src/shared/attachmentChunk.js
 * （主进程与渲染层共用）。本文件保留原路径，作为主进程侧的转发出口，
 * 不让既有 require 与测试因搬家而断链。
 */
module.exports = require('../../shared/attachmentChunk.mjs')
