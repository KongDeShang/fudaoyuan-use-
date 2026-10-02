import { defineStore } from 'pinia'
import { ref, toRaw } from 'vue'

/**
 * 全局应用状态
 * 参考辅导员平台 DB 容器 + 矿山智工 appStore
 */
export const useAppStore = defineStore('app', () => {
  // ===== 学生事务 =====
  const students = ref([])
  const attendance = ref([])
  const dorm = ref([])
  const leave = ref([])
  const pcontact = ref([])
  const stay = ref([])
  const discipline = ref([])

  // ===== 学业资助 =====
  const warnhelp = ref([])
  const scores = ref([])
  const zongce = ref([])
  const timetable = ref([])
  const finance = ref([])
  const honor = ref([])
  const comp = ref([])
  const compAwards = ref([])
  const compWorks = ref([])

  // ===== 党团关怀 =====
  const party = ref([])
  const org = ref([])
  const focus = ref([])
  const psych = ref([])
  const meeting = ref([])
  const safety = ref([])

  // ===== 工作管理 =====
  const tasks = ref([])
  const talks = ref([])
  const node = ref([])

  // ===== 就业资料 =====
  const graduate = ref([])
  // 往届毕业生档案（毕业归档：从 students 移入，按届别组织）
  const alumni = ref([])
  const policy = ref([])
  const material = ref([])
  const learning = ref([])

  // ===== 系统 =====
  const settings = ref({})
  const custom = ref({})
  const seatPlan = ref({ rows: 3, cols: 4, assignments: [] })
  const logs = ref([])
  const conversations = ref([])
  // 跨页打开学生档案的请求信号（{ id, at }，Students.vue watch 后消费）
  const profileRequest = ref(null)
  // 全局档案请求信号（App.vue 顶层 watch 后消费，打开全局全息档案抽屉）
  const globalProfileId = ref('')

  // ===== 持久化相关 =====
  const dbReady = ref(false)
  const dbError = ref('')
  const loading = ref(true)

  // 写入合并：脏标记集合
  const pendingParts = new Set()
  let flushTimer = null
  let studentFlushTimer = null

  // 不需要走写入合并的部分（立即写入）
  const SAVE_SYNC_PARTS = new Set(['settings', 'logs'])

  /**
   * 标记某部分数据为脏
   */
  function markDirty(part) {
    pendingParts.add(part)
    if (SAVE_SYNC_PARTS.has(part)) {
      flushNow()
    } else if (part === 'students') {
      // students 专用 300ms 防抖
      clearTimeout(studentFlushTimer)
      studentFlushTimer = setTimeout(flushNow, 300)
    } else if (!flushTimer) {
      flushTimer = setTimeout(flushNow, 0)
    }
  }

  /**
   * 立即冲刷所有脏数据到持久化层
   * @returns {Promise<void>} 恒 resolve（写入失败已记录并重新标记脏位），调用方可按需 await
   */
  function flushNow() {
    clearTimeout(flushTimer)
    clearTimeout(studentFlushTimer)
    flushTimer = null
    studentFlushTimer = null
    if (pendingParts.size === 0) return Promise.resolve()

    const parts = [...pendingParts]
    pendingParts.clear()

    // 解析为 void：fire-and-forget 的调用方不会因未捕获拒绝而中断，
    // 而导入/恢复出厂等关键路径可以 await 到真正落盘。
    return saveToStorage(parts).catch(error => {
      console.error('[持久化] 写入失败：', error)
      // 重新标记失败的部分
      parts.forEach(p => pendingParts.add(p))
    })
  }

  /**
   * 从持久化层加载所有数据
   */
  async function initStore() {
    loading.value = true
    try {
      const data = await loadFromStorage()
      if (data) {
        students.value = data.students || []
        attendance.value = data.attendance || []
        dorm.value = data.dorm || []
        leave.value = data.leave || []
        pcontact.value = data.pcontact || []
        stay.value = data.stay || []
        discipline.value = data.discipline || []
        warnhelp.value = data.warnhelp || []
        scores.value = data.scores || []
        zongce.value = data.zongce || []
        timetable.value = data.timetable || []
        finance.value = data.finance || []
        honor.value = data.honor || []
        comp.value = data.comp || []
        compAwards.value = data.comp_awards || []
        compWorks.value = data.comp_works || []
        party.value = data.party || []
        org.value = data.org || []
        focus.value = data.focus || []
        psych.value = data.psych || []
        meeting.value = data.meeting || []
        safety.value = data.safety || []
        tasks.value = data.tasks || []
        talks.value = data.talks || []
        node.value = data.node || []
        graduate.value = data.graduate || []
        alumni.value = data.alumni || []
        policy.value = data.policy || []
        material.value = data.material || []
        learning.value = data.learning || []
        settings.value = data.settings || {}
        custom.value = data.custom || {}
        seatPlan.value = data.seatPlan || { rows: 3, cols: 4, assignments: [] }
        logs.value = data.logs || []
        conversations.value = data.conversations || []
      }
      dbReady.value = true
    } catch (error) {
      console.error('[启动] 数据装载失败：', error)
      dbError.value = error.message
    } finally {
      loading.value = false
    }
  }

  /**
   * 立即保存（用于 beforeunload / visibilitychange）
   * @returns {Promise<void>}
   */
  function saveNow() {
    return flushNow()
  }

  /**
   * 获取完整状态快照（用于备份）
   */
  function getSnapshot() {
    return {
      students: toRaw(students.value),
      attendance: toRaw(attendance.value),
      dorm: toRaw(dorm.value),
      leave: toRaw(leave.value),
      pcontact: toRaw(pcontact.value),
      stay: toRaw(stay.value),
      discipline: toRaw(discipline.value),
      warnhelp: toRaw(warnhelp.value),
      scores: toRaw(scores.value),
      zongce: toRaw(zongce.value),
      timetable: toRaw(timetable.value),
      finance: toRaw(finance.value),
      honor: toRaw(honor.value),
      comp: toRaw(comp.value),
      comp_awards: toRaw(compAwards.value),
      comp_works: toRaw(compWorks.value),
      party: toRaw(party.value),
      org: toRaw(org.value),
      focus: toRaw(focus.value),
      psych: toRaw(psych.value),
      meeting: toRaw(meeting.value),
      safety: toRaw(safety.value),
      tasks: toRaw(tasks.value),
      talks: toRaw(talks.value),
      node: toRaw(node.value),
      graduate: toRaw(graduate.value),
      alumni: toRaw(alumni.value),
      policy: toRaw(policy.value),
      material: toRaw(material.value),
      learning: toRaw(learning.value),
      settings: toRaw(settings.value),
      custom: toRaw(custom.value),
      seatPlan: toRaw(seatPlan.value),
      logs: toRaw(logs.value),
      conversations: toRaw(conversations.value)
    }
  }

  /**
   * 从快照恢复（用于导入备份）
   * @returns {Promise<void>} 落盘完成才 resolve —— 导入必须等它，否则重启后数据丢失
   */
  function restoreFromSnapshot(snapshot) {
    const data = snapshot || {}
    // 基础校验：确保数组字段确实是数组
    const ensureArray = (v) => Array.isArray(v) ? v : []
    const ensureObj = (v) => (v && typeof v === 'object' && !Array.isArray(v)) ? v : {}
    students.value = ensureArray(data.students)
    attendance.value = ensureArray(data.attendance)
    dorm.value = ensureArray(data.dorm)
    leave.value = ensureArray(data.leave)
    pcontact.value = ensureArray(data.pcontact)
    stay.value = ensureArray(data.stay)
    discipline.value = ensureArray(data.discipline)
    warnhelp.value = ensureArray(data.warnhelp)
    scores.value = ensureArray(data.scores)
    zongce.value = ensureArray(data.zongce)
    timetable.value = ensureArray(data.timetable)
    finance.value = ensureArray(data.finance)
    honor.value = ensureArray(data.honor)
    comp.value = ensureArray(data.comp)
    compAwards.value = ensureArray(data.comp_awards)
    compWorks.value = ensureArray(data.comp_works)
    party.value = ensureArray(data.party)
    org.value = ensureArray(data.org)
    focus.value = ensureArray(data.focus)
    psych.value = ensureArray(data.psych)
    meeting.value = ensureArray(data.meeting)
    safety.value = ensureArray(data.safety)
    tasks.value = ensureArray(data.tasks)
    talks.value = ensureArray(data.talks)
    node.value = ensureArray(data.node)
    graduate.value = ensureArray(data.graduate)
    alumni.value = ensureArray(data.alumni)
    policy.value = ensureArray(data.policy)
    material.value = ensureArray(data.material)
    learning.value = ensureArray(data.learning)
    settings.value = ensureObj(data.settings)
    custom.value = ensureObj(data.custom)
    seatPlan.value = (data.seatPlan && typeof data.seatPlan === 'object') ? data.seatPlan : { rows: 3, cols: 4, assignments: [] }
    logs.value = ensureArray(data.logs)
    conversations.value = ensureArray(data.conversations)
    // 全量标记脏并立即写入
    const allParts = [
      'students', 'attendance', 'dorm', 'leave', 'pcontact', 'stay', 'discipline',
      'warnhelp', 'scores', 'zongce', 'timetable', 'finance', 'honor', 'comp', 'comp_awards',
      'party', 'org', 'focus', 'psych', 'meeting', 'safety', 'tasks', 'talks', 'node',
      'graduate', 'alumni', 'policy', 'material', 'learning', 'settings', 'custom', 'seatPlan', 'logs', 'conversations'
    ]
    allParts.forEach(p => pendingParts.add(p))
    return flushNow()
  }

  /**
   * 销毁本地存储（恢复出厂 / 彻底清除）
   *
   * 三步缺一不可，否则数据会"删不掉"：
   *   1. 取消挂起的写入 —— 否则删除完成后，挂起的 flush 会把数据重新写回去
   *   2. 关闭常开连接   —— 否则 deleteDatabase 会被永久 blocked（没有 onblocked 兜底）
   *   3. 删除**正确的**库名 —— 历史 bug：删的是 'edu-workbench'，而真实数据在 'edu-workbench-store'
   *
   * @param {Object}  [options]
   * @param {boolean} [options.clearAll=false] true 时连深浅偏好等全部 localStorage 一起清（恢复出厂语义）
   */
  async function destroyStorage({ clearAll = false } = {}) {
    // 1. 取消挂起的写入
    pendingParts.clear()
    clearTimeout(flushTimer)
    clearTimeout(studentFlushTimer)
    flushTimer = null
    studentFlushTimer = null
    _saveLock = Promise.resolve()

    // 2. 关闭常开连接
    if (_idbInstance) {
      try { _idbInstance.close() } catch (_) { /* 连接已失效，忽略 */ }
    }
    _idbInstance = null
    _idbOpening = null

    // 3. 删除正确的库
    await new Promise((resolve) => {
      let req
      try {
        req = indexedDB.deleteDatabase(IDB_NAME)
      } catch (_) {
        resolve()
        return
      }
      req.onsuccess = () => resolve()
      req.onerror = () => resolve()
      req.onblocked = () => resolve() // 仍被占用时不阻塞流程，下面 reload 会重试
    })

    // 4. 清除降级副本
    try {
      if (clearAll) localStorage.clear()
      else localStorage.removeItem(STORAGE_KEY)
    } catch (_) { /* 隐私模式等场景下不可写，忽略 */ }
  }

  /**
   * 添加操作日志
   */
  function addLog(entry, options = {}) {
    const log = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      timestamp: new Date().toISOString(),
      ...entry
    }
    logs.value.unshift(log)
    // 保持最近 500 条
    if (logs.value.length > 500) {
      logs.value = logs.value.slice(0, 500)
    }
    if (!options.silent) {
      markDirty('logs')
    }
  }

  return {
    // 数据
    students, attendance, dorm, leave, pcontact, stay, discipline,
    warnhelp, scores, zongce, timetable, finance, honor, comp, compAwards, compWorks,
    party, org, focus, psych, meeting, safety,
    tasks, talks, node,
    graduate, alumni, policy, material, learning,
    settings, custom, seatPlan, logs, conversations,
    // 别名
    comp_awards: compAwards,
    comp_works: compWorks,
    // 状态
    dbReady, dbError, loading,
    profileRequest,
    globalProfileId,
    // 方法
    markDirty, flushNow, saveNow, initStore,
    getSnapshot, restoreFromSnapshot, addLog, destroyStorage,

    /**
     * 学生姓名统一标识：姓名 · 班级 · 性别（查不到学生时只显示原名）
     */
    studentLabel(name) {
      if (!name) return ''
      const s = students.value.find(x => x.name === name)
      if (!s) return name
      return [s.name, s.class, s.gender].filter(Boolean).join(' · ')
    },
    /**
     * 按姓名查学生档案（找不到返回 null）
     */
    studentByName(name) {
      if (!name) return null
      return students.value.find(x => x.name === name)
        || alumni.value.find(x => x.name === name)
        || null
    },
    /**
     * 跨页面打开学生档案：其他模块点击学生姓名时调用，
     * 学生档案页 watch 到 profileRequest 后自动打开对应档案抽屉。
     */
    requestProfile(studentId) {
      profileRequest.value = { id: studentId, at: Date.now() }
    },
    /**
     * 全局档案请求：由 App.vue 顶层 watch 消费并打开全局全息档案抽屉。
     * 比 requestProfile 更稳——不依赖目标页组件是否已挂载/缓存的时序。
     */
    openGlobalProfile(studentId) {
      globalProfileId.value = studentId
    },

    /**
     * 毕业归档：把选定班级的学生档案从在校生移入往届毕业生（alumni），
     * 按届别标记（如 2026届）。关联数据（成绩/荣誉/宿舍等）按学生姓名
     * 自动关联，不随移动；alumni 中的学生仍可通过 studentByName 解析。
     * @param {string[]} classNames 班级名列表
     * @param {string} batchLabel 届别标签（如 "2026届"）
     * @returns {number} 移动的学生人数
     */
    graduateStudents(classNames, batchLabel) {
      const set = new Set(classNames.filter(Boolean))
      if (!set.size) return 0
      const moving = students.value.filter(s => set.has(s.class))
      if (!moving.length) return 0
      const ids = new Set(moving.map(s => s.id))
      students.value = students.value.filter(s => !ids.has(s.id))
      const now = new Date().toISOString().slice(0, 10)
      moving.forEach(s => {
        alumni.value.push({ ...s, status: '毕业', graduateBatch: batchLabel || '往届', graduatedAt: now })
      })
      markDirty('students')
      markDirty('alumni')
      return moving.length
    }
  }
})

