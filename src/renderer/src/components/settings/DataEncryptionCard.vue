/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <el-card id="sec-encryption" shadow="never" class="settings-card">
    <template #header>
      <div class="card-head">
        <span class="card-title">数据加密</span>
        <span class="card-badge" :class="{ 'card-badge--warn': encrypted }">{{ encrypted ? '已开启' : '未开启' }}</span>
      </div>
    </template>

    <template v-if="!encrypted">
      <p class="data-note">
        开启后，谈心谈话、心理摸排、记过处分、家庭困难、家长联系等敏感数据将以加密形式保存在本机，
        每次启动需输入数据口令解锁。忘记口令无法找回，唯一出路是恢复出厂后从最近一次备份恢复。
      </p>
      <p class="data-note data-note--muted">
        加密范围仅覆盖上述五类记录；学生档案里的手机号、身份证号、住址、紧急联系人、家庭成员等字段
        仍以明文保存在本机。自动备份不加密，请把备份文件放到安全位置。
      </p>
      <el-button type="primary" :loading="busy" @click="enable">开启数据加密</el-button>
    </template>

    <template v-else>
      <p class="data-note">敏感数据已加密落盘。改口令只重包裹密钥，不会重加密数据。</p>
      <p class="data-note data-note--muted">
        自动备份不加密；学生档案的手机号、身份证号、住址等字段仍为明文，请自行把备份与设备放到安全位置。
      </p>
      <div class="enc-actions">
        <el-button :loading="busy" @click="changePass">修改口令</el-button>
        <el-button type="danger" plain :loading="busy" @click="disable">关闭加密</el-button>
        <el-button link type="danger" :loading="busy" @click="resetEncryption">忘记口令？重置加密</el-button>
      </div>
    </template>
  </el-card>
</template>

<script setup>
import { computed, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAppStore } from '../../stores/appStore'

const store = useAppStore()
const busy = ref(false)
const encrypted = computed(() => !!(
  store.cryptoVault &&
  store.cryptoVault.magic === 'edu-workbench-vault' &&
  store.cryptoVault.enabled
))

async function promptPassphrase(title) {
  try {
    const { value } = await ElMessageBox.prompt(title, '数据口令', {
      inputType: 'password',
      inputPlaceholder: '至少 8 位',
      inputValidator: v => String(v || '').length >= 8 || '口令至少 8 位',
      confirmButtonText: '确定',
      cancelButtonText: '取消'
    })
    return String(value || '').trim()
  } catch (_) {
    return ''
  }
}

async function enable() {
  if (busy.value) return
  try {
    await ElMessageBox.confirm(
      '开启后敏感数据将被加密，忘记口令无法找回。建议先做一次完整备份。是否继续？',
      '开启数据加密',
      { type: 'warning', confirmButtonText: '我已备份，继续', cancelButtonText: '取消' }
    )
  } catch (_) { return }
  const pass = await promptPassphrase('设置数据口令（至少 8 位，请务必记住）')
  if (!pass) return
  busy.value = true
  try {
    await store.enableDataEncryption(pass)
    ElMessage.success('数据加密已开启')
  } catch (err) {
    ElMessage.error((err && err.message) || String(err))
  } finally {
    busy.value = false
  }
}

async function changePass() {
  if (busy.value) return
  const current = await promptPassphrase('先输入当前口令')
  if (!current) return
  try {
    await store.verifyDataPassphrase(current)
  } catch (err) {
    ElMessage.error((err && err.message) || String(err))
    return
  }
  const next = await promptPassphrase('设置新口令（至少 8 位）')
  if (!next) return
  busy.value = true
  try {
    await store.changeDataPassphrase(next)
    ElMessage.success('口令已修改')
  } catch (err) {
    ElMessage.error((err && err.message) || String(err))
  } finally {
    busy.value = false
  }
}

async function disable() {
  if (busy.value) return
  const current = await promptPassphrase('输入当前口令以关闭加密')
  if (!current) return
  try {
    await store.verifyDataPassphrase(current)
  } catch (err) {
    ElMessage.error((err && err.message) || String(err))
    return
  }
  busy.value = true
  try {
    await store.disableDataEncryption()
    ElMessage.success('数据加密已关闭')
  } catch (err) {
    ElMessage.error((err && err.message) || String(err))
  } finally {
    busy.value = false
  }
}

/** ADR-014 §2：忘记口令的正式出路之一——重置加密（清空受保护集合）。 */
async function resetEncryption() {
  if (busy.value) return
  try {
    await ElMessageBox.confirm(
      '重置加密会删除加密密钥，并**清空**谈心谈话、心理摸排、记过处分、家庭困难、家长联系五类数据'
      + '（密文无法解开，等同丢失）。如果有最近一次完整备份，建议先走「从完整备份恢复」。确定重置吗？',
      '重置加密',
      {
        type: 'warning',
        confirmButtonText: '我知道后果，重置并清空',
        cancelButtonText: '取消',
        dangerouslyUseHTMLString: false
      }
    )
  } catch (_) { return }
  busy.value = true
  try {
    await store.resetDataEncryption()
    ElMessage.success('已重置加密；受保护数据已清空')
  } catch (err) {
    ElMessage.error((err && err.message) || String(err))
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.card-badge {
  font-size: 11px; color: var(--accent-ink);
  background: var(--accent-soft, rgba(107,138,255,.1));
  border-radius: 99px; padding: 2px 10px;
  max-width: 70%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.card-badge--warn { color: var(--warn-ink); background: var(--warn-soft); }
.data-note { font-size: 12px; color: var(--text-3); margin: 12px 0 12px; line-height: 1.7; }
.data-note--muted { color: var(--text-mute, #667085); background: var(--card-2, #F8FAFC); border-radius: 8px; padding: 8px 10px; }
.enc-actions { display: flex; gap: 10px; }
</style>
