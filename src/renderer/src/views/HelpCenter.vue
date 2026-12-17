/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="help-view">
    <div class="page-header">
      <div>
        <h2 class="page-title">使用指南</h2>
        <p class="page-sub">按场景说明：什么时候用、怎么做、做完看到什么、出错怎么办。</p>
      </div>
      <div class="header-actions">
        <el-button @click="router.push('/home')">返回工作台</el-button>
      </div>
    </div>

    <!-- B3-4：系统负责人 / 班级联系人 / 故障降级步骤（联系人在「系统管理」里维护） -->
    <section class="help-support" aria-label="故障降级与联系人">
      <div class="help-support__item">
        <span class="help-support__label">系统负责人</span>
        <strong>{{ contacts.systemOwner || '未填写（辅导员可在「系统管理」补充）' }}</strong>
      </div>
      <div class="help-support__item">
        <span class="help-support__label">班级联系人</span>
        <strong>{{ contacts.classContact || '未填写（辅导员可在「系统管理」补充）' }}</strong>
      </div>
      <div class="help-support__item help-support__item--wide">
        <span class="help-support__label">故障降级步骤</span>
        <p class="help-support__steps">
          ① 先从各业务页导出 Excel（自动带脱敏与水印）；② 在「班干部管理 → 学期归档」或学生页生成花名册档案包；
          ③ 按下方联系人报告故障，期间以导出件线下办公，恢复后再补录。
          <template v-if="contacts.downgradeNote"> 补充说明：{{ contacts.downgradeNote }}</template>
        </p>
        <p class="help-support__hint">
          附件命名规范：<code>学号-姓名-材料名称</code>（例：2024001-张三-请假证明.pdf），避免同名覆盖。
        </p>
      </div>
    </section>

    <div class="help-layout">
      <aside class="help-nav" aria-label="指南目录">
        <el-input
          v-model="query"
          clearable
          placeholder="搜索指南，如：备份、谈话、模型…"
          aria-label="搜索使用指南"
          class="help-search"
        >
          <template #prefix><el-icon><Search /></el-icon></template>
        </el-input>

        <div v-if="!filtered.length" class="help-empty">没有匹配的指南</div>
        <div v-for="group in grouped" :key="group.category" class="help-group">
          <div class="help-group__title">{{ group.category }}</div>
          <button
            v-for="s in group.items"
            :key="s.id"
            type="button"
            class="help-nav__item"
            :class="{ 'is-active': s.id === activeId }"
            :data-help-id="s.id"
            @click="select(s.id)"
          >
            {{ s.title }}
          </button>
        </div>
      </aside>

      <section v-if="active" class="help-article" :data-help-id="active.id">
        <div class="help-article__meta">{{ active.category }} · {{ active.when }}</div>
        <h1 class="help-article__title">{{ active.title }}</h1>
        <p v-if="active.intro" class="help-article__intro">{{ active.intro }}</p>

        <h2 class="help-h2">怎么做</h2>
        <ol class="help-steps">
          <li v-for="(step, i) in active.steps" :key="i">
            <span>{{ step.text }}</span>
            <el-button
              v-if="step.route"
              link
              type="primary"
              size="small"
              @click="router.push(step.route)"
            >{{ step.routeLabel || '打开' }}</el-button>
          </li>
        </ol>

        <div class="help-result">
          <strong>做完会看到</strong>
          <p>{{ active.result }}</p>
        </div>

        <template v-if="active.troubleshooting && active.troubleshooting.length">
          <h2 class="help-h2">遇到问题</h2>
          <div v-for="(t, i) in active.troubleshooting" :key="i" class="help-trouble">
            <div class="help-trouble__symptom">{{ t.symptom }}</div>
            <div class="help-trouble__action">{{ t.action }}</div>
          </div>
        </template>

        <div v-if="active.relatedRoutes && active.relatedRoutes.length" class="help-related">
          <span class="help-related__label">相关页面</span>
          <el-button
            v-for="r in active.relatedRoutes"
            :key="r.path"
            size="small"
            plain
            @click="router.push(r.path)"
          >{{ r.label }}</el-button>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { HELP_SCENARIOS } from '../content/help/scenarios'
import { useAppStore } from '../stores/appStore'

defineOptions({ name: 'HelpCenter' })

const route = useRoute()
const router = useRouter()
const store = useAppStore()

const contacts = computed(() => {
  const saved = store.settings?.supportContacts || {}
  return {
    systemOwner: String(saved.systemOwner || '').trim(),
    classContact: String(saved.classContact || '').trim(),
    downgradeNote: String(saved.downgradeNote || '').trim()
  }
})

