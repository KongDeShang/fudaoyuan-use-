/**
 * 数据库抽象层
 * 参考矿山智工 database.js — sql.js 内存数据库 + 显式持久化
 *
 * 三级降级：SQLite (Electron) → IndexedDB → localStorage
 */

let SQL = null
let db = null
let dirty = false

// ===== sql.js 初始化 =====

async function getSqlJsInitializer() {
  if (globalThis.__DSH_INIT_SQL_JS__) return globalThis.__DSH_INIT_SQL_JS__
  const mod = await import('sql.js')
  return mod.default || mod
}

function locateSqlWasm() {
  // 生产构建中由 vite define 注入
  if (typeof __SQLJS_WASM_URL__ !== 'undefined') return __SQLJS_WASM_URL__
  // 开发模式
  return '/sql-wasm.wasm'
}

async function getWasmBinary() {
  // Electron 模式：主进程读取
  if (window.electronAPI?.app?.readWasm) {
    try {
      const bytes = await window.electronAPI.app.readWasm()
      if (bytes) return bytes
    } catch (_) {}
  }
  return null
}

async function createSqlJsConfig() {
  const wasmBinary = await getWasmBinary()
  return {
    locateFile: () => locateSqlWasm(),
    wasmBinary
  }
}

// ===== 表结构 =====

