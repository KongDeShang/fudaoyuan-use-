/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-drawer
    ref="drawerRef"
    :model-value="modelValue"
    size="72%"
    direction="rtl"
    :with-header="false"
    :modal="false"
    modal-class="profile-drawer-modal"
    class="profile-drawer"
    @update:model-value="$emit('update:modelValue', $event)"
    @closed="$emit('closed')"
  >
    <div v-if="!student" class="profile-empty">
      <EmptyState icon="User" title="未找到该学生" description="可能已被删除，请返回列表刷新" />
    </div>

    <div v-else class="profile">
      <!-- v2.9 E3：跟手拖拽关闭。抓手在抽屉顶部，往右拖 = 关闭 -->
      <div class="profile-drawer__grip" @pointerdown="startDrag" aria-hidden="true">
        <span class="profile-drawer__grip-bar"></span>
      </div>
      <!-- 头部：照片 + 身份 + 标签 -->
      <header class="profile__head">
        <AvatarChip
          :name="student.name"
          :gender="student.gender"
          :photo="photo"
          size="large"
          :show-info="false"
        />
        <div class="profile__ident">
          <div class="profile__name">
            {{ student.name }}
            <span v-if="student.gender" class="profile__gender">{{ student.gender }}</span>
          </div>
          <div class="profile__meta">
            {{ [student.studentNo, student.class, student.major].filter(Boolean).join(' · ') }}
          </div>
        </div>

        <div class="profile__tags">
          <StatusBadge :label="student.status" :variant="statusVariant" />
          <!-- P2：重点 / 危机标签图标化 —— 扫一眼识别状态，不靠读字 -->
          <el-tag v-if="focusLevel" :type="focusVariant" size="small" effect="plain" class="profile__tag-icon">
            <el-icon :size="12" aria-hidden="true"><Warning /></el-icon>{{ focusLevelLabel(focusLevel) }}
          </el-tag>
          <el-tag v-if="isCrisis" type="danger" size="small" effect="dark" class="profile__tag-icon">
            <el-icon :size="12" aria-hidden="true"><FirstAidKit /></el-icon>心理危机
          </el-tag>
        </div>

        <!-- v2.9 E1：上一条/下一条 —— 按班连续浏览档案不必反复开关抽屉 -->
        <div class="profile__nav" role="group" aria-label="切换学生">
          <el-tooltip :content="navSiblings.prev ? ('上一条：' + navSiblings.prev.name) : '已是第一位'" placement="bottom">
            <el-button size="small" :disabled="!navSiblings.prev" @click="goAdjacent(-1)" aria-label="上一条">
              <el-icon><ArrowLeft /></el-icon>
            </el-button>
          </el-tooltip>
          <el-tooltip :content="navSiblings.next ? ('下一条：' + navSiblings.next.name) : '已是最后一位'" placement="bottom">
            <el-button size="small" :disabled="!navSiblings.next" @click="goAdjacent(1)" aria-label="下一条">
              <el-icon><ArrowRight /></el-icon>
            </el-button>
          </el-tooltip>
        </div>

        <div class="profile__actions">
          <el-dropdown trigger="click" @command="onExportCommand">
            <el-button size="small">
              <el-icon><Download /></el-icon> 导出档案
              <el-icon><ArrowDown /></el-icon>
            </el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="md">导出 Markdown</el-dropdown-item>
                <el-dropdown-item command="json">导出 JSON</el-dropdown-item>
                <el-dropdown-item command="all">导出全部（MD + JSON）</el-dropdown-item>
                <el-dropdown-item command="materials" divided>导出材料包（含附件）</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
          <el-button size="small" @click="$emit('edit', student)">编辑资料</el-button>
          <el-button size="small" text @click="$emit('update:modelValue', false)">关闭</el-button>
        </div>
      </header>

      <!-- 记录规模一览：让人一眼知道"这个学生有多少东西" -->
      <div class="profile__counts">
        <span class="profile__counts-total">共 {{ profile.totalRecords }} 条记录</span>
        <span v-for="c in countChips" :key="c.key" class="profile__count-chip">
          {{ c.label }} {{ c.value }}
        </span>
      </div>
      <div class="profile__insights">
        <span class="profile__completeness" :class="{ 'is-low': completeness.percent < 70 }">
          资料完整 {{ completeness.percent }}%
        </span>
        <span v-if="completeness.missing.length" class="profile__missing">
          缺口：{{ completeness.missing.slice(0, 3).join('、') }}
        </span>
        <span v-if="latestChange" class="profile__latest-change" :title="latestChange">最近：{{ latestChange }}</span>
        <button
          v-if="focusRecord"
          type="button"
          class="profile__focus"
          :title="focusDetail || '查看重点关注记录'"
          @click="jumpToSection('focus', focusRecord.id)"
        >
          重点关注{{ focusLevel ? ` · ${focusLevelLabel(focusLevel)}` : '' }}
        </button>
      </div>

      <el-tabs v-model="activeTab" class="profile__tabs">
        <!--
          画像（批次三 · 3B）：默认页签，打开抽屉先看这个。
          分数全部来自 utils/riskRadar.js 的纯函数，这一层只负责排版 ——
          哪一维几分、为什么是这个分，都能在那边复算（tests/riskRadar.test.js）。
        -->
        <el-tab-pane v-if="profileFeatureOk" label="画像" name="profile">
          <!-- 画像按「事实 → 风险 → 行动」三段组织：先看人，再看风险，最后处理。 -->
          <section class="pf-block" aria-labelledby="pf-facts">
            <div class="pf-block__head">
              <span id="pf-facts" class="pf-block__label">事实</span>
              <span class="pf-block__hint">身份、资料与记录规模</span>
            </div>

            <!-- 身份 + 核心标签（复用 P14 的标签机制，与列表页是同一批标签） -->
            <div class="pf-ident">
              <div class="pf-ident__main">
                <span class="pf-ident__name">{{ student.name }}</span>
                <span class="pf-ident__meta">
                  {{ [student.studentNo, student.class, student.major].filter(Boolean).join(' · ') }}
                </span>
              </div>
              <div class="pf-ident__tags">
                <el-tag v-for="t in profileTags" :key="t.key" :type="t.type" size="small" effect="light">
                  {{ t.label }}
                </el-tag>
                <span v-if="!profileTags.length" class="pf-ident__notag">暂无自动标签</span>
              </div>
            </div>

            <!-- 六宫格指标卡 -->
            <div class="pf-grid">
              <div
                v-for="m in metrics"
                :key="m.key"
                class="pf-card"
                :class="`is-${m.tone}`"
              >
                <div class="pf-card__label">{{ m.label }}</div>
                <div class="pf-card__value">
                  {{ m.value }}<em v-if="m.unit" class="pf-card__unit">{{ m.unit }}</em>
                </div>
                <div class="pf-card__note">{{ m.note }}</div>
              </div>
            </div>

            <!-- 四个记录模块：最近一条、待跟进、资料缺口，一眼知道哪块需要补 -->
            <div class="pf-modules" aria-label="记录模块概览">
              <button
                v-for="m in moduleSummaries"
                :key="m.key"
                type="button"
                class="pf-module"
                @click="jumpToModule(m.key)"
              >
                <span class="pf-module__head">
                  <span class="pf-module__label">{{ m.label }}</span>
                  <span class="pf-module__count">{{ m.count }} 条</span>
                </span>
                <span class="pf-module__latest">
                  {{ m.latest ? `${m.latest.date || '无日期'} · ${m.latest.title}` : '暂无记录' }}
                </span>
                <span class="pf-module__state">
                  <span v-if="m.pending" class="is-pending">待跟进 {{ m.pending }}</span>
                  <span v-else-if="m.gap" class="is-gap">{{ m.gap }}</span>
                  <span v-else class="is-ok">暂无待跟进</span>
                </span>
              </button>
            </div>
          </section>

          <section class="pf-block" aria-labelledby="pf-risks">
            <div class="pf-block__head">
              <span id="pf-risks" class="pf-block__label">风险</span>
              <span class="pf-block__hint">五维依据与综合等级</span>
            </div>

            <h3 class="section-title">
              风险雷达
              <span class="section-title__count">1 分最低 · 5 分最高</span>
            </h3>
            <!-- P1：轴的「—」要有图例，否则"为什么这根轴没数"只能靠猜 -->
            <div class="pf-radar__legend">— 表示该维度无记录，不参与综合等级</div>
            <div class="pf-radar">
              <svg
                class="pf-radar__svg"
                :viewBox="radarShape.viewBox"
                :width="radarShape.width"
                :height="radarShape.height"
                role="img"
                :aria-label="`五维风险雷达，综合等级 ${radar.overall.label}`"
              >
                <polygon
                  v-for="ring in radarShape.rings"
                  :key="`ring${ring.level}`"
                  class="pf-radar__ring"
                  :points="ring.points"
                />
                <line
                  v-for="(spoke, i) in radarShape.spokes"
                  :key="`spoke${i}`"
                  class="pf-radar__spoke"
                  :x1="spoke.x1" :y1="spoke.y1" :x2="spoke.x2" :y2="spoke.y2"
                />
                <polygon class="pf-radar__area" :points="radarShape.shape" />
                <circle
                  v-for="axis in radarShape.axes"
                  :key="`dot${axis.key}`"
                  class="pf-radar__dot"
                  :class="{ 'is-unknown': !axis.known }"
                  :cx="axis.x" :cy="axis.y" r="3"
                />
                <text
                  v-for="axis in radarShape.axes"
                  :key="`lab${axis.key}`"
                  class="pf-radar__label"
                  :class="{ 'is-unknown': !axis.known }"
                  :x="axis.lx" :y="axis.ly"
                  :text-anchor="axis.anchor"
                  :dominant-baseline="axis.baseline"
                >{{ axis.text }}</text>
              </svg>

              <div class="pf-radar__side">
                <div class="pf-overall" :class="`is-${riskTone(radar.overall.score, radar.overall.score != null)}`">
                  <div class="pf-overall__label">综合等级</div>
                  <div class="pf-overall__value">
                    {{ radar.overall.label }}<em v-if="radar.overall.score != null">{{ radar.overall.score }} 级</em>
                  </div>
                  <div class="pf-overall__reason">{{ radar.overall.reason }}</div>
                  <!-- 只在真算出等级时才说"覆盖面不全"。一个什么记录都没有的学生，
                       score 是 null、上面已经写着"不下结论"，再补一句"等级只在有依据
                       的维度上算"就成了自相矛盾：没有等级可算。 -->
                  <div
                    v-if="radar.overall.score != null && radar.coverage.known < radar.coverage.total"
                    class="pf-overall__coverage"
                  >
                    仅 {{ radar.coverage.known }}/{{ radar.coverage.total }} 个维度有记录，等级只在有依据的维度上算
                  </div>
                </div>
              </div>
            </div>

            <div class="pf-dims">
              <div v-for="d in radar.dimensions" :key="d.key" class="pf-dim" :class="`is-${riskTone(d.score, d.known)}`">
                <span class="pf-dim__label">{{ d.label }}</span>
                <span class="pf-dim__bar"><i :style="{ width: (d.known ? d.score : 1) * 20 + '%' }"></i></span>
                <span class="pf-dim__score">{{ d.known ? d.score : '—' }}</span>
                <span class="pf-dim__reason" :title="d.hint">{{ d.reason }}</span>
              </div>
            </div>

            <!-- P3-1 · T3.2：预警强度 + 规则命中（组合横幅置顶）。 -->
            <div v-if="alertRankEntry && alertRankEntry.score > 0" class="pf-strength">
              <span class="pf-strength__label">预警强度</span>
              <span class="pf-strength__value">{{ alertRankEntry.score }} / 100</span>
              <span v-if="alertRankEntry.rank" class="pf-strength__rank">全班第 {{ alertRankEntry.rank }}</span>
            </div>

            <div v-if="comboAlerts.length || ruleHitAlerts.length" class="pf-rule-hits">
              <div class="pf-rule-hits__head">
                <span class="pf-rule-hits__label">规则命中</span>
                <span class="pf-rule-hits__hint">命中的预警规则与依据</span>
              </div>
              <div v-for="c in comboAlerts" :key="c.id" class="pf-combo">
                <div class="pf-combo__head">
                  <strong class="pf-combo__name">{{ c.ruleName }}</strong>
                  <span class="pf-combo__members">{{ comboMemberNames(c).join(' · ') }}</span>
                </div>
                <div class="pf-combo__msg">{{ c.message }}</div>
              </div>
              <details v-for="hit in ruleHitAlerts" :key="hit.id" class="pf-rule-hit">
                <summary class="pf-rule-hit__summary">
                  <span class="pf-rule-hit__name">{{ hit.ruleName }}</span>
                  <span class="pf-rule-hit__msg">{{ hit.message }}</span>
                </summary>
                <ul v-if="hit.why && hit.why.length" class="pf-rule-hit__why">
                  <li v-for="(w, i) in hit.why" :key="i">{{ w }}</li>
                </ul>
              </details>
            </div>
          </section>

          <section class="pf-block" aria-labelledby="pf-actions">
            <div class="pf-block__head">
              <span id="pf-actions" class="pf-block__label">行动</span>
              <span class="pf-block__hint">先处理风险，再补资料</span>
            </div>

            <div v-if="ruleActions.length" class="pf-rule-actions">
              <div class="pf-rule-actions__head">
                <span class="pf-rule-actions__title">来自预警</span>
                <span class="pf-rule-actions__sub">点击生成确认卡，确认后才写入</span>
              </div>
              <button
                v-for="action in ruleActions"
                :key="action.alertId + action.key"
                type="button"
                class="pf-next__item is-risk"
                @click="runRuleAction(action)"
              >
                <span class="pf-next__label">{{ action.label }}</span>
                <span class="pf-next__hint">{{ action.ruleName }}</span>
                <span class="pf-next__go" aria-hidden="true">→</span>
              </button>
            </div>

            <div class="pf-next">
              <div class="pf-next__head">
                <span class="pf-next__title">下一步</span>
                <span class="pf-next__sub">按风险与资料缺口排序</span>
              </div>
              <button
                v-for="action in nextActions"
                :key="action.key"
                type="button"
                class="pf-next__item"
                :class="`is-${action.tone}`"
                @click="jumpToSection(action.section)"
              >
                <span class="pf-next__label">{{ action.label }}</span>
                <span v-if="action.hint" class="pf-next__hint">{{ action.hint }}</span>
                <span class="pf-next__go" aria-hidden="true">→</span>
              </button>
              <div v-if="!nextActions.length" class="pf-next__empty">
                暂无待处理，资料和近期记录都比较完整。
              </div>
            </div>

            <!-- 近期动态 / 完整轨迹：模块 + 时间范围对两种视图同时生效。 -->
            <TimelineFilterBar
              v-model:module="timelineModule"
              v-model:range="timelineRange"
              :count="visibleTimelineCount"
            />
            <div class="profile-view-switch">
              <button
                type="button"
                class="pv-chip"
                :class="{ 'pv-chip--on': profileView === 'recent' }"
                @click="profileView = 'recent'"
              >近期动态</button>
              <button
                type="button"
                class="pv-chip"
                :class="{ 'pv-chip--on': profileView === 'trace' }"
                @click="profileView = 'trace'"
              >完整轨迹</button>
            </div>

            <template v-if="profileView === 'recent'">
              <div v-if="recentTimeline.length" class="timeline">
                <div
                  v-for="(item, i) in recentTimeline.slice(0, 10)"
                  :key="item.recordId || i"
                  v-activate
                  class="timeline__item timeline__item--jump"
                  :title="`跳到「${tabLabelOfSection(item.section)}」并定位`"
                  @click="jumpToSection(item.section, item.recordId)"
                >
                  <div class="timeline__date">{{ item.date }}</div>
                  <div class="timeline__body">
                    <span class="timeline__kind">{{ item.sectionLabel }}</span>
                    <span class="timeline__title">{{ item.title }}</span>
                    <span v-if="item.text" class="timeline__text">{{ item.text }}</span>
                  </div>
                  <span class="timeline__go">查看</span>
                </div>
              </div>
              <EmptyState
                v-else
                icon="Clock"
                :title="hasTimelineFilter ? '当前筛选下没有记录' : '暂无带日期的记录'"
              />
            </template>

            <template v-else>
              <TimelineView :events="trajectoryFiltered" @jump="onTimelineJump" />
            </template>
          </section>
        </el-tab-pane>

        <!-- 概览 -->
        <el-tab-pane label="概览" name="overview">
          <StudentProfileOverview
            :talk-count="talkCount"
            :absent-count="absentCount"
            :avg-score-text="avgScoreText"
            :profile="profile"
          />
        </el-tab-pane>

        <!-- 基础信息 -->
        <el-tab-pane label="基础信息" name="basics">
          <h3 class="section-title">学籍信息</h3>
          <el-descriptions v-if="profile.basics.length" :column="2" border size="small">
            <el-descriptions-item v-for="p in profile.basics" :key="p.label" :label="p.label">
              {{ p.value }}
            </el-descriptions-item>
          </el-descriptions>
          <EmptyState v-else icon="Document" title="暂无基础信息" />

          <h3 class="section-title">户籍与住址</h3>
          <el-descriptions v-if="profile.household.length" :column="2" border size="small">
            <el-descriptions-item v-for="p in profile.household" :key="p.label" :label="p.label">
              {{ p.value }}
            </el-descriptions-item>
          </el-descriptions>
          <EmptyState v-else icon="Location" title="暂无户籍信息" description="可在「编辑资料」里补充户口所在地与户口性质" />

          <h3 class="section-title">联系方式</h3>
          <el-descriptions v-if="profile.contact.length" :column="2" border size="small">
            <el-descriptions-item v-for="p in profile.contact" :key="p.label" :label="p.label">
              {{ p.value }}
            </el-descriptions-item>
          </el-descriptions>
          <EmptyState v-else icon="Phone" title="暂无联系方式" />

          <template v-if="profile.family.members.length">
            <h3 class="section-title">家庭情况</h3>
            <div class="profile__family">
              <p v-if="profile.family.count" class="profile__family-count">
                家庭共 {{ profile.family.count }} 人（含本人）
              </p>
              <div v-for="(m, i) in profile.family.members" :key="i" class="profile__family-member">
                <span class="profile__family-role">{{ m.role }}</span>
                <span class="profile__family-name">{{ m.name || '未登记' }}</span>
                <span v-if="m.phone" class="profile__family-cell">{{ m.phone }}</span>
                <span v-if="m.health" class="profile__family-cell">
                  <em class="profile__family-tag">身体</em>{{ m.health }}
                </span>
                <span v-if="m.job" class="profile__family-cell">
                  <em class="profile__family-tag">工作</em>{{ m.job }}
                </span>
                <span v-if="m.note && m.note !== '无'" class="profile__family-cell profile__family-note">
                  <em class="profile__family-tag">备注</em>{{ m.note }}
                </span>
              </div>
            </div>
          </template>
          <EmptyState
            v-else-if="student.id"
            icon="HomeFilled"
            title="暂无家庭信息"
            description="可在「编辑资料 → 家庭情况」补充家庭成员"
          />

          <template v-if="student.class">
            <h3 class="section-title">班级职务</h3>
            <div v-if="currentPositions.length" class="profile__positions">
              <span
                v-for="p in currentPositions"
                :key="p.id"
                class="profile__position-tag"
                :title="`${p.org || student.class} · ${p.startDate || ''}`"
              >{{ p.position }}</span>
            </div>
            <p v-else class="profile__empty-hint">暂无任职记录，可到「党团与关怀 → 班团组织」登记班干部</p>
          </template>

          <template v-if="student.class">
            <h3 class="section-title">个人课表</h3>
            <MiniSchedule
              :lessons="classSchedule"
              :semester="semesterInfo"
              :class-name="student.class"
            />
          </template>

          <template v-if="student.notes">
            <h3 class="section-title">备注</h3>
            <p class="profile__notes">{{ student.notes }}</p>
          </template>
        </el-tab-pane>

        <!-- 成绩：学业成绩 + 综测成绩 -->
        <el-tab-pane label="成绩" name="scores">
          <!-- 学业成绩 -->
          <div class="scores-head">
            <div class="stat-grid">
              <div class="stat-grid__item">
                <div class="stat-grid__value">{{ avgScoreText }}</div>
                <div class="stat-grid__label">加权平均分</div>
              </div>
              <div class="stat-grid__item">
                <div class="stat-grid__value">{{ profile.academics.summary.passRate }}%</div>
                <div class="stat-grid__label">及格率</div>
              </div>
              <div class="stat-grid__item">
                <div class="stat-grid__value">{{ gpaText }}</div>
                <div class="stat-grid__label">GPA</div>
              </div>
              <div class="stat-grid__item">
                <div class="stat-grid__value" :class="{ 'is-danger': profile.academics.summary.failingCount > 0 }">
                  {{ profile.academics.summary.failingCount }}
                </div>
                <div class="stat-grid__label">不及格</div>
              </div>
              <div class="stat-grid__item">
                <div class="stat-grid__value">{{ academicClassRankText }}</div>
                <div class="stat-grid__label">学业班级排名</div>
              </div>
              <div class="stat-grid__item">
                <div class="stat-grid__value">{{ academicMajorRankText }}</div>
                <div class="stat-grid__label">学业专业排名</div>
              </div>
              <div class="stat-grid__item">
                <div class="stat-grid__value">{{ zongceClassRankText }}</div>
                <div class="stat-grid__label">综测班级排名</div>
              </div>
              <div class="stat-grid__item">
                <div class="stat-grid__value">{{ zongceMajorRankText }}</div>
                <div class="stat-grid__label">综测专业排名</div>
              </div>
            </div>
            <el-button size="small" type="primary" plain @click="openAddRecord({ key: 'scores' })">
              <el-icon><Plus /></el-icon> 新增学业成绩
            </el-button>
          </div>

          <div v-if="profile.academics.scores.length" class="score-list">
            <div
              v-for="s in profile.academics.scores"
              :key="s.id || `${s.subject}-${s.date}`"
              class="score-row"
              :class="{ 'rec--focus': isFocusedRecord(s) }"
              :data-record-id="s.id || ''"
              v-activate
              @click="openScoreSubject(s.subject || s.course)"
            >
              <span class="score-row__subject">{{ s.subject || s.course || '未知科目' }}</span>
              <el-tag v-if="s.examType === '补考'" size="small" type="warning" effect="plain">补考</el-tag>
              <el-tag v-if="s.examType === '重修'" size="small" type="danger" effect="plain">重修</el-tag>
              <span class="score-row__credit" v-if="scoreCredit(s)">{{ scoreCredit(s) }} 学分</span>
              <span v-if="scoreParts(s)" class="score-row__parts">{{ scoreParts(s) }}</span>
              <span class="score-row__exam">{{ s.examName || '' }}</span>
              <span class="score-row__date">{{ s.date || '' }}</span>
              <span
                v-if="rowCourseState(s)"
                class="score-row__state"
                :class="`is-${rowCourseState(s).type}`"
              >{{ rowCourseState(s).label }}</span>
              <span class="score-row__value" :class="scoreClass(s)">{{ scoreText(s) }}</span>
              <span class="score-row__actions">
                <button
                  v-if="isFocusedRecord(s)"
                  type="button"
                  class="rec__source"
                  @click.stop="openSourcePage('scores', s)"
                >在模块页查看</button>
                <el-button link size="small" @click.stop="openEditRecord({ key: 'scores' }, s)">编辑</el-button>
                <el-button link size="small" type="danger" @click.stop="deleteRecord({ key: 'scores' }, s)">删除</el-button>
              </span>
            </div>
          </div>
          <EmptyState v-else icon="DataLine" title="暂无学业成绩" />

          <div v-if="profile.academics.classRank || profile.academics.credits" class="academic-extra">
            <span v-if="profile.academics.classRank">班级排名：{{ profile.academics.classRank }}</span>
            <span v-if="profile.academics.credits">已修学分：{{ profile.academics.credits }}</span>
            <span v-if="profile.academics.academicScore">学业成绩：{{ profile.academics.academicScore }}</span>
          </div>

          <!-- 综测成绩 -->
          <div class="scores-head scores-head--sub">
            <h3 class="section-title">
              综测成绩
              <span class="section-title__count">{{ zongceCount }}</span>
            </h3>
            <el-button size="small" type="primary" plain @click="openAddRecord({ key: 'zongce' })">
              <el-icon><Plus /></el-icon> 新增综测成绩
            </el-button>
          </div>

          <div v-if="profile.academics.zongce.length" class="zongce-list">
            <div
              v-for="z in profile.academics.zongce"
              :key="z.id || z.term"
              class="zongce-row"
              :class="{ 'rec--focus': isFocusedRecord(z) }"
              :data-record-id="z.id || ''"
            >
              <div class="zongce-row__main">
                <span class="zongce-row__term">{{ z.term || '（未填学期）' }}</span>
                <span class="zongce-row__total">{{ z.total ?? '-' }}<em>分</em></span>
                <span v-if="zongceRankOf(student, z.term, 'class')" class="zongce-row__rank">班级第 {{ zongceRankOf(student, z.term, 'class') }} 名</span>
                <span v-if="zongceRankOf(student, z.term, 'major')" class="zongce-row__rank">专业第 {{ zongceRankOf(student, z.term, 'major') }} 名</span>
                <span class="zongce-row__actions">
                  <button
                    v-if="isFocusedRecord(z)"
                    type="button"
                    class="rec__source"
                    @click="openSourcePage('zongce', z)"
                  >在模块页查看</button>
                  <el-button link size="small" @click="openEditRecord({ key: 'zongce' }, z)">编辑</el-button>
                  <el-button link size="small" type="danger" @click="deleteRecord({ key: 'zongce' }, z)">删除</el-button>
                </span>
              </div>
              <div v-if="zongceFields(z).length" class="zongce-row__dims">
                <span v-for="d in zongceFields(z)" :key="d.label" class="zongce-row__dim">
                  {{ d.label }} {{ d.value }}
                </span>
              </div>
            </div>
          </div>
          <EmptyState v-else icon="DataLine" title="暂无综测成绩" />
        </el-tab-pane>

        <!-- 其余页签共用一套记录渲染，由 RECORD_SECTIONS 驱动 -->
        <el-tab-pane
          v-for="tab in recordTabs"
          :key="tab.name"
          :label="tab.label"
          :name="tab.name"
        >
          <template v-for="section in sectionsOfTab(tab.name)" :key="section.key">
            <div class="section-head">
              <h3 class="section-title">
                {{ section.label }}
                <span class="section-title__count">{{ profile.counts[section.key] || 0 }}</span>
              </h3>
              <el-button
                v-if="getRecordEditor(section.key)"
                size="small"
                type="primary"
                plain
                @click="openAddRecord(section)"
              >
                <el-icon><Plus /></el-icon> 新增
              </el-button>
            </div>

            <div v-if="recordsOf(section).length" class="rec-list">
              <div
                v-for="(record, i) in recordsOf(section)"
                :key="record.id || i"
                class="rec"
                :class="{
                  'rec--flash': flashSection === section.key,
                  'rec--focus': isFocusedRecord(record)
                }"
                :data-record-id="record.id || ''"
              >
                <div class="rec__head">
                  <span class="rec__date">{{ recordDate(record, section.dateKeys) || '无日期' }}</span>
                  <span class="rec__title">{{ section.title(record) }}</span>
                  <StatusBadge
                    v-if="tagOf(section, record)"
                    :label="tagOf(section, record).label"
                    :variant="tagOf(section, record).variant"
                    size="small"
                  />
                  <button
                    v-if="isFocusedRecord(record)"
                    type="button"
                    class="rec__source"
                    @click.stop="openSourcePage(section.key, record)"
                  >在模块页查看</button>
                  <span v-if="getRecordEditor(section.key)" class="rec__actions">
                    <el-button link size="small" @click="openEditRecord(section, record)">编辑</el-button>
                    <el-button link size="small" type="danger" @click="deleteRecord(section, record)">删除</el-button>
                  </span>
                </div>
                <div v-if="visibleFields(section, record).length" class="rec__fields">
                  <div v-for="field in visibleFields(section, record)" :key="field.label" class="rec__field">
                    <span class="rec__label">{{ field.label }}</span>
                    <span class="rec__value">{{ field.text }}</span>
                  </div>
                </div>
              </div>
            </div>
            <EmptyState v-else icon="Files" :title="`暂无${section.label}记录`" />
          </template>
        </el-tab-pane>
      </el-tabs>

      <!-- 档案内直接维护记录：复用统一弹窗 -->
      <EditorModal
        ref="editorRef"
        :title="editTitle"
        :fields="editState.schema?.fields || []"
        :model-value="editState.data"
        width="600px"
        @submit="submitRecord"
      />
    </div>
  </el-drawer>

  <!-- 课程历次成绩抽屉 -->
  <ScoreSubjectDrawer
    v-model="scoreSubjectDrawerOpen"
    :subject="scoreSubjectDetail"
    :scores="drawerScores"
  />
