import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')

describe('全局重组件按需加载', () => {
  it('命令面板、快捷键帮助、学生档案抽屉均由 App 以 v-if + defineAsyncComponent 挂载', () => {
    const app = read('src/renderer/src/App.vue')

    for (const path of [
      "import('./components/CommandPalette.vue')",
      "import('./components/ShortcutHelp.vue')",
      "import('./components/student/StudentProfileDrawer.vue')"
    ]) {
      expect(app).toContain(path)
    }

    expect(app).toContain('v-if="commandPaletteMounted"')
    expect(app).toContain('v-if="shortcutHelpMounted"')
    expect(app).toContain('v-if="globalProfileMounted"')
    expect(app).not.toContain("import CommandPalette from './components/CommandPalette.vue'")
    expect(app).not.toContain("import ShortcutHelp from './components/ShortcutHelp.vue'")
    expect(app).not.toContain("import StudentProfileDrawer from './components/student/StudentProfileDrawer.vue'")
  })

  it('三个浮层关闭后等待 closed 动画结束再卸载，且命令面板把 visible 交给外壳控制', () => {
    const app = read('src/renderer/src/App.vue')
    const palette = read('src/renderer/src/components/CommandPalette.vue')
    const help = read('src/renderer/src/components/ShortcutHelp.vue')
    const drawer = read('src/renderer/src/components/student/StudentProfileDrawer.vue')

    expect(app).toContain('@closed="commandPaletteMounted = false"')
    expect(app).toContain('@closed="shortcutHelpMounted = false"')
    expect(app).toContain('@closed="globalProfileMounted = false"')
    expect(palette).toContain("defineEmits(['update:visible', 'open-student', 'help', 'closed'])")
    expect(palette).toContain('@closed="$emit(\'closed\')"')
    expect(help).toContain("defineEmits(['update:visible', 'closed'])")
    expect(drawer).toContain("defineEmits(['update:modelValue', 'edit', 'closed', 'back', 'navigate-student'])")
  })

  it('AiDock 保留轻量悬浮球和快捷键，chatSession、聊天面板与会话菜单均在打开抽屉后加载', () => {
    const dock = read('src/renderer/src/components/ai/AiDock.vue')

    expect(dock).toContain("import { aiDockOpenRequest, aiDockPrefill } from '../../utils/ai/dockBus'")
    expect(dock).not.toMatch(/from ['"]\.\.\/\.\.\/utils\/ai\/chatSession['"]/)
    expect(dock).toContain("defineAsyncComponent(() => import('./AiChatPanel.vue'))")
    expect(dock).toContain("defineAsyncComponent(() => import('./AiSessionMenu.vue'))")
    expect(dock).toMatch(/const mod = await import\(['"]\.\.\/\.\.\/utils\/ai\/chatSession['"]\)/)
    expect(dock).toContain('v-if="sessionReady"')
  })

  it('首屏可能常驻的选区浮层和首页输入框只在用户触发时动态加载 chatSession', () => {
    const selection = read('src/renderer/src/utils/ai/useAiSelection.js')
    const promptBar = read('src/renderer/src/components/home/AiPromptBar.vue')

    expect(selection).not.toContain("import { askSelected } from './chatSession'")
    expect(selection).toContain("const { askSelected } = await import('./chatSession')")
    expect(promptBar).not.toContain("import { askSelected } from '../../utils/ai/chatSession'")
    expect(promptBar).toContain("const { askSelected } = await import('../../utils/ai/chatSession')")
  })

  it('chatSession 复用无重依赖的 dockBus，保持 openRequest 旧导出名不变', () => {
    const bus = read('src/renderer/src/utils/ai/dockBus.js')
    const session = read('src/renderer/src/ai/session/shortcuts.js')

    expect(bus).toContain('export const aiDockOpenRequest = ref(0)')
    expect(bus).toContain('aiDockOpenRequest.value += 1')
    expect(bus).not.toContain('element-plus')
    expect(bus).not.toContain('../llmClient')
    expect(session).toContain("import { aiDockOpenRequest, requestAiDock } from '../../utils/ai/dockBus'")
    expect(session).toContain('export const openRequest = aiDockOpenRequest')
  })
})
