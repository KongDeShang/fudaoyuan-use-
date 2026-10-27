// @ts-check
import { idbClose, idbDelete, idbLoad, idbSave } from './idb'
import { stripStudentsForPersistence } from '../../utils/photoStore'
import {
  STATIC_SENSITIVE_COLLECTIONS,
  isStaticVault,
  isEncryptedCollection,
  unlockStaticVault,
  rewrapStaticVault,
  encryptCollection,
  decryptCollection
} from '../../utils/staticCrypto'

/**
 * 三级降级持久化（T2-B4 part 2）：IndexedDB → localStorage → 内存。
 * 通过 createPersistence 注入 getSnapshot / setStorageDegraded，避免反向依赖 appStore。
 * @param {any} deps
 */
export function createPersistence({ getSnapshot, setStorageDegraded }) {
const STORAGE_KEY = 'edu-workbench:data'
// 迁移前的原样快照的键（批次五 · 7c 写，批次六 · 8c 加了读的那一头）。
// 常量本身搬到了 utils/migrationBackup.js —— 设置页要读同一个键，
// 两处各写一个字符串的话，改了一处另一处只会静默地变成"本机没有留底"。
// 只保留**最近一次**：每次真迁移前覆盖，不堆积（历史上迁过几次已由版本号回答）。
// 保存锁，防止并发 flush 竞态
let _saveLock = Promise.resolve()

/**
 * 写入代际。`destroyStorage` 每次自增，用来作废**已经在途**的写入。
 * 只靠清定时器拦不住它们，详见 destroyStorage 第 0 步。
 */
let _generation = 0

/**
 * 本次运行里"已知最新的那份数据"的时间戳。
 *
 * 装载时记下选中的那份（见 loadFromStorage），每次成功写入后更新。
 * 保存时需要它来判断**主库是不是落后了**：`idbLoad()` 有返回不代表它是最新的 ——
 * 上一次写入可能只落进了降级副本（主库配额满、连接失效都是常态），
 * 于是主库里躺着的是更早的一份。拿它当合并底稿，这次没标脏的集合就会被写回旧值，
 * 用户看到的是"数据回退到某个更早的时间点"。
 */
let _newestKnownAt = 0

/**
 * 内存影子库（2.3.4 · F1）：最近一次认定的完整数据（含每次落盘合并后的结果）。
 *
 * 此前每次冲刷都要 `idbLoad()` 把**整个库**读回来当合并底稿 —— 几千名学生时
 * 一次保存 = 整库读 + 整库写，而底稿就在内存里。影子库就是那个底稿：
 * loadFromStorage 装载时建立，saveToStorage 每次把合并结果记回来，恢复出厂清掉。
 * 影子不在时（装载前/被清后）回落到原来的"两级存储里挑较新"路径，语义不变。
 */
/** @type {any} */
let _shadowData = null
/** 影子库是否可用：只有**本次装载**（loadFromStorage）或一次成功落盘后才为真。
 *  恢复出厂清掉；两份存储都读不出来时它保持假 —— 那时正确的做法仍是拒绝写入。 */
let _shadowReady = false
/**
 * 静态加密会话状态（ADR-013）：vault 是落盘的"包裹后的 DEK + 校验文"，
 * _dek 是解锁后在内存里的数据加密密钥。两者配合：开启/解锁后落盘才加密，
 * 锁定态（vault 在、_dek 不在）拒绝写敏感集合，也不返回敏感明文。
 */
/** @type {any} */
let _vault = null
/** @type {any} */
let _dek = null

/**
 * 降级副本（localStorage）的最小写入间隔。
 * 它的定位是"IDB 坏了才用的兜底"，不需要与主库逐次同步 —— 每次落盘都全量
 * stringify 4MB 写进 LS 是纯浪费。默认 60 秒一次；saveNow（beforeunload）
 * 强制落一份，保证关窗前副本不至于落后太多。
 */
const LS_COPY_MIN_INTERVAL_MS = 60 * 1000
let _lastLsWriteAt = 0

/**
 * localStorage 的降级副本上限。
 *
 * 浏览器（含 Electron 渲染进程）的 localStorage 常见配额是 5MB。学生照片是
 * 存进记录的 base64 data URL（256×256 JPEG，约 15–25KB/张），几百名学生就远超了。
 * 超了以后每次保存都会抛 QuotaExceededError —— 而这个异常以前被吞掉，
 * 用户以为还有一份降级副本，其实那份早就停在旧版本上了。
 *
 * 这里先在写之前拦一道：既省掉每次序列化 5MB 再抛异常的代价，也能把
 * "降级副本已停用"如实报到界面上。
 */
const LS_MAX_CHARS = 4 * 1024 * 1024

/**
 * 从持久化层加载数据
 *
 * 两份都有时**取较新的那份**，而不是无条件优先 IndexedDB。
 *
 * 以前只要 IDB 有数据就直接返回，从不比对 localStorage。于是 IDB 某次写失败
 * （配额、连接失效、事务中止）之后，IDB 里留着上一次成功保存的**旧** blob，
 * 而新数据全在 localStorage 里 —— 重启后加载陈旧 IDB，那段新数据被静默跳过，
 * 用户看到的是"数据回退到某个更早的时间点"。
 * 每次写入都会打 `_savedAt` 时间戳，就是为这里比较用的。
 */
async function load() {
  let fromIdb = null
  let fromLs = null

  // 1. IndexedDB
  try {
    fromIdb = await idbLoad()
  } catch (error) {
    console.warn('[持久化] IndexedDB 读取失败，降级到 localStorage', error)
  }

  // 2. localStorage
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) fromLs = JSON.parse(raw)
  } catch (error) {
    console.warn('[持久化] localStorage 读取失败', error)
  }

  const tIdb = Number(fromIdb && fromIdb._savedAt) || 0
  const tLs = Number(fromLs && fromLs._savedAt) || 0

  let chosen
  if (!fromIdb) chosen = fromLs
  else if (!fromLs) chosen = fromIdb
  else if (tLs > tIdb) {
    console.warn('[持久化] IndexedDB 落后于降级副本，改用较新的那一份')
    chosen = fromLs
  } else chosen = fromIdb

  // 记下这次装载认定的时间戳：保存那一侧要靠它判断主库有没有落后
  // （见 _newestKnownAt）。口径与上面挑选用的一致 —— 没有时间戳的算 0。
  _newestKnownAt = Number(chosen && chosen._savedAt) || 0
  // F1：装载结果就是影子库的初稿（chosen 已是存储里读出的纯 JSON，可直接当底稿改写）
  _shadowData = chosen || {}
  _shadowReady = true
  // 静态加密（ADR-013）：锁定态不把敏感明文交给上层，也不改写影子库里的密文。
  // 上层收到 { locked:true } 后应引导输入口令，再调 unlockStaticEncryption 取回明文。
  const vault = _shadowData && _shadowData.cryptoVault
  if (vault && isStaticVault(vault) && vault.enabled) {
    _vault = vault
    if (!_dek) {
      const locked = { ..._shadowData, locked: true }
      for (const key of STATIC_SENSITIVE_COLLECTIONS) locked[key] = []
      return locked
    }
    const unlocked = { ..._shadowData, locked: false }
    for (const key of STATIC_SENSITIVE_COLLECTIONS) {
      if (isEncryptedCollection(unlocked[key])) {
        unlocked[key] = await decryptCollection(_dek, unlocked[key])
      }
    }
    _shadowData = unlocked
    return unlocked
  }
  return chosen
}