const fromQuery = typeof route.query.scenario === 'string' ? route.query.scenario : ''
const query = ref('')
const activeId = ref(
  HELP_SCENARIOS.some((s) => s.id === fromQuery) ? fromQuery : HELP_SCENARIOS[0].id
)

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return HELP_SCENARIOS
  return HELP_SCENARIOS.filter((s) => {
    const hay = [s.title, s.category, s.when, s.intro, ...s.steps.map((x) => x.text)]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
    return hay.includes(q)
  })
})

const grouped = computed(() => {
  const out = []
  for (const s of filtered.value) {
    let group = out.find((g) => g.category === s.category)
    if (!group) {
      group = { category: s.category, items: [] }
      out.push(group)
    }
    group.items.push(s)
  }
  return out
})

const active = computed(
  () => HELP_SCENARIOS.find((s) => s.id === activeId.value) || filtered.value[0] || null
)

function select(id) {
  activeId.value = id
  router.replace({ path: '/help', query: { ...route.query, scenario: id } })
}

watch(
  () => route.query.scenario,
  (id) => {
    if (typeof id === 'string' && HELP_SCENARIOS.some((s) => s.id === id)) activeId.value = id
  }
)

watch(filtered, (list) => {
  if (list.length && !list.some((s) => s.id === activeId.value)) activeId.value = list[0].id
})
</script>

<style scoped>
.help-view { max-width: var(--content-max-reading); margin: 0 auto; }
.help-support {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 20px;
  margin: 0 0 18px;
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--card);
}
.help-support__item { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.help-support__item--wide { grid-column: 1 / -1; }
.help-support__label { font-size: 12px; color: var(--text-3); }
.help-support__steps { margin: 0; line-height: 1.75; color: var(--text-2); font-size: 13px; }
.help-support__hint { margin: 0; line-height: 1.6; color: var(--text-mute); font-size: 12px; }
.help-support__hint code {
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--card-2);
  font-family: var(--font-mono);
}
.help-layout {
  display: grid;
  grid-template-columns: 280px minmax(0, 1fr);
  gap: 20px;
  align-items: start;
}
.help-nav {
  position: sticky;
  top: 16px;
  padding: 14px;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 16px;
}
.help-search { margin-bottom: 12px; }
.help-group + .help-group { margin-top: 12px; }
.help-group__title {
  padding: 6px 4px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-3);
  letter-spacing: .04em;
}
.help-nav__item {
  display: block;
  width: 100%;
  padding: 8px 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--text-1);
  font: inherit;
  font-size: 13.5px;
  line-height: 1.45;
  text-align: left;
  cursor: pointer;
}
.help-nav__item:hover { background: var(--card-2, rgba(0,0,0,.04)); }
.help-nav__item.is-active {
  background: var(--accent-soft, rgba(59,91,219,.08));
  color: var(--accent, #3b5bdb);
  font-weight: 600;
}
.help-nav__item:focus-visible { outline: 2px solid var(--accent, #3b5bdb); outline-offset: 1px; }
.help-empty { padding: 12px 4px; color: var(--text-3); font-size: 13px; }
.help-article {
  min-width: 0;
  padding: 24px 28px 28px;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 16px;
}
.help-article__meta { font-size: 12px; color: var(--text-3); }
.help-article__title { margin: 6px 0 8px; font-size: 24px; line-height: 1.3; }
.help-article__intro { margin: 0 0 18px; color: var(--text-3); line-height: 1.7; }
.help-h2 { margin: 22px 0 10px; font-size: 15px; }
.help-steps { margin: 0; padding-left: 22px; line-height: 1.9; }
.help-steps li + li { margin-top: 6px; }
.help-result {
  margin-top: 18px;
  padding: 12px 14px;
  background: var(--accent-soft, rgba(59,91,219,.06));
  border-radius: 10px;
  line-height: 1.7;
}
.help-result p { margin: 4px 0 0; }
.help-trouble {
  padding: 10px 0;
  border-top: 1px dashed var(--line);
}
.help-trouble__symptom { font-weight: 600; }
.help-trouble__action { margin-top: 3px; color: var(--text-3); line-height: 1.7; }
.help-related {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 22px;
  padding-top: 14px;
  border-top: 1px solid var(--line);
}
.help-related__label { font-size: 12px; color: var(--text-3); margin-right: 2px; }
@media (max-width: 900px) {
  .help-layout { grid-template-columns: 1fr; }
  .help-nav { position: static; }
  .help-article { padding: 18px; }
}
</style>
