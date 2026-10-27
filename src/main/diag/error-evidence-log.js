/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）

/**
 * 错误证据日志：把每一份结构化报告追加到 error-evidence.jsonl。
 *
 * 为什么本地还要留一份，既然已经有了 crash-reports/ 与诊断 txt：
 *   · crash-reports 只覆盖**致命**错误（主进程未捕获、渲染进程崩溃）；
 *   · 诊断 txt 是导出时的一次性快照，导出之前发生的错误它不知道；
 *   · 这里记录的是**全部**错误报告（含被 try/catch 吃掉的业务失败），
 *     并且是结构化的 —— 事后可以按指纹统计"这个版本里有几个不同的坑"。
 *
 * 与用户隐私的关系：落盘内容是 normalizeReport 的结果，自由文本已脱敏；
 * 不含学生数据正文、附件、凭据。日志目录 `userData/diagnostics/logs/`
 * 与反馈邮件附件的白名单目录一致（见 feedbackIpc 的 ATTACHMENT_DIR），
 * 这样"把日志附进反馈邮件"天然不需要再开一个放行口。
 */

const path = require('node:path')
const { createJsonlLog } = require('./jsonl-log')
const { normalizeReport, REPORT_FORMAT } = require('./error-report')

const LOG_FILE_NAME = 'error-evidence.jsonl'
const LOG_LINE_FORMAT = 'edu-error-evidence-log-1'
const DEFAULT_MAX_BYTES = 5 * 1024 * 1024

/**
 * @param {{directory: string, maxBytes?: number, fs?: any, path?: any}} options
 */
function createErrorEvidenceLog(options) {
  const opts = /** @type {Record<string, any>} */ (options || {})
  const log = createJsonlLog({
    directory: opts.directory,
    fileName: LOG_FILE_NAME,
    maxBytes: opts.maxBytes || DEFAULT_MAX_BYTES,
    fs: opts.fs,
    path: opts.path
  })
  const seen = new Set()
  let dropped = 0

  /**
   * 记录一份报告（同步返回排队结果，真正的写入在后台）。
   *
   * @param {any} report 渲染层交上来的或本进程生成的报告
   * @returns {{queued: boolean, report_id?: string, deduplicated?: boolean}}
   */
  function record(report) {
    const safe = normalizeReport(report)
    const id = safe.report_id
    if (seen.has(id)) return { queued: true, deduplicated: true, report_id: id }
    seen.add(id)
    // 一次运行最多记 2000 个 id：常驻应用跑几天，Set 不该无限长。
    // 淘汰最旧的（Set 保持插入顺序），淘汰只是去重能力下降，不影响落盘。
    if (seen.size > 2000) {
      const oldest = seen.values().next().value
      if (oldest) seen.delete(oldest)
      dropped += 1
    }
    log.append({ format: LOG_LINE_FORMAT, recorded_at: new Date().toISOString(), report: safe })
    return { queued: true, report_id: id }
  }

  /**
   * 批量导入（如从旧版本迁移、或一次导出后回灌）。
   * @param {any[]} reports
   */
  function recordMany(reports) {
    return (Array.isArray(reports) ? reports : []).map(record)
  }

  async function read() {
    const rows = await log.read()
    return rows
      .filter((row) => row && row.format === LOG_LINE_FORMAT && row.report && row.report.format === REPORT_FORMAT)
      .map((row) => row.report)
  }

  return {
    record,
    recordMany,
    read,
    clear: log.clear,
    flush: log.flush,
    ensure: log.ensure,
    location: log.location,
    health: () => ({ ...log.health(), seen: seen.size, dropped })
  }
}

module.exports = {
  LOG_FILE_NAME,
  LOG_LINE_FORMAT,
  DEFAULT_MAX_BYTES,
  createErrorEvidenceLog,
  evidenceLogDirectory(/** @type {string} */ userDataDir) {
    return path.join(String(userDataDir || ''), 'diagnostics', 'logs', '问题诊断日志')
  }
}