</template>

<script setup>
/**
 * 学生全息档案抽屉。
 *
 * 用抽屉而不是新路由：不改变 route.path，侧边栏高亮和面包屑都不受影响，
 * 从列表点开、关掉、再点下一个，全程停在原来的筛选结果上。
 *
 * 聚合全部交给 utils/studentProfile.js 的纯函数 —— 这里只负责排版。
 */
import { ref, computed, watch, reactive, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { useAppStore } from '../../stores/appStore'
import StudentProfileOverview from './StudentProfileOverview.vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useFeature } from '../../features/useFeature'
import {
  buildStudentProfile,
  sectionsOfTab,
  getStudentPhoto,
  matchByStudent,
  recordDate,
  PROFILE_TABS,
  RECORD_SECTIONS
} from '../../utils/studentProfile'
import { isAbsent } from '../../utils/attendanceFields'
import { getRecordEditor } from '../../utils/recordEditorFields'
import { getMutationService } from '../../stores/mutation'
import { isFloatingLayer } from '../../utils/floatingLayer'
import { recordSensitiveRead } from '../../utils/sensitiveAccess'
import { uid, today, semesterWeekInfo } from '../../utils/dates'
import { termOf, currentTermOf } from '../../utils/term'
import { exportStudentArchive, downloadFile, buildStudentMarkdown, buildStudentJson, safeFilename } from '../../utils/studentExport'
import { packageEntriesForOwners, exportMaterialsPackage } from '../../utils/materialsPackage'
// 演示模式脱敏（第 6 期）：导出是「离开界面」的路径之一，必须与屏幕上同一套打码
import { demoModeOn, maskNameForDemo } from '../../utils/demoMask'
import { isPassing, isExcellent } from '../../utils/scoreStats'
import { buildScoreIndex, buildZongceIndex } from '../../utils/scoreIndex'
import { buildZongceRankMap, rankOf as zongceRankAt } from '../../utils/zongceRank'
// 总排名（学业 / 综测 × 班级 / 专业）：一次算完整张表，这里只查表
import { buildValueMap, buildRankMap, rankOf as totalRankAt, rankTextOf } from '../../utils/studentRank'
import { buildCreditResolvers } from '../../utils/creditResolver'
import { buildCourseIndex, findCourseForScore } from '../../utils/courseModel'
// P1-7：课程行学分与科目状态徽标 —— 与成绩页同源判定（scoreBoard.courseState）
import { buildCourseGroups, courseState } from '../../utils/scoreBoard'
import { focusLevelLabel } from '../../utils/focusLevel'
// 2.2：完整轨迹聚合 + 时间线组件
import { buildStudentTimeline } from '../../utils/timelineAgg'
import TimelineView from './TimelineView.vue'
import TimelineFilterBar from './TimelineFilterBar.vue'
import {
  profileCompleteness,
  latestProfileChange,
  nextActionsForStudent,
  moduleSummaries as buildModuleSummaries,
  filterTimelineEvents,
  firstSectionOfModule,
  sourcePathOfSection
} from '../../utils/studentProfileInsights'
// 批次三 3B：画像页的确定性计算层（五维雷达 + 六宫格指标），纯函数，可单测
import {
  buildRiskContextIndex, buildRiskRadar, buildProfileMetrics, buildRadarShape, riskTone
} from '../../utils/riskRadar'
import { rankAlerts, DEFAULT_RULES } from '../../ai-core/alertRules'
import { proposeWrite } from '../../utils/ai/writeConfirm'
import { studentTags } from '../../utils/studentTags'
import AvatarChip from '../input/AvatarChip.vue'
import StatusBadge from '../data-display/StatusBadge.vue'
import EmptyState from '../feedback/EmptyState.vue'
import EditorModal from '../modal/EditorModal.vue'
import MiniSchedule from './MiniSchedule.vue'
import ScoreSubjectDrawer from './ScoreSubjectDrawer.vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  studentId: { type: String, default: '' }
})

