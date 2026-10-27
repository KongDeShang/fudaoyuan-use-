/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="crypto-unlock" role="dialog" aria-modal="true" aria-labelledby="crypto-unlock-title">
    <div class="crypto-unlock__card">
      <h1 id="crypto-unlock-title" class="crypto-unlock__title">解锁本机数据</h1>
      <p class="crypto-unlock__desc">
        敏感档案（谈心谈话、心理摸排、记过处分、家庭困难、家长联系）已加密，请输入数据口令解锁。
      </p>
      <el-input
        v-model="passphrase"
        type="password"
        show-password
        placeholder="数据口令"
        autofocus
        @keyup.enter="submit"
      />
      <el-button
        class="crypto-unlock__submit"
        type="primary"
        :loading="busy"
        :disabled="!passphrase"
        @click="submit"
      >
        {{ busy ? '正在解锁…' : '解锁' }}
      </el-button>
      <p v-if="error" class="crypto-unlock__error">{{ error }}</p>
      <p class="crypto-unlock__hint">
        忘记口令无法找回。若确实想不起来，只能「恢复出厂」后从最近一次备份恢复。
      </p>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useAppStore } from '../../stores/appStore'

const store = useAppStore()
const passphrase = ref('')
const busy = ref(false)
const error = ref('')

async function submit() {
  const pass = passphrase.value.trim()
  if (!pass || busy.value) return
  busy.value = true
  error.value = ''
  try {
    const r = await store.unlockDataEncryption(pass)
    if (!r || !r.ok) error.value = (r && r.error) || '解锁失败'
  } catch (err) {
    error.value = (err && err.message) || String(err)
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.crypto-unlock {
  position: fixed;
  inset: 0;
  z-index: 10000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: var(--bg, #f5f7fa);
}
.crypto-unlock__card {
  width: min(420px, 100%);
  padding: 28px;
  border-radius: 14px;
  background: var(--card, #fff);
  box-shadow: var(--sh-lg, 0 12px 32px rgba(0, 0, 0, 0.12));
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.crypto-unlock__title { margin: 0; font-size: 20px; font-weight: 700; color: var(--text-1, #1f2329); }
.crypto-unlock__desc { margin: 0; font-size: 13px; line-height: 1.6; color: var(--text-2, #4e5969); }
.crypto-unlock__submit { width: 100%; }
.crypto-unlock__error { margin: 0; font-size: 13px; color: var(--danger, #e5484d); }
.crypto-unlock__hint { margin: 0; font-size: 12px; line-height: 1.6; color: var(--text-3, #86909c); }
</style>
