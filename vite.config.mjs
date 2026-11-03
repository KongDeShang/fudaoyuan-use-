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
    // V-4：retry 会静默吸收 flaky——观察器把「靠重试才过」的用例落盘到
    // tests/report/flaky-retries.txt，由 scripts/check-flaky-retries.mjs 在
    // 发布门禁校验必须为空。default 在前，保持终端输出不变。
    reporters: ['default', resolve(projectRoot, 'scripts/vitest-retry-observer.mjs')],
    coverage: {
      provider: 'v8',
      // vitest 的 root 是 src/renderer；报告统一落到仓库根 coverage/，
      // 这样 scripts/coverage-ratchet.mjs 与 CI 只认一个位置。
      reportsDirectory: resolve(projectRoot, 'coverage'),
      // 覆盖率只算**逻辑**，不算 .vue 与样式。理由：整天在看的是
      // "哪段判定还没被测到"，组件覆盖率本来就靠抽查界面；把 30 个 .vue
      // 一起算进来，只会让这个数掉到两成、从此没人再看它一眼。
      //
      // V-1（2026-11-03）：主进程与 preload 此前从未进过覆盖率报告。两层原因：
      //   ① include 的 '../main/**/*.js' 相对模式不被解析（应写仓库根绝对路径）；
      //   ② @vitest/coverage-v8 默认 relativePath:!allowExternal —— vitest root
      //     （src/renderer）之外的文件一律丢弃，include 写得再对也没用。
      // 修法：allowExternal: true + 绝对路径 glob（正斜杠，Windows 下反斜杠 glob 匹配不到）。
      // 口径说明：renderer 侧有 all-glob 兜底（未测文件计 0%）；main/preload 侧只计
      // 被测试 import 触达的文件，未被任何测试 import 的主进程文件不进分母。
      // scripts/coverage-ratchet.mjs 有结构断言：main/preload 条目为 0 直接失败。
      allowExternal: true,
      include: [
        'src/renderer/src/**/*.js',
        'src/main/**/*.js',
        'src/preload/**/*.js'
      ].map((g) => projectRoot.replace(/\\/g, '/') + '/' + g),
      exclude: [projectRoot.replace(/\\/g, '/') + '/src/renderer/src/utils/demo.js'], // 演示数据生成器，测它等于测自己造的假数据
      reporter: ['text-summary', 'text', 'json-summary']
    }
  }
})