const emit = defineEmits(['update:modelValue', 'edit', 'closed'])

const store = useAppStore()
const mutation = getMutationService(store)

/**
 * 「画像」页属于标准版起（开关表 student.profile，评审 0.8）。
 *
 * 不够档位时：页签本身不画，**默认页签落到「概览」** —— 否则抽屉一打开就停在
 * 一个不存在的页签上，看到的是一片空白，比直接少了这个功能更像坏了。
 * 必须先解构再进模板：useFeature 返回的是一组 computed ref，嵌在对象里
 * 模板不会自动解包（Feeds.vue 那边踩过同一个坑）。
 */
const { ok: profileFeatureOk } = useFeature('student.profile')

// 批次三 3B：打开抽屉先落在「画像」页 —— 先看清这个人现在怎么样，
// 再往下才是逐条的原始记录。跳转（store.profileSection / 画像页的时间线）
// 会把它改走，这是有意的：用户点的是"那一条记录"，不是"画像"。
const activeTab = ref(profileFeatureOk.value ? 'profile' : 'overview')

// 任何入口把它设成 profile（默认值、换人重置、profileSection 跳转）都过这一道：
// 档位不够时拉回概览。用一个 watch 兜住全部入口，好过在每个 setter 上各写一遍。
watch(activeTab, (t) => {
  if (t === 'profile' && !profileFeatureOk.value) activeTab.value = 'overview'
})

