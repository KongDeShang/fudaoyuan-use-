<template>
  <div class="scores-view">
    <div class="page-header">
      <h2 class="page-title">成绩管理</h2>
      <div class="header-actions">
        <el-radio-group v-model="view" size="small">
          <!-- 用 value 不用 label：全项目其它 8 个页面的 el-radio-button 都是 value=，
               只有这里还留着 2.6 之前的写法。Element Plus 2.14 会回落到 label 所以现在
               还能用，但每次渲染打一条弃用警告，且 3.0 起回落被移除后这两个按钮会直接失灵。 -->
          <el-radio-button value="classes">班级卡片</el-radio-button>
          <el-radio-button value="major">专业排名</el-radio-button>
        </el-radio-group>
        <el-button v-if="ui.activeTab === 'academic'" @click="onExportScores">
          <el-icon><Download /></el-icon> 导出成绩
        </el-button>
        <el-button v-if="ui.activeTab === 'academic'" type="primary" @click="openAddScore">
          <el-icon><Plus /></el-icon> 录入成绩
        </el-button>
        <el-button v-if="ui.activeTab === 'academic'" @click="openAddExam">
          <el-icon><DocumentAdd /></el-icon> 新建考试
        </el-button>
        <el-button v-else type="primary" @click="openAddZongce">
          <el-icon><Plus /></el-icon> 录入综测
        </el-button>
      </div>
    </div>

    <!-- P9：成绩数据分析面板（不依赖 AI，页面顶部直出） -->
    <DataPanel
      v-if="view === 'classes' && ui.activeTab === 'academic'"
      title="成绩数据分析"
      :brief="panelBrief"
      :kpis="panelKpis"
      :bars="panelBars"
      bar-legend="班级对比：条长=及格率，数值=加权均分 / 及格率"
    />

    <el-tabs v-model="ui.activeTab" class="score-tabs">
      <!-- 学业成绩 -->
      <el-tab-pane label="学业成绩" name="academic">
        <!-- 班级卡片总览 -->
        <template v-if="view === 'classes'">
          <div class="filter-row">
            <el-select v-model="ui.filterSemester" placeholder="选择学期" aria-label="选择学期" size="small" style="width: 260px">
              <el-option label="总成绩（全部学期）" value="" />
              <el-option v-for="t in semesterList" :key="t" :label="t" :value="t" />
            </el-select>
          </div>
          <div v-if="academicStats.count" class="score-stats">
            <div class="score-stat"><span class="score-stat__value">{{ academicStats.avgScore }}</span><span class="score-stat__label">{{ ui.filterSemester ? '学期加权均分' : '总成绩加权均分' }}</span></div>
            <div class="score-stat"><span class="score-stat__value">{{ pct(academicStats.passRate) }}</span><span class="score-stat__label">及格率</span></div>
          </div>
          <div v-if="academicClassCards.length" class="score-class-grid">
            <div v-for="g in academicClassCards" :key="g.className" class="score-class-card" v-activate @click="openClass('academic', g.className)">
              <div class="score-class-card__name">{{ g.className }}</div>
              <div class="score-class-card__nums">
                <span class="score-class-card__num score-class-card__num--fail">{{ g.failTimes }} 人次不及格</span>
                <span class="score-class-card__num">加权均分 {{ g.avgScore }}</span>
                <span class="score-class-card__num">及格率 {{ pct(g.passRate) }}</span>
              </div>
            </div>
          </div>
          <EmptyState v-else icon="DataLine" title="暂无学业成绩" description="点击「录入成绩」或「新建考试」开始">
            <template #action><el-button type="primary" @click="openAddScore">录入成绩</el-button></template>
          </EmptyState>
        </template>

        <!-- 班级内排名 -->
        <template v-if="view === 'class'">
          <div class="back-bar">
            <el-button link @click="view = 'classes'"><el-icon><ArrowLeft /></el-icon> 返回班级卡片</el-button>
            <span class="back-bar__title">{{ classDrawerName }} · 学业排名</span>
            <el-select v-model="ui.filterSemester" placeholder="选择学期" aria-label="选择学期" size="small" style="width: 220px; margin-left: auto">
              <el-option label="总成绩（全部学期）" value="" />
              <el-option v-for="t in semesterList" :key="t" :label="t" :value="t" />
            </el-select>
          </div>
          <div v-if="classAcademicStats.count" class="score-stats">
            <div class="score-stat"><span class="score-stat__value score-stat__value--fail">{{ classAcademicStats.failTimes }}</span><span class="score-stat__label">人次不及格</span></div>
            <div class="score-stat"><span class="score-stat__value">{{ classAcademicStats.avgScore }}</span><span class="score-stat__label">加权平均分</span></div>
            <div class="score-stat"><span class="score-stat__value">{{ pct(classAcademicStats.passRate) }}</span><span class="score-stat__label">及格率</span></div>
          </div>
          <el-card shadow="hover">
            <el-table v-if="classAcademicRanks.length" :data="classAcademicRanks" stripe style="width: 100%" max-height="560" row-class-name="clickable-row" @row-click="openScoreDetail">
              <el-table-column label="排名" width="70">
                <template #default="{ row }"><span class="rank-badge" :class="{ 'rank-badge--top': row.rank <= 3 }">{{ row.rank }}</span></template>
              </el-table-column>
              <el-table-column label="学生" min-width="180">
                <template #default="{ row }"><AvatarChip :name="row.name" :gender="store.genderOf(row.name)" size="small" /></template>
              </el-table-column>
              <el-table-column label="加权平均分" width="110" sortable prop="avg">
                <template #default="{ row }"><b>{{ row.avg }}</b></template>
              </el-table-column>
              <el-table-column label="不及格科目" width="110">
                <template #default="{ row }">
                  <span v-if="row.failCount" class="fail-tag">{{ row.failCount }} 门</span>
                  <span v-else class="ok-text">无</span>
                </template>
              </el-table-column>
              <el-table-column label="各科成绩" width="90" align="right">
                <template #default><span class="detail-link">查看 →</span></template>
              </el-table-column>
            </el-table>
            <EmptyState v-else icon="DataLine" title="该班暂无学业成绩" />
          </el-card>
        </template>

        <!-- 专业排名（学业） -->
        <template v-if="view === 'major'">
          <div class="filter-row">
            <el-select v-model="academicMajor" placeholder="选择专业" aria-label="选择专业" size="small" style="width: 220px">
              <el-option v-for="m in majorList" :key="m" :label="m" :value="m" />
            </el-select>
            <el-select v-model="ui.filterSemester" placeholder="选择学期" aria-label="选择学期" size="small" style="width: 220px">
              <el-option label="总成绩（全部学期）" value="" />
              <el-option v-for="t in semesterList" :key="t" :label="t" :value="t" />
            </el-select>
          </div>
          <el-card shadow="hover">
            <el-table v-if="academicMajorRows.length" :data="academicMajorRows" stripe style="width: 100%" max-height="560" row-class-name="clickable-row" @row-click="openScoreDetail">
              <el-table-column label="排名" width="70">
                <template #default="{ row }"><span class="rank-badge" :class="{ 'rank-badge--top': row.rank <= 3 }">{{ row.rank }}</span></template>
              </el-table-column>
              <el-table-column label="学生" min-width="180">
                <template #default="{ row }"><AvatarChip :name="row.name" :gender="store.genderOf(row.name)" size="small" /></template>
              </el-table-column>
              <el-table-column prop="cls" label="班级" width="120" />
              <el-table-column label="加权平均分" width="110" sortable prop="avg">
                <template #default="{ row }"><b>{{ row.avg }}</b></template>
              </el-table-column>
              <el-table-column label="各科成绩" width="90" align="right">
                <template #default><span class="detail-link">查看 →</span></template>
              </el-table-column>
            </el-table>
            <EmptyState v-else icon="DataLine" title="请选择专业查看同专业学业排名" />
          </el-card>
        </template>
      </el-tab-pane>

      <!-- 综测成绩 -->
      <el-tab-pane label="综测成绩" name="zongce">
        <!-- 班级卡片总览 -->
        <template v-if="view === 'classes'">
          <div class="filter-row">
            <el-select v-model="zongceCardTerm" placeholder="选择学期" aria-label="选择学期" size="small" style="width: 220px">
              <el-option label="总成绩（全部学期）" value="" />
              <el-option v-for="t in zongceTermList" :key="t" :label="t" :value="t" />
            </el-select>
          </div>
          <div v-if="zongceCardStats.count" class="score-stats">
            <div class="score-stat"><span class="score-stat__value">{{ zongceCardStats.avgTotal }}</span><span class="score-stat__label">平均总分</span></div>
            <div class="score-stat"><span class="score-stat__value">{{ zongceCardStats.maxTotal }}</span><span class="score-stat__label">最高总分</span></div>
          </div>
          <div v-if="zongceClassCards.length" class="score-class-grid">
            <div v-for="g in zongceClassCards" :key="g.className" class="score-class-card" v-activate @click="openClass('zongce', g.className)">
              <div class="score-class-card__name">{{ g.className }}</div>
              <div class="score-class-card__nums">
                <span class="score-class-card__num">平均分 {{ g.avgTotal }}</span>
                <span class="score-class-card__num">最高分 {{ g.bestTotal }}</span>
              </div>
            </div>
          </div>
          <EmptyState v-else icon="DataLine" title="暂无综测成绩" description="点击「录入综测」开始">
            <template #action><el-button type="primary" @click="openAddZongce">录入综测</el-button></template>
          </EmptyState>
        </template>

        <!-- 班级内综测排名 -->
        <template v-if="view === 'class'">
          <div class="back-bar">
            <el-button link @click="view = 'classes'"><el-icon><ArrowLeft /></el-icon> 返回班级卡片</el-button>
            <span class="back-bar__title">{{ classDrawerName }} · 综测排名</span>
            <el-select v-model="ui.classZongceTerm" placeholder="选择学期" aria-label="选择学期" size="small" style="width: 220px; margin-left: auto">
              <el-option v-for="t in zongceTermList" :key="t" :label="t" :value="t" />
            </el-select>
          </div>
          <div v-if="classZongceStats.count" class="score-stats">
            <div class="score-stat"><span class="score-stat__value">{{ classZongceStats.avgTotal }}</span><span class="score-stat__label">平均分</span></div>
            <div class="score-stat"><span class="score-stat__value">{{ classZongceStats.maxTotal }}</span><span class="score-stat__label">最高分</span></div>
          </div>
          <el-card shadow="hover">
            <el-table v-if="classZongceRanks.length" :data="classZongceRanks" stripe style="width: 100%" max-height="560" row-class-name="clickable-row" @row-click="openZongceDetail">
              <el-table-column label="排名" width="70">
                <template #default="{ row }"><span class="rank-badge" :class="{ 'rank-badge--top': row.rank <= 3 }">{{ row.rank }}</span></template>
              </el-table-column>
              <el-table-column label="学生" min-width="180">
                <template #default="{ row }"><AvatarChip :name="row.name" :gender="store.genderOf(row.name)" size="small" /></template>
              </el-table-column>
              <el-table-column label="学期" width="210" prop="term" />
              <el-table-column label="总分" width="100" sortable prop="total">
                <template #default="{ row }"><b>{{ row.total }}</b></template>
              </el-table-column>
              <el-table-column label="分项详情" width="90" align="right">
                <template #default><span class="detail-link">查看 →</span></template>
              </el-table-column>
            </el-table>
            <EmptyState v-else icon="DataLine" title="该班暂无综测成绩" />
          </el-card>
        </template>

        <!-- 专业排名（综测） -->
        <template v-if="view === 'major'">
          <div class="filter-row">
            <el-select v-model="zongceMajor" placeholder="选择专业" aria-label="选择专业" size="small" style="width: 220px">
              <el-option v-for="m in majorList" :key="m" :label="m" :value="m" />
            </el-select>
            <el-select v-model="zongceMajorTerm" placeholder="选择学期" aria-label="选择学期" size="small" style="width: 220px">
              <el-option label="总成绩（全部学期）" value="" />
              <el-option v-for="t in zongceTermList" :key="t" :label="t" :value="t" />
            </el-select>
          </div>
          <el-card shadow="hover">
            <el-table v-if="zongceMajorRows.length" :data="zongceMajorRows" stripe style="width: 100%" max-height="560" row-class-name="clickable-row" @row-click="openZongceDetail">
              <el-table-column label="排名" width="70">
                <template #default="{ row }"><span class="rank-badge" :class="{ 'rank-badge--top': row.rank <= 3 }">{{ row.rank }}</span></template>
              </el-table-column>
              <el-table-column label="学生" min-width="180">
                <template #default="{ row }"><AvatarChip :name="row.name" :gender="store.genderOf(row.name)" size="small" /></template>
              </el-table-column>
              <el-table-column prop="cls" label="班级" width="120" />
              <el-table-column prop="term" label="学期" width="210" />
              <el-table-column label="总分" width="100" sortable prop="total">
                <template #default="{ row }"><b>{{ row.total }}</b></template>
              </el-table-column>
              <el-table-column label="分项详情" width="90" align="right">
                <template #default><span class="detail-link">查看 →</span></template>
              </el-table-column>
            </el-table>
            <EmptyState v-else icon="DataLine" title="请选择专业查看同专业综测排名" />
          </el-card>
        </template>
      </el-tab-pane>

      <!-- 绩点 GPA（满绩点 4.0） -->
      <el-tab-pane label="绩点 GPA" name="gpa">
        <!-- 班级卡片总览 -->
        <template v-if="view === 'classes'">
          <div class="filter-row">
            <el-select v-model="gpaSemester" placeholder="选择学期" aria-label="选择学期" size="small" style="width: 260px">
              <el-option label="总成绩（全部学期）" value="" />
              <el-option v-for="t in semesterList" :key="t" :label="t" :value="t" />
            </el-select>
            <span class="gpa-max-tip">满绩点 4.0</span>
          </div>
          <div v-if="gpaStats.count" class="score-stats">
            <div class="score-stat"><span class="score-stat__value">{{ gpaStats.avg }}</span><span class="score-stat__label">{{ gpaSemester ? '学期平均绩点' : '总成绩平均绩点' }}</span></div>
            <div class="score-stat"><span class="score-stat__value">{{ gpaStats.max }}</span><span class="score-stat__label">最高绩点</span></div>
          </div>
          <div v-if="gpaClassCards.length" class="score-class-grid">
            <div v-for="g in gpaClassCards" :key="g.className" class="score-class-card" v-activate @click="openClass('gpa', g.className)">
              <div class="score-class-card__name">{{ g.className }}</div>
              <div class="score-class-card__nums">
                <span class="score-class-card__num">平均绩点 {{ g.avgGpa }}</span>
                <span class="score-class-card__num">最高绩点 {{ g.bestGpa }}</span>
              </div>
            </div>
          </div>
          <EmptyState v-else icon="DataLine" title="暂无绩点数据" description="由各学期成绩自动换算（满绩点 4.0）" />
        </template>

        <!-- 班级 GPA 排名 -->
        <template v-if="view === 'class'">
          <div class="back-bar">
            <el-button link @click="view = 'classes'"><el-icon><ArrowLeft /></el-icon> 返回班级卡片</el-button>
            <span class="back-bar__title">{{ classDrawerName }} · 绩点排名</span>
            <el-select v-model="gpaSemester" placeholder="选择学期" aria-label="选择学期" size="small" style="width: 260px; margin-left: auto">
              <el-option v-for="t in semesterList" :key="t" :label="t" :value="t" />
            </el-select>
          </div>
          <el-card shadow="hover">
            <el-table v-if="classGpaRanks.length" :data="classGpaRanks" stripe style="width: 100%" max-height="560" row-class-name="clickable-row" @row-click="openScoreDetail">
              <el-table-column label="排名" width="70">
                <template #default="{ row }"><span class="rank-badge" :class="{ 'rank-badge--top': row.rank <= 3 }">{{ row.rank }}</span></template>
              </el-table-column>
              <el-table-column label="学生" min-width="180">
                <template #default="{ row }"><AvatarChip :name="row.name" :gender="store.genderOf(row.name)" size="small" /></template>
              </el-table-column>
              <el-table-column label="绩点" width="120" sortable prop="gpa">
                <template #default="{ row }"><b :class="{ 'gpa-high': row.gpa >= 3.5 }">{{ row.gpa }}<span class="gpa-max">/4.0</span></b></template>
              </el-table-column>
              <el-table-column label="各科成绩" width="90" align="right">
                <template #default><span class="detail-link">查看 →</span></template>
              </el-table-column>
            </el-table>
            <EmptyState v-else icon="DataLine" title="该班暂无绩点数据" />
          </el-card>
        </template>

        <!-- 专业 GPA 排名 -->
        <template v-if="view === 'major'">
          <div class="filter-row">
            <el-select v-model="gpaMajor" placeholder="选择专业" aria-label="选择专业" size="small" style="width: 220px">
              <el-option v-for="m in majorList" :key="m" :label="m" :value="m" />
            </el-select>
            <el-select v-model="gpaSemester" placeholder="选择学期" aria-label="选择学期" size="small" style="width: 260px">
              <el-option label="总成绩（全部学期）" value="" />
              <el-option v-for="t in semesterList" :key="t" :label="t" :value="t" />
            </el-select>
            <span class="gpa-max-tip">满绩点 4.0</span>
          </div>
          <el-card shadow="hover">
            <el-table v-if="gpaMajorRows.length" :data="gpaMajorRows" stripe style="width: 100%" max-height="560" row-class-name="clickable-row" @row-click="openScoreDetail">
              <el-table-column label="排名" width="70">
                <template #default="{ row }"><span class="rank-badge" :class="{ 'rank-badge--top': row.rank <= 3 }">{{ row.rank }}</span></template>
              </el-table-column>
              <el-table-column label="学生" min-width="180">
                <template #default="{ row }"><AvatarChip :name="row.name" :gender="store.genderOf(row.name)" size="small" /></template>
              </el-table-column>
              <el-table-column prop="cls" label="班级" width="120" />
              <el-table-column label="绩点" width="120" sortable prop="gpa">
                <template #default="{ row }"><b :class="{ 'gpa-high': row.gpa >= 3.5 }">{{ row.gpa }}<span class="gpa-max">/4.0</span></b></template>
              </el-table-column>
              <el-table-column label="各科成绩" width="90" align="right">
                <template #default><span class="detail-link">查看 →</span></template>
              </el-table-column>
            </el-table>
            <EmptyState v-else icon="DataLine" title="请选择专业查看同专业绩点排名" />
          </el-card>
        </template>
      </el-tab-pane>
    </el-tabs>

    <!-- 学业成绩明细抽屉 -->
    <el-drawer v-model="scoreDetailOpen" size="620px">
      <template #header>
        <div class="detail-head">
          <AvatarChip :name="scoreDetailName" :gender="store.genderOf(scoreDetailName)" size="small" />
          <span class="detail-head__title">{{ scoreDetailSubject ? `${scoreDetailSubject} · 历次成绩` : '各科成绩明细' }}</span>
          <span v-if="!scoreDetailSubject && scoreDetailFailCount" class="detail-fail-badge">挂科 {{ scoreDetailFailCount }} 门</span>
          <el-button v-if="scoreDetailSubject" link class="detail-back" @click="scoreDetailSubject = ''">
            <el-icon><ArrowLeft /></el-icon> 返回科目列表
          </el-button>
        </div>
      </template>

      <!-- 科目列表 -->
      <template v-if="!scoreDetailSubject">
        <div v-if="scoreDetailGroups.length" class="course-list">
          <div v-for="g in scoreDetailGroups" :key="g.subject" class="course-item" v-activate @click="scoreDetailSubject = g.subject">
            <div class="course-item__main">
              <span class="course-item__subject">{{ g.subject }}</span>
              <el-tag :type="courseState(g.recs).type" size="small" effect="plain">{{ courseState(g.recs).label }}</el-tag>
            </div>
            <div class="course-item__meta">
              <span>{{ g.credit }} 学分</span>
              <span>绩点 {{ courseGpa(g.recs) }}</span>
              <span>{{ g.recs.length }} 次考试</span>
              <span class="detail-link">查看 →</span>
            </div>
          </div>
        </div>
        <EmptyState v-else icon="DataLine" title="暂无成绩" />
      </template>

      <!-- 科目历次成绩时间线 -->
      <template v-else>
        <div class="course-timeline">
          <div v-for="r in scoreDetailRowsForSubject(scoreDetailSubject)" :key="r.id" class="tl-item">
            <div class="tl-dot" :class="tlDotClass(r)"></div>
            <div class="tl-body">
              <div class="tl-head">
                <el-tag size="small" :type="scoreTypeTag(r.examType)" effect="plain">{{ r.examType }}</el-tag>
                <span class="tl-exam">{{ r.examName }}</span>
                <span class="tl-date">{{ r.date }}</span>
                <span v-if="r.type" class="tl-type">{{ r.type }}课 · {{ r.credit }} 学分</span>
              </div>
              <div class="tl-score">
                <template v-if="r.score !== '' && r.score != null">
                  <span class="tl-score__num" :class="{ 'fail-text': isPassing(r) === false }">{{ r.score }}<span class="tl-full">/{{ r.fullScore }}</span></span>
                  <span class="tl-gpa">绩点 {{ scoreToGpa(r.score) }}</span>
                </template>
                <span v-else class="tl-score__num tl-score__num--none">未出成绩</span>
                <el-tag size="small" :type="scoreStatusTag(r.status)" effect="plain">{{ r.status }}</el-tag>
              </div>
            </div>
          </div>
        </div>
      </template>
    </el-drawer>

    <!-- 综测成绩明细抽屉 -->
    <el-drawer v-model="zongceDetailOpen" size="620px">
      <template #header>
        <div class="detail-head">
          <AvatarChip :name="zongceDetailName" :gender="store.genderOf(zongceDetailName)" size="small" />
          <span class="detail-head__title">综测成绩明细</span>
        </div>
      </template>
      <el-table :data="zongceDetailRows" stripe size="small" style="width: 100%" max-height="560">
        <el-table-column prop="term" label="学期" width="220" />
        <el-table-column label="总分" width="90" sortable prop="total">
          <template #default="{ row }"><b>{{ row.total }}</b></template>
        </el-table-column>
        <el-table-column label="分项" min-width="260">
          <template #default="{ row }">
            <span class="zongce-dims">{{ zongceDimsText(row) || '—' }}</span>
          </template>
        </el-table-column>
      </el-table>
    </el-drawer>

    <!-- 学业成绩录入弹窗 -->
    <EditorModal ref="scoreEditorRef" :title="editingScoreId ? '编辑成绩' : '录入成绩'" :fields="scoreFormFields" :model-value="scoreFormData" @submit="onScoreSubmit" />
    <!-- 考试创建弹窗 -->
    <EditorModal ref="examEditorRef" title="新建考试" :fields="examFormFields" :model-value="examFormData" @submit="onExamSubmit" />
    <!-- 综测成绩录入弹窗 -->
    <EditorModal ref="zongceEditorRef" :title="zongceEditingId ? '编辑综测成绩' : '录入综测成绩'" :fields="zongceFormFields" :model-value="zongceFormData" width="640px" @submit="onZongceSubmit" />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useAppStore } from '../stores/appStore'
