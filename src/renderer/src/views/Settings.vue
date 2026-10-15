/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="settings-view">
    <div class="page-header">
      <h2 class="page-title">⚙️ 设置</h2>
      <!-- 副标题不再罗列栏目名（导航条就在下面、四栏一目了然）：
           罗列一半会让人问"那另一半呢"。这里说的是这一页**管什么**。 -->
      <p class="page-sub">你是谁、用哪个模型、数据放在哪儿、现在是什么档位</p>
    </div>

    <!-- 设置搜索（2.3.4）：输入关键词 → 列出命中的设置卡 → 点击自动切栏并滚动高亮 -->
    <div class="settings-search">
      <el-input
        v-model="settingsQuery"
        clearable
        placeholder="搜索设置项，如：备份、模型、邮箱、自动更新…"
        aria-label="搜索设置项"
        class="settings-search__input"
      >
        <template #prefix><el-icon><Search /></el-icon></template>
      </el-input>
      <div v-if="settingsQuery.trim()" class="settings-search__results">
        <button
          v-for="s in filteredSections"
          :key="s.key"
          type="button"
          class="settings-search__item"
          @click="goSection(s)"
        >
          <span class="settings-search__item-title">{{ s.title }}</span>
          <span class="settings-search__item-tab">{{ tabLabel(s.tab) }}</span>
        </button>
        <div v-if="!filteredSections.length" class="settings-search__empty">没有匹配的设置项</div>
      </div>
    </div>

    <div class="settings-stack">
      <!-- 上部导航栏（批次六立、批次九并成 4 栏）：把原来的两个页签（常用设置 / 系统管理）
           改成按类分栏。批次六分了 7 栏，结果是"一个控件也占一整栏"——
           显示（一个三选一）、网络（一个开关）各占一页九成留白，
           而「数据与备份」一栏塞了四块内容。批次九按"用户想干什么"并成 4 栏。
           用 el-radio-group + el-radio-button 拉成等宽分段控件 —— 与下面
           「显示模式」那个分段控件是同一个范式，比另造一套页签样式更贴本页。
           每栏一个 <section v-show>：切换不重建 DOM（表单里填了一半的东西不会丢）。 -->
      <nav class="settings-nav" aria-label="设置分类">
        <el-radio-group v-model="activeSettingsTab" class="settings-nav__group">
          <el-radio-button v-for="t in SETTINGS_TABS" :key="t.key" :value="t.key">
            <span class="settings-nav__ico">{{ t.icon }}</span>{{ t.label }}
          </el-radio-button>
        </el-radio-group>
      </nav>

      <!-- ── 1 基本信息（批次九：原「个人信息」+「班级与学期」+「显示」）── -->
      <section v-show="activeSettingsTab === 'profile'" class="settings-pane">
      <!-- 身份信息：摘要条常驻，编辑表单折叠展开 -->
        <el-card id="sec-profile" shadow="never" class="settings-card profile-card">
          <div class="profile-brief profile-brief--clickable" role="button" tabindex="0" v-activate @click="toggleProfileForm" @keydown.enter="toggleProfileForm">
            <div class="profile-brief__avatar">{{ briefInitial }}</div>
            <div class="profile-brief__info">
              <div class="profile-brief__name">{{ settingsForm.userName || '未设置姓名' }}</div>
              <div class="profile-brief__meta">
                {{ [settingsForm.school, settingsForm.department].filter(Boolean).join(' · ') || '学校 · 学院' }}
              </div>
              <div class="profile-brief__scope">
                管理：{{ gradeText || '—' }} {{ classesText || '—' }}
              </div>
            </div>
            <span class="profile-brief__edit">{{ profileFormOpen.includes('form') ? '收起 ▴' : '编辑 ▸' }}</span>
          </div>
          <el-collapse v-model="profileFormOpen" class="profile-collapse">
            <el-collapse-item name="form">
              <el-form label-width="76px" size="default" class="settings-form">
                <el-form-item label="学校">
                  <el-input v-model="settingsForm.school" placeholder="学校名称" />
                </el-form-item>
                <el-form-item label="学院">
                  <el-select v-model="settingsForm.department" filterable clearable placeholder="选择学院" style="width: 100%">
                    <el-option v-for="d in SCHOOL_DEPARTMENTS" :key="d" :label="d" :value="d" />
                  </el-select>
                </el-form-item>
                <el-form-item label="姓名">
                  <el-input v-model="settingsForm.userName" placeholder="您的姓名" />
                </el-form-item>
                <el-form-item label="性别">
                  <el-radio-group v-model="settingsForm.userGender">
                    <el-radio value="男">男</el-radio>
                    <el-radio value="女">女</el-radio>
                  </el-radio-group>
                  <span class="form-readonly" style="margin-left: 12px; font-size: 12px; color: var(--text-3)">
                    决定对话里你的动画头像
                  </span>
                </el-form-item>
                <el-form-item label="管理年级">
                  <el-select v-model="settingsForm.grade" multiple filterable allow-create default-first-option placeholder="选择管理年级（可多选）" style="width: 100%">
                    <el-option v-for="g in GRADES" :key="g" :label="g" :value="g" />
                  </el-select>
                </el-form-item>
                <el-form-item label="管理班级">
                  <!-- 这里原先是一个多选下拉（选项来自 store.classList，即"学生表里
                       出现过的班名"）—— 那个下拉**只能选已经存在的班**，新建的班
                       根本选不出来，allow-create 存进去之后也没有任何地方能改它。
                       改成只读一行 + 指向下面的「班级清单」：新建、改名、登记班主任
                       都归那一张卡管，一处编辑。 -->
                  <span class="form-readonly">
                    {{ classesText || '还没有登记班级' }}
                    <el-button link type="primary" size="small" @click="focusClassCard">去班级清单 ▸</el-button>
                  </span>
                </el-form-item>
                <el-form-item>
                  <span class="form-autosave">改动自动保存，无需点按钮</span>
                </el-form-item>
              </el-form>
            </el-collapse-item>
          </el-collapse>
        </el-card>
        <!-- ── 班级清单与班级档案（批次 1）──
             批次九：原「班级与学期」栏并进「基本信息」——
             这几张卡合起来才是"改自己的名字、认领自己的班"，分成两栏要点两次。 -->
        <el-card id="sec-class" ref="classCardEl" shadow="never" class="settings-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">🏫 班级清单</span>
              <span class="card-badge">{{ classRows.length }} 个班</span>
            </div>
          </template>

          <!-- 批次九：三行压成一句。原先那三行里，「未登记」「认领」这两个词
               在下面那份班级清单的按钮上本来就会写，卡面先说一遍等于让人先学一遍术语。 -->
          <p class="card-hint">
            这里登记的班级会出现在首页和全站的班级筛选里；从学生名单带进来的班名会自动出现在这里。
          </p>

          <div class="class-rows">
            <div v-for="c in classRows" :key="c.className" class="class-row">
              <div class="class-row__main">
                <span class="class-row__name">{{ c.className }}</span>
                <span v-if="!c.registered" class="class-row__tag">未登记</span>
                <span v-if="c.headTeacher" class="class-row__meta">班主任 {{ c.headTeacher }}</span>
              </div>
              <span class="class-row__count">{{ c.total }} 人</span>
              <div class="class-row__ops">
                <el-button link type="primary" size="small" @click="openClassInfo(c)">
                  {{ c.registered ? '档案' : '登记' }}
                </el-button>
                <el-button
                  v-if="c.registered"
                  link
                  type="info"
                  size="small"
                  @click="unregisterClass(c.className)"
                >取消登记</el-button>
              </div>
            </div>
            <div v-if="!classRows.length" class="class-rows__empty">
              还没有班级。在下面输入班名添加，或者直接导入学生名单。
            </div>
          </div>

          <div class="class-add">
            <el-input
              v-model="newClassName"
              placeholder="班名，如 2024级计算机1班"
              maxlength="40"
              class="class-add__input"
              @keyup.enter="addClass"
            />
            <el-button type="primary" @click="addClass">
              <el-icon><Plus /></el-icon> 添加班级
            </el-button>
          </div>

          <!-- 班级档案：班主任 / 备注 / 标签。成员**不在**这里维护 ——
               班级成员永远从学生实时算（见 utils/classList.js 顶部），
               落一份到档案里就会出现两份真相。 -->
          <el-dialog v-model="classInfoOpen" :title="classInfoForm.className + ' · 班级档案'" width="440px">
            <el-form label-width="70px" size="default" class="settings-form">
              <el-form-item label="班主任">
                <el-input v-model="classInfoForm.headTeacher" placeholder="班主任姓名（可留空）" />
              </el-form-item>
              <el-form-item label="标签">
                <el-select
                  v-model="classInfoForm.tags"
                  multiple
                  filterable
                  allow-create
                  default-first-option
                  placeholder="如：重点班 / 校企合作"
                  style="width: 100%"
                >
                  <el-option v-for="t in classTagOptions" :key="t" :label="t" :value="t" />
                </el-select>
              </el-form-item>
              <el-form-item label="备注">
                <el-input v-model="classInfoForm.notes" type="textarea" :rows="3" placeholder="班级情况、需要长期盯的事（可留空）" />
              </el-form-item>
            </el-form>
            <template #footer>
              <el-button @click="classInfoOpen = false">取消</el-button>
              <el-button type="primary" @click="saveClassInfo">保存</el-button>
            </template>
          </el-dialog>
        </el-card>

        <!-- 学期与摸排 -->
        <el-card id="sec-semester" shadow="never" class="settings-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">🗓 学期与摸排</span>
              <span class="card-badge">时间锚点</span>
            </div>
          </template>
          <el-form label-width="76px" size="default" class="settings-form">
            <el-form-item label="当前学期">
              <el-select v-model="settingsForm.semesterLabel" placeholder="选择学年学期" style="width: 100%">
                <el-option v-for="opt in semesterOptions" :key="opt" :label="opt" :value="opt" />
              </el-select>
            </el-form-item>
            <el-form-item label="开学日期">
              <el-date-picker
                v-model="settingsForm.semesterStart"
                type="date"
                value-format="YYYY-MM-DD"
                placeholder="本学期开学日期（用于计算课表周次）"
                style="width: 100%"
              />
            </el-form-item>
            <el-form-item label="多久做一次心理摸排">
              <el-radio-group v-model="settingsForm.psychPeriod" class="psych-options">
                <el-radio-button value="month">📅 按月摸排</el-radio-button>
                <el-radio-button value="week">📆 按周摸排</el-radio-button>
              </el-radio-group>
              <div class="form-tip" style="width: 100%">设置后心理摸排默认按该周期组织，每个周期全员摸排一次</div>
            </el-form-item>
          </el-form>
          <!-- B2（2.3.4）：学期卡那个手动保存按钮已删 —— watch(settingsForm) 对含学期
               三项在内的全部字段做 500ms 即改即存（与基本信息卡同一套），
               按钮只剩重复确认这一个作用。 -->
          <p class="form-tip" style="width:100%">改动自动保存，无需手动操作</p>
        </el-card>
        <!-- ── 显示（批次九：原独立一栏，并进「基本信息」）──
             它只有一个三选一，占一整栏九成是留白。 -->
        <!--
          🚨 预警规则卡在批次六**整卡撤掉**（原模板 :190-240、逻辑 :1160-1231）。
          它不是"太啰嗦"，是**那些开关根本不生效**：
            · 写入的 `settings.alertRules.disabled` 全项目没有一个读者
              —— scanAlerts 只认规则定义里的 `rule.enabled`（utils/alertRules.js）；
            · 阈值改完看着"即时生效"，可那 5 个键的默认值本来就写在各 condition
              里（`?? 2.0 / 7 / 14 / 3 / 80`，riskRadar 里同理），页面上那份是
              第二次抄写。一个改不动的开关比一句啰嗦的话更伤信任。
          老用户库里已存的 `settings.alertRules` 仍然被读取（阈值照旧生效），
          这里只是不再提供"改"的界面：不迁移、不清理、不写 SCHEMA_VERSION。
        -->
        <!-- 显示模式 -->
        <el-card id="sec-display" shadow="never" class="settings-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">🌗 显示模式</span>
            </div>
          </template>
          <el-radio-group v-model="themePref" @change="handlePrefChange" class="theme-options">
            <el-radio-button value="light">
              <div class="theme-opt"><span class="theme-opt__icon">🌞</span><span>浅色</span></div>
            </el-radio-button>
            <el-radio-button value="dark">
              <div class="theme-opt"><span class="theme-opt__icon">🌙</span><span>深色</span></div>
            </el-radio-button>
            <el-radio-button value="system">
              <div class="theme-opt"><span class="theme-opt__icon">🖥️</span><span>跟随系统</span></div>
            </el-radio-button>
          </el-radio-group>
          <div class="pref-row">
            <span class="pref-row__label">
              开机动画（仅首次安装播放）
              <el-tooltip content="开机过场只在**首次安装第一次打开**时播一次，之后冷启动与托盘还原都不再重播（J1）。这个开关只决定要不要那一次。它与顶栏右上角的太阳/月亮图标不是同一份设置（那个改的是深浅色主题）。" placement="top">
                <el-icon class="pref-info"><InfoFilled /></el-icon>
              </el-tooltip>
            </span>
            <el-switch v-model="startupAnim" @change="onStartupAnimChange" />
          </div>
          <!--
            演示模式（第 6 期）：录屏演示时点一下「导出」就会把学生姓名带出去 ——
            这个开关管的是**凡是离开界面的东西**都走同一份脱敏（见 utils/demoMask.js）。
          -->
          <div class="pref-row">
            <span class="pref-row__label">
              演示模式（导出的档案打码）
              <el-tooltip content="打开后，导出的档案（Markdown / JSON）里的姓名、学号、电话、身份证、住址会打码，文件末尾附一句说明；界面上的数据不受影响。录屏演示时用，讲完记得关掉。" placement="top">
                <el-icon class="pref-info"><InfoFilled /></el-icon>
              </el-tooltip>
            </span>
            <el-switch v-model="demoMode" />
          </div>
          <!--
            AI 思考（阶段 3 · 复杂问题 Agent 优先）：规则层答得出、但问题被判为"复杂"
            （跨域 / 比较 / 趋势 / 多条件）时，先让本地模型分多步真查一遍。
            **默认开**；关掉即完全回到"规则保底"的老行为，便于对比实测 ——
            门后还有档位（**增强档 4B / 强力档 8B 会自动尝试，轻量档 0.5B 不会**，
            见 agentRunner 的 TIER_STEPS）与引擎就绪两道门，模型没就绪时这条开关不起作用。
          -->
          <div class="pref-row">
            <span class="pref-row__label">
              AI 思考（复杂问题先让本地模型多想一遍）
              <el-tooltip content="一句话问了几件事、要对比、要看趋势时，先让本地模型分多步查一遍（推理过程显示在回答上方）；规则算出的答案始终是底线。轻量档（0.5B）不具备规划能力，装的是它时这条开关不起作用。" placement="top">
                <el-icon class="pref-info"><InfoFilled /></el-icon>
              </el-tooltip>
            </span>
            <el-switch v-model="agentFirst" />
          </div>
        </el-card>

        <!-- ── 界面锁（2.4）──
             这张卡是"跳过设锁就永远没法再开""设了没法改/没法关""忘了 PIN 无解"
             三件事的唯一出口（原先一件都没有，只剩 LockScreen 里那句
             「跳过后随时可在『设置 → 应用锁』里再开」的空承诺）。
             状态一律以主进程的 lock.json 为准（哈希只在那边算），这里只显示布尔。 -->
        <el-card id="sec-lock" shadow="never" class="settings-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">🔒 界面锁</span>
              <span class="card-badge">{{ lockState.pinSet ? '已开启' : '未开启' }}</span>
            </div>
          </template>

          <p class="form-readonly" style="display:block; line-height:1.7">
            启用后，启动 / 休眠唤醒 / 离开一段时间时会要求输 4~6 位 PIN —— 挡的是
            "顺手点开这台电脑的人"。它不加密数据（本机数据库文件仍可被 SQLite 工具直接打开），
            所以忘了 PIN 也丢不了数据：用设置时签发的「找回码」清掉锁即可。
          </p>

          <!-- 自动上锁（J2）：策略存主进程 lock.json，触发判定在 main/startup/lockTriggers.js；
               没设 PIN 时不显示（策略此时无意义） -->
          <template v-if="lockState.pinSet">
            <div class="pref-row">
              <span class="pref-row__label">启动时要求解锁</span>
              <el-switch v-model="lockPolicy.startupLock" @change="saveLockPolicy" />
            </div>
            <div class="pref-row">
              <span class="pref-row__label">休眠 / 唤醒后锁定</span>
              <el-switch v-model="lockPolicy.lockOnResume" @change="saveLockPolicy" />
            </div>
            <div class="pref-row">
              <span class="pref-row__label">离开后自动锁定</span>
              <el-select v-model="lockPolicy.idleMinutes" style="width: 130px" @change="saveLockPolicy">
                <el-option :value="0" label="关闭" />
                <el-option :value="5" label="5 分钟" />
                <el-option :value="10" label="10 分钟" />
                <el-option :value="15" label="15 分钟" />
                <el-option :value="30" label="30 分钟" />
              </el-select>
            </div>
          </template>

          <!-- 启动画面上的称呼（原先只能在首启那一次填，写错了没处改） -->
          <div class="pref-row">
            <span class="pref-row__label">启动画面上的称呼</span>
            <el-input
              v-model="lockNameDraft"
              maxlength="20"
              placeholder="可留空"
              style="width: 200px"
              @change="saveLockName"
            />
          </div>

          <div class="lock-actions-row">
            <el-button v-if="!lockState.pinSet" type="primary" @click="openLockForm('set')">
              启用界面锁
            </el-button>
            <template v-else>
              <el-button @click="openLockForm('change')">修改 PIN</el-button>
              <el-button @click="openLockForm('clear')">关闭界面锁</el-button>
            </template>
            <span v-if="lockState.pinSet && !lockState.hasRecovery" class="form-readonly" style="display:inline">
              这台的锁是旧版本设的，没有找回码 —— 改一次 PIN 就会补发一张。
            </span>
          </div>

          <!-- 找回码：只在主进程刚签发的那一次显示（之后只剩哈希，取不回来） -->
          <div v-if="lockIssuedCode" class="lock-issued">
            <p>新的找回码（<strong>只显示这一次</strong>，请抄下来放好）：<code>{{ lockIssuedCode }}</code></p>
            <p>忘记 PIN 时用它清掉界面锁，学生数据、谈话记录一条都不会动。</p>
            <el-button link size="small" @click="lockIssuedCode = ''">我已抄下，收起</el-button>
          </div>

          <!-- 表单：三种模式共用一套字段（set / change / clear） -->
          <div v-if="lockForm.mode" class="lock-form">
            <div v-if="lockForm.mode !== 'set'" class="lock-field-row">
              <el-input
                v-model="lockForm.currentPin"
                type="password"
                inputmode="numeric"
                maxlength="6"
                placeholder="当前 PIN"
                style="width: 160px"
              />
              <span class="form-readonly" style="display:inline">
                {{ lockForm.mode === 'clear' ? '确认身份后才会摘掉这把锁' : '换 PIN 要先验旧 PIN' }}
              </span>
            </div>
            <div v-if="lockForm.mode !== 'clear'" class="lock-field-row" style="margin-top:8px">
              <el-input
                v-model="lockForm.pin"
                type="password"
                inputmode="numeric"
                maxlength="6"
                placeholder="新 PIN（4~6 位数字）"
                style="width: 160px"
              />
              <el-input
                v-model="lockForm.pin2"
                type="password"
                inputmode="numeric"
                maxlength="6"
                placeholder="再输一次"
                style="width: 160px"
              />
            </div>
            <p class="lock-form__err">{{ lockForm.error }}</p>
            <div class="lock-actions-row">
              <el-button size="small" type="primary" :loading="lockForm.busy" @click="submitLockForm">
                确认
              </el-button>
              <el-button size="small" :disabled="lockForm.busy" @click="closeLockForm">取消</el-button>
              <span v-if="lockForm.mode !== 'clear'" class="form-readonly" style="display:inline">
                确认后会给你一张新的找回码
              </span>
            </div>
          </div>
        </el-card>
      </section>

      <!-- ── 2 模型与联网（批次九：原「本地模型」+ 原「网络」）── -->
      <section id="sec-models" v-show="activeSettingsTab === 'models'" class="settings-pane">
        <!-- 「连接外部网络」开关（批次八 · 8A）放在**最上面**：开关本身的状态在主进程
             （渲染层的设置存在浏览器数据库里，主进程读不到），这一面只是它的操作面
             —— 见 utils/netAccess.js。

             为什么在模型之前：点「下载」时 ModelPanel 本来就会先问一次要不要出网
             （`await ensureNet('model')`），所以这个开关是"要不要每次都被问"的偏好，
             而偏好的第一性要求是**一眼找得到** —— 它压缩后只有一行开关那么高，
             埋在整张档位卡下面就得滚过一整屏，那正是批次八这条功能最容易被"找不到"打败的地方。 -->
        <NetPanel />

        <!-- 内容本体与 `/models` 那一页是**同一个组件**（components/model/ModelPanel.vue）
             —— 一份实现两处用，不会出现"设置里改好了、单独那一页还是老样子"。
             侧边栏那一行撤了（domains/models/domain.js 标了 hidden），
             AI 面板空态里那句指路改指到这一栏。 -->
        <ModelPanel />
      </section>

      <!-- ── 3 数据与备份 ── -->
      <section v-show="activeSettingsTab === 'data'" class="settings-pane">
        <!-- 账户与授权（批次六压缩成一行）搬去了第 4 栏「授权与帮助」，见文末那张卡；
             这一栏从「换机与备份」开始。 -->
        <!-- 毕业归档卡 2026-10-06 整卡搬去「往届毕业生」页（见
             components/student/GraduateArchiveDialog.vue）——归档与看归档结果
             本来就该在同一页，设置页不再保留入口。 -->

        <!-- 换机与备份（批次六：由「数据管理」改名并压缩）。
             用户的原话是"很多地方没法修改信息、无法批量导入"，而这张卡原先六个
             平级按钮 + 一段五行图例 + 两个备份区块 + 22 项统计 + 一行日志保留 ——
             真正日常要用的只有「备份到文件 / 从文件恢复」两个。
             现在：卡面两个动词 + 一行备份状态；其余收进「详情与更多操作」。
             「更新前备份」例外：它的「回滚到这份」是更新出问题时唯一的救命入口，
             所以卡面留一行可点的"有 N 份更新前备份"，展开才是列表。 -->
        <el-card id="sec-backup" shadow="never" class="settings-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">💾 换机与备份</span>
              <span class="card-badge">{{ store.students.length }} 名学生</span>
            </div>
          </template>

          <div class="data-actions data-actions--primary">
            <el-button type="primary" @click="exportData"><el-icon><Download /></el-icon> 备份到文件</el-button>
            <el-button @click="importData"><el-icon><Upload /></el-icon> 从文件恢复</el-button>
          </div>

          <div class="backup-status" :class="`backup-status--${backupState.tone}`">
            <span class="backup-status__dot" aria-hidden="true"></span>
            <span class="backup-status__text">{{ backupState.text }}</span>
          </div>

          <!-- 更新前备份（批次六 · 8a）：安装更新之前应用会自动留一份，
               新版本有问题时可以一键回到更新之前。 -->
          <div v-if="isElectronMode" class="pre-update-line">
            <el-button link type="primary" class="pre-update-line__btn" @click="togglePreUpdate">
              {{ preUpdateLabel }}
            </el-button>
            <el-button size="small" plain :disabled="preUpdateBusy" @click="loadPreUpdateBackups">
              {{ preUpdateBusy ? '读取中…' : '刷新' }}
            </el-button>
          </div>

          <div v-if="isElectronMode && preUpdateOpen" class="pre-update-list">
            <div v-if="preUpdateError" class="storage-error">{{ preUpdateError }}</div>
            <template v-else>
              <!-- 三个分支都按"手上到底有什么"来判，而不是按"缺什么"：
                   列表只在**真有这份数据**时渲染（写成 `v-else` 的否定式，空/null
                   就会掉进渲染列表那一支，抛 reading 'items' of null）；
                   "还没有"只在**查完了**（不是读取中）才敢说 —— 读取中显示它，
                   等于替一个还没查过的结果下结论，刷新时会闪一下，像备份丢了。 -->
              <div v-if="preUpdate && preUpdate.items.length">
                <div v-for="it in preUpdate.items" :key="it.name" class="backup-row">
                  <span class="backup-row__label backup-row__label--stamp">{{ preUpdateDateText(it.date) }}</span>
                  <span class="backup-row__value" :title="it.name">
                    {{ preUpdateVersionText(it.version) }} · {{ formatBytes(it.bytes) }}
                  </span>
                  <el-button
                    size="small"
                    type="warning"
                    plain
                    :loading="rollingBack === it.name"
                    :disabled="!!rollingBack"
                    @click="rollbackTo(it)"
                  >恢复到更新前</el-button>
                </div>
              </div>
              <div v-else-if="!preUpdateBusy" class="form-tip">
                还没有更新前备份。每次在弹窗里点「重启安装」之前，应用会先把当前数据
                存一份到这里；更新之后觉得哪里不对，可以在这里回到更新之前。
              </div>

              <!-- 位置那一行同样要有守卫：首次渲染时 preUpdate 还是 null
                   （少了它，设置页一打开就抛 reading 'dir' of null）。 -->
              <div v-if="preUpdate" class="backup-row">
                <span class="backup-row__label">位置</span>
                <span class="backup-row__value" :title="preUpdate.dir">{{ preUpdate.dir }}</span>
              </div>
              <div v-if="preUpdate && preUpdate.items.length" class="form-tip">
                点「恢复到更新前」会先列出这一份里各个栏目有多少条记录，确认后才替换当前数据；
                恢复之前还会自动把<b>当前</b>数据另存一份，那一步没成功会再问你一次。
              </div>
              <div v-if="preUpdate" class="form-tip">
                只保留最近 <b>{{ preUpdate.keepMax }}</b> 份；已经换过版本、且超过
                {{ preUpdate.pruneAfterDays }} 天的会自动清理。
                这个目录固定在应用数据目录下（<b>不受</b>下面「备份目录」设置的影响）——
                更新前的那一份必须写在本机数据旁边，才谈得上"一定有"。
              </div>
            </template>
          </div>

          <!-- 批次九：原先一个「详情与更多操作」里塞了 8 个按钮 + 5 行图例 +
               自动备份块 + 22 项统计 + 日志保留 + 恢复出厂，展开了也不知道从哪看起。
               拆成三个**有名字**的折叠（导出 / 自动备份 / 维护与高级）。
               为什么仍是**一个**折叠里三个 item：`tests/settingsPanes.test.js`
               那两条守卫断言是按"从这一栏折叠的起点到它自己的结束标签"截片段来的
               （写法见测试），换成三个并列的折叠会让「立即备份一次在折叠里」
               这类断言莫名变红。三个 name 必须互不相同（都写同一个会被 EP
               当成一个开关，点一个三块一起弹），也不加 accordion（三块要能同时
               开着看）。三个 item 里**不许**再嵌折叠：会提前结束上面那个片段。 -->
          <el-collapse class="data-details">
            <!-- ① 导出与模板：三个"把数据拿出去"的按钮 + 逐条解释它们的图例 -->
            <el-collapse-item name="export">
              <template #title>
                <span class="details-title">导出与模板</span>
              </template>

              <div class="data-actions data-actions--grid">
                <el-button @click="exportEncryptedData"><el-icon><Lock /></el-icon> 导出加密备份</el-button>
                <el-button @click="downloadTemplate"><el-icon><Document /></el-icon> 下载导入模板</el-button>
                <el-button :disabled="!isElectronMode" @click="exportDiagnosticsInfo"><el-icon><FirstAidKit /></el-icon> 导出运行报告</el-button>
              </div>

              <!-- F3：这几个按钮以前只有一句"备份与迁移功能已整合于此"，
                   用户分不清"导出全部数据"和"导出加密备份"有什么区别、
                   更不知道"导入模板"根本不是备份（拿它去恢复只会得到一张空表）。 -->
              <ul class="data-legend">
                <li><b>备份到文件</b>：明文 JSON，含全部记录。<span class="data-legend__use">换机、留档</span></li>
                <li><b>导出加密备份</b>：口令加密后的 JSON，可放 U 盘/网盘。<span class="data-legend__use">口令丢失无法恢复</span></li>
                <li><b>从文件恢复</b>：从上面两种文件恢复，<span class="data-legend__use">整体替换</span>当前数据（导入前会列出将被清空的栏目）</li>
                <li><b>下载导入模板</b>：批量录入学生用的 <b>CSV 空表</b>，不是备份，不能用来恢复</li>
                <li><b>导出运行报告</b>：出问题时给开发者看。生成一份 <b>txt</b>，只记版本、占用和报错，<span class="data-legend__use">没有任何学生信息，可以放心发出去</span></li>
              </ul>
            </el-collapse-item>

            <!-- ② 自动备份与目录：三个按钮 + 目录 + 固定入口 + 两段说明 + 明文告警，
                 全都围绕"备份副本写去哪儿"这一个话题 -->
            <el-collapse-item name="autobackup">
              <template #title>
                <span class="details-title">自动备份与目录</span>
              </template>

              <!-- 自动备份：F1 目录可配置 + F2 固定入口 + F5 失败可见 -->
              <div class="backup-block">
                <div class="backup-block__head">
                  <span class="backup-block__title">自动备份</span>
                  <div class="backup-block__actions">
                    <el-button size="small" :disabled="backupBusy" @click="runBackupNow">立即备份一次</el-button>
                    <el-button size="small" :disabled="!isElectronMode || backupBusy" @click="chooseBackupDir">选择目录</el-button>
                    <el-button size="small" plain :disabled="!hasCustomBackupDir || backupBusy" @click="resetBackupDir">
                      恢复默认目录
                    </el-button>
                  </div>
                </div>

                <div class="backup-row">
                  <span class="backup-row__label">备份目录</span>
                  <span class="backup-row__value" :title="backupDirDisplay">{{ backupDirDisplay }}</span>
                </div>
                <div class="backup-row">
                  <span class="backup-row__label">最新的一份</span>
                  <span class="backup-row__value">
                    这个文件夹里有个固定名字的文件（<code>最新备份.json</code>），永远指向刚备份好的那一份，不用去认时间
                  </span>
                </div>

                <div class="form-tip">
                  每 7 天自动备份一次，最多留 <b>20 份</b>。只会清理本应用自己写出的备份文件
                  （<code>辅导员工作平台-自动备份-*.json</code>），这个文件夹里你自己的文件不会动。
                  数据本体仍存在应用数据目录里 —— 这里改的只是"备份副本放在哪儿"。
                </div>

                <!--
                  自动备份刻意**不加密**，这里必须说清为什么、以及该怎么办。
                  加密得有个密钥：自动备份是静默的、没人能当场输口令，只能把密钥交给
                  系统凭据服务（DPAPI）存在本机 —— 那等于把备份绑死在"这台电脑的这个
                  Windows 账户"上，换机、重装、重建账户都解不开。而"电脑坏了，把备份
                  拿到新机器上恢复"恰恰是备份存在的首要理由；为了防泄露把这件首要的事
                  做废，是拿用户真正需要的东西去换他未必遇到的场景。
                  于是取舍定为：本地自动备份保持明文（**可恢复性优先**），
                  往外带的需求交给带口令的「导出加密备份」—— 那里用户在场、能输口令，
                  密钥来自他的记忆，而不是这台机器。
                -->
                <el-alert class="backup-pii-tip" type="warning" :closable="false" show-icon>
                  <template #title>自动备份是<b>明文</b>文件</template>
                  里面含学号、身份证号、心理摸排等学生信息，请指向本机磁盘或只有你能看到的位置。
                  要放进 U 盘 / 网盘或发给别人，请改用上面的<b>「导出加密备份」</b>——
                  它带口令，口令丢失则无法恢复。
                </el-alert>
              </div>
            </el-collapse-item>

            <!-- ③ 维护与高级：平时不看、要看时找得到的那一类
                 （各类记录条数 / 操作记录保留多久 / 恢复出厂） -->
            <el-collapse-item name="maintenance">
              <template #title>
                <span class="details-title">维护与高级</span>
              </template>

              <div class="data-stats">
                <div class="data-stat-item" v-for="(count, key) in dataStats" :key="key">
                  <span class="data-stat-item__label">{{ key }}</span>
                  <span class="data-stat-item__value">{{ count }}</span>
                </div>
              </div>

              <!-- 操作日志保留天数（批次四 · 4A）：日志页会一直攒，得有个上限，
                   而且上限该由用户定 —— 有的人要"查半年"，有的人嫌占地方。 -->
              <div class="log-retention">
                <span class="log-retention__label">操作记录保留多久</span>
                <el-select v-model="logsRetentionDays" size="small" style="width: 120px" aria-label="日志保留天数" @change="saveLogsRetention">
                  <el-option v-for="d in LOG_RETENTION_OPTIONS" :key="d" :label="`${d} 天`" :value="d" />
                </el-select>
                <span class="log-retention__hint">
                  超过 {{ logsRetentionDays }} 天的操作记录会自动清掉（最多留 {{ MAX_LOGS }} 条）。
                </span>
              </div>

              <!-- 破坏性操作单独放在最底下，不跟"备份到文件"并排 ——
                   恢复厂离备份按钮一个手滑的距离，是最不该发生的误触。 -->
              <div class="danger-block">
                <el-button type="danger" plain @click="factoryReset"><el-icon><Delete /></el-icon> 恢复出厂</el-button>
                <span class="danger-block__tip">清空所有学生与记录，不可撤销。清空前请先「备份到文件」留一份。</span>
              </div>
            </el-collapse-item>
          </el-collapse>
        </el-card>

        <!--
          AI 记忆（第 4 期 4c）。它回答的是「这助手到底记了我什么」——
          记了东西却看不到、删不掉，用户只能猜；而记忆会进每一轮的提示词，猜错就一直在错。
          这里只读/删记忆本身，不碰任何学生数据。
        -->
        <el-card id="sec-ai" shadow="never" class="settings-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">🧠 AI 记忆</span>
              <span v-if="memoryCount" class="card-badge">{{ memoryCount }} 条</span>
            </div>
          </template>

          <p v-if="!memoryCount" class="pref-desc">
            还没有记下什么。问几句之后，常问的班级、关注的学生会出现在这里。
          </p>
          <template v-else>
            <div v-for="g in memoryGroups" :key="g.kind" class="pref-row">
              <span class="pref-row__label">{{ g.label }}</span>
              <span>
                <el-tag
                  v-for="it in g.items"
                  :key="g.kind + it.value"
                  closable
                  size="small"
                  type="info"
                  class="memory-tag"
                  @close="forgetMemoryItem(g.kind, it.value)"
                >{{ it.value }}<span v-if="it.count > 1"> ×{{ it.count }}</span></el-tag>
              </span>
            </div>
            <div class="pref-row">
              <span class="pref-row__label"></span>
              <el-button size="small" @click="clearAllMemory">清空全部记忆</el-button>
            </div>
            <p class="pref-desc">记忆只存在这台电脑上，跟着数据一起备份；清空它不会动任何学生数据。</p>
          </template>
        </el-card>

        <!-- 数据与存储（批次五 · 7b / 批次六压缩）。
             它要回答的只有两个问题："数据在哪、有多大"和"卸载会不会丢" ——
             原先一块卡面把这两句 + 一份子目录明细全摊开，现在压成一行 + 详情。
             块本身保留：这是全页唯一的**只读**块（app:storageInfo 不写任何数据，
             与备份、与迁移都无关）。 -->
        <el-card id="sec-storage" shadow="never" class="settings-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">💽 数据与存储</span>
              <span v-if="storageInfo" class="card-badge">共 {{ formatBytes(storageInfo.totalBytes) }}</span>
            </div>
          </template>

          <div class="storage-row">
            <span class="storage-row__label">数据位置</span>
            <span class="storage-row__value" :title="storagePathText">{{ storagePathText || '读取中…' }}</span>
            <el-button
              size="small"
              :disabled="!isElectronMode || storageBusy || !storagePathText"
              @click="openDataDir"
            >打开文件夹</el-button>
          </div>

          <!-- 网页预览版没有本地文件夹通道：如实说一句，而不是显示一份 0 B 明细 -->
          <div v-if="!isElectronMode" class="form-tip">
            网页预览版的数据保存在浏览器本地，暂不显示文件明细；安装版可查看。
          </div>
          <div v-else-if="storageError" class="storage-error">
            {{ storageError }}
          </div>

          <el-collapse class="data-details">
            <el-collapse-item name="storage">
              <template #title>
                <span class="details-title">各文件夹占多大</span>
              </template>

              <div class="storage-row">
                <span class="storage-row__label">统计</span>
                <span class="storage-row__value">按文件夹分开算（模型文件一般占得最多）</span>
                <el-button size="small" plain :disabled="!isElectronMode || storageBusy" @click="loadStorageInfo">
                  {{ storageBusy ? '统计中…' : '重新统计' }}
                </el-button>
              </div>

              <div v-if="storageInfo" class="storage-breakdown">
                <div v-for="e in storageInfo.entries" :key="e.name" class="storage-item">
                  <span class="storage-item__name" :title="e.name">{{ storageLabel(e.name) }}</span>
                  <span class="storage-item__size">{{ e.readable === false ? '—' : formatBytes(e.bytes) }}</span>
                </div>
                <div v-if="!storageInfo.entries.length" class="form-tip">
                  目录还是空的 —— 录入第一条数据后这里就会出现明细。
                </div>
              </div>

              <div class="backup-row" style="margin-top: 12px">
                <span class="backup-row__label">备份目录</span>
                <span class="backup-row__value" :title="backupDirDisplay">{{ backupDirDisplay }}</span>
              </div>

              <el-alert class="storage-keep-tip" type="info" :closable="false" show-icon>
                <template #title>卸载软件<b>不会</b>删除数据</template>
                学生档案、谈话记录、设置全部存在上面这个「数据位置」里，它是系统给每个用户分开的用户目录，
                不在安装目录内。卸载、重装、换新版本安装包都不会动它。
                真要清空数据，请用上一张卡「维护与高级」里的「恢复出厂」（有二次确认）；
                清空前建议先「备份到文件」留一份。
              </el-alert>
            </el-collapse-item>
          </el-collapse>
        </el-card>

        <!-- 数据体检（批次六：从侧边栏搬来，第 3 栏）。
             与 /health 那一页是同一个组件（components/settings/DataCheckPanel.vue）——
             一条 Alt+9 之外的入口。三条既有入口（Alt+9、通知中心的跳转、AI 问答的
             体检意图）都还指着 /health 那条路由，所以这里嵌一份，而不是把路由挪过来。
             批次九：设置页这一份传 `collapsed`（收成一行摘要，点开才画圆环），
             `/health` 那一页不传 ⇒ 保持完整展开 —— 默认值 false 就是这条边界。 -->
        <DataCheckPanel collapsed />

        <!-- 数据迁移（批次六 · 8c）：7c 起每次启动都会检查数据结构版本，
             但结论当时只留在内存里的一句错误字符串上 —— 只有"失败"才出声，
             用户看不到这次启动究竟迁了没迁、现在是什么版本。
             这一张卡把那句话说全，并且给「迁移前留底」开了一个出口：
             它一直写在那儿，却谁也够不着。
             批次六又加一道条件：**没有留底、也没有出错时整张卡不出现**。
             这台机器上从没迁过（绝大多数人），卡面就只剩一句"还没有留底" ——
             那不是信息，是噪音；真发生时它自己会冒出来。 -->
        <el-card v-if="showMigrationCard" id="sec-migrate" shadow="never" class="settings-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">🧬 数据迁移</span>
              <span v-if="migrationBadge" class="card-badge" :class="migrationBadge.cls">{{ migrationBadge.text }}</span>
            </div>
          </template>

          <div class="storage-row">
            <!-- 标签列是固定的 60px（`.storage-row__label`），超过四个字就会折成两行 ——
                 截图里"数据结构版本"就是这么被折的。精确的叫法放在下面那句话里说。 -->
            <span class="storage-row__label">数据格式</span>
            <span class="storage-row__value">
              按当前程序格式读取
              <template v-if="dataVersionText"> · 本机数据 {{ dataVersionText }}</template>
            </span>
            <el-button size="small" plain :disabled="migrationChecking" @click="recheckMigration">
              {{ migrationChecking ? '检查中…' : '重新检查' }}
            </el-button>
          </div>

          <p class="form-tip" style="margin-top: 8px">{{ migrationSummary }}</p>

          <!-- 只有"没迁成"才给操作。成了不给按钮 —— 没有可做的事，
               摆一个「重试」在那里只会让人以为哪里还没弄好。 -->
          <el-alert
            v-if="migrationProblem"
            class="storage-keep-tip"
            type="warning"
            :closable="false"
            show-icon
          >
            <template #title>数据结构升级没完成：{{ migrationProblem }}</template>
            您的数据没有被改动，仍按原来的结构在使用，可以正常查看和导出。
            先点「导出全部数据」留一份，再点「重试迁移」；重试之前应用会先把内存里的
            改动写盘，不会丢东西。
            <div style="margin-top: 8px">
              <el-button size="small" plain @click="exportData">导出全部数据</el-button>
              <el-button size="small" :loading="migrationChecking" @click="recheckMigration">重试迁移</el-button>
            </div>
          </el-alert>

          <div class="backup-block">
            <div class="backup-block__head">
              <span class="backup-block__title">升级前的自动备份</span>
              <div class="backup-block__actions">
                <el-button
                  size="small"
                  :disabled="!migrationBackup?.ok || backupExporting"
                  @click="exportMigrationBackup"
                >{{ backupExporting ? '导出中…' : '导出备份' }}</el-button>
                <el-button
                  size="small"
                  plain
                  :disabled="!migrationBackup?.ok"
                  @click="clearMigrationBackupAsk"
                >清除</el-button>
              </div>
            </div>

            <!-- 三种"没有"必须分开说：坏掉的那一份和压根不存在的那一份，
                 用户该做的事完全不同（一个是要去别处找原件，一个是本来就没有）。 -->
            <template v-if="migrationBackup?.ok">
              <div class="backup-row">
                <span class="backup-row__label">备份时间</span>
                <span class="backup-row__value">
                  {{ relativeTime(migrationBackup.at) }} · {{ formatBytes(migrationBackup.bytes) }}
                  · 共 {{ migrationBackup.rows }} 条记录
                </span>
              </div>
              <div class="form-tip">
                这是 v{{ migrationBackup.from }} → v{{ migrationBackup.to }} 那次升级之前，
                应用原样存下来的一份旧数据。导出后可以直接用「导入数据」吃回去 ——
                文件里标的就是它当时的旧版本号，导入时会照常走一遍升级。
              </div>
            </template>
            <div v-else-if="migrationBackup?.reason === 'corrupt'" class="storage-error">
              留底的内容读不出来（{{ migrationBackup.error }}）。磁盘上确实有这一份，
              但它已经损坏 —— 本机没有别的一份可导出，请去别处找当时的导出文件。
            </div>
            <div v-else-if="migrationBackup?.reason === 'unavailable'" class="storage-error">
              读不到本机存储：{{ migrationBackup.error }}
            </div>
            <div v-else class="form-tip">
              这台机器上还没有迁移前的留底。只有真的需要升级数据结构时（装了新版本、
              而本机数据还是旧结构）应用才会留一份，留的是升级<b>之前</b>的原样数据。
            </div>
          </div>
        </el-card>

      </section>

      <!-- ── 4 授权与帮助 ── -->
      <section v-show="activeSettingsTab === 'tier'" class="settings-pane">
        <!-- 授权与升级（批次六压缩）。
             原先卡面是：状态块三行 + 四个按钮（含"提前结束试用"与"查看专业版能力"）
             + 一个折叠的档位矩阵 + 一行版本号。现在压成"一行状态 + 两个按钮"：
               · 「提前结束试用」删掉（那件事一年点不到一次，两个入口都删，见 TrialBadge）；
               · 「查看专业版能力」删掉，档位矩阵也删掉 —— 它们与「升级档位」说的是
                 同一件事，而"哪一档有什么"的唯一正确来源是代码里的档位定义，
                 由 utils/tierDoc.js 现算一份给浏览器看（那是唯一不会手抄错的做法）；
               · 版本号那一行并进卡底（原「应用信息」卡整卡撤掉）。
             激活码的输入框与验签流程原样保留：它是这一卡真正要干的事。 -->
        <el-card id="sec-license" shadow="never" class="settings-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">🔑 授权与升级</span>
              <span class="card-badge" :class="licenseBadgeClass">{{ licenseBadgeText }}</span>
            </div>
          </template>

          <div class="license-line">
            <span class="license-line__tier">{{ tierLabel }}</span>
            <span class="license-line__meta">{{ licenseLineMeta }}</span>
          </div>

          <div class="license-actions">
            <el-button type="primary" class="license-activate-btn" @click="licenseDialogVisible = true">
              <el-icon><Key /></el-icon> 输入激活码
            </el-button>
            <el-button plain @click="goUpgrade">升级档位</el-button>
          </div>

          <p class="card-hint">{{ licenseHint }}</p>

          <el-dialog v-model="licenseDialogVisible" title="激活授权" width="460px" append-to-body>
            <p class="license-dialog__tip">粘贴激活码（可含空格与换行，自动清理）。激活码离线验签，不会上传任何数据。</p>
            <el-input
              v-model="licenseCode"
              type="textarea"
              :rows="5"
              placeholder="粘贴激活码…"
              @input="licenseCode = licenseCode.replace(/\s+/g, '')"
            />
            <div v-if="licenseError" class="license-dialog__error">{{ licenseError }}</div>
            <template #footer>
              <el-button @click="licenseDialogVisible = false">暂时不激活，使用基础版</el-button>
              <el-button type="primary" :loading="licenseActivating" @click="submitLicense">激活</el-button>
            </template>
          </el-dialog>

          <!-- 关于（原「应用信息」卡并进来的一行）。
               版本号仍可连点 5 次解锁高级入口（隐藏入口，不改）。
               批次 0 把左上角那句"辅导员工作平台 v… · 离线优先"摘掉之后，
               它落在这一行 —— 想找版本号时，人本来就会来设置里找。
               批次九：尾巴上原来挂的是**存储后端的技术名**（`Electron 桌面端
               （IndexedDB + 用户目录）`）—— 那两个词对老师没有意义，而且
               前半句「数据在本机」已经说过一次位置了，再说一遍就重了。
               现在桌面端只说品牌那句；只有**网页预览**才补一句，因为那种
               模式下"数据在本机"并不成立，得说清这一份存在浏览器里。 -->
          <div class="about-line">
            <span v-activate class="version-tap" title="连点 5 次打开高级入口" @click="tapVersion">
              辅导员工作平台 v{{ appVersion }}
            </span>
            · 离线运行 · 数据在本机
            <span v-if="!isElectronMode">（网页预览：数据存在浏览器里）</span>
            <el-tag v-if="advancedUnlocked" size="small" type="warning" effect="plain">高级入口已解锁</el-tag>
          </div>
          <!-- 开发者信息与版权（产品详情）：作者单位 + 版权声明。 -->
          <div class="about-line">
            <span>开发者：石家庄铁道大学 · 机械工程学院 · 孔德尚</span>
            <span> · </span>
            <span>Copyright © 2026 保留所有权利</span>
          </div>
          <!-- 隐藏入口：连点版本号 5 次。用一个不显眼的 link 而不是按钮 ——
               解锁后它才存在，平时在页面上看不见。 -->
          <div v-if="advancedUnlocked" class="about-line about-line--adv">
            <el-button link type="primary" size="small" @click="openFeedback">
              带诊断信息的反馈
            </el-button>
          </div>
        </el-card>

        <!-- 帮助与反馈（批次四 · 4B / 4C；批次六只留「意见反馈」）：
             原先这里还有一个「一键导出诊断包」，它与反馈对话框里的「附带诊断信息」
             勾选是同一件事，又与「导出诊断信息(txt)」是第三处 —— 三处都在做"把
             环境信息打包发出去"。留下用户真正会点的那一个。
             「接收反馈的邮箱」搬进了反馈对话框：它只影响那个「用邮件发送」按钮，
             摆在按钮旁边才说得通（设置页这边只负责存）。 -->
        <el-card id="sec-help" shadow="never" class="settings-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">💬 帮助与反馈</span>
            </div>
          </template>
          <div class="help-actions">
            <el-button @click="openFeedback"><el-icon><ChatDotRound /></el-icon> 意见反馈</el-button>
          </div>
          <p class="card-hint">
            遇到问题、或者有想加的功能，从这里写。点「发送」会通过 SMTP 直发到下面的接收邮箱；
            发不出去时，也可以存成一个反馈包自己传。
          </p>

          <!-- 反馈收件邮箱（1.4 引入）：反馈最终落到哪个信箱。E5 之后发件改走
               用户自备的 SMTP（首次发反馈时在对话框里填一次），这一项只管"送到哪"。
               ⚠️ 它**撤不得**：收件邮箱是这条反馈通道的落点配置，撤了用户就不知道
               反馈去了哪；真要减少卡面占用，方向是压成一行 / 折进详情（B3 就是这么做的），
               不是删。tests/settingsPanes.test.js 钉着 saveFeedbackEmailDirect 必须在。 -->
          <el-divider class="fb-divider" />
          <!-- B3（2.3.4）：收件邮箱压成一行，说明折进 ⓘ。E5 之后发信走**用户自备的
               SMTP**（首次发反馈时在对话框里填一次），这里那句"内置中继"已失真。 -->
          <div class="feedback-config feedback-config--row">
            <span class="config-title" style="white-space:nowrap">反馈收件邮箱</span>
            <el-input
              v-model="feedbackEmail"
              placeholder="反馈发到这个邮箱"
              aria-label="接收反馈邮箱"
              class="fb-email-input"
              @change="saveFeedbackEmailDirect"
            />
            <el-tooltip content="发反馈用你自己的邮箱：首次点「发送验证码」时按提示填一次发件邮箱（SMTP），存在本机，之后不再重复。这里只改「反馈送到哪个信箱」。" placement="top">
              <el-icon class="pref-info"><InfoFilled /></el-icon>
            </el-tooltip>
          </div>

          <!-- AI 回答反馈记录（2.3.1）：回答下的「有用 / 答得不对」落在这里。
               只存本机、不进网络；每条可回看、可撤回；一键复制成 JSON 给开发者
               当回归用例（谁标错的、原问法、当时的答案都在，问题复现不用再猜）。 -->
          <el-divider class="fb-divider" />
          <!-- B3（2.3.4）：整块收进「更多」折叠 —— 功能一个不少，只是默认不占卡面。 -->
          <el-collapse v-model="fbMoreOpen" class="data-details fb-more">
            <el-collapse-item name="fb" :title="`AI 回答反馈（${feedbackList.length}）· 开发者用`">
            <p class="card-hint" style="margin:0 0 10px">
              在 AI 助手每条回答下点「有用 / 答得不对」会记到这里。标错的问法可以
              复制给开发者，当回归用例。
            </p>
            <div v-if="feedbackList.length" class="fb-list">
              <div v-for="f in feedbackList" :key="String(f.id) + '|' + f.time" class="fb-item">
                <div class="fb-item__head">
                  <span class="fb-item__mark" :class="'fb-item__mark--' + f.mark">
                    {{ f.mark === 'useful' ? '有用' : '答得不对' }}
                  </span>
                  <span class="fb-item__time">{{ formatFeedbackTime(f.time) }}</span>
                  <el-button link size="small" @click="removeFeedback(f)">撤回</el-button>
                </div>
                <div class="fb-item__q">{{ f.question || '（未记到原问法）' }}</div>
                <div v-if="f.answer" class="fb-item__a">{{ f.answer }}</div>
              </div>
            </div>
            <div v-else class="fb-empty">还没有标记记录。</div>
            <el-button v-if="feedbackList.length" size="small" plain @click="copyFeedbackJson">
              <el-icon><CopyDocument /></el-icon> 复制成 JSON（做回归用例）
            </el-button>
            </el-collapse-item>
          </el-collapse>
        </el-card>

        <!--
          软件更新（批次五 · 7d；批次六精简）。
          卡面只留"当前版本 + 有新版时才出现的按钮" —— 其余（更新通道状态、更新方式、
          更新记录、那句"更新不动数据"）收进详情。
          但**「不能自动更新」那句提醒留在卡面**：没有内置更新地址的安装包（离线交付
          的常态）必须当面说清，否则用户点一下"检查更新"没反应、或者永远显示"已是最新"，
          会以为自己站在最新版上。
        -->
        <el-card id="sec-update" shadow="never" class="settings-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">🔄 软件更新</span>
              <el-tag size="small" :type="updateStatusType(updateS)" effect="plain">
                {{ updateStatusLabel }}
              </el-tag>
            </div>
          </template>

          <div class="app-info">
            <div class="info-row">
              <span class="info-label">当前版本</span>
              <span class="info-value">v{{ updateS.currentVersion || appVersion }}</span>
            </div>
            <div v-if="updateS.available" class="info-row">
              <span class="info-label">新版本</span>
              <span class="info-value">
                v{{ updateS.available.version }}
                <span v-if="updateS.available.releaseDate" class="upd-date">（{{ updateS.available.releaseDate }}）</span>
              </span>
            </div>
          </div>

          <!-- 配了自建更新源但写错了，被忽略（审计 L6）。原先这件事完全不可见：
               部署的人看到的现象是"怎么还是旧地址"，而真因一个字都没有。 -->
          <el-alert
            v-if="isElectronMode && updateS.source.ignoredOverride"
            class="upd-alert"
            type="warning"
            :closable="false"
            show-icon
          >
            <template #title>你配置的自建更新源被忽略了</template>
            {{ updateS.source.ignoredOverride.error }}（这次用的是安装包内置的更新源；改好后重启应用生效）
          </el-alert>

          <!-- 没有更新源：原样引用主进程给的那句话（它已经写清楚了"怎么办"），
               这里不再自己编一套说法，免得两处措辞分家。 -->
          <el-alert
            v-else-if="isElectronMode && !updateS.source.ok && updateS.source.detail"
            class="upd-alert"
            type="warning"
            :closable="false"
            show-icon
          >
            <template #title>不能自动更新</template>
            {{ updateS.source.detail }}
          </el-alert>

          <el-alert
            v-else-if="updateErrorText"
            class="upd-alert"
            type="error"
            :closable="false"
            show-icon
          >
            <template #title>{{ updateStatusLabel }}</template>
            {{ updateErrorText }}
          </el-alert>

          <!-- 下载进度：只有真在下载时才出现，百分比与速度都来自主进程 -->
          <div v-if="updateS.status === 'downloading' && updateS.progress" class="upd-progress">
            <el-progress :percentage="Math.round(updateS.progress.percent || 0)" :stroke-width="10" />
            <div class="upd-progress__meta">
              <span>{{ formatBytes(updateS.progress.transferred) }} / {{ formatBytes(updateS.progress.total) }}</span>
              <span v-if="updateS.progress.bytesPerSecond">{{ formatBytes(updateS.progress.bytesPerSecond) }}/s</span>
            </div>
          </div>

          <div class="upd-actions">
            <el-button
              size="small"
              :loading="updateBusy"
              :disabled="!canCheck || updateBusy"
              @click="checkUpdateNow"
            >检查更新</el-button>
            <el-button
              v-if="updateS.status === 'available'"
              size="small"
              type="primary"
              :loading="updateActionBusy"
              @click="downloadUpdateNow"
            >立即下载</el-button>
            <el-button
              v-if="updateS.status === 'downloaded'"
              size="small"
              type="primary"
              :loading="updateActionBusy"
              @click="installUpdateNow"
            >重启安装</el-button>
            <span v-if="updateS.checkedAt" class="upd-checked">上次检查：{{ relativeTime(updateS.checkedAt) }}</span>
          </div>

          <el-collapse class="data-details">
            <el-collapse-item name="upd">
              <template #title>
                <span class="details-title">去哪查更新 / 怎么查 / 更新记录</span>
              </template>

              <!-- 这一行叫「更新通道」（去哪儿查），下面那组单选叫「更新方式」（怎么查）——
                   两个都叫"更新方式"的话，同一张卡上有两行同名、值却是两码事。 -->
              <div class="info-row">
                <span class="info-label">更新通道</span>
                <span class="info-value">
                  <template v-if="!isElectronMode">网页预览版不提供自动更新</template>
                  <template v-else-if="updateS.source.ok">随安装包内置的更新地址</template>
                  <template v-else>没有内置更新地址</template>
                </span>
              </div>

              <!-- 更新方式三档。改完立刻落到主进程（写 update-pref.json），不是等"保存"。 -->
              <div class="upd-strategy">
                <div class="upd-strategy__label">更新方式</div>
                <el-radio-group
                  :model-value="updateS.strategy"
                  :disabled="!isElectronMode || strategyBusy"
                  @change="changeStrategy"
                >
                  <el-radio-button v-for="opt in STRATEGY_LABELS" :key="opt.value" :value="opt.value">
                    {{ opt.label }}
                  </el-radio-button>
                </el-radio-group>
                <div class="upd-strategy__hint">{{ strategyHint }}</div>
              </div>

              <!-- 更新历史（最近 5 条）。空的时候说清楚"还没有记录"，而不是留一片空白。 -->
              <div class="upd-history">
                <div class="upd-history__label">更新记录</div>
                <ul v-if="updateS.history.length" class="upd-history__list">
                  <li v-for="(h, i) in updateS.history" :key="h.at + i">
                    <span class="upd-history__time">{{ relativeTime(h.at) }}</span>
                    <span class="upd-history__action">{{ h.action }}</span>
                    <span v-if="h.version" class="upd-history__version">v{{ h.version }}</span>
                  </li>
                </ul>
                <div v-else class="upd-history__empty">还没有更新记录。</div>
              </div>

              <el-alert class="upd-alert" type="info" :closable="false" show-icon>
                <template #title>更新只换程序本体，不动您的数据</template>
                学生档案、谈话记录、设置都在用户目录里，升级不会碰它们。
                AI 模型也不随更新走 —— 那是几个 GB 的文件，请在设置页「模型与联网」里单独下载和管理。
              </el-alert>
            </el-collapse-item>
          </el-collapse>
        </el-card>
      </section>
    </div>

    <!-- 意见反馈（批次四 · 4B）：正文拼装与校验都在 utils/feedback.js 里 -->
    <FeedbackDialog
      v-model:visible="feedbackVisible"
      :app-info="feedbackAppInfo"
      :email="feedbackEmail"
      :on-save-package="saveFeedbackPackage"
      @update:email="saveFeedbackEmail"
    />
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, watch, nextTick } from 'vue'
import { useAppStore } from '../stores/appStore'
import { ElMessage, ElMessageBox } from 'element-plus'
import { applyPref, useThemePref } from '../utils/theme'
import { isElectron, getAppVersion, getUserDataPath, getStorageInfo, chooseBackupDirNative, factoryResetElectron, factoryResetInfo, exportDiagnostics, openPath, getLockState, setLockPin, clearLockPin, setLockPolicy } from '../utils/ebridge'
import { readStartupAnimPref, STARTUP_ANIM_KEY } from '../utils/startupFlow'
import { formatBytes } from '../utils/formatBytes'
// 演示模式脱敏（第 6 期）：开关的判据只有 demoModeOn 一处，导出点也读它
import { demoModeOn } from '../utils/demoMask'
// AI 记忆（第 4 期 4c）：设置页看得到、删得掉 —— 记了什么不该是个谜
import { readMemory, writeMemory, forget, clearMemory, groupMemory } from '../utils/ai/memory'
import { getRuntimeErrors } from '../utils/rendererErrors'
import { useRoute, useRouter } from 'vue-router'
import { SCHOOL_DEPARTMENTS } from '../utils/constants/school'
import { GRADES } from '../utils/constants/dict'
import { DATA_SHEETS } from '../utils/dataSheets'
import { downloadSheetTemplate } from '../utils/sheetDownload'
import { exportBackupFlow, importBackupFlow, autoBackupFlow, exportMigrationBackupFlow } from '../utils/backupFlow'
import { listPreUpdateBackups, rollbackFromPreUpdate } from '../utils/preUpdateBackup'
import { backupStateOf } from '../utils/backup'
import { migrationBackupInfo, peekMigrationBackupInfo, clearMigrationBackup } from '../utils/migrationBackup'
import { runFactoryResetSteps } from '../utils/factoryReset'
import { readableIpcError } from '../utils/ipcError'
import { relativeTime, TERM_OPTIONS } from '../utils/dates'
import { termOptions } from '../utils/term'
import { APP_VERSION, LANDING_URL } from '../utils/version'
import { LOG_RETENTION_DEFAULT, MAX_LOGS, pruneLogs } from '../utils/operationLog'
import { DEFAULT_FEEDBACK_EMAIL } from '../utils/feedback'
import { dataStatsOf, buildDiagnosticsPayload } from '../utils/diagnosticsExport'
import { exportDiagnosticPackage } from '../utils/ebridge'
import { useTierStore } from '../features/tierStore'
import FeedbackDialog from '../components/feedback/FeedbackDialog.vue'
import { managedClasses, classInfoOf, classInfoPatch, toClassNameList } from '../utils/classList'
// 批次六：「本地模型」「数据体检」从侧边栏搬进设置页（批次九并栏后分别在
// 第 2 栏「模型与联网」与第 3 栏「数据与备份」）。
// 搬的是**同一份组件**，不是复制一份内容 —— 单独那一页（/models、/health）
// 也还在（隐藏了侧边栏入口），两处渲染同一个东西，不会各自长歪。
import ModelPanel from '../components/model/ModelPanel.vue'
import NetPanel from '../components/settings/NetPanel.vue'
import { ensureNet } from '../utils/netAccess'
import DataCheckPanel from '../components/settings/DataCheckPanel.vue'
import {
  updateState,
  updateStatusText,
  updateStatusType,
  canCheckNow,
  checkForUpdate,
  downloadUpdate,
  installUpdate,
  setUpdateStrategy,
  STRATEGY_LABELS
} from '../utils/updaterClient'

