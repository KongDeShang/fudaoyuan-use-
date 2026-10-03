import { describe, it, expect } from 'vitest'
import { mergeStudents } from '../src/renderer/src/utils/studentImport.js'
import { parseCsv, importFromFile, generateTemplate } from '../src/renderer/src/utils/importer.js'

/**
 * 学生名单导入的落库逻辑。
 *
 * 契约：mergeStudents 收的是 **importer 解析之后的行**（键已经是 studentNo / name
 * 这类英文名），不是原始表头。表头 → 字段名的映射由 matchColumn 负责。所以下面
 * 的用例一律走 parseCsv / importFromFile 产生行，而不手搓带中文键的对象 ——
 * 那样测的就不是真实路径了。
 *
 * 这里锁的是三件以前出过错的事：
 *   1. 学生页的"导入"必须读得懂设置页下发的模板。两个函数分别写在 importer.js
 *      和 Students.vue，中间隔着 normalizeStudent 认不认这些键，以前正是在这里断的：
 *      导入模板产出的是空白学生，界面却报"导入成功"。
 *   2. 更新已有学生时**不能换掉 id** —— 谈话、考勤、成绩、关注、处分都是按
 *      studentId 挂着的，换 id 等于把这些关联一次性变成孤儿。
 *   3. 同一份名单导两遍，不该堆出两倍的人；认不出姓名/学号的行不该变成空白学生。
 */

const fakeFile = (name, text) => ({ name, text: async () => text })

/** 走真实路径：CSV 文本 → parseCsv（表头映射）→ 行数组 */
const rows = (...lines) => parseCsv(lines.join('\n'))

describe('模板 → 导入 全链路', () => {
  it('应用下发的模板，应用自己的导入读得懂', () => {
    const students = []
    const stat = mergeStudents(students, parseCsv(generateTemplate(true)))

    expect(stat).toEqual({ added: 1, updated: 0, skipped: 0 })
    expect(students).toHaveLength(1)

    const s = students[0]
    expect(s.name).toBe('张三')          // 以前这里是 ''
    expect(s.studentNo).toBe('2024001')  // 以前这里是 ''
    expect(s.phone).toBe('13800138000')
    expect(s.class).toBe('计算机1班')
    expect(s.major).toBe('计算机科学与技术')
    // 敏感列也要各归各位，不能串到学生本人字段上
    expect(s.idCard).toBe('130102200001010011')
    expect(s.parentPhone).toBe('13900139000')
    // 内容不该再被塞进 customFields
    expect(s.customFields).toEqual({})
  })

  it('走 importFromFile 的真实路径也一样（含扩展名分派）', async () => {
    const students = []
    mergeStudents(students, await importFromFile(fakeFile('模板.csv', generateTemplate(true))))
    expect(students[0].name).toBe('张三')
  })

  it('只有手机号列、没有姓名和学号的文件，不产生空白学生', () => {
    const students = [{ id: 'stu_1', name: '原有学生', studentNo: '2024009' }]
    const stat = mergeStudents(students, rows('手机号', '13800138000'))

    expect(stat).toEqual({ added: 0, updated: 0, skipped: 1 })
    expect(students).toHaveLength(1) // 没有多出空白学生
  })

  it('表头一个字段都对不上时，parseCsv 直接给不出行', () => {
    // 这条守的是 importer 那侧的行为：认不出的列被整列丢掉，于是没有任何行
    expect(rows('爱好,特长,照片', '篮球,唱歌,无')).toEqual([])
  })
})