import { ElMessage } from 'element-plus'
import { today } from '../utils/dates'
import { useViewState } from '../utils/useViewState'
import { useCrud } from '../utils/useCrud'
import { scoreToGpa, isRecordPassed, computeScoreStats, examOrder, isPassing, aggregateRates } from '../utils/scoreStats'
import { exportCSV, exportXLS } from '../utils/exportSheets'
import { buildScoreIndex, scoreRecsOf, buildZongceIndex, zongceRecsOf } from '../utils/scoreIndex'
import { ZONGCE_GRADES, ZONGCE_DIMENSIONS, ZONGCE_TOTAL_MAX } from '../utils/constants/status'
import EmptyState from '../components/feedback/EmptyState.vue'
import DataPanel from '../components/analysis/DataPanel.vue'
import EditorModal from '../components/modal/EditorModal.vue'
import AvatarChip from '../components/input/AvatarChip.vue'

const store = useAppStore()

// 成绩页状态走共享存储（模块 E）：切页回来视角与学期筛选不丢。
const ui = useViewState('scores', { activeTab: 'academic', filterExam: '', filterSemester: '', classZongceTerm: '' })

// 当前页签与学期筛选都在 ui（上面的 useViewState）里 —— 这一层**不能再有**同名的
// 本地 ref：页面切到综测/绩点页时，模板读的却是那份永不更新的本地 ref，
// 表现是"学业页才有的按钮一直在、录入综测永远不出现"，而切页器明明是 ui.activeTab。
const view = ref('classes')          // classes | class | major
const classDrawerName = ref('')
const zongceCardTerm = ref('')
const academicMajor = ref('')
const zongceMajor = ref('')
const gpaMajor = ref('')
const zongceMajorTerm = ref('')
const gpaSemester = ref('')          // 绩点：'' = 全部学期（总绩点）
const examEditorRef = ref(null)

