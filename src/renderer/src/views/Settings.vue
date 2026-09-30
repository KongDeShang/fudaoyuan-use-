<template>
  <div class="settings-view">
    <div class="page-header">
      <h2 class="page-title">设置</h2>
    </div>

    <el-row :gutter="16">
      <!-- 班级资料 -->
      <el-col :span="12">
        <el-card shadow="hover" class="settings-card">
          <template #header><span class="card-title">🏫 班级资料</span></template>
          <el-form label-width="80px" size="default">
            <el-form-item label="院系">
              <el-input v-model="settingsForm.department" placeholder="如：计算机学院" />
            </el-form-item>
            <el-form-item label="年级">
              <el-input v-model="settingsForm.grade" placeholder="如：2024级" />
            </el-form-item>
            <el-form-item label="班级">
              <el-input v-model="settingsForm.classes" placeholder="用逗号分隔，如：计算机1班,计算机2班" />
            </el-form-item>
            <el-form-item label="辅导员">
              <el-input v-model="settingsForm.counselor" placeholder="辅导员姓名" />
            </el-form-item>
            <el-form-item>
              <el-button type="primary" @click="saveSettings">保存</el-button>
            </el-form-item>
          </el-form>
        </el-card>
      </el-col>

      <!-- 主题设置 -->
      <el-col :span="12">
        <el-card shadow="hover" class="settings-card">
          <template #header><span class="card-title">🎨 主题设置</span></template>
          <div class="theme-options">
            <div
              v-for="theme in themes"
              :key="theme.id"
              class="theme-option"
              :class="{ 'theme-option--active': currentTheme === theme.id }"
              @click="switchTheme(theme.id)"
            >
              <div class="theme-preview" :style="{ background: theme.color }"></div>
              <div class="theme-name">{{ theme.name }}</div>
            </div>
          </div>
        </el-card>

        <!-- 数据管理 -->
        <el-card shadow="hover" class="settings-card" style="margin-top: 16px">
          <template #header><span class="card-title">💾 数据管理</span></template>
          <div class="data-actions">
            <el-button @click="exportData">
              <el-icon><Download /></el-icon> 导出全部数据
            </el-button>
            <el-button @click="importData">
              <el-icon><Upload /></el-icon> 导入数据
            </el-button>
            <el-button @click="downloadTemplate">
              <el-icon><Document /></el-icon> 下载导入模板
            </el-button>
            <el-button type="danger" @click="factoryReset">
              <el-icon><Delete /></el-icon> 恢复出厂
            </el-button>
          </div>
          <div class="data-info">
            <p>学生：{{ store.students.length }} 条 · 任务：{{ store.tasks.length }} 条 · 谈话：{{ store.talks.length }} 条 · 考勤：{{ store.attendance.length }} 条</p>
          </div>
        </el-card>

        <!-- 演示数据 -->
        <el-card shadow="hover" class="settings-card" style="margin-top: 16px">
          <template #header><span class="card-title">🎭 演示数据</span></template>
          <p class="demo-desc">生成逼真的示例数据，方便体验所有功能。生成前会清空现有数据。</p>
          <div class="data-actions">
            <el-button @click="generateDemo(15)">
              <el-icon><MagicStick /></el-icon> 生成少量（15人）
            </el-button>
            <el-button type="primary" @click="generateDemo(30)">
              <el-icon><MagicStick /></el-icon> 生成标准（30人）
            </el-button>
            <el-button @click="generateDemo(60)">
              <el-icon><MagicStick /></el-icon> 生成大量（60人）
            </el-button>
          </div>
        </el-card>

        <!-- 应用信息 -->
        <el-card shadow="hover" class="settings-card" style="margin-top: 16px">
          <template #header><span class="card-title">ℹ️ 应用信息</span></template>
          <div class="app-info">
            <div class="info-row">
              <span class="info-label">版本</span>
              <span class="info-value">v{{ appVersion }}</span>
            </div>
            <div class="info-row">
              <span class="info-label">运行环境</span>
              <span class="info-value">{{ isElectronMode ? 'Electron 桌面端' : '浏览器' }}</span>
            </div>
            <div class="info-row">
              <span class="info-label">数据存储</span>
              <span class="info-value">{{ isElectronMode ? 'SQLite 本地文件' : 'IndexedDB / localStorage' }}</span>
            </div>
          </div>
        </el-card>
      </el-col>
    </el-row>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue'
