/* ==================================================
 * 班干部工作平台 class-cadre-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

const BLOB_TRANSFER_MODES = ['off', 'diagnostic', 'preview', 'standard']

/** @param {any} value */
function resolveBlobTransferMode(value) {
  const normalized = String(value || '').trim().toLowerCase()
  return BLOB_TRANSFER_MODES.includes(normalized) ? normalized : 'preview'
}

/** @param {string} mode */
function blobTransferCapabilities(mode) {
  const resolved = resolveBlobTransferMode(mode)
  if (resolved === 'off') {
    return {
      mode: resolved,
      protocolVersions: [1],
      blobProtocol: 1,
      capabilities: []
    }
  }
  return {
    mode: resolved,
    protocolVersions: [1, 2],
    blobProtocol: 2,
    capabilities: ['resume-v2', 'blob-offer-v2', 'background-sync-v2']
  }
}

module.exports = {
  BLOB_TRANSFER_MODES,
  resolveBlobTransferMode,
  blobTransferCapabilities
}