/**
 * 保存数据到持久化层
 *
 * 优先写入 IndexedDB，同步写 localStorage 作为降级副本。
 *
 * 失败语义（这是本函数以前最大的问题）：
 *   - 只有**两级都写失败**才抛错。以前两级失败都只 console，函数永不 reject，
 *     于是调用方的错误处理全是死代码，导入备份还会报"假成功"。
 *   - 读不到既有数据时**拒绝写入**，而不是拿一个空对象继续。以前两者都读不到
 *     会 `data = {}`，接着只写本次的脏字段 —— 结果是整库被替换成"只剩这几个
 *     集合"的对象，其它集合全清空。
 *
 * @param {string[]} parts 这次要盖上去的集合名
 * @param {object} [opts]
 * @param {boolean} [opts.forceLs] 绕过降级副本的 60s 节流，这次一定把副本也落一份
 * @param {object|null} [opts.base] 直接指定合并底稿，跳过从两级存储里挑。
 *   只有"刚整体改写过这份数据"的场景才这么用（见 persistMigratedData）：
 *   迁移函数删掉的根级键不是任何 part，靠合并是删不掉的，只能用它的结果当底稿。
 * @returns {Promise<void>} 失败时 reject（含失败原因）
 */
function save(parts, { base = null, forceLs = false } = {}) {
  const gen = _generation

  const run = async () => {
    // 期间发生过恢复出厂 → 这次写入必须放弃，否则会把刚删掉的数据写回去
    if (gen !== _generation) return

    // 挑选合并底稿：**两份里取较新的那份**，与 loadFromStorage 同一口径。
    //
    // 以前这里只认主库：主库读得出来就用它、读不出来才退到副本。两个口子因此
    // 都不准：
    //   · 主库为空（被清空、被浏览器逐出）而降级副本里还躺着数据 ——
    //     loadFromStorage 明确支持这种库（`!fromIdb` 时用副本），保存这一侧却
    //     拿一个空对象当底稿，于是启动后**第一次部分写入**就把副本换成了
    //     "只剩这次标脏的那几个集合"。探针里复现过：迁移失败提示恰好在场、
    //     自动备份标脏了 settings，一次写入就把整库写成 {settings}，
    //     学生档案清零而过程中没有任何报错。
    //   · 主库不是空、但比副本旧（上一次写入只落进了副本）—— 拿它当底稿，
    //     这次没标脏的集合会被写回旧值，等于"数据回退到某个更早的时间点"。
    let fromIdb = null
    // F1：影子库在（装载过、且没被恢复出厂清掉）时它就是合并底稿 —— 它就是
    // 上一轮"内存 + 已落盘内容"的并集，不必再整库读一遍 IDB。装载前的第一次
    // 写入 / 恢复出厂后的重建仍走下面的两级挑选路径（`!base && !_shadowData`）。
    if (!base && _shadowReady) {
      fromIdb = _shadowData
    } else if (!base) {
      try {
        fromIdb = await idbLoad()
      } catch (error) {
        console.warn('[持久化] IndexedDB 读取失败，尝试降级副本', error)
      }
    }

    const idbAt = fromIdb ? (Number(fromIdb._savedAt) || 0) : -1
    // 只在"主库没有、或主库已知落后"时才去解析副本：副本可能有 4MB，
    // 每次落盘都 JSON.parse 一遍是白付的代价（普通编辑每几百毫秒就落一次）。
    let fromLs = null
    let lsReadFailed = false
    if (!base && idbAt < _newestKnownAt) {
      try {
        const raw = localStorage.getItem(STORAGE_KEY)
        fromLs = raw ? JSON.parse(raw) : null
      } catch (error) {
        lsReadFailed = true
        console.warn('[持久化] 降级副本读取失败', error)
      }
    }

    if (!base && !fromIdb && lsReadFailed) {
      // 两份都拿不到：既没有可合并的底稿，也就无从判断"库里本来有什么"。
      // 此处的正确做法是**拒绝写入**，而不是拿空对象把全库覆盖掉。
      // （调用方直接给了底稿时不存在这个问题 —— 它手里那份就是完整的库。）
      throw new Error('读取本地数据失败，已跳过本次保存以免覆盖其它数据')
    }

    // 恢复出厂代际守卫**再来一次**，这次在 await 之后。
    //
    // 开头那次检查在第一个 await 之前，只挡得住"调用时已经恢复过出厂"。
    // 挡不住真正危险的那种：`idbLoad()` 读着读着（几十上百毫秒），用户点了
    // 恢复出厂 —— `destroyStorage()` 把两级存储清空、`_generation++`，然后
    // 这次写入带着代际变动前读到的底稿把刚删掉的数据**原样写回去**：
    // 出厂恢复看起来做了、重启后数据全回来了。await 是唯一能让代际在函数
    // 中途变掉的窗口，所以必须在所有 await 之后、任何写入之前再比对一次。
    if (gen !== _generation) return

    const lsAt = fromLs ? (Number(fromLs._savedAt) || 0) : -1
    let data = /** @type {any} */ (base || (lsAt > idbAt ? fromLs : (fromIdb || {})))
    if (!base && data === fromLs) console.warn('[持久化] 主库落后于降级副本，合并底稿改用副本')

    // 合并变更的部分（直接从 store 读取最新值，不依赖快照）
    const store = { getSnapshot, set storageDegraded(/** @type {any} */ v) { setStorageDegraded(v) } }
    const snapshot = store.getSnapshot()
    // 深度净化：嵌套进 reactive 的值（如 settings.customHolidays 数组）在
    // getSnapshot 的 toRaw 下仍是 Proxy，IndexedDB 的 structuredClone 会抛
    // DataCloneError 导致整批写入失败、数据退化为 localStorage —— 这里先
    // JSON 往返成纯数据，保证可克隆（数据本身都是可 JSON 化的普通对象）。
    // 只净化**这次要写的**集合（评审 2.4）。原来把 snapshot 里全部集合都 JSON 往返
    // 一遍，而普通一次编辑只脏一个集合 —— 等于每次保存都在做整库序列化。
    // 没被写到的集合本来就是从存储里读出来的纯 JSON（见上面挑底稿那一段），
    // 不需要再净化。
    //
    // 为什么是 JSON 往返而不是 structuredClone：嵌套进 reactive 的值（如
    // settings.customHolidays 数组）在 toRaw 之后**仍是 Proxy**，structuredClone
    // 会抛 DataCloneError —— 原注释记的就是这个坑。
    /** @type {Record<string, any>} */
    const clean = {}
    const unknown = []
    for (const part of parts) {
      if (!Object.prototype.hasOwnProperty.call(snapshot, part)) {
        // 集合名写错。以前这里会静默写入 undefined，改动看起来"保存成功"，
        // 实际什么都没存进去，且要到重启后才发现。这里明确报出来。
        unknown.push(part)
        continue
      }
      // 照片防回写（P4-1）：学生照片在落盘前搬进独立桶，photo 字段从待持久化内容里
      // 剥离，避免 base64 反复序列化进 IndexedDB。写不进桶时 strip 函数原样返回，
      // 照片仍留在主记录里，不会因此丢。
      const value = part === 'students'
        ? stripStudentsForPersistence(snapshot[part])
        : snapshot[part]
      try {
        clean[part] = JSON.parse(JSON.stringify(value))
      } catch (_) {
        clean[part] = value
      }
      data[part] = clean[part]
      // 静态加密（ADR-013）：敏感集合在落盘前加密；锁定态拒绝写敏感数据。
      if (STATIC_SENSITIVE_COLLECTIONS.includes(part)) {
        const enabled = !!_vault && isStaticVault(_vault) && _vault.enabled
        if (enabled && !_dek) throw new Error('本机数据已锁定，请先解锁后再保存')
        if (enabled && _dek) data[part] = await encryptCollection(_dek, clean[part])
      }
    }
    if (unknown.length) {
      console.error('[持久化] 未知集合名，已跳过：', unknown.join('、'))
    }

    // 写入时间戳：loadFromStorage 靠它比较两份副本谁更新
    data._savedAt = Date.now()
    // 记下这次的时间戳，供下一次保存判断"主库是不是落后了"（见 _newestKnownAt）。
    // 位置在两次写入**之前**不要紧：两级都失败时下面会抛错，那时把它改回来。
    _newestKnownAt = data._savedAt

    // 1. 写入 IndexedDB
    let idbError = null
    try {
      await idbSave(data, parts)
    } catch (error) {
      idbError = error
      console.error('[持久化] IndexedDB 写入失败，降级到 localStorage', error)
    }

    // 2. 写入 localStorage（降级副本）
    // F1：副本按 60s 节流（saveNow 强制落）。它本就是"IDB 坏了才用的兜底"，
    // 逐次同步等于每次保存都全量 stringify 4MB 再写一遍。
    let lsError = null
    // IDB 写失败时**必须**落副本 —— 那正是兜底副本存在的时刻，不受节流约束
    const lsDue = forceLs || !!idbError || (Date.now() - _lastLsWriteAt >= LS_COPY_MIN_INTERVAL_MS)
    let lsWritten = false
    if (lsDue) {
      try {
        const payload = JSON.stringify(data)
        if (payload.length > LS_MAX_CHARS) {
          lsError = new Error(
            `数据量 ${(payload.length / 1024 / 1024).toFixed(1)}MB 超过降级副本上限，已停用`
          )
        } else {
          localStorage.setItem(STORAGE_KEY, payload)
          lsWritten = true
        }
      } catch (error) {
        lsError = error
      }
    }

    // 两级都失败 —— 数据此刻只活在内存里，必须让调用方知道
    // （主库写成功时，副本因节流被跳过不算失败：兜底副本等下一个窗口）
    if (idbError && (lsError || !lsWritten)) {
      // 磁盘上最新的仍然是原来那份，别让 _newestKnownAt 记着一个没落过盘的时间戳
      // （那会让后面每一次保存都白解析一遍降级副本）
      _newestKnownAt = idbAt >= 0 ? idbAt : 0
      throw new Error(`数据未能保存：${idbError.message || idbError}`)
    }

    // 主库正常、只有降级副本写不进去：不算失败，但用户有权知道那份备份停了
    //
    // 这里**不能**写 `store.storageDegraded.value`。本函数在 setup 闭包**外面**，
    // 只能通过 store 实例访问；而 Pinia 的 store 是 reactive 对象，读出来的 ref
    // 已经解包成字符串了 —— 对一个字符串赋 `.value` 会抛
    // `TypeError: Cannot create property 'value' on string ''`。
    // 后果是**每一次保存都在最后一步抛异常**：数据其实已经写进 IndexedDB 了，
    // 界面却挂出"数据未能保存"，而带 strict 的导入还会报"导入失败"。
    if (lsWritten) _lastLsWriteAt = Date.now()
    if (lsError) {
      store.storageDegraded = lsError.name === 'QuotaExceededError'
        ? '降级副本空间不足，已停用'
        : lsError.message
    } else if (lsWritten || !lsDue) {
      // 没写副本（节流跳过）时保留原有的 degraded 状态 —— 它描述的是副本本身的健康度，
      // 不是这一次有没有写
      store.storageDegraded = ''
    }
    // F1：落盘结果记回影子库 —— 下一轮的合并底稿就是它，不再整库读 IDB。
    // data 在影子路径下就是 _shadowData 本体（就地合并），base 路径下则整体接管。
    _shadowData = data
    _shadowReady = true
  }

  // 串行化：锁本身不能带上错误状态，否则一次失败会把后续所有保存永久卡住。
  const task = _saveLock.then(run)
  _saveLock = task.catch(() => {})
  return task
}
/**
 * 测试钩子（仿 modelManager 的 `_downloadOne` 先例）：影子库是模块级状态，
 * 同一测试文件里的多个用例共享它 —— 需要模拟"全新启动"的用例先调这个。
 * 生产代码不调用。
 */