// ===== 持久化层（三级降级：IndexedDB → localStorage → 内存） =====

const STORAGE_KEY = 'edu-workbench:data'
const IDB_NAME = 'edu-workbench-store'
const IDB_STORE = 'data'

// 缓存 IDB 连接，避免每次操作都新建
let _idbInstance = null
let _idbOpening = null

function idbOpen() {
  if (_idbInstance) return Promise.resolve(_idbInstance)
  if (_idbOpening) return _idbOpening
  _idbOpening = new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE)
    req.onsuccess = () => {
      _idbInstance = req.result
      // 监听连接关闭事件，清除缓存
      _idbInstance.onclose = () => { _idbInstance = null; _idbOpening = null }
      resolve(_idbInstance)
    }
    req.onerror = () => { _idbOpening = null; reject(req.error) }
  })
  return _idbOpening
}

async function idbLoad() {
  const idb = await idbOpen()
  return new Promise((resolve, reject) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readonly')
      const store = tx.objectStore(IDB_STORE)
      const req = store.get('blob')
      req.onsuccess = () => resolve(req.result || null)
      req.onerror = () => reject(req.error)
    } catch (e) {
      // 连接可能已失效，清除缓存后重试一次
      _idbInstance = null; _idbOpening = null
      idbOpen().then(idb2 => {
        const tx = idb2.transaction(IDB_STORE, 'readonly')
        const req = tx.objectStore(IDB_STORE).get('blob')
        req.onsuccess = () => resolve(req.result || null)
        req.onerror = () => reject(req.error)
      }).catch(reject)
    }
  })
}

