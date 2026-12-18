import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'
import { resolve } from 'path'
import { fileURLToPath } from 'url'
import { readFileSync } from 'fs'

const projectRoot = fileURLToPath(new URL('.', import.meta.url))

const pkg = JSON.parse(readFileSync(resolve(projectRoot, 'package.json'), 'utf-8'))
const productEdition = String(process.env.EDU_APP_EDITION || 'counselor').trim()
if (!['counselor', 'cadre'].includes(productEdition)) {
  throw new Error(`未知 EDU_APP_EDITION：${productEdition}`)
}
const rendererHtml = productEdition === 'cadre' ? 'cadre.html' : 'index.html'

export default defineConfig({
  plugins: [
    vue(),
    AutoImport({
      resolvers: [ElementPlusResolver({ importStyle: false })]
    }),
    Components({
      resolvers: [ElementPlusResolver({ importStyle: false })]
    })
  ],
  root: 'src/renderer',
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_EDITION__: JSON.stringify(productEdition)
  },
  build: {
    outDir: '../../dist',
    emptyOutDir: true,
    // G-8：隐藏 sourcemap —— 产物里生成 .map（供崩溃栈回源定位），但不在 JS 里写
    // sourceMappingURL 引用；.map 由 CI 单独存档，不进安装包（见 electron-builder.yml）。
    sourcemap: 'hidden',
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      input: resolve(projectRoot, 'src/renderer', rendererHtml),
      output: {
        manualChunks(id) {
          const rest = id.replace(/\\/g, '/').split('node_modules/')[1]
          if (!rest) return
          if (/^(@vue|vue-router|pinia|vue)\//.test(rest)) return 'vendor-vue'
          if (/^(@element-plus|element-plus)\//.test(rest)) return 'vendor-element'
          if (/^(echarts|vue-echarts|zrender)\//.test(rest)) return 'vendor-echarts'
          if (/^mammoth\//.test(rest)) return 'vendor-mammoth'
          // pdfjs-dist 不能强制分组：它在 docParser.js 里是动态 import，一旦被 manualChunks
          // 提升成固定 vendor chunk，Rollup 会把首屏路由依赖的运行时 helper 也放进该 chunk，
          // index.html 随即 modulepreload vendor-pdfjs。让打包器保留动态 import 边界，PDF.js
          // 只在解析或预览 PDF 时下载。
          if (/^xlsx\//.test(rest)) return 'vendor-xlsx'
        }
      }
    }
  },
  server: {
    port: 5173,
    // 渲染层要 import src/shared/ 下的纯逻辑（附件分块等，与主进程共用一份），
    // 而 vite 的 root 是 src/renderer —— 显式放行仓库根，避免 dev 下被 fs 白名单拦掉。
    fs: { allow: [resolve(projectRoot)] },
    /**
     * **端口被占时必须报错退出，不许换一个口。**
     *
     * Vite 默认是"5173 被占就依次试 5174、5175…"，而 dev 下的 Electron 主进程
     * 加载的是**写死的** `http://localhost:5173`（见 main/index.js createWindow）。
     * 于是端口被占时：5173 上跑的可能是**别人的应用**（本机上就撞过一次，
     * 是另一个项目），而主进程照样把它加载进来 —— 界面是另一个程序的样子，
     * 但 `assertTrusted` 恰好信任这个端口，IPC 全部正常可用。
     * 表现是"改了代码没生效"，而且看起来一切正常。
     */
    strictPort: true,
    watch: {
      ignored: [
        '**/.*.tmpdir/**',
        '**/*.tmp',
        '**/node_modules/**',
        '**/dist/**',
        '**/release/**'
      ]
    }
  },
  resolve: {
    alias: {
      '@': resolve(projectRoot, 'src/renderer/src'),
      '@shared': resolve(projectRoot, 'src/shared')
    }
  },
  test: {
    // vite 的 root 是 src/renderer，vitest 会跟着它扫描；
    // 测试放在仓库根的 tests/ 下，所以这里显式指定扫描目录。
    dir: resolve(projectRoot, 'tests'),
    environment: 'node',
    // T-6：偶发失败自动重试一次（瞬时抖动不打断流水线；根因必须修）。
    retry: 1,
    // 高核机器上默认并行会同时跑大量测试文件，重型扫描类用例（全仓 .vue 导入检查、axe 页面扫描）
    // 会在 5s 默认超时内被饿死并误报；限制并发让全量门禁稳定（2026-12-17 验证）。
    maxWorkers: 8,
    coverage: {
      provider: 'v8',
      // vitest 的 root 是 src/renderer；报告统一落到仓库根 coverage/，
      // 这样 scripts/coverage-ratchet.mjs 与 CI 只认一个位置。
      reportsDirectory: resolve(projectRoot, 'coverage'),
      // 覆盖率只算**逻辑**，不算 .vue 与样式。理由：整天在看的是
      // "哪段判定还没被测到"，组件覆盖率本来就靠抽查界面；把 30 个 .vue
      // 一起算进来，只会让这个数掉到两成、从此没人再看它一眼。
      //
      // 2026-11-20（升级 vitest 5）说明：vitest 5 的 include 无法匹配 vite
      // root（src/renderer）之外的文件，`'../main/**/*.js'` 这类"走出去"的
      // 写法被静默忽略（Windows 下候选路径带反斜杠、picomatch 不认）。实测
      // 绝对路径、**-前缀都救不回来，主进程/preload 不再进入覆盖率统计口径；
      // 棘轮基线已按 renderer-only 口径重锁（tests/benchmarks/coverage.json）。
      include: ['src/**/*.js', '../main/**/*.js', '../preload/**/*.js'],
      exclude: ['src/utils/demo.js'], // 演示数据生成器，测它等于测自己造的假数据
      reporter: ['text-summary', 'text', 'json-summary']
    }
  }
})
