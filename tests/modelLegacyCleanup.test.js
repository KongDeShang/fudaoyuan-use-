import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

/**
 * v2.8 删除 0.5B 后，旧 userData/models/light 的清理边界：
 *   · 只检测，不静默删除；
 *   · 清理接口只动主进程白名单里的目录；
 *   · 没有旧文件时如实返回失败，不谎报"已清理"。
 */

const req = createRequire(import.meta.url)
const projectRoot = process.cwd()
const electronPath = req.resolve('electron')
const managerPath = path.join(projectRoot, 'src/main/llm/modelManager.js')
req.cache[electronPath] = {
  id: electronPath,
  filename: electronPath,
  loaded: true,
  exports: {
    app: {
      getPath: () => globalThis.__modelsRoot,
      isPackaged: false
    },
    shell: { openPath: async () => '' }
  }
}
const { legacyModelsInfo, cleanupLegacyModels, listModels } = req(managerPath)

let root = ''
const lightDir = () => path.join(root, 'models', 'light')

function putLegacyFile(bytes = 4096) {
  const dir = lightDir()
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, 'qwen2.5-0.5b-instruct-q4_k_m.gguf')
  fs.writeFileSync(file, Buffer.alloc(bytes, 1))
  return file
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-legacy-models-'))
  globalThis.__modelsRoot = root
})

afterEach(() => {
  delete req.cache[electronPath]
  try { fs.rmSync(root, { recursive: true, force: true }) } catch { /* 临时目录 */ }
})

describe('旧模型目录：只提示、不静默删', () => {
  it('检测到 models/light 时返回目录、占用空间，不在正常档位列表里', () => {
    putLegacyFile(4096)
    const info = legacyModelsInfo()
    expect(info).toHaveLength(1)
    expect(info[0].id).toBe('light')
    expect(info[0].path).toBe(lightDir())
    expect(info[0].sizeBytes).toBeGreaterThan(0)
  })

  it('models:list 把旧目录单独返回，正常档位是 4B / 8B / 30B 三档', async () => {
    putLegacyFile(4096)
    const r = await listModels()
    expect(r.models.map(m => m.id)).toEqual(['plus', 'strong', 'smart'])
    expect(r.legacyModels.map(m => m.id)).toEqual(['light'])
  })

  it('没有旧目录时返回空数组，不报错', () => {
    expect(legacyModelsInfo()).toEqual([])
  })

  it('清理后目录消失，并如实返回释放空间', async () => {
    putLegacyFile(4096)
    const keep = path.join(root, 'models', 'plus')
    fs.mkdirSync(keep, { recursive: true })
    fs.writeFileSync(path.join(keep, 'keep.gguf'), 'x')
    const r = await cleanupLegacyModels()
    expect(r.ok).toBe(true)
    expect(r.deleted).toBe(true)
    expect(r.freedBytes).toBeGreaterThan(0)
    expect(fs.existsSync(lightDir())).toBe(false)
    expect(fs.existsSync(keep)).toBe(true)
  })

  it('没有旧文件时 cleanup 返回失败，不谎报成功', async () => {
    const r = await cleanupLegacyModels()
    expect(r.ok).toBe(false)
    expect(r.deleted).toBe(false)
    expect(r.error).toContain('没有可清理')
  })
})
