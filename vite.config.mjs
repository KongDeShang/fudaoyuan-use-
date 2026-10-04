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
    __APP_VERSION__: JSON.stringify(pkg.version)
  },
  build: {
    outDir: '../../dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const rest = id.replace(/\\/g, '/').split('node_modules/')[1]
          if (!rest) return
          if (/^(@vue|vue-router|pinia|vue)\//.test(rest)) return 'vendor-vue'
          if (/^(@element-plus|element-plus)\//.test(rest)) return 'vendor-element'
          if (/^(echarts|vue-echarts|zrender)\//.test(rest)) return 'vendor-echarts'
          if (/^mammoth\//.test(rest)) return 'vendor-mammoth'
          if (/^pdfjs-dist\//.test(rest)) return 'vendor-pdfjs'
          if (/^xlsx\//.test(rest)) return 'vendor-xlsx'
        }
      }
    }
  },
  server: {
    port: 5173,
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
      '@': resolve(projectRoot, 'src/renderer/src')
    }
  },
  test: {
    // vite 的 root 是 src/renderer，vitest 会跟着它扫描；
    // 测试放在仓库根的 tests/ 下，所以这里显式指定扫描目录。
    dir: resolve(projectRoot, 'tests'),
    environment: 'node',
    coverage: {
      provider: 'v8',
      // 覆盖率只算**逻辑**，不算 .vue 与样式。理由：整天在看的是
      // "哪段判定还没被测到"，组件覆盖率本来就靠抽查界面；把 30 个 .vue
      // 一起算进来，只会让这个数掉到两成、从此没人再看它一眼。
      // 路径相对 vite 的 root（src/renderer），所以主进程要写成 ../main。
      include: ['src/**/*.js', '../main/**/*.js', '../preload/**/*.js'],
      exclude: ['src/utils/demo.js'], // 演示数据生成器，测它等于测自己造的假数据
      reporter: ['text-summary', 'text']
    }
  }
})