const majorList = computed(() => [...new Set(store.students.map(s => s.major).filter(Boolean))].sort())

// ===== 学业成绩：学生平均得分率 / 平均分 / 不及格科目数（可限定学期） =====
const semesterList = computed(() => {
  const sems = new Set(store.scores.map(r => {
    const m = (r.examName || '').match(/(20\d{2}-\d{4}学年第[一二]学期)/)
    return m ? m[1] : ''
  }).filter(Boolean))
  return [...sems].sort().reverse()
})

// 按姓名建索引：原来这里每次全表过滤 5000 条，而下面每个统计函数都要调它，
// 一个班级卡片就是"学生数 × 2"次全表扫描。索引只在成绩表本身变化时重建。
const scoreIndex = computed(() => buildScoreIndex(store.scores))

function scoreRecs(name, sem) {
  return scoreRecsOf(scoreIndex.value, name, sem)
}
// 排名分（专业/班级排名用）：平均得分率，一位小数。
//
// 原来这里自己拼了一套 `parseFloat(score) || 0` + `parseFloat(fullScore) || 100` ——
// 和 scoreStats 的 fullScoreOf 看着一样，但**没填分数的记录算成 0 分**参与平均，
// 一条「重修中」就能把一个学生的排名分拽下来。现在整段走 aggregateRates
// （只统计有分数的记录），与及格率、优秀率、AI 侧同一份口径。
function academicPct(name, sem) {
  const recs = scoreRecs(name, sem)
  if (!recs.length) return null
  const { avgRate } = aggregateRates(recs)
  return avgRate === null ? null : Math.round(avgRate * 10) / 10
}
// 学分加权平均成绩 = Σ(最新已出成绩×学分)/Σ学分
//
// 「每科最新已出成绩」取自 utils/scoreStats.js 的 computeScoreStats —— 与档案
// 抽屉、学业预警规则同一份实现。这里原来自己写了一遍"按 examOrder 排序取最后
// 一个"，排法与学分缺省值的细节和那边不一样，同一个学生就会出现两个平均分。
function academicAvg(name, sem) {
  const recs = scoreRecs(name, sem)
  if (!recs.length) return null
  const avg = computeScoreStats(recs).avg
  return avg === null ? null : Math.round(avg * 10) / 10
}
// 不及格科目数：按**得分率** < 60%，且只数有分数的记录。
// 原来判的是绝对分 `score < 60` —— 满分 50 的考试考 30 分（=60%）会被算成不及格。
function academicFailCount(name, sem) {
  return scoreRecs(name, sem).filter(r => isPassing(r) === false).length
}

