/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="alumni-view">
    <PageHeader title="往届毕业生" />
    <ListToolbar>
      <template #filters>
          <!-- 归档入口就在这一页：设置页里那张卡 2026-10-06 整卡搬到了这里
                       （GraduateArchiveDialog），归档与看归档结果不再隔着一个页面。 -->
          <el-select v-model="filterBatch" placeholder="全部届别" aria-label="全部届别" clearable size="small" style="width: 140px">
                    <el-option v-for="b in batchList" :key="b" :label="b" :value="b" />
                  </el-select>
                  <!-- placeholder 不算可访问名 —— 里面没字时读屏念的是"编辑框"，不知道搜的是什么 -->
          <el-input v-model="search" placeholder="搜索学生姓名" aria-label="搜索学生姓名" clearable size="small" style="width: 170px">
                    <template #prefix><el-icon aria-hidden="true"><Search /></el-icon></template>
                  </el-input>
      </template>
      <template #actions>
          <el-button type="primary" size="small" @click="archiveVisible = true">
                    <el-icon><FolderOpened /></el-icon> 毕业归档
                  </el-button>
      </template>
    </ListToolbar>

    <!-- 班级卡片 -->
    <template v-if="!drillIn">
      <ClassGrid class="alumni-groups">
        <ClassCard
          v-for="g in groups"
          :key="g.className"
          v-activate
          v-bind="cardProps(g)"
          @click="drillIn = g.className"
        />
        <!-- 两种"空"分开说：库里一条都没有（去归档）与"筛掉了"（清筛选）。
             归档入口 2026-10-06 从设置页搬到了本页顶部，所以两个按钮一个开弹窗、
             一个清筛选，都不再跳页。 -->
        <EmptyState
          v-if="!groups.length"
          icon="FolderOpened"
          :title="hasFilter ? '没有符合筛选条件的毕业生' : '暂无往届毕业生'"
          :description="hasFilter ? '换个届别，或清空搜索词看看' : '点上方「毕业归档」，勾选毕业班级即可完成归档'"
        >
          <template #action>
            <el-button v-if="hasFilter" @click="clearFilters">清除筛选</el-button>
            <el-button v-else type="primary" @click="archiveVisible = true">毕业归档</el-button>
          </template>
        </EmptyState>
      </ClassGrid>
    </template>

    <!-- 学生卡片 -->
    <template v-else>
      <div class="sub-back">
        <el-button link @click="drillIn = ''"><el-icon><ArrowLeft /></el-icon> 返回</el-button>
        <span class="sub-back__title">{{ drillIn }} · 毕业生档案</span>
      </div>
      <div class="alumni-student-grid">
        <div
          v-for="s in detailRecords"
          :key="s.id"
          class="alumni-student-card"
          v-activate @click="openProfile(s)"
        >
          <AvatarChip :name="s.name" size="large" />
          <div class="alumni-student-card__info">
            <div class="alumni-student-card__batch">{{ s.graduateBatch || '往届' }}</div>
            <div class="alumni-student-card__date">毕业归档：{{ s.graduatedAt || '-' }}</div>
          </div>
          <div class="alumni-student-card__arrow"><el-icon><ArrowRight /></el-icon></div>
        </div>
        <!-- 班级里"一个人都没有"与"搜索词把人都筛掉了"也是两件事：这个班明明有
             毕业生，只是没匹配上那个词，说成「该班级暂无毕业生」就是错的。 -->
        <EmptyState
          v-if="!detailRecords.length"
          icon="FolderOpened"
          :title="searching ? '该班级没有匹配的学生' : '该班级暂无毕业生'"
          :description="searching ? '清空搜索词看看这个班的全部毕业生' : '可在「毕业归档」中调整归档范围'"
        >
          <template #action>
            <el-button v-if="searching" @click="search = ''">清空搜索</el-button>
          </template>
        </EmptyState>
      </div>
    </template>

    <!-- 毕业归档弹窗。**必须待在根 .alumni-view 里面** —— 挂在外面就成多根组件，
         路由出口的 <transition mode="out-in"> 离开动画永不结束，切页后内容区
         会剩一片空白（2026-10-06 首页刚踩过这个坑，见 tests/singleRootViews.test.js）。 -->
    <GraduateArchiveDialog v-model="archiveVisible" />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useAppStore } from '../stores/appStore'
import { useGroupDrill } from '../utils/useGroupDrill'
import { sortStudentsByNo } from '../utils/studentSort'
import { sortClasses, UNKNOWN_CLASS } from '../utils/classList'
import AvatarChip from '../components/input/AvatarChip.vue'
import EmptyState from '../components/feedback/EmptyState.vue'
import PageHeader from '../components/common/PageHeader.vue'
import ListToolbar from '../components/common/ListToolbar.vue'
import GraduateArchiveDialog from '../components/student/GraduateArchiveDialog.vue'
import ClassCard from '../components/class/ClassCard.vue'
import ClassGrid from '../components/class/ClassGrid.vue'

