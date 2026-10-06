/**
 * 发布说明里的「本次变更」。
 *
 * 为什么单独一个模块：这段文字原先**写死在 release.js 的数组里**，于是
 * 版本号升上去、这段文字不会跟着动。2026-10-06 就是这样：包已经是 2.0.0，
 * 发布说明的「本次变更」还停在三年前那几条（1.1–1.4 的功能），而那一版真正
 * 加进去的虚拟滚动、政策 OCR、硬件检测、35 条审查修复一个字都没提 ——
 * 交付物看起来"有说明"，实际是错的说明，比没有还糟。
 *
 * 现在按版本号取：**这一版没写就明确说没写**，绝不回落到上一版的列表
 * （见 changesFor）。`tests/releaseChanges.test.js` 守着"当前版本必须有"。
 *
 * 写法：一条一句，用户能看懂的话，不加版本内号（1.1、2.3 这种是内部开发
 * 批次号，对用户没有意义）。
 */

const CHANGES = {
  '2.0.0': [
    '离线激活码授权体系：RSA 验签、档位控制、关键操作二次确认',
    '30 天标准版全功能试用：设备指纹防换机、时间防护、到期后数据保留',
    '工作总结生成与导出、发布页与升级页',
    '虚拟滚动：日志等长列表在万级数据下也能顺畅滚动',
    '学生轨迹视图：画像页按学年分组，串起该生的全部事件',
    '政策 OCR：图片与扫描件 PDF 本地识别，断网可用',
    '硬件检测与模型推荐：一键检测本机并推荐合适档位',
    '学生对比视图：多人指标对比表与归一化雷达',
    'HTML 报告排版重做：五种报告形态、打印样式，零外部依赖',
    '全局交互打磨与界面升级：过渡曲线统一、品牌色与纸张质感',
    '数据安全与健壮性：35 条审查问题逐条修复，每条都有回归测试'
  ]
}

/**
 * 取某一版的变更列表。
 *
 * 拿不到就**明说拿不到**：回落到"最近一版"是最糟的选择 —— 它会印出一份
 * 看着煞有介事的、属于别的版本的说明，而且没有任何迹象表明它过期了。
 *
 * @param {string} version 形如 '2.0.0'
 * @returns {string[]} 至少一条（可能是"待填写"提示）
 */
function changesFor (version) {
  const list = CHANGES[version]
  if (Array.isArray(list) && list.length) return list
  return [`（本版变更待填写：请在 scripts/release-changes.js 的 CHANGES 里补上 ${version}）`]
}

/** 这一版到底写没写（release.js 用它决定要不要在控制台喊一声） */
function hasChanges (version) {
  return Array.isArray(CHANGES[version]) && CHANGES[version].length > 0
}

module.exports = { CHANGES, changesFor, hasChanges }
