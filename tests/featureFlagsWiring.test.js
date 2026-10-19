import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { featureKeys } from '../src/renderer/src/features/featureFlags.js'

/**
 * 开关表的接线盘点（评审 0.8）。
 *
 * 批次 0 定了 15 个开关，但其中一部分**从来没有被任何代码读过** —— 也就是说
 * 它们在界面上、在判定上都不存在，只是一张表上的一行。这种「宣称但未接线」最坏
 * 的地方是它**看着像已经做了**：产品以为标准版有政策库，代码里却没人问过。
 *
 * 这条用例把「未接线的到底是哪几个」钉成一份显式清单：
 *   · 新加一个开关忘了接线 → 这份清单对不上 → 红；
 *   · 接上了线却忘了从清单里删 → 也是对不上 → 红。
 * 清单里每一项都要写明**为什么**它还没接（已实现未挂门控 / 功能尚未开发），
 * 而不是留一句「以后再说」。
 */

/**
 * 目前未接线的开关。改动这里必须同时改代码或改开关表 —— 这正是本用例的意义。
 *
 * 已实现、但**还不能直接挂门控**：
 *   · update.auto —— 自动更新链路完整（autoUpdater + updateIpc），它的降级策略是
 *     manual（基础版给「手动更新」）。今天没有任何「手动下载」出口，直接按档位藏起来
 *     会让基础版用户**完全失去更新能力** —— 那是功能倒退，不是门控。
 *     接它之前要先做出那条手动路径（或把降级策略改成 hide 并说明）。
 * 功能尚未开发（表里先占位，等着第 4/6 期落地）：
 *   · ai.rag           —— 语义检索尚无实现（第 4 期：先关键词+同义词，再上向量）。
 *   · sync.lan         —— 局域网同步：专业版能力，当前没有任何同步实现。
 *   · role.cadre       —— 班干部受限账号：专业版能力，当前没有角色体系。
 *   · sync.mobile      —— 手机移动端：专业版能力，当前没有移动端实现。
 *   · server.model     —— 校内自部署模型：旗舰版能力，当前只有本机模型。
 */
const UNWIRED = [
  'ai.htmlReport', // 2.3.4 G8：它唯一的"接线"在零引用的 FeatureGate.vue 注释示例里，组件删除后归位为未接线
  'ai.rag',
  'role.cadre',
  'sync.lan',
  'sync.mobile',
  'server.model',
  'update.auto'
]

const ROOT = fileURLToPath(new URL('../src/renderer/src', import.meta.url))

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(js|vue)$/.test(name)) out.push(p)
  }
  return out
}

describe('开关表的接线盘点', () => {
  it('未接线的开关就是清单里那几个，一个不多一个不少', () => {
    // 判据用「源码里出现过这个 key」：接线的写法目前只有 useFeature /
    // meta.featureFlag / domains 的 featureFlag 四种，四种都会让 key 出现在源码里。
    const files = walk(ROOT).filter(f => !f.endsWith(join('features', 'featureFlags.js')))
    const blob = files.map(f => readFileSync(f, 'utf8')).join('\n')
    const unwired = featureKeys().filter(k => !blob.includes(k)).sort()
    expect(unwired).toEqual([...UNWIRED].sort())
  })

  it('清单里的每个 key 都真的登记过（写错一个名字这里会红）', () => {
    const known = new Set(featureKeys())
    for (const k of UNWIRED) expect(known.has(k), k).toBe(true)
  })

  it('接线的（不在清单里）确实能在源码里找到', () => {
    const files = walk(ROOT).filter(f => !f.endsWith(join('features', 'featureFlags.js')))
    const blob = files.map(f => readFileSync(f, 'utf8')).join('\n')
    for (const k of featureKeys()) {
      if (UNWIRED.includes(k)) continue
      expect(blob.includes(k), k + ' 不在未接线清单里，但源码里找不到它').toBe(true)
    }
  })
})
