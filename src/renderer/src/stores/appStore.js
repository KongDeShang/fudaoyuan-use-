/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


import { defineStore } from 'pinia'
import { ref, computed, toRaw } from 'vue'
import { normalizeStudent } from '../utils/normalize'
import { pruneLogs } from '../utils/operationLog'
import { migrateLoadedData } from '../utils/dataMigration'
import { undoImportMerge } from '../utils/studentImport'
import { writeMigrationBackup, primeMigrationBackup } from '../utils/migrationBackup'
// 班级清单的自然序（classList 用的那一条）。classList.js 不认识 store ——
// 它的函数都收 store 当参数，所以这里引它不会形成循环依赖。
import { sortClasses } from '../utils/classList'
import { importPhotoBucket } from '../utils/photoStore'
import { removeUnusedCustomFields } from '../utils/studentCustomFields'
import { sortStudentsByNo } from '../utils/studentSort'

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
  const courses = ref([])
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

  // ===== 工作总结历史（1.3）：生成过的月度/学期总结，可回看/复用/删除 =====
  const workSummaries = ref([])

  /**
   * 学生姓名 → 档案 的索引（C2）。
   *
   * `studentByName` 原来每次 `students.value.find(...) || alumni.value.find(...)`，
   * 而它被十几个页面在**渲染路径上**按行调用（`AvatarChip` 每个头像一次、
   * `classOf(name)`/`genderOf(name)` 每行一次）。一个几百行、每行两个头像的表格，
   * 一次渲染就是上千次线性扫描。
   *
   * 用 computed 而不是手工维护的缓存：students / alumni 变化时它会自动失效重建，
   * 不需要每个写入口（导入、毕业归档、恢复出厂、演示数据）都记得去更新索引 ——
   * 手工缓存的典型结局是某条路径忘了刷新，于是"某个学生的名字显示成原名"，
   * 而且只在特定操作之后复现。索引只在两张表本身变化时重建，不是每次查询。
   *
   * 优先级与原来的 `find` 完全一致：先在在读生里找，找不到才查往届；
   * 同名重复时取**表里靠前的那条**（`if (!map.has(...))` 保住"先到先得"）。
   */
  const studentNameIndex = computed(() => {
    const map = new Map()
    for (const s of students.value) if (s?.name && !map.has(s.name)) map.set(s.name, s)
    for (const s of alumni.value) if (s?.name && !map.has(s.name)) map.set(s.name, s)
    return map
  })
  /** 只看在读生的索引 —— `studentLabel` 刻意不查往届，用同一套语义单列一份 */
  const enrolledNameIndex = computed(() => {
    const map = new Map()
    for (const s of students.value) if (s?.name && !map.has(s.name)) map.set(s.name, s)
    return map
  })
  /**
   * 全部姓名，**长的在前**（批次一：AI 结论正文里把姓名变成可点的链接要用它）。
   *
   * 从上面同一个索引派生，而不是另扫一遍名单 —— 两处各扫一遍的话，
   * 「正文里能点的名字」和「studentByName 认识的姓名」迟早不是同一批。
   * 长的在前是正确性要求，理由见 utils/ai/studentRefs.js 的 buildNameIndex。
   * 单字姓名不进这里（链接错了比没有链接糟，同一处注释里有详情）。
   */
  const studentNames = computed(() =>
    [...studentNameIndex.value.keys()].filter(n => n.length >= 2).sort((a, b) => b.length - a.length)
  )

  /**
   * 全部班级名（去重、按名称排序）。
   *
   * 这段原来在 **14 个页面**里各抄了一份逐字相同的 `computed`
   * （`[...new Set(store.students.map(s => s.class).filter(Boolean))].sort()`）；
   * 同理 `classOf` 抄了 17 份、`genderOf` 抄了 4 份。抄十几遍的东西，
   * 改一次（比如"哪些班名算有效"的规则变了）就要改十几处，漏一处就是
   * "某个页面的班级下拉里多一个点进去空白的班"。收进 store，语义只有一个来源。
   *
   * 只取在读生（与各处原实现一致）：往届生的班级不进筛选项，
   * 否则毕业归档之后筛选下拉里会冒出一批点进去没有记录的班级。
   *
   * 2026-10-06 换成 sortClasses（自然序）：原来是裸 `.sort()` —— **字符串排序**，
   * 于是「计算机10班」排在「计算机2班」前面。这个下拉出现在十几个筛选区里，
   * 每次找班级都要在错位的顺序里翻。
   */
  const classList = computed(() =>
    sortClasses([...new Set(students.value.map(s => s.class).filter(Boolean))])
  )

  // ===== 就业资料 =====
  const graduate = ref([])
  // 往届毕业生档案（毕业归档：从 students 移入，按届别组织）
  const alumni = ref([])
  const policy = ref([])
  // 信息采集源（批次八 · 10a）：用户自己配的规则（列表页地址 + 选择器 + 编码）。
  // **默认一条都没有** —— 计划里那句"选择性安装：默认不装任何源"就是靠这个成立的：
  // 不预置任何 URL，也就不会有一个"一装就失败"的内置源在列表里躺着。
  const feedSources = ref([])
  // 采集到的新条目（批次八 · 10b）。一条 = 某次检查里**第一次**见到的标题+日期，
  // 以及用户对它做过什么（status）。已经见过的条目不在这里重复出现 ——
  // 「同一页面重复抓取不产生重复提醒」就落在这里，而不是靠界面去过滤。
  //
  // 与 feedSources 分两张表：源是**配置**（用户手写、条数少、永远留着），
  // 条目是**流水**（自动产生、会堆积、用户可以归档/忽略）。合成一张的话，
  // "删掉这条源"与"这条源曾抓到过哪些通知"就没法各管各的了。
  const feedItems = ref([])

  // ===== 系统 =====
  /**
 * 应用设置。它来自 localStorage 里的一段 JSON，字段随版本增删 ——
 * 与其现在编一份「完整」形状（明天加一个开关就得改），不如照实说是「任意字段的记录」：
 * `ref({})` 推出来的 `Ref<{}>` 会让**任何**取值都报错（`settings.value.userName` 也不行），
 * 那比不检查更糟。
 * @type {import('vue').Ref<Record<string, any>>}
 */