// ===== 抽屉无遮罩：点击抽屉外部自动关闭 =====
// 抽屉 modal=false（避免遮罩吞掉外部点击，比如点左侧导航要跳转时被挡住）。
// 这里补一个 document 级监听：点在抽屉元素外 → 关闭抽屉；
// 外部元素（导航/按钮）自身仍能正常收到点击，一次点击 = 跳转 + 关闭。
// 判定用 pointerdown 而不是 click：按下那一刻就判定，不等整个点击走完。
const drawerRef = ref(null)
function onPointerDown(e) {
  if (!props.modelValue) return
  // 用 DOM 查询抽屉根容器（组件 ref 的 $el 在不同环境下指向不稳定），
  // 点在抽屉容器外才视为外部点击。
  const drawerEl = document.querySelector('.el-drawer.profile-drawer')
  if (drawerEl && !drawerEl.contains(e.target)) {
    // 点在浮层里：子抽屉（课程历次成绩等）、对话框、以及**自己家的下拉菜单与
    // 日期面板**（导出档案那个下拉就在这一类里）—— 交给它们自己处理，
    // 不关档案抽屉。这些浮层全被传送到 body 下，所以必须显式放行，
    // 判断见 utils/floatingLayer.js。
    if (isFloatingLayer(e.target)) return
    emit('update:modelValue', false)
    // 遮罩层已 pointer-events:none，点击应能穿透到下层；但不同环境对
    // fixed 遮罩的穿透行为不一致，这里用 elementFromPoint 找按下处的
    // 真实元素：若落在左侧导航项上，手动触发一次点击，保证
    // 「关抽屉 + 跳转」在一次点击内完成（navItem 已是事件目标时跳过）。
    try {
      const real = document.elementFromPoint(e.clientX, e.clientY)
      const navItem = real && real.closest('.nav-item')
      if (navItem && navItem !== e.target) navItem.click()
    } catch (_) { /* 穿透已生效或目标不可判定时保持只关抽屉 */ }
  }
}
onMounted(() => document.addEventListener('pointerdown', onPointerDown))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onPointerDown))

// ===== 档案内直接维护记录 =====
const editorRef = ref(null)
const editState = reactive({ collection: '', schema: null, editingId: null, data: {} })

const editTitle = computed(() => {
  if (!editState.schema) return ''
  const name = editState.schema.title || '记录'
  return editState.editingId ? `编辑${name}` : `新增${name}`
})

function openAddRecord(section) {
  const schema = getRecordEditor(section.key)
  if (!schema) return
  editState.collection = section.key
  editState.schema = schema
  editState.editingId = null
  editState.data = buildRecordData(schema, null)
  editorRef.value?.open()
}

function openEditRecord(section, record) {
  const schema = getRecordEditor(section.key)
  if (!schema) return
  editState.collection = section.key
  editState.schema = schema
  editState.editingId = record.id || null
  editState.data = buildRecordData(schema, record)
  editorRef.value?.open()
}

// ===== 单学生档案导出 =====
function onExportCommand(cmd) {
  if (!student.value) return
  // 演示模式（第 6 期）：导出物必须和屏幕上一样打码 —— 录屏时点一下「导出」
  // 就把学生姓名带出去，是这个开关存在的**唯一**理由。
  const demo = demoModeOn(store.settings)
  // 姓名里的 / \ : * ? " < > | 会让下载失败或被静默改名，先洗一遍。
  // 演示模式下**文件名也要打码**：它会留在下载记录与屏幕共享的标题栏里。
  const raw = demo ? maskNameForDemo(student.value.name) : (student.value.name || student.value.studentNo)
  const name = safeFilename(raw)
  if (cmd === 'materials') {
    const owners = []
    const seen = new Set()
    const add = (ownerType, list) => {
      for (const r of Array.isArray(list) ? list : []) {
        if (!r || !r.id || r.studentName !== student.value.name || r.subjectType === 'class') continue
        const key = `${ownerType}|${r.id}`
        if (seen.has(key)) continue
        seen.add(key)
        owners.push({ ownerType, ownerId: r.id })
      }
    }
    // 直接按集合收集，而不是从 profile.records 取：profile 只展示部分栏目，
    // 科创成果等材料也必须进“一人一档”包。
    add('honor', store.honor)
    add('finance', store.finance)
    add('comp.award', store.comp_awards)
    add('comp.work', store.comp_works)
    add('party', store.party)
    const entries = packageEntriesForOwners(store, owners)
    exportMaterialsPackage({
      fileName: `${name}-材料包.zip`,
      entries,
      summary: {
        type: 'studentMaterials',
        student: {
          name: demo ? maskNameForDemo(student.value.name) : student.value.name,
          studentNo: student.value.studentNo,
          className: student.value.class
        },
        records: owners.length,
        note: '一人一档材料包：只包含个人记录当前挂载的附件，不包含班级评议照片。'
      }
    })
    return
  }
  if (cmd === 'md') downloadFile(`${name}-档案.md`, buildStudentMarkdown(student.value, profile.value, { demo }), 'text/markdown')
  else if (cmd === 'json') downloadFile(`${name}-档案.json`, buildStudentJson(student.value, profile.value, { demo }), 'application/json')
  else exportStudentArchive(student.value, profile.value, { demo })
  ElMessage.success('档案已导出')
}

/** 构造编辑弹窗的初始值：固定带上该学生的关联键，其它字段取记录原值或默认值。 */
function buildRecordData(schema, record) {
  const data = { studentId: student.value?.id || '', studentName: student.value?.name || '' }
  for (const f of schema.fields) {
    if (f.type === 'switch') data[f.key] = record ? !!record[f.key] : false
    else if (record && record[f.key] !== undefined && record[f.key] !== null) data[f.key] = record[f.key]
    else data[f.key] = f.type === 'date' ? today() : ''
  }
  return data
}

function submitRecord(data) {
  const key = editState.collection
  if (!key || !student.value) return
  // 强制写回关联键：无论弹窗里有没有选人字段，这条记录都挂在当前学生名下
  const payload = { ...data, studentId: student.value.id, studentName: student.value.name }
  if (editState.editingId) {
    const idx = (store[key] || []).findIndex(r => r.id === editState.editingId)
    if (idx >= 0) {
      const result = mutation.updateRecord({
        collection: key,
        id: editState.editingId,
        patch: { ...payload, updatedAt: new Date().toISOString() },
        expectedRevision: store[key][idx].revision,
        reason: 'student-profile:update'
      })
      if (!result.ok) return ElMessage.error(result.conflict?.message || '更新失败')
    } else {
      return ElMessage.error('这条记录已不存在，可能已在别处被删除')
    }
    ElMessage.success('已更新')
  } else {
    const created = { ...payload, id: uid(String(key).slice(0, 6)) }
    const result = mutation.createRecord({
      collection: key,
      record: created,
      reason: 'student-profile:create'
    })
    if (!result.ok) return ElMessage.error(result.conflict?.message || '添加失败')
    ElMessage.success('已添加')
  }
}

async function deleteRecord(section, record) {
  const key = section.key
  const editor = getRecordEditor(key)
  if (!editor || !Array.isArray(store[key])) return
  try {
    await ElMessageBox.confirm(
      `确定删除这条${editor.title || '记录'}吗？误删可在操作日志撤销。`,
      '删除记录',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' }
    )
    const idx = store[key].findIndex(r => r.id === record.id)
    if (idx >= 0) {
      const snapshot = (() => {
        try { return JSON.parse(JSON.stringify(record)) } catch (_) { return null }
      })()
      const result = mutation.deleteRecord({
        collection: key,
        id: record.id,
        expectedRevision: record.revision,
        reason: 'student-profile:delete',
        auditExtra: snapshot
          ? { undoDelete: { collection: key, record: snapshot, index: idx } }
          : undefined
      })
      if (!result.ok) return ElMessage.error(result.conflict?.message || '删除失败')
      ElMessage.success('已删除')
    }
  } catch (_) {}
}

// 除「概览 / 基础信息 / 成绩」外，其余页签都由记录域驱动
const RECORD_TAB_NAMES = ['care', 'awards', 'growth', 'life']
const recordTabs = PROFILE_TABS.filter(t => RECORD_TAB_NAMES.includes(t.name))

// v2.9 E1 上下条导航：抽屉内自管当前学生（父组件保持单向 student-id 输入）。
// 在抽屉里点「上一条/下一条」直接切换，不打扰外部列表的选中态。
const activeStudentId = ref(props.studentId)
watch(() => props.studentId, (v) => { if (v) activeStudentId.value = v })
const student = computed(() => (store.students || []).find(s => s.id === activeStudentId.value)
  || (store.alumni || []).find(s => s.id === activeStudentId.value))
// 相邻学生：同班级优先（辅导员按班连续浏览档案），班级内不足两个再退回全表
const navSiblings = computed(() => {
  const cur = student.value
  if (!cur) return { prev: null, next: null }
  const pool = (store.students || []).filter(s => s.status !== '归档')
  const sameClass = pool.filter(s => s.class === cur.class)
  const base = sameClass.length > 1 ? sameClass : pool
  const idx = base.findIndex(s => s.id === cur.id)
  if (idx < 0) return { prev: null, next: null }
  return { prev: base[idx - 1] || null, next: base[idx + 1] || null }
})
function goAdjacent(dir) {
  const target = dir < 0 ? navSiblings.value.prev : navSiblings.value.next
  if (target) activeStudentId.value = target.id
}

// ===== v2.9 E3：抽屉跟手拖拽关闭（Apple 1:1 tracking 的桌面近似） =====
// rtl 抽屉：往右拖 = 关闭。拖拽中禁掉 EP 过渡动画，改由手动 transform 跟手；
// 松手超 30% 宽度 → 手动滑出后关闭；未超 → 回弹。
let dragX = 0
let dragStartX = 0
function startDrag(e) {
  if (e.button !== undefined && e.button !== 0) return
  const el = document.querySelector('.el-drawer.profile-drawer')
  if (!el) return
  el.classList.add('profile-drawer--dragging')
  dragX = 0
  dragStartX = e.clientX
  window.addEventListener('pointermove', onDragMove)
  window.addEventListener('pointerup', endDrag)
}
function onDragMove(e) {
  const el = document.querySelector('.el-drawer.profile-drawer')
  if (!el) return
  dragX = Math.max(0, e.clientX - dragStartX)
  el.style.transform = `translateX(${dragX}px)`
}
function endDrag() {
  window.removeEventListener('pointermove', onDragMove)
  window.removeEventListener('pointerup', endDrag)
  // 拖拽结束（含中途卸载）时把拖拽中那份残留收干净：见 onBeforeUnmount 的说明
  dragCleanup()
  const el = document.querySelector('.el-drawer.profile-drawer')
  if (!el) return
  const width = el.offsetWidth || 1
  if (dragX > width * 0.3) {
    el.style.transition = 'transform 0.3s cubic-bezier(.32,.72,0,1)'
    el.style.transform = 'translateX(100%)'
    slideCloseTimer = setTimeout(() => {
      slideCloseTimer = null
      el.classList.remove('profile-drawer--dragging')
      emit('update:modelValue', false)
    }, 300)
  } else {
    el.style.transition = 'transform 0.3s cubic-bezier(.32,.72,0,1)'
    el.style.transform = ''
    el.classList.remove('profile-drawer--dragging')
  }
}

