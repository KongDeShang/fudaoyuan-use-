/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * 原子写文件：**先写同目录的临时文件 → fsync → rename 覆盖目标**。
 *
 * 为什么要这一步（审查 C2）：
 *   备份是"数据已经出过事之后唯一能救回来的东西"，而原来的写法是
 *   `fs.writeFileSync(目标, 大 JSON)` —— 这个调用在写第二个字节起就把目标
 *   截成了 0 字节，再一个字一个字填。中途断电、蓝屏、被任务管理器杀掉、
 *   写入目标正好在同步盘上卡住，留下的都是**一个名字正确、内容半截的文件**。
 *   更糟的是「最新备份.json」正是恢复流程的第一候选：用户点"恢复"拿到
 *   `Unexpected end of JSON input`，然后合理地认为"这台机器的备份全坏了"。
 *   rename 是同一卷内的原子操作 —— 要么还是旧那份完整文件，要么已经是新那份，
 *   不存在"半份"这个中间态。
 *
 * 为什么临时文件必须**同目录**：跨卷 rename 在 Windows 上是 EXDEV（失败），
 * 于是"原子写"退化成报错。同目录也保证了它和目标是同一个文件系统的同一条规则。
 *
 * 临时文件用 `.` 开头：备份目录里的轮转（rotateBackups / rotatePreUpdateBackups）
 * 是按前缀 + `.json` 筛的，点开头的半截文件既不会被当成备份读，也不会被算进
 * "保留最近 N 份"里去挤掉真备份。异常路径上一定会把它删掉。
 *
 * 不做的两件事（写清楚边界）：
 *   · 不 fsync 目录 —— 那是"rename 本身要不要持久化"的 POSIX 问题，
 *     Windows 上没有对应概念。这里要保证的是"不会留下半份文件"，不是崩溃一致性。
 *   · 不做备份轮转/命名 —— 那是调用方的事（见 backupIpc / preUpdateBackup）。
 */
const nodeFs = require('fs')
const fsPromises = require('fs').promises
const path = require('path')

/** 同一毫秒内连续两次写入也不能撞临时文件名 */
let seq = 0

/** @param {string} file */
function tempPathFor(file) {
  seq += 1
  return path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${seq}.tmp`)
}

/**
 * @param {string} file 目标绝对路径（目录必须已存在）
 * @param {string|Buffer} data
 * @param {{ fs?: Record<string, any>, encoding?: string }} [options] fs 可注入（preUpdateBackup
 *   那条链本来就允许注入一个 fs 壳），默认用 node 的 fs。
 */
function writeFileAtomic(file, data, options = {}) {
  const fs = options.fs || nodeFs
  const encoding = options.encoding || 'utf-8'
  const tmp = tempPathFor(file)

  let fd = null
  try {
    fd = fs.openSync(tmp, 'w')
    fs.writeFileSync(fd, data, encoding)
    // 先把内容真的交给操作系统，再让它顶上目标的那个名字。
    // 少了这一脚，断电时可能出现"文件名是新的、内容是旧的/空的"。
    fs.fsyncSync(fd)
    fs.closeSync(fd)
    fd = null
    fs.renameSync(tmp, file)
  } catch (error) {
    if (fd !== null) {
      try { fs.closeSync(fd) } catch (_) { /* 关闭失败也不能盖掉真正的错 */ }
    }
    // 半截临时文件不许留在备份目录里：它看起来像我们的文件，却不是备份。
    try { fs.unlinkSync(tmp) } catch (_) { /* 没建起来或删不掉，都不影响原始错误 */ }
    throw error
  }
}

/** `writeFileAtomic` 的 JSON 版本：备份文件全是 `JSON.stringify(payload, null, 2)` */
/** @param {string} file @param {any} payload */
function writeJsonAtomic(file, payload, options = {}) {
  return writeFileAtomic(file, JSON.stringify(payload, null, 2), options)
}

/**
 * 异步版（2.3.4 · F2）：同一套"临时文件 → sync → rename"次序，全部走 fs.promises
 * —— 线程池干活，主进程在 await 之间让路。备份可到几十 MB，同步版每写一次就把
 * IPC/窗口/模型流整条冻住。临时文件清理与错误语义与同步版一致。
 */
/** @param {string} file @param {any} data @param {{fs?:any, encoding?:string}} [options] */
async function writeFileAtomicAsync(file, data, options = {}) {
  const fs = options.fs && options.fs.promises ? options.fs.promises : fsPromises
  const tmp = tempPathFor(file)
  let handle = null
  try {
    handle = await fs.open(tmp, 'w')
    await handle.writeFile(data, options.encoding || 'utf-8')
    // 与同步版同一脚：先把内容交给操作系统再顶名字
    await handle.sync()
    await handle.close()
    handle = null
    await fs.rename(tmp, file)
  } catch (error) {
    if (handle !== null) {
      try { await handle.close() } catch (_) { /* 关闭失败也不能盖掉真正的错 */ }
    }
    try { await fs.unlink(tmp) } catch (_) { /* 没建起来或删不掉，都不影响原始错误 */ }
    throw error
  }
}

/** `writeFileAtomicAsync` 的 JSON 版本 */
/** @param {string} file @param {any} payload */
async function writeJsonAtomicAsync(file, payload, options = {}) {
  return writeFileAtomicAsync(file, JSON.stringify(payload, null, 2), options)
}

module.exports = { writeFileAtomic, writeJsonAtomic, writeFileAtomicAsync, writeJsonAtomicAsync, tempPathFor }