const settings = ref({})
  const custom = ref({})
  const seatPlan = ref({ rows: 3, cols: 4, assignments: [] })
  const logs = ref([])
  const conversations = ref([])
  // AI 写入草稿（模块 6）：确认卡被取消时暂存，用户可随时续填
  const drafts = ref([])
  // 跨页打开学生档案的请求信号（{ id, at }，Students.vue watch 后消费）
  const profileRequest = ref(null)
  // 跨页打开学生档案时**定位到哪个栏目**（模块 M：档案卡片点近期动态行 →
  // 打开档案抽屉直接跳到对应记录页签。值为 RECORD_SECTIONS 的 key 或
  // 'scores'/'zongce'，Drawer 消费后置回 ''）
  const profileSection = ref('')
  // 全局档案请求信号（App.vue 顶层 watch 后消费，打开全局全息档案抽屉）
  const globalProfileId = ref('')
  // 跨页「按这个班看学生」的信号（{ className, at }，Students.vue watch 后消费）。
  // 首页「我的班级」那张卡片点了就该落到这个班的学生上 —— 只 push('/students')
  // 会落到"全校学生"上，用户还得自己再筛一次，等于那张卡片没接任何东西。
  //
  // 与 profileRequest 同一个套路（transient 信号，不落库、不进快照）：
  // 值是 null 表示没有待处理的请求，消费方处理完置回 null。
  // Students.vue 那边的筛选状态是自己的 ref（不是 useViewState），
  // 所以只能靠信号对接，不能靠共享状态直接改。
  const classFocus = ref(null)

  // ===== 持久化相关 =====
  const dbReady = ref(false)
  const dbError = ref('')
  // 保存失败（如两级存储都写不进去）。与 dbError（装载失败）分开，
  // 因为两者对用户的含义不同，而且这个要在保存失败当下就提示。
  const saveError = ref('')
  // 降级副本（localStorage）不可用，但主库（IndexedDB）正常。
  // 不是错误，但用户有权知道"那份备份其实已经停了"。
  const storageDegraded = ref('')
  // 启动时的数据结构迁移**结果**（批次五 · 7c 起，批次六 · 8c 补齐）。
  //
  // 7c 只留了一个错误字符串，于是界面只知道"成没成"，不知道**发生了什么**：
  // 是根本没迁（新版数据）、是补了个版本号、还是真搬过字段 —— 这三种在
  // "有没有出错"这一个维度上全是"没出错"，但对用户是完全不同的三件事。
  // 设置页要如实说出来，就得把 kind 一起留下。
  //
  // 存的是 `migrateLoadedData` 的返回值**去掉 data**：那里面是一整份库，
  // 界面一个字段都用不上，留在响应式状态里只是白占内存。
  const migrationResult = ref(null)
  // 迁移没跑成时的原因。与 dbError 分开：dbError 是"数据没读出来"，
  // 这里是"读出来了、但没敢按新结构动它" —— 数据仍在、仍可用，
  // 只是必须先让用户导出留底或重试，不能假装无事发生。
  //
  // 由 migrationResult 派生、不再单独赋值：两处各写一份，迟早会出现
  // "结果是失败、字符串却是空的"（提示条不弹，用户以为没事）。
  const migrationError = computed(() =>
    migrationResult.value && migrationResult.value.ok === false ? migrationResult.value.error || '' : ''
  )
  const loading = ref(true)

  // 写入合并：脏标记集合
  const pendingParts = new Set()
  let flushTimer = null
  let studentFlushTimer = null
  // initStore 的在途 Promise（见 initStore 的说明）
  let _initPromise = null

  /**
   * 业务数据版本号：每有一条数据被改动就 +1。
   *
   * 加它的原因是 App.vue 的通知重扫**原来 deep watch 整个 `store.$state`**：
   * deep 会让 Vue 递归遍历全部集合的每一个字段来注册依赖（成绩 5000 条、
   * 心理近 2000 条……），而回调里又是一次全量预警扫描。等于每次写一条记录，
   * 都要先把几万条数据摸一遍。
   *
   * 挂在 `markDirty` 上是因为它是**唯一的写入漏斗**：无论走 useCrud、
   * AI 写入工具、学生导入，还是页面里直接 `store.talks.push(...)`
   * （Talks/Timetable/Attendance/Leave/Pcontact/Tasks 都这么写），
   * 后面都跟着一次 markDirty —— 不跟的话那条改动本来也不会落盘，
   * 属于另一个更严重的 bug。所以这个计数器与"数据真的变了"是同一件事。
   */
  const dataRevision = ref(0)

  /**
   * 立即写入的集合（不参与写入合并）。**只有 settings**。
   *
   * logs 原先也在这里（评审 2.4 移出）：操作日志是高频写入 —— 一次导入可能连着记
   * 十几条，每条都立刻走一次完整落盘（净化 + 写 IDB + 写降级副本）。移出之后它们由
   * 同一个 0ms 防抖合并成一次写入。**审计语义不变**：flushNow 仍是下一个 tick 就跑，
   * 不是"攒一会儿再写"。
   */
  const SAVE_SYNC_PARTS = new Set(['settings'])

  /**
   * 脏标记的键必须与 `getSnapshot()` 的键**同源**，否则 `saveToStorage` 里
   * `clean[part]` 取到 undefined，等于这次改动根本没写进去。
   *
   * 历史上有两套写法并存：store 导出了 camelCase 别名（`compAwards`），
   * 而快照与备份用的是下划线（`comp_awards`）。学生档案抽屉与数据体检按
   * `section.key` 标脏，传的是 camelCase —— 于是**从这两个入口录的科创获奖/
   * 科创成果，界面显示正常、重启后消失**。科创页自己录的反而没事，因为
   * `Comp.vue` 的 useCrud 用的是下划线。行为不一致，所以很难被发现。
   *
   * 在入口处统一归一化，比要求二十多个调用点各自写对更可靠。
   */
  const PART_ALIAS = { compAwards: 'comp_awards', compWorks: 'comp_works' }
  const canonicalPart = (part) => PART_ALIAS[part] || part

  /**
   * 标记某部分数据为脏
   */
  function markDirty(part) {
    const key = canonicalPart(part)
    if (key === 'students' || key === 'alumni') {
      const target = key === 'students' ? students : alumni
      const sorted = sortStudentsByNo(target.value)
      if (sorted.some((student, i) => student !== target.value[i])) target.value = sorted
    }
    pendingParts.add(key)
    dataRevision.value++
    if (SAVE_SYNC_PARTS.has(key)) {
      flushNow()
    } else if (key === 'students') {
      // students 专用 300ms 防抖
      clearTimeout(studentFlushTimer)
      studentFlushTimer = setTimeout(flushNow, 300)
    } else if (!flushTimer) {
      flushTimer = setTimeout(flushNow, 0)
    }
  }

  /**
   * 立即冲刷所有脏数据到持久化层
   *
   * ⚠️ 选项**只写一条 `@param`**。原先这里写了两条（一条 `{Object} [options]`
   * 加一条 `{boolean} [options.strict]`，后来又补了一条内联形状），
   * 结果 TS 采用前一条、只认到 `strict`，`base` 就成了"不存在的属性"。
   * 这条规矩与其它文件里踩过的那几次是同一个：**一个参数只对应一条 `@param`**。
   *
   * @param {{strict?:boolean, base?:object|null, forceLs?:boolean}} [options]
   *   forceLs：绕过降级副本的 60s 节流，这次一定把副本也落一份（saveNow 用）。
   *   strict：写入失败时是否把错误抛给调用方。默认不抛 ——
   *   `markDirty` 的防抖回调、`beforeunload` 的 `saveNow` 都是"发射即忘"，
   *   没人接这个 Promise，抛出去只会变成 unhandledrejection；
   *   但导入备份 / 恢复出厂必须抛：它们要向用户报"成功"，而以前无论写没写进去
   *   都报成功（`saveToStorage` 内部吞掉错误、永不 reject），于是出现
   *   「导入成功，共恢复 N 名学生」→ 重启后数据全丢。
   *   base：合并底稿。默认由 saveToStorage 自己在主库与降级副本之间挑；
   *   只有「刚整体改写过这份数据」的场景才从外面传进来
   *   （见 persistMigratedData），那时调用方手里那份才是权威。
   *
   * @returns {Promise<void>}
   */
  function flushNow({ strict = false, base = null, forceLs = false } = {}) {
    clearTimeout(flushTimer)
    clearTimeout(studentFlushTimer)
    flushTimer = null
    studentFlushTimer = null
    if (pendingParts.size === 0) return Promise.resolve()

    const parts = [...pendingParts]
    pendingParts.clear()

    return saveToStorage(parts, { base, forceLs }).then(
      () => {
        saveError.value = ''
      },
      (error) => {
        console.error('[持久化] 写入失败：', error)
        // 重新标记失败的部分，下次 flush 会再试一遍。
        // （以前这段是死代码：saveToStorage 永不 reject，所以永远走不到这里，
        //   而失败的 part 已经从 pendingParts 里被摘掉，就再也不会重试了。）
        parts.forEach(p => pendingParts.add(p))
        saveError.value = error.message || String(error)
        if (strict) throw error
      }
    )
  }

  /**
   * 从持久化层加载所有数据
   *
   * 用**在途 Promise** 而不是 `dbReady` 做并发守卫：`dbReady` 要等整个加载
   * 结束才置位，而 `App.vue` 与 `Home.vue` 的 onMounted 都在这之前触发，
   * 于是两次 `initStore()` 会同时跑两遍读盘，各拿一份快照、谁后返回谁覆盖。
   * 期间发生的编辑会被后返回的那次整体抹掉。这里让第二次调用直接复用第一次的 Promise。
   */
  function initStore() {
    if (_initPromise) return _initPromise
    const pending = doInitStore().catch((error) => {
      // 装载失败的信息走 dbError —— 界面上有提示条会显示它。
      // 这里**不向调用方抛**：调用点是 App.vue / Home.vue 的 onMounted，
      // 抛出去只会变成一个没人接的 unhandledrejection，用户什么也看不到。
      console.error('[启动] 数据装载失败：', error)
      // 清掉在途缓存，让后续调用能重试，而不是把一个失败的 Promise 永久钉住
      if (_initPromise === pending) _initPromise = null
    })
    _initPromise = pending
    return pending
  }

  /**
   * 迁移前的备份钩子（批次五 · 7c；落点在评审 0.4 换过）。
   *
   * 落点由 utils/migrationBackup.js 决定：**首选 IndexedDB**，写不进去才退回
   * localStorage。原先只写 localStorage 的一个键，而那个键的配额只有约 5MB ——
   * 留底是一整份库（几百名学生，照片还是 base64）根本装不下，于是
   * 「写留底失败 → 按契约③中止迁移」成了一条死路：用户永远升不了级。
   *
   * **写不成就抛**：没有退路就不动数据（契约③）。这份快照是原样的旧数据，
   * 出问题时可以取证、可以人工恢复。
   */
  async function snapshotBeforeMigration({ data, from, to, steps }) {
    await writeMigrationBackup({ data, from, to, steps })
  }

  /**
   * 迁移成功后**整体回写**。
   *
   * 为什么不是"标脏改过的那几个集合"：迁移改的是**形状**，可能落在任何一个
   * 集合上，而调用方拿不到"改了哪些"的答案（升级函数是黑盒）。所以直接往
   * 唯一的写入漏斗里塞进全部键再冲刷一次 —— 走的仍是平时那条路
   * （合并 → 未知键会被点名 → 两级都写失败会抛）。
   *
   * 不逐键调 markDirty：它在 SAVE_SYNC_PARTS 上会**立刻**冲刷，
   * 那就把"一次整体写入"拆成了几十次单字段写入。
   *
   * @param {object} migratedRoot 迁移函数给出的**整份**数据（r.data）。
   *   必须把它当合并底稿，而不是让 saveToStorage 去读库里的旧 blob：
   *   升级函数**删掉**的根级键（v1 的 `compAwards`）不属于任何一个 part，
   *   只靠"把 parts 合并进旧 blob"永远删不掉 —— 结果是库里同时躺着
   *   `compAwards` 和 `comp_awards` 两份，一份是没迁完的残影。
   *   迁移给出的是完整数据，用它当底稿才是"迁移结果即库内容"。
   *   （探针先发现的：只改底稿挑选方式时，旧的驼峰键就留在库里了。）
   */
  function persistMigratedData(migratedRoot) {
    for (const key of Object.keys(getSnapshot())) pendingParts.add(canonicalPart(key))
    dataRevision.value++
    return flushNow({ base: migratedRoot })
  }

  async function doInitStore() {
    loading.value = true
    try {
      let data = await loadFromStorage()
      let migrated = false
      if (data) {
        // 数据结构迁移：**在读出来之后、赋给 store 之前**跑，这里是唯一一处
        // 同时拿得到"磁盘上那份原样数据"和"还没有被界面碰过的 store"的位置。
        // 失败时不抛（抛出去只是没人接的 unhandledrejection），把原因交给界面。
        const r = await migrateLoadedData(data, { backup: snapshotBeforeMigration })
        // `data` 只对迁移流程本身有用，不进响应式状态（见 migrationResult 的说明）
        const result = { ...r }
        delete result.data
        migrationResult.value = { ...result, at: Date.now() }
        if (r.ok) {
          data = r.data
          migrated = r.changed
        }
        // 失败时 r.data 为 null，含义是"用你手里那份"，不是"数据没了"：
        // 迁移全程在副本上做，磁盘与内存里的原数据都完好 —— 所以 `data` 保持不动。
      } else {
        // 全新安装：没有数据就没有"旧结构"可言。清掉上一次的结果，
        // 免得"还没建库"时设置页显示的是上一次启动的结论。
        migrationResult.value = null
      }

      // 留底概况先读进模块缓存（**异步**，但设置页用同步 getter 取它）：
      // 不先读的话，设置页那张卡会因为「还不知道有没有留底」而晚一拍才出现。
      // 读失败不影响启动 —— 设置页自己还会再读一次。
      try { await primeMigrationBackup() } catch (_) { /* 缓存读不到就交给设置页 */ }
      if (data) {
        students.value = data.students || []
        attendance.value = data.attendance || []
        dorm.value = data.dorm || []
        leave.value = data.leave || []
        pcontact.value = data.pcontact || []
        stay.value = data.stay || []
        discipline.value = data.discipline || []
        warnhelp.value = data.warnhelp || []
        courses.value = data.courses || []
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
        feedSources.value = data.feedSources || []
        feedItems.value = data.feedItems || []
        settings.value = data.settings || {}
        custom.value = data.custom || {}
        seatPlan.value = data.seatPlan || { rows: 3, cols: 4, assignments: [] }
        // 装载时顺手裁一次（批次四 · 4A）：保留天数可能已经变小，
        // 或者这份库是几个月前导进来的。只裁内存里的这份 —— 真正的落盘
        // 要等下一次 markDirty('logs')，免得每次启动都写一次磁盘。
        logs.value = pruneLogs(data.logs || [], {
          retentionDays: (data.settings || {}).logsRetentionDays
        })
        conversations.value = data.conversations || []
        drafts.value = data.drafts || []
        workSummaries.value = data.workSummaries || []
      }
      students.value = sortStudentsByNo(students.value)
      alumni.value = sortStudentsByNo(alumni.value)
      dbReady.value = true
      // 迁移结果必须当场落盘：版本号跟着 settings 一起写下去，下次启动才不会再跑一遍。
      // 写失败由 saveError 那条通道如实报出来（"数据未能保存"），这里不吞也不重复报。
      if (migrated) await persistMigratedData(data).catch(() => {})
    } catch (error) {
      dbError.value = error.message || String(error)
      // 抛给 initStore 的 catch 去处理（清缓存、允许重试）
      throw error
    } finally {
      loading.value = false
    }
  }

  /**
   * 立即保存（用于 beforeunload / visibilitychange）
   * @returns {Promise<void>}
   */
  function saveNow() {
    // F1：关窗前这次强制把降级副本也落一份 —— 平时副本 60s 才同步一次，
    // 不强制的话"关掉再打开"窗口里改的东西在副本里可能还停在 59 秒前。
    return flushNow({ forceLs: true })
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
      courses: toRaw(courses.value),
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
      feedSources: toRaw(feedSources.value),
      feedItems: toRaw(feedItems.value),
      settings: toRaw(settings.value),
      custom: toRaw(custom.value),
      seatPlan: toRaw(seatPlan.value),
      logs: toRaw(logs.value),
      conversations: toRaw(conversations.value),
      drafts: toRaw(drafts.value),
      workSummaries: toRaw(workSummaries.value)
    }
  }

  /**
   * 从快照恢复（用于导入备份）
   * @returns {Promise<void>} 落盘完成才 resolve —— 导入必须等它，否则重启后数据丢失
   */
  function restoreFromSnapshot(snapshot) {
    const data = snapshot || {}
    // 照片不在 store 里，而在独立桶 wb:photos（见 utils/photoStore.js）。
    // **先落桶、再动主数据**：写不进去（配额满）就在这里抛，导入整体中止 ——
    // 不会出现「数据都导进来了、照片没进来」这种半截状态。
    // 备份里一张照片都没有时 importPhotoBucket 会跳过，本机现有照片不动。
    if (data.photos) {
      const pr = importPhotoBucket(data.photos)
      if (pr && pr.ok === false) {
        throw new Error('导入失败：学生照片写入本机失败（' + (pr.error || '未知原因') + '）')
      }
    }
    // 基础校验：确保数组字段确实是数组
    const ensureArray = (v) => Array.isArray(v) ? v : []
    const ensureObj = (v) => (v && typeof v === 'object' && !Array.isArray(v)) ? v : {}
    // 学生档案必须过一遍 normalizeStudent：旧备份（以及别处手写的 JSON）里
    // 字段名是 student_no / class_name / home_addr 这类下划线写法，
    // 直接入库不崩，但学生档案页会显示空白、按学号匹配会指向空值 —— 属于
    // "看起来导入成功了，实际一半字段是瞎的"。normalizeStudent 认两套写法，
    // 且对未知字段有 customFields 兜底，不会丢东西。
    //
    // 为什么只过 students、不顺手过 talks/tasks/attendance：
    // 那三个 normalize 函数**没有兜底分支**，只保留自己认识的键，
    // 拿它们刷一遍备份等于把用户的自定义字段静默删掉。而 alumni 里的记录
    // 虽然也是学生形状，却额外带着 graduateBatch / graduatedAt 两个顶层键，
    // 过一遍会被收进 customFields，往届毕业生页就读不到了。
    students.value = sortStudentsByNo(ensureArray(data.students).map(normalizeStudent))
    attendance.value = ensureArray(data.attendance)
    dorm.value = ensureArray(data.dorm)
    leave.value = ensureArray(data.leave)
    pcontact.value = ensureArray(data.pcontact)
    stay.value = ensureArray(data.stay)
    discipline.value = ensureArray(data.discipline)
    warnhelp.value = ensureArray(data.warnhelp)
    courses.value = ensureArray(data.courses)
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
    alumni.value = sortStudentsByNo(ensureArray(data.alumni))
    policy.value = ensureArray(data.policy)
    feedSources.value = ensureArray(data.feedSources)
    feedItems.value = ensureArray(data.feedItems)
    settings.value = ensureObj(data.settings)
    custom.value = ensureObj(data.custom)
    seatPlan.value = (data.seatPlan && typeof data.seatPlan === 'object') ? data.seatPlan : { rows: 3, cols: 4, assignments: [] }
    logs.value = ensureArray(data.logs)
    conversations.value = ensureArray(data.conversations)
    drafts.value = ensureArray(data.drafts)
    workSummaries.value = ensureArray(data.workSummaries)
    // 全量标记脏并立即写入
    const allParts = [
      'students', 'attendance', 'dorm', 'leave', 'pcontact', 'stay', 'discipline',
      'warnhelp', 'courses', 'scores', 'zongce', 'timetable', 'finance', 'honor', 'comp', 'comp_awards', 'comp_works',
      'party', 'org', 'focus', 'psych', 'meeting', 'safety', 'tasks', 'talks', 'node',
      'graduate', 'alumni', 'policy', 'feedSources', 'feedItems', 'settings', 'custom', 'seatPlan', 'logs', 'conversations', 'drafts', 'workSummaries'
    ]
    // 这里**不走 markDirty**：那会给上面每一个 part 各排一个 flush 定时器、各写一次库。
    // 代价是绕开了 markDirty 里那次 dataRevision++，所以要在这里补一次 ——
    // 导入备份是"所有数据都换了"，恰恰是最该触发通知重扫的一次改动。
    // 漏掉它，导入之后预警/待办通知要等到下一次任意写操作才刷新。
    allParts.forEach(p => pendingParts.add(p))
    dataRevision.value++
    // strict：导入必须等到真的落盘。写不进去就抛，让上层如实报"导入失败"，
    // 而不是以前那样报"导入成功"却在重启后清空。
    return flushNow({ strict: true })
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
    // 0. 作废所有在途写入
    //
    // 这一步才是"删不掉数据"的真正关键。只清 pendingParts 与 flushTimer
    // 不够 —— 它们拦得住**还没开始**的写入，拦不住一个已经跑进
    // `saveToStorage`、正卡在 `await idbLoad()` 里的写入。那一个随后会
    // `idbSave`（把刚删掉的库重新建出来）并 `localStorage.setItem`，
    // 于是恢复出厂 + reload 之后，学生数据又回来了。
    _generation++

    // 1. 取消挂起的写入
    pendingParts.clear()
    clearTimeout(flushTimer)
    clearTimeout(studentFlushTimer)
    flushTimer = null
    studentFlushTimer = null
    _saveLock = Promise.resolve()
    // "已知最新的那份"随两级存储一起没了。不清零的话，恢复出厂后的第一次保存
    // 会以为主库落后、去解析那份刚被清掉的副本。
    _newestKnownAt = 0
    _shadowData = null
    _shadowReady = false
    _lastLsWriteAt = 0

    // 2. 关闭常开连接
    if (_idbInstance) {
      try { _idbInstance.close() } catch (_) { /* 连接已失效，忽略 */ }
    }
    _idbInstance = null
    _idbOpening = null

    // 3. 删除正确的库
    // `/** @type {Promise<void>} */` 不是装饰：不给的话 TS 从 `new Promise` 推出来的是
    // `Promise<unknown>`，于是 `resolve()`（不带值）被判成「少一个参数」。
    // 这里全是「做完就算」的场景，标清楚比每处 resolve 塞一个 undefined 干净。
    await /** @type {Promise<void>} */ (new Promise((resolve) => {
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
    }))

    // 4. 清除降级副本
    try {
      if (clearAll) localStorage.clear()
      else localStorage.removeItem(STORAGE_KEY)
    } catch (_) { /* 隐私模式等场景下不可写，忽略 */ }
  }

  /**
   * 集合名 → 该集合的 ref（撤销删除时要把记录放回原处）。
   *
   * 单独列一张表而不是从 `getSnapshot()` 推：快照给的是**值**不是 ref，
   * 改不回去。所以这里必须手写一遍 —— 而手写的清单迟早会漏掉新集合
   * （本项目已经栽过一次：`allParts` 漏了 `comp_works`，恢复备份后静默回退）。
   * 防漏的办法是 `tests/restoreDeleted.test.js` 里那条断言：
   * 快照里凡是数组的集合，这张表里都必须有。加了新集合忘了补这里，测试就红。
   */
  const DATA_REFS = {
    students, attendance, dorm, leave, pcontact, stay, discipline, warnhelp,
    courses, scores, zongce, timetable, finance, honor, comp,
    comp_awards: compAwards, comp_works: compWorks,
    party, org, focus, psych, meeting, safety, tasks, talks, node,
    graduate, alumni, policy, feedSources, feedItems, custom,
    // 下面四个不是"业务集合"，但仍然出现在快照里、也确实有删除入口
    // （历史总结在首页面板里能删）。列进来是为了让"快照里凡是数组的都在
    // 这张表里"这条不变量成立 —— 有了这条不变量，测试才敢写成
    // "遍历快照"而不是一份手抄的例外名单。
    logs, conversations, drafts, workSummaries
  }

  /**
   * 撤销一次删除（B9）：把日志里存着的那条记录原样放回去。
   *
   * 之前删就是真删：`confirmDelete` 从数组里 splice 掉就没了，日志里只留
   * 一句"删了张伟的处分"—— 没有任何地方能把它拿回来。误删一条录了一学期的
   * 记录，只能靠备份，而备份是"最近一次"，中间的手动改动跟着一起回退。
   *
   * 现在删除时会把记录快照随日志一起存下来（见 useCrud 的 undoDelete），
   * 这里负责放回去：**优先插回原来的位置**（列表顺序对用户是有意义的），
   * 位置越界（中间又删了别的）就追加到末尾。
   *
   * 恢复本身也记一条日志，动作词是「恢复」—— 不然"删了又撤销"在日志里
   * 看不出发生过什么。
   *
   * @param {string} logId 那条删除日志的 id
   * @returns {{ok:boolean, reason?:string}}
   */
  function restoreDeleted(logId) {
    const log = logs.value.find(l => l && l.id === logId)
    const u = log && log.undoDelete
    if (!u || !u.collection || !u.record) {
      return { ok: false, reason: '这条日志里没有可恢复的记录' }
    }
    const target = DATA_REFS[canonicalPart(u.collection)]
    if (!target || !Array.isArray(target.value)) {
      return { ok: false, reason: `找不到数据集合 ${u.collection}，无法恢复` }
    }
    // 同 id 已在列表里 → 多半已经恢复过一次，别放两份进去
    if (u.record.id && target.value.some(r => r && r.id === u.record.id)) {
      return { ok: false, reason: '这条记录已经在列表里了' }
    }
    const at = Number.isInteger(u.index)
      ? Math.min(Math.max(u.index, 0), target.value.length)
      : target.value.length
    target.value.splice(at, 0, u.record)
    markDirty(canonicalPart(u.collection))
    // 在这条删除日志上盖个戳：日志页据此把「撤销删除」换成「已撤销」。
    // 不盖的话按钮会一直在，再点一次只会得到一句"这条记录已经在列表里了" ——
    // 明明成功了却看起来像没成功。
    log.restoredAt = new Date().toISOString()
    markDirty('logs')
    addLog({
      module: log.module,
      action: '恢复',
      target: log.target,
      detail: `恢复 ${log.module || ''} · ${log.target || ''}`.trim(),
      source: 'manual'
    })
    return { ok: true }
  }

  /**
   * 撤销一次导入（D2）：把这次导入新增的删掉、被覆盖的还原成导入前的样子。
   *
   * 与 `restoreDeleted` 是两件事：那条是"放回一条被删的记录"，这条是"整体回退
   * 一次批量写入"。导错文件（表头串了列、选错学期的名单）以前无路可退 ——
   * 备份是"最近一次"，中间的手动改动会跟着一起退。现在导入时把台账
   * （`undoImport`，见 studentImport.js）随日志一起存下来，这里照它回退。
   *
   * 真正的回退逻辑在 `undoImportMerge`（纯函数、有单测）；这里只负责
   * 找到日志、拿到集合、落盘、记一笔「恢复」。导入页上那个"撤销这次导入"
   * 的按钮走的是**同一个** `undoImportMerge`，不是一个入口一套逻辑。
   *
   * @param {string} logId 那次「导入」日志的 id
   * @returns {{ok:boolean, reason?:string, removed?:number, restored?:number, customFieldsRemoved?:number, customFieldsKept?:number, collections?:string[]}}
   */
  function restoreImport(logId) {
    const log = logs.value.find(l => l && l.id === logId)
    const u = log && log.undoImport
    // 「批量修改」留的也是这个形状的台账（见 utils/batchUpdate.js），只是
    // 没有新增、只还原被覆盖的字段。文案要跟着它对上，别把一次批量改动
    // 说成"导入" —— 用户没导入过任何东西。
    const isBatch = !!(u && (u.kind === 'batch' || u.kind === 'multi'))
    const jobs = u && u.journals && typeof u.journals === 'object'
      ? Object.entries(u.journals).map(([collection, journal]) => ({ collection, journal }))
      : (u?.collection ? [{ collection: u.collection, journal: u.journal }] : [])
    if (!jobs.length) {
      return { ok: false, reason: '这条日志里没有可回退的导入台账' }
    }
    // 先确认所有集合都在，再开始回退。多集合操作不能出现“前两个退完了、
    // 第三个才发现集合不存在”的半截状态。
    const prepared = []
    for (const job of jobs) {
      const part = canonicalPart(job.collection)
      const target = DATA_REFS[part]
      if (!target || !Array.isArray(target.value)) {
        return { ok: false, reason: `找不到数据集合 ${job.collection}，无法回退` }
      }
      prepared.push({ ...job, part, target })
    }

    let removed = 0
    let restored = 0
    let missing = 0
    const collections = []
    for (const job of prepared) {
      const r = undoImportMerge(job.target.value, job.journal)
      removed += r.removed
      restored += r.restored
      missing += r.missing
      if (r.removed || r.restored) {
        collections.push(job.collection)
        markDirty(job.part)
      }
    }
    if (!removed && !restored) {
      return {
        ok: false,
        reason: missing
          ? (isBatch ? '这批记录已经不在了（可能已被删除或改动过）' : '这次导入的记录已经不在了（可能已被删除或改动过）')
          : '没有可回退的内容'
      }
    }
    let customFieldsRemoved = 0
    let customFieldsKept = 0
    const studentJob = jobs.find(j => j.collection === 'students')
    if (studentJob && Array.isArray(studentJob.journal?.customFieldsCreated)) {
      const fields = removeUnusedCustomFields(settings.value, students.value, studentJob.journal.customFieldsCreated)
      customFieldsRemoved = fields.removed.length
      customFieldsKept = fields.kept.length
      if (customFieldsRemoved) {
        settings.value = fields.settings
        markDirty('settings')
      }
    }
    // 同 restoreDeleted：盖戳 → 日志页把按钮换成「已撤销」，不然再点一次只会
    // 得到一句"已经不在了"，明明成功了却看起来像没成功。
    log.restoredAt = new Date().toISOString()
    markDirty('logs')
    addLog({
      module: log.module,
      action: '恢复',
      detail: u.kind === 'multi'
        ? `撤销${u.label || '跨集合操作'}：删掉新增 ${removed} 条、还原 ${restored} 条` +
          (missing ? `，另有 ${missing} 条已找不到` : '')
        : isBatch
          ? `撤销批量修改：${restored} 条已还原成改前的样子` +
            (missing ? `，另有 ${missing} 条已找不到` : '')
          : `撤销导入：删掉新增 ${removed} 条、还原 ${restored} 条` +
            (missing ? `，另有 ${missing} 条已找不到` : ''),
      source: 'manual'
    })
    return {
      ok: true,
      removed,
      restored,
      customFieldsRemoved,
      customFieldsKept,
      collections
    }
  }

  /**
   * 添加操作日志。
   *
   * 批次四 · 4A 起：`actor` 缺省时补上当前用户（设置页那个姓名），并按
   * 保留天数裁一边。裁剪放在**写入这一处**，是因为它是唯一保证会经过的地方 ——
   * 分散到"读的时候裁一次、导出的时候再裁一次"，迟早有一条路忘了裁。
   */
  function addLog(entry, options = {}) {
    const log = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      timestamp: new Date().toISOString(),
      actor: settings.value?.userName || settings.value?.counselor || '本机用户',
      ...entry
    }
    logs.value.unshift(log)
    logs.value = pruneLogs(logs.value, {
      retentionDays: settings.value?.logsRetentionDays
    })
    if (!options.silent) {
      markDirty('logs')
    }
    // 返回这条日志：调用方拿到 id 才能把"撤销这次导入"这类台账再挂回来
    return log
  }

  return {
    // 数据
    students, attendance, dorm, leave, pcontact, stay, discipline,
    warnhelp, courses, scores, zongce, timetable, finance, honor, comp, compAwards, compWorks,
    party, org, focus, psych, meeting, safety,
    tasks, talks, node,
    graduate, alumni, policy, feedSources, feedItems,
    settings, custom, seatPlan, logs, conversations, drafts, workSummaries,
    // 别名
    comp_awards: compAwards,
    comp_works: compWorks,
    // 状态
    dbReady, dbError, saveError, storageDegraded, migrationError, migrationResult, loading,
    dataRevision,
    profileRequest,
    profileSection,
    globalProfileId,
    classFocus,
    // 派生
    classList,
    studentNames,
    // 方法
    markDirty, flushNow, saveNow, initStore,
    getSnapshot, restoreFromSnapshot, addLog, restoreDeleted, restoreImport, destroyStorage,

    /**
     * 学生姓名统一标识：姓名 · 班级 · 性别（查不到学生时只显示原名）
     */
    studentLabel(name) {
      if (!name) return ''
      const s = enrolledNameIndex.value.get(name)
      if (!s) return name
      return [s.name, s.class, s.gender].filter(Boolean).join(' · ')
    },
    /**
     * 按姓名查学生档案（找不到返回 null）
     *
     * 走索引后是 O(1)。查询语义没变：在读生优先，其次往届。
     */
    studentByName(name) {
      if (!name) return null
      return studentNameIndex.value.get(name) || null
    },
    /**
     * 姓名 → 班级 / 性别（查不到、或没填，一律返回空串）。
     *
     * 这两个原来在 17 个 / 4 个页面里各自抄了一份逐字相同的本地函数
     * （`store.studentByName(name)?.class || ''`），走的是上边同一个索引。
     * 收进 store 后语义只有一个来源，调用方也少一层 `?.`。
     */
    classOf(name) {
      if (!name) return ''
      return studentNameIndex.value.get(name)?.class || ''
    },
    genderOf(name) {
      if (!name) return ''
      return studentNameIndex.value.get(name)?.gender || ''
    },
    /**
     * 跨页面打开学生档案：其他模块点击学生姓名时调用，
     * 学生档案页 watch 到 profileRequest 后自动打开对应档案抽屉。
     */
    requestProfile(studentId) {
      profileRequest.value = { id: studentId, at: Date.now() }
    },
    /**
     * 跨页请求「看这个班的学生」（首页「我的班级」卡片）。
     *
     * 发完信号自己 push('/students') 是调用方的事 —— store 不认识路由。
     * `at` 不是给消费方用的，是让**同一个班连点两次**也能触发 watch
     * （对象换了引用），否则第二次点等于没反应。
     */
    requestClassFocus(className) {
      classFocus.value = className ? { className, at: Date.now() } : null
    },
    /**
     * 全局档案请求：由 App.vue 顶层 watch 消费并打开全局全息档案抽屉。
     * 比 requestProfile 更稳——不依赖目标页组件是否已挂载/缓存的时序。
     *
     * @param {string} studentId
     * @param {string} [section] 打开后直接定位到哪个栏目（批次一 1C）。
     *   走的是既有的 `profileSection` 通路（"动态行点进去跳到那个页签"用的就是它），
     *   这里不另立一个字段 —— 抽屉里两套"跳到某页签"的机制必然有一套先过时。
     *   抽屉**已经开着**时同样有效：抽屉那边 watch 了 profileSection 本身，见其注释。
     */
    openGlobalProfile(studentId, section) {
      if (section) profileSection.value = section
      globalProfileId.value = studentId
    },

    /**
     * 重跑一次数据结构迁移（批次五 · 7c）。
     *
     * 用于失败后的「重试」：把在途 Promise 清掉，让 initStore 从磁盘重新读一遍
     * 再迁一次。之所以敢重来，是因为失败的迁移**没有动过任何数据**（见
     * utils/dataMigration.js 的契约①）—— 重试不是"再来一次碰运气"，
     * 而是"条件变了（比如腾出了磁盘空间、插上了 U 盘）再走一遍同样的判定"。
     *
     * 注意它会重新装载整个 store：调用点（App.vue 的提示条）是在启动失败态下，
     * 此时界面上没有可丢失的编辑。
     */
    retryMigration() {
      _initPromise = null
      return initStore()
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
// 迁移前的原样快照的键（批次五 · 7c 写，批次六 · 8c 加了读的那一头）。
// 常量本身搬到了 utils/migrationBackup.js —— 设置页要读同一个键，
// 两处各写一个字符串的话，改了一处另一处只会静默地变成"本机没有留底"。
// 只保留**最近一次**：每次真迁移前覆盖，不堆积（历史上迁过几次已由版本号回答）。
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

/**
 * 往 IDB 里写一份。返回类型写出来，上下文类型才会带进 `new Promise` ——
 * 否则 `resolve()` 同样会被判成少一个参数（理由见上面清库那段）。
 * @param {any} data
 * @returns {Promise<void>}
 */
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
let _shadowData = null
/** 影子库是否可用：只有**本次装载**（loadFromStorage）或一次成功落盘后才为真。
 *  恢复出厂清掉；两份存储都读不出来时它保持假 —— 那时正确的做法仍是拒绝写入。 */
let _shadowReady = false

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
async function loadFromStorage() {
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
function saveToStorage(parts, { base = null, forceLs = false } = {}) {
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
    let data = base || (lsAt > idbAt ? fromLs : (fromIdb || {}))
    if (!base && data === fromLs) console.warn('[持久化] 主库落后于降级副本，合并底稿改用副本')

    // 合并变更的部分（直接从 store 读取最新值，不依赖快照）
    const store = useAppStore()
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
    const clean = {}
    const unknown = []
    for (const part of parts) {
      if (!Object.prototype.hasOwnProperty.call(snapshot, part)) {
        // 集合名写错。以前这里会静默写入 undefined，改动看起来"保存成功"，
        // 实际什么都没存进去，且要到重启后才发现。这里明确报出来。
        unknown.push(part)
        continue
      }
      try {
        clean[part] = JSON.parse(JSON.stringify(snapshot[part]))
      } catch (_) {
        clean[part] = snapshot[part]
      }
      data[part] = clean[part]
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
      await idbSave(data)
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
export function _testResetPersistenceState() {
  _shadowData = null
  _shadowReady = false
  _lastLsWriteAt = 0
  _newestKnownAt = 0
}
