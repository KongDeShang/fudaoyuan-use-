<template>
  <section class="cadre-setup">
    <h2>创建单班工作区</h2>
    <p>一个安装实例只绑定一个班级。班级数据只保存在这台设备上。</p>
    <el-form label-width="90px" class="cadre-setup__form" @submit.prevent>
      <el-form-item label="班级名称">
        <el-input v-model="name" placeholder="例如：机械2401班" maxlength="40" />
      </el-form-item>
      <el-form-item label="你的姓名">
        <el-input v-model="selfName" placeholder="例如：张三" maxlength="20" />
      </el-form-item>
      <el-form-item label="学号">
        <el-input v-model="studentNo" placeholder="例如：2024001" maxlength="20" />
      </el-form-item>
      <el-form-item label="班级职务">
        <el-select v-model="position" placeholder="选择职务" style="width: 100%">
          <el-option v-for="p in CADRE_POSITIONS" :key="p" :label="p" :value="p" />
        </el-select>
      </el-form-item>
      <el-form-item label="班长主节点">
        <el-switch v-model="isMonitor" active-text="本机是班长" />
        <span class="cadre-setup__monitor-hint">班长是班内同步的权威节点，冲突以班长为准；一个班只应有一台班长节点。</span>
      </el-form-item>
      <p v-if="localAddress" class="cadre-setup__local">
        本机地址（同一 WiFi 下）：{{ localAddress }}<template v-if="localPort"> · 端口 {{ localPort }}</template>
      </p>
      <el-form-item>
        <el-button type="primary" :disabled="!name.trim()" @click="submit">创建工作区</el-button>
      </el-form-item>
    </el-form>
    <div class="cadre-setup__join">
      <el-divider content-position="left">普通班委 · 加入已有班级</el-divider>
      <p class="cadre-setup__join-hint">班长在同步中心生成 6 位配对码，并告诉你他的地址与端口。</p>
      <div class="cadre-setup__join-row">
        <el-input v-model="joinHost" placeholder="班长电脑地址，如 192.168.1.9" style="width: 210px" />
        <el-input v-model="joinPort" placeholder="端口" style="width: 96px" />
        <el-input v-model="joinCode" placeholder="6 位配对码" maxlength="6" style="width: 132px" />
        <el-button :loading="joining" @click="joinClass">加入班级</el-button>
      </div>
    </div>
  </section>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { CADRE_POSITIONS } from '../../utils/constants/status'
import { cadreSyncHello, cadreSyncPair, cadreSyncLocalAddress } from '../../utils/cadreSyncBridge'
import { useTierStore } from '../../features/tierStore'

const emit = defineEmits(['created'])
const props = defineProps({
  create: { type: Function, required: true }
})

const name = ref('')
const selfName = ref('')
const studentNo = ref('')
const position = ref('')
const isMonitor = ref(false)

// D-1：普通班委加入已有班级（配对码 + 班长地址）。
const joinHost = ref('')
const joinPort = ref('')
const joinCode = ref('')
const joining = ref(false)
const tier = useTierStore()

// C-7：本机局域网地址展示（同一 WiFi 下其他电脑用它找到本机）。
const localAddress = ref('')
const localPort = ref('')
onMounted(async () => {
  const r = await cadreSyncLocalAddress()
  if (r.ok) localAddress.value = String(r.address || '')
})

function submit() {
  const result = props.create({
    name: name.value,
    isMonitor: isMonitor.value,
    profile: { name: selfName.value, studentNo: studentNo.value, position: position.value }
  })
  if (!result.ok) {
    ElMessage.warning(result.reason)
    return
  }

  ElMessage.success('班级工作区已创建')
  emit('created', result.workspace)
}

/** D-1：hello 拿中枢 classId/名字 → 配对 → 用中枢 classId 建工作区（本机不是班长）。 */
async function joinClass() {
  if (joining.value) return
  const host = joinHost.value.trim()
  const port = Number(joinPort.value) || 0
  const code = joinCode.value.trim()
  if (!host || !port || !code) {
    ElMessage.warning('请填写班长地址、端口与 6 位配对码')
    return
  }
  joining.value = true
  try {
    const helloRes = await cadreSyncHello({ host, port })
    if (!helloRes.ok) {
      ElMessage.error('连不上班长：' + (helloRes.reason || '网络不可达，请确认地址与端口'))
      return
    }
    const hubClassId = String(helloRes.body?.classId || '')
    const hubName = String(helloRes.body?.peer?.name || '').trim() || '已加入班级'
    if (!hubClassId) {
      ElMessage.error('班长还没有绑定班级，暂时无法加入')
      return
    }
    const deviceId = tier.trialInfo?.deviceId || 'local-device'
    const pairRes = await cadreSyncPair({
      host,
      port,
      deviceId,
      classId: hubClassId,
      name: selfName.value.trim() || '班委',
      isMonitor: false,
      pairCode: code
    })
    if (!pairRes.ok) {
      ElMessage.error('配对失败：' + (pairRes.reason || '配对码错误或已过期'))
      return
    }
    const created = props.create({
      name: hubName,
      isMonitor: false,
      classId: hubClassId,
      profile: { name: selfName.value, studentNo: studentNo.value, position: position.value }
    })
    if (!created.ok) {
      ElMessage.warning(created.reason)
      return
    }
    ElMessage.success(`已加入「${hubName}」`)
    emit('created', created.workspace)
  } finally {
    joining.value = false
  }
}
</script>

<style scoped>
.cadre-setup {
  padding: 24px;
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--card);
}
.cadre-setup h2 { margin: 0 0 8px; font-size: 19px; }
.cadre-setup p { margin: 0 0 18px; color: var(--text-3); font-size: var(--fs-sm); }
.cadre-setup__form { max-width: 480px; }
.cadre-setup__monitor-hint { margin-left: 10px; color: var(--text-3); font-size: var(--fs-xs); }
.cadre-setup__local { margin: 4px 0 16px; color: var(--text-2); font-size: var(--fs-sm); font-variant-numeric: tabular-nums; }
.cadre-setup__join { max-width: 560px; margin-top: 4px; }
.cadre-setup__join-hint { margin: 0 0 10px; color: var(--text-3); font-size: var(--fs-xs); }
.cadre-setup__join-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
</style>