async function idbSave(data) {
  const idb = await idbOpen()
  return new Promise((resolve, reject) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readwrite')
      const store = tx.objectStore(IDB_STORE)
      const req = store.put(data, 'blob')
      req.onsuccess = () => resolve()
      req.onerror = () => reject(req.error)
    } catch (e) {
      _idbInstance = null; _idbOpening = null
      idbOpen().then(idb2 => {
        const tx = idb2.transaction(IDB_STORE, 'readwrite')
        const req = tx.objectStore(IDB_STORE).put(data, 'blob')
        req.onsuccess = () => resolve()
        req.onerror = () => reject(req.error)
      }).catch(reject)
    }
  })
}

// 保存锁，防止并发 flush 竞态
let _saveLock = Promise.resolve()

/**
 * 从持久化层加载数据
 * 优先级：IndexedDB → localStorage
 */
async function loadFromStorage() {
  // 1. IndexedDB
  try {
    const data = await idbLoad()
    if (data) return data
  } catch (error) {
    console.warn('[持久化] IndexedDB 读取失败，降级到 localStorage', error)
  }

  // 2. localStorage
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return JSON.parse(raw)
  } catch (error) {
    console.warn('[持久化] localStorage 读取失败', error)
  }

  return null
}

/**
 * 保存数据到持久化层
 * 优先写入 IndexedDB，同步写 localStorage 作为降级备份
 */
