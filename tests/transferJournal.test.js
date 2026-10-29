import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { createTransferJournal } = require('../src/main/cadre/transferJournal.js')

describe('持久化传输状态', () => {
  it('保存、读取并合并已校验分块', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ew-transfer-journal-'))
    const journal = createTransferJournal({ dir, now: () => '2026-10-29T00:00:00.000Z' })
    const sha256 = 'a'.repeat(64)
    journal.save({
      sha256,
      totalBytes: 10,
      chunkSize: 4,
      sourceDeviceId: 'dev-hub',
      status: 'transferring',
      verifiedOffsets: [0, 4]
    })
    journal.markVerified(sha256, 8)
    const reopened = createTransferJournal({ dir, now: () => '2026-10-29T00:00:01.000Z' })
    expect(reopened.load(sha256)).toMatchObject({
      sha256,
      totalBytes: 10,
      verifiedOffsets: [0, 4, 8],
      status: 'transferring'
    })
    expect(reopened.list()).toHaveLength(1)
    rmSync(dir, { recursive: true, force: true })
  })

  it('损坏状态文件被隔离，不阻断其他传输', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ew-transfer-journal-'))
    const journal = createTransferJournal({ dir })
    journal.save({ sha256: 'b'.repeat(64), totalBytes: 8, chunkSize: 4 })
    writeFileSync(join(dir, 'cadre-sync', 'blob-state', `${'a'.repeat(64)}.json`), '{bad json')
    expect(journal.load('a'.repeat(64))).toBeNull()
    expect(journal.load('b'.repeat(64))).toMatchObject({ totalBytes: 8 })
    rmSync(dir, { recursive: true, force: true })
  })

  it('完成事件写入脱敏 JSONL journal', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ew-transfer-journal-'))
    const journal = createTransferJournal({ dir, now: () => '2026-10-29T00:00:00.000Z' })
    journal.appendEvent({
      type: 'committed',
      sha256: 'c'.repeat(64),
      bytes: 123,
      durationMs: 45,
      name: '不应写入日志.pdf'
    })
    const events = journal.readEvents()
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ type: 'committed', bytes: 123, durationMs: 45 })
    expect(JSON.stringify(events)).not.toContain('不应写入日志')
    rmSync(dir, { recursive: true, force: true })
  })
})