/**
 * 拖拽与"滑出关闭"留下的两处残局（审计 U6）。
 *
 * ⚠️ 原先两个 window 监听只在 `endDrag` 里摘：拖拽**中途**组件被卸载
 * （切页/关窗/父组件销毁），`pointerup` 再也不会来，那两个监听就永远留着 ——
 * 它们闭包里捏着 `dragStartX`、`dragX` 与 DOM 查询，每拖一次卸载就多一份。
 * `flashTimer`（节点头上的 1.6 秒高亮）同理：卸载后定时器仍会跑，
 * 到点去改一个已经不存在的组件的 ref。
 *
 * 触发窗口很小（App.vue 那个全局实例基本不卸载），但"卸载后还在改状态"
 * 属于会被 React/Vue 一致性检查抓的那一类，也确实是这条链路上唯一的出口没关。
 */
let slideCloseTimer = null
function dragCleanup() {
  window.removeEventListener('pointermove', onDragMove)
  window.removeEventListener('pointerup', endDrag)
  if (slideCloseTimer) { clearTimeout(slideCloseTimer); slideCloseTimer = null }
}
onBeforeUnmount(() => {
  dragCleanup()
  if (flashTimer) { clearTimeout(flashTimer); flashTimer = null }
  if (locateTimer) { clearTimeout(locateTimer); locateTimer = null }
})
const profile = computed(() => buildStudentProfile(student.value, store))

// 2.2：画像页「近期动态 / 完整轨迹」切换；轨迹聚合全部域事件
const profileView = ref('recent')
const timelineModule = ref('')
const timelineRange = ref('all')
const locateRecordId = ref('')
const trajectoryEvents = computed(() => buildStudentTimeline(student.value, store))
const recentTimeline = computed(() => filterTimelineEvents(profile.value.timeline, {
  module: timelineModule.value,
  range: timelineRange.value,
  today: today()
}))
const trajectoryFiltered = computed(() => filterTimelineEvents(trajectoryEvents.value, {
  module: timelineModule.value,
  range: timelineRange.value,
  today: today()
}))
const visibleTimelineCount = computed(() =>
  profileView.value === 'recent' ? recentTimeline.value.length : trajectoryFiltered.value.length
)
const hasTimelineFilter = computed(() => !!timelineModule.value || timelineRange.value !== 'all')
const photo = computed(() => getStudentPhoto(student.value))

// ===== 批次三 3B：画像页 =====
//
// 上下文**建一次全体再查表**，不是每个维度各调一次：`buildContext` 是
// O(学生数 × 记录数) 的一次全表扫描（它内部还按学生逐个 filter 考勤/谈话/
// 成绩），每个 computed 现调一次就意味着开一次抽屉扫好几遍。
// computed 是惰性的，抽屉没打开时（student 为 null）这一整段都不会执行。
const riskCtxIndex = computed(() => buildRiskContextIndex(store))
const riskCtx = computed(() => (student.value ? riskCtxIndex.value.get(student.value.id) || null : null))
const radar = computed(() => buildRiskRadar(student.value, store, riskCtx.value))
const radarShape = computed(() => buildRadarShape(radar.value.dimensions, { size: 220 }))
// profile 与 ctx 都传进去，避免指标卡那条路把成绩和考勤再数一遍
const metrics = computed(() => buildProfileMetrics(student.value, store, {
  profile: profile.value, ctx: riskCtx.value, radar: radar.value
}))
// P14 的画像标签，与列表页卡片上的那几个是同一套（不是这里另打一份）
const profileTags = computed(() => (student.value ? studentTags(store, student.value) : []))

// 每次换人回到第一个页签（= 画像），否则点开第二个学生会停在上一个看的那一页。
// 时间筛选也一起复位：上一个学生筛的是"生活安全"，下一个人一打开就只剩一块，
// 看起来会像档案缺了数据。
watch(() => props.studentId, () => {
  activeTab.value = 'profile'
  profileView.value = 'recent'
  timelineModule.value = ''
  timelineRange.value = 'all'
  locateRecordId.value = ''
})

// 模块 M / 批次一 1C：跳到对应栏目页签并短暂高亮目标记录。
// 不直接 watch store.profileSection 然后立刻改 activeTab：它和 studentId 在同一
// tick 写入，两个 pre-flush watch 谁先谁后不受声明顺序保证（实测 overview 会盖掉跳转）。
// 改为经 nextTick 消费 —— 此时 studentId watch 已把 activeTab 重置为 overview，
// nextTick 里再跳到目标页签，顺序确定，不会再被覆盖。
//
// 触发的**两个来源**都要听：
//   · 抽屉打开（modelValue → true）：从别处跳进来时是这条；
//   · profileSection 本身变化：抽屉**已经开着**时点结论里的「成绩」链接是这条 ——
//     只听 modelValue 的话，抽屉开着时点同一个人、别的页签，界面一动不动，
//     而用户以为自己点坏了（这是批次一实测到的场景，AI 面板不关抽屉就能连点）。
const flashSection = ref('')
let flashTimer = null
function tabNameOfSection(sec) {
  if (sec === 'scores' || sec === 'zongce') return 'scores'
  // 两个固定页签的 key 和页签名同名，但**必须显式认**：走下面的 RECORD_SECTIONS
  // 查不到（它不是"记录域"），会落到 overview —— 表现是"跳到基础信息"变成了
  // "跳到概览"，而且不报错。批次一 1C 让 AI 回答直接落到这两个页签，才踩出来。
  if (sec === 'overview' || sec === 'basics') return sec
  const s = RECORD_SECTIONS.find(x => x.key === sec)
  return s ? s.tab : 'overview'
}
/**
 * 跳到某个记录域所在的页签，并把它短暂点亮。
 *
 * 两个调用方：下面消费 `store.profileSection`（从别处跳进来），
 * 以及画像页的「近期动态」里点某一行（抽屉已经开着，不走 store 那条路 ——
 * 走它得先写一个全局状态再等下一 tick，凭空绕一圈，还多一次 watch）。
 */
let locateTimer = null
function jumpToSection(sec, recordId = '') {
  if (!sec) return
  activeTab.value = tabNameOfSection(sec)
  flashSection.value = sec
  locateRecordId.value = recordId || ''
  if (flashTimer) clearTimeout(flashTimer)
  flashTimer = setTimeout(() => { flashSection.value = '' }, 1600)
  if (locateTimer) clearTimeout(locateTimer)
  if (recordId) {
    nextTick(() => scrollToRecord(recordId))
    locateTimer = setTimeout(() => { locateRecordId.value = '' }, 2200)
  }
}

function escapeAttr(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

function scrollToRecord(recordId) {
  if (!recordId || typeof document === 'undefined') return
  const drawer = document.querySelector('.el-drawer.profile-drawer')
  const el = drawer?.querySelector(`[data-record-id="${escapeAttr(recordId)}"]`)
  if (el && typeof el.scrollIntoView === 'function') {
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }
}

function isFocusedRecord(record) {
  return !!record?.id && locateRecordId.value === record.id
}

/** TimelineView 现在发的是 { section, recordId }；保留字符串入参兼容旧调用。 */
function onTimelineJump(payload) {
  if (typeof payload === 'string') jumpToSection(payload)
  else jumpToSection(payload?.section, payload?.recordId || '')
}

function jumpToModule(moduleKey) {
  jumpToSection(firstSectionOfModule(moduleKey) || 'overview')
}

/**
 * 从档案内回到那个记录所在的全局模块页。
 *
 * 用 hash 而不是注入 router：抽屉由 App.vue 挂在全局，外部入口（命令面板、
 * 各栏目）都可能打开它；hash 是路由的唯一真源，也不会在测试里多一层 router 依赖。
 * 带 student 与 focus 查询参数，模块页能按学生收窄，支持 focus 的页面还能继续定位。
 */
function openSourcePage(sectionKey, record) {
  const path = sourcePathOfSection(sectionKey)
  if (!path || !student.value || typeof window === 'undefined') return
  const params = new URLSearchParams()
  if (student.value.name) params.set('student', student.value.name)
  if (record?.id) params.set('focus', record.id)
  if (sectionKey === 'scores' && record?.courseId) {
    params.set('tab', 'course')
    params.set('course', record.courseId)
  }
  emit('update:modelValue', false)
  window.location.hash = `#${path}?${params.toString()}`
}

/** 页签名（"跳到「关怀记录」"的提示文案用）。查不到就退回"对应页签"，不硬编一个。 */
function tabLabelOfSection(sec) {
  const name = tabNameOfSection(sec)
  const tab = PROFILE_TABS.find(t => t.name === name)
  return tab ? tab.label : '对应页签'
}

function consumeSection() {
  const sec = store.profileSection
  if (!sec) return
  store.profileSection = '' // 消费即清，避免下次打开档案还跳
  // 经 nextTick 而不是当场跳：studentId 的 watch 会把 activeTab 重置成默认页，
  // 两个 pre-flush watch 谁先谁后不受声明顺序保证（实测会被盖掉）。
  nextTick(() => jumpToSection(sec))
}
watch([() => props.modelValue, () => store.profileSection], ([open]) => {
  if (open) {
    consumeSection()
    // B4-2：打开学生全息档案即记录一次敏感域只读审计（不记原文）。
    recordSensitiveRead(student.value?.name || '', ['psych', 'talks', 'discipline'])
  }
})

const statusVariant = computed(() => {
  const status = student.value?.status
  if (status === '在读') return 'success'
  if (status === '休学') return 'warning'
  if (status === '毕业') return 'info'
  if (status === '退学') return 'danger'
  return 'default'
})

const focusRecord = computed(() => {
  if (!student.value) return null
  return (store.focus || []).find(f => matchByStudent(f, student.value)) || null
})

const focusLevel = computed(() => focusRecord.value?.level || '')
const focusVariant = computed(() => {
  const level = focusLevel.value
  if (level === 'L1') return 'danger'
  if (level === 'L2') return 'warning'
  return 'info'
})
const focusDetail = computed(() => {
  const record = focusRecord.value
  if (!record) return ''
  return [record.category, record.reason].filter(Boolean).join(' · ')
})

const isCrisis = computed(() => {
  if (!student.value) return false
  return (store.psych || []).some(p => {
    if (!matchByStudent(p, student.value)) return false
    // 两套 schema：演示数据 level='危机'，表单写 riskLevel='高危'
    const level = p.level || p.riskLevel
    return (level === '危机' || level === '高危') && !p.relieved
  })
})

const talkCount = computed(() => profile.value.counts.talks || 0)

// 「缺勤次数」以前判的是 `a.status === '缺勤'`，而考勤的写入方只写 `type`
// （不写 `status`），所以这一格**恒为 0** —— 学生档案上明明列着一串缺勤记录，
// 顶上的统计却说他一次没缺过。改用与预警规则同一个判定。
const absentCount = computed(() =>
  (profile.value.records.attendance || []).filter(isAbsent).length
)
const completeness = computed(() => profileCompleteness(student.value, profile.value))
const latestChange = computed(() => latestProfileChange(profile.value))
const nextActions = computed(() => nextActionsForStudent({
  student: student.value,
  profile: profile.value,
  absentCount: absentCount.value
}))
// P3-1 · T3.2：预警强度与规则命中，只用一次 rankAlerts（内部一次 scanAlerts），
// 避免模板里重复整库扫描；与下面的 ruleActions 共用同一份结果。
const alertRanking = computed(() => rankAlerts(store))
const ruleAlerts = computed(() => {
  const id = student.value?.id
  const name = student.value?.name
  return alertRanking.value.alerts.filter(a => a.studentId === id || a.studentName === name)
})
const alertRankEntry = computed(() => {
  const id = student.value?.id
  return id ? alertRanking.value.byStudent.get(id) : undefined
})
const comboAlerts = computed(() => ruleAlerts.value.filter((/** @type {any} */ a) => Array.isArray(a.members)))
const ruleHitAlerts = computed(() =>
  ruleAlerts.value
    .filter((/** @type {any} */ a) => !Array.isArray(a.members) && a.bucket !== 'gap')
    .slice(0, 3)
)
const ruleNameById = new Map(DEFAULT_RULES.map((/** @type {any} */ r) => [r.id, r.name]))
function comboMemberNames(/** @type {any} */ combo) {
  return (combo.members || []).map((/** @type {string} */ rid) => ruleNameById.get(rid) || rid)
}
const ruleActions = computed(() =>
  ruleAlerts.value.flatMap((/** @type {any} */ alert) =>
    (alert.actions || []).map((/** @type {any} */ action) => ({
      ...action,
      ruleName: alert.ruleName,
      alertId: alert.id
    }))
  )
)
function runRuleAction(/** @type {any} */ action) {
  const result = proposeWrite({ tool: action.tool, params: action.params })
  if (result && result.error) ElMessage.error(result.error)
  else ElMessage.success(`已生成确认卡：${action.label}`)
}
const moduleSummaries = computed(() => buildModuleSummaries(profile.value, { today: today() }))

const avgScoreText = computed(() => {
  const avg = profile.value.academics.summary.avg
  return avg === null ? '-' : avg.toFixed(1)
})

const gpaText = computed(() => {
  const g = profile.value.academics.summary.gpa
  return g === null || g === undefined ? '-' : g.toFixed(3)
})

// ===== 排名：总学业（加权平均分）/ 总综测（历年平均总分），班级 / 专业 =====
//
// 算法搬去了 `utils/studentRank.js`：那边按「分组 × 口径」一次算完整张表，
// 这里只做查表；而且它第一次能被单测（名次错一位不会报错，只会让某个学生
// 显示成第 7 名而看到的人会当真）。
// 用 computeScoreStats 而不是自己再取一遍「每科最新」——排名和上面的
// 「加权平均分」是同一个概念，两份实现哪怕只在"取最新还是取最早"上差一点，
// 就会出现"平均分 78 却排在全班倒数"这种自相矛盾的组合。
// 两张表各建一份按姓名索引，索引只在成绩表本身变化时重建。
const scoreIndex = computed(() => buildScoreIndex(store.scores))
const zongceIndex = computed(() => buildZongceIndex(store.zongce))
const courseIndex = computed(() => buildCourseIndex(store.courses || []))
const scoreCreditOptions = computed(() => buildCreditResolvers({
  courses: store.courses || [],
  timetable: store.timetable || [],
  classOf: (name) => store.classOf?.(name) || '',
  fallbackTerm: store.settings?.semesterLabel || ''
}))

const academicRankMap = computed(() =>
  buildRankMap(
    store.students || [],
    buildValueMap(store.students || [], scoreIndex.value, 'score', scoreCreditOptions.value),
    'score'
  )
)
const zongceTotalRankMap = computed(() =>
  buildRankMap(store.students || [], buildValueMap(store.students || [], zongceIndex.value, 'zongce'), 'zongce')
)
function totalRankText(map, scope) {
  return rankTextOf(totalRankAt(map, student.value, scope))
}
const academicClassRankText = computed(() => totalRankText(academicRankMap.value, 'class'))
const academicMajorRankText = computed(() => totalRankText(academicRankMap.value, 'major'))
const zongceClassRankText = computed(() => totalRankText(zongceTotalRankMap.value, 'class'))
const zongceMajorRankText = computed(() => totalRankText(zongceTotalRankMap.value, 'major'))

// ===== 课程历次成绩时间线（抽屉） =====
// 内容渲染在 ScoreSubjectDrawer.vue 里；这里只留"开哪个科目"这一个状态。
const scoreSubjectDetail = ref('')
const scoreSubjectDrawerOpen = ref(false)
const drawerScores = computed(() => (student.value ? profile.value.academics.scores : []))
function openScoreSubject(subject) {
  if (!subject) return
  scoreSubjectDetail.value = subject
  scoreSubjectDrawerOpen.value = true
}

// ===== 综测成绩 =====
const zongceCount = computed(() => (profile.value.academics.zongce || []).length)

/**
 * 综测实时排名：按该学期总分，在同班/同专业学生中排序（不依赖录入的随机 rank）。
 *
 * 算法搬去了 `utils/zongceRank.js`：那里能单测，且是先按「学期 × 分组」
 * 一次算完整张表再查，而不是模板里每行现算 4 次。这里只做接线。
 */
const zongceRankMap = computed(() =>
  buildZongceRankMap(store.students || [], store.zongce || [], zongceIndex.value)
)

function zongceRankOf(stu, term, scope) {
  return zongceRankAt(zongceRankMap.value, stu, term, scope)
}

/** 综测分项：只列有值的，避免一行空的"思想品德 —"。 */
function zongceFields(z) {
  const dims = [
    ['思想品德', z.moral], ['学业水平', z.academic], ['体育健康', z.physical],
    ['美育素养', z.aesthetic], ['劳动实践', z.labor], ['创新实践', z.innovation]
  ]
  return dims
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([label, value]) => ({ label, value }))
}

