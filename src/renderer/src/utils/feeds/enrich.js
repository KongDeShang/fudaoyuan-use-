/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 归档之后，把这条记录**补全**（批次八 · 10d）。
 *
 * 10c 的归档只写了一条骨架：标题、发布日期、原文链接、来源说明。骨架没有正文，
 * 于是在政策库里搜不到它、AI 也引不出它的条文 —— 「归档」这两个字对用户的承诺
 * 是"这份文件进库了"，而一份搜不到的文件进没进库，对他没有区别。
 *
 * 这个文件补的就是那一步：去原文页把**正文**取回来，把**附件**（通知文件的
 * PDF/docx）下载下来解析，两样都落到记录上。
 *
 * ── 它与 archive.js 的分工 ────────────────────────────────────────────
 * archive.js 是**纯的、同步的**：判据在那儿，步骤在这儿。这不是洁癖 ——
 * 归档这一步必须先成功、而且必须**立刻**成功。网络是这条链上最不可靠的一环
 * （学校站点关站、超时、改版），把"记录进库"和"正文抓回来"绑成一件事的话，
 * 一次超时就会让用户点了「归档」而库里什么都没有；而他已经看到"已归档"了。
 * 所以顺序是：**先落记录（同步，一定成功），再来补全（异步，可能失败）**。
 * 补全失败时记录照旧在，失败原因写在它自己的备注里 —— 用户能在详情里看到
 * 「正文没抓到（对方返回 404）」，而不是对着一条空记录猜。
 *
 * 也因此这里**所有失败都是数据**（返回值 + 备注），没有一处抛。
 *
 * ── 正文只留一份（见下面 ③）────────────────────────────────────────
 * 附件里提出了正文时，原文页那一份**不另存**：一条记录的正文只有一个位置
 * （policy.js 的 policyPages：parsed 优先，没有才看 content），存两份等于
 * 存一份永远搜不到、引不到的东西。没另存这件事写在备注里 —— 不吭声地丢掉
 * 一段已经抓回来的正文，和"抓失败了"必须分得开。
 */

import { fetchFeedPage, fetchFeedBinary, addPolicyFile } from '../ebridge'
import { extractArticle, planAttachment } from './article'
import { parseDocumentFile } from '../docParser'
import { parsedFromResult } from '../policy'
import { logChangeTo } from '../operationLog'
import { readableIpcError } from '../ipcError'

/** 真实依赖。测试整套换掉（见 tests/feedsEnrich.test.js）—— 这条链上全是 I/O */
const realDeps = {
  fetchPage: (/** @type {any} */ payload) => fetchFeedPage(payload),
  fetchBinary: (/** @type {any} */ payload) => fetchFeedBinary(payload),
  addFile: (/** @type {any} */ payload) => addPolicyFile(payload),
  parseDoc: (/** @type {any} */ file) => parseDocumentFile(file),
  // File 在渲染层有、在 node 里（vitest 的 node 环境）不一定有。
  // 解析器要的只有 name / size / arrayBuffer 三样，包一层也让测试能塞假的进来。
  makeFile: (/** @type {any} */ bytes, /** @type {string} */ name) => new File([bytes], name),
  // 「从 HTML 里认正文」要真的 DOMParser，而 vitest 跑在 node 环境里，
  // 仓库里也没有 jsdom（见 tests/feedsExtract.test.js 那段说明）。所以它也是
  // 可注入的：调度这一层的单测把它换掉（那一层才是"哪一步失败写成哪句话"
  // 的地方），而它自己的三种判据由真应用里的探针拿真页面验。
  extractArticle: (/** @type {any} */ html, /** @type {any} */ url) => extractArticle(html, url),
  now: () => new Date()
}

/** 一句话说清这次补全拿到了什么（提示条用）。空手而归也要说得出话
 * @param {any} result
 */
export function enrichSummary(result) {
  if (!result) return ''
  const bits = []
  if (result.chars) bits.push(`正文 ${result.chars} 字`)
  if (result.attachment) {
    const a = result.attachment
    bits.push(a.chars
      ? `附件《${a.name}》已存（提取 ${a.chars} 字）`
      : `附件《${a.name}》已存（提不出正文）`)
  }
  if (bits.length) return `；${bits.join('，')}`
  return result.failed.length ? `；${result.failed[0]}` : ''
}