const store = useAppStore()

const archiveVisible = ref(false)
const filterBatch = ref('')
const search = ref('')
const drillIn = ref('')

const batchList = computed(() =>
  [...new Set(store.alumni.map(s => s.graduateBatch).filter(Boolean))].sort().reverse())

const filtered = computed(() => store.alumni.filter(s =>
  (!filterBatch.value || s.graduateBatch === filterBatch.value)
  && (!search.value || String(s.name).includes(search.value))
))

/** 生效中的筛选项。空态文案靠它把"一条都没有"与"筛掉了"分开说（两种都要能清掉）。 */
const searching = computed(() => !!search.value.trim())
const hasFilter = computed(() => !!filterBatch.value || searching.value)
function clearFilters() {
  filterBatch.value = ''
  search.value = ''
}

/**
 * 分组骨架走 useGroupDrill —— 与本栏目其他分组页同一份实现（此前这里是
 * 手写的一张 map，与另外八页各写一份）。
 *
 * 本页特殊的只有两点：
 *   · 一条记录就是**一名毕业生**（不是"某学生的一条记录"），所以 `nameOf`
 *     读的是记录自己的 `name`，分组键读的是记录自己的 `class` —— 不通过
 *     `store.classOf()` 反查学生档案：人已经毕业归档了，档案里未必还留着，
 *     而归档那一刻记下来的班名才是这份档案的归属。
 *   · 卡片上那个届别徽标是分组级信息，用 `groupExtra` 带上（取该班第一条的
 *     届别，与原来"第一次见到这个班时记下届别"是同一个结果）。
 *
 * 排序换成 `sortClasses`：以前是 `localeCompare`，于是「计算机10班」排在
 * 「计算机2班」前面，而「未分班」按拼音插在十个真班中间。
 */
const { classGroups } = useGroupDrill(store, {
  collection: 'alumni',
  source: () => filtered.value,
  nameOf: (s) => s.name,
  dateOf: (s) => s.graduatedAt,
  keyOf: (s) => s.class || UNKNOWN_CLASS,
  groupExtra: (records) => ({ batch: (records[0] || {}).graduateBatch || '' })
})

const groups = computed(() => {
  const byName = new Map(classGroups.value.map(g => [g.className, g]))
  return sortClasses([...byName.keys()]).map(n => byName.get(n))
})

const detailRecords = computed(() => {
  const g = classGroups.value.find(x => x.className === drillIn.value)
  return sortStudentsByNo(g?.records || [])
})

/**
 * 卡片的入参。
 *
 * 与另外七页不同：这里不查花名册人数（毕业生已经从名单里归档出去了），
 * 大数字就是**这个班归档了多少人**，届别是卡片右上角那个徽标。
 * 也不再挂班主任 —— 班名是归档那一刻记下来的，同名的班现在是另一届学生，
 * 挂上今天这个班的班主任会直接指错人。
 */
function cardProps(g) {
  return {
    name: g.className,
    count: g.records.length,
    countLabel: '人',
    badge: g.batch || '',
    badgeTone: 'warn'
  }
}

function openProfile(s) {
  store.openGlobalProfile(s.id)
}
</script>

<style scoped>
.alumni-view { max-width: 1200px; margin: 0 auto; }

/* .alumni-groups / .alumni-group-card 于 2026-10-07 删除：换成共享的
   ClassGrid + ClassCard（本页此前那份与另外七页逐字相同）。届别徽标从本页
   那条自带色值的 .alumni-group-card__batch 换成 ClassCard 的 badge（warn）。 */
.sub-back { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
.sub-back__title { font-size: 15px; font-weight: 700; color: var(--text-1); }

.alumni-student-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 12px;
}
.alumni-student-card {
  background: var(--card, #fff);
  border: 1px solid var(--line-2);
  border-radius: 14px;
  padding: 14px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 12px;
  transition: box-shadow var(--dur-fast), border-color var(--dur-fast);
}
.alumni-student-card:hover {
  box-shadow: 0 2px 10px rgba(0,0,0,.06);
  border-color: var(--accent);
}
.alumni-student-card__info { flex: 1; min-width: 0; }
.alumni-student-card__batch {
  font-size: 13px;
  font-weight: 600;
  color: var(--warn-ink);
}
.alumni-student-card__date { font-size: 12px; color: var(--text-3); margin-top: 2px; }
.alumni-student-card__arrow { color: var(--text-mute); }
</style>
