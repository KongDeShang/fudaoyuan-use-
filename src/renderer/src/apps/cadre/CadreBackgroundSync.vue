<template>
  <span aria-hidden="true" />
</template>

<script setup>
import { onBeforeUnmount, onMounted, watch } from 'vue'
import { useAppStore } from '../../stores/appStore'
import { useTierStore } from '../../features/tierStore'
import { useFeature } from '../../features/useFeature'
import { createCadreBackgroundSync } from './cadreBackgroundSync'

const store = useAppStore()
const tier = useTierStore()
const { ok: syncEnabled } = useFeature('sync.lan')
const deviceId = () => String(tier.trialInfo?.deviceId || 'local-device')

let controller = null
let stopWatch = null

function arm() {
  if (!syncEnabled.value || !store.dbReady) {
    controller?.stop()
    controller = null
    return
  }
  if (!controller) controller = createCadreBackgroundSync({ store, deviceId })
  controller.start()
}

onMounted(() => {
  arm()
  stopWatch = watch(
    () => [
      store.dataRevision,
      store.settings?.cadreWorkspace?.classId,
      store.settings?.cadreWorkspace?.source,
      syncEnabled.value
    ],
    () => {
      arm()
      controller?.scheduleSoon()
    }
  )
})

onBeforeUnmount(() => {
  stopWatch?.()
  stopWatch = null
  controller?.stop()
  controller = null
})
</script>
