import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (p) => readFileSync(fileURLToPath(new URL('../../src/renderer/src/' + p, import.meta.url)), 'utf8')

/** Q-5：majorScores 集合在 store 的快照/恢复链条上登记齐全（静态守卫）。 */
describe('Q-5 majorScores 集合登记', () => {
  it('切片、暴露、快照、恢复四处都有 majorScores', () => {
    expect(read('stores/slices/records.js')).toContain('majorScores: ref([])')
    expect(read('stores/appStore.js')).toContain('attachments, reviewRounds, partyMeetings, majorScores,')
    expect(read('stores/snapshot.js')).toContain("'majorScores'")
    expect(read('stores/lifecycle.js')).toContain('refs.majorScores.value')
  })
})
