import { describe, it, expect } from 'vitest'
import { resolveEdition } from '../src/main/edition.js'

const read = (content) => (p) => {
  if (content === undefined) throw new Error('ENOENT')
  return content
}

describe('edition · 单安装包角色判定（ADR-010）', () => {
  it('环境变量优先，声明过的值直接采用', () => {
    expect(resolveEdition({ env: { EDU_APP_EDITION: 'cadre' } })).toBe('cadre')
    expect(resolveEdition({ env: { EDU_APP_EDITION: 'counselor' } })).toBe('counselor')
  })

  it('安装目录 edition.json 选班干部', () => {
    const r = resolveEdition({
      execPath: 'C:/Program Files/EduWorkbench/app.exe',
      read: read('{"edition":"cadre"}')
    })
    expect(r).toBe('cadre')
  })

  it('选辅导员/缺文件/坏 JSON 都兜底 counselor，绝不启动失败', () => {
    expect(resolveEdition({
      execPath: 'C:/Program Files/EduWorkbench/app.exe',
      read: read('{"edition":"counselor"}')
    })).toBe('counselor')
    expect(resolveEdition({ execPath: 'C:/x/app.exe', read: read() })).toBe('counselor')
    expect(resolveEdition({ execPath: 'C:/x/app.exe', read: read('not-json') })).toBe('counselor')
    expect(resolveEdition({ execPath: 'C:/x/app.exe', read: read('{"edition":"旗舰版"}') })).toBe('counselor')
  })

  it('环境变量写错也不猜，落到文件与默认值', () => {
    expect(resolveEdition({
      env: { EDU_APP_EDITION: 'team' },
      execPath: 'C:/x/app.exe',
      read: read('{"edition":"cadre"}')
    })).toBe('cadre')
  })
})