// 绩点换算与平均学分绩点都归 utils/scoreStats.js（与档案抽屉、成绩统计共用）。
// 这里原来有一份手抄本：绩点档次是抄的，平均学分绩点自己算 —— 两处一旦改
// 一处就会对不上。现在整段调 computeScoreStats，只保留"没成绩返回 null"。
function gpaOf(name, sem) {
  const recs = scoreRecs(name, sem)
  if (!recs.length) return null
  return computeScoreStats(recs).gpa
}

// 学业统计（按选中学期；全部 = 历年总均分）
//
// 及格率/优秀率整段走 scoreStats.aggregateRates —— 与归档抽屉、AI 助手、
// 班级卡片同一份。这里原来自己写了一遍：按**绝对分** ≥60 / ≥85 判，
// 分母是学期内**全部**记录（没填分数的按 `|| 0` 算成 0 分参与）。
// 两处后果：满分不是 100 的考试（导入数据常见）两边及格率不同；
// 一条「重修中」凭空多一个不及格。
const academicStats = computed(() => {
  const sem = ui.filterSemester
  const recs = store.scores.filter(r => !sem || (r.examName || '').includes(sem))
  const names = new Set(recs.map(r => r.studentName))
  if (!recs.length || !names.size) return { count: 0, avgScore: '-', passRate: '-', excellentRate: '-' }
  const avgs = [...names].map(n => academicAvg(n, sem)).filter(a => a != null)
  const avg = avgs.length ? avgs.reduce((a, b) => a + b, 0) / avgs.length : 0
  const rates = aggregateRates(recs)
  return {
    count: names.size,
    avgScore: Math.round(avg * 10) / 10,
    passRate: rates.passRate === null ? '-' : rates.passRate,
    excellentRate: rates.excellentRate === null ? '-' : rates.excellentRate
  }
})

