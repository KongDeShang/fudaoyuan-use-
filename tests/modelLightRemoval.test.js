import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { TIERS } from '../src/main/llm/ModelRegistry.js'
import { FEATURE_FLAGS } from '../src/renderer/src/features/featureFlags.js'
import { buildTierDocHtml } from '../src/renderer/src/utils/tierDoc.js'

const read = rel => readFileSync(new URL('../' + rel, import.meta.url), 'utf8')

/**
 * v2.8 源码守卫：用户可见的模型口径只剩 4B / 8B。
 *
 * 这不是"历史注释也要清干净"的洁癖测试：`light` 这个词在本项目还表示主题
 * 和表达密度，全仓一刀切会误伤；这里只盯**用户真的会看到**的模型名称、
 * 档位卡片和对比页。内部兼容旧目录的 `light` 标识仍允许存在。
 */
describe('用户可见的模型口径', () => {
  it('注册表是 4B / 8B / 30B 三档（smart 2026-11-03 加入），旧档位不再出现', () => {
    expect(TIERS.map(t => t.id)).toEqual(['plus', 'strong', 'smart'])
    expect(TIERS.map(t => t.displayName)).toEqual([
      'Qwen3-4B-Instruct',
      'Qwen3-8B-Instruct',
      'Qwen3-30B-A3B-Instruct-2507'
    ])
  })

  it('模型页模板不出现旧模型名或“轻量档”', () => {
    const src = read('src/renderer/src/components/model/ModelPanel.vue')
    const template = src.slice(src.indexOf('<template>'), src.indexOf('</template>'))
    expect(template).not.toMatch(/0\.5B|轻量档|Qwen2\.5-0\.5B/i)
  })

  it('档位对比页不出现旧模型名或“轻量档”', () => {
    const html = buildTierDocHtml(new Date('2026-10-20T00:00:00'))
    expect(html).not.toMatch(/0\.5B|轻量档|Qwen2\.5-0\.5B/i)
  })

  it('能力表只宣传 4B / 8B，不再提专业版才可下载模型', () => {
    const flag = FEATURE_FLAGS.find(f => f.key === 'ai.modelTier')
    expect(flag.upgradeHint).toContain('4B/8B')
    expect(flag.upgradeHint).toContain('标准版')
    expect(flag.upgradeHint).not.toMatch(/0\.5B|轻量档/)
  })
})