// ===== 班级职务（基础信息页签，取自班团任职记录） =====
const currentPositions = computed(() => {
  if (!student.value?.id) return []
  return (store.org || [])
    .filter(r => r.studentId === student.value.id || r.studentName === student.value.name)
    .filter(r => !r.endDate)
    .sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)))
})

// ===== 班级课表（基础信息页签的简化网格） =====
// 网格本身在 MiniSchedule.vue 里（含它自己那套样式）；这里只负责把
// "该班的课"筛出来 + 算学期周次。周次算法在 dates.js，与课表页/考勤页共用
// 同一份 —— 原来这里内联写了一份，跨周边界的那几个小时会与课表页差一周。
const semesterInfo = computed(() => semesterWeekInfo(store.settings))

// 课表按学期分开存（批次 4b），而这个抽屉只有一份小网格 —— 显示**当前学期**
// 那一份（`currentTermOf`：设置里填的 → 数据里最新的 → ''）。
// 老课表没有 term 字段，回落成 '' 时照常显示：升级上来的机器不会看到空课表。
const classSchedule = computed(() => {
  if (!student.value?.class) return []
  const term = currentTermOf('timetable', store.timetable, store.settings?.semesterLabel)
  return (store.timetable || [])
    .filter(t => t.className === student.value.class)
    .filter(t => termOf('timetable', t, term) === term)
})

// 概览页顶部的小计数条：只显示有内容的域，避免一排 "0"。
// 成绩不在 RECORD_SECTIONS 里（它有自己的页签和统计口径），但 buildStudentProfile
// 的 totalRecords 是**把它算进去**的 —— 少了这一片，旁边的"共 N 条记录"就比
// 各片之和多出一截，用户一数就发现对不上。
const countChips = computed(() => {
  const chips = RECORD_SECTIONS
    .map(section => ({ key: section.key, label: section.label, value: profile.value.counts[section.key] || 0 }))
  const scoreChip = { key: 'scores', label: '成绩', value: profile.value.academics.scores.length }
  const zongceChip = { key: 'zongce', label: '综测', value: profile.value.academics.zongce.length }
  // 插在考勤之后：先"人"后"课"，与概览统计里的顺序一致
  const at = chips.findIndex(chip => chip.key === 'attendance') + 1
  chips.splice(at, 0, scoreChip, zongceChip)
  return chips.filter(chip => chip.value > 0)
})

function recordsOf(section) {
  return profile.value.records[section.key] || []
}

function tagOf(section, record) {
  return section.tag ? section.tag(record) : null
}

/** 只渲染真正有值的字段 —— 不显示一排"内容：（空）"。 */
function visibleFields(section, record) {
  return section.fields
    .map(field => ({ label: field.label, text: field.get(record) }))
    .filter(item => item.text !== '' && item.text !== undefined && item.text !== null)
}

function scoreText(record) {
  const score = parseFloat(record.score)
  if (!Number.isFinite(score)) return '-'
  const full = parseFloat(record.fullScore ?? record.full_score) || 100
  return `${score} / ${full}`
}

function courseOfScore(record) {
  return findCourseForScore(courseIndex.value, record)
}
function scoreCredit(record) {
  return courseOfScore(record)?.credit || record?.credit || ''
}
function scoreParts(record) {
  if ((record?.usualScore === '' || record?.usualScore == null)
    && (record?.finalScore === '' || record?.finalScore == null)) return ''
  return [
    record?.usualScore !== '' && record?.usualScore != null ? `平时 ${record.usualScore}` : '',
    record?.finalScore !== '' && record?.finalScore != null ? `期末 ${record.finalScore}` : ''
  ].filter(Boolean).join(' · ')
}

// P1-7：科目最新状态（及格/不及格/补考通过/补考不及格/重修中/重修通过）。
// 按科目分组取 courseState，只在**最新轮次记录行**上显示 —— 同一科目多次
// 考试时，旧轮次行不重复挂"重修中"，避免一行一个状态让人读晕。
const courseMeta = computed(() => {
  const meta = {}
  for (const g of buildCourseGroups(profile.value.academics.scores)) {
    meta[g.subject] = { state: courseState(g.recs), latestRec: g.recs[g.recs.length - 1] }
  }
  return meta
})
function rowCourseState(s) {
  const m = courseMeta.value[s.subject || s.course]
  if (!m || m.latestRec !== s) return null
  return m.state
}

// 及格/优秀判定一律走 scoreStats 的同一套得分率阈值，
// 不在这里另写一套 0.6 / 0.85（满分不是 100 的考试两套阈值会分叉）。
function scoreClass(record) {
  if (isPassing(record) === false) return 'is-danger'
  if (isExcellent(record) === true) return 'is-good'
  return ''
}
</script>

<style scoped>
.profile-empty { padding: 40px 0; }

.profile { padding: 0 4px 24px; }

/* 头部 —— v2.9 毛玻璃悬浮：滚动时头部钉在抽屉顶部，内容从玻璃下透出 */
.profile__head {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 4px 16px;
  border-bottom: 1px solid var(--line-2);
  flex-wrap: wrap;
  position: sticky;
  top: 0;
  z-index: 3;
  margin: 0 -4px;
  background: var(--glass-bg, rgba(255,255,255,0.66));
  backdrop-filter: var(--glass-blur, blur(20px) saturate(180%));
  -webkit-backdrop-filter: var(--glass-blur, blur(20px) saturate(180%));
}

.profile__ident { flex: 1; min-width: 180px; }

