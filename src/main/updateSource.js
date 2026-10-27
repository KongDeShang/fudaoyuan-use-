/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 自建更新源（第 6 期 · 修正 6）。
 *
 * ## 为什么要有这一层
 *
 * 客户端能自动更新的前提是它够得着那个地址。当前发布的地址走的是 GitHub 的国内加速
 * 镜像 —— 能用的前提是那面镜像还活着。一所学校想把它换成自己的服务器（校园网镜像、
 * 或者断网环境里的内网文件服务），今天只能**重新打包**。
 *
 * ## 与 detectSource 那条纪律的关系
 *
 * autoUpdater 里的 detectSource 明确写着「不读环境变量、不内置任何默认地址」——
 * 理由是：写死一个别人的服务器，等于把全校的安装包指向一个不受控的地址。
 * 这一层遵守同一条：**默认什么都不做**，只有部署的人显式写下地址才生效，
 * 而且地址从哪来（配置文件还是环境变量）会如实带出去给界面看。
 *
 * ## 地址从哪来（优先级从高到低）
 *
 *   1. 环境变量 EDU_UPDATE_URL（现场临时切换、CI 用）；
 *   2. userData/update-source.json 里的 url 字段（部署时放一次，长期生效）；
 *   3. 都没有 → 返回 not-ok，调用方照旧用安装包内置的 app-update.yml。
 *
 * **设了但写错时不悄悄退回下一条**：那会让一次笔误表现成「怎么还是旧地址」，
 * 而真正的原因（环境变量写错了）一个字都看不到。宁可报错。
 *
 * ## http 允许但要提醒
 *
 * 校园网里的自建服务常常没有证书，一刀切禁掉等于这个功能没用了。
 * 但 http 下 latest.yml 与安装包**都可能被中间人替换**，所以照实带一句 warning，
 * 由界面决定怎么说 —— 我们不替用户做这个决定，也不假装它没有风险。
 */

/** 配置文件（放在 userData 下，部署时放一次） */
const CONFIG_FILE = 'update-source.json'
/** 环境变量（现场临时切换） */
const ENV_KEY = 'EDU_UPDATE_URL'

/**
 * 校验并归一化一个更新源地址。
 * @returns {{ok:boolean, url?:string, error?:string, warning?:string}}
 */
/** @param {any} raw */
function normalizeUrl(raw) {
  const s = String(raw == null ? '' : raw).trim()
  if (!s) return { ok: false, error: '更新地址是空的' }
  let u
  try {
    u = new URL(s)
  } catch (_) {
    return { ok: false, error: '这不是一个合法的网址：' + s }
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') {
    return { ok: false, error: '更新地址只支持 http/https，收到的是 ' + u.protocol }
  }
  // 带账号密码的地址会被写进配置、日志与界面，等于把口令散出去；而且 electron-updater 也不用它
  if (u.username || u.password) {
    return { ok: false, error: '更新地址里不要带账号密码' }
  }
  // 目录形式：generic provider 是在这个地址后面拼文件名
  const url = u.href.endsWith('/') ? u.href : u.href + '/'
  return {
    ok: true,
    url,
    warning: u.protocol === 'http:' ? '这个地址没有加密（http），建议改用 https' : undefined
  }
}

/** 从配置文件文本里取出 url（解析不了就记下原因） */
/** @param {any} text */
function urlFromConfigText(text) {
  const raw = String(text == null ? '' : text).trim()
  if (!raw) return { url: '' }
  try {
    const obj = JSON.parse(raw)
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      return { url: '', error: 'update-source.json 应该是一个对象，形如 { url: https://… }' }
    }
    return { url: String(obj.url == null ? '' : obj.url) }
  } catch (e) {
    return { url: '', error: 'update-source.json 不是合法 JSON：' + ((e && e.message) || e) }
  }
}

/**
 * 算出这次该用哪个更新源。
 *
 * @param {object} o
 * @param {string} [o.envUrl] 环境变量 EDU_UPDATE_URL 的值
 * @param {string} [o.fileText] update-source.json 的内容（没有就传空）
 * @returns {{ok:boolean, origin:'env'|'file'|'none', url:string, error:string, warning:string}}
 */
function resolveUpdateSource({ envUrl = '', fileText = '' } = {}) {
  // 标上类型是必要的：不标时 origin 被推成 `string`，而声明的是三个字面量的联合，
  // 下面 `{ ...empty, origin: 'env' }` 一展开就不匹配了（TS 不认"string 恰好等于 env"）。
  /** @type {{ok:boolean, origin:'env'|'file'|'none', url:string, error:string, warning:string}} */
  const empty = { ok: false, origin: 'none', url: '', error: '', warning: '' }
  const envRaw = String(envUrl == null ? '' : envUrl).trim()
  if (envRaw) {
    const r = normalizeUrl(envRaw)
    if (!r.ok) return { ...empty, origin: 'env', error: ENV_KEY + ' 写错了：' + r.error }
    return { ok: true, origin: 'env', url: String(r.url || ''), error: '', warning: r.warning || '' }
  }
  const cfg = urlFromConfigText(fileText)
  if (cfg.error) return { ...empty, origin: 'file', error: cfg.error }
  const fileRaw = String(cfg.url || '').trim()
  if (!fileRaw) return empty
  const r = normalizeUrl(fileRaw)
  if (!r.ok) return { ...empty, origin: 'file', error: 'update-source.json 里的 url 有问题：' + r.error }
  return { ok: true, origin: 'file', url: String(r.url || ''), error: '', warning: r.warning || '' }
}

/**
 * 从磁盘/环境里读出覆盖配置（给 autoUpdater 用的那一层壳）。
 * fs/path/env 全部注入，测试里不必碰真实文件系统。
 */
/** @param {{fs?:any, path?:any, userDataDir?:string, env?:Record<string, string>}} o */
function readUpdateSourceOverride({ fs, path, userDataDir, env = {} }) {
  let fileText = ''
  if (fs && path && userDataDir) {
    try {
      const file = path.join(userDataDir, CONFIG_FILE)
      if (fs.existsSync(file)) fileText = String(fs.readFileSync(file, 'utf8') || '')
    } catch (_) {
      // 读不出来按「没配」处理：一个读不了的配置文件不该让更新整个不可用
      fileText = ''
    }
  }
  return resolveUpdateSource({ envUrl: env[ENV_KEY], fileText })
}

module.exports = { resolveUpdateSource, normalizeUrl, readUpdateSourceOverride, CONFIG_FILE, ENV_KEY }