const store = useAppStore()
const route = useRoute()
const router = useRouter()

// ===== 设置页结构（批次六立 · 批次九并成 4 栏）=====
// 原先是一个 el-tabs（常用设置 / 系统管理），内容按"是哪一批加进来的"堆在
// 两个 pane 里 —— 结果"系统管理"那一屏塞了十来张卡，想找"备份"得先猜它在哪一屏。
// 批次六按类分了 7 栏，可栏分得太细：显示（一个三选一）、网络（一个开关）
// 这种**一控件的栏**各占一整页九成留白，而「数据与备份」一栏塞了四块内容。
// 找"改深色"要点进「显示」、找"改名字"要点进「个人信息」—— 用户得先猜栏名。
// 批次九按"用户想干什么"并成 4 栏，导航条固定在页面上部（分段控件样式）。
// 栏目键与文案只写在这里，模板按数组渲染：加一栏不用改两处。
const SETTINGS_TABS = [
  // 身份 + 班级与学期 + 显示：合起来才是"改自己的名字、认领自己的班、换个配色"
  { key: 'profile', icon: '👤', label: '基本信息' },
  // 联网开关 + 本地模型：四件要联网的事里最常被点的就是"下载模型"，
  // 用户多半是在这一栏撞上"要不要联网"这个问题才想到要找开关，两件事本来就是一回事。
  { key: 'models', icon: '🤖', label: '模型与联网' },
  { key: 'data', icon: '💾', label: '数据与备份' },
  { key: 'tier', icon: '🔑', label: '授权与更新' }
]
const SETTINGS_TAB_KEYS = SETTINGS_TABS.map(t => t.key)