.profile__name {
  font-size: 20px;
  font-weight: 700;
  color: var(--text-1);
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.profile__gender { font-size: 13px; font-weight: 400; color: var(--text-3); }

.profile__meta { font-size: 13px; color: var(--text-3); margin-top: 4px; }

.profile__tags { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.profile__tag-icon .el-icon { margin-right: 3px; vertical-align: -2px; }

.profile__actions { display: flex; align-items: center; gap: 8px; }

/* v2.9 E1 上下条导航 */
.profile__nav { display: flex; align-items: center; gap: 4px; }

/* v2.9 E3 拖拽手柄 */
.profile-drawer__grip {
  height: 16px;
  display: flex; align-items: center; justify-content: center;
  cursor: grab; margin: 0 0 4px; user-select: none;
  touch-action: none;
}
.profile-drawer__grip-bar {
  width: 40px; height: 4px; border-radius: 2px;
  background: var(--line-strong);
  transition: background var(--dur-fast);
}
.profile-drawer__grip:hover .profile-drawer__grip-bar { background: var(--text-mute); }
.profile-drawer--dragging .profile-drawer__grip { cursor: grabbing; }
/* 拖拽期间禁掉 EP 进入/离开过渡，全程由手动 transform 控制 */
.el-drawer.profile-drawer--dragging,
.el-drawer.profile-drawer--dragging .el-drawer__body {
  transition: none !important;
  animation: none !important;
}

/* 计数条 */
.profile__counts {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding: 10px 0;
  font-size: 12px;
  color: var(--text-3);
}

.profile__counts-total { font-weight: 600; color: var(--text-2); }

.profile__count-chip {
  padding: 1px 8px;
  border-radius: var(--r-pill, 999px);
  background: var(--card-2, #fafafa);
  border: 1px solid var(--line-2);
}
.profile__insights {
  display: flex;
  align-items: center;
  gap: 8px 14px;
  flex-wrap: wrap;
  padding: 0 0 10px;
  font-size: 12px;
  color: var(--text-3);
}
.profile__completeness {
  padding: 2px 9px;
  border-radius: 999px;
  color: var(--success-ink);
  background: var(--ok-soft);
}
.profile__completeness.is-low { color: var(--warn-ink); background: var(--warn-soft); }
.profile__missing { color: var(--text-3); }
.profile__latest-change {
  min-width: 0;
  max-width: 420px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-2);
}
.profile__focus {
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--warn-ink, #8a5d0a);
  font: inherit;
  cursor: pointer;
  text-decoration: underline;
  text-decoration-thickness: 1px;
  text-underline-offset: 3px;
}
.profile__focus:hover { color: var(--text-1); }
.profile__focus:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 3px; }

/* 统计格 */
.stat-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
  gap: 10px;
  margin-bottom: 8px;
}

.stat-grid__item {
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm, 10px);
  background: var(--card, #fff);
  text-align: center;
}

.stat-grid__value { font-size: 20px; font-weight: 700; color: var(--text-1); }
.stat-grid__label { font-size: 12px; color: var(--text-3); margin-top: 2px; }

