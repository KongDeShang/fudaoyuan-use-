import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import yaml from 'js-yaml'

const ROOT = path.resolve(__dirname, '..', '..')
const editions = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/shared/product-editions.json'), 'utf8'))
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8')
}

describe('双产品构建入口', () => {
  it('班委端有独立 HTML、渲染入口和主进程薄包装', () => {
    expect(fs.existsSync(path.join(ROOT, 'src/renderer/cadre.html'))).toBe(true)
    expect(fs.existsSync(path.join(ROOT, 'src/renderer/src/entries/cadre.js'))).toBe(true)
    expect(fs.existsSync(path.join(ROOT, 'src/main/cadre.js'))).toBe(true)
    expect(read('src/renderer/cadre.html')).toContain('/src/entries/cadre.js')
    expect(read('src/main/cadre.js')).toContain("EDU_APP_EDITION = 'cadre'")
  })

  it('班委外壳复用共享路由，并隐藏跨班筛选', () => {
    const app = read('src/renderer/src/apps/cadre/CadreApp.vue')
    expect(app).toContain('<router-view')
    expect(app).toContain("path: '/students'")
    expect(app).toContain("path: '/talks'")
    expect(app).toContain('aria-label="班级"')
  })

  it('班委打包配置与唯一产品配置一致', () => {
    const config = yaml.load(read('electron-builder.cadre.yml'))
    const cadre = editions.cadre
    expect(config.appId).toBe(cadre.appId)
    expect(config.productName).toBe(cadre.productName)
    expect(config.publish.url).toBe(cadre.updateBaseUrl)
    expect(config.extraMetadata.name).toBe(cadre.userDataName)
    expect(config.extraMetadata.description).toContain(cadre.productName)
    expect(config.extraMetadata.main).toBe(cadre.mainEntry)
    expect(config.directories.output).toBe('release-cadre')
  })

  it('安装向导从构建身份读取产品名和数据目录，不写死辅导员端', () => {
    const nsh = read(path.join('build', 'installer.nsh'))
    expect(nsh).toContain('安装 ${PRODUCT_NAME}')
    expect(nsh).toContain('$APPDATA\\${APP_FILENAME}')
    expect(nsh).not.toContain('$APPDATA\\edu-workbench')
  })

  it('主进程窗口与托盘标题读取当前产品身份', () => {
    expect(read('src/main/index.js')).toContain('title: PRODUCT_CONFIG.productName')
    expect(read('src/main/index.js')).toContain('productName: PRODUCT_CONFIG.productName')
    expect(read('src/main/startup/tray.js')).toContain('${label} · 已驻留后台，点击打开')
  })

  it('package scripts 能分别开发、构建和打包两个产品', () => {
    expect(pkg.scripts['dev:cadre']).toContain('cadre')
    expect(pkg.scripts['build:cadre']).toContain('cadre')
    expect(pkg.scripts['electron:build:cadre']).toContain('build-windows-installer.mjs cadre')
    expect(read('scripts/build-windows-installer.mjs')).toContain("config: 'electron-builder.cadre.yml'")
  })

  it('打包文件包含共享产品配置', () => {
    const config = yaml.load(read('electron-builder.yml'))
    expect(config.files).toContain('src/shared/**/*')
  })
})
