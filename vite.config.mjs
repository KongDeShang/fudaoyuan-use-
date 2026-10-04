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
    environment: 'node'
  }
})