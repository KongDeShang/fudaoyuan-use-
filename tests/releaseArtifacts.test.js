import { describe, it, expect } from 'vitest'
import { classifyArtifacts, parseLatestYml, verifyLatestYml, STABLE_NAME } from '../scripts/release-artifacts.js'

/**
 * 发布产物的判定与 latest.yml 复核（第 5 期 · 补 B 的工程化缺口）。
 *
 * 这两件事的出错后果都在**用户那边**（收不到更新 / 拉到错位的文件 / 差分失败），
 * 本地一点都看不出来 —— 所以每条失败路径都要在假 IO 上验一遍。
 */

describe('classifyArtifacts：按整名判，不是按子串', () => {
  it('当前版本的产物进 current', () => {
    const r = classifyArtifacts(['edu-workbench-2.2.0-setup.exe'], '2.2.0')
    expect(r.current).toEqual(['edu-workbench-2.2.0-setup.exe'])
    expect(r.foreign).toEqual([])
  })

  it('**子串陷阱**：2.2.0 不能把 12.2.0 的旧包当成自己的（原来就是这么误判的）', () => {
    const r = classifyArtifacts(
      ['edu-workbench-2.2.0-setup.exe', 'edu-workbench-12.2.0-setup.exe'],
      '2.2.0'
    )
    expect(r.current).toEqual(['edu-workbench-2.2.0-setup.exe'])
    expect(r.foreign).toEqual(['edu-workbench-12.2.0-setup.exe'])
  })

  it('固定名副本单独归一类（它是脚本自己生成的，不是外来产物）', () => {
    const r = classifyArtifacts([STABLE_NAME, 'latest.yml', 'x.blockmap'], '2.2.0')
    expect(r.stable).toEqual([STABLE_NAME])
    expect(r.foreign).toEqual(['latest.yml', 'x.blockmap'])
    expect(r.current).toEqual([])
  })

  it('其它版本、别的后缀都算外来；空输入不抛', () => {
    expect(classifyArtifacts(['edu-workbench-2.1.0-setup.exe'], '2.2.0').foreign)
      .toEqual(['edu-workbench-2.1.0-setup.exe'])
    expect(classifyArtifacts(['edu-workbench-2.2.0-setup.zip'], '2.2.0').foreign).toHaveLength(1)
    expect(classifyArtifacts(null, '2.2.0')).toEqual({ current: [], stable: [], foreign: [] })
  })

  it('版本号里的正则元字符被转义（别让 2.2.0 里的点变成通配）', () => {
    expect(classifyArtifacts(['edu-workbench-2X2Y0-setup.exe'], '2.2.0').current).toEqual([])
  })
})

describe('parseLatestYml：只认自己写的形状', () => {
  const YML = [
    'version: 2.2.0',
    'files:',
    '  - url: edu-workbench-2.2.0-setup.exe',
    '    sha512: AAAA==',
    '    size: 123456',
    'path: edu-workbench-2.2.0-setup.exe',
    'sha512: AAAA==',
    'releaseDate: 2026-01-01T00:00:00.000Z'
  ].join('\n')

  it('取出 version / files / path / sha512', () => {
    const o = parseLatestYml(YML)
    expect(o.version).toBe('2.2.0')
    expect(o.files).toEqual([{ url: 'edu-workbench-2.2.0-setup.exe', sha512: 'AAAA==', size: 123456 }])
    expect(o.path).toBe('edu-workbench-2.2.0-setup.exe')
    expect(o.sha512).toBe('AAAA==')
  })
  it('空 / 垃圾输入不抛，给一份空结构', () => {
    expect(parseLatestYml(null).files).toEqual([])
    expect(parseLatestYml('随便写的').files).toEqual([])
  })
})

describe('verifyLatestYml：每条断更路都要拦下来', () => {
  const FILE = 'edu-workbench-2.2.0-setup.exe'
  const good = (over = {}) => {
    const { size = 1000, sha = 'SHA==', extraFiles = [] } = over
    const text = [
      'version: 2.2.0',
      'files:',
      '  - url: ' + FILE,
      '    sha512: ' + sha,
      '    size: ' + size,
      'path: ' + FILE,
      'sha512: ' + sha
    ].join('\n')
    const io = {
      exists: (n) => n === FILE || n === FILE + '.blockmap' || extraFiles.includes(n),
      size: () => size,
      sha512: () => sha
    }
    return { text, io }
  }

  it('一切正常 → ok，且 problems 为空', () => {
    const { text, io } = good()
    const r = verifyLatestYml({ text, version: '2.2.0', io })
    expect(r.problems).toEqual([])
    expect(r.ok).toBe(true)
  })

  it('版本号对不上 → 拦下（latest.yml 与 package.json 必须同源）', () => {
    const { text, io } = good()
    expect(verifyLatestYml({ text, version: '2.3.0', io }).ok).toBe(false)
  })

  it('**缺安装包** → 拦下（客户端会 404）', () => {
    const { text } = good()
    const io = { exists: () => false, size: () => 0, sha512: () => '' }
    const r = verifyLatestYml({ text, version: '2.2.0', io })
    expect(r.ok).toBe(false)
    expect(r.problems.join('')).toContain('不在产物目录里')
  })

  it('**size 对不上** → 拦下（下到一半才发现）', () => {
    const { text, io } = good({ size: 1000 })
    const bad = { ...io, size: () => 999 }
    expect(verifyLatestYml({ text, version: '2.2.0', io: bad }).problems.join('')).toContain('size 对不上')
  })

  it('**sha512 对不上** → 拦下（这正是"校验失败"的成因）', () => {
    const { text, io } = good()
    const bad = { ...io, sha512: () => '别的==' }
    expect(verifyLatestYml({ text, version: '2.2.0', io: bad }).problems.join('')).toContain('sha512 对不上')
  })

  it('**缺 .blockmap** → 拦下（差分的另一半，老版本用户会失败）', () => {
    const { text } = good()
    const io = { exists: (n) => n === FILE, size: () => 1000, sha512: () => 'SHA==' }
    const r = verifyLatestYml({ text, version: '2.2.0', io })
    expect(r.ok).toBe(false)
    expect(r.problems.join('')).toContain('blockmap')
  })

  it('明确不要差分时就不要求 blockmap', () => {
    const { text } = good()
    const io = { exists: (n) => n === FILE, size: () => 1000, sha512: () => 'SHA==' }
    expect(verifyLatestYml({ text, version: '2.2.0', io, expectBlockmap: false }).ok).toBe(true)
  })

  it('顶层 path / sha512 与 files[0] 不一致 → 拦下（自相矛盾的文件）', () => {
    const text = good().text.replace('path: ' + FILE, 'path: 另一个包.exe')
    const r = verifyLatestYml({ text, version: '2.2.0', io: good().io })
    expect(r.problems.join('')).toContain('不一致')
  })
})
