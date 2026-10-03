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
      'node_modules/**',
      '.tmp-*/**',
      'src/renderer/public/**'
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
  // 的配置。`scripts/` 目录根本不存在，而 vite.config.mjs / eslint.config.mjs
  // 已经落在上面那条 `**/*.{js,mjs,cjs,vue}` 里（同样 sourceType: 'module'），
  // 整块没有任何作用 —— 留着只会让人以为真有 scripts/ 这层。

  {
    files: ['src/renderer/src/views/**/*.vue'],
    rules: { 'vue/multi-word-component-names': 'off' }
  }
]