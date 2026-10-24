import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(__dirname, '..')
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8')

describe('C3b · 考勤、请假、课表与日程统一经过 mutation', () => {
  it('四个页面不再直接 push 各自的业务集合', () => {
    const attendance = read('src/renderer/src/views/Attendance.vue')
    const leave = read('src/renderer/src/views/Leave.vue')
    const timetable = read('src/renderer/src/views/Timetable.vue')
    const tasks = read('src/renderer/src/views/Tasks.vue')

    expect(attendance).toContain('mutation.applyBatch')
    expect(attendance).not.toMatch(/store\.attendance\.push/)

    expect(leave).toContain('mutation.applyBatch')
    expect(leave).not.toMatch(/store\.leave\.push/)

    expect(timetable).toContain('mutation.updateRecord')
    expect(timetable).toContain('mutation.createRecord')
    expect(timetable).not.toMatch(/store\.timetable\.(push)/)
    expect(timetable).not.toMatch(/Object\.assign\(store\.timetable\[/)

    expect(tasks).toContain('mutation.applyBatch')
    expect(tasks).not.toMatch(/store\.node\.push/)
  })
})
