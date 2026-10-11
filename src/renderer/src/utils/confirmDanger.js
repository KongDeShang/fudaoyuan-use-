/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { ElMessageBox } from 'element-plus'

/**
 * 破坏性操作的统一确认框（B9）。
 *
 * 以前"确认"这件事在应用里有三种写法：`ElMessageBox.confirm` 直接调、
 * 走 `useCrud` 的 confirmDelete、以及**什么都不问就删**（工作总结的历史版本、
 * 宿舍的安全记录、假期名单、赛事通知文件都是这一类）。散在三处的结果是
 * 三种口径：有的连"删的是哪一条"都不说。
 *
 * 这个函数只管**弹**这一下，文案由调用方给（因为只有调用方知道对象是什么）。
 * 约定是那句话里要说全三件事：
 *   ① 删的是**哪一条**（带对象名） ② 删了会**失去什么**
 *   ③ 还能不能**找回来**（能撤销就说怎么撤；不能就直说不能 —— 比如嵌在
 *      宿舍记录里的安全记录，它不在操作日志的快照范围里）
 *
 * 返回值故意设计成布尔而不是抛异常：调用方写 `if (!await ...) return`，
 * 比 `try/catch` 包住整个删除流程更不容易出错 —— 本项目先前正是因为
 * `try` 包得太大，把级联回调抛的错当成了"用户取消"。
 *
 * @param {string} text  确认框正文（说清对象、影响、可恢复性）
 * @param {string} [title='确认删除'] 标题；建议写成「确认删除宿舍」这种带对象名的
 * @param {object} [options] 追加给 ElMessageBox.confirm 的选项
 * @returns {Promise<boolean>} true = 用户点了确认；false = 取消/关闭/按 ESC
 */
export async function confirmDanger(text, title = '确认删除', options = {}) {
  try {
    await ElMessageBox.confirm(String(text == null ? '' : text), title, {
      type: 'warning',
      // 危险操作一律红色：ElMessageBox 的 type 只改图标，确认键的红要自己给。
      confirmButtonClass: 'el-button--danger',
      ...options
    })
    return true
  } catch (_) {
    return false // 取消/关闭是正常路径，不是错误
  }
}