async function saveToStorage(parts) {
  // 使用锁串行化保存，防止并发竞态
  _saveLock = _saveLock.then(async () => {
    // 读取现有数据（优先从 IDB）
    let data = {}
    try {
      data = (await idbLoad()) || {}
    } catch (_) {
      try {
        const raw = localStorage.getItem(STORAGE_KEY)
        if (raw) data = JSON.parse(raw)
      } catch (_) {}
    }

    // 合并变更的部分（直接从 store 读取最新值，不依赖快照）
    const store = useAppStore()
    const snapshot = store.getSnapshot()
    // 深度净化：嵌套进 reactive 的值（如 settings.customHolidays 数组）在
    // getSnapshot 的 toRaw 下仍是 Proxy，IndexedDB 的 structuredClone 会抛
    // DataCloneError 导致整批写入失败、数据退化为 localStorage —— 这里先
    // JSON 往返成纯数据，保证可克隆（数据本身都是可 JSON 化的普通对象）。
    const clean = {}
    for (const key of Object.keys(snapshot)) {
      try {
        clean[key] = JSON.parse(JSON.stringify(snapshot[key]))
      } catch (_) {
        clean[key] = snapshot[key]
      }
    }
    for (const part of parts) {
      if (part === 'comp_awards') {
        data['comp_awards'] = clean['comp_awards']
      } else {
        data[part] = clean[part]
      }
    }

    // 1. 写入 IndexedDB
    try {
      await idbSave(data)
    } catch (error) {
      console.error('[持久化] IndexedDB 写入失败，降级到 localStorage', error)
    }

    // 2. 同步写入 localStorage（降级备份）
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
    } catch (error) {
      if (error.name === 'QuotaExceededError') {
        console.warn('[持久化] localStorage 空间不足（已使用 IndexedDB）')
      }
    }
  })
  return _saveLock
}