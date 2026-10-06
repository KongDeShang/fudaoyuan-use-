<template>
  <div class="upgrade">
    <div class="up-head">
      <div>
        <h2>升级档位</h2>
        <p class="up-sub">当前：{{ tierStore.tierLabel }}<template v-if="tierStore.trial">（试用中 · 剩 {{ tierStore.trialDaysLeft }} 天）</template></p>
      </div>
      <el-button @click="$router.push('/settings')">返回设置</el-button>
    </div>

    <!-- 档位对比 -->
    <el-card class="up-card" shadow="never">
      <template #header>能力对比</template>
      <div class="up-table">
        <div class="up-row up-row--head">
          <div class="up-cell up-cell--name">能力</div>
          <div v-for="t in planIds" :key="t" class="up-cell">{{ planName(t) }}</div>
        </div>
        <div v-for="row in matrix" :key="row.key" class="up-row">
          <div class="up-cell up-cell--name">{{ row.name }}</div>
          <div v-for="t in planIds" :key="t" class="up-cell" :class="{ on: row[t] }">
            {{ row[t] ? '✓' : '—' }}
          </div>
        </div>
      </div>
      <div class="up-note">价格与档位名称以发布公告为准；此处为展示结构。</div>
    </el-card>

    <!-- 价格卡 -->
    <div class="up-plans">
      <div v-for="p in plans" :key="p.id" class="up-plan" :class="{ 'up-plan--hot': p.hot }">
        <div class="up-plan__name">{{ p.name }}</div>
        <template v-if="p.price">
          <div class="up-plan__price"><span class="up-plan__num">{{ p.price }}</span><span class="up-plan__unit">/ 年</span></div>
          <div class="up-plan__perpetual">或 {{ p.perpetual }} 永久</div>
        </template>
        <template v-else>
          <div class="up-plan__price up-plan__price--free">免费</div>
          <div class="up-plan__perpetual">纯运维工具，不含 AI</div>
        </template>
        <ul class="up-plan__list">
          <li v-for="f in p.features" :key="f">{{ f }}</li>
        </ul>
        <el-button v-if="p.id === 'standard'" type="primary" class="up-plan__btn" @click="scrollToActivate">输入激活码</el-button>
        <el-button v-else-if="p.id === 'pro'" type="primary" class="up-plan__btn" @click="goBuy(p)">购买（外链）</el-button>
        <div v-else class="up-plan__btn up-plan__btn--ghost">当前可用</div>
      </div>
    </div>

    <!-- 激活码 -->
    <el-card ref="activateAnchor" v-if="!tierStore.activated" class="up-card" shadow="never">
      <template #header>已有激活码？</template>
      <div class="up-activate">
        <el-input
          v-model="code"
          placeholder="粘贴激活码（自动清理空格）"
          clearable
          @keyup.enter="submit"
        />
        <el-button type="primary" :loading="activating" @click="submit">激活</el-button>
        <div v-if="error" class="up-error">{{ error }}</div>
      </div>
      <p class="up-note">激活码离线验签，不联网、不上传任何数据。</p>
    </el-card>

    <el-alert v-else type="success" :closable="false" title="已激活" :description="`当前档位：${tierStore.tierLabel}（授权编号 ${tierStore.licenseInfo?.lic || '—'}，有效期至 ${tierStore.licenseInfo?.exp || '—'}）`" />
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useTierStore } from '../features/tierStore'

const tierStore = useTierStore()
const router = useRouter()