// ===== 设置搜索（2.3.4）：栏内卡片定位。kw 是"用户会怎么叫它"的常见说法。 =====
const SETTINGS_SECTIONS = [
  { key: 'sec-profile', tab: 'profile', title: '基本信息', kw: '姓名 学校 学院 性别 年级 班级 身份 保存' },
  { key: 'sec-class', tab: 'profile', title: '班级清单', kw: '班级 班主任 班级档案 名单' },
  { key: 'sec-semester', tab: 'profile', title: '学期与摸排', kw: '学期 摸排 心理 时间' },
  { key: 'sec-display', tab: 'profile', title: '显示模式', kw: '显示 主题 深色 浅色 配色 外观' },
  { key: 'sec-lock', tab: 'profile', title: '界面锁', kw: '界面锁 锁屏 PIN 密码 找回码 安全 启动密码 上锁' },
  { key: 'sec-models', tab: 'models', title: '模型与联网', kw: '模型 本地模型 AI 联网 网络 下载 连接' },
  { key: 'sec-backup', tab: 'data', title: '换机与备份', kw: '备份 换机 导出 导入 恢复 存档' },
  { key: 'sec-ai', tab: 'data', title: 'AI 记忆', kw: 'AI 记忆 对话 记录 记住' },
  { key: 'sec-storage', tab: 'data', title: '数据与存储', kw: '存储 空间 清理 数据 体积' },
  { key: 'sec-migrate', tab: 'data', title: '数据迁移', kw: '迁移 旧版 升级数据' },
  { key: 'sec-license', tab: 'tier', title: '授权与升级', kw: '授权 档位 升级 会员 密钥 激活 挡位' },
  { key: 'sec-help', tab: 'tier', title: '帮助与反馈', kw: '帮助 反馈 意见 邮箱 诊断' },
  { key: 'sec-update', tab: 'tier', title: '软件更新', kw: '更新 版本 自动更新 新版本' }
]
const settingsQuery = ref('')
const filteredSections = computed(() => {
  const q = String(settingsQuery.value || '').trim().toLowerCase()
  if (!q) return []
  return SETTINGS_SECTIONS.filter(s => {
    const hay = `${s.title} ${s.kw}`.toLowerCase()
    return q.split(/\s+/).every(part => hay.includes(part))
  })
})
function tabLabel(key) {
  return SETTINGS_TABS.find(t => t.key === key)?.label || key
}
function goSection(s) {
  settingsQuery.value = ''
  if (activeSettingsTab.value !== s.tab) activeSettingsTab.value = s.tab
  nextTick(() => {
    const el = document.getElementById(s.key)
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    el.classList.add('settings-card--flash')
    setTimeout(() => el.classList.remove('settings-card--flash'), 2000)
  })
}

