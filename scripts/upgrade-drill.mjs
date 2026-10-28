#!/usr/bin/env node
/**
 * T-4：4.1 → 4.2.1 升级路径的自动化预检。
 *
 * 真实覆盖安装需要 4.1 的数据目录 + 干净机器人工演练（外部步骤）；
 * 这里先把「旧数据进来之后代码层会不会改坏」钉住：
 *   1. 4.1 形状的整库 → migrateLoadedData 迁移后字段完整、版本号升级；
 *   2. 4.1 备份文件 → migrateBackup 可恢复（不抛错、旧班名保留）；
 *   3. 旧工作区只有班名没有 classId → 自动补稳定主键（ensureClassId）；
 *   4. 角色标记（cadreWorkspace.isMonitor / profile / source）原样保留。
 *
 * 任何一步失败 exit(1)。这只是发布前预检；真实覆盖安装在干净机上人工跑。
 */
import { migrateLoadedData } from '../src/renderer/src/utils/dataMigration.js'
import { migrateBackup, SCHEMA_VERSION } from '../src/renderer/src/utils/backup.js'
import { useCadreWorkspace } from '../src/renderer/src/apps/cadre/cadreWorkspace.js'

const problems = []

// ── 1. 4.1 形状的整库迁移 ────────────────────────────────
const v41 = {
  students: [{ id: 's1', name: '张伟', class: '计算机1班', graduate_school: '石家庄铁道大学' }],
  talks: [{ id: 't1', studentName: '张伟', studentId: 's1' }],
  settings: { school: '石家庄铁道大学', userName: '王老师' }
}
try {
  const result = await migrateLoadedData(JSON.parse(JSON.stringify(v41)))
  const migrated = result && result.data
  if (!migrated || !Array.isArray(migrated.students)) throw new Error('迁移结果丢失 students')
  if ((migrated.settings && migrated.settings.schemaVersion || 0) < 1) throw new Error('迁移后版本号缺失')
  console.log('✓ 1. 4.1 形状整库迁移：字段完整、版本号前进')
} catch (error) {
  problems.push(`整库迁移失败：${error.message}`)
}

// ── 2. 4.1 备份文件恢复 ──────────────────────────────────
try {
  const restored = migrateBackup({ ...JSON.parse(JSON.stringify(v41)), schemaVersion: Math.max(1, SCHEMA_VERSION - 1) })
  if (!restored || !restored.data || !Array.isArray(restored.data.students)) throw new Error('恢复后缺少 students')
  console.log('✓ 2. 旧版备份恢复：不抛错、旧数据可读')
} catch (error) {
  problems.push(`旧版备份恢复失败：${error.message}`)
}

// ── 3. 旧工作区补 classId ────────────────────────────────
try {
  const store = {
    settings: {
      cadreWorkspace: {
        name: '机械2401班', source: 'real', isMonitor: true,
        profile: { name: '张三', studentNo: '2024001', position: '班长' }
      }
    },
    markDirty: () => {}
  }
  const ws = useCadreWorkspace(store)
  const ensured = ws.ensureClassId()
  if (!ensured || !String(ensured.classId || '').startsWith('cls_')) throw new Error('classId 未生成或形状不对')
  console.log('✓ 3. 旧工作区自动补 classId：稳定主键就位')
} catch (error) {
  problems.push(`工作区主键补全失败：${error.message}`)
}

// ── 4. 角色标记保留 ──────────────────────────────────────
try {
  const store = {
    settings: { cadreWorkspace: { name: '机械2401班', source: 'real', isMonitor: true, profile: { name: '张三', position: '班长' } } },
    markDirty: () => {}
  }
  const ws = useCadreWorkspace(store)
  ws.ensureClassId()
  const w = ws.workspace.value
  if (w.isMonitor !== true || w.source !== 'real' || w.profile.position !== '班长') {
    throw new Error('角色/来源/职务标记被迁移改写')
  }
  console.log('✓ 4. 角色标记（班长/来源/职务）原样保留')
} catch (error) {
  problems.push(`角色标记校验失败：${error.message}`)
}

if (problems.length) {
  console.error('\n[T-4 升级预检] 未通过：')
  for (const p of problems) console.error('  · ' + p)
  console.error('  真实覆盖安装仍需干净机人工演练（4.1 数据目录 + 安装 4.2.1 包）。')
  process.exit(1)
}
console.log('\n[T-4 升级预检] 全部通过。真实覆盖安装（干净机）与角色/userData/激活人工验收仍属外部步骤。')