import { useAppStore } from '../stores/appStore'
import { ElMessage, ElMessageBox } from 'element-plus'
import { applyColor } from '../utils/theme'
import { isElectron, getAppVersion, exportBackupNative, importBackupNative } from '../utils/ebridge'
import { generateDemoData } from '../utils/demo'
import { generateTemplate } from '../utils/importer'

const store = useAppStore()

const appVersion = ref('1.0.0')
const isElectronMode = isElectron()
const currentTheme = ref(localStorage.getItem('color-theme') || 'glass')

const themes = [
  { id: 'glass', name: '深空玻璃', color: 'linear-gradient(135deg, #6B8AFF, #22D3EE)' },
  { id: 'sapphire', name: '曜石蓝金', color: 'linear-gradient(135deg, #15243a, #c49452)' },
  { id: 'coral', name: '暖色珊瑚', color: 'linear-gradient(135deg, #ff8b72, #8973d0)' },
  { id: 'mint', name: '薄荷绿', color: 'linear-gradient(135deg, #2f8062, #6f9d68)' },
  { id: 'classic', name: '经典紫', color: 'linear-gradient(135deg, #7565c5, #5d8fc7)' },
  { id: 'pure', name: '纯白', color: 'linear-gradient(135deg, #ffffff, #e8e8e8)' }
]

const settingsForm = reactive({
  department: '',
  grade: '',
  classes: '',
  counselor: ''
})

onMounted(async () => {
  const saved = store.settings
  if (saved) {
    Object.assign(settingsForm, {
      department: saved.department || '',
      grade: saved.grade || '',
      classes: saved.classes || '',
      counselor: saved.counselor || ''
    })
  }
  appVersion.value = await getAppVersion()
})

function saveSettings() {
  store.settings = { ...store.settings, ...settingsForm }
  store.markDirty('settings')
  ElMessage.success('设置已保存')
}

function switchTheme(id) {
  currentTheme.value = id
  applyColor(id)
  localStorage.setItem('color-theme', id)
  ElMessage.success('主题已切换')
}

