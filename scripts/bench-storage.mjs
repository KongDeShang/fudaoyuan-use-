#!/usr/bin/env node
/**
 * O10 数据存储基准：10000 条成绩 + 300 名学生。
 *
 * 用法：
 *   npm run bench:data
 *   npm run bench:data -- --update
 *
 * 记录 full save / dirty save / load 的 P50；超过基线 20% 失败。
 */
import 'fake-indexeddb/auto'
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { performance } from 'node:perf_hooks'
import { idbDelete, idbLoad, idbSave } from '../src/renderer/src/stores/persistence/idb.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASELINE = join(ROOT, 'tests', 'benchmarks', 'storage.json')
const UPDATE = process.argv.includes('--update')

function makeData() {
  const students = Array.from({ length: 300 }, (_, i) => ({
    id: 's' + i, name: '学生' + i, studentNo: '2024' + String(i).padStart(4, '0'), class: '计算机' + (i % 10 + 1) + '班'
  }))
  const scores = Array.from({ length: 10000 }, (_, i) => ({
    id: 'sc' + i, studentName: '学生' + (i % 300), studentId: 's' + (i % 300),
    subject: '科目' + (i % 20), score: 40 + (i % 61), fullScore: 100, date: '2026-10-01'
  }))
  return { students, scores, settings: { school: '石家庄铁道大学' }, _savedAt: Date.now() }
}

async function measure(fn) {
  const samples = []
  for (let i = 0; i < 3; i++) {
    const t = performance.now()
    await fn()
    samples.push(performance.now() - t)
  }
  samples.sort((a, b) => a - b)
  return Math.round(samples[1] * 10) / 10
}

async function main() {
  await idbDelete()
  const data = makeData()
  const fullSave = await measure(() => idbSave(data, ['students', 'scores', 'settings']))
  const dirtySave = await measure(() => {
    data.scores[0].score = 99
    return idbSave(data, ['scores'])
  })
  const load = await measure(() => idbLoad())
  const current = { fullSave, dirtySave, load, records: data.scores.length, students: data.students.length, measuredAt: new Date().toISOString() }
  console.log(JSON.stringify(current, null, 2))
  if (UPDATE || !existsSync(BASELINE)) {
    mkdirSync(dirname(BASELINE), { recursive: true })
    writeFileSync(BASELINE, JSON.stringify(current, null, 2) + '\n')
    console.log('基线已写入', BASELINE)
    return
  }
  const base = JSON.parse(readFileSync(BASELINE, 'utf8'))
  let failed = false
  for (const key of ['fullSave', 'dirtySave', 'load']) {
    const limit = Number(base[key]) * 1.2
    if (Number(current[key]) > limit) {
      failed = true
      console.error(`✗ ${key}: ${current[key]}ms 超过基线 ${base[key]}ms 的 120%`)
    }
  }
  if (failed) process.exit(1)
  console.log('✓ 存储基准在基线 120% 以内')
}

main().catch((e) => { console.error(e); process.exit(1) })
