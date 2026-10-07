<template>
  <div class="settings-view">
    <div class="page-header">
      <h2 class="page-title">⚙️ 设置</h2>
      <p class="page-sub">身份信息、学期锚点与数据管理</p>
    </div>

    <div class="settings-stack">
      <!-- 身份信息：摘要条常驻，编辑表单折叠展开 -->
        <el-card shadow="never" class="settings-card profile-card">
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
                  <el-button type="primary" class="save-btn" @click="saveSettings">
                    <el-icon><Check /></el-icon> 保存身份信息
                  </el-button>
                </el-form-item>
              </el-form>
            </el-collapse-item>
          </el-collapse>
        </el-card>

        <el-tabs v-model="activeSettingsTab" class="settings-tabs">
          <el-tab-pane label="⭐ 常用设置" name="common">
        <!-- 班级清单与班级档案 -->
        <el-card ref="classCardEl" shadow="never" class="settings-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">🏫 班级清单</span>
              <span class="card-badge">{{ classRows.length }} 个班</span>
            </div>
          </template>

          <p class="card-hint">
            这里登记的班级会出现在首页「我的班级」和全站的班级筛选里。
            导入学生名单时带进来的班名会自动出现在这里（标「未登记」），
            认领一下就能补班主任和备注。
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
        <el-card shadow="never" class="settings-card">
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
            <el-form-item label="摸排周期">
              <el-radio-group v-model="settingsForm.psychPeriod" class="psych-options">
                <el-radio-button value="month">📅 按月摸排</el-radio-button>
                <el-radio-button value="week">📆 按周摸排</el-radio-button>
              </el-radio-group>
              <div class="form-tip" style="width: 100%">设置后心理摸排默认按该周期组织，每个周期全员摸排一次</div>
            </el-form-item>
            <el-form-item>
              <el-button type="primary" class="save-btn" @click="saveSettings">
                <el-icon><Check /></el-icon> 保存学期设置
              </el-button>
            </el-form-item>
          </el-form>
        </el-card>

        <!-- 预警规则 -->
        <el-card shadow="never" class="settings-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">🚨 预警规则</span>
              <span class="card-badge">{{ rules.length }} 条规则 · {{ disabledCount }} 条已关</span>
            </div>
          </template>
          <div class="alert-toolbar">
            <span class="alert-toolbar__tip">开关规则、调整阈值后即时生效（首页预警卡片实时更新）</span>
            <el-button size="small" @click="resetAlerts">
              <el-icon><RefreshLeft /></el-icon> 恢复默认
            </el-button>
          </div>
          <el-collapse class="alert-rules">
            <el-collapse-item v-for="r in rules" :key="r.id">
              <template #title>
                <div class="rule-head">
                  <StatusBadge :label="sevLabel(r.severity)" :variant="sevVariant(r.severity)" />
                  <span class="rule-head__name">{{ r.name }}</span>
                  <span class="rule-head__cat">{{ catLabel(r.category) }}</span>
                  <span v-if="r.hits.length" class="rule-head__hits">命中 {{ r.hits.length }} 人</span>
                  <el-switch
                    :model-value="enabledOf(r)"
                    size="small"
                    class="rule-head__switch"
                    @change="toggleRule(r, $event)"
                  />
                </div>
              </template>
              <div class="rule-body">
                <p class="rule-body__line"><span class="rule-body__k">触发条件</span>{{ descOf(r) }}</p>
                <p class="rule-body__line"><span class="rule-body__k">处理建议</span>{{ r.suggestion }}</p>
                <p v-if="thresholdKeyOf(r)" class="rule-body__line">
                  <span class="rule-body__k">阈值</span>
                  <el-input-number
                    :model-value="alertForm[thresholdKeyOf(r)]"
                    :min="thresholdMinOf(r)"
                    :max="thresholdMaxOf(r)"
                    :step="thresholdStepOf(r)"
                    size="small"
                    @change="setThreshold(r, $event)"
                  />
                  <span v-if="r.hits.length" class="rule-head__hits" style="margin-left: 10px">
                    当前配置下命中 {{ r.hits.length }} 人
                  </span>
                </p>
              </div>
            </el-collapse-item>
          </el-collapse>
        </el-card>

        <!-- 显示模式 -->
        <el-card shadow="never" class="settings-card">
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
          <p class="pref-desc">与顶栏右上角那个太阳/月亮图标是同一份设置，改哪边都一样。</p>
        </el-card>
          </el-tab-pane>
          <el-tab-pane label="🛠 系统管理" name="sys">
        <!-- 账户与授权（1.1）：激活码离线验签，主进程唯一权威 -->
        <el-card shadow="never" class="settings-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">🔑 账户与授权</span>
              <span class="card-badge" :class="licenseBadgeClass">{{ licenseBadgeText }}</span>
            </div>
          </template>

          <div class="license-status">
            <div class="license-status__main">
              <span class="license-status__label">当前档位</span>
              <span class="license-status__tier">{{ tierLabel }}</span>
            </div>
            <div v-if="tierStore.activated" class="license-status__meta">
              <div>授权编号：{{ tierStore.licenseInfo?.lic }}</div>
              <div>有效期至：{{ tierStore.licenseInfo?.exp }}</div>
              <div>设备数：{{ tierStore.licenseInfo?.seat }}</div>
            </div>
            <div v-else class="license-status__meta">
              <template v-if="tierStore.trial">
                <div>试用中 · 标准版全功能 · 剩 {{ tierStore.trialDaysLeft }} 天</div>
                <div>试用期录入的数据永久保留；到期回落基础版（不含 AI），随时可输入激活码转正</div>
              </template>
              <template v-else>
                <div>基础版 = 完整运维工具，不含 AI 助手与数据查询能力</div>
                <div>输入激活码可升级档位（离线验签，无需联网）</div>
              </template>
            </div>
          </div>

          <div class="license-actions">
            <el-button type="primary" class="license-activate-btn" @click="licenseDialogVisible = true">
              <el-icon><Key /></el-icon> 输入激活码
            </el-button>
            <el-button v-if="tierStore.trial" plain @click="confirmEndTrial">提前结束试用</el-button>
            <el-button plain @click="goUpgrade">升级档位</el-button>
            <el-button link @click="goTrialPreview">查看专业版能力</el-button>
          </div>

          <el-collapse class="license-compare">
            <el-collapse-item title="查看档位能力对比" name="compare">
              <div class="license-compare__grid">
                <div v-for="row in licenseMatrix" :key="row.key" class="license-compare__row">
                  <span class="license-compare__name">{{ row.name }}</span>
                  <span v-for="t in tierIds" :key="t" class="license-compare__cell" :class="{ on: row[t] }">
                    {{ row[t] ? '✓' : '—' }}
                  </span>
                </div>
                <div class="license-compare__legend">
                  <span v-for="t in tierIds" :key="t" class="license-compare__legend-item">{{ tierNameOf(t) }}</span>
                </div>
              </div>
            </el-collapse-item>
          </el-collapse>

          <div class="license-about">教育工作台 v{{ APP_VERSION }} · 离线优先 · 数据本地存储（不加密）</div>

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
        </el-card>

        <!-- 毕业归档卡 2026-10-06 整卡搬去「往届毕业生」页（见
             components/student/GraduateArchiveDialog.vue）——归档与看归档结果
             本来就该在同一页，设置页不再保留入口。 -->

        <!-- 数据管理 -->
        <el-card shadow="never" class="settings-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">💾 数据管理</span>
              <span class="card-badge">{{ store.students.length }} 名学生</span>
            </div>
          </template>
          <div class="data-actions data-actions--grid">
            <el-button @click="exportData"><el-icon><Download /></el-icon> 导出全部数据</el-button>
            <el-button @click="importData"><el-icon><Upload /></el-icon> 导入数据</el-button>
            <el-button @click="exportEncryptedData"><el-icon><Lock /></el-icon> 导出加密备份</el-button>
            <el-button @click="downloadTemplate"><el-icon><Document /></el-icon> 下载导入模板</el-button>
            <el-button :disabled="!isElectronMode" @click="exportDiagnosticsInfo"><el-icon><FirstAidKit /></el-icon> 导出诊断信息</el-button>
            <el-button type="danger" @click="factoryReset"><el-icon><Delete /></el-icon> 恢复出厂</el-button>
          </div>

          <!-- F3：这五个按钮以前只有一句"备份与迁移功能已整合于此"，
               用户分不清"导出全部数据"和"导出加密备份"有什么区别、
               更不知道"导入模板"根本不是备份（拿它去恢复只会得到一张空表）。 -->
          <ul class="data-legend">
            <li><b>导出全部数据</b>：明文 JSON，含全部记录。<span class="data-legend__use">换机、留档</span></li>
            <li><b>导出加密备份</b>：口令加密后的 JSON，可放 U 盘/网盘。<span class="data-legend__use">口令丢失无法恢复</span></li>
            <li><b>导入数据</b>：从上面两种文件恢复，<span class="data-legend__use">整体替换</span>当前数据（导入前会列出将被清空的栏目）</li>
            <li><b>下载导入模板</b>：批量录入学生用的 <b>CSV 空表</b>，不是备份，不能用来恢复</li>
            <li><b>导出诊断信息</b>：出问题时用。生成一份 <b>txt</b> 记录版本、数据目录占用、崩溃与界面报错，<span class="data-legend__use">只有计数、没有学生数据，可安全发出去</span></li>
          </ul>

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

            <div class="backup-status" :class="`backup-status--${backupState.tone}`">
              <span class="backup-status__dot" aria-hidden="true"></span>
              <span class="backup-status__text">{{ backupState.text }}</span>
            </div>

            <div class="backup-row">
              <span class="backup-row__label">备份目录</span>
              <span class="backup-row__value" :title="backupDirDisplay">{{ backupDirDisplay }}</span>
            </div>
            <div class="backup-row">
              <span class="backup-row__label">固定入口</span>
              <span class="backup-row__value">
                <code>最新备份.json</code> —— 就在上面这个目录里，永远指向最新一份，不用去认时间戳
              </span>
            </div>

            <div class="form-tip">
              每 7 天自动备份一次，目录内最多保留 <b>20 份</b>历史文件（只清理本应用写出的
              <code>教育工作台-自动备份-*.json</code>，目录里你自己的文件不会被删）。
              数据本身仍存在应用数据目录里，改这里只是决定"备份副本放哪儿"。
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

          <!-- 更新前备份与回滚（批次六 · 8a）：安装更新之前应用会自动留一份，
               新版本有问题时可以一键回到更新之前。 -->
          <div class="backup-block">
            <div class="backup-block__head">
              <span class="backup-block__title">更新前备份</span>
              <div class="backup-block__actions">
                <el-button size="small" :disabled="!isElectronMode || preUpdateBusy" @click="loadPreUpdateBackups">
                  {{ preUpdateBusy ? '读取中…' : '刷新' }}
                </el-button>
              </div>
            </div>

            <div v-if="!isElectronMode" class="form-tip">
              自动更新与更新前备份在安装版中提供，网页预览版不包含。
            </div>
            <div v-else-if="preUpdateError" class="storage-error">{{ preUpdateError }}</div>
            <template v-else>
              <!-- 三个分支都按"手上到底有什么"来判，而不是按"缺什么"：
                   列表只在**真有这份数据**时渲染（写成 `v-else` 的否定式，空/null
                   就会掉进渲染列表那一支，抛 reading 'items' of null）；
                   "还没有"只在**查完了**（不是读取中）才敢说 —— 读取中显示它，
                   等于替一个还没查过的结果下结论，刷新时会闪一下，像备份丢了。 -->
              <div v-if="preUpdate && preUpdate.items.length" class="pre-update-list">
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
                  >回滚到这份</el-button>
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
                点「回滚到这份」会先列出这一份里各个栏目有多少条记录，确认后才替换当前数据；
                回滚之前还会自动把<b>当前</b>数据另存一份，那一步没成功会再问你一次。
              </div>
              <div v-if="preUpdate" class="form-tip">
                只保留最近 <b>{{ preUpdate.keepMax }}</b> 份；已经换过版本、且超过
                {{ preUpdate.pruneAfterDays }} 天的会自动清理。
                这个目录固定在应用数据目录下（<b>不受</b>上面「备份目录」设置的影响）——
                更新前的那一份必须写在本机数据旁边，才谈得上"一定有"。
              </div>
            </template>
          </div>

          <div class="data-stats">
            <div class="data-stat-item" v-for="(count, key) in dataStats" :key="key">
              <span class="data-stat-item__label">{{ key }}</span>
              <span class="data-stat-item__value">{{ count }}</span>
            </div>
          </div>

          <!-- 操作日志保留天数（批次四 · 4A）：日志页会一直攒，得有个上限，
               而且上限该由用户定 —— 有的人要"查半年"，有的人嫌占地方。 -->
          <div class="log-retention">
            <span class="log-retention__label">操作日志保留</span>
            <el-select v-model="logsRetentionDays" size="small" style="width: 120px" aria-label="日志保留天数" @change="saveLogsRetention">
              <el-option v-for="d in LOG_RETENTION_OPTIONS" :key="d" :label="`${d} 天`" :value="d" />
            </el-select>
            <span class="log-retention__hint">
              超过 {{ logsRetentionDays }} 天的日志会自动清理（最多保留 {{ MAX_LOGS }} 条）。
            </span>
          </div>
        </el-card>

        <!-- 数据与存储（批次五 · 7b）：把"数据在哪、有多大、卸载会不会丢"说清楚。
             在这之前，整页只有一句"数据存储：IndexedDB"，用户既找不到那个目录，
             也不知道它占了多少 —— 于是"卸载重装会不会丢数据"只能靠猜。 -->
        <el-card shadow="never" class="settings-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">💽 数据与存储</span>
              <span v-if="storageInfo" class="card-badge">共 {{ formatBytes(storageInfo.totalBytes) }}</span>
            </div>
          </template>

          <div class="storage-row">
            <span class="storage-row__label">数据位置</span>
            <span class="storage-row__value" :title="storagePathText">{{ storagePathText }}</span>
            <el-button
              size="small"
              :disabled="!isElectronMode || storageBusy || !storagePathText"
              @click="openDataDir"
            >打开文件夹</el-button>
            <el-button size="small" plain :disabled="!isElectronMode || storageBusy" @click="loadStorageInfo">
              {{ storageBusy ? '统计中…' : '重新统计' }}
            </el-button>
          </div>

          <!-- 网页预览版没有本地文件夹通道：如实说一句，而不是显示一份 0 B 明细 -->
          <div v-if="!isElectronMode" class="form-tip">
            网页预览版的数据保存在浏览器本地，暂不显示文件明细；安装版可查看。
          </div>
          <div v-else-if="storageError" class="storage-error">
            {{ storageError }}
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
            真要清空数据，请用上面的「恢复出厂」（有二次确认）；清空前建议先「导出全部数据」留一份。
          </el-alert>
        </el-card>

        <!-- 数据迁移（批次六 · 8c）：7c 起每次启动都会检查数据结构版本，
             但结论当时只留在内存里的一句错误字符串上 —— 只有"失败"才出声，
             用户看不到这次启动究竟迁了没迁、现在是什么版本。
             这一张卡把那句话说全，并且给「迁移前留底」开了一个出口：
             它一直写在那儿，却谁也够不着。 -->
        <el-card shadow="never" class="settings-card">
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
              <span class="backup-block__title">迁移前留底</span>
              <div class="backup-block__actions">
                <el-button
                  size="small"
                  :disabled="!migrationBackup?.ok || backupExporting"
                  @click="exportMigrationBackup"
                >{{ backupExporting ? '导出中…' : '导出留底' }}</el-button>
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
                <span class="backup-row__label">留下时间</span>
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

        <!-- 帮助与反馈（批次四 · 4B / 4C） -->
        <el-card shadow="never" class="settings-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">💬 帮助与反馈</span>
            </div>
          </template>
          <div class="help-actions">
            <el-button @click="openFeedback"><el-icon><ChatDotRound /></el-icon> 意见反馈</el-button>
            <el-button :disabled="!isElectronMode || exportingPackage" @click="exportPackage">
              <el-icon><FirstAidKit /></el-icon>
              {{ exportingPackage ? '正在导出…' : '一键导出诊断包' }}
            </el-button>
          </div>
          <ul class="data-legend">
            <li>
              <b>意见反馈</b>：遇到问题、或者有想加的功能，从这里写。
              <span class="data-legend__use">两条发送方式：调起邮件 / 存成反馈包自己发</span>
            </li>
            <li>
              <b>一键导出诊断包</b>：一个 zip，含运行环境、脱敏后的操作日志、报错记录、数据条数。
              <span class="data-legend__use">不含学生姓名、学号、成绩，可安全发出去</span>
            </li>
          </ul>
          <div class="feedback-email">
            <span class="feedback-email__label">接收反馈的邮箱</span>
            <el-input
              v-model="feedbackEmail"
              size="small"
              style="width: 260px"
              placeholder="填了才能用「邮件发送」"
              aria-label="接收反馈的邮箱"
              @change="saveFeedbackEmail"
            />
            <span class="feedback-email__hint">
              这是<b>收件人</b>地址（开发者或你自己）。留空时反馈对话框里的「用邮件发送」
              不可用，「保存反馈包」照常能用。
            </span>
          </div>
        </el-card>

        <!--
          软件更新（批次五 · 7d）。
          这块的重点不是"检查更新"这个按钮，而是**把更新通道的状态如实说出来**：
          没有内置更新地址的安装包（离线交付的常态）必须在这里写明，
          否则用户点一下"检查更新"没反应，或者永远显示"已是最新"，
          会以为自己站在最新版上，而这条通道其实根本不存在。
        -->
        <el-card shadow="never" class="settings-card">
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
            <div v-if="updateS.available" class="info-row">
              <span class="info-label">新版本</span>
              <span class="info-value">
                v{{ updateS.available.version }}
                <span v-if="updateS.available.releaseDate" class="upd-date">（{{ updateS.available.releaseDate }}）</span>
              </span>
            </div>
          </div>

          <!-- 没有更新源：原样引用主进程给的那句话（它已经写清楚了"怎么办"），
               这里不再自己编一套说法，免得两处措辞分家。 -->
          <el-alert
            v-if="isElectronMode && !updateS.source.ok && updateS.source.detail"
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
            AI 模型也不随更新走 —— 那是几个 GB 的文件，请在「本地模型」页单独下载和管理。
          </el-alert>
        </el-card>

        <!-- 应用信息 -->
        <el-card shadow="never" class="settings-card">
          <template #header>
            <div class="card-head">
              <span class="card-title">ℹ️ 应用信息</span>
            </div>
          </template>
          <div class="app-info">
            <div class="info-row">
              <span class="info-label">版本</span>
              <span class="info-value">
                <span v-activate class="version-tap" title="连点 5 次打开高级入口" @click="tapVersion">v{{ appVersion }}</span>
                <el-tag v-if="advancedUnlocked" size="small" type="warning" effect="plain" style="margin-left: 8px">
                  高级入口已解锁
                </el-tag>
              </span>
            </div>
            <div class="info-row"><span class="info-label">运行方式</span><span class="info-value">离线运行 · 数据在本机</span></div>
            <div class="info-row"><span class="info-label">运行环境</span><span class="info-value">{{ isElectronMode ? 'Electron 桌面端' : '浏览器' }}</span></div>
            <div class="info-row"><span class="info-label">数据存储</span><span class="info-value">IndexedDB（localStorage 兜底）</span></div>
            <!-- 隐藏入口：连点版本号 5 次。用一个不显眼的 link 而不是按钮 ——
                 解锁后它才存在，平时在页面上看不见。 -->
            <div v-if="advancedUnlocked" class="info-row">
              <span class="info-label">高级入口</span>
              <span class="info-value">
                <el-button link type="primary" size="small" @click="openFeedback">
                  带诊断信息的反馈
                </el-button>
              </span>
            </div>
          </div>
        </el-card>
          </el-tab-pane>
        </el-tabs>
      </div>

    <!-- 意见反馈（批次四 · 4B）：正文拼装与校验都在 utils/feedback.js 里 -->
    <FeedbackDialog
      v-model:visible="feedbackVisible"
      :app-info="feedbackAppInfo"
      :email="feedbackEmail"
      :on-save-package="saveFeedbackPackage"
    />
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useAppStore } from '../stores/appStore'
import { ElMessage, ElMessageBox } from 'element-plus'
import { applyPref, readMirror } from '../utils/theme'
import { isElectron, getAppVersion, getUserDataPath, getStorageInfo, chooseBackupDirNative, factoryResetElectron, exportDiagnostics, openPath } from '../utils/ebridge'
import { formatBytes } from '../utils/formatBytes'
import { getRuntimeErrors } from '../utils/rendererErrors'
import { useRoute, useRouter } from 'vue-router'
import { SCHOOL_DEPARTMENTS } from '../utils/constants/school'
import { GRADES } from '../utils/constants/dict'
import { DATA_SHEETS } from '../utils/dataSheets'
import { downloadSheetTemplate } from '../utils/sheetDownload'
import { exportBackupFlow, importBackupFlow, autoBackupFlow, exportMigrationBackupFlow } from '../utils/backupFlow'
import { listPreUpdateBackups, rollbackFromPreUpdate } from '../utils/preUpdateBackup'
import { backupStateOf } from '../utils/backup'
import { migrationBackupInfo, clearMigrationBackup } from '../utils/migrationBackup'
import { readableIpcError } from '../utils/ipcError'
import { relativeTime, TERM_OPTIONS } from '../utils/dates'
import { termOptions } from '../utils/term'
import { APP_VERSION } from '../utils/version'
import { DEFAULT_RULES, scanAlerts } from '../utils/alertRules'
import { LOG_RETENTION_DEFAULT, MAX_LOGS, pruneLogs } from '../utils/operationLog'
import { DEFAULT_FEEDBACK_EMAIL } from '../utils/feedback'
import { dataStatsOf, buildDiagnosticsPayload } from '../utils/diagnosticsExport'
import { exportDiagnosticPackage } from '../utils/ebridge'
import { useTierStore } from '../features/tierStore'
import FeedbackDialog from '../components/feedback/FeedbackDialog.vue'
import { RULE_DESCRIPTIONS } from '../utils/ai/alertPanel'
import { managedClasses, classInfoOf, classInfoPatch, toClassNameList } from '../utils/classList'
import StatusBadge from '../components/data-display/StatusBadge.vue'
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

