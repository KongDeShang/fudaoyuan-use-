import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * 密钥签发页的档位/产品清单必须由签发内核下发。
 *
 * 2026-10-26 档位收敛到两档、激活码增加 product 之后，页面里写死的
 * pro / flagship 卡片成了「点了必报档位非法」的死按钮 —— 签发端界面
 * 一旦与内核口径分家，造出来的码用户激活不了，而且签发时一点错都不报。
 * 这条不变量无法行为化（页面是原生 HTML + fetch），所以按 tests/static 的
 * 约定落在这里：只看「页面里有没有手写的档位清单」，不看模板结构。
 */
const html = readFileSync(
  fileURLToPath(new URL('../../tools/license-web/index.html', import.meta.url)),
  'utf8'
)

describe('密钥签发页与签发内核同源', () => {
  it('档位/产品卡片由 /api/meta 渲染，页面不写死任何一张卡片', () => {
    expect(html).not.toContain('data-tier="')
    expect(html).not.toContain('data-product="')
    expect(html).toContain("'/api/meta'")
  })

  it('页面明说基础版免费无需激活码（签发端只签标准版）', () => {
    expect(html).toContain('基础版永久免费')
  })
})