/**
 * 作废所有在途写入，并清空影子库/时间戳。恢复出厂第一步。
 */
function invalidate() {
  _generation++
  _saveLock = Promise.resolve()
  _newestKnownAt = 0
  _shadowData = null
  _shadowReady = false
  _lastLsWriteAt = 0
  _vault = null
  _dek = null
}

/** 关闭连接、删除 IndexedDB、清降级副本。调用前先 invalidate()。 */
async function destroyStorage({ clearAll = false } = {}) {
  idbClose()
  await idbDelete()
  try {
    if (clearAll) localStorage.clear()
    else localStorage.removeItem(STORAGE_KEY)
  } catch (_) { /* 隐私模式等场景下不可写，忽略 */ }
}

function resetState() {
  _shadowData = null
  _shadowReady = false
  _lastLsWriteAt = 0
  _newestKnownAt = 0
  _vault = null
  _dek = null
}

/** 是否处于"已开启加密但本会话尚未解锁"的锁定态。 */
function isStaticLocked() {
  return !!(_vault && isStaticVault(_vault) && _vault.enabled && !_dek)
}

/**
 * 设置加密会话（由上层在开启/关闭/解锁时调用）。vault 是落盘的凭据，
 * dek 是内存中的数据密钥。两者都传 null 即清除会话（关闭加密）。
 * @param {Object|null} vault
 * @param {CryptoKey|null} [dek]
 */
