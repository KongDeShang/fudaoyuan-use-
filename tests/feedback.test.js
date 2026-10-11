import { describe, it, expect } from 'vitest'
import {
  FEEDBACK_TYPES, DEFAULT_FEEDBACK_EMAIL, MAILTO_BODY_LIMIT, MAX_SCREENSHOTS, MIN_DESCRIPTION,
  validateFeedback, buildFeedbackSubject, buildFeedbackBody, buildMailtoUrl,
  feedbackFileName, dataUrlToBase64, screenshotBytes, canAddScreenshot
} from '../src/renderer/src/utils/feedback.js'

/**
 * 意见反馈（批次四 · 4B）。
 *
 * 这一组里最要紧的两条：
 *   · 接收邮箱默认是空的（编一个不存在的地址 = 用户的反馈发进黑洞，
 *     而他会以为已经送达）
 *   · mailto 的正文截断必须是**说出来**的，不能悄悄少半截
 */

const PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg=='

describe('表单校验', () => {
  it('类型与描述都齐了才算过', () => {
    expect(validateFeedback({ type: '功能异常', description: '点保存没反应' }).ok).toBe(true)
  })

  it('没选类型 → 报在 type 上（不是笼统一句"请填写完整"）', () => {
    const r = validateFeedback({ type: '随便写的', description: '点保存没反应' })
    expect(r.ok).toBe(false)
    expect(r.errors.type).toContain('类型')
  })

  it('描述太短要拦住 —— 一个"坏了"没法查', () => {
    expect(validateFeedback({ type: '功能异常', description: '坏了' }).errors.description)
      .toContain(`至少 ${MIN_DESCRIPTION} 个字`)
    expect(validateFeedback({ type: '功能异常', description: '   ' }).errors.description).toBeTruthy()
  })

  it('联系方式**不**必填：要求留电话会让人直接放弃反馈', () => {
    expect(validateFeedback({ type: '使用建议', description: '建议加个快捷键' }).errors.contact).toBeUndefined()
    expect(validateFeedback({ type: '使用建议', description: '建议加个快捷键' }).ok).toBe(true)
  })

  it('类型列表里有"其它"，不至于有人找不到自己的情况就填不了', () => {
    expect(FEEDBACK_TYPES).toContain('其它')
  })
})

describe('邮件主题与正文', () => {
  it('主题里带类型与版本，收件箱里能直接分类', () => {
    expect(buildFeedbackSubject({ type: '功能异常', version: '1.1.0' }))
      .toBe('【辅导员工作平台反馈】功能异常 - v1.1.0')
  })

  it('正文把五项都写出来，缺的写"未填写"而不是留空', () => {
    const body = buildFeedbackBody({ type: '功能异常', description: '点保存没反应', contact: '' })
    expect(body).toContain('【反馈类型】')
    expect(body).toContain('功能异常')
    expect(body).toContain('点保存没反应')
    expect(body).toContain('（未填写，无法回访）')
  })

  it('环境摘要只列有值的项（不写一堆"xx：（空）"）', () => {
    const body = buildFeedbackBody({
      type: '功能异常', description: '点了没反应',
      appInfo: { 应用版本: '1.1.0', 档位: '', 系统: 'win32 x64' }
    })
    expect(body).toContain('应用版本：1.1.0')
    expect(body).toContain('系统：win32 x64')
    expect(body).not.toContain('档位：')
  })

  it('附不附诊断包要说清楚，别让收件人猜', () => {
    expect(buildFeedbackBody({ type: '其它', description: '随便说说', hasDiagnostics: true }))
      .toContain('另附诊断包')
    expect(buildFeedbackBody({ type: '其它', description: '随便说说', hasDiagnostics: false }))
      .toContain('未附诊断包')
  })

  it('带截图时说明图片不在正文里 —— 否则用户以为发过去了', () => {
    const body = buildFeedbackBody({ type: '界面显示', description: '按钮重叠了', screenshotCount: 2 })
    expect(body).toContain('2 张截图')
    expect(body).toContain('附件')
  })

  it('隐私说明要划清"应用填的"和"人写的"，不能替用户保证他没写', () => {
    const body = buildFeedbackBody({ type: '其它', description: '随便说说' })
    expect(body).toContain('由应用自动填写，不含学生具体数据')
    expect(body).toContain('由使用者手写')
  })
})