/** 激活卡片锚点：点击「输入激活码」滚动到下方激活区 */
const activateAnchor = ref(null)
function scrollToActivate() {
  activateAnchor.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

const planIds = ['basic', 'standard', 'pro']
const planName = (t) => ({ basic: '基础版', standard: '标准版', pro: '专业版' }[t])

const matrix = [
  { key: 'ops', name: '完整运维工具（学生/考勤/资助/荣誉…）', basic: true, standard: true, pro: true },
  { key: 'ai', name: 'AI 助手（查询/报告/推荐）', basic: false, standard: true, pro: true },
  { key: 'nl', name: '自然语言改数据（写改确认）', basic: false, standard: false, pro: true },
  { key: 'rag', name: '3B/7B 本地大模型 + RAG 知识库', basic: false, standard: false, pro: true },
  { key: 'sync', name: '多端同步（局域网直连）', basic: false, standard: false, pro: false }
]

const plans = [
  {
    id: 'basic', name: '基础版', price: null,
    features: ['全部运维模块', '学生档案/成绩/考勤/资助', '数据备份与导出', '不含 AI 助手']
  },
  {
    id: 'standard', name: '标准版', price: '¥199', perpetual: '¥599',
    hot: true,
    features: ['基础版全部能力', 'AI 助手查询/报告', 'AI 润色与总结', '30 天全功能试用（含）']
  },
  {
    id: 'pro', name: '专业版', price: '¥399', perpetual: '¥1199',
    features: ['标准版全部能力', '3B/7B 本地大模型', '自然语言写改数据', 'RAG 知识库检索']
  }
]

const code = ref('')
const error = ref('')
const activating = ref(false)

async function submit() {
  const c = (code.value || '').replace(/\s+/g, '')
  if (!c) { error.value = '请先粘贴激活码'; return }
  activating.value = true
  error.value = ''
  try {
    const r = await tierStore.activate(c)
    if (r && r.ok) {
      ElMessage.success(`激活成功：${tierStore.tierLabel}`)
      code.value = ''
    } else {
      error.value = (r && r.reason) || '激活失败，请检查激活码'
    }
  } catch (e) {
    error.value = (e && e.message) || '激活失败'
  } finally {
    activating.value = false
  }
}

/** 购买外链：发布期替换为真实店铺/收款地址 */
function goBuy(p) {
  const link = p.id === 'pro'
    ? 'https://example.com/buy/pro'   // TODO: 发布期替换
    : 'https://example.com/buy/standard'
  router.push({ path: '/settings', query: { tab: 'sys' } })
  ElMessage.info(`购买链接配置中（${p.name}），发布前会替换为真实地址`)
  // 发布期改为：window.open(link)
  void link
}
</script>

<style scoped>
.upgrade { max-width: 920px; margin: 0 auto; padding: 16px 20px 40px; }
.up-head { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 16px; }
.up-head h2 { margin: 0 0 4px; }
.up-sub { margin: 0; color: var(--text-3, #777); font-size: 13px; }
.up-card { margin-bottom: 16px; }
.up-table { width: 100%; }
.up-row { display: flex; border-bottom: 1px solid var(--line, #e5e7eb); }
.up-row--head { background: var(--card-2, #f6f6f6); font-weight: 600; }
.up-cell { flex: 1; padding: 8px 10px; font-size: 13px; text-align: center; }
.up-cell--name { flex: 2; text-align: left; color: var(--text-2, #444); }
.up-cell.on { color: var(--ok, #34D399); font-weight: 600; }
.up-note { margin-top: 8px; font-size: 12px; color: var(--text-3, #777); }
.up-plans { display: flex; gap: 14px; flex-wrap: wrap; margin-bottom: 16px; }
.up-plan { flex: 1 1 220px; min-width: 0; padding: 16px; border: 1px solid var(--line, #e5e7eb); border-radius: 12px; background: var(--card, #fff); }
.up-plan--hot { border-color: var(--accent); box-shadow: 0 4px 16px rgba(51,51,51,.08); }
.up-plan__name { font-size: 15px; font-weight: 600; }
.up-plan__price { margin-top: 10px; font-size: 26px; font-weight: 700; }
.up-plan__price--free { color: var(--ok, #34D399); }
.up-plan__num { font-size: 26px; }
.up-plan__unit { font-size: 13px; color: var(--text-3, #777); font-weight: 400; }
.up-plan__perpetual { font-size: 12px; color: var(--text-3, #777); margin-top: 2px; }
.up-plan__list { margin: 12px 0; padding-left: 18px; font-size: 12.5px; color: var(--text-2, #444); line-height: 1.9; }
.up-plan__btn { width: 100%; margin-top: 4px; }
.up-plan__btn--ghost { display: block; text-align: center; padding: 9px 0; color: var(--text-3, #777); font-size: 13px; }
.up-activate { display: flex; gap: 10px; align-items: flex-start; }
.up-error { color: var(--danger, #e74c3c); font-size: 12px; margin-top: 4px; }
</style>
