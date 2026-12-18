/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 主进程侧脱敏入口。
 *
 * 规则实现已经抽到 `src/shared/sensitiveMask.mjs`（渲染层展示与主进程诊断包共用一份，
 * 不再各自维护第二套）。这里只做 CommonJS 转出，导出名与行为保持与拆分前一致。
 *
 * 注意：旧的诊断包脱敏口径是"默认不导出任何原值"，这一口径由共享模块原样保留；
 * 渲染层展示打码是另一份展示组件的事，不要把两处的取裁混在一起改。
 */

const shared = require('../shared/sensitiveMask.mjs')

module.exports = {
  MASK: shared.MASK,
  maskName: shared.maskName,
  maskStudentNo: shared.maskStudentNo,
  maskPhone: shared.maskPhone,
  maskIdCard: shared.maskIdCard,
  maskText: shared.maskText,
  classifyField: shared.classifyField,
  desensitizeValue: shared.desensitizeValue,
  desensitizeLog: shared.desensitizeLog,
  desensitizeLogs: shared.desensitizeLogs
}