const TABLES = {
  students: `CREATE TABLE IF NOT EXISTS students (
    id TEXT PRIMARY KEY,
    student_no TEXT,
    name TEXT,
    gender TEXT,
    class_name TEXT,
    major TEXT,
    department TEXT,
    phone TEXT,
    email TEXT,
    id_card TEXT,
    enroll_year TEXT,
    level TEXT,
    status TEXT DEFAULT '在读',
    tags_json TEXT,
    focus TEXT,
    focus_level TEXT,
    dorm_room TEXT,
    hometown TEXT,
    emergency_contact TEXT,
    emergency_phone TEXT,
    political_status TEXT,
    join_date TEXT,
    notes TEXT,
    custom_fields_json TEXT,
    created_at TEXT,
    updated_at TEXT
  )`,

  tasks: `CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    title TEXT,
    duty TEXT,
    source TEXT,
    class_scope TEXT,
    due_date TEXT,
    priority TEXT DEFAULT 'P1',
    status TEXT DEFAULT 'todo',
    notes TEXT,
    completed_at TEXT,
    created_at TEXT,
    updated_at TEXT
  )`,

  talks: `CREATE TABLE IF NOT EXISTS talks (
    id TEXT PRIMARY KEY,
    date TEXT,
    student_id TEXT,
    student_name TEXT,
    way TEXT DEFAULT '面谈',
    topic TEXT,
    content TEXT,
    assessment TEXT,
    measures TEXT,
    follow_up INTEGER DEFAULT 0,
    follow_up_date TEXT,
    follow_up_done INTEGER DEFAULT 0,
    created_at TEXT,
    updated_at TEXT
  )`,

  attendance: `CREATE TABLE IF NOT EXISTS attendance (
    id TEXT PRIMARY KEY,
    date TEXT,
    student_id TEXT,
    student_name TEXT,
    status TEXT DEFAULT '到校',
    notes TEXT,
    created_at TEXT
  )`,

  dorm: `CREATE TABLE IF NOT EXISTS dorm (
    id TEXT PRIMARY KEY,
    room TEXT,
    building TEXT,
    floor TEXT,
    students_json TEXT,
    check_date TEXT,
    score INTEGER,
    issues TEXT,
    status TEXT,
    notes TEXT,
    created_at TEXT
  )`,

  leave_records: `CREATE TABLE IF NOT EXISTS leave_records (
    id TEXT PRIMARY KEY,
    student_id TEXT,
    student_name TEXT,
    type TEXT,
    start_date TEXT,
    end_date TEXT,
    destination TEXT,
    reason TEXT,
    parent知情 INTEGER DEFAULT 0,
    status TEXT DEFAULT '待审批',
    notes TEXT,
    created_at TEXT
  )`,

  pcontact: `CREATE TABLE IF NOT EXISTS pcontact (
    id TEXT PRIMARY KEY,
    student_id TEXT,
    student_name TEXT,
    parent_name TEXT,
    parent_phone TEXT,
    way TEXT,
    date TEXT,
    topic TEXT,
    feedback TEXT,
    result TEXT,
    notes TEXT,
    created_at TEXT
  )`,

  stay: `CREATE TABLE IF NOT EXISTS stay (
    id TEXT PRIMARY KEY,
    student_id TEXT,
    student_name TEXT,
    address TEXT,
    emergency_contact TEXT,
    emergency_phone TEXT,
    approval TEXT DEFAULT '待审批',
    start_date TEXT,
    end_date TEXT,
    notes TEXT,
    created_at TEXT
  )`,

  discipline: `CREATE TABLE IF NOT EXISTS discipline (
    id TEXT PRIMARY KEY,
    student_id TEXT,
    student_name TEXT,
    type TEXT,
    date TEXT,
    reason TEXT,
    description TEXT,
    reflection_due TEXT,
    reflection_done INTEGER DEFAULT 0,
    notes TEXT,
    created_at TEXT
  )`,

  warnhelp: `CREATE TABLE IF NOT EXISTS warnhelp (
    id TEXT PRIMARY KEY,
    student_id TEXT,
    student_name TEXT,
    warn_type TEXT,
    warn_level TEXT,
    courses TEXT,
    gpa TEXT,
    measures TEXT,
    status TEXT DEFAULT '预警中',
    notes TEXT,
    created_at TEXT,
    updated_at TEXT
  )`,

  scores: `CREATE TABLE IF NOT EXISTS scores (
    id TEXT PRIMARY KEY,
    exam_id TEXT,
    student_id TEXT,
    student_name TEXT,
    subject TEXT,
    score REAL,
    full_score REAL DEFAULT 100,
    notes TEXT,
    created_at TEXT
  )`,

  exams: `CREATE TABLE IF NOT EXISTS exams (
    id TEXT PRIMARY KEY,
    name TEXT,
    date TEXT,
    subjects_json TEXT,
    created_at TEXT
  )`,

  zongce: `CREATE TABLE IF NOT EXISTS zongce (
    id TEXT PRIMARY KEY,
    student_id TEXT,
    student_name TEXT,
    term TEXT,
    total REAL,
    rank INTEGER,
    level TEXT,
    details_json TEXT,
    created_at TEXT
  )`,

  finance: `CREATE TABLE IF NOT EXISTS finance (
    id TEXT PRIMARY KEY,
    student_id TEXT,
    student_name TEXT,
    type TEXT,
    level TEXT,
    amount REAL,
    status TEXT DEFAULT '待发放',
    term TEXT,
    notes TEXT,
    created_at TEXT
  )`,

  honor: `CREATE TABLE IF NOT EXISTS honor (
    id TEXT PRIMARY KEY,
    student_id TEXT,
    student_name TEXT,
    type TEXT,
    title TEXT,
    level TEXT,
    date TEXT,
    notes TEXT,
    created_at TEXT
  )`,

  comp: `CREATE TABLE IF NOT EXISTS comp (
    id TEXT PRIMARY KEY,
    name TEXT,
    category TEXT,
    level TEXT,
    date TEXT,
    deadline TEXT,
    status TEXT,
    notes TEXT,
    created_at TEXT
  )`,

  comp_awards: `CREATE TABLE IF NOT EXISTS comp_awards (
    id TEXT PRIMARY KEY,
    comp_id TEXT,
    student_id TEXT,
    student_name TEXT,
    award TEXT,
    level TEXT,
    date TEXT,
    notes TEXT,
    created_at TEXT
  )`,

  focus: `CREATE TABLE IF NOT EXISTS focus (
    id TEXT PRIMARY KEY,
    student_id TEXT,
    student_name TEXT,
    category TEXT,
    level TEXT,
    reason TEXT,
    measures TEXT,
    status TEXT DEFAULT '关注中',
    notes TEXT,
    created_at TEXT,
    updated_at TEXT
  )`,

  psych: `CREATE TABLE IF NOT EXISTS psych (
    id TEXT PRIMARY KEY,
    student_id TEXT,
    student_name TEXT,
    scale TEXT,
    score REAL,
    level TEXT,
    assessment TEXT,
    intervention TEXT,
    status TEXT,
    date TEXT,
    notes TEXT,
    created_at TEXT
  )`,

  meeting: `CREATE TABLE IF NOT EXISTS meeting (
    id TEXT PRIMARY KEY,
    date TEXT,
    topic TEXT,
    class_scope TEXT,
    host TEXT,
    content TEXT,
    attendance_json TEXT,
    notes TEXT,
    created_at TEXT
  )`,

  safety: `CREATE TABLE IF NOT EXISTS safety (
    id TEXT PRIMARY KEY,
    type TEXT,
    level TEXT,
    date TEXT,
    description TEXT,
    handling TEXT,
    reported INTEGER DEFAULT 0,
    students_json TEXT,
    notes TEXT,
    created_at TEXT
  )`,

  graduate: `CREATE TABLE IF NOT EXISTS graduate (
    id TEXT PRIMARY KEY,
    student_id TEXT,
    student_name TEXT,
    year TEXT,
    status TEXT,
    company TEXT,
    position TEXT,
    salary TEXT,
    signed_date TEXT,
    notes TEXT,
    created_at TEXT,
    updated_at TEXT
  )`,

  policy: `CREATE TABLE IF NOT EXISTS policy (
    id TEXT PRIMARY KEY,
    title TEXT,
    category TEXT,
    issuer TEXT,
    doc_no TEXT,
    date TEXT,
    content TEXT,
    attachments_json TEXT,
    notes TEXT,
    created_at TEXT
  )`,

  material: `CREATE TABLE IF NOT EXISTS material (
    id TEXT PRIMARY KEY,
    title TEXT,
    category TEXT,
    content TEXT,
    tags_json TEXT,
    notes TEXT,
    created_at TEXT,
    updated_at TEXT
  )`,

  node: `CREATE TABLE IF NOT EXISTS node (
    id TEXT PRIMARY KEY,
    title TEXT,
    date TEXT,
    time TEXT,
    repeat TEXT DEFAULT 'none',
    category TEXT,
    notes TEXT,
    done INTEGER DEFAULT 0,
    created_at TEXT
  )`,

  logs: `CREATE TABLE IF NOT EXISTS logs (
    id TEXT PRIMARY KEY,
    timestamp TEXT,
    action TEXT,
    target TEXT,
    detail TEXT,
    actor TEXT
  )`,

  conversations: `CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    title TEXT,
    messages_json TEXT,
    created_at TEXT,
    updated_at TEXT
  )`,

  meta: `CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT
  )`
}