// ===== 设置页两层结构（批次：UI 交互重构）=====
// 常用设置 / 系统管理 两个 tab；身份信息摘要条常驻，编辑表单折叠展开。
const activeSettingsTab = ref('common')
const profileFormOpen = ref([])
function toggleProfileForm() {
  profileFormOpen.value = profileFormOpen.value.includes('form') ? [] : ['form']
}

const appVersion = ref(APP_VERSION)
const isElectronMode = isElectron()
const tierStore = useTierStore()

// ===== 账户与授权（1.1）=====
const licenseDialogVisible = ref(false)
const licenseCode = ref('')
const licenseError = ref('')
const licenseActivating = ref(false)
const tierIds = ['basic', 'standard', 'pro', 'team']

const tierLabel = computed(() => tierStore.tierLabel)
const licenseBadgeText = computed(() => {
  if (tierStore.activated) return `已激活 · ${tierStore.licenseInfo?.tier || ''}`
  if (tierStore.trial) return `试用中 · 剩 ${tierStore.trialDaysLeft} 天`
  return '基础版'
})
const licenseBadgeClass = computed(() => (tierStore.activated ? 'badge-ok' : ''))

const licenseMatrix = computed(() => [
  { key: 'ai', name: 'AI 助手', basic: false, standard: true, pro: true, team: true },
  { key: 'ai_plan', name: 'AI 规划（3B/7B）', basic: false, standard: false, pro: true, team: true },
  { key: 'nl_write', name: '自然语言改数据', basic: false, standard: false, pro: true, team: true },
  { key: 'multi_dev', name: '多端同步（局域网直连）', basic: false, standard: false, pro: false, team: true },
  { key: 'student_client', name: '班干部客户端', basic: false, standard: false, pro: false, team: true }
])
function tierNameOf(t) {
  return { basic: '基础版', standard: '标准版', pro: '专业版', team: '协作版' }[t] || t
}

