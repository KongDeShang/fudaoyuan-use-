import { describe, it, expect } from 'vitest'
import { resolveEdition, resolveEditionDetail } from '../src/main/edition.js'

const read = (content) => (p) => {
  if (content === undefined) throw new Error('ENOENT')
  return content
}

const EXE = 'C:/Program Files/EduWorkbench/app.exe'

describe('edition · 单安装包角色判定（ADR-010）', () => {
  it('开发模式：环境变量优先，声明过的值直接采用', () => {
    expect(resolveEdition({ env: { EDU_APP_EDITION: 'cadre' } })).toBe('cadre')
    expect(resolveEdition({ env: { EDU_APP_EDITION: 'counselor' } })).toBe('counselor')
  })

  it('安装目录 edition.json 选班干部', () => {
    const r = resolveEdition({ execPath: EXE, read: read('{"edition":"cadre"}') })
    expect(r).toBe('cadre')
  })

  it('选辅导员/缺文件/坏 JSON 都兜底 counselor，绝不启动失败', () => {
    expect(resolveEdition({ execPath: EXE, read: read('{"edition":"counselor"}') })).toBe('counselor')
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

/**
 * 5.3.1：打包后不认外部环境变量。
 *
 * 这是本次审计里唯一能"一行命令把产品翻面"的口子：
 *   set EDU_APP_EDITION=counselor && 教育工作台.exe
 * 原来的顺序是环境变量永远第一，于是班干部版会加载辅导员的渲染产物、
 * 用辅导员的 userData、注册全部辅导员域 —— 装的时候选的角色等于作废。
 */
describe('edition · 打包后的角色封印', () => {
  it('打包后外部环境变量被忽略，以安装目录 edition.json 为准', () => {
    expect(resolveEdition({
      env: { EDU_APP_EDITION: 'counselor' },
      isPackaged: true,
      execPath: EXE,
      read: read('{"edition":"cadre"}')
    })).toBe('cadre')
  })

  it('打包后即使文件说辅导员，也不能被环境变量改成班干部', () => {
    expect(resolveEdition({
      env: { EDU_APP_EDITION: 'cadre' },
      isPackaged: true,
      execPath: EXE,
      read: read('{"edition":"counselor"}')
    })).toBe('counselor')
  })

  it('进程内锁定的身份照旧生效（独立班委包 src/main/cadre.js 依赖它）', () => {
    expect(resolveEdition({
      env: { EDU_APP_EDITION: 'cadre', EDU_APP_EDITION_LOCKED: '1' },
      isPackaged: true,
      envLocked: true,
      execPath: EXE,
      read: read('{"edition":"counselor"}')
    })).toBe('cadre')
  })

  it('被忽略的环境变量要能被诊断日志看见（不是静默丢弃）', () => {
    const detail = resolveEditionDetail({
      env: { EDU_APP_EDITION: 'counselor' },
      isPackaged: true,
      execPath: EXE,
      read: read('{"edition":"cadre"}')
    })
    expect(detail).toMatchObject({ edition: 'cadre', envDeclared: 'counselor', envIgnored: true })
  })

  it('开发模式不记这条事件（每次 dev 启动都会误报）', () => {
    expect(resolveEditionDetail({
      env: { EDU_APP_EDITION: 'cadre' },
      isPackaged: false,
      execPath: EXE
    }).envIgnored).toBe(false)
  })
})
