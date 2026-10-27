/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { h } from 'vue'

/**
 * 折叠展开过渡（纯 JS 实现高度动画）。
 *
 * 为什么不用 <el-collapse-transition>：它只做高度，这里同时要淡入淡出，
 * 而且要能套在 `<div v-show>` 上（v-show 不触发 v-if 的过渡钩子）。
 *
 * 为什么是 .js 而不是 .vue：它没有任何模板，用渲染函数写反而更直白
 * ——进出场都在操作目标元素的 inline style。放进 layout/ 是因为目前只有
 * 侧边栏导航分组在用；如果以后别处也要，它已经是独立组件了，直接 import。
 */
export default {
  name: 'TransitionExpand',
  setup(/** @type {any} */ _, /** @type {any} */ { slots }) {
    return () =>
      h(
        'TransitionGroup',
        {
          name: 'expand',
          tag: 'div',
          css: false,
          onBeforeEnter(/** @type {any} */ el) {
            el.style.height = '0'
            el.style.opacity = '0'
            el.style.overflow = 'hidden'
          },
          onEnter(/** @type {any} */ el, /** @type {any} */ done) {
            el.style.transition = 'height 0.2s cubic-bezier(.32,.72,0,1), opacity 0.16s ease'
            requestAnimationFrame(() => {
              el.style.height = el.scrollHeight + 'px'
              el.style.opacity = '1'
            })
            setTimeout(done, 200)
          },
          onAfterEnter(/** @type {any} */ el) {
            el.style.height = ''
            el.style.overflow = ''
          },
          onLeave(/** @type {any} */ el, /** @type {any} */ done) {
            el.style.height = el.scrollHeight + 'px'
            el.style.overflow = 'hidden'
            el.style.transition = 'height 0.18s cubic-bezier(.4,0,.2,1), opacity 0.14s ease'
            requestAnimationFrame(() => {
              el.style.height = '0'
              el.style.opacity = '0'
            })
            setTimeout(done, 180)
          },
          onAfterLeave(/** @type {any} */ el) {
            el.style.height = ''
            el.style.overflow = ''
          }
        },
        slots.default
      )
  }
}