.is-warn { color: var(--warn-ink, #8a5d0a); }
.is-danger { color: var(--danger-ink, #b33431); }
.is-good { color: var(--success-ink, #0b7a51); }

/* 小节标题 */
.section-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-1);
  margin: 0;
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 20px 0 10px;
}

.section-title__count {
  font-size: 12px;
  font-weight: 500;
  color: var(--text-3);
  background: var(--card-2, #fafafa);
  border-radius: var(--r-pill, 999px);
  padding: 0 8px;
}

/* 档案内编辑的操作按钮（P1 行操作收敛：hover 行或键盘聚焦时才显现） */
.rec__actions { display: inline-flex; gap: 2px; margin-left: auto; opacity: 0; transition: opacity .15s ease; }
.rec:hover .rec__actions,
.rec:focus-within .rec__actions { opacity: 1; }
.scores-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
}
.scores-head .stat-grid { flex: 1; margin-bottom: 0; }
.score-row__actions { display: inline-flex; gap: 2px; flex-shrink: 0; opacity: 0; transition: opacity .15s ease; }
.score-row:hover .score-row__actions,
.score-row:focus-within .score-row__actions { opacity: 1; }

/* 时间线 */
.timeline { display: flex; flex-direction: column; }

.timeline__item {
  display: flex;
  gap: 12px;
  padding: 8px 0;
  border-bottom: 1px dashed var(--line-2);
}

.timeline__date { font-size: 12px; color: var(--text-3); width: 88px; flex-shrink: 0; }

.timeline__body { display: flex; gap: 8px; flex-wrap: wrap; align-items: baseline; }

.timeline__kind {
  font-size: 11px;
  color: var(--text-2);
  background: var(--accent-soft, rgba(107,138,255,0.12));
  border-radius: var(--r-pill, 999px);
  padding: 0 8px;
}

.timeline__title { font-size: 13px; color: var(--text-1); font-weight: 500; }
.timeline__text { font-size: 12px; color: var(--text-3); }

/* 画像页里那几条可以点着跳页签（概览页的那份是只读的，所以用修饰类区分） */
.timeline__item--jump {
  cursor: pointer;
  border-radius: var(--r-sm, 10px);
  padding-left: 6px;
  padding-right: 6px;
}
.timeline__item--jump:hover,
.timeline__item--jump:focus-visible { background: var(--card-2, #f7f8fa); outline: none; }
.timeline__item--jump:focus-visible { box-shadow: inset 0 0 0 2px var(--accent-soft, rgba(107,138,255,0.3)); }
.timeline__go {
  margin-left: auto;
  align-self: center;
  flex-shrink: 0;
  font-size: 12px;
  color: var(--accent, #6b8aff);
  opacity: 0.55;
}
.timeline__item--jump:hover .timeline__go,
.timeline__item--jump:focus-visible .timeline__go { opacity: 1; }

/* ===== 画像页（批次三 3B） ===== */

.pf-block { padding: 6px 0 4px; }
.pf-block + .pf-block {
  margin-top: 10px;
  padding-top: 16px;
  border-top: 1px solid var(--line-2);
}
.pf-block__head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 10px;
}
.pf-block__label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: .08em;
  color: var(--text-2);
}
.pf-block__label::before {
  content: '';
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--accent, #6b8aff);
}
.pf-block__hint { font-size: 11.5px; color: var(--text-mute); }

.pf-ident {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}
.pf-ident__name { font-size: 16px; font-weight: 700; color: var(--text-1); margin-right: 8px; }
.pf-ident__meta { font-size: 12px; color: var(--text-3); }
.pf-ident__tags { display: flex; gap: 6px; flex-wrap: wrap; }
.pf-ident__notag { font-size: 12px; color: var(--text-3); }

.pf-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 10px;
  margin-bottom: 4px;
}
.pf-modules {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-top: 12px;
}
.pf-module {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--card, #fff);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color .15s ease, background .15s ease;
}
.pf-module:hover { border-color: var(--accent); background: var(--card-2, #f8f9fc); }
.pf-module:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.pf-module__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.pf-module__label { font-size: 13px; font-weight: 600; color: var(--text-1); }
.pf-module__count { font-size: 11.5px; color: var(--text-mute); font-variant-numeric: tabular-nums; }
.pf-module__latest {
  overflow: hidden;
  color: var(--text-3);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pf-module__state { font-size: 11.5px; }
.pf-module__state .is-pending { color: var(--warn-ink, #8a5d0a); }
.pf-module__state .is-gap { color: var(--text-mute); }
.pf-module__state .is-ok { color: var(--success-ink, #0b7a51); }

@media (max-width: 720px) {
  .pf-modules { grid-template-columns: 1fr; }
}
.pf-card {
  padding: 12px;
  /* 左边那条色条是全卡唯一的"语气"：颜色不重复表达，正文一律用中性色 */
  border: 1px solid var(--line);
  border-left: 3px solid var(--line-2);
  border-radius: var(--r-sm, 10px);
  background: var(--card, #fff);
}
.pf-card__label { font-size: 12px; color: var(--text-3); }
.pf-card__value {
  font-size: 18px;
  font-weight: 700;
  color: var(--text-1);
  line-height: 1.35;
  word-break: break-all;
}
.pf-card__unit { font-size: 12px; font-weight: 500; color: var(--text-3); margin-left: 2px; font-style: normal; }
.pf-card__note { font-size: 12px; color: var(--text-2); margin-top: 2px; }
.pf-card.is-ok { border-left-color: var(--success-ink, #0b7a51); }
.pf-card.is-watch { border-left-color: var(--warn-ink, #8a5d0a); }
.pf-card.is-risk { border-left-color: var(--danger-ink, #b33431); }
.pf-card.is-risk .pf-card__value { color: var(--danger-ink, #b33431); }
.pf-card.is-watch .pf-card__value { color: var(--warn-ink, #8a5d0a); }

.pf-next {
  margin: 14px 0 4px;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: var(--r-md, 12px);
  background: var(--card);
}
.pf-next__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
}
.pf-next__title { font-size: 13px; font-weight: 600; color: var(--text-1); }
.pf-next__sub { font-size: 11.5px; color: var(--text-mute); }
.pf-next__item {
  display: flex;
  align-items: baseline;
  gap: 9px;
  width: 100%;
  padding: 8px 4px;
  border: 0;
  border-top: 1px solid var(--line-2);
  background: transparent;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.pf-next__item:hover .pf-next__label { color: var(--accent); }
.pf-next__item:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
  border-radius: 6px;
}
.pf-next__label { font-size: 13px; color: var(--text-1); }
.pf-next__hint { flex: 1; font-size: 11.5px; color: var(--text-mute); }
.pf-next__go { color: var(--text-mute); }
.pf-next__item.is-danger .pf-next__label { color: var(--danger-ink); }
.pf-next__item.is-warn .pf-next__label { color: var(--warn-ink); }
.pf-next__empty { padding: 8px 2px 4px; font-size: 12px; color: var(--text-mute); }
.pf-rule-actions { margin-bottom: 14px; }
.pf-rule-actions__head { display: flex; align-items: baseline; gap: 8px; margin-bottom: 4px; }
.pf-rule-actions__title { font-size: 13px; font-weight: 600; color: var(--text-1); }
.pf-rule-actions__sub { font-size: 11.5px; color: var(--text-mute); }

.pf-radar { display: flex; gap: 16px; align-items: center; flex-wrap: wrap; }
.pf-radar__legend {
  margin: -2px 0 8px; font-size: 12px; color: var(--text-3);
}
/* 宽高由打包里的 width/height 属性给（它比 size 大一圈，是为标签留的边），
   CSS 这里不能再钉一个固定值 —— 钉住就会把留出来的那圈边又切掉。 */
.pf-radar__svg { flex-shrink: 0; }
.pf-radar__ring { fill: none; stroke: var(--line-2); stroke-width: 1; }
.pf-radar__spoke { stroke: var(--line-2); stroke-width: 1; }
.pf-radar__area {
  fill: var(--accent-soft, rgba(107,138,255,0.18));
  stroke: var(--accent, #6b8aff);
  stroke-width: 2;
  stroke-linejoin: round;
}
.pf-radar__dot { fill: var(--accent, #6b8aff); }
.pf-radar__dot.is-unknown { fill: var(--text-3); }
.pf-radar__label { font-size: 11px; fill: var(--text-2); }
.pf-radar__label.is-unknown { fill: var(--text-3); }
.pf-radar__side { flex: 1; min-width: 200px; }

.pf-overall {
  padding: 12px;
  border: 1px solid var(--line);
  border-left: 3px solid var(--line-2);
  border-radius: var(--r-sm, 10px);
  background: var(--card, #fff);
}
.pf-overall.is-ok { border-left-color: var(--success-ink, #0b7a51); }
.pf-overall.is-watch { border-left-color: var(--warn-ink, #8a5d0a); }
.pf-overall.is-risk { border-left-color: var(--danger-ink, #b33431); }
.pf-overall__label { font-size: 12px; color: var(--text-3); }
.pf-overall__value { font-size: 22px; font-weight: 700; color: var(--text-1); }
.pf-overall__value em { font-size: 12px; font-weight: 500; color: var(--text-3); margin-left: 6px; font-style: normal; }
.pf-overall__reason { font-size: 12px; color: var(--text-2); margin-top: 6px; line-height: 1.6; }
.pf-overall__coverage { font-size: 12px; color: var(--warn-ink, #8a5d0a); margin-top: 6px; }

/* 逐维依据：雷达上每一轴为什么是这个分，摊开写在这里，不藏在提示气泡里 */
.pf-dims { display: flex; flex-direction: column; gap: 6px; margin: 12px 0 4px; }
.pf-dim {
  display: grid;
  grid-template-columns: 40px 84px 24px 1fr;
  align-items: center;
  gap: 8px;
  font-size: 12px;
}
.pf-dim__label { color: var(--text-2); }
.pf-dim__bar { height: 6px; border-radius: 999px; background: var(--card-2, #f0f0f0); overflow: hidden; }
.pf-dim__bar i { display: block; height: 100%; border-radius: 999px; background: var(--text-3); }
.pf-dim.is-ok .pf-dim__bar i { background: var(--success-ink, #0b7a51); }
.pf-dim.is-watch .pf-dim__bar i { background: var(--warn-ink, #8a5d0a); }
.pf-dim.is-risk .pf-dim__bar i { background: var(--danger-ink, #b33431); }
.pf-dim__score { text-align: center; font-weight: 600; color: var(--text-1); }
.pf-dim__reason { color: var(--text-3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* P3-1 · T3.2：预警强度与规则命中（组合横幅置顶） */
.pf-strength {
  display: flex; align-items: baseline; gap: 8px;
  padding: 10px 12px; margin-top: 12px;
  border: 1px solid var(--line); border-left: 3px solid var(--danger-ink, #b33431);
  border-radius: var(--r-sm, 10px); background: var(--card, #fff);
}
.pf-strength__label { font-size: 12px; color: var(--text-3); }
.pf-strength__value { font-size: 17px; font-weight: 700; color: var(--danger-ink, #b33431); }
.pf-strength__rank { font-size: 12px; color: var(--text-2); }

.pf-rule-hits { margin-top: 12px; display: flex; flex-direction: column; gap: 8px; }
.pf-rule-hits__head { display: flex; align-items: baseline; gap: 8px; }
.pf-rule-hits__label { font-size: 13px; font-weight: 600; color: var(--text-1); }
.pf-rule-hits__hint { font-size: 11.5px; color: var(--text-mute); }

.pf-combo {
  padding: 10px 12px;
  border: 1px solid var(--danger-ink, #b33431);
  border-radius: var(--r-sm, 10px);
  background: var(--danger-soft, rgba(179, 52, 49, 0.08));
}
.pf-combo__head { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.pf-combo__name { font-size: 13px; color: var(--danger-ink, #b33431); }
.pf-combo__members { font-size: 11.5px; color: var(--text-2); }
.pf-combo__msg { font-size: 12px; color: var(--text-2); margin-top: 4px; line-height: 1.5; }

.pf-rule-hit {
  border: 1px solid var(--line); border-radius: var(--r-sm, 10px);
  background: var(--card, #fff); overflow: hidden;
}
.pf-rule-hit__summary {
  display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap;
  padding: 9px 12px; cursor: pointer; list-style: none; user-select: none;
}
.pf-rule-hit__summary::-webkit-details-marker { display: none; }
.pf-rule-hit__name { font-size: 12.5px; font-weight: 600; color: var(--text-1); }
.pf-rule-hit__msg { font-size: 12px; color: var(--text-2); }
.pf-rule-hit__why { margin: 0; padding: 0 12px 10px 24px; font-size: 12px; color: var(--text-3); }
.pf-rule-hit__why li { margin: 2px 0; }

/* 记录列表 */
.rec-list { display: flex; flex-direction: column; gap: 8px; }

.rec {
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm, 10px);
  background: var(--card, #fff);
}

/* 模块 M：从档案卡片动态行点进来时，短暂高亮目标栏目记录 */
.rec--flash {
  animation: recFlash 1.6s ease;
  border-color: var(--accent);
}
.rec--focus {
  border-color: var(--accent, #6b8aff);
  box-shadow: 0 0 0 2px var(--accent-soft, rgba(107, 138, 255, .16));
}
.score-row.rec--focus,
.zongce-row.rec--focus {
  background: var(--accent-soft, rgba(107, 138, 255, .12));
}
.rec__source {
  border: 0;
  padding: 0 2px;
  background: transparent;
  color: var(--accent, #6b8aff);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  white-space: nowrap;
}
.rec__source:hover { text-decoration: underline; text-underline-offset: 2px; }
.rec__source:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; border-radius: 3px; }
@keyframes recFlash {
  0%, 60% { background: var(--accent-soft); }
  100% { background: var(--card, #fff); }
}

.rec__head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.rec__date { font-size: 12px; color: var(--text-3); width: 88px; flex-shrink: 0; }
.rec__title { font-size: 13px; font-weight: 600; color: var(--text-1); flex: 1; min-width: 80px; }

.rec__fields {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 2px 16px;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px dashed var(--line-2);
}

.rec__field { display: flex; gap: 8px; font-size: 12px; line-height: 1.7; }

.rec__label { color: var(--text-mute); flex-shrink: 0; min-width: 60px; }
.rec__value { color: var(--text-2); word-break: break-all; }

/* 成绩 */
.score-list { display: flex; flex-direction: column; }

.score-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 0;
  border-bottom: 1px dashed var(--line-2);
  font-size: 13px;
  cursor: pointer;
  transition: background .12s;
}
.score-row:hover { background: var(--accent-soft); }

.score-row__subject { font-weight: 500; color: var(--text-1); width: 110px; flex-shrink: 0; }
.score-row__credit { font-size: 11px; color: var(--text-2); background: var(--card-2, #f6f5f2); padding: 1px 8px; border-radius: 999px; flex-shrink: 0; }
.score-row__parts { font-size: 11px; color: var(--text-3); white-space: nowrap; }
.score-row__exam { color: var(--text-3); flex: 1; font-size: 12px; }
.score-row__date { color: var(--text-mute); font-size: 12px; width: 88px; }
/* P1-7 科目状态徽标：色块 + 文字双通道（不只看颜色） */
.score-row__state { font-size: 11px; padding: 1px 8px; border-radius: 999px; flex-shrink: 0; white-space: nowrap; }
.score-row__state.is-success { color: var(--success-ink); background: var(--ok-soft); }
.score-row__state.is-danger { color: var(--danger-ink); background: var(--danger-soft); }
.score-row__state.is-warning { color: var(--warn-ink); background: var(--warn-soft); }
.score-row__value { font-weight: 600; color: var(--text-1); width: 90px; text-align: right; }
/* 不及格要一眼看得出来：列表里 48/100 和 93/100 长得一样的话，
   "不及格 1" 这个统计数字指向哪一行就得自己去数 */
.score-row__value.is-danger { color: var(--danger-ink); }
.score-row__value.is-good { color: var(--success-ink); }

.academic-extra {
  display: flex;
  gap: 20px;
  margin-top: 12px;
  font-size: 13px;
  color: var(--text-2);
}

/* 综测成绩 */
.scores-head--sub { margin-top: 24px; }
.scores-head--sub .section-title { margin: 0; }

.zongce-list { display: flex; flex-direction: column; gap: 8px; }

.zongce-row {
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm, 10px);
  background: var(--card, #fff);
}

.zongce-row__main {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.zongce-row__term { font-weight: 600; color: var(--text-1); font-size: 13px; }
.zongce-row__total { font-size: 15px; font-weight: 700; color: var(--accent, #4f6ef7); }
.zongce-row__total em { font-style: normal; font-size: 11px; font-weight: 400; color: var(--text-mute); margin-left: 2px; }
.zongce-row__rank { font-size: 12px; color: var(--text-3); }
.zongce-row__actions { display: inline-flex; gap: 2px; margin-left: auto; opacity: 0; transition: opacity .15s ease; }
.zongce-row:hover .zongce-row__actions,
.zongce-row:focus-within .zongce-row__actions { opacity: 1; }

.zongce-row__dims {
  display: flex;
  gap: 4px 14px;
  flex-wrap: wrap;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px dashed var(--line-2);
}

.zongce-row__dim { font-size: 12px; color: var(--text-2); }
.zongce-row__dim::after { content: '分'; font-size: 10px; color: var(--text-mute); }

.profile__notes {
  font-size: 13px;
  color: var(--text-2);
  line-height: 1.7;
  white-space: pre-wrap;
  margin: 0;
}

/* 家庭情况 */
.profile__family { display: flex; flex-direction: column; gap: 6px; }

.profile__family-count {
  margin: 0;
  font-size: 12px;
  color: var(--text-3);
}

.profile__family-member {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding: 7px 10px;
  border: 1px solid var(--line);
  border-radius: var(--r-sm, 8px);
  background: var(--card, #fff);
  font-size: 13px;
}

.profile__family-role {
  font-size: 12px;
  font-weight: 600;
  color: var(--accent-ink);
  background: var(--accent-soft, rgba(107,138,255,0.12));
  border: 1px solid var(--accent-line, rgba(107,138,255,0.25));
  border-radius: var(--r-pill, 999px);
  padding: 1px 10px;
  flex-shrink: 0;
}

.profile__family-name { font-weight: 600; color: var(--text-1); }

.profile__family-cell { font-size: 12px; color: var(--text-2); display: inline-flex; align-items: center; gap: 4px; }

.profile__family-note { flex-basis: 100%; }

.profile__family-tag {
  font-style: normal;
  font-size: 11px;
  color: var(--text-mute);
  border: 1px solid var(--line);
  border-radius: 4px;
  padding: 0 4px;
}

.profile__empty-hint {
  font-size: 12px;
  color: var(--text-mute);
  margin: 0;
}

/* 班级职务标签 */
.profile__positions { display: flex; flex-wrap: wrap; gap: 6px; }
.profile__position-tag {
  font-size: 12px;
  font-weight: 600;
  color: var(--accent-ink);
  background: var(--accent-soft, rgba(107,138,255,0.12));
  border: 1px solid var(--accent-line, rgba(107,138,255,0.25));
  border-radius: var(--r-pill, 999px);
  padding: 3px 12px;
  cursor: default;
}

/* 页签内容切换过渡：从淡入 + 轻微上移开始，切换更灵动 */
.profile__tabs .el-tab-pane {
  animation: profile-tab-fade 0.28s ease both;
}
@keyframes profile-tab-fade {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: none; }
}

/* 2.2：画像页「近期动态 / 完整轨迹」切换 */
.profile-view-switch {
  display: inline-flex;
  gap: 4px;
  padding: 3px;
  margin-bottom: 14px;
  background: var(--card-2, #fafafa);
  border: 1px solid var(--line, #e8e8e8);
  border-radius: 999px;
}
.pv-chip {
  border: none;
  background: transparent;
  color: var(--text-3, #777);
  font-size: 12px;
  padding: 5px 16px;
  border-radius: 999px;
  cursor: pointer;
  transition: all .18s;
}
.pv-chip:hover { color: var(--text-1, #111); }
.pv-chip--on {
  background: var(--card, #fff);
  color: var(--text-1, #111);
  font-weight: 600;
  box-shadow: var(--sh-xs, 0 1px 2px rgba(0,0,0,.06));
}
</style>

<style>
/* 学生档案抽屉的遮罩（modal=false 时 Element Plus 仍会渲染一个拦截层）：
   让它不拦截点击 —— 点击抽屉外部 = 关闭抽屉 + 穿透到目标元素，一次点击完成。
   pointer-events 是继承属性，遮罩 none 会被抽屉面板继承导致整块面板不可点，
   因此必须给抽屉面板显式恢复 auto。 */
.profile-drawer-modal {
  pointer-events: none !important;
}
.profile-drawer {
  pointer-events: auto !important;
}
</style>