// 支持 /settings?tab=models 这种直达：AI 面板的空态指路、试用徽章的「去设置」、
// 试用到期的提示都往这儿跳。老的栏目名留作别名 ——
//   class / display / common 都并进了第一栏「基本信息」，靠下面那条
//     "认不出来就回第一栏"的兜底本来也能落对，写出来是为了让读代码的人看得见；
//   **net → models 是唯一"功能性"的一条**：漏了它会静默把「网络」变成一个
//     不存在的东西（?tab=net 落到「基本信息」，而联网开关在「模型与联网」），
//     控制台一个字都不会报 —— 已经发出去的地址、资讯页那句指路、批次八的探针全靠它；
//   sys 是系统管理，实质就是授权与更新那几张卡，落在「授权与帮助」。
// 认不出来的值一律回第一栏，而不是把页面留在一片空白上。
const LEGACY_TAB_ALIAS = {
  common: 'profile',
  class: 'profile',
  display: 'profile',
  net: 'models',
  sys: 'tier'
}
function normalizeTab(raw) {
  const t = LEGACY_TAB_ALIAS[raw] || raw
  return SETTINGS_TAB_KEYS.includes(t) ? t : 'profile'
}

const activeSettingsTab = ref(normalizeTab(route.query.tab))
// 地址栏里的 tab 变了（含页内自己 push）就跟着切。
// 导航条与页面用的是同一份状态：改 ref 就是改高亮，两边不需要各自同步。
watch(() => route.query.tab, (t) => { activeSettingsTab.value = normalizeTab(t) })

const profileFormOpen = ref([])
function toggleProfileForm() {
  profileFormOpen.value = profileFormOpen.value.includes('form') ? [] : ['form']
}

const appVersion = ref(APP_VERSION)
const isElectronMode = isElectron()
const tierStore = useTierStore()

// ===== 授权与升级（1.1；批次六压缩）=====
const licenseDialogVisible = ref(false)
const licenseCode = ref('')
const licenseError = ref('')
const licenseActivating = ref(false)

const tierLabel = computed(() => tierStore.tierLabel)
const licenseBadgeText = computed(() => {
  if (tierStore.activated) return `已激活 · ${tierStore.licenseInfo?.tier || ''}`
  if (tierStore.trial) return `试用中 · 剩 ${tierStore.trialDaysLeft} 天`
  // 降级提示：授权被吊销 / 已过期 / 绑定其他设备 都要说人话，而不是笼统的"基础版"
  if (tierStore.licenseNotice) return `已降级 · ${tierStore.licenseNotice}`
  return '基础版'
})
const licenseBadgeClass = computed(() => (tierStore.activated ? 'badge-ok' : ''))

// 卡面那一行小字。激活后是"编号 + 有效期"（主进程验签结果里的 lic / exp），
// 试用中是"还剩几天"，都没有时明说基础版差在哪 —— 留一片空白只会让人以为没读到。
const licenseLineMeta = computed(() => {
  if (tierStore.activated) {
    const info = tierStore.licenseInfo || {}
    const parts = []
    if (info.lic) parts.push(`编号 ${info.lic}`)
    if (info.exp) parts.push(`有效期至 ${String(info.exp).slice(0, 10)}`)
    return parts.length ? parts.join(' · ') : '已激活'
  }
  if (tierStore.trial) return `全功能可用 · 还剩 ${tierStore.trialDaysLeft} 天`
  return '基础版：完整的班级运维工具，不含 AI 助手'
})
const licenseHint = computed(() => (
  tierStore.trial
    ? '试用期录入的数据永久保留；到期回落基础版（不含 AI），随时可输入激活码转正。'
    : '激活码离线验签，不联网、不上传任何数据。'
))

/**
 * 1.4：升级档位。
 * 点击后用系统浏览器打开产品推广页（GitHub Pages 上的 landing），内含档位对比、
 * 下载与升级引导。走 `window.open` 交给主进程的 openExternalGuarded ——
 * 「连接外部网络」关着时会先弹窗问一次（与其它外链同一套闸门）。
 * 应用内那份离线档位表（utils/tierDoc.js）保留给 AI 面板的「看档位对比」用。
 */
async function goUpgrade() {
  try {
    window.open(LANDING_URL, '_blank', 'noopener')
  } catch (e) {
    ElMessage.error(`打不开升级页：${(e && e.message) || e}`)
  }
}

async function submitLicense() {
  const code = (licenseCode.value || '').replace(/\s+/g, '')
  if (!code) { licenseError.value = '请先粘贴激活码'; return }
  licenseActivating.value = true
  licenseError.value = ''
  try {
    const r = await tierStore.activate(code)
    if (r && r.ok) {
      ElMessage.success(`激活成功：${tierStore.tierLabel}`)
      licenseDialogVisible.value = false
      licenseCode.value = ''
    } else {
      licenseError.value = (r && r.reason) || '激活失败，请检查激活码'
    }
  } catch (e) {
    licenseError.value = (e && e.message) || '激活失败'
  } finally {
    licenseActivating.value = false
  }
}

// ===== 软件更新（批次五 · 7d）=====
//
// 状态本体在 utils/updaterClient.js（模块级单例，与全局更新弹窗共用同一份）。
// 这一块只做两件事：把状态画出来、把用户动作转成调用 —— 不在这里再存一份状态，
// 否则弹窗升完级、设置页还显示旧状态，两边各说各话。
const updateS = computed(() => updateState.data)
const updateStatusLabel = computed(() => updateStatusText(updateS.value))
const canCheck = computed(() => canCheckNow(updateS.value))
const strategyHint = computed(
  () => (STRATEGY_LABELS.find(o => o.value === updateS.value.strategy) || {}).hint || ''
)
const updateBusy = ref(false)
const updateActionBusy = ref(false)
const strategyBusy = ref(false)
// 桥层面的失败（没有 electronAPI、ipc 断了）：主进程那边根本没收到，所以不会有
// state.error 可显示，只能在这儿接住。
const updateError = ref('')
const updateErrorText = computed(() => updateError.value || updateS.value.error)

