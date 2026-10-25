<template>
  <div class="cadre-id">
    <section class="cadre-id__card">
      <h3>成员</h3>
      <div class="cadre-id__add">
        <el-input v-model="memberName" placeholder="成员姓名" maxlength="20" />
        <el-button type="primary" :disabled="!memberName.trim()" @click="addMember">添加成员</el-button>
      </div>
      <div v-for="member in identity.members.value" :key="member.id" class="cadre-id__row">
        <span>{{ member.name }}</span>
        <el-tag :type="member.status === 'active' ? 'success' : 'info'" effect="plain">
          {{ member.status === 'active' ? '在任' : '已离任' }}
        </el-tag>
        <el-button v-if="member.status === 'active'" link type="warning" @click="leave(member)">离任</el-button>
      </div>
    </section>

    <section class="cadre-id__card">
      <h3>设备</h3>
      <div class="cadre-id__add">
        <el-select v-model="bindMemberId" placeholder="选择成员" style="width: 160px">
          <el-option
            v-for="member in identity.members.value.filter(m => m.status === 'active')"
            :key="member.id"
            :label="member.name"
            :value="member.id"
          />
        </el-select>
        <el-input v-model="deviceName" placeholder="设备名称" maxlength="30" />
        <el-button type="primary" :disabled="!bindMemberId || !deviceName.trim()" @click="bind">绑定设备</el-button>
      </div>
      <div v-for="device in identity.devices.value" :key="device.id" class="cadre-id__row">
        <span>{{ device.name }}</span>
        <el-tag :type="device.status === 'active' ? 'success' : 'info'" effect="plain">
          {{ device.status === 'active' ? '可用' : '已撤销' }}
        </el-tag>
        <el-button v-if="device.status === 'active'" link type="warning" @click="revoke(device)">撤销</el-button>
      </div>
    </section>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import { useAppStore } from '../../stores/appStore'
import { useCadreIdentity } from './cadreIdentity'

const identity = useCadreIdentity(useAppStore())
const memberName = ref('')
const deviceName = ref('')
const bindMemberId = ref('')

function addMember() {
  const result = identity.addMember(memberName.value)
  if (!result.ok) return ElMessage.warning(result.reason)
  memberName.value = ''
  ElMessage.success('成员已添加')
}

function leave(member) {
  identity.leaveMember(member.id)
  ElMessage.success(`${member.name} 已标记离任`)
}

function bind() {
  const result = identity.bindDevice(bindMemberId.value, deviceName.value)
  if (!result.ok) return ElMessage.warning(result.reason)
  deviceName.value = ''
  ElMessage.success('设备已绑定')
}

function revoke(device) {
  identity.revokeDevice(device.id)
  ElMessage.success('设备已撤销')
}
</script>

<style scoped>
.cadre-id { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px; }
.cadre-id__card { padding: 16px; border: 1px solid var(--line); border-radius: var(--r-lg); background: var(--card); }
.cadre-id__card h3 { margin: 0 0 12px; font-size: 16px; }
.cadre-id__add { display: flex; gap: 8px; margin-bottom: 12px; }
.cadre-id__row {
  display: flex; align-items: center; gap: 10px;
  padding: 8px 0; border-top: 1px dashed var(--line-2);
  font-size: var(--fs-sm); color: var(--text-2);
}
.cadre-id__row span:first-child { min-width: 100px; }
</style>
