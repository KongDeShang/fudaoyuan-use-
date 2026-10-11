import { describe, it, expect } from 'vitest'
import {
  resolveUpdateSource, normalizeUrl, readUpdateSourceOverride, CONFIG_FILE, ENV_KEY
} from '../src/main/updateSource.js'

/**
 * 自建更新源（第 6 期 · 修正 6）。
 *
 * 这一层的价值全在**边界**上：地址写错了要报出来，而不是悄悄退回内置那条 ——
 * 否则一次笔误的表现是「怎么还是旧地址」，真正的原因一个字都看不到。
 */

const fakeFs = (files = {}) => ({
  existsSync: (p) => Object.prototype.hasOwnProperty.call(files, p),
  readFileSync: (p) => {
    if (!(p in files)) throw new Error('ENOENT')
    return files[p]
  }
})
const fakePath = { join: (...p) => p.join('/') }

describe('normalizeUrl：只认 http(s)，且必须是目录形式', () => {
  it('https 补上结尾斜杠（generic provider 是在它后面拼文件名）', () => {
    const r = normalizeUrl('https://up.example.edu/releases')
    expect(r.ok).toBe(true)
    expect(r.url).toBe('https://up.example.edu/releases/')
    expect(r.warning).toBe(undefined)
  })
  it('已经有斜杠就不动它', () => {
    expect(normalizeUrl('https://up.example.edu/releases/').url).toBe('https://up.example.edu/releases/')
  })
  it('http 允许，但要带一句「没加密」的提醒（校园网自建服务常常没有证书）', () => {
    const r = normalizeUrl('http://10.0.0.5/updates')
    expect(r.ok).toBe(true)
    expect(r.warning).toContain('http')
  })
  it('没有协议的、别的协议的、带账号密码的，一律不收', () => {
    expect(normalizeUrl('up.example.edu/releases').ok).toBe(false)
    expect(normalizeUrl('file:///D:/releases').ok).toBe(false)
    expect(normalizeUrl('javascript:alert(1)').ok).toBe(false)
    expect(normalizeUrl('ftp://up.example.edu/').ok).toBe(false)
    expect(normalizeUrl('https://user:pw@up.example.edu/').ok).toBe(false)
    expect(normalizeUrl('   ').ok).toBe(false)
    expect(normalizeUrl(null).ok).toBe(false)
  })
})

describe('resolveUpdateSource：环境变量优先，写错就报错、不悄悄退回', () => {
  it('两边都没配 → not-ok，origin 是 none（调用方照旧用内置的 app-update.yml）', () => {
    const r = resolveUpdateSource({})
    expect(r.ok).toBe(false)
    expect(r.origin).toBe('none')
    expect(r.error).toBe('')
  })
  it('环境变量合法 → 用它', () => {
    const r = resolveUpdateSource({ envUrl: 'https://a.example.edu/x' })
    expect(r.origin).toBe('env')
    expect(r.url).toBe('https://a.example.edu/x/')
  })
  it('**环境变量写错时不退回配置文件**（否则「怎么还是旧地址」查不出来）', () => {
    const r = resolveUpdateSource({
      envUrl: '不是一个网址',
      fileText: JSON.stringify({ url: 'https://file.example.edu/ok/' })
    })
    expect(r.ok).toBe(false)
    expect(r.origin).toBe('env')
    expect(r.error).toContain(ENV_KEY)
  })
  it('没有环境变量时看配置文件', () => {
    const r = resolveUpdateSource({ fileText: JSON.stringify({ url: 'https://file.example.edu/ok' }) })
    expect(r.ok).toBe(true)
    expect(r.origin).toBe('file')
    expect(r.url).toBe('https://file.example.edu/ok/')
  })
  it('配置文件坏掉要说清是坏在哪，而不是当没配', () => {
    expect(resolveUpdateSource({ fileText: '{ 不是 json' }).error).toContain('JSON')
    expect(resolveUpdateSource({ fileText: '[]' }).error).toContain('对象')
    expect(resolveUpdateSource({ fileText: JSON.stringify({ url: 'nope' }) }).error).toContain('url')
  })
  it('配置文件里没有 url 字段 → 当没配（不是错误）', () => {
    const r = resolveUpdateSource({ fileText: JSON.stringify({ note: '只看 url' }) })
    expect(r.ok).toBe(false)
    expect(r.origin).toBe('none')
    expect(r.error).toBe('')
  })
})

describe('readUpdateSourceOverride：从 userData 读那份文件', () => {
  it('文件在 → 用里面的地址', () => {
    const file = 'C:/data/' + CONFIG_FILE
    const r = readUpdateSourceOverride({
      fs: fakeFs({ [file]: JSON.stringify({ url: 'https://school.example.edu/up/' }) }),
      path: fakePath, userDataDir: 'C:/data', env: {}
    })
    expect(r.ok).toBe(true)
    expect(r.url).toBe('https://school.example.edu/up/')
  })
  it('文件不在 / 读不出来 → 当没配（一个读不了的配置不该让更新整个不可用）', () => {
    expect(readUpdateSourceOverride({ fs: fakeFs(), path: fakePath, userDataDir: 'C:/data' }).ok).toBe(false)
    const boom = { existsSync: () => true, readFileSync: () => { throw new Error('EACCES') } }
    expect(readUpdateSourceOverride({ fs: boom, path: fakePath, userDataDir: 'C:/data' }).ok).toBe(false)
  })
  it('环境变量仍然优先于文件', () => {
    const file = 'C:/data/' + CONFIG_FILE
    const r = readUpdateSourceOverride({
      fs: fakeFs({ [file]: JSON.stringify({ url: 'https://file.example.edu/' }) }),
      path: fakePath, userDataDir: 'C:/data',
      env: { [ENV_KEY]: 'https://env.example.edu/' }
    })
    expect(r.origin).toBe('env')
    expect(r.url).toBe('https://env.example.edu/')
  })
  it('没有 userDataDir 时不碰文件系统，也不抛', () => {
    expect(readUpdateSourceOverride({ env: {} }).ok).toBe(false)
  })
})