/** 1.2：提前结束试用（二次确认）；结束 = 回落基础版，数据保留 */
function confirmEndTrial() {
  ElMessageBox.confirm(
    '结束试用后立即回落到基础版（数据全部保留，仍可随时输入激活码转正）。确认结束？',
    '提前结束试用',
    { confirmButtonText: '结束试用', cancelButtonText: '继续试用', type: 'warning' }
  ).then(() => {
    tierStore.endTrial()
    ElMessage.info('已结束试用，当前为基础版')
  }).catch(() => { /* 用户取消 */ })
}

/** 1.2：专业版能力预览页 */
function goTrialPreview() {
  router.push('/trial-preview')
}

/** 1.4：升级页（档位对比/价格/激活码/购买） */
function goUpgrade() {
  router.push('/upgrade')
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
// 深浅偏好与顶栏图标共用 utils/theme.js 的同一份 localStorage，两边天然同步
const themePref = ref(readMirror())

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
const settingsForm = reactive({
  school: '',
  department: '',
  userName: '',
  grade: [],
  semesterLabel: '',
  semesterStart: '',
  psychPeriod: 'month'
})

// ===== 预警规则（P2：开关 / 阈值 / 严重度 / 即时生效）=====
// 阈值键与 alertRules.js 各 condition 里读的 settings.alertRules.xxx 一一对应，
// 只列「可在设置里调」的 5 个（其余规则阈值是硬编码的既定制度口径）。
const SEV_LABEL = { critical: '严重', warning: '警示', info: '提示' }
const SEV_VARIANT = { critical: 'danger', warning: 'warning', info: 'info' }
const CAT_LABEL = {
  academic: '学业', psychology: '心理', talk: '谈话', family: '家庭',
  attendance: '考勤', discipline: '处分', safety: '安全', activity: '活动', employment: '就业'
}
const THRESHOLD_KEYS = {
  'gpa-low': { key: 'gpaThreshold', min: 0, max: 4, step: 0.1 },
  'no-talk-l1': { key: 'l1TalkDays', min: 1, max: 90, step: 1 },
  'no-talk-l2': { key: 'l2TalkDays', min: 1, max: 90, step: 1 },
  'attendance-absent': { key: 'absentThreshold', min: 1, max: 30, step: 1 },
  'attendance-low-rate': { key: 'attendanceRateThreshold', min: 1, max: 100, step: 1 }
}
const DEFAULT_THRESHOLDS = { gpaThreshold: 2.0, l1TalkDays: 7, l2TalkDays: 14, absentThreshold: 3, attendanceRateThreshold: 80 }

const alertForm = reactive({ ...DEFAULT_THRESHOLDS, disabled: [] })
function initAlertRules() {
  const ar = store.settings?.alertRules || {}
  for (const k of Object.keys(DEFAULT_THRESHOLDS)) alertForm[k] = ar[k] ?? DEFAULT_THRESHOLDS[k]
  alertForm.disabled = Array.isArray(ar.disabled) ? [...ar.disabled] : []
}
initAlertRules()

const currentAlerts = computed(() => scanAlerts(store))
const hitsByRule = computed(() => {
  const m = new Map()
  for (const a of currentAlerts.value) {
    const l = m.get(a.ruleId) || []
    l.push(a)
    m.set(a.ruleId, l)
  }
  return m
})
const rules = computed(() => DEFAULT_RULES.map(r => ({ ...r, hits: hitsByRule.value.get(r.id) || [] })))
const disabledCount = computed(() => alertForm.disabled.length)

function sevLabel(s) { return SEV_LABEL[s] || s }
function sevVariant(s) { return SEV_VARIANT[s] || 'info' }
function catLabel(c) { return CAT_LABEL[c] || c || '其他' }
function descOf(r) { return RULE_DESCRIPTIONS[r.id] || '见规则定义' }
function enabledOf(r) { return !alertForm.disabled.includes(r.id) }
function toggleRule(r, on) {
  alertForm.disabled = on
    ? alertForm.disabled.filter(id => id !== r.id)
    : [...alertForm.disabled, r.id]
  saveAlerts(true)
}
function thresholdKeyOf(r) { return THRESHOLD_KEYS[r.id]?.key || '' }
function thresholdMinOf(r) { return THRESHOLD_KEYS[r.id]?.min ?? 0 }
function thresholdMaxOf(r) { return THRESHOLD_KEYS[r.id]?.max ?? 100 }
function thresholdStepOf(r) { return THRESHOLD_KEYS[r.id]?.step ?? 1 }
function setThreshold(r, v) {
  const k = THRESHOLD_KEYS[r.id]?.key
  if (!k) return
  alertForm[k] = v
  saveAlerts(true)
}
function saveAlerts(quiet = false) {
  const thresholds = {}
  for (const k of Object.keys(DEFAULT_THRESHOLDS)) thresholds[k] = alertForm[k]
  store.settings = { ...store.settings, alertRules: { ...thresholds, disabled: [...alertForm.disabled] } }
  store.markDirty('settings')
  if (!quiet) ElMessage.success('预警规则已更新')
}
function resetAlerts() {
  alertForm.disabled = []
  for (const k of Object.keys(DEFAULT_THRESHOLDS)) alertForm[k] = DEFAULT_THRESHOLDS[k]
  saveAlerts()
}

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

/** 身份表单那一行「去班级清单 ▸」：滚到这张卡 */
function focusClassCard() {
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
  // 迁移前留底（批次六 · 8c）。读的是 localStorage，没有 IPC，同步就有结果，
  // 所以不 await、也不 busy —— 它不可能慢到需要转圈。
  loadMigrationBackup()
})

