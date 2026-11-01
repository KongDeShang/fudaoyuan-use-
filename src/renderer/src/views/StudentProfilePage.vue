<script setup>
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import StudentProfileDrawer from '../components/student/StudentProfileDrawer.vue'

const route = useRoute()
const router = useRouter()
const studentId = computed(() => String(route.params.id || ''))

function backToList() {
  router.push('/students')
}

function navigateStudent(id) {
  const next = String(id || '').trim()
  if (next && next !== studentId.value) router.replace(`/students/${encodeURIComponent(next)}`)
}

function editStudent(student) {
  if (!student?.id) return
  router.push({ path: '/students', query: { edit: student.id } })
}
</script>

<template>
  <div class="student-profile-page">
    <StudentProfileDrawer
      :model-value="true"
      :student-id="studentId"
      presentation="page"
      @back="backToList"
      @navigate-student="navigateStudent"
      @edit="editStudent"
    />
  </div>
</template>

<style scoped>
.student-profile-page {
  width: 100%;
  min-width: 0;
}
</style>