async function checkUpdateNow() {
  // 「连接外部网络」关着时先问一句（批次八 · 8B）。问在 checkForUpdate **之前**，
  // 不留 `updateBusy` 挂着一秒钟的空转。
  if (!(await ensureNet('update'))) return
  updateBusy.value = true
  updateError.value = ''
  try {
    const r = await checkForUpdate()
    if (!r.ok) {
      if (r.reason === 'no-electron') updateError.value = r.error || '更新通道不可用'
      return
    }
    // 只有查到一个"结论"才弹提示。checkForUpdates 返回时事件可能还没派发完，
    // 这时状态还停在 checking —— 那就不说话，让上面的标签自己变。
    const st = updateState.data.status
    if (st === 'up-to-date' || st === 'available') ElMessage.success(updateStatusText(updateState.data))
  } finally {
    updateBusy.value = false
  }
}

async function downloadUpdateNow() {
  // 同上：查出来有更新之后用户可能顺手把开关关了，这条下载同样要过闸门。
  if (!(await ensureNet('update'))) return
  updateActionBusy.value = true
  try {
    const r = await downloadUpdate()
    if (!r.ok) ElMessage.error(r.error || '下载没能开始')
  } finally {
    updateActionBusy.value = false
  }
}

async function installUpdateNow() {
  updateActionBusy.value = true
  try {
    const r = await installUpdate()
    // 成功的话这个进程马上就要退出了，通常走不到下一行；走到这儿基本就是没起来
    if (!r.ok) ElMessage.error(r.error || '安装没能启动')
  } finally {
    updateActionBusy.value = false
  }
}

/**
 * 改更新方式。失败时按钮**自己会回到原值** —— radio-group 绑的是状态里的
 * strategy，而状态没变（主进程拒绝了）。这就是不绑本地 ref 的理由。
 */
async function changeStrategy(value) {
  strategyBusy.value = true
  updateError.value = ''
  try {
    const r = await setUpdateStrategy(value)
    if (!r.ok) ElMessage.error(r.error || '更新方式没改成')
    else ElMessage.success('更新方式已改为「' + ((STRATEGY_LABELS.find(o => o.value === value) || {}).label || value) + '」')
  } finally {
    strategyBusy.value = false
  }
}
// 深浅偏好与顶栏图标共用 utils/theme.js 的**同一个 ref**（审计 U1）。
// 原先这里是"自己 ref(读一次 localStorage 的镜像)" —— 只在 setup 读一次，于是
// "停在设置页用顶栏换主题"时这里的三选一仍高亮旧模式，再点一下还会把主题切回去。
// 改成共用 ref 之后当场就同步。
const themePref = useThemePref()

/**
 * 数据统计（原备份页迁入数据管理）。
 *
 * 清单本体在 `utils/diagnosticsExport.js` 的 DATA_STAT_ITEMS —— 诊断包里的
 * data-stats.json 用的是同一份。界面上显示 22 项、包里只有 18 项的话，
 * 用户会以为导出漏了。
 */
const dataStats = computed(() => dataStatsOf(store))

/**
 * 操作日志保留天数（批次四 · 4A）。改完**立刻按新口径裁一遍**并把结果写回 ——
 * 只改设置不裁，用户把 180 天调成 30 天之后，那 150 天的旧日志还会一直躺在库里，
 * 界面上写着"超过 30 天自动清理"却什么都没发生。
 */
const LOG_RETENTION_OPTIONS = [30, 90, 180, 365, 3650]
const logsRetentionDays = ref(LOG_RETENTION_DEFAULT)

function saveLogsRetention(days) {
  const merged = { ...store.settings, logsRetentionDays: Number(days) || LOG_RETENTION_DEFAULT }
  store.settings = merged
  const before = (store.logs || []).length
  store.logs = pruneLogs(store.logs || [], { retentionDays: merged.logsRetentionDays })
  store.markDirty('logs')
  store.markDirty('settings')
  const removed = before - store.logs.length
  ElMessage.success(removed > 0 ? `保留天数已改为 ${merged.logsRetentionDays} 天，清理掉 ${removed} 条旧日志` : `保留天数已改为 ${merged.logsRetentionDays} 天`)
}

/**
 * 存储状态的一句话摘要（只给诊断报告用）。
 *
 * 这几个标记是"卡在哪一层"最快能分辨出来的东西：db 没就绪、写入报错、
 * localStorage 配额降级 —— 三种表现都是"数据看起来不对"，但原因完全不同。
 */
const storageStatus = computed(() => {
  const parts = []
  parts.push(`IndexedDB：${store.dbReady ? '已就绪' : store.dbError ? `失败（${store.dbError}）` : '未就绪'}`)
  if (store.saveError) parts.push(`最近写入失败：${store.saveError}`)
  if (store.storageDegraded) parts.push(`localStorage 降级：${store.storageDegraded}`)
  return parts.join('；')
})

// 当前学期选项：统一取自 utils/term.js（`2025-2026学年第一学期`）。
//
// 这里以前按"当前年份 ±2 × 秋/春"自己造名字 —— 这是第四套学期命名，
// 而且造出来的值和 app 其它地方（成绩、预警、学期推断）全都对不上。
//
// 现在按「今年」现算，而不是抄 dates.js 那份写死的表：那张表止于 2027-08-29，
// 之后**老师连"当前学期"都选不了** —— 而课表周次、成绩按学期筛、学期推断
// 全读这个值。表里那六个学期仍作为历史值并进来（老库里的值不该从下拉消失）。
const semesterOptions = computed(() => termOptions({
  extra: [...TERM_OPTIONS, store.settings?.semesterLabel]
}))

// 兼容旧版逗号字符串与新版数组
function toArr(v) {
  if (Array.isArray(v)) return v
  if (!v) return []
  return String(v).split(/[,，]/).map(x => x.trim()).filter(Boolean)
}
// 「管理年级」的候选值。原先是**在这里又抄了一份** `['2022级' … '2026级']`，
// 与 constants/dict.js 的 GRADES 逐字相同 —— 字典改了这里不改，两处就悄悄分家。
// 现在直接引用那一份（tests/enums.test.js ⑤ 会盯着，不许再抄回来）。
// 下拉本身是 multiple + allow-create：字典一定会过期（明年就有新年级），
// 而辅导员管的年级本来就可能不止字典里那几个。

// classes 于 2026-10-06 从这里移出：班级清单改由下面的「班级清单」卡直接读写
// `store.settings.classes`。留在这里的话会出现两份真相 —— 用户在班级卡里加了
// 一个班，再点「保存身份信息」，这个表单里那份旧数组会把新班覆盖掉。
// B3（2.3.4）：AI 回答反馈列表默认收起
const fbMoreOpen = ref([])

const settingsForm = reactive({
  school: '',
  department: '',
  userName: '',
  userGender: '男',
  grade: [],
  semesterLabel: '',
  semesterStart: '',
  psychPeriod: 'month'
})

// ===== 预警规则：整块逻辑已随卡片一起撤掉（批次六）=====
// 卡片为什么撤，模板「显示」那一栏的注释写了完整理由（那些开关写进的
// settings.alertRules.disabled 全项目没有一个读者）。这里不再留半套代码：
// 留着 scanAlerts / DEFAULT_RULES 的引用只会让人以为界面上还能调。
// 老用户库里已存的 alertRules 仍被 utils/alertRules.js 读取，阈值照旧生效。

// 概要条展示
const briefInitial = computed(() => (settingsForm.userName || '?').slice(0, 1))
const gradeText = computed(() => toArr(settingsForm.grade).join('、'))
// 读 store.settings 而不是 settingsForm：班级清单那张卡直接写 store，
// 这份摘要要跟着它走（上面那条注释解释了为什么不能有两份）。
const classesText = computed(() => {
  const c = toClassNameList(store.settings?.classes)
  return c.length ? `${c.length} 个班` : ''
})

// ===== 班级清单与班级档案（2026-10-06）=====
//
// 班级从一个"学生身上的字符串"升成一件可以登记、备注、看人数的事。
// 三件事都落在一个地方：
//   · `settings.classes`  —— 登记清单（原来只在身份表单里，全站只被侧边栏
//     那行摘要读过，既不能新建也不能删）
//   · `settings.classInfo` —— 每班的班主任 / 备注 / 标签
//   · 班级成员              —— **不落库**，永远从学生表实时算（同 utils/classList.js）
//
// 不新增持久化集合的原因见计划 D1：新增集合要同步 18 处清单 + 一次
// SCHEMA_VERSION 迁移，而班级档案本质是配置、不是记录。

const classCardEl = ref(null)
const newClassName = ref('')

/** 班级行：登记清单 ∪ 学生里出现过的班名，带人数与班主任 */
const classRows = computed(() => managedClasses(store).map(c => ({
  ...c,
  headTeacher: classInfoOf(store, c.className).headTeacher || ''
})))

/** 标签的可选值：所有班级已经用过的标签 —— 同一件事别让人手打两遍 */
const classTagOptions = computed(() => {
  const all = store.settings?.classInfo || {}
  return [...new Set(Object.values(all).flatMap(i => i?.tags || []))].sort()
})

/** 直接写 store.settings（不走 settingsForm，也不点保存按钮）——
 *  加一个班、补一个班主任都是**当下就生效**的小事，没有"填一半先别存"的语义。 */
function writeSettings(patch) {
  store.settings = { ...store.settings, ...patch }
  store.markDirty('settings')
}

function addClass() {
  const name = newClassName.value.trim()
  if (!name) return
  const list = toClassNameList(store.settings?.classes)
  if (list.includes(name)) {
    ElMessage.info(`「${name}」已经在清单里了`)
    return
  }
  writeSettings({ classes: [...list, name] })
  newClassName.value = ''
  ElMessage.success(`已添加「${name}」`)
}

/**
 * 取消登记 —— **不是删班**。
 *
 * 学生还在、记录还在，只是它不再算"我在名单里登记的班"。如果这个班还有学生，
 * 它照旧会以「未登记」的样子留在清单里（学生是真相），这也是为什么这个按钮
 * 不叫「删除」：一个叫删除的按钮把班删了、学生却还在，是最说不清的状态。
 */
async function unregisterClass(className) {
  try {
    await ElMessageBox.confirm(
      `「${className}」将不再算作你登记的班级。学生和记录都不会删，` +
      '如果这个班里还有学生，它会以「未登记」的样子继续留在清单里。',
      '取消登记',
      { type: 'warning', confirmButtonText: '取消登记', cancelButtonText: '保持登记' }
    )
  } catch (_) {
    return
  }
  const list = toClassNameList(store.settings?.classes).filter(c => c !== className)
  const info = { ...(store.settings?.classInfo || {}) }
  delete info[className]
  writeSettings({ classes: list, classInfo: info })
  ElMessage.success('已取消登记')
}

// 班级档案对话框
const classInfoOpen = ref(false)
// 键用 `notes` 不是 `note`：这里就是一条备注（与 Party 那个"说明 note 并存 notes"
// 的语义无关），单数 note 已被 enums.test.js ⑥ 那道棘轮禁掉——当初 org/graduate
// 就是因为写了 note 而读的时候读 notes，填了不显示。
const classInfoForm = reactive({ className: '', headTeacher: '', notes: '', tags: [] })

function openClassInfo(row) {
  const info = classInfoOf(store, row.className)
  Object.assign(classInfoForm, {
    className: row.className,
    headTeacher: info.headTeacher || '',
    notes: info.notes || '',
    tags: Array.isArray(info.tags) ? [...info.tags] : []
  })
  classInfoOpen.value = true
}

function saveClassInfo() {
  const name = classInfoForm.className
  if (!name) return
  const next = classInfoPatch(store, name, {
    headTeacher: classInfoForm.headTeacher.trim(),
    notes: classInfoForm.notes.trim(),
    tags: classInfoForm.tags
  })
  // 顺手把"还没登记但填了档案"的班登记进来 —— 用户在这个框里填了班主任，
  // 意思显然是他管这个班，不该还要他再去点一次「添加班级」。
  const list = toClassNameList(next.classes)
  const classes = list.includes(name) ? list : [...list, name]
  writeSettings({ classes, classInfo: next.classInfo })
  classInfoOpen.value = false
  ElMessage.success('班级档案已保存')
}

/**
 * 身份卡上的「去班级清单 ▸」：滚到班级那张卡。
 *
 * 批次九之前这两张卡分属两栏，所以"先切栏"是**必须**的一步（班级卡当时在另一个
 * v-show 的 section 里，display:none 的元素 scrollIntoView 什么也不会做）。
 * 现在两栏并成了「基本信息」的同一屏，这一步从"必须"变成"保证"：地址栏跟着
 * 走到 tab=profile、刷新后仍停在这一栏。
 * `nextTick` 不能省 —— 爬完路由才轮到滚，`scrollIntoView` 必须排在它之后。
 */