function saveSettings() {
  const merged = { ...store.settings, ...settingsForm }
  // 兼容旧键：姓名统一存 userName
  if (merged.userName) merged.counselor = merged.userName
  store.settings = merged
  store.markDirty('settings')
  ElMessage.success('设置已保存')
}

// 毕业归档的逻辑 2026-10-06 搬到了 components/student/GraduateArchiveDialog.vue
// （入口在「往届毕业生」页）。

function handlePrefChange(pref) {
  // 不弹提示：整屏配色立刻变就是反馈本身
  applyPref(pref)
}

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
  IndexedDB: '业务数据（IndexedDB）',
  'Local Storage': '本地存储',
  'Session Storage': '会话存储',
  models: '本地模型文件',
  backups: '自动备份',
  diagnostics: '诊断报告',
  logs: '运行日志',
  'Crashpad': '崩溃收集',
  'blob_storage': '临时对象存储'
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
    if (err) ElMessage.error(`打开文件夹失败：${err}`)
  } catch (e) {
    ElMessage.error(`打开文件夹失败：${(e && e.message) || e}`)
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
    return { tone: 'idle', text: '上次自动备份：还没备份过 —— 距上次成功超过 7 天会自动备份，也可以点上面的「立即备份一次」' }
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

function resetBackupDir() {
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
const migrationBackup = ref(null)   // null = 还没读；其余见 migrationBackupInfo 的三种失败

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

/** 卡片右上角的徽章。四种"没出问题"各有各的话，不合并成一个"正常"。 */
const migrationBadge = computed(() => {
  const r = store.migrationResult
  if (!r) return null
  if (r.kind === 'migrated') return { text: '已升级', cls: 'card-badge--warn' }
  if (r.kind === 'stamped') return { text: '已补版本号', cls: 'card-badge--warn' }
  if (r.kind === 'none') return { text: '不需要升级', cls: '' }
  return { text: '未完成', cls: 'card-badge--danger' }
})

function loadMigrationBackup() {
  migrationBackup.value = migrationBackupInfo()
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
      + '如果只是想省点空间，建议先「导出留底」存成文件再清。确定清除吗？',
      '清除迁移前留底',
      { type: 'warning', confirmButtonText: '确定清除', cancelButtonText: '取消' }
    )
  } catch (_) {
    return
  }
  if (clearMigrationBackup()) {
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
const exportingPackage = ref(false)
const feedbackEmail = ref(DEFAULT_FEEDBACK_EMAIL)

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

function saveFeedbackEmail(v) {
  const email = String(v || '').trim()
  store.settings = { ...store.settings, feedbackEmail: email }
  store.markDirty('settings')
  ElMessage.success(email ? '接收邮箱已保存' : '已清空接收邮箱（只能用「保存反馈包」）')
}

/**
 * 一键导出诊断包（4C）。与错误弹窗里那个按钮**走同一个 payload 构造函数**，
 * 两边拼出来的包必须一模一样 —— 用户在哪个入口点的，不该决定里面有什么。
 */
async function exportPackage() {
  exportingPackage.value = true
  try {
    const r = await exportDiagnosticPackage(buildDiagnosticsPayload({
      store,
      routePath: route.path,
      tierLabel: tierStore.tierLabel,
      activated: tierStore.activated
    }))
    if (!r?.ok) {
      ElMessage.error(`导出失败：${r?.error || '非桌面端环境'}`)
      return
    }
    await openPath(r.dir)
    ElMessage.success(`诊断包已导出（${Math.round((r.bytes || 0) / 1024)} KB），已打开所在目录`)
  } catch (e) {
    ElMessage.error(`导出失败：${e?.message || e}`)
  } finally {
    exportingPackage.value = false
  }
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
  try {
    await ElMessageBox.confirm('恢复出厂将清除所有数据，此操作不可撤销！确定继续吗？', '恢复出厂', {
      type: 'error',
      confirmButtonText: '确定恢复',
      cancelButtonText: '取消'
    })

    // Electron 桌面端：通过 IPC 清除用户数据目录下的文件。
    // 以前这里是 `try { await ... } catch (_) {}` 且不看返回值 —— 主进程那边
    // 删不掉的文件是空 catch 静默跳过的，两边一起把失败藏了起来：
    // 用户看到"已恢复出厂"，实际有一部分文件还在。现在把删不掉的如实报出来。
    let failed = []
    if (isElectronMode) {
      const r = await factoryResetElectron()
      if (r?.ok === false) failed = r.failed || []
      else if (r?.error) failed.push({ name: r.error })
    }

    // 清除浏览器存储。必须走 store.destroyStorage()：
    // 它会先取消挂起的写入、关闭常开连接，再删除**正确的**库名（'edu-workbench-store'）。
    // 此前直接 deleteDatabase('edu-workbench') —— 删错了库，且真实数据仍在，
    // 刷新后被 loadFromStorage 重新读回，表现为"恢复出厂删不掉数据"。
    await store.destroyStorage({ clearAll: true })
    sessionStorage.clear()

    if (failed.length) {
      // 不 reload：先让用户看见这份清单（reload 会把提示一起冲掉）。
      // 删不掉的通常是正被占用的文件，关掉应用再试一次多半就好了。
      await ElMessageBox.alert(
        `以下 ${failed.length} 项未能删除，可能需要关闭程序后重试：\n${failed.map(f => f.name).join('\n')}`,
        '恢复出厂未完全成功',
        { type: 'warning', confirmButtonText: '知道了' }
      )
      return
    }

    location.reload()
  } catch (_) {}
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

/* ===== 两层结构（tabs + 身份摘要条）===== */
.settings-tabs { margin-bottom: 6px; }
.settings-tabs :deep(.el-tabs__header) { margin-bottom: 14px; }
.settings-tabs :deep(.el-tabs__nav-wrap::after) { height: 1px; }
.settings-tabs :deep(.el-tabs__item) { font-size: 14px; }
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

/* ===== 账户与授权（1.1）===== */
.badge-ok { color: var(--ok) !important; }
.license-status { padding: 4px 0 12px; }
.license-status__main { display: flex; align-items: baseline; gap: 10px; margin-bottom: 8px; }
.license-status__label { font-size: 13px; color: var(--text-3); }
.license-status__tier { font-size: 18px; font-weight: 600; color: var(--text-1, #1a1b1c); }
.license-status__meta { font-size: 12px; color: var(--text-2, #606266); line-height: 1.8; }
.license-activate-btn { margin-bottom: 10px; }
.license-compare { margin-top: 4px; }
.license-compare__grid { font-size: 12px; }
.license-compare__row { display: flex; align-items: center; padding: 6px 0; border-bottom: 1px dashed var(--line-2, #f0f0f0); }
.license-compare__name { flex: 1; color: var(--text-1, #1a1b1c); }
.license-compare__cell { width: 64px; text-align: center; color: var(--text-3, #999); }
.license-compare__cell.on { color: var(--ok); font-weight: 600; }
.license-compare__legend { display: flex; gap: 24px; padding: 8px 0 0; color: var(--text-3, #999); }
.license-compare__legend-item { width: 64px; text-align: center; }
.license-dialog__tip { font-size: 12px; color: var(--text-3); margin-bottom: 10px; }
.license-dialog__error { font-size: 12px; color: var(--danger, #ea6668); margin-top: 8px; }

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

/* ===== 数据管理 ===== */
.data-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.data-actions--grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; margin-bottom: 14px; }
.data-actions--grid :deep(.el-button) { margin: 0; width: 100%; }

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
.feedback-email { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 12px; }
.feedback-email__label { font-size: 13px; color: var(--text-2); }
.feedback-email__hint { font-size: 12px; color: var(--text-mute); flex: 1 1 100%; }

/*
  隐藏入口的落点：版本号看起来是普通文字，但键盘也能触发
  （v-activate 补的 role/tabindex/keydown 就在这里起作用），
  聚焦时给个可见的圈 —— 否则键盘用户 Tab 到一个"看不见的按钮"上。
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
</style>
