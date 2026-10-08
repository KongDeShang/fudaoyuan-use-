/**
 * 教育工作台 - ESLint 配置（扁平配置，ESLint 10）
 *
 * 定位：只拦真错，不管风格。
 */
import js from '@eslint/js'
import pluginVue from 'eslint-plugin-vue'
import globals from 'globals'

export default [
  {
    ignores: [
      'dist/**',
      'release/**',
      // 遗留：不再有"离线包"这种形态（理由见 electron-builder.yml 文件头）。
      // 这个目录是旧流程留下的产物目录，删掉目录之后这一行也可以删。
      'release-online/**',
      'node_modules/**',
      '.tmp-*/**',
      // 2.3 OCR：resources/ocr 下是第三方压缩产物（tesseract worker/core/语言包），
      // 从 node_modules 拷进来做离线资源，不是本仓库代码，跳过 lint
      'resources/ocr/**'
      // 这里原先还忽略了 src/renderer/public/**。那个理由站不住：
      // public 下只有 favicon.svg 和 theme-init.js，后者是**手写的、会被原样
      // 打包进产物**的真实代码（首屏深浅模式），是整个仓库里最该被 lint 看过的一类。
      // 它也确实干净，去掉忽略后没有任何告警。
    ]
  },

  js.configs.recommended,
  ...pluginVue.configs['flat/essential'],

  {
    files: ['**/*.{js,mjs,cjs,vue}'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.node,
        __APP_VERSION__: 'readonly'
      }
    },
    rules: {
      'vue/no-undef-properties': 'error',
      'vue/no-unused-components': 'error',
      'vue/no-unused-vars': 'error',
      'vue/no-side-effects-in-computed-properties': 'error',
      'vue/no-mutating-props': 'error',
      'vue/require-v-for-key': 'error',
      'vue/no-parsing-error': 'error',
      'vue/valid-v-model': 'error',
      'vue/no-dupe-keys': 'error',
      'vue/no-reserved-component-names': 'error',

      'no-unused-vars': ['error', {
        args: 'none',
        caughtErrors: 'none',
        varsIgnorePattern: '^_'
      }],
      'no-undef': 'error',
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-constant-binary-expression': 'error',
      'no-self-assign': 'error',
      'no-unreachable': 'error',
      'no-dupe-keys': 'error',
      'no-dupe-args': 'error',
      'no-func-assign': 'error',
      'no-unsafe-negation': 'error',
      'no-useless-escape': 'warn',
      'no-prototype-builtins': 'off',
      'no-control-regex': 'off'
    }
  },

  // 这里原先还有一块 `files: ['scripts/**/*.mjs', 'vite.config.mjs', 'eslint.config.mjs']`
  // 的配置。它是在 `scripts/` 还不存在的时候写的（注释当时说"这个目录根本不存在"），
  // 现在 scripts/ 下那几个 .mjs/.js 和 vite.config.mjs / eslint.config.mjs 一样，
  // 本来就落在上面那条 `**/*.{js,mjs,cjs,vue}` 里（同样 sourceType: 'module'），
  // 所以仍然不需要单独一块 —— 删掉。

  {
    files: ['src/renderer/src/views/**/*.vue'],
    rules: { 'vue/multi-word-component-names': 'off' }
  }
]