describe('去重与更新', () => {
  const existing = () => ([{
    id: 'stu_old',
    studentNo: '2024001',
    name: '张三',
    class: '计算机1班',
    phone: '13800000000',
    createdAt: '2024-09-01'
  }])

  it('学号相同算同一人，更新而不是新增', () => {
    const students = existing()
    const stat = mergeStudents(students, rows('学号,姓名,手机号', '2024001,张三,13800138000'))
    expect(stat).toEqual({ added: 0, updated: 1, skipped: 0 })
    expect(students).toHaveLength(1)
    expect(students[0].phone).toBe('13800138000')
  })

  it('回归：更新已有学生时不能换掉 id', () => {
    const students = existing()
    mergeStudents(students, rows('学号,姓名', '2024001,张三'))
    // normalizeStudent 会给每条记录生成新 uid，以前它被 Object.assign 一起盖上去，
    // 于是学生 id 变了，所有按 studentId 关联的谈话/考勤/成绩全部成孤儿
    expect(students[0].id).toBe('stu_old')
    expect(students[0].createdAt).toBe('2024-09-01') // 创建时间同样不该被导入改写
  })

  it('回归：导入不得清空已有照片', () => {
    const students = [{
      id: 'stu_old',
      studentNo: '2024001',
      name: '张三',
      photo: 'data:image/jpeg;base64,AAA',
      createdAt: '2024-09-01'
    }]
    // 名单表格里根本没有照片列，normalizeStudent 给出的是空串 ——
    // 直接 Object.assign 会让任何一次导入都静默清掉全部照片
    mergeStudents(students, rows('学号,姓名,手机号', '2024001,张三,13800138000'))
    expect(students[0].photo).toBe('data:image/jpeg;base64,AAA')
    expect(students[0].phone).toBe('13800138000')
  })

  /**
   * A13 · 稀疏名单不能清空既有字段。
   *
   * normalizeStudent 会把"名单里没有的字段"一律归成空串或默认值
   * （status → '在读'、eduYears → 4、customFields → {}），所以整体
   * Object.assign 出去的后果是：拿一份只有学号+姓名的名单导入，
   * 会把已有学生的电话、班级、宿舍、户籍、家庭情况、自定义字段一起抹掉，
   * 而界面只报"更新 N 条"。以前只给 photo 打了补丁，属修一半。
   */
  describe('A13 稀疏名单不全量覆盖', () => {
    const full = () => ([{
      id: 'stu_old',
      studentNo: '2024001',
      name: '张三',
      class: '计算机1班',
      phone: '13800000000',
      dormRoom: '412',
      hukouLocation: '云南省曲靖市',
      homeAddr: '石家庄市长安区',
      status: '休学',
      eduYears: 3,
      family: { count: 4, members: [{ role: '父亲', name: '张父' }] },
      customFields: { 兴趣小组: '篮球' },
      photo: 'data:image/jpeg;base64,AAA',
      createdAt: '2024-09-01'
    }])

    it('名单里没有的列一个都不动', () => {
      const students = full()
      mergeStudents(students, rows('学号,姓名', '2024001,张三'))
      const s = students[0]
      expect(s.class).toBe('计算机1班')
      expect(s.phone).toBe('13800000000')
      expect(s.dormRoom).toBe('412')
      expect(s.hukouLocation).toBe('云南省曲靖市')
      expect(s.homeAddr).toBe('石家庄市长安区')
      expect(s.family.members[0].name).toBe('张父')
      expect(s.customFields).toEqual({ 兴趣小组: '篮球' })
    })

    it('名单里没有"状态"列时，不会把休学改回"在读"（这是默认值，不是用户输入）', () => {
      const students = full()
      mergeStudents(students, rows('学号,姓名', '2024001,张三'))
      expect(students[0].status).toBe('休学')
      expect(students[0].eduYears).toBe(3)
    })

    it('名单里有的列照常覆盖（不是"从此不更新了"）', () => {
      const students = full()
      mergeStudents(students, rows('学号,姓名,班级,手机号', '2024001,张三,计算机2班,13900139000'))
      expect(students[0].class).toBe('计算机2班')
      expect(students[0].phone).toBe('13900139000')
      expect(students[0].status).toBe('休学') // 没提供的仍然不动
    })

    it('名单里显式填了"状态"列时，以名单为准', () => {
      const students = full()
      mergeStudents(students, rows('学号,姓名,学籍状态', '2024001,张三,在读'))
      expect(students[0].status).toBe('在读')
    })
  })

  it('备份 JSON 往返时照片跟着走', () => {
    const students = []
    mergeStudents(students, [{ name: '张三', photo: 'data:image/jpeg;base64,BBB' }])
    const again = []
    mergeStudents(again, [{ name: '张三', photo: 'data:image/jpeg;base64,BBB' }])
    expect(again[0].photo).toBe('data:image/jpeg;base64,BBB')
  })

  it('同一份名单导两遍不会堆人', () => {
    const students = []
    mergeStudents(students, parseCsv(generateTemplate()))
    const second = mergeStudents(students, parseCsv(generateTemplate()))
    expect(students).toHaveLength(1)
    expect(second).toEqual({ added: 0, updated: 1, skipped: 0 })
  })

  it('没有学号的行退回"姓名 + 班级"认人', () => {
    const students = [{ id: 'a', name: '李四', class: '软件2班' }]
    const stat = mergeStudents(students, rows('姓名,班级,手机号', '李四,软件2班,13900139000'))
    expect(stat).toEqual({ added: 0, updated: 1, skipped: 0 })
    expect(students).toHaveLength(1)
    expect(students[0].id).toBe('a')
    expect(students[0].phone).toBe('13900139000')
  })

  it('同名但班级不同，是两个人', () => {
    const students = [{ id: 'a', name: '李四', class: '软件2班' }]
    const stat = mergeStudents(students, rows('姓名,班级', '李四,软件3班'))
    expect(stat).toEqual({ added: 1, updated: 0, skipped: 0 })
    expect(students).toHaveLength(2)
  })

  it('文件内部重复的两行，第二行算更新', () => {
    const students = []
    const stat = mergeStudents(students, rows('学号,姓名,手机号', '2024001,张三,', '2024001,张三,13800138000'))
    expect(stat).toEqual({ added: 1, updated: 1, skipped: 0 })
    expect(students).toHaveLength(1)
    expect(students[0].phone).toBe('13800138000')
  })

  /**
   * 「导出学生 JSON → 改了学号 → 再导入」：还是同一个人，id 没变、学号变了，
   * 按学号认不出是同一人，于是新增一条 —— 两条记录共用一个 id。
   * 之后所有按 id 的编辑/删除（列表、档案抽屉、级联清理）都只命中第一条，
   * 第二条变成改不动也删不掉的幽灵学生。
   */
  describe('id 冲突：按学号认不出同一人时也不能撞 id', () => {
    it('新增时 id 已被占用就换一个新 id', () => {
      const students = [{ id: 'stu_old', studentNo: '2024001', name: '张三' }]
      // 同一份导出数据，学号被改成 2024002
      mergeStudents(students, [{ id: 'stu_old', studentNo: '2024002', name: '张三' }])

      expect(students).toHaveLength(2)
      expect(students[0].id).toBe('stu_old')
      expect(students[1].id).not.toBe('stu_old')
      expect(students[1].studentNo).toBe('2024002')
    })

    it('导入数据内部自带重复 id 时，第二条也会被换掉', () => {
      const students = []
      mergeStudents(students, [
        { id: 'dup', studentNo: '2024001', name: '张三' },
        { id: 'dup', studentNo: '2024002', name: '李四' }
      ])
      expect(students).toHaveLength(2)
      expect(new Set(students.map(s => s.id)).size).toBe(2)
    })

    it('更新已有学生时仍然保住原来的 id（不是换 id 那条路）', () => {
      const students = [{ id: 'stu_old', studentNo: '2024001', name: '张三' }]
      mergeStudents(students, [{ id: 'stu_new', studentNo: '2024001', name: '张三', phone: '139' }])
      expect(students).toHaveLength(1)
      expect(students[0].id).toBe('stu_old')
      expect(students[0].phone).toBe('139')
    })
  })
})

describe('dryRun（导入确认框的预演）', () => {
  it('不改动原数组，但数字与真跑一致', () => {
    const incoming = parseCsv(generateTemplate())
    incoming.push({ 爱好: '篮球' }) // 一行认不出姓名/学号

    const dryStudents = [{ id: 'stu_old', studentNo: '2024009', name: '原有学生' }]
    const preview = mergeStudents(dryStudents, incoming, { dryRun: true })

    expect(dryStudents).toEqual([{ id: 'stu_old', studentNo: '2024009', name: '原有学生' }])
    expect(preview).toEqual({ added: 1, updated: 0, skipped: 1 })

    // 真跑一遍，数字必须和预演相同 —— 否则确认框就是在骗用户
    expect(mergeStudents(dryStudents, incoming)).toEqual(preview)
  })

  it('预演不会因为要统计就先改动 store', () => {
    const students = []
    mergeStudents(students, parseCsv(generateTemplate()), { dryRun: true })
    expect(students).toHaveLength(0)
  })
})
