/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）



/**
 * 吊销名单（授权防破解 · 阶段 D 补丁）。
 *
 * 离线签名有一个硬限制：激活码一旦签发就无法"远程作废"，只能等 `exp` 到期。
 * 本模块给一条可操作的收口办法 —— **吊销名单**：
 *
 *   捆绑默认名单 `src/main/revoked.json`（打进 asar，随应用版本下发 ——
 *   你每发一版，把要吊销的 `lic` 编号加进去，用户升级后该码立刻失效）；
 *   另读 `userData/revoked.json`（开发者可临时丢一份实现"不发版也吊销"）。
 *
 * 判据：激活码载荷里的 `lic`（授权编号，形如 EW-XXXXXX）命中名单即视为被吊销，
 * 在 `loadLicense` 里按"未激活 + 明确原因"处理，渲染层据此如实提示。
 *
 * 注意：这份名单只记**授权编号**，不含学生数据、不含客户信息 —— 可随包公开。
 */

const fs = require('fs')
const path = require('path')

/**
 * 授权编号的**归一**（审计 L3）。
 *
 * ⚠️ 吊销名单是**人写的**：`revoked.json` 可能被手工编辑或从聊天记录里粘贴，
 * 于是出现 `ew-ab12cd` 这种小写写法、或前后带空格。而比对侧一直是精确匹配
 * （`revoked.has(lic)`）—— 名单里写错一个字符，本该吊销的激活码就**照常可用**，
 * 而且**无日志、无提示**。吊销是安全控制，"静默不命中"是它最坏的失败形态：
 * 发名单的人以为已经吊销了，实际什么也没发生。
 *
 * 所以归一放在这里，两侧都走它：名单侧（readIds）与比对侧（license.js）。
 */
/** @param {any} value */
function normalizeLicId(value) {
  return String(value == null ? '' : value).trim().toLowerCase()
}

/** @param {any} file */
function readIds(file) {
  try {
    const obj = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (Array.isArray(obj && obj.lic)) {
      // 只认字符串（数字/对象是写坏了的条目，混进来只会让名单看起来"有一项"），
      // 然后统统归一化 —— 归一之后空串也一并滤掉
      return obj.lic.filter((/** @type {any} */ x) => typeof x === 'string').map(normalizeLicId).filter(Boolean)
    }
  } catch (_) { /* 缺失 / 半截 / 格式坏 → 当空名单，不能因此拦掉正常授权 */ }
  return []
}

/**
 * 合并出"本机当前生效"的吊销编号集合：捆绑默认 + userData 覆盖。
 * @param {string} userDataDir
 * @returns {Set<string>}
 */
function loadRevokedIds(userDataDir) {
  const bundled = readIds(path.join(__dirname, '..', 'revoked.json'))
  const override = userDataDir ? readIds(path.join(userDataDir, 'revoked.json')) : []
  return new Set([...bundled, ...override])
}

module.exports = { loadRevokedIds, readIds, normalizeLicId }