/**
 * 把归档后的记录补全。
 *
 * 三个参数都是**数据袋**（来自 store 与采集结果），字段随采集器版本增删 ——
 * 按事实写成 Record 而不是编一份会过期的形状。
 *
 * @param {Record<string, any>} store
 * @param {Record<string, any>} record  archiveFeedItem 刚推进 store.policy 的那一条（**会被就地改**）
 * @param {Record<string, any>} item    采集条目（要它的 url 与来源名）
 * @param {{ sourceName?: string, deps?: object }} [opts]
 * @returns {Promise<{ok:boolean, notes:Array<string>, failed:Array<string>,
 *                    chars:number, attachment:object|null}>}
 */
export async function enrichPolicyRecord(store, record, item, opts = {}) {
  const { sourceName = '', deps = {} } = opts
  const d = { ...realDeps, ...deps }
  /** @type {string[]} */
  const notes = []
  /** @type {string[]} */
  const failed = []
  /** @type {{ ok: boolean, notes: string[], failed: string[], chars: number, attachment: {name: string, chars: number} | null }} */
  const result = { ok: false, notes, failed, chars: 0, attachment: null }
  if (!store || !record) return result

  const it = item || {}
  const url = String(it.url || '')
  const site = String(sourceName || it.sourceName || '').trim()
  // 改动之前的快照。日志要的是"这次补抓改了什么"，而没有 before 就没有 diff ——
  // logChangeTo 对 `编辑` 有一条硬规矩：**没有 diff 就不写日志**（防的是
  // "存了但什么都没变"的噪音）。所以这份 before 不是可选的，缺了就等于这次
  // 补抓在日志页上从未发生过。
  const before = { ...record }

  // 来源先记下 —— 它是**已知的事实**（这条记录是从哪个源的哪个地址来的），
  // 与"这次取没取到"无关。抓失败时更要留着：下次想重试，得先知道去哪儿取。
  // fetchedAt 的含义是"我们什么时候去取过这一页"，不是"这一页的发布时间" ——
  // 后者是记录自己的 date 字段，两者不能混成一个（AI 的出处里要的是后者）。
  record.source = { site, url, fetchedAt: d.now().toISOString() }

  // 10c 写的那句备注，后面要把抓取结果接在它后面。
  // 句尾的「。」「；」先削掉再拼 —— 拼法只有一种（句号分隔），留下的分隔符也只许
  // 有一个：`归档。；原文页另外挂了…` 这种双标点在详情里一眼就看出来是拼出来的。
  const base = String(record.notes || '').replace(/[；。]+$/, '')
  // 同一个字段里放"出处的出处"：备注是库里**已经会显示**的地方，
  // 而另加一个没人读的结构化字段只会等到没人记得它是什么意思。
  const finish = (/** @type {string[]} */ extra) => {
    record.notes = [base, ...extra].filter(Boolean).join('；')
    store.markDirty('policy')
  }

  if (!url) {
    notes.push('这条条目没有原文链接，正文与附件都取不到')
    failed.push('没有原文链接，正文没抓到')
    finish(notes)
    return result
  }

  /* ── ① 取回原文页：认出正文，也认出附件挂在哪 ────────────────── */
  const res = await d.fetchPage({ url })
  let article
  if (!res || res.ok === false) {
    // 抓不到必须带原因。fetchPage 把失败分成 protocol/timeout/http/redirect/network
    // 五类，每一类的 `error` 都是一句能给人看的话（"对方返回 404（不是 200）"）
    notes.push(`正文没抓到（${(res && res.error) || '抓取失败'}）`)
    failed.push(`正文没抓到（${(res && res.error) || '抓取失败'}）`)
  } else {
    article = d.extractArticle(res.html, res.url)
    if (!article.ok) {
      notes.push(`正文认不出来（${article.reason}）`)
      failed.push(`正文认不出来（${article.reason}）`)
    }
  }

  /* ── ② 附件 ─────────────────────────────────────────────────── */
  const plan = planAttachment(article ? article.attachments : [])
  if (plan.reason) {
    notes.push(plan.reason)
    failed.push(plan.reason)
  }
  if (plan.pick) {
    const got = await d.fetchBinary({ url: plan.pick.url })
    if (!got || got.ok === false) {
      const why = `附件没下载下来（${(got && got.error) || '抓取失败'}）`
      notes.push(why)
      failed.push(why)
    } else {
      // 名字以主进程给的为准（Content-Disposition / Content-Type 推出来的那个），
      // 页面上的链接文字只当没有时的兜底 —— 链接文字常常是「点击下载」四个字
      const name = String(got.filename || plan.pick.name || '').trim() || '附件'
      // 主进程是**抛**的，不是回 `{ok:false}`：白名单不收（.htm/.exe 这类页面壳子、
      // 可执行文件）、超过 64MB、路径越界，走的是同一条 —— ipcRenderer.invoke 直接 reject。
      // 不接住它，这一次补抓就会整个抛出去：用户既看不到附件为什么没存上，
      // 也看不到那句「已归档到政策库的「未分类」」（记录其实**已经进库了**）——
      // 正是这个项目最当回事的那种"看着成了 / 什么都没发生"分不清。
      // 上面 article.js 说「存不进库时有句话，用户看得见」，那句话就在这儿。
      let saved
      try {
        saved = await d.addFile({ name, buffer: got.bytes })
      } catch (err) {
        saved = { ok: false, error: readableIpcError(err) }
      }
      if (!saved || saved.ok === false) {
        // 白名单不收、超限、路径越界…… 主进程拒了就是拒了，原样说出来。
        const why = `附件没能存进政策库（${(saved && saved.error) || '保存失败'}）`
        notes.push(why)
        failed.push(why)
      } else {
        record.file = {
          name: saved.name || name,
          storedName: saved.storedName,
          ext: saved.ext || '',
          size: Number(saved.size) || 0,
          addedAt: d.now().toISOString()
        }
        /** @type {any} */
        let parsed
        try {
          parsed = await d.parseDoc(d.makeFile(got.bytes, record.file.name))
        } catch (err) {
          parsed = { ok: false, error: (err && err.message) || '解析失败' }
        }
        // parsedFromResult 遇到失败返回 null —— **不编一份记录出来**（policy.js 里
        // 写了为什么：一个 kind 为空的 parsed 会在下次加载时被 normalizeParsed 丢掉，
        // 那就是"存了一份会被悄悄清掉的东西"）。
        const normalized = parsedFromResult(parsed)
        if (normalized) record.parsed = normalized
        result.attachment = { name: record.file.name, chars: normalized ? (normalized.chars || 0) : 0 }
        if (normalized && normalized.chars) result.ok = true
        notes.push(normalized && normalized.chars
          ? `附件《${record.file.name}》已存，提取正文 ${normalized.chars} 字`
          : `附件《${record.file.name}》已存，但提不出正文（${(parsed && parsed.error) || '文件里没有可复制的文字'}）`)
      }
    }
  }

  /* ── ③ 正文落盘：附件已经提出正文时**不另存一份** ────────────────
   *
   * 政策记录的正文只有一个位置：`parsed`（附件里提出来的）优先，没有才用
   * `content`（手打/粘贴/这里抓回来的）—— policy.js 的 policyPages 就是这个口径，
   * 而编辑弹窗的占位符也照这个口径告诉用户「导入文件时会自动提取，这里不必再贴一遍」。
   *
   * 所以两个都拿到的时候不能两个都写：写进去的那一份**永远搜不到、也引不到**
   * （policyPages 只看 parsed），而备注里却说"正文抓到了"。用户点 AI 的出处进来
   * 也看不到它。那正是这个项目最当回事的那种毛病：存了一份谁都不读的东西，
   * 界面上看起来还像成了。
   *
   * 这里选择**附件优先**（它有页码，能引到"第 2 页"），并把没另存这件事说出来
   * —— 原文页上确实有多少字、为什么不用它。用户若觉得附件那份不对，随时能
   * 替换文件重解析。
   */
  if (article && article.ok) {
    const parsedChars = record.parsed ? Number(record.parsed.chars) || 0 : 0
    if (parsedChars) {
      notes.push(`原文页上的正文 ${article.chars} 字没有另存（附件里已提出 ${parsedChars} 字，检索与政策问答用的是附件那一份${article.truncated ? '；原文页那份还超长被截断过' : ''}）`)
    } else {
      record.content = article.text
      result.chars = article.chars
      result.ok = true
      // 交代它是**怎么**认出来的：容器是页面自己声明的，密度是我们猜的。
      // 这句话直接决定用户信不信这段文字，不能省。
      const how = article.kind === 'container' ? '页面自己标出的正文区' : '按页面结构自动摘取'
      notes.push(`正文 ${article.chars} 字（${how}${article.truncated ? '，超长已截断' : ''}）`)
    }
  }

  finish(notes)

  // 库里这份文件的内容变了，日志页要说得出来 —— 用户过两周问"这条怎么突然有正文了"，
  // 只有这条日志能答。detail 走 extra（仓库里既有的传法，见 archive.js 那段注释）。
  logChangeTo(store, {
    collection: 'policy',
    action: '编辑',
    before,
    after: record,
    extra: { detail: `${record.title}（归档时自动补抓正文与附件）` }
  })

  return result
}
