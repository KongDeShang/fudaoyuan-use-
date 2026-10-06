<template>
  <div class="alumni-view">
    <div class="page-header">
      <h2 class="page-title">往届毕业生</h2>
      <div class="header-actions">
        <el-select v-model="filterBatch" placeholder="全部届别" aria-label="全部届别" clearable size="small" style="width: 140px">
          <el-option v-for="b in batchList" :key="b" :label="b" :value="b" />
        </el-select>
        <!-- placeholder 不算可访问名 —— 里面没字时读屏念的是"编辑框"，不知道搜的是什么 -->
        <el-input v-model="search" placeholder="搜索学生姓名" aria-label="搜索学生姓名" clearable size="small" style="width: 170px">
          <template #prefix><el-icon aria-hidden="true"><Search /></el-icon></template>
        </el-input>
      </div>
    </div>

    <!-- 班级卡片 -->
    <template v-if="!drillIn">
      <div class="alumni-groups">
        <div
          v-for="g in groups"
          :key="g.key"
          class="alumni-group-card"
          v-activate @click="drillIn = g.key"
        >
          <div class="alumni-group-card__name">{{ g.label }}</div>
          <div class="alumni-group-card__batch">{{ g.batch }}</div>
          <div class="alumni-group-card__count">{{ g.count }} 人</div>
          <div class="alumni-group-card__arrow"><el-icon><ArrowRight /></el-icon></div>
        </div>
        <!-- 两种"空"分开说：库里一条都没有（去归档）与"筛掉了"（清筛选）。
             原来两种都写「暂无往届毕业生 + 去设置」，筛一个不存在的届别就会
             把人指到设置页去重新归档 —— 而档案明明都在。 -->
        <EmptyState
          v-if="!groups.length"
          icon="FolderOpened"
          :title="hasFilter ? '没有符合筛选条件的毕业生' : '暂无往届毕业生'"
          :description="hasFilter ? '换个届别，或清空搜索词看看' : '在「设置 → 毕业归档」中选择班级完成毕业归档'"
        >
          <template #action>
            <el-button v-if="hasFilter" @click="clearFilters">清除筛选</el-button>
            <el-button v-else type="primary" @click="$router.push('/settings')">去设置</el-button>
          </template>
        </EmptyState>
      </div>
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
          :description="searching ? '清空搜索词看看这个班的全部毕业生' : '可在设置中调整毕业归档范围'"
        >
          <template #action>
            <el-button v-if="searching" @click="search = ''">清空搜索</el-button>
          </template>
        </EmptyState>
      </div>
    </template>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useAppStore } from '../stores/appStore'
import AvatarChip from '../components/input/AvatarChip.vue'
import EmptyState from '../components/feedback/EmptyState.vue'

const store = useAppStore()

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

const groups = computed(() => {
  const map = {}
  for (const s of filtered.value) {
    const k = s.class || '未分班'
    if (!map[k]) map[k] = { batch: s.graduateBatch || '', count: 0 }
    map[k].count += 1
  }
  return Object.entries(map)
    .map(([key, v]) => ({ key, label: key, batch: v.batch, count: v.count }))
    .sort((a, b) => a.label.localeCompare(b.label))
})

const detailRecords = computed(() =>
  filtered.value
    .filter(s => (s.class || '未分班') === drillIn.value)
    .sort((a, b) => String(a.name).localeCompare(String(b.name))))

function openProfile(s) {
  store.openGlobalProfile(s.id)
}
</script>

<style scoped>
.alumni-view { max-width: 1200px; margin: 0 auto; }

.alumni-groups {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: 12px;
}
.alumni-group-card {
  background: var(--card, #fff);
  border: 1px solid var(--line-2);
  border-radius: 14px;
  padding: 16px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 12px;
  transition: box-shadow var(--dur-fast), transform var(--dur-fast), border-color var(--dur-fast);
}
.alumni-group-card:hover {
  box-shadow: 0 2px 10px rgba(0,0,0,.06);
  transform: translateY(-1px);
  border-color: var(--accent);
}
.alumni-group-card__name { font-size: 15px; font-weight: 600; color: var(--text-1); flex: 1; min-width: 0; }
.alumni-group-card__batch {
  font-size: 11px;
  color: #8a5d0a;
  background: rgba(250,173,20,.14);
  border-radius: 999px;
  padding: 1px 8px;
  white-space: nowrap;
}
.alumni-group-card__count { font-size: 12px; color: var(--text-3); }
.alumni-group-card__arrow { color: var(--text-mute); }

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
  transition: box-shadow var(--dur-fast), transform var(--dur-fast), border-color var(--dur-fast);
}
.alumni-student-card:hover {
  box-shadow: 0 2px 10px rgba(0,0,0,.06);
  transform: translateY(-1px);
  border-color: var(--accent);
}
.alumni-student-card__info { flex: 1; min-width: 0; }
.alumni-student-card__batch {
  font-size: 13px;
  font-weight: 600;
  color: #8a5d0a;
}
.alumni-student-card__date { font-size: 12px; color: var(--text-3); margin-top: 2px; }
.alumni-student-card__arrow { color: var(--text-mute); }
</style>