async function focusClassCard() {
  await router.replace({ query: { ...route.query, tab: 'profile' } })
  await nextTick()
  const el = classCardEl.value?.$el || classCardEl.value
  if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

onMounted(async () => {
  const saved = store.settings
  if (saved) {
    Object.assign(settingsForm, {
      school: saved.school || '',
      department: saved.department || '',
      userName: saved.userName || saved.counselor || '',
      userGender: saved.userGender === '女' ? '女' : '男',
      grade: toArr(saved.grade),
      semesterLabel: saved.semesterLabel || '',
      semesterStart: saved.semesterStart || '',
      psychPeriod: saved.psychPeriod || 'month'
    })
    logsRetentionDays.value = Number(saved.logsRetentionDays) || LOG_RETENTION_DEFAULT
    feedbackEmail.value = String(saved.feedbackEmail || DEFAULT_FEEDBACK_EMAIL)
  }
  appVersion.value = await getAppVersion()
  // 默认备份目录由主进程决定（userData/backups），要问一次才显示得出来。
  // 分隔符跟随主进程返回的路径本身，不写死 —— Windows 下显示成反斜杠才像用户认识的那个路径。
  const base = await getUserDataPath()
  if (base) defaultBackupDir.value = base + (base.includes('\\') ? '\\' : '/') + 'backups'
  // 路径先拿到手（默认备份目录已经问过一次），明细另外问一次 —— 统计要递归走目录，
  // 比取一个字符串慢得多，不该拖住上面那行"路径已经显示出来"这件事。
  userDataPath.value = base || ''
  loadStorageInfo()
  // 更新前备份列表（批次六 · 8a）。同样只在桌面端有这条通道，浏览器模式下函数自己会返回。
  loadPreUpdateBackups()
  // 迁移前留底（批次六 · 8c）。落点在评审 0.4 换成了 IndexedDB，已经是异步读；
  // 启动时 prime 过一次，这里补读一次只是为了覆盖「缓存还没就绪」的窗口。
  await loadMigrationBackup()
  // 身份表单初始化完毕，之后才允许即改即存（2.3.4）
  profileFormReady = true
})

function saveSettings(silent = false) {
  const merged = { ...store.settings, ...settingsForm }
  // 兼容旧键：姓名统一存 userName
  if (merged.userName) merged.counselor = merged.userName
  store.settings = merged
  store.markDirty('settings')
  if (!silent) ElMessage.success('设置已保存')
}

// ===== 即改即存（2.3.4）：基本信息卡改动后 500ms 自动落盘，不再点「保存」 =====
let profileFormReady = false
let profileSaveTimer = null
watch(settingsForm, () => {
  if (!profileFormReady) return
  clearTimeout(profileSaveTimer)
  profileSaveTimer = setTimeout(() => saveSettings(true), 500)
}, { deep: true })

// 毕业归档的逻辑 2026-10-06 搬到了 components/student/GraduateArchiveDialog.vue
// （入口在「往届毕业生」页）。

function handlePrefChange(pref) {
  // 不弹提示：整屏配色立刻变就是反馈本身
  applyPref(pref)
}

// 启动动画开关（阶段 D；J1 起语义变化）：动画只在**首次安装第一次打开**时播一次，
// 这个开关只决定允不允许那一次。键与读取逻辑收在 utils/startupFlow.js（单一真源）。
/**
 * 演示模式（第 6 期）。
 *
 * 用**带 setter 的 computed** 而不是 ref + change 处理器：开关的真实来源只有
 * `settings.demoMode` 一处，界面只是它的一个投影 —— 两处状态迟早会不一致。
 *
 * 存在 settings 而不是 localStorage：它是「这份数据怎么被展示」的一部分，
 * 跟着备份一起走；也让每个导出点读同一个源，而不是各自去读一个 localStorage 键。
 */
const demoMode = computed({
  get: () => demoModeOn(store.settings),
  set: (v) => {
    store.settings = { ...store.settings, demoMode: !!v }
    store.markDirty('settings')
  }
})

/**
 * AI 思考（阶段 3）：复杂问题先让本地模型多想一遍，**默认开**。
 *
 * 读法与 chatSession.agentPriorityEnabled 一字不差（`!== false`）—— 老用户库里没有这个键，
 * 缺省必须是"开"：写成 `!!settings.aiAgentPriority` 会让所有老用户默认关着，
 * 那这个功能就等于没上线。
 */
const agentFirst = computed({
  get: () => store.settings?.aiAgentPriority !== false,
  set: (v) => {
    store.settings = { ...store.settings, aiAgentPriority: !!v }
    store.markDirty('settings')
  }
})

/**
 * AI 记忆（第 4 期 4c）：查看 / 单条删除 / 清空。
 *
 * 分组与排序的**口径**在 utils/ai/memory.js 的 groupMemory 里（有测试）——
 * 写在组件里就成了第二份口径。这里只负责把它接上界面与 store。
 *
 * 写入一律走 store.settings + markDirty('settings')：memory 是「这份数据的一部分」，
 * 跟着备份一起走，不能直接改进 localStorage。
 */
const aiMemory = computed(() => readMemory(store.settings))
const memoryGroups = computed(() => groupMemory(aiMemory.value))
const memoryCount = computed(() => aiMemory.value.items.length)

function writeMemoryBack (next) {
  store.settings = writeMemory(store.settings, next)
  store.markDirty('settings')
}

function forgetMemoryItem (kind, value) {
  writeMemoryBack(forget(aiMemory.value, kind, value))
}

async function clearAllMemory () {
  try {
    await ElMessageBox.confirm(
      '清空之后，助手不再记得你常问的班级与关注的学生（这不会动任何学生数据）。',
      '清空 AI 记忆',
      { type: 'warning' }
    )
  } catch (_) {
    return
  }
  writeMemoryBack(clearMemory())
  ElMessage.success('已清空 AI 记忆')
}

const startupAnim = ref(readStartupAnimPref())
function onStartupAnimChange(v) {
  try {
    localStorage.setItem(STARTUP_ANIM_KEY, v ? 'on' : 'off')
  } catch (_) { /* 隐私模式写不进：当次会话仍生效 */ }
}

// ===== 界面锁（2.4）=====
/**
 * 界面锁设置卡。
 *
 * 这一小块之所以存在：界面锁原先**只在首启那一次能设**，跳过之后永久没有入口，
 * 设了也没法改/没法关，忘了 PIN 更是彻底无解（LockScreen 里那句
 * 「跳过后随时可在『设置 → 应用锁』里再开」是个从来没实现过的承诺）。
 *
 * 三条纪律：
 *   · 状态只信主进程（`lock:get`）—— 哈希/盐一概不在渲染层；
 *   · **找回码明文只出现一次**：主进程只在签发那一刻返回它，之后只剩哈希。
 *     所以拿到就立刻显示、并明确告诉用户"只显示这一次"；
 *   · 主进程返回的 `lockedFor`（退避）要如实显示成"还要等多少秒"，
 *     不能一律说成"PIN 不正确"—— 那样用户会以为是自己记错了。
 */
const lockState = ref({ pinSet: false, onboarded: false, hasRecovery: false })
/** 自动上锁策略的本地镜像（J2）：来源是主进程 lock.json（见 refreshLockState） */
const lockPolicy = ref({ startupLock: true, lockOnResume: true, idleMinutes: 10 })
const lockForm = ref({ mode: '', currentPin: '', pin: '', pin2: '', error: '', busy: false })
const lockIssuedCode = ref('')
const lockNameDraft = ref(String((store.settings && store.settings.lockName) || ''))

async function refreshLockState() {
  try {
    const st = await getLockState()
    lockState.value = {
      pinSet: !!st.pinSet,
      onboarded: !!st.onboarded,
      hasRecovery: !!st.hasRecovery
    }
    // 自动上锁策略（J2）：主进程 lock.json 是唯一真源，这里只做显示与编辑
    if (st.policy) lockPolicy.value = { ...lockPolicy.value, ...st.policy }
  } catch (_) { /* 浏览器预览：保持"未开启"，下面的按钮点了会如实报错 */ }
}

/** 自动上锁策略（J2）：改动即保存到主进程（触发判定在主进程侧现读现用） */
async function saveLockPolicy() {
  const r = await setLockPolicy({ ...lockPolicy.value })
  if (r && r.ok) {
    lockPolicy.value = { ...lockPolicy.value, ...(r.policy || {}) }
    ElMessage.success('自动锁定设置已保存')
  } else {
    ElMessage.error('保存失败，请重试')
  }
}

/** 启动画面上的称呼（只作标识、不参与鉴权，与首启那个输入框同一份数据） */
function saveLockName() {
  const n = String(lockNameDraft.value || '').trim()
  if (String(store.settings?.lockName || '') === n) return
  store.settings = { ...store.settings, lockName: n }
  store.markDirty('settings')
  ElMessage.success(n ? `启动画面会称呼你「${n}」` : '已清空启动画面的称呼')
}

function openLockForm(mode) {
  lockForm.value = { mode, currentPin: '', pin: '', pin2: '', error: '', busy: false }
}
function closeLockForm() {
  lockForm.value = { mode: '', currentPin: '', pin: '', pin2: '', error: '', busy: false }
}

/** 主进程的 reason → 一句人话（别把实现层的原因码丢给用户） */
function lockReasonText(reason, fallback) {
  if (reason === 'invalid') return 'PIN 需为 4-6 位数字'
  if (reason === 'current-pin') return '当前 PIN 不正确'
  if (reason === 'no-electron') return '网页预览模式没有界面锁'
  return fallback
}

/** 退避：主进程连错多次后会拒一段时间，必须说出来（否则用户以为密码错了） */
function lockLockedText(res) {
  const sec = Number(res && res.lockedFor) || 0
  return sec > 0 ? `连续输错太多次，请等 ${sec} 秒后再试` : ''
}

async function submitLockForm() {
  const f = lockForm.value
  const isSet = f.mode === 'set' || f.mode === 'change'
  if (isSet) {
    if (!/^\d{4,6}$/.test(f.pin)) { f.error = 'PIN 需为 4-6 位数字'; return }
    if (f.pin !== f.pin2) { f.error = '两次输入不一致，请重来'; return }
  }
  // 换 PIN 与关锁都要先验旧 PIN（主进程还会再验一遍，见 lockStore）
  if (f.mode !== 'set' && !/^\d{4,6}$/.test(f.currentPin)) { f.error = '请填当前 PIN'; return }

  f.busy = true
  f.error = ''
  try {
    const r = f.mode === 'clear'
      ? await clearLockPin(f.currentPin)
      : await setLockPin(f.pin, f.mode === 'change' ? f.currentPin : undefined)
    if (r && r.ok) {
      // 签发的新找回码：当场显示（主进程只在这一刻给得出来）
      lockIssuedCode.value = r.recoveryCode || ''
      await refreshLockState()
      closeLockForm()
      ElMessage.success(f.mode === 'clear' ? '界面锁已关闭' : (f.mode === 'change' ? 'PIN 已修改' : '界面锁已开启'))
      return
    }
    f.error = lockLockedText(r) || lockReasonText(r && r.reason, '操作失败，请重试')
  } catch (e) {
    f.error = `操作失败：${(e && e.message) || e}`
  } finally {
    lockForm.value.busy = false
  }
}

/** 和设置页其它卡一样：进页面就把真实状态拉一次（别显示上一次会话的旧状态） */
refreshLockState()

// 导出/导入流程统一在 utils/backupFlow.js（含加密、口令、落盘等待），
// 此前本页与备份页各写一份，正是"字段集不一致 + 导入不落盘"两个缺陷的来源。
function exportData() {
  return exportBackupFlow(store)
}

function exportEncryptedData() {
  return exportBackupFlow(store, { encrypted: true })
}

function importData() {
  return importBackupFlow(store)
}

// ===== 数据与存储（批次五 · 7b）=====
const storageInfo = ref(null)
const storageBusy = ref(false)
const storageError = ref('')
/** userData 绝对路径。即使明细统计失败也要显示得出路径 —— 它是这张卡最要紧的一行。 */
const userDataPath = ref('')

const storagePathText = computed(() => storageInfo.value?.userDataDir || userDataPath.value || '')

/**
 * 目录名 → 人话。**认不出来就原样显示目录名**，不猜 ——
 * 这些名字来自 Electron 自己的约定与本应用的落点，谁也不能保证下次升级不多出一个。
 * 编一个像模像样的中文名比显示原名更糟：用户到时候按这个名字去资源管理器里找，找不到。
 */
const STORAGE_LABELS = {
  IndexedDB: '业务数据',
  'Local Storage': '浏览器本地存储',
  'Session Storage': '会话存储',
  models: '本地模型文件',
  backups: '自动备份',
  diagnostics: '运行报告',
  logs: '操作记录',
  'Crashpad': '崩溃收集',
  'blob_storage': '临时文件'
}
function storageLabel(name) {
  return STORAGE_LABELS[name] || name
}

async function loadStorageInfo() {
  if (!isElectronMode) return
  storageBusy.value = true
  storageError.value = ''
  try {
    const r = await getStorageInfo()
    if (r && r.ok) {
      storageInfo.value = r
    } else {
      // 失败时**清掉旧明细**：留着上一轮的体积数字，等于把过期数据当现在的显示
      storageInfo.value = null
      if (r && r.userDataDir) userDataPath.value = r.userDataDir
      storageError.value = (r && r.error) || '读取数据目录失败'
    }
  } catch (e) {
    storageInfo.value = null
    storageError.value = `读取数据目录失败：${(e && e.message) || e}`
  } finally {
    storageBusy.value = false
  }
}

/** 打开数据目录。主进程的 shell.openPath 失败时返回错误字符串（成功返回空串），要如实报出来。 */
async function openDataDir() {
  const dir = storagePathText.value
  if (!dir) return
  try {
    const err = await openPath(dir)
    if (err) ElMessage.error(`打开文件夹失败：${readableIpcError(err)}`)
  } catch (e) {
    ElMessage.error(`打开文件夹失败：${readableIpcError(e)}`)
  }
}

// ===== 自动备份（F1 目录 / F2 固定入口 / F5 失败可见）=====
const backupBusy = ref(false)
const defaultBackupDir = ref('')

const hasCustomBackupDir = computed(() => !!store.settings?.backupDir)
/** 展示用路径：用户选过就显示它，否则显示真实的默认目录（而不是一句"默认"） */
const backupDirDisplay = computed(() =>
  store.settings?.backupDir || defaultBackupDir.value || '应用数据目录下的 backups 文件夹'
)

/**
 * 备份状态一行 —— F5 的落点。
 *
 * 判定与首页卡片（useDashboard.backupStatus）保持一致：只有**失败晚于最后一次成功**
 * 才算"现在没有可用的新备份"。用户手动导出成功不算数，那只说明他存出去了一个文件，
 * 不代表自动备份写进得去那个目录。
 */
const backupState = computed(() => {
  const s = backupStateOf(store.settings)

  if (s.failing) {
    const base = s.everSucceeded ? `上次成功：${relativeTime(s.lastBackupAt)}` : '从未成功备份过'
    return { tone: 'fail', text: `上次自动备份：失败 ❌ ${s.error || '未知原因'}（${base}）` }
  }
  if (!s.everSucceeded) {
    // 指向的按钮得是**卡面上真看得见**的那一个：批次六把原先那排平铺的按钮收进
    // 「详情与更多操作」之后，这句话还在说"点上面的「立即备份一次」"—— 那个按钮
    // 已经折起来了，人照着点只会找不到（截图复查抓到的）。
    return { tone: 'idle', text: '上次自动备份：还没备份过 —— 距上次成功超过 7 天会自动备份；想现在留一份，点上面的「备份到文件」' }
  }
  return { tone: 'ok', text: `上次自动备份：${relativeTime(s.lastBackupAt)} ✅` }
})

async function chooseBackupDir() {
  const r = await chooseBackupDirNative()
  if (r?.canceled) return
  if (!r?.ok) {
    ElMessage.error(`无法使用该目录：${r?.error || '未知原因'}`)
    return
  }
  store.settings = { ...store.settings, backupDir: r.dir }
  store.markDirty('settings')
  ElMessage.success(`备份目录已改为：${r.dir}`)
}

/**
 * 恢复默认备份目录。
 *
 * 补二次确认（批次九）：它就在「选择目录」旁边，误点一下备份位置就换了，
 * 而用户看不出发生了什么（提示只有一行 toast）。
 * 说明里必须写清**已有的备份文件不会动** —— 不写的话，看到"恢复默认"
 * 很容易理解成"清掉现在这个目录里的东西"。
 */
async function resetBackupDir() {
  try {
    await ElMessageBox.confirm(
      '备份目录会回到默认位置。已经备份好的文件仍留在原来的文件夹里，不会被删除；' +
      '以后新的自动备份会写到默认位置。',
      '恢复默认备份目录',
      { type: 'warning', confirmButtonText: '恢复默认', cancelButtonText: '取消' }
    )
  } catch (_) {
    return // 取消：什么都不做
  }
  const next = { ...store.settings }
  delete next.backupDir
  store.settings = next
  store.markDirty('settings')
  ElMessage.success('已恢复为默认备份目录')
}

/**
 * 立刻备份一次。
 * 存在的理由就是 F5：失败了要能**马上重试**，而不用等下一次启动；
 * 换完目录也该有个当场验证"这个盘真的写得进去"的手段。
 */
async function runBackupNow() {
  backupBusy.value = true
  try {
    const r = await autoBackupFlow(store)
    if (r?.ok) {
      ElMessage.success(`已备份到：${r.path}`)
      return
    }
    if (r?.canceled) return
    ElMessage.error(`备份失败：${r?.error || '未知原因'}`)
  } catch (e) {
    ElMessage.error(`备份失败：${e?.message || e}`)
  } finally {
    backupBusy.value = false
  }
}

// ===== 数据迁移（批次六 · 8c）=====
//
// 7c 每次启动都会检查数据结构版本，但结论只以一句错误字符串的形式留在 store 里：
// 成没成之外的东西全丢了，而"没出错"其实混着三种完全不同的事（压根不用迁 /
// 补了个版本号 / 真搬过字段）。这里把 migrationResult 的 kind 原样翻成人话。
//
// 「迁移前留底」那一块是 7c 的另一半：写进 localStorage 之后就没有任何出口，
// 用户既看不见也拿不走。现在能给出去。
const migrationChecking = ref(false)
const backupExporting = ref(false)
// 先用**模块缓存**同步取一次（启动时 primeMigrationBackup 已经读过）：整张卡出
// 不出现就取决于它，留到挂载后再读会先画出一张卡、再把它抹掉 —— 那一闪比不显示
// 更让人犯嘀咕。缓存还没就绪时是 null，onMounted 里会补读一次。
// 落点在评审 0.4 从 localStorage 换成了 IndexedDB（见 utils/migrationBackup.js）。
const migrationBackup = ref(peekMigrationBackupInfo())   // 形状见 migrationBackupInfo 的三种失败

/** 本机数据的版本号，能说出来才说 —— 说不出来时宁可不显示，也不显示个猜的。
 *  `from` 为 0 是"连版本都读不出来"（`unreadable` 那一支），不叫 v0。 */
const dataVersionText = computed(() => {
  const r = store.migrationResult
  if (!r || !r.from) return ''
  return `v${r.from}`
})

/**
 * 迁移结论 → 一句话。
 *
 * `migrationResult` 为 null 有两种可能：全新安装（没有数据，压根没跑），
 * 或者这个页面比 store 先渲染出来。两者都**不能**说成"已是最新版本" ——
 * 那是替一个还没跑过的检查下结论。
 */
const migrationSummary = computed(() => {
  const r = store.migrationResult
  if (!r) {
    // 数据库还没装载完就说"没有数据"是替一个没跑过的检查下结论 ——
    // 深链接直接进设置页时就会这样（App.vue 的 initStore 还在途）。
    if (!store.dbReady) return '正在检查数据结构版本…'
    return '这台机器上还没有数据，启动时不需要检查数据结构版本。录入第一条数据后，这里会记录每次启动的检查结果。'
  }
  const at = relativeTime(r.at)
  // 说「最近一次检查」而不是「上次启动」：这张卡上有一颗「重新检查」，
  // 点过之后结论就不是"启动时那次"了 —— 一个会当场被自己拆穿的措辞。
  if (r.kind === 'none') return `最近一次检查（${at}）：数据结构已经是 v${r.to}，不需要升级。`
  if (r.kind === 'stamped') return `最近一次检查（${at}）给本机数据补上了版本号（v${r.to}）—— 这只是补个标记，数据本身一条都没动。`
  if (r.kind === 'migrated') {
    const steps = (r.steps || []).join('、')
    return `最近一次检查（${at}）把数据从 v${r.from} 升级到了 v${r.to}${steps ? `（${steps}）` : ''}。`
  }
  if (r.kind === 'ahead') return `最近一次检查（${at}）发现本机数据是更新版本的程序写入的 —— 数据没有被改动。`
  return `最近一次检查（${at}）的升级没有完成 —— 数据没有被改动。`
})

/** 没迁成的原因（空串 = 没出问题）。直接读 store 派生出来的那个，不另判一次。 */
const migrationProblem = computed(() => store.migrationError || '')

/**
 * 「数据迁移」这张卡要不要出现。
 *
 * 出场条件只有三个：迁出过问题、留底还在、或者留底读不出来（corrupt/unavailable）。
 * 都没有就整张卡不渲染 —— 从没迁过的机器（绝大多数）看到的只会是
 * "这台机器上还没有迁移前的留底"，那不是信息，是噪音。
 * `corrupt`/`unavailable` 必须算"要出现"：那是"磁盘上确实有一份、只是打不开"，
 * 跟"从来没留过"完全是两回事，不能因为 ok===false 就一起藏了。
 */
const showMigrationCard = computed(() => (
  !!migrationProblem.value || (!!migrationBackup.value && migrationBackup.value.reason !== 'none')
))

/** 卡片右上角的徽章。四种"没出问题"各有各的话，不合并成一个"正常"。 */
const migrationBadge = computed(() => {
  const r = store.migrationResult
  if (!r) return null
  if (r.kind === 'migrated') return { text: '已升级', cls: 'card-badge--warn' }
  if (r.kind === 'stamped') return { text: '已补版本号', cls: 'card-badge--warn' }
  if (r.kind === 'none') return { text: '不需要升级', cls: '' }
  return { text: '未完成', cls: 'card-badge--danger' }
})

async function loadMigrationBackup() {
  migrationBackup.value = await migrationBackupInfo()
}

/**
 * 「重新检查 / 重试迁移」—— 同一条路：清掉在途 Promise，让 store 从磁盘重读一遍。
 *
 * **先把内存里的改动写下去**：这一步会整体覆盖内存里的所有集合，
 * 没写下去的编辑会当场消失。写不下去就干脆不重来 —— 少一个版本号，
 * 好过丢掉用户刚录入的东西。
 */
async function recheckMigration() {
  migrationChecking.value = true
  try {
    try {
      await store.flushNow()
    } catch (e) {
      ElMessage.error(`没能先保存当前改动（${readableIpcError(e)}），已取消重新检查 —— 现在重来会丢掉这些改动`)
      return
    }
    await store.retryMigration()
    loadMigrationBackup()
    if (store.migrationError) ElMessage.error('迁移仍未完成，原因见上方提示')
    else ElMessage.success('已重新检查，数据结构版本是最新的')
  } finally {
    migrationChecking.value = false
  }
}

async function exportMigrationBackup() {
  backupExporting.value = true
  try {
    await exportMigrationBackupFlow()
  } finally {
    backupExporting.value = false
  }
}

/** 清除留底。不可撤销，所以要问一次，并且说清"清了就没了"。 */
async function clearMigrationBackupAsk() {
  try {
    await ElMessageBox.confirm(
      '清掉之后，这次升级之前的原样数据在本机就再也找不到了。'
      + '如果只是想省点空间，建议先「导出备份」存成文件再清。确定清除吗？',
      '清除升级前的自动备份',
      { type: 'warning', confirmButtonText: '确定清除', cancelButtonText: '取消' }
    )
  } catch (_) {
    return
  }
  if (await clearMigrationBackup()) {
    loadMigrationBackup()
    ElMessage.success('已清除迁移前的留底')
  } else {
    // 清不掉也要如实说 —— 否则用户以为清了，下次打开设置页它又在那儿
    ElMessage.error('清除失败：本机存储用不了（可能是隐私模式或磁盘只读）')
  }
}

// ===== 更新前备份与回滚（批次六 · 8a）=====
//
// 「更新前自动留一份 + 出问题能回到更新之前」。列表本身只有文件名、版本、日期、
// 体积（主进程 stat 就有，不用读文件）；**里面到底有多少学生、多少条记录**
// 要到点「回滚到这份」时才读出来 —— 那一刻的确认框里会列出全部栏目与条数
// （复用导入前那份报告），那一屏才是真正让人看清楚"这一份是什么"的地方。
const preUpdate = ref(null)        // null = 还没问过；{ ok, dir, items, keepMax, ... }
const preUpdateBusy = ref(false)
const preUpdateError = ref('')
const rollingBack = ref('')        // 正在回滚的那一份文件名（按钮转圈用）
// 批次六：列表默认收起。卡面留一行"有 N 份更新前备份 ▸"，因为它才是
// "更新出问题后能不能回到从前"这件事在页面上的唯一提示 ——
// 折进详情里就等于告诉用户"这台机器上没有后路"。
const preUpdateOpen = ref(false)

const preUpdateLabel = computed(() => {
  // 还不知道有几份时用中性说法，别先说"还没有"再改成"有 3 份"
  // —— 那一下闪烁读起来像"刚才那份备份丢了"。
  if (preUpdateBusy.value && !preUpdate.value) return '更新前备份：读取中…'
  const n = preUpdate.value?.items?.length || 0
  if (!n) return '更新前备份：还没有'
  return `更新前备份：有 ${n} 份 ${preUpdateOpen.value ? '▴' : '▾'}`
})

function togglePreUpdate() {
  preUpdateOpen.value = !preUpdateOpen.value
}

async function loadPreUpdateBackups() {
  if (!isElectronMode) return
  preUpdateBusy.value = true
  preUpdateError.value = ''
  try {
    const r = await listPreUpdateBackups()
    if (r.ok) {
      preUpdate.value = r
    } else {
      // 失败时清掉旧列表：留着上一轮的几份，用户会以为它们还在、可以回滚
      preUpdate.value = null
      preUpdateError.value = r.error || '读取更新前备份失败'
    }
  } finally {
    preUpdateBusy.value = false
  }
}

/** 20261005 → 2026-10-05。解不出来就原样显示，不猜一个日期出来。 */
function preUpdateDateText(date) {
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(String(date || ''))
  return m ? `${m[1]}-${m[2]}-${m[3]}` : String(date || '')
}

/** 文件名里那个版本是**被替换掉的那一版**，所以读作"v1.2.0 更新之前" */
function preUpdateVersionText(version) {
  const v = String(version || '')
  return !v || v === 'unknown' ? '版本未知' : `v${v} 更新之前`
}

async function rollbackTo(item) {
  rollingBack.value = item.name
  try {
    const r = await rollbackFromPreUpdate(store, item.name)
    // 取消不算失败，不必提示；成功的话回到更新前那份数据了，列表也要刷一次
    // —— 回滚会整体换掉 settings，而列表里的可见性并不依赖它，真正要刷的是
    // "回滚之后数据变了"这件事在页面上的其它数字（学生数等由 store 驱动，自动跟）。
    if (r.ok) loadPreUpdateBackups()
  } finally {
    rollingBack.value = ''
  }
}

/**
 * 导出诊断信息：把"界面侧"的这一小半交给主进程，主进程补齐环境与目录占用，
 * 写成 txt 落在 userData/diagnostics/，然后打开所在目录让用户自己拖出来。
 *
 * 只传计数与错误摘要，不传任何学生数据正文 —— 这份文件是要发给别人的。
 */
async function exportDiagnosticsInfo() {
  try {
    const counts = {}
    for (const [k, v] of Object.entries(dataStats.value)) counts[k] = v
    const r = await exportDiagnostics({
      version: appVersion.value,
      route: route.path,
      storage: storageStatus.value,
      counts,
      errors: getRuntimeErrors()
    })
    if (!r?.ok) {
      ElMessage.error(`导出失败：${r?.error || '非桌面端环境'}`)
      return
    }
    await openPath(r.dir)
    ElMessage.success('诊断信息已导出，并打开所在目录')
  } catch (e) {
    ElMessage.error(`导出失败：${e?.message || e}`)
  }
}

/* ── 帮助与反馈（批次四 · 4B / 4C） ─────────────────────────────── */

const feedbackVisible = ref(false)
const feedbackEmail = ref(DEFAULT_FEEDBACK_EMAIL)

function saveFeedbackEmailDirect() {
  const email = String(feedbackEmail.value || '').trim()
  feedbackEmail.value = email
  store.settings = { ...store.settings, feedbackEmail: email }
  store.markDirty('settings')
  ElMessage.success(email ? '接收邮箱已保存' : '已清空接收邮箱（反馈无法直发）')
}

/* ── AI 回答反馈记录（2.3.1） ──────────────────────────────────── */

const feedbackList = computed(() => {
  const list = Array.isArray(store.settings.feedbackList) ? store.settings.feedbackList : []
  return list.slice().reverse()
})

function formatFeedbackTime(t) {
  if (!t) return ''
  const d = new Date(t)
  const pad = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function removeFeedback(f) {
  const list = Array.isArray(store.settings.feedbackList) ? store.settings.feedbackList : []
  store.settings = {
    ...store.settings,
    feedbackList: list.filter(x => !(String(x.id) === String(f.id) && x.time === f.time))
  }
  store.markDirty('settings')
  ElMessage.success('已撤回这条标记')
}

async function copyFeedbackJson() {
  try {
    await navigator.clipboard.writeText(JSON.stringify(feedbackList.value, null, 2))
    ElMessage.success('已复制 JSON，可粘贴给开发者做回归用例')
  } catch (e) {
    ElMessage.error(`复制失败：${(e && e.message) || e}`)
  }
}

/** 隐藏入口：连点版本号 5 次解锁。解锁状态只存在内存里（重开又藏起来） */
const advancedUnlocked = ref(false)
const TAPS_TO_UNLOCK = 5
let versionTaps = 0

function tapVersion() {
  versionTaps += 1
  if (versionTaps >= TAPS_TO_UNLOCK && !advancedUnlocked.value) {
    advancedUnlocked.value = true
    ElMessage.success('高级入口已解锁')
  }
}

/** 反馈对话框里自动填的那一段环境信息（都是应用自己知道的，不让用户手打） */
const feedbackAppInfo = computed(() => ({
  应用版本: `v${appVersion.value}`,
  档位: tierStore.tierLabel,
  运行环境: isElectronMode ? 'Electron 桌面端' : '浏览器',
  当前页面: route.path
}))

function openFeedback() {
  feedbackVisible.value = true
}

/**
 * 反馈对话框里的邮箱改完写回设置（批次六：输入框从设置页搬进了对话框）。
 * 这里同时更新本地的 feedbackEmail —— 它既是对话框 :email 的来源，
 * 也是"值没变就别吭声"的比较对象；只写 store 的话，下次打开对话框
 * 会拿旧 prop 把用户刚填的地址覆盖回去。
 */
function saveFeedbackEmail(v) {
  const email = String(v || '').trim()
  if (email === feedbackEmail.value) return
  feedbackEmail.value = email
  store.settings = { ...store.settings, feedbackEmail: email }
  store.markDirty('settings')
  ElMessage.success(email ? '接收邮箱已保存' : '已清空接收邮箱（只能用「保存反馈包」）')
}


/** 反馈对话框的「保存反馈包」（4B 的备选通道）：反馈 + 截图 + 诊断信息一个 zip */
async function saveFeedbackPackage({ text, screenshots, includeDiagnostics }) {
  const r = await exportDiagnosticPackage(buildDiagnosticsPayload({
    store,
    routePath: route.path,
    tierLabel: tierStore.tierLabel,
    activated: tierStore.activated,
    feedback: { text, screenshots, includeDiagnostics: includeDiagnostics !== false }
  }))
  if (r?.ok) await openPath(r.dir)
  return r
}

async function factoryReset() {
  // 先把"会清什么 / 会留什么"从主进程取回来（清单本体在 appIpc，界面只显示）——
  // 原先只有一句"清除所有数据，此操作不可撤销"，而那句话**不准确**：备份、授权、
  // 模型、用户自己导进来的资料都留着。含糊的措辞让用户最需要重置时不敢按，
  // 或者按了之后以为附件也没了（审计 L2）。
  const info = await factoryResetInfo()
  const keepLine = info.keeps.length ? `\n\n会保留：${info.keeps.join('、')}。` : ''
  const clearLine = info.clears.length ? `\n\n会清除：${info.clears.join('、')}。` : ''
  // 只有「确认框」该被 catch 吞掉：用户点「取消」时 EP 会 reject，那是正常路径。
  try {
    await ElMessageBox.confirm(`恢复出厂${clearLine}${keepLine}\n\n此操作不可撤销，确定继续吗？`, '恢复出厂', {
      type: 'error',
      confirmButtonText: '确定恢复',
      cancelButtonText: '取消'
    })
  } catch (_) {
    return
  }

  // 三步的实际编排在 utils/factoryReset.js —— 抽出去是为了能单测「失败被如实收集」。
  // 这一段原先整个包在 try/catch 里，任何一步抛错都被吞掉：用户做的是不可逆操作，
  // 却什么都看不到（评审 0.2）。现在任何一项没做完都会弹出来。
  //
  // 清除浏览器存储必须走 store.destroyStorage()：它会先取消挂起的写入、关闭常开连接，
  // 再删除**正确的**库名（'edu-workbench-store'）。此前直接 deleteDatabase('edu-workbench')
  // —— 删错了库，且真实数据仍在，刷新后被 loadFromStorage 重新读回。
  const { failures } = await runFactoryResetSteps({
    isElectron: isElectronMode,
    resetElectron: factoryResetElectron,
    destroyStorage: () => store.destroyStorage({ clearAll: true }),
    clearSession: () => sessionStorage.clear()
  })

  if (failures.length) {
    // 不 reload：先让用户看见这份清单（reload 会把提示一起冲掉）。
    // 删不掉的通常是正被占用的文件，关掉应用再试一次多半就好了。
    await ElMessageBox.alert(
      '恢复出厂没有完全成功，以下 ' + failures.length + ' 项未完成：\n' + failures.join('\n') + '\n\n' +
        '可能有文件正被占用。关闭程序后重试一次通常就好了。',
      '恢复出厂未完全成功',
      { type: 'error', confirmButtonText: '知道了' }
    ).catch(() => {})
    return
  }

  location.reload()
}

function downloadTemplate() {
  // 与首页引导条、学生名单页对话框里的「下载导入模板」调同一个函数：
  // 三处各写一份 blob 下载，改一处忘一处时用户拿到的就是两种表头。
  if (downloadSheetTemplate(DATA_SHEETS.students)) ElMessage.success('模板已下载')
}
</script>

<style scoped>
.settings-view { max-width: 920px; margin: 0 auto; }
.settings-stack { display: flex; flex-direction: column; }

/* ===== 设置搜索（2.3.4）===== */
.settings-search { position: relative; max-width: 420px; margin-bottom: 14px; }
.settings-search__results {
  position: absolute; top: calc(100% + 4px); left: 0; right: 0; z-index: 30;
  max-height: 320px; overflow-y: auto;
  background: var(--card, #fff); border: 1px solid var(--line-2);
  border-radius: 10px; box-shadow: 0 12px 30px rgba(30,41,59,0.14);
  padding: 6px;
}
.settings-search__item {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  width: 100%; padding: 9px 12px; border: 0; border-radius: 8px;
  background: transparent; cursor: pointer; font: inherit; text-align: left;
}
.settings-search__item:hover { background: var(--accent-soft, rgba(107,138,255,0.12)); }
.settings-search__item-title { font-size: 14px; color: var(--text-1); }
.settings-search__item-tab { font-size: 12px; color: var(--text-3); flex: none; }
.settings-search__empty { padding: 12px; font-size: 13px; color: var(--text-3); text-align: center; }
/* 搜索命中：卡片短暂高亮提示"就是这里" */
.settings-card--flash { animation: settings-flash 2s ease; }
@keyframes settings-flash {
  0%, 60% { box-shadow: 0 0 0 3px var(--accent, #6B8AFF); }
  100% { box-shadow: none; }
}


/* ===== 上部导航栏 + 6 个栏目（批次六）=====
   原先是一个 el-tabs（常用设置 / 系统管理）—— 按"是哪一批加进来的"分屏，
   于是"系统管理"那一屏堆了十来张卡，想找备份得先猜它在哪一屏。
   现在按"用户想干什么"分栏，导航条画成一条分段控件。
   控件本体用 el-radio-group + el-radio-button（不是一堆自己写的 button）：
   选中态、键盘左右键切换、aria 语义都由 Element Plus 给，不用自己补。 */
.settings-nav {
  position: sticky; top: 0; z-index: var(--z-sticky);
  margin-bottom: 14px; padding: 8px 0;
  background: var(--bg);
}
.settings-nav__group { display: flex; flex-wrap: wrap; }
/* 每栏平分整条宽度。el-radio-button 默认按**内容宽度**排，于是「显示」只有 86px、
   「班级与学期」131px，整条控件的右端比下面那张卡片短一截 —— 截图里就是"导航条
   没跟卡片对齐"，而卡片之间是齐的（量过：920/920，六段却是 116/131/86/116/131/131）。
   批次九并成 4 栏之后这条规则更要紧（栏少了、每段更长，不等宽会更明显）。
   给每段 flex: 1 之后每栏等宽、右端与卡片齐平（窄窗口下先压缩、压不住再换行）。 */
.settings-nav__group :deep(.el-radio-button) { flex: 1 1 0; min-width: 0; }
.settings-nav__group :deep(.el-radio-button__inner) { width: 100%; white-space: nowrap; }
.settings-nav__ico { margin-right: 5px; }

/* 每栏是一段 v-show 的 section，**不是 v-if** —— 切栏不重建 DOM：
   班级档案填了一半、顺手去数据那栏看一眼再回来，填的东西还在。 */
.settings-pane { display: flex; flex-direction: column; }
/* 本地模型那一块自带 `max-width: 1200px; margin: 0 auto`（那是给 /models 整页居中用的）。
   在设置页里它是 `.settings-pane` 这个**纵向 flex** 的子项 —— 交叉轴上的 auto 外边距
   会让它不再拉伸、按内容宽度缩到 725px，比旁边的联网卡窄 195px（截图 + 量 rect 一起看出来的：
   net 920 / hub 725 / margin 左右各 97.5）。这里把它按普通子项铺满。 */
.settings-pane :deep(.model-hub) { max-width: none; margin: 0; }
.profile-card :deep(.el-collapse) { border: none; }
.profile-card :deep(.el-collapse-item__wrap) { border: none; }
.profile-collapse { margin-top: 14px; }
/* 折起来的那一行不给标题 —— 上面那条摘要本身就是开关（右端写着「编辑 ▸ / 收起 ▴」）。
   但 Element Plus 折叠项**默认永远画一条 header**，没标题就只剩一个孤零零的箭头，
   还会占出一条空荡荡的横条（截图里就是一块莫名的留白）。整条藏掉，动画照旧由
   el-collapse 的 v-model 驱动。 */
.profile-collapse :deep(.el-collapse-item__header) { display: none; }
.profile-brief--clickable { cursor: pointer; margin-bottom: 0; transition: box-shadow .2s, transform .15s; }
.profile-brief--clickable:hover { box-shadow: 0 2px 10px rgba(0,0,0,.05); }
.profile-brief--clickable:active { transform: scale(.995); }
.profile-brief__edit { margin-left: auto; font-size: 12.5px; color: var(--accent-ink); font-weight: 600; white-space: nowrap; flex-shrink: 0; }

/* 页头（.page-header / .page-title / .header-actions）由 styles/tokens.css 全局提供，
   这里不再重复声明 —— 抄多份必然漂移（本页此前与全局就不一致）。 */
.page-sub { font-size: 13px; color: var(--text-3); margin: 0; }

/* ===== 授权与升级（1.1；批次六压缩成一行）===== */
.badge-ok { color: var(--ok) !important; }
/* 一行状态：档位名大一点，后面跟着编号/有效期/剩余天数。
   基线对齐 —— 两个字号不同的词并排时，只有对齐基线才像同一行字。 */
.license-line { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; padding-bottom: 12px; }
.license-line__tier { font-size: 17px; font-weight: var(--weight-sb); color: var(--text-1); }
.license-line__meta { font-size: 12.5px; color: var(--text-2); }
.license-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.license-activate-btn { margin-bottom: 0; }
.license-dialog__tip { font-size: 12px; color: var(--text-3); margin-bottom: 10px; }
.license-dialog__error { font-size: 12px; color: var(--danger, #ea6668); margin-top: 8px; }

/* 卡底那一行「关于」：版本号 + 运行环境 + 数据在哪。
   批次 0 把左上角那句品牌语摘掉之后，它就落在这里 —— 想找版本号的人
   本来就会来设置里找，不必为它单开一张卡（原「应用信息」卡已撤）。 */
.about-line {
  margin-top: 14px; padding-top: 12px;
  border-top: 1px solid var(--line-2);
  font-size: 12px; color: var(--text-3); line-height: 1.8;
}
.about-line--adv { margin-top: 4px; padding-top: 0; border-top: none; }
.version-tap { cursor: default; user-select: none; }

.settings-card {
  margin-bottom: 16px;
  border-radius: 14px;
  border: 1px solid var(--line, rgba(0,0,0,.08));
  overflow: hidden;
}
.settings-card :deep(.el-card__header) {
  padding: 14px 18px;
  border-bottom: 1px solid var(--line-2, #f0f0f0);
  background: linear-gradient(180deg, var(--card-2, #fafafa), transparent);
}
.settings-card :deep(.el-card__body) { padding: 16px 18px 20px; }

.card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
/* .card-title 同样由全局提供（本页此前把字重写成了 700，与全局的 600 不一致）。 */
.card-badge {
  font-size: 11px; color: var(--accent-ink);
  background: var(--accent-soft, rgba(107,138,255,.1));
  border-radius: 99px; padding: 2px 10px;
}
/* 徽章只在"这次启动确实动过数据"或"没迁成"时才变脸。
   默认那条中性底色就是"检查过、什么也不用做" —— 它不需要再换一种说法。 */
.card-badge--warn { color: var(--warn-ink); background: var(--warn-soft); }
.card-badge--danger { color: var(--danger-ink); background: var(--danger-soft); }

/* ===== 身份信息概要条 ===== */
.profile-brief {
  display: flex; align-items: center; gap: 14px;
  padding: 14px 16px; margin-bottom: 16px;
  border-radius: 12px;
  background: linear-gradient(135deg, var(--accent-soft, rgba(107,138,255,.1)), rgba(34,211,238,.06));
  border: 1px solid var(--accent-line);
}
.profile-brief__avatar {
  width: 48px; height: 48px; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center;
  border-radius: 50%;
  background: linear-gradient(135deg, var(--accent, #6B8AFF), var(--signal, #22D3EE));
  color: #fff; font-size: 20px; font-weight: 700;
}
.profile-brief__info { min-width: 0; }
.profile-brief__name { font-size: 16px; font-weight: 700; color: var(--text-1); }
.profile-brief__meta { font-size: 12.5px; color: var(--text-2); margin-top: 2px; }
.profile-brief__scope { font-size: 12px; color: var(--accent-ink); margin-top: 3px; }

/* ===== 班级清单 ===== */
.card-hint {
  font-size: 12.5px; color: var(--text-3); line-height: 1.7;
  margin: -4px 0 14px;
}
/* ===== 反馈收件与发送（1.4） ===== */
.fb-divider { margin: 14px 0; }
.feedback-config .config-title { font-size: 13px; font-weight: 600; color: var(--text-1); margin-bottom: 12px; }
.feedback-config .config-form { max-width: 520px; }
.feedback-config .config-form :deep(.el-form-item) { margin-bottom: 14px; }
.feedback-config .config-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.feedback-config .config-row .el-form-item { width: 100%; }
/* AI 回答反馈记录（2.3.1） */
.fb-list { display: flex; flex-direction: column; gap: 8px; margin-bottom: 12px; }
.fb-item {
  padding: 10px 12px; border-radius: var(--r-sm, 10px);
  background: var(--card-2, #fafafa); border: 1px solid var(--line, #e5e7eb);
}
.fb-item__head { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }
.fb-item__mark {
  font-size: 11px; font-weight: 600; padding: 1px 8px; border-radius: 999px;
  color: #fff;
}
.fb-item__mark--useful { background: #52C41A; }
.fb-item__mark--wrong { background: #EA6668; }
.fb-item__time { font-size: 12px; color: var(--text-3); flex: 1; }
.fb-item__q { font-size: 13px; color: var(--text-1); font-weight: 500; }
.fb-item__a {
  margin-top: 4px; font-size: 12px; color: var(--text-3); line-height: 1.5;
  display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden;
}
.fb-empty { font-size: 13px; color: var(--text-3); padding: 6px 0; }
.class-rows { display: flex; flex-direction: column; gap: 4px; margin-bottom: 14px; }
.class-row {
  display: flex; align-items: center; gap: 10px;
  padding: 9px 12px; border-radius: var(--r-sm, 10px);
  background: var(--card-2, #fafafa);
}
.class-row__main { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.class-row__name { font-size: 14px; font-weight: 600; color: var(--text-1); }
/* 「未登记」= 学生表里冒出来的班名，还没被认领。用警示色而不是灰：
   它是"要不要把它算成我的班"这个问题本身，不是一条说明。 */
.class-row__tag {
  font-size: 11px; padding: 1px 8px; border-radius: 99px;
  color: var(--warn-ink); background: var(--warn-soft);
}
.class-row__meta { font-size: 12px; color: var(--text-3); }
.class-row__count { font-size: 12.5px; color: var(--text-2); white-space: nowrap; }
.class-row__ops { display: flex; align-items: center; gap: 2px; }
.class-rows__empty { font-size: 12.5px; color: var(--text-mute); padding: 10px 2px; }
.class-add { display: flex; gap: 8px; }
.class-add__input { max-width: 320px; }

/* 身份表单里那条只读的「管理班级」（编辑入口在班级清单卡） */
.form-readonly {
  display: inline-flex; align-items: center; gap: 6px;
  font-size: 13px; color: var(--text-2);
}

/* ===== 表单 ===== */
.settings-form :deep(.el-form-item) { margin-bottom: 16px; }
.settings-form :deep(.el-form-item__label) { font-size: 13px; color: var(--text-2); font-weight: 500; }
.form-tip { font-size: 12px; color: var(--text-3); margin-top: 6px; line-height: 1.6; }

.save-btn { min-width: 220px; margin-top: 2px; }

/* ===== 摸排周期 ===== */
.psych-options :deep(.el-radio-button__inner) { padding: 9px 14px; }

/* ===== 显示模式卡片化 ===== */
.theme-options { display: flex; gap: 10px; width: 100%; }
.theme-options :deep(.el-radio-button) { flex: 1; }
.theme-options :deep(.el-radio-button__inner) {
  width: 100%; padding: 10px 0; border-radius: 10px !important;
  border: 1px solid var(--line, rgba(0,0,0,.1)) !important;
  box-shadow: none !important;
  font-size: 13px; font-weight: 500;
  display: flex; justify-content: center;
}
.theme-opt { display: flex; align-items: center; gap: 6px; }
.theme-opt__icon { font-size: 16px; }
.theme-options :deep(.el-radio-button__inner:hover) { color: var(--accent, #6B8AFF); }
.theme-options :deep(.el-radio-button.is-active .el-radio-button__inner) {
  background: linear-gradient(135deg, var(--accent, #6B8AFF), var(--signal, #22D3EE));
  border-color: transparent !important;
  color: #fff;
}
.pref-desc { font-size: 12.5px; color: var(--text-3); margin: 12px 0 0; line-height: 1.6; }
.pref-row { display: flex; align-items: center; gap: 10px; margin-top: 16px; }
.pref-row__label { font-size: 13.5px; color: var(--text-2); }

/* ===== 换机与备份（原「数据管理」）===== */
.data-actions { display: flex; gap: 8px; flex-wrap: wrap; }
/* 卡面那两个动词（备份到文件 / 从文件恢复）：并排等宽、按钮本身大一号 ——
   这是这一栏唯一"闭着眼点也不会错"的两个动作，不该和别的按钮长得一样。 */
.data-actions--primary { margin-bottom: 12px; }
.data-actions--primary :deep(.el-button) { flex: 1 1 160px; margin: 0; }
.data-actions--grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; margin-bottom: 14px; }
.data-actions--grid :deep(.el-button) { margin: 0; width: 100%; }

/* 详情折叠：卡面上只留最常用的，其余收进来。
   用 el-collapse 而不是自己写开合：键盘可达、有过渡、和页面其它折叠是同一个手感。 */
.data-details { margin-top: 12px; }
.details-title { font-size: 13px; color: var(--text-2); font-weight: var(--weight-md); }

/* 更新前备份那一行：一句可点的话 + 一个刷新。 */
.pre-update-line { display: flex; align-items: center; gap: 8px; margin-top: 4px; }
.pre-update-line__btn { margin: 0; padding: 0; height: auto; }
.pre-update-list {
  margin-top: 8px; padding: 10px 12px;
  border: 1px solid var(--line-2);
  border-radius: 10px;
  background: var(--bg-sunken);
}

/* 破坏性操作：底色与边框都换成危险色，和上面那排"备份"拉开距离 ——
   「恢复出厂」离「备份到文件」一个手滑的距离，是最不该发生的误触。 */
.danger-block {
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  margin-top: 18px; padding: 12px 14px;
  border: 1px solid var(--danger-line);
  border-radius: 10px;
  background: var(--danger-soft);
}
.danger-block__tip { font-size: 12px; color: var(--text-3); line-height: 1.6; }

/* F3：五个按钮各是干什么的。以前只有一句笼统的话，用户分不清"加密备份"与"全部数据"、
   也分不清"导入模板"其实不是备份。 */
.data-legend { margin: 0 0 16px; padding-left: 18px; font-size: 12.5px; color: var(--text-3); line-height: 1.9; }
.data-legend b { color: var(--text-2); font-weight: 600; }
.data-legend__use { color: var(--accent-ink); }

/* ===== 自动备份 ===== */
.backup-block {
  border: 1px solid var(--line, rgba(0,0,0,.08));
  border-radius: 12px;
  padding: 14px 16px 16px;
  background: var(--card-2, #fafafa);
  margin-bottom: 14px;
}
.backup-block__head {
  display: flex; align-items: center; justify-content: space-between;
  gap: 10px; flex-wrap: wrap; margin-bottom: 12px;
}
.backup-block__title { font-size: 13.5px; font-weight: 600; color: var(--text-1); }
.backup-block__actions { display: flex; gap: 8px; flex-wrap: wrap; }
.backup-block__actions :deep(.el-button) { margin: 0; }

.backup-status {
  display: flex; align-items: center; gap: 8px;
  padding: 9px 12px; border-radius: 9px; margin-bottom: 12px;
  font-size: 12.5px; line-height: 1.5;
  background: var(--card, #fff);
  border: 1px solid var(--line, rgba(0,0,0,.08));
}
.backup-status__dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; background: var(--text-3); }
.backup-status__text { color: var(--text-2); min-width: 0; }
/* 颜色一律走 tokens.css 的成对令牌（--ok/--ok-line/--success-ink 等）：
   浅色深色各有一套，写死一个十六进制必然在其中一态下看不清。 */
.backup-status--ok { border-color: var(--ok-line); }
.backup-status--ok .backup-status__dot { background: var(--ok); }
.backup-status--ok .backup-status__text { color: var(--success-ink); }
.backup-status--fail { border-color: var(--danger-line); background: var(--danger-soft); }
.backup-status--fail .backup-status__dot { background: var(--danger); }
.backup-status--fail .backup-status__text { color: var(--danger-ink); }

.backup-row { display: flex; gap: 10px; align-items: baseline; padding: 5px 2px; font-size: 12.5px; }
.backup-row__label { color: var(--text-3); flex-shrink: 0; width: 60px; }
/* 日期那一列：「2026-10-05」比 60px 宽，被折断成"2026-10-"加"05"两行，看着像两个数。
   日期是定宽的一整段，给它按内容撑开、且永不换行。 */
.backup-row__label--stamp { width: auto; min-width: 60px; white-space: nowrap; }
/* 明文提醒：它是"要读"的内容，不是装饰，所以给正常行高与和上面一致的间距 */
.backup-pii-tip { margin-top: 10px; }
.backup-pii-tip :deep(.el-alert__title) { font-size: 12.5px; }
.backup-pii-tip :deep(.el-alert__content) { font-size: 12.5px; line-height: 1.65; }
.backup-row__value {
  color: var(--text-1); min-width: 0;
  overflow-wrap: anywhere;   /* 长路径必须能折行，否则把卡片撑破 */
}
.backup-row__value code,
.form-tip code {
  font-family: var(--font-mono, ui-monospace, Consolas, monospace);
  font-size: 12px; padding: 1px 5px; border-radius: 5px;
  /* 底 + 描边一起给：只给底色的话，深色下 --card 与 --card-2 只差 0.02 透明度，看着就是没底 */
  background: var(--card);
  border: 1px solid var(--line);
  color: var(--text-1);
}

.log-retention { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 12px; }
.log-retention__label { font-size: 13px; color: var(--text-2); }
.log-retention__hint { font-size: 12px; color: var(--text-mute); }

/* ===== 数据与存储（批次五 · 7b）===== */
.storage-row { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.storage-row__label { color: var(--text-3); flex-shrink: 0; width: 60px; font-size: 12.5px; }
.storage-row__value {
  flex: 1 1 260px; min-width: 0;
  /* 路径是这张卡的主角，用等宽体 + 可选中的文本 —— 用户要能把它复制出去 */
  font-family: var(--font-mono, ui-monospace, Consolas, monospace);
  font-size: 12.5px; color: var(--text-1);
  overflow-wrap: anywhere;   /* 长路径必须能折行，否则把卡片撑破 */
  user-select: text;
}
.storage-error { margin-top: 8px; font-size: 12.5px; color: var(--danger-ink, var(--danger)); }
.storage-breakdown {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 8px; margin-top: 12px;
}
.storage-item {
  display: flex; justify-content: space-between; align-items: center; gap: 8px;
  padding: 7px 10px; background: var(--card-2, #fafafa); border-radius: 8px;
}
.storage-item__name { font-size: 12px; color: var(--text-2); min-width: 0; overflow-wrap: anywhere; }
.storage-item__size { font-size: 12.5px; font-weight: 700; color: var(--text-1); flex-shrink: 0; }
.storage-keep-tip { margin-top: 12px; }
.storage-keep-tip :deep(.el-alert__title) { font-size: 12.5px; }
.storage-keep-tip :deep(.el-alert__content) { font-size: 12.5px; line-height: 1.65; }

/* ===== 软件更新（批次五 · 7d）===== */
.upd-date { font-size: 12px; color: var(--text-mute); }
.upd-alert { margin-top: 12px; }
.upd-alert :deep(.el-alert__title) { font-size: 12.5px; }
.upd-alert :deep(.el-alert__content) { font-size: 12.5px; line-height: 1.65; }
.upd-progress { margin-top: 12px; }
.upd-progress__meta {
  display: flex; justify-content: space-between; gap: 8px;
  margin-top: 4px; font-size: 12px; color: var(--text-mute);
}
.upd-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
.upd-checked { font-size: 12px; color: var(--text-mute); }
.upd-strategy { margin-top: 14px; }
.upd-strategy__label { font-size: 13px; color: var(--text-2); margin-bottom: 6px; }
/* 三档说明跟着选中的那一档走 —— 说明只有在它对得上的时候才有用 */
.upd-strategy__hint { margin-top: 6px; font-size: 12px; color: var(--text-mute); }
.upd-history { margin-top: 14px; }
.upd-history__label { font-size: 13px; color: var(--text-2); margin-bottom: 6px; }
.upd-history__list { list-style: none; margin: 0; padding: 0; }
.upd-history__list li {
  display: flex; align-items: baseline; gap: 10px;
  padding: 6px 0; border-bottom: 1px dashed var(--line-2, #f0f0f0);
  font-size: 12.5px;
}
.upd-history__list li:last-child { border-bottom: none; }
.upd-history__time { color: var(--text-mute); flex-shrink: 0; width: 68px; }
.upd-history__action { color: var(--text-1); min-width: 0; overflow-wrap: anywhere; }
.upd-history__version { margin-left: auto; color: var(--text-3); flex-shrink: 0; }
.upd-history__empty { font-size: 12px; color: var(--text-mute); }

/* 帮助与反馈（批次四 · 4B / 4C） */
.help-actions { display: flex; gap: 10px; flex-wrap: wrap; }
/*
  隐藏入口的落点：版本号看起来是普通文字，但键盘也能触发
  （v-activate 补的 role/tabindex/keydown 就在这里起作用），
  聚焦时给个可见的圈 —— 否则键盘用户 Tab 到一个"看不见的按钮"上。
  光标刻意用 default：连点 5 次这种事不该被指出来（那就是它"隐藏"的意思）。
*/
.version-tap { cursor: default; user-select: none; }
.version-tap:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; border-radius: 3px; }

.data-stats { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; margin-top: 12px; }
.data-stat-item {
  display: flex; justify-content: space-between; align-items: center;
  padding: 8px 10px; background: var(--card-2, #fafafa);
  border-radius: 8px;
}
.data-stat-item__label { font-size: 12px; color: var(--text-2); }
.data-stat-item__value { font-size: 15px; font-weight: 700; color: var(--text-1); }

/* ===== 应用信息 ===== */
.app-info { display: flex; flex-direction: column; gap: 6px; }
.info-row { display: flex; justify-content: space-between; align-items: center; padding: 7px 2px; border-bottom: 1px dashed var(--line-2, #f0f0f0); }
.info-row:last-child { border-bottom: none; }
.info-label { font-size: 13px; color: var(--text-3); }
.info-value { font-size: 13.5px; font-weight: 500; color: var(--text-1); }
.feedback-config--row { display: flex; align-items: center; gap: 8px; }
.feedback-config--row .fb-email-input { flex: 1; }
.pref-info { margin-left: 4px; vertical-align: -2px; color: var(--el-text-color-secondary); cursor: help; font-size: 14px; }
.fb-more { border-top: none; --el-collapse-border-color: transparent; }

/* ===== 界面锁（2.4）===== */
.lock-actions-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.lock-field-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.lock-form { margin-top: 12px; padding: 12px; background: var(--card-2, #fafafa); border-radius: 10px; }
.lock-form__err { color: #e5484d; font-size: 12.5px; margin: 6px 0 0; min-height: 17px; }
.lock-issued { margin-top: 12px; padding: 10px 12px; border-radius: 10px; background: rgba(255, 154, 46, 0.1); border: 1px solid rgba(255, 154, 46, 0.35); }
.lock-issued code { font-size: 18px; font-weight: 700; letter-spacing: 3px; user-select: all; -webkit-user-select: all; }
.lock-issued p { margin: 0 0 4px; font-size: 12.5px; color: var(--text-2); }
.lock-issued p:last-child { margin-bottom: 0; }
</style>