describe('mailto 链接', () => {
  it('收件人、主题、正文都做了 URL 编码（不编码的话正文里的 & 会把链接截断）', () => {
    const url = buildMailtoUrl({ email: 'a@b.com', subject: '主题', body: 'A&B=C' })
    expect(url.startsWith('mailto:a%40b.com?subject=')).toBe(true)
    expect(url).toContain('body=A%26B%3DC')
    expect(url).not.toContain('A&B=C')
  })

  it('正文过长时截断，并且**在正文里写明**截到了多少字、全文在哪', () => {
    const long = '字'.repeat(MAILTO_BODY_LIMIT + 500)
    const url = buildMailtoUrl({ email: 'a@b.com', subject: 's', body: long })
    const decoded = decodeURIComponent(url.split('&body=')[1])
    expect(decoded).toContain('内容过长')
    expect(decoded).toContain('保存反馈包')
    expect(decoded).toContain(String(long.length))
  })

  it('正文没超限时一个字都不动', () => {
    const url = buildMailtoUrl({ email: 'a@b.com', subject: 's', body: '短正文' })
    expect(decodeURIComponent(url.split('&body=')[1])).toBe('短正文')
  })

  /**
   * 这条原先断言"默认接收邮箱是空的"。
   *
   * 那个设定的初衷没错（**编一个收不到的地址比空着更糟**），但它漏算了另一半：
   * 空值的直接后果是「发送邮件」按钮对**所有用户**都是禁用的，而用户根本不知道
   * 卖方的邮箱 —— 于是这条主通道等于不存在，反馈只能靠用户自己找路发出去。
   * 作为产品分发，默认必须填卖方收件箱。
   *
   * 所以这里改钉"它必须是个看起来真能收信的地址"，而不是钉某一次的具体取值：
   * 换邮箱不该让测试变红，但**填成空值或占位域名**必须变红 ——
   * 后者和空着一样收不到信，却更难被发现（按钮是亮的，信进了黑洞）。
   */
  it('默认接收邮箱必须是真的收件箱 —— 空值或占位域名都会让反馈进黑洞', () => {
    expect(DEFAULT_FEEDBACK_EMAIL).not.toBe('')
    expect(DEFAULT_FEEDBACK_EMAIL).toMatch(/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i)
    expect(DEFAULT_FEEDBACK_EMAIL).not.toMatch(/example\.(com|org|net)|your-?email|xxx|todo|待填/i)
  })
})

describe('文件名与截图', () => {
  it('反馈文件名带版本与时间戳', () => {
    expect(feedbackFileName({ version: '1.1.0', now: new Date(2026, 9, 5, 12, 0, 0) }))
      .toBe('反馈_辅导员工作平台_v1.1.0_20261005_120000.txt')
    expect(feedbackFileName({ version: 'v1.1.0', now: new Date(2026, 9, 5, 12, 0, 0), ext: 'zip' }))
      .toContain('.zip')
  })

  it('data:image/... 解析出扩展名与原始 base64', () => {
    expect(dataUrlToBase64(PNG_DATA_URL)).toEqual({ ext: 'png', base64: 'iVBORw0KGgoAAAANSUhEUg==' })
    expect(dataUrlToBase64('data:image/jpeg;base64,AAAA')).toEqual({ ext: 'jpg', base64: 'AAAA' })
  })

  it('不是图片 data URL 就返回 null（宁可少一张图，也不要写个损坏文件进包里）', () => {
    expect(dataUrlToBase64('随便一段文本')).toBe(null)
    expect(dataUrlToBase64('data:text/plain;base64,AAAA')).toBe(null)
    expect(dataUrlToBase64('')).toBe(null)
  })

  it('体积按 base64 反推，不是拿字符串长度当字节数', () => {
    // 'AAAA' → 3 字节；带 '=' 的要去掉补位
    expect(screenshotBytes('data:image/png;base64,AAAA')).toBe(3)
    expect(screenshotBytes('data:image/png;base64,AA==')).toBe(1)
  })

  it('张数超上限 / 不是图片 / 太大，各给一句能直接显示的话', () => {
    const many = Array.from({ length: MAX_SCREENSHOTS }, () => ({}))
    expect(canAddScreenshot({ type: 'image/png', size: 10 }, many).ok).toBe(false)
    expect(canAddScreenshot({ type: 'image/png', size: 10 }, many).error).toContain(String(MAX_SCREENSHOTS))
    expect(canAddScreenshot({ type: 'application/pdf', size: 10 }, []).ok).toBe(false)
    expect(canAddScreenshot({ type: 'image/png', size: 99 * 1024 * 1024 }, []).error).toContain('太大')
    expect(canAddScreenshot({ type: 'image/png', size: 1024 }, []).ok).toBe(true)
  })
})
