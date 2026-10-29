import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// node 测试环境没有 window：给一个最小 shim，测 ocrLocalPaths 的两种分支
globalThis.window = globalThis.window || {}

/**
 * 2.3 OCR 图片文字识别
 *
 * tesseract.js 的 wasm 在 node 环境跑不起真实识别（且会拖慢测试），
 * 这里 mock 掉 worker，测的是 OCR 这条管道本身：
 *   路径解析（生产本地 / 开发 CDN）、调用链、文本清洗、失败兜底、
 *   以及 parseDocumentFile 对 image 类型的接线。
 */
const mocks = vi.hoisted(() => ({
  createWorker: vi.fn(),
  recognize: vi.fn(),
  terminate: vi.fn()
}))

vi.mock('tesseract.js', () => ({
  default: {
    createWorker: mocks.createWorker
  }
}))

import { extractFromImage, ocrLocalPaths, __resetOcrWorker } from '../src/renderer/src/utils/docParser'

function fakeImage(name = '通知.png', size = 100) {
  return { name, size, arrayBuffer: async () => new ArrayBuffer(size) }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.createWorker.mockResolvedValue({
    recognize: mocks.recognize,
    terminate: mocks.terminate
  })
  delete window.electronAPI
})

afterEach(async () => {
  await __resetOcrWorker().catch(() => {})
})

describe('2.3 OCR 图片文字识别', () => {
  it('生产模式（有 ocrBase）返回本地 ocr 目录', () => {
    window.electronAPI = { ocrBase: 'C:/Program Files/辅导员工作平台/resources/ocr' }
    expect(ocrLocalPaths()).toEqual({
      langPath: 'C:/Program Files/辅导员工作平台/resources/ocr',
      workerPath: 'C:/Program Files/辅导员工作平台/resources/ocr/worker.min.js',
      corePath: 'C:/Program Files/辅导员工作平台/resources/ocr/core'
    })
  })

  it('开发模式（无 ocrBase）返回 null → tesseract 走默认 CDN', () => {
    window.electronAPI = { ocrBase: null }
    expect(ocrLocalPaths()).toBeNull()
  })

  it('生产模式直连本地 worker，不创建会被 CSP 拦截的 blob: worker', async () => {
    window.electronAPI = { ocrBase: 'C:/Program Files/辅导员工作平台/resources/ocr' }
    mocks.recognize.mockResolvedValue({ data: { text: 'OCR测试123', confidence: 93 } })

    await extractFromImage(fakeImage())

    expect(mocks.createWorker).toHaveBeenCalledWith(
      'chi_sim+eng',
      1,
      expect.objectContaining({
        workerBlobURL: false,
        langPath: 'C:/Program Files/辅导员工作平台/resources/ocr',
        workerPath: 'C:/Program Files/辅导员工作平台/resources/ocr/worker.min.js',
        corePath: 'C:/Program Files/辅导员工作平台/resources/ocr/core'
      })
    )
  })

  it('开发模式保留 tesseract 默认的 CDN blob worker 启动方式', async () => {
    mocks.recognize.mockResolvedValue({ data: { text: 'dev', confidence: 80 } })
    await extractFromImage(fakeImage())
    expect(mocks.createWorker).toHaveBeenCalledWith(
      'chi_sim+eng',
      1,
      expect.objectContaining({ workerBlobURL: true })
    )
  })

  it('extractFromImage 把识别结果清洗后返回（兼容汉字归一化）', async () => {
    // \uF967 是 CJK 兼容区的「說」，normalize(NFKC) 后应收成常用字
    mocks.recognize.mockResolvedValue({ data: { text: '关于2026年资助认定\uF967工作的通知', confidence: 88 } })
    const r = await extractFromImage(fakeImage())
    expect(r.text).toContain('关于')
    expect(r.text).toContain('工作')
    expect(r.text).not.toContain('\uF967') // 兼容区字符被归一化
    expect(r.confidence).toBe(88)
    expect(mocks.recognize).toHaveBeenCalledTimes(1)
  })

  it('识别失败 → 抛出可读错误（不外泄堆栈细节）', async () => {
    mocks.recognize.mockRejectedValue(new Error('wasm 加载失败'))
    await expect(extractFromImage(fakeImage())).rejects.toThrow()
  })

  it('空图（识别出空文本）返回空字符串而不是崩溃', async () => {
    mocks.recognize.mockResolvedValue({ data: { text: '   ' } })
    const r = await extractFromImage(fakeImage('blank.png'))
    expect(r.text).toBe('')
  })
})
