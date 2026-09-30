/**
 * 手机同步工具
 * 参考辅导员平台 sync.js
 * 通过文件交换实现跨设备同步
 */

import { buildPackage, applyPackage, diffPackages } from './bridge'
import { toDateStr } from './dates'

/**
 * 导出同步文件
 * @param {Object} store - appStore 实例
 * @returns {Blob} JSON 文件
 */
export function exportSyncFile(store) {
  const pkg = buildPackage(store)
  const json = JSON.stringify(pkg, null, 2)
  return new Blob([json], { type: 'application/json' })
}

/**
 * 下载同步文件
 */
export function downloadSyncFile(store) {
  const blob = exportSyncFile(store)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `edu-workbench-sync-${toDateStr()}.json`
  a.click()
  URL.revokeObjectURL(url)
}

/**
 * 导入同步文件
 * @param {File} file - 文件对象
 * @param {Object} store - appStore 实例
 * @param {Object} options
 * @param {string} options.mode - 'replace' / 'merge'
 * @returns {Object} 导入结果
 */
export async function importSyncFile(file, store, options = {}) {
  const { mode = 'merge' } = options
  const text = await file.text()
  const pkg = JSON.parse(text)

  if (!pkg.data && !pkg.students) {
    throw new Error('无效的同步文件')
  }

  const localPkg = buildPackage(store)
  const remoteData = pkg.data || pkg

  if (mode === 'merge') {
    const diff = diffPackages(localPkg.data, remoteData)
    applyPackage(store, pkg, { mode: 'merge' })
    return { mode: 'merge', diff }
  } else {
    applyPackage(store, pkg, { mode: 'replace' })
    return { mode: 'replace' }
  }
}