// ===== Schema =====

function createSchema() {
  if (!db) return
  for (const sql of Object.values(TABLES)) {
    db.run(sql)
  }
  runMigrations()
  db.run(`INSERT OR REPLACE INTO meta (key, value) VALUES ('schema_version', '1')`)
}

function runMigrations() {
  // 幂等迁移：检查列是否存在，不存在则添加
  const requiredColumns = {
    // 格式: 'table': [['column', 'type'], ...]
  }

  for (const [table, columns] of Object.entries(requiredColumns)) {
    let existing
    try {
      existing = db.exec(`PRAGMA table_info(${table})`)
    } catch { continue }
    const existingNames = new Set((existing[0]?.values || []).map(r => r[1]))
    for (const [col, type] of columns) {
      if (!existingNames.has(col)) {
        try { db.run(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`) } catch (_) {}
      }
    }
  }
}

// ===== 初始化 =====

export async function initDatabase() {
  if (db) return db

  const initSqlJs = await getSqlJsInitializer()
  const config = await createSqlJsConfig()
  SQL = await initSqlJs(config)

  // 尝试加载已有数据
  const bytes = await loadBytes()
  if (bytes) {
    try {
      db = new SQL.Database(new Uint8Array(bytes))
    } catch (error) {
      console.error('[数据库] 加载失败，创建新库', error)
      db = new SQL.Database()
    }
  } else {
    db = new SQL.Database()
  }

  createSchema()
  return db
}

// ===== 存储层（三级降级） =====

const STORAGE_KEY = 'edu-workbench:db-bytes'

async function loadBytes() {
  // 1. Electron IPC
  if (window.electronAPI?.db?.read) {
    try {
      const bytes = await window.electronAPI.db.read()
      if (bytes) return bytes
    } catch (error) {
      if (error.message?.includes('不存在')) return null
      throw error
    }
    return null
  }

  // 2. IndexedDB
  try {
    const bytes = await idbLoad()
    if (bytes) return bytes
  } catch (_) {}

  // 3. localStorage
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return JSON.parse(raw)
  } catch (_) {}

  return null
}

async function saveBytes(bytes) {
  // 1. Electron IPC
  if (window.electronAPI?.db?.write) {
    await window.electronAPI.db.write(bytes.buffer)
    return
  }

  // 2. IndexedDB
  try {
    await idbSave(bytes)
    return
  } catch (_) {}

  // 3. localStorage
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(bytes)))
  } catch (error) {
    console.error('[持久化] localStorage 写入失败', error)
  }
}

// IndexedDB 辅助
const IDB_NAME = 'edu-workbench'
const IDB_STORE = 'database'

function idbOpen() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function idbLoad() {
  const idb = await idbOpen()
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(IDB_STORE, 'readonly')
    const store = tx.objectStore(IDB_STORE)
    const req = store.get('bytes')
    req.onsuccess = () => resolve(req.result || null)
    req.onerror = () => reject(req.error)
  })
}

async function idbSave(bytes) {
  const idb = await idbOpen()
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(IDB_STORE, 'readwrite')
    const store = tx.objectStore(IDB_STORE)
    const req = store.put(bytes, 'bytes')
    req.onsuccess = () => resolve()
    req.onerror = () => reject(req.error)
  })
}

// ===== Query API =====

export function isReady() {
  return !!db
}

function requireDB() {
  if (!db) throw new Error('数据库未初始化')
}

export function query(sql, params = []) {
  requireDB()
  const stmt = db.prepare(sql)
  if (params.length) stmt.bind(params)
  const rows = []
  while (stmt.step()) rows.push(stmt.getAsObject())
  stmt.free()
  return rows
}

export function queryOne(sql, params = []) {
  const rows = query(sql, params)
  return rows.length ? rows[0] : null
}

export function all(table) {
  return query(`SELECT * FROM ${table}`)
}

export function count(table) {
  const rows = query(`SELECT COUNT(*) as cnt FROM ${table}`)
  return rows[0]?.cnt || 0
}

// ===== Write API =====

function normalizeValue(value) {
  if (value === undefined || value === null) return null
  if (typeof value === 'number' && (!isFinite(value) || isNaN(value))) return null
  if (typeof value === 'boolean') return value ? 1 : 0
  if (typeof value === 'object') return JSON.stringify(value)
  return value
}

export function insertRows(table, rows) {
  if (!rows.length) return
  requireDB()
  const columns = Object.keys(rows[0])
  const placeholders = columns.map(() => '?').join(', ')
  const sql = `INSERT OR REPLACE INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`
  db.run('BEGIN TRANSACTION')
  try {
    const stmt = db.prepare(sql)
    for (const row of rows) {
      const values = columns.map(c => normalizeValue(row[c]))
      stmt.run(values)
    }
    stmt.free()
    db.run('COMMIT')
    dirty = true
  } catch (error) {
    db.run('ROLLBACK')
    throw error
  }
}

export function replaceAll(tableRows) {
  requireDB()
  db.run('BEGIN TRANSACTION')
  try {
    for (const [table, rows] of Object.entries(tableRows)) {
      db.run(`DELETE FROM ${table}`)
      if (rows && rows.length) insertRows(table, rows)
    }
    db.run('COMMIT')
    dirty = true
  } catch (error) {
    db.run('ROLLBACK')
    throw error
  }
}

// ===== Meta API =====

export function setMeta(key, value) {
  requireDB()
  db.run('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', [key, String(value)])
  dirty = true
}

export function getMeta(key, fallback = null) {
  const row = queryOne('SELECT value FROM meta WHERE key = ?', [key])
  return row ? row.value : fallback
}

// ===== 持久化 =====

export async function persist(force = false) {
  if (!dirty && !force) return false
  requireDB()
  const bytes = db.export()
  await saveBytes(bytes)
  dirty = false
  return true
}

export function isDirty() {
  return dirty
}

export function destroyDatabase({ clearStorage = false } = {}) {
  if (db) {
    db.close()
    db = null
  }
  if (clearStorage) {
    localStorage.removeItem(STORAGE_KEY)
    try {
      indexedDB.deleteDatabase(IDB_NAME)
    } catch (_) {}
  }
}

export function execute(sql, params = []) {
  requireDB()
  if (params.length) {
    db.run(sql, params)
  } else {
    db.run(sql)
  }
  dirty = true
}

export function exportBytes() {
  requireDB()
  return db.export()
}

export function exportBase64() {
  const bytes = exportBytes()
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary)
}

export function restoreFromBytes(bytes) {
  if (db) db.close()
  db = new SQL.Database(new Uint8Array(bytes))
  createSchema()
  dirty = true
}