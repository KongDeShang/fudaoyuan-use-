import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { load as yamlLoad } from 'js-yaml'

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

  it('班委外壳复用辅导员端外壳，并锁定单班工作区', () => {
    const entry = read('src/renderer/src/entries/cadre.js')
    expect(entry).toContain("import App from '../App.vue'")
    expect(entry).toContain('bootstrapApp(App)')
    const ctx = read('src/renderer/src/utils/workspaceContext.js')
    expect(ctx).toContain('cadreWorkspaceClassName')
    expect(ctx).toContain("from '../features/productContext'")
    const scope = read('src/renderer/src/components/layout/WorkspaceScope.vue')
    expect(scope).toContain('PRODUCT_CAPABILITIES.isCadre')
  })

  it('班委交接导出使用工作区稳定 classId，而不是班名派生', () => {
    const center = read('src/renderer/src/apps/cadre/CadreExportCenter.vue')
    expect(center).toContain('ensureClassId')
    expect(center).toContain('const classId = String(workspace.value?.classId')
    expect(center).toContain('classId,')
    expect(center).not.toContain('class-${workspace.value.name}')
  })

  it('材料业务写入经过 mutation，不直接改 store 集合', () => {
    const files = [
      'src/renderer/src/components/honor/ClassHonorsDrawer.vue',
      'src/renderer/src/components/party/PartyMeetingsPanel.vue',
      'src/renderer/src/components/review/ReviewRoundsDrawer.vue',
      'src/renderer/src/components/work/WorkSummaryPanel.vue'
    ]
    for (const file of files) {
      const src = read(file)
      const collections = '(honor|partyMeetings|reviewRounds|workSummaries)'
      expect(src, file).toContain('getMutationService')
      expect(src, file).not.toMatch(new RegExp(`store\\.${collections}\\.(push|splice)`))
      expect(src, file).not.toMatch(new RegExp(`store\\.${collections}\\s*=`))
    }
  })

  it('评议能力两端共享，评议组件不做产品判断', () => {
    expect(read('src/renderer/src/views/Honor.vue')).toContain('ReviewRoundsDrawer')
    expect(read('src/renderer/src/views/Finance.vue')).toContain('ReviewRoundsDrawer')
    const drawer = read('src/renderer/src/components/review/ReviewRoundsDrawer.vue')
    expect(drawer).not.toContain('__APP_EDITION__')
    expect(drawer).not.toContain('isCadre')
  })

  it('班委端独有域（班内协作/交接导出）只对班委端可见', () => {
    expect(read('src/renderer/src/domains/cadre-collab/domain.js')).toContain("editions: ['cadre']")
    expect(read('src/renderer/src/domains/cadre-export/domain.js')).toContain("editions: ['cadre']")
  })

  it('班委打包配置与唯一产品配置一致', () => {
    const config = yamlLoad(read('electron-builder.cadre.yml'))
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
    const config = yamlLoad(read('electron-builder.yml'))
    expect(config.files).toContain('src/shared/**/*')
  })
})
