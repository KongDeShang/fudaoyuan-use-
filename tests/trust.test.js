import { describe, it, expect } from 'vitest'
import path from 'path'
import { pathToFileURL } from 'url'
import { createAssertTrusted, isTrustedUrl, isInsideDir, DEV_ORIGIN } from '../src/main/trust.js'

/**
 * 两道闸门的单测。
 *
 * 这一段以前写在 main/index.js 的 registerIpc() 里，而那个文件一加载就要
 * require('electron') —— 于是它从来没有被单独测过。安全判定靠"打包后跑一遍
 * 看会不会崩"来验证，等于没验证：真正想拦的东西（恶意 URL）根本不会出现在
 * 自己的机器上。拆出来之后，下面每一条都是能跑的。
 */

const eventFrom = (url) => ({ senderFrame: { url } })

/** 本产品打包后的渲染目录（与 index.js 的 rendererDirPath 同形）。 */
const DIST_DIR = path.resolve('C:/app/dist')
const DIST_URL = pathToFileURL(path.join(DIST_DIR, 'index.html')).href

describe('isTrustedUrl：不信任前缀，只信任 origin', () => {
  it('开发模式：vite 的 origin 可信', () => {
    expect(isTrustedUrl(`${DEV_ORIGIN}/#/students`, { isPackaged: false })).toBe(true)
    expect(isTrustedUrl(`${DEV_ORIGIN}`, { isPackaged: false })).toBe(true)
    expect(isTrustedUrl(`${DEV_ORIGIN}:5173`, { isPackaged: false })).toBe(false)
  })

  it('开发模式：`@evil.com` 这种前缀绕过要被挡住', () => {
    // 这是本文件存在的理由：`http://localhost:5173@evil.com/` 恰好**以**
    // 'http://localhost:5173' 开头，startsWith 判法会放行，
    // 而它真实的 origin 是 http://evil.com —— 页面在别人手里，IPC 却以为是自己人。
    expect(isTrustedUrl('http://localhost:5173@evil.com/', { isPackaged: false })).toBe(false)
    expect(isTrustedUrl('http://localhost:5173.evil.com/', { isPackaged: false })).toBe(false)
    expect(isTrustedUrl('http://localhost:51730/', { isPackaged: false })).toBe(false)
    expect(isTrustedUrl('https://localhost:5173/', { isPackaged: false })).toBe(false)
  })

  it('打包后只认 file:，且必须落在本产品渲染目录内（别的协议一律拒）', () => {
    const opt = { isPackaged: true, rendererDir: DIST_DIR }
    expect(isTrustedUrl(DIST_URL, opt)).toBe(true)
    expect(isTrustedUrl(`${DIST_URL}#/students`, opt)).toBe(true)
    expect(isTrustedUrl(`${DEV_ORIGIN}/#/`, opt)).toBe(false)
    expect(isTrustedUrl('https://example.com/', opt)).toBe(false)
    expect(isTrustedUrl('data:text/html,<script>1</script>', opt)).toBe(false)
  })

  it('打包后：别的本地 HTML 不算自己人（只判协议等于信任整块硬盘）', () => {
    const opt = { isPackaged: true, rendererDir: DIST_DIR }
    expect(isTrustedUrl(pathToFileURL(path.resolve('C:/Windows/evil.html')).href, opt)).toBe(false)
    // 同前缀兄弟目录：`dist-evil` 与 `dist` 只差几个字符
    expect(isTrustedUrl(pathToFileURL(path.resolve('C:/app/dist-evil/index.html')).href, opt)).toBe(false)
    expect(isTrustedUrl(pathToFileURL(path.resolve('C:/app/dist2/index.html')).href, opt)).toBe(false)
    expect(isTrustedUrl(pathToFileURL(path.resolve('C:/app/index.html')).href, opt)).toBe(false)
  })

  it('打包后没给渲染目录：一律拒绝（宁可开不了，也不放行来历不明的页面）', () => {
    expect(isTrustedUrl(DIST_URL, { isPackaged: true })).toBe(false)
  })

  it('空值与非 URL 不炸，直接判不可信', () => {
    for (const v of ['', null, undefined, 'not a url', 'about:blank', 'javascript:alert(1)']) {
      expect(isTrustedUrl(v, { isPackaged: false }), String(v)).toBe(false)
      expect(isTrustedUrl(v, { isPackaged: true }), String(v)).toBe(false)
    }
  })
})

describe('createAssertTrusted：不可信来源抛错，而不是静默返回', () => {
  it('可信来源不抛', () => {
    const assert = createAssertTrusted({ isPackaged: false })
    expect(() => assert(eventFrom(`${DEV_ORIGIN}/#/`), 'app:version')).not.toThrow()
  })

  it('不可信来源抛错，且错误里带上通道名（不带就只能靠猜是哪个调用被拒了）', () => {
    const assert = createAssertTrusted({ isPackaged: false })
    expect(() => assert(eventFrom('http://evil.com/'), 'backup:export')).toThrow(/backup:export/)
  })

  it('event 本身残缺（没有 senderFrame / sender）也判不可信', () => {
    const assert = createAssertTrusted({ isPackaged: true, rendererDir: DIST_DIR })
    expect(() => assert({}, 'app:version')).toThrow()
    expect(() => assert(undefined, 'app:version')).toThrow()
    // senderFrame 缺失时回落到 sender.getURL()
    expect(() => assert({ sender: { getURL: () => DIST_URL } })).not.toThrow()
    expect(() => assert({ sender: { getURL: () => 'http://evil.com/' } })).toThrow()
  })

  it('打包模式开发地址也不可信（开发/正式两套判定不能串）', () => {
    const assert = createAssertTrusted({ isPackaged: true })
    expect(() => assert(eventFrom(`${DEV_ORIGIN}/#/`))).toThrow()
  })
})

describe('isInsideDir：比到分隔符，拦同前缀的兄弟目录', () => {
  const base = path.resolve('C:/app/userData')

  it('目录本身与目录内的路径都算在里面', () => {
    expect(isInsideDir(base, base)).toBe(true)
    expect(isInsideDir(path.join(base, 'backups', 'a.json'), base)).toBe(true)
  })

  it('同前缀的兄弟目录不算（`userData-evil` 是最经典的那个洞）', () => {
    // 前缀比较（startsWith(dir) 不带分隔符）会把这个判为"在目录里"，
    // 于是 openPath 能把用户带到任意一个同前缀目录去。
    expect(isInsideDir(path.resolve('C:/app/userData-evil/x'), base)).toBe(false)
    expect(isInsideDir(path.resolve('C:/app/userData2'), base)).toBe(false)
  })

  it('上级目录与其它盘不算', () => {
    expect(isInsideDir(path.resolve('C:/app'), base)).toBe(false)
    expect(isInsideDir(path.resolve('D:/app/userData'), base)).toBe(false)
  })

  it('`..` 会被 resolve 掉之后判断，绕不过去', () => {
    expect(isInsideDir(path.join(base, '..', 'userData-evil'), base)).toBe(false)
    expect(isInsideDir(path.join(base, 'backups', '..', '..', 'other'), base)).toBe(false)
    expect(isInsideDir(path.join(base, 'backups', '..', 'x.json'), base)).toBe(true)
  })

  it('空值不抛，判不在里面', () => {
    for (const v of ['', null, undefined]) {
      expect(isInsideDir(v, base)).toBe(false)
      expect(isInsideDir(base, v)).toBe(false)
    }
  })
})
