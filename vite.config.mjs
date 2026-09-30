import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'
import { resolve } from 'path'
import { fileURLToPath } from 'url'
import { readFileSync } from 'fs'

const projectRoot = fileURLToPath(new URL('.', import.meta.url))

const SQLJS_WASM = resolve(projectRoot, 'node_modules/sql.js/dist/sql-wasm.wasm')

const pkg = JSON.parse(readFileSync(resolve(projectRoot, 'package.json'), 'utf-8'))

function sqlJsWasm() {
  return {
    name: 'sqljs-wasm',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url || !req.url.startsWith('/sql-wasm.wasm')) return next()
        res.setHeader('Content-Type', 'application/wasm')
        res.setHeader('Cache-Control', 'no-cache')
        res.end(readFileSync(SQLJS_WASM))
      })
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'assets/sql-wasm.wasm',
        source: readFileSync(SQLJS_WASM)
      })
    }
  }
}

export default defineConfig({
  plugins: [
    vue(),
    sqlJsWasm(),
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
    __SQLJS_WASM_URL__: JSON.stringify('./sql-wasm.wasm'),
    __APP_VERSION__: JSON.stringify(pkg.version)
  },
  build: {
    outDir: '../../dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const rest = id.replace(/\\/g, '/').split('node_modules/')[1]
          if (!rest) return
          if (/^(@vue|vue-router|pinia|vue)\//.test(rest)) return 'vendor-vue'
          if (/^(@element-plus|element-plus)\//.test(rest)) return 'vendor-element'
          if (/^sql\.js\//.test(rest)) return 'vendor-sqljs'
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
  }
})