async function exportData() {
  const payload = {
    students: store.students,
    tasks: store.tasks,
    talks: store.talks,
    attendance: store.attendance,
    dorm: store.dorm,
    leave: store.leave,
    pcontact: store.pcontact,
    stay: store.stay,
    discipline: store.discipline,
    warnhelp: store.warnhelp,
    scores: store.scores,
    finance: store.finance,
    honor: store.honor,
    comp: store.comp,
    comp_awards: store.comp_awards,
    party: store.party,
    org: store.org,
    meeting: store.meeting,
    focus: store.focus,
    psych: store.psych,
    safety: store.safety,
    graduate: store.graduate,
    policy: store.policy,
    material: store.material,
    node: store.node,
    learning: store.learning,
    settings: store.settings,
    exportedAt: new Date().toISOString()
  }

  // Electron 桌面端：原生文件对话框
  if (isElectronMode) {
    const result = await exportBackupNative(payload)
    if (result.canceled) return
    if (result.ok) {
      ElMessage.success(`数据已保存到：${result.path}`)
      return
    }
  }

  // 浏览器降级
  const data = JSON.stringify(payload, null, 2)
  const blob = new Blob([data], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `教育工作台-备份-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(url)
  ElMessage.success('数据已导出')
}

async function importData() {
  // Electron 桌面端：原生文件对话框
  if (isElectronMode) {
    try {
      const result = await importBackupNative()
      if (result.canceled) return
      if (!result.ok) {
        ElMessage.error('导入失败')
        return
      }
      await ElMessageBox.confirm('导入将覆盖当前数据，确定继续吗？', '导入确认', { type: 'warning' })
      for (const key of Object.keys(result.data)) {
        if (key in store && Array.isArray(result.data[key])) {
          store[key] = result.data[key]
        } else if (key === 'settings') {
          store.settings = result.data[key]
        }
      }
      ElMessage.success('数据已导入')
    } catch (err) {
      if (err !== 'cancel') ElMessage.error('导入失败：' + err.message)
    }
    return
  }

  // 浏览器降级
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.json'
  input.onchange = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const text = await file.text()
      const data = JSON.parse(text)
      await ElMessageBox.confirm('导入将覆盖当前数据，确定继续吗？', '导入确认', { type: 'warning' })
      for (const key of Object.keys(data)) {
        if (key in store && Array.isArray(data[key])) {
          store[key] = data[key]
        } else if (key === 'settings') {
          store.settings = data[key]
        }
      }
      ElMessage.success('数据已导入')
    } catch (err) {
      ElMessage.error('导入失败：文件格式错误')
    }
  }
  input.click()
}

async function factoryReset() {
  try {
    await ElMessageBox.confirm('恢复出厂将清除所有数据，此操作不可撤销！确定继续吗？', '恢复出厂', {
      type: 'error',
      confirmButtonText: '确定恢复',
      cancelButtonText: '取消'
    })

    // Electron 桌面端：通过 IPC 清除用户数据
    if (isElectronMode) {
      try {
        await window.electronAPI.app.factoryReset()
      } catch (_) {}
      // 同时清除数据库文件
      try {
        await window.electronAPI.db.clear()
      } catch (_) {}
    }

    // 清除浏览器存储
    localStorage.clear()
    sessionStorage.clear()
    try {
      indexedDB.deleteDatabase('edu-workbench')
    } catch (_) {}

    location.reload()
  } catch (_) {}
}

async function generateDemo(count) {
  try {
    await ElMessageBox.confirm(
      `即将生成 ${count} 名学生的演示数据，当前数据将被清空。确定继续吗？`,
      '生成演示数据',
      { type: 'warning', confirmButtonText: '确定生成', cancelButtonText: '取消' }
    )
    const result = generateDemoData(store, { studentCount: count })
    ElMessage.success(`已生成：${result.students} 名学生、${result.tasks} 个任务、${result.talks} 条谈话、${result.scores} 条成绩`)
  } catch (_) {}
}

function downloadTemplate() {
  const csv = generateTemplate()
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = '学生导入模板.csv'
  a.click()
  URL.revokeObjectURL(url)
  ElMessage.success('模板已下载')
}
</script>

<style scoped>
.settings-view { max-width: 1200px; margin: 0 auto; }
.page-header { margin-bottom: 24px; }
.page-title { font-size: 20px; font-weight: 700; color: var(--text-1); margin: 0; }
.settings-card { margin-bottom: 16px; }
.card-title { font-weight: 600; font-size: 15px; }

.theme-options { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; }
.theme-option {
  display: flex; align-items: center; gap: 12px; padding: 12px;
  border: 2px solid var(--line, #eee); border-radius: var(--r-sm, 8px);
  cursor: pointer; transition: all var(--dur-fast);
}
.theme-option:hover { border-color: var(--accent); }
.theme-option--active { border-color: var(--accent); background: var(--accent-soft, rgba(107,138,255,0.05)); }
.theme-preview { width: 32px; height: 32px; border-radius: 8px; flex-shrink: 0; }
.theme-name { font-size: 14px; font-weight: 500; color: var(--text-1); }

.data-actions { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; }
.data-info { font-size: 13px; color: var(--text-3); }
.demo-desc { font-size: 13px; color: var(--text-3); margin: 0 0 12px; }

.app-info { display: flex; flex-direction: column; gap: 8px; }
.info-row { display: flex; justify-content: space-between; align-items: center; padding: 6px 0; }
.info-label { font-size: 13px; color: var(--text-3); }
.info-value { font-size: 14px; font-weight: 500; color: var(--text-1); }
</style>