// P9：成绩页顶部可折叠分析面板的数据
const panelKpis = computed(() => [
  {
    label: '加权平均分',
    value: academicStats.value.avgScore === '-' ? '—' : `${academicStats.value.avgScore} 分`,
    hint: `覆盖 ${academicStats.value.count || 0} 名学生`
  },
  {
    label: '及格率',
    value: pct(academicStats.value.passRate),
    hint: '全部成绩人次口径'
  },
  {
    label: '不及格人次',
    value: academicClassCards.value.reduce((a, g) => a + (g.failTimes || 0), 0),
    hint: `共 ${academicClassCards.value.length} 个班有成绩`
  }
])

const panelBars = computed(() =>
  academicClassCards.value
    .map(g => ({
      label: g.className,
      value: g.passRate === '-' ? 0 : (g.passRate || 0),
      valueText: `${g.avgScore}分 / ${pct(g.passRate)}`
    }))
    .sort((a, b) => (b.value || 0) - (a.value || 0))
)

const panelBrief = computed(() => {
  if (!academicClassCards.value.length) return ''
  return `${academicClassCards.value.length} 个班 · 及格率 ${pct(academicStats.value.passRate)} · 不及格 ${academicClassCards.value.reduce((a, g) => a + (g.failTimes || 0), 0)} 人次`
})

// 学业班级卡片（不及格人次 + 班级加权均分 + 班级及格率）
const academicClassCards = computed(() => {
  const sem = ui.filterSemester
  const map = new Map()
  store.students.forEach(s => {
    if (!map.has(s.class)) map.set(s.class, { className: s.class, names: [] })
    map.get(s.class).names.push(s.name)
  })
  return [...map.values()].map(g => {
    // 班级的及格率是**把全班记录汇总后**算的一个比例，不是"各班及格率再平均"。
    // 用 aggregateRates 汇总是同一个函数，但注意它的入参是记录数组而不是
    // 每人一个率 —— 按人次算，与卡片上「不及格 N 人次」的措辞一致。
    const all = []
    let hasScore = 0
    g.names.forEach(name => {
      const recs = scoreRecs(name, sem)
      if (!recs.length) return
      hasScore++
      all.push(...recs)
    })
    if (!hasScore) return null
    const rates = aggregateRates(all)
    const avgs = g.names.map(n => academicAvg(n, sem)).filter(a => a != null)
    return {
      className: g.className,
      count: hasScore,
      totalCount: g.names.length,
      failTimes: rates.failed,
      avgScore: avgs.length ? Math.round(avgs.reduce((a, b) => a + b, 0) / avgs.length * 10) / 10 : '-',
      passRate: rates.passRate === null ? '-' : rates.passRate,
      label: ui.filterSemester || '总成绩'
    }
  }).filter(Boolean).sort((a, b) => a.className.localeCompare(b.className, 'zh'))
})

// 学业班级统计（当前班：人次不及格 + 加权平均分 + 及格率）
const classAcademicStats = computed(() => {
  const cls = classDrawerName.value
  const sem = ui.filterSemester
  const names = store.students.filter(s => s.class === cls).map(s => s.name)
  const all = []
  let hasScore = 0
  names.forEach(name => {
    const recs = scoreRecs(name, sem)
    if (!recs.length) return
    hasScore++
    all.push(...recs)
  })
  if (!hasScore) return { count: 0, failTimes: 0, avgScore: '-', passRate: '-' }
  const rates = aggregateRates(all)
  const avgs = names.map(n => academicAvg(n, sem)).filter(a => a != null)
  return {
    count: hasScore,
    failTimes: rates.failed,
    avgScore: avgs.length ? Math.round(avgs.reduce((a, b) => a + b, 0) / avgs.length * 10) / 10 : '-',
    passRate: rates.passRate === null ? '-' : rates.passRate
  }
})

// 学业班级排名
const classAcademicRanks = computed(() => {
  const cls = classDrawerName.value
  const sem = ui.filterSemester
  const names = store.students.filter(s => s.class === cls).map(s => s.name)
  const rows = names.map(name => ({
    name,
    pct: academicPct(name, sem),
    avg: academicAvg(name, sem),
    failCount: academicFailCount(name, sem)
  })).filter(r => r.avg != null).sort((a, b) => b.avg - a.avg)
  return rows.map((r, i) => ({ ...r, rank: i + 1 }))
})

// 学业专业排名
const academicMajorRows = computed(() => {
  const maj = academicMajor.value
  const sem = ui.filterSemester
  if (!maj) return []
  const names = store.students.filter(s => s.major === maj).map(s => s.name)
  const rows = names.map(name => ({
    name, cls: store.classOf(name), pct: academicPct(name, sem), avg: academicAvg(name, sem)
  })).filter(r => r.avg != null).sort((a, b) => b.avg - a.avg)
  return rows.map((r, i) => ({ ...r, rank: i + 1 }))
})

// ===== 绩点 GPA（满绩点 4.0） =====
const gpaClassCards = computed(() => {
  const sem = gpaSemester.value
  const map = new Map()
  store.students.forEach(s => {
    if (!map.has(s.class)) map.set(s.class, { className: s.class, names: [] })
    map.get(s.class).names.push(s.name)
  })
  return [...map.values()].map(g => {
    const rows = g.names.map(name => ({ gpa: gpaOf(name, sem) })).filter(r => r.gpa != null)
    if (!rows.length) return null
    return {
      className: g.className,
      count: rows.length,
      totalCount: g.names.length,
      avgGpa: Math.round(rows.reduce((a, b) => a + b.gpa, 0) / rows.length * 100) / 100,
      bestGpa: Math.max(...rows.map(r => r.gpa))
    }
  }).filter(Boolean).sort((a, b) => a.className.localeCompare(b.className, 'zh'))
})

const gpaStats = computed(() => {
  const sem = gpaSemester.value
  const names = new Set(store.scores.filter(r => !sem || (r.examName || '').includes(sem)).map(r => r.studentName))
  const gpas = [...names].map(n => gpaOf(n, sem)).filter(g => g != null)
  if (!gpas.length) return { count: 0, avg: '-', max: '-' }
  const avg = gpas.reduce((a, b) => a + b, 0) / gpas.length
  return {
    count: names.size,
    avg: Math.round(avg * 100) / 100,
    max: Math.max(...gpas)
  }
})

const classGpaRanks = computed(() => {
  const cls = classDrawerName.value
  const sem = gpaSemester.value
  const names = store.students.filter(s => s.class === cls).map(s => s.name)
  const rows = names.map(name => ({ name, gpa: gpaOf(name, sem) })).filter(r => r.gpa != null).sort((a, b) => b.gpa - a.gpa)
  return rows.map((r, i) => ({ ...r, rank: i + 1 }))
})

const gpaMajorRows = computed(() => {
  // 只认 gpaMajor：绩点页的专业下拉绑的是它。旧写法回退到 academicMajor，
  // 于是在学业页选过专业再切到绩点页，表格按学业专业算、下拉却显示空 —— 两处对不上。
  const maj = gpaMajor.value
  const sem = gpaSemester.value
  if (!maj) return []
  const names = store.students.filter(s => s.major === maj).map(s => s.name)
  const rows = names.map(name => ({ name, cls: store.classOf(name), gpa: gpaOf(name, sem) })).filter(r => r.gpa != null).sort((a, b) => b.gpa - a.gpa)
  return rows.map((r, i) => ({ ...r, rank: i + 1 }))
})

// ===== 综测：总分排名 =====
const zongceTermList = computed(() => {
  const terms = new Set(store.zongce.map(z => z.term).filter(Boolean))
  return [...terms].sort().reverse()
})

// 综测索引：学业成绩那边早就建了索引（见上面的 scoreIndex），综测这边一直
// 是"每个学生 × 全表 filter"。下面的卡片/排名一屏就是 240 个学生各扫一遍
// 500 多条，classZongceRanks 与 zongceMajorRows 每人还要扫两遍。
const zongceIndex = computed(() => buildZongceIndex(store.zongce))

// 每生历年综测平均总分（全部学期）
function zongceAvgTotal(name) {
  const recs = zongceRecsOf(zongceIndex.value, name)
  if (!recs.length) return null
  const avg = recs.reduce((a, z) => a + (parseFloat(z.total) || 0), 0) / recs.length
  return Math.round(avg * 10) / 10
}
// 每生最新学期综测等级（全部学期）
function zongceLatestGrade(name) {
  const recs = zongceRecsOf(zongceIndex.value, name)
  if (!recs.length) return ''
  const sorted = [...recs].sort((a, b) => (a.term || '').localeCompare(b.term || ''))
  return sorted[sorted.length - 1].grade || ''
}

function zongceTotalFor(name, term) {
  if (term) {
    // 原来这里是 `store.zongce.find(...)`：一条 term 条件下的查询要把整张表
    // 从头扫一遍。走索引后先取这个人的几条，再在几条里找。
    const rec = zongceRecsOf(zongceIndex.value, name, term)[0]
    return rec ? parseFloat(rec.total) : null
  }
  return zongceAvgTotal(name)
}
function zongceGradeOf(name, term) {
  if (term) {
    const rec = zongceRecsOf(zongceIndex.value, name, term)[0]
    return rec?.grade || ''
  }
  return zongceLatestGrade(name)
}

// 综测统计（按选中学期，满分 100）
const zongceCardStats = computed(() => {
  const term = zongceCardTerm.value || ''
  const names = new Set(store.zongce.filter(z => !term || z.term === term).map(z => z.studentName))
  const totals = [...names].map(n => zongceTotalFor(n, term)).filter(t => t != null)
  if (!totals.length) return { count: 0, avgTotal: '-', maxTotal: '-' }
  return {
    count: names.size,
    avgTotal: Math.round(totals.reduce((a, b) => a + b, 0) / totals.length * 10) / 10,
    maxTotal: Math.max(...totals)
  }
})

// 综测班级卡片
const zongceClassCards = computed(() => {
  const term = zongceCardTerm.value || ''
  const map = new Map()
  store.students.forEach(s => {
    if (!map.has(s.class)) map.set(s.class, { className: s.class, names: [] })
    map.get(s.class).names.push(s.name)
  })
  return [...map.values()].map(g => {
    const rows = g.names.map(name => ({ total: zongceTotalFor(name, term) })).filter(r => r.total != null)
    if (!rows.length) return null
    return {
      className: g.className,
      count: rows.length,
      totalCount: g.names.length,
      avgTotal: Math.round(rows.reduce((a, b) => a + b.total, 0) / rows.length * 10) / 10,
      bestTotal: Math.max(...rows.map(r => r.total))
    }
  }).filter(Boolean).sort((a, b) => a.className.localeCompare(b.className, 'zh'))
})

// 综测班级统计（当前班：平均分 + 最高分，随班级内学期选择联动）
const classZongceStats = computed(() => {
  const cls = classDrawerName.value
  const term = ui.classZongceTerm || ''
  const names = store.students.filter(s => s.class === cls).map(s => s.name)
  const totals = names.map(n => zongceTotalFor(n, term)).filter(t => t != null)
  if (!totals.length) return { count: 0, avgTotal: '-', maxTotal: '-' }
  return {
    count: totals.length,
    avgTotal: Math.round(totals.reduce((a, b) => a + b, 0) / totals.length * 10) / 10,
    maxTotal: Math.max(...totals)
  }
})

// 综测班级排名
const classZongceRanks = computed(() => {
  const cls = classDrawerName.value
  const term = ui.classZongceTerm || ''
  const names = store.students.filter(s => s.class === cls).map(s => s.name)
  const rows = names.map(name => ({
    name,
    total: zongceTotalFor(name, term),
    grade: zongceGradeOf(name, term),
    term: term || '总成绩（全部学期）'
  })).filter(r => r.total != null).sort((a, b) => b.total - a.total)
  return rows.map((r, i) => ({ ...r, rank: i + 1 }))
})

// 综测专业排名
const zongceMajorRows = computed(() => {
  const maj = zongceMajor.value
  const term = zongceMajorTerm.value || ''
  if (!maj) return []
  const names = store.students.filter(s => s.major === maj).map(s => s.name)
  const rows = names.map(name => ({
    name, cls: store.classOf(name),
    total: zongceTotalFor(name, term),
    grade: zongceGradeOf(name, term),
    term: term || '总成绩（全部学期）'
  })).filter(r => r.total != null).sort((a, b) => b.total - a.total)
  return rows.map((r, i) => ({ ...r, rank: i + 1 }))
})

function openClass(tab, className) {
  ui.activeTab = tab
  classDrawerName.value = className
  view.value = 'class'
}

// ===== 成绩明细抽屉 =====
const scoreDetailOpen = ref(false)
const scoreDetailName = ref('')
const scoreDetailSubject = ref('')   // '' = 科目列表；非空 = 该科目历次成绩时间线

// 按科目分组（时间线顺序：先学期、再 首考→补考→重修）。
// examOrder 已归 utils/scoreStats.js —— "取最新成绩"那边也要用它，
// 抄两份的话排序与取最新迟早会分叉。
const scoreDetailGroups = computed(() => {
  const recs = store.scores.filter(r => r.studentName === scoreDetailName.value)
  const map = {}
  recs.forEach(r => { (map[r.subject] ||= []).push(r) })
  return Object.values(map)
    .map(list => ({
      subject: list[0].subject,
      credit: list[0].credit,
      recs: [...list].sort((a, b) => examOrder(a.examName) - examOrder(b.examName))
    }))
    .sort((a, b) => a.subject.localeCompare(b.subject, 'zh'))
})

// 挂科门数（最新状态为不及格/补考不及格/重修中的科目数）
const scoreDetailFailCount = computed(() => {
  return scoreDetailGroups.value.filter(g => ['failed', 'makeupFail', 'retaking'].includes(courseState(g.recs).key)).length
})

function scoreDetailRowsForSubject(subject) {
  return scoreDetailGroups.value.find(g => g.subject === subject)?.recs || []
}

/**
 * 科目当前状态。
 *
 * 通过判定走 scoreStats 的 isRecordPassed（优先 status、缺失时按得分率回退，
 * PASS_RATIO ≥ 60%）。以前这里只认 `status === '已通过'`，而手录成绩
 * （scoreFormFields 那张表只有 studentName/examName/subject/score/fullScore/notes）
 * 从来不写 status，于是自己录的每一科不论多少分一律显示「不及格」（95 分也一样），
 * 与旁边按分数算的平均分/及格率自相矛盾。判定收到 scoreStats 里，两边共用一套。
 */
function courseState(recs) {
  const last = recs[recs.length - 1]
  const hasRetake = recs.some(r => r.examType === '重修')
  const hasMakeup = recs.some(r => r.examType === '补考')
  // 补考/重修两支持续依赖 examType（手录表单同样不写），现状是只有演示数据走得到，
  // 这里顺带把它们的通过判定也走同一条回退，免得同一页两套标准
  if (hasRetake) {
    const rt = recs.filter(r => r.examType === '重修').pop()
    return isRecordPassed(rt)
      ? { key: 'retaken', label: '重修通过', type: 'success' }
      : { key: 'retaking', label: '重修中', type: 'warning' }
  }
  if (hasMakeup) {
    const mk = recs.filter(r => r.examType === '补考').pop()
    return isRecordPassed(mk)
      ? { key: 'passed', label: '补考通过', type: 'success' }
      : { key: 'makeupFail', label: '补考不及格', type: 'danger' }
  }
  return isRecordPassed(last)
    ? { key: 'passed', label: '及格', type: 'success' }
    : { key: 'failed', label: '不及格', type: 'danger' }
}

// 科目当前绩点（最新已出成绩换算）
function courseGpa(recs) {
  const scored = [...recs].reverse().find(r => r.score !== '' && r.score != null && r.score !== undefined)
  if (!scored) return '-'
  return scoreToGpa(scored.score)
}

function scoreTypeTag(examType) {
  return examType === '首考' ? 'info' : examType === '补考' ? 'warning' : 'danger'
}
function scoreStatusTag(status) {
  return status === '已通过' ? 'success' : status === '不及格' ? 'danger' : 'warning'
}
// 时间线圆点：及格绿 / 不及格红 /** 未出成绩中性灰 **。
// 旧写法把「没填分数」并进了通过那一支（`... || r.score === ''`）——
// 空成绩显示成绿点是错的，等于把"还没考"说成了"考过了"。
function tlDotClass(r) {
  const pass = isPassing(r)
  if (pass === null) return 'tl-dot--none'
  return pass ? 'tl-dot--pass' : 'tl-dot--fail'
}
// 百分数文案：算不出来（一个班一条有分数的记录都没有）时显示「—」，
// 不是 `-%`。aggregateRates 在这种情形返回 null 而不是 0，
// 就是为了不把"算不出来"说成"及格率 0%"。
// P15：成绩导出（按当前学期筛选）
function onExportScores () {
  const sem = ui.filterSemester
  const recs = store.scores.filter(r => !sem || (r.examName || '').includes(sem))
  const headers = ['学号', '姓名', '班级', '考试', '科目', '成绩', '学分', '绩点', '是否及格', '状态']
  const rows = recs.map(r => {
    const s = store.studentByName(r.studentName)
    return [
      s?.studentNo || '', r.studentName || '', s?.class || '', r.examName || '',
      r.subject || r.course || '', r.score ?? '', r.credit ?? '',
      r.score != null ? scoreToGpa(r.score) : '',
      r.score != null ? (isRecordPassed(r) ? '及格' : '不及格') : '未出分',
      /补考/.test(r.examName || '') ? '补考' : /重修/.test(r.examName || '') ? '重修' : '正考'
    ]
  })
  const title = `学业成绩${sem ? '（' + sem + '）' : '（全部学期）'} · ${recs.length} 条`
  exportCSV('学业成绩', headers, rows)
  exportXLS('学业成绩', title, headers, rows, [title, '口径：绩点按满绩 4.0 十一档计算'])
  ElMessage.success('成绩已导出（CSV + Excel）')
}

function pct(v) {
  return typeof v === 'number' ? `${v}%` : '—'
}

function openScoreDetail(row) {
  scoreDetailName.value = row.name
  scoreDetailSubject.value = ''
  scoreDetailOpen.value = true
}

const zongceDetailOpen = ref(false)
const zongceDetailName = ref('')
const zongceDetailRows = computed(() => store.zongce.filter(z => z.studentName === zongceDetailName.value))
function openZongceDetail(row) {
  zongceDetailName.value = row.name
  zongceDetailOpen.value = true
}
function zongceDimsText(row) {
  const dims = [
    ['思想品德', row.moral], ['学业水平', row.academic], ['体育健康', row.physical],
    ['美育素养', row.aesthetic], ['劳动实践', row.labor], ['创新实践', row.innovation]
  ]
  return dims
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([label, value]) => `${label} ${value}`)
    .join(' · ')
}

// ===== 录入（沿用原 CRUD） =====
const {
  editorRef: scoreEditorRef, editingId: editingScoreId, formData: scoreFormData,
  openAdd: openAddScore, onSubmit: onScoreSubmit
} = useCrud(store, {
  collection: 'scores',
  idPrefix: 'score',
  touch: true,
  messages: { added: '成绩已录入', updated: '成绩已更新' },
  confirmText: (record) => `确定删除 ${store.studentLabel(record.studentName)} 的 ${record.subject} 成绩吗？`,
  defaults: () => ({
    studentName: '', examName: ui.filterExam || '', subject: '', score: 0, fullScore: 100, notes: ''
  })
})

const {
  editorRef: zongceEditorRef, editingId: zongceEditingId, formData: zongceFormData,
  openAdd: openAddZongce, onSubmit: onZongceSubmit
} = useCrud(store, {
  collection: 'zongce',
  idPrefix: 'zc',
  touch: true,
  messages: { added: '综测成绩已录入', updated: '综测成绩已更新' },
  confirmText: (record) => `确定删除 ${store.studentLabel(record.studentName)} 的 ${record.term || ''} 综测成绩吗？`,
  defaults: () => ({
    studentName: '', term: '', total: 0, grade: '', rank: 0,
    moral: 0, academic: 0, physical: 0, aesthetic: 0, labor: 0, innovation: 0, notes: ''
  })
})

/**
 * 分数不能超过满分 —— 跨字段校验，所以挂在 score 上（它一定可见，
 * 而 validator 能读到本次表单里的 fullScore）。
 * 以前录「150/100」会算出 academicPct = 150%，直接污染 GPA 与排名统计。
 */
function scoreWithinFull(value, form) {
  const full = form.fullScore
  if (value == null || full == null || full === '') return true
  if (!(Number(full) > 0)) return true          // 满分的合法性由它自己的 min 规则管
  return Number(value) <= Number(full) || `分数不能超过满分（${full}）`
}

const scoreFormFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId', required: true },
  { key: 'examName', label: '考试', type: 'input', placeholder: '考试名称' },
  // 科目必填：留空会全部落进 subject:'' 这一个分组，班级平均分被混在一起算
  { key: 'subject', label: '科目', type: 'input', placeholder: '科目名称', required: true },
  // min 0：以前录 -10 也照收，负分会把班级平均分往下拽
  { key: 'score', label: '分数', type: 'number', min: 0, max: 150, validator: scoreWithinFull },
  { key: 'fullScore', label: '满分', type: 'number', min: 1, max: 150 },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