function setEncryptionSession(vault, dek = null) {
  _vault = vault || null
  _dek = dek || null
}

/**
 * 用口令解锁本机加密数据：验证口令 → 解出 DEK → 解密影子库里的敏感集合，
 * 返回完整明文（供上层重新装载 refs）。不落盘（磁盘上仍是密文，下次保存会重加密）。
 * @param {string} passphrase
 * @returns {Promise<Object>} 完整明文数据对象
 */
async function unlockStaticEncryption(passphrase) {
  if (!(_vault && isStaticVault(_vault) && _vault.enabled)) {
    throw new Error('本机未开启数据加密')
  }
  const dek = await unlockStaticVault(_vault, passphrase)
  _dek = dek
  const unlocked = { ...(_shadowData || {}), locked: false }
  for (const key of STATIC_SENSITIVE_COLLECTIONS) {
    if (isEncryptedCollection(unlocked[key])) {
      unlocked[key] = await decryptCollection(dek, unlocked[key])
    }
  }
  _shadowData = unlocked
  return unlocked
}

/**
 * 改口令：用当前已解锁的 DEK 重新包裹到新口令派生的 KEK 下，返回新 vault。
 * 只改凭据、不重加密数据。调用方随后要把新 vault 写回 store 快照并落盘。
 * @param {string} newPassphrase
 * @returns {Promise<Object>} 新 vault
 */
async function rewrapStaticEncryption(newPassphrase) {
  if (!(_vault && isStaticVault(_vault) && _vault.enabled && _dek)) {
    throw new Error('本机数据尚未解锁，无法修改口令')
  }
  const next = await rewrapStaticVault(_vault, _dek, newPassphrase)
  _vault = next
  return next
}

/**
 * 只验证口令是否与当前 vault 匹配，不改会话状态（关闭加密前用）。
 * @param {string} passphrase
 * @returns {Promise<boolean>} 口令正确返回 true；错误抛错
 */
async function verifyStaticPassphrase(passphrase) {
  if (!(_vault && isStaticVault(_vault) && _vault.enabled)) {
    throw new Error('本机未开启数据加密')
  }
  await unlockStaticVault(_vault, passphrase)
  return true
}

  return {
    load, save, invalidate, destroyStorage, resetState,
    isStaticLocked, setEncryptionSession, unlockStaticEncryption, rewrapStaticEncryption, verifyStaticPassphrase
  }
}