// 综测各维度满分（含创新实践）合计恰为 100，上限与总分上限都来自
// constants/status.js —— 档案抽屉里的那份曾把六项写成 30/50/20/20/20/20、
// 总分写成 150，于是同一条记录在页面上录不进、在档案里能录进。
// 以前 total 与各维度都只设了 max 没设 min，录出负数综测照收，排名与等级跟着错。
const zongceFormFields = [
  { key: 'studentName', label: '学生', type: 'student', idKey: 'studentId', required: true },
  { key: 'term', label: '学期', type: 'input', placeholder: '如：2025-2026学年第一学期', required: true },
  { key: 'total', label: '总分', type: 'number', min: 0, max: ZONGCE_TOTAL_MAX },
  { key: 'grade', label: '等级', type: 'select', options: ZONGCE_GRADES },
  // 下界取 0 而不是 1：0 是现有数据里"还没排名"的哨兵值（defaults 就是 0），
  // 设成 1 的话每打开一条老记录 el-input-number 都会把 0 静默改成 1，
  // 一保存就凭空多出一个"第一名"。这里只负责挡住负数。
  { key: 'rank', label: '班级排名', type: 'number', min: 0 },
  ...ZONGCE_DIMENSIONS.map(d => ({ key: d.key, label: d.label, type: 'number', min: 0, max: d.max })),
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

const examFormData = ref({ name: '', date: today(), subjects: '', notes: '' })
const examFormFields = [
  { key: 'name', label: '考试名称', type: 'input', placeholder: '如：期中考试' },
  { key: 'date', label: '考试日期', type: 'date' },
  { key: 'subjects', label: '科目', type: 'input', placeholder: '用逗号分隔，如：数学,英语,物理' },
  { key: 'notes', label: '备注', type: 'textarea', rows: 2 }
]

function openAddExam() {
  examFormData.value = { name: '', date: today(), subjects: '', notes: '' }
  examEditorRef.value?.open()
}

/**
 * 「新建考试」的落点。
 *
 * 本应用**没有**"考试"这个集合：一场考试是由若干条成绩记录上的 `examName`
 * 体现的（学期/场次从 examName 里解析，见 semesterOrder/examOrder）。所以这里
 * 能做的、且真的有用的只有一件事 —— 把这场考试设为"当前考试"，并**立刻打开
 * 录入成绩的表单**（examName 已预填），让用户接着把成绩填进去。
 *
 * 旧写法只弹一句"已创建"就结束了：既没落库、也没打开任何表单，用户回头在
 * 列表里找不到这场考试，会以为数据丢了。
 */
function onExamSubmit(data) {
  const name = (data?.name || '').trim()
  if (!name) return
  ui.filterExam = name
  openAddScore()
  ElMessage.success(`已切换到「${name}」，下面录入的成绩都会记在这场考试下`)

}
</script>

<style scoped>
.scores-view { max-width: 1200px; margin: 0 auto; }
/* 页头（.page-header / .page-title / .header-actions）由 styles/tokens.css 全局提供，
   这里不再重复声明 —— 抄多份必然漂移（本页此前与全局就不一致）。 */
.score-tabs { margin-bottom: 4px; }
.score-stats { display: flex; gap: 24px; margin-bottom: 16px; flex-wrap: wrap; }
.score-stat { display: flex; align-items: baseline; gap: 6px; }
.score-stat__value { font-size: 24px; font-weight: 700; color: var(--text-1); }
.score-stat__value--fail { color: var(--danger-ink, #c0392b); }
.score-stat__label { font-size: 13px; color: var(--text-3); }
.filter-row { display: flex; gap: 12px; margin-bottom: 14px; flex-wrap: wrap; }

.score-class-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 14px; }
.score-class-card { padding: 16px; background: var(--card, #fff); border: 1px solid var(--line, #e5e3de); border-radius: var(--r-lg, 12px); cursor: pointer; transition: all .15s; }
.score-class-card:hover { transform: translateY(-2px); box-shadow: 0 6px 18px rgba(0,0,0,.07); border-color: var(--accent, #6B8AFF); }
.score-class-card__name { font-size: 15px; font-weight: 700; color: var(--text-1); }
.score-class-card__stat { font-size: 12px; color: var(--text-2); margin-top: 8px; }
.score-class-card__nums { display: flex; gap: 12px; margin-top: 10px; flex-wrap: wrap; }
.score-class-card__num { font-size: 12px; color: var(--text-2); background: var(--card-2, #f6f5f2); padding: 3px 10px; border-radius: 999px; }
.score-class-card__last { margin-top: 10px; font-size: 12px; color: var(--text-mute); }

.back-bar { display: flex; align-items: center; gap: 8px; margin-bottom: 14px; flex-wrap: wrap; }
.back-bar__title { font-size: 16px; font-weight: 700; color: var(--text-1); }
.rank-badge { display: inline-flex; align-items: center; justify-content: center; min-width: 26px; height: 26px; padding: 0 6px; border-radius: 999px; font-size: 12px; font-weight: 600; color: var(--text-2); background: var(--card-2, #f0efec); }
.rank-badge--top { color: #fff; background: var(--danger-ink, #c0392b); }
.fail-tag { color: var(--danger-ink, #c0392b); background: rgba(217,48,48,.08); padding: 2px 8px; border-radius: 999px; font-size: 12px; }
.ok-text { color: var(--success-ink, #0b7a51); font-size: 12px; }
.fail-text { color: var(--danger-ink, #c0392b); }
.detail-link { color: var(--accent, #6B8AFF); font-size: 12px; cursor: pointer; }
.detail-fail-badge { font-size: 12px; color: var(--danger-ink, #c0392b); background: rgba(217,48,48,.08); padding: 3px 10px; border-radius: 999px; }
.detail-back { margin-left: auto; }
.course-list { display: flex; flex-direction: column; gap: 10px; }
.course-item { display: flex; align-items: center; justify-content: space-between; padding: 12px 14px; border: 1px solid var(--border, #e4e3dd); border-radius: 12px; cursor: pointer; transition: all .15s; }
.course-item:hover { border-color: var(--accent, #6B8AFF); background: rgba(107,138,255,.04); }
.course-item__main { display: flex; align-items: center; gap: 10px; }
.course-item__subject { font-size: 14px; font-weight: 600; color: var(--text-1); }
.course-item__meta { display: flex; align-items: center; gap: 14px; font-size: 12px; color: var(--text-2); }
.course-timeline { position: relative; padding-left: 20px; display: flex; flex-direction: column; gap: 0; }
.tl-item { position: relative; padding-bottom: 20px; border-left: 2px solid var(--border, #e4e3dd); padding-left: 18px; margin-left: 4px; }
.tl-item:last-child { border-left-color: transparent; padding-bottom: 0; }
.tl-dot { position: absolute; left: -6px; top: 2px; width: 10px; height: 10px; border-radius: 999px; border: 2px solid #fff; }
.tl-dot--pass { background: var(--success-ink, #0b7a51); }
.tl-dot--fail { background: var(--danger-ink, #c0392b); }
.tl-dot--none { background: var(--text-3, #777); }
.tl-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.tl-exam { font-size: 13px; font-weight: 600; color: var(--text-1); }
.tl-date { font-size: 12px; color: var(--text-2); }
.tl-type { font-size: 11px; color: var(--text-2); background: var(--card-2, #f6f5f2); padding: 1px 8px; border-radius: 999px; }
.tl-score { display: flex; align-items: center; gap: 10px; margin-top: 6px; }
.tl-score__num { font-size: 15px; font-weight: 700; color: var(--text-1); }
.tl-score__num--none { color: var(--text-2); font-weight: 400; }
.tl-full { font-size: 11px; font-weight: 400; color: var(--text-2); }
.tl-gpa { font-size: 12px; color: var(--text-2); }
.gpa-max-tip { font-size: 12px; color: var(--text-2); background: var(--card-2, #f6f5f2); padding: 4px 10px; border-radius: 999px; }
.gpa-high { color: var(--success-ink, #0b7a51); }
.gpa-max { font-size: 11px; color: var(--text-2); font-weight: 400; }
.detail-head { display: flex; align-items: center; gap: 12px; width: 100%; padding-right: 8px; }
.detail-head__title { font-size: 16px; font-weight: 700; color: var(--text-1); }
.detail-summary { display: flex; gap: 18px; margin-bottom: 12px; flex-wrap: wrap; }
.detail-summary__item { font-size: 13px; color: var(--text-2); background: var(--card-2, #f6f5f2); padding: 4px 12px; border-radius: 999px; }
.zongce-dims { font-size: 12px; color: var(--text-2); }
:deep(.clickable-row) { cursor: pointer; }
</style>

