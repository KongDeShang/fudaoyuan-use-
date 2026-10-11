import { describe, it, expect } from 'vitest'
import * as XLSX from 'xlsx'
import {
  matchColumn,
  parseCsv,
  parseExcel,
  decodeBytes,
  importFromFile,
  generateTemplate,
  exportStudentsCsv
} from '../src/renderer/src/utils/importer.js'

/**
 * Excel/CSV 导入的列名映射与解析。
 *
 * 入口：学生页"导入"按钮（Students.vue runImport → importFromFile → 这里）。
 * generateTemplate 由设置页"下载导入模板"使用 —— 也就是说，**应用下发给用户的
 * 模板，正是由这里解析回来的**，这两个函数必须对得上，下面"模板 → 导入"那组
 * 往返测试守的就是这条线。
 *
 * 写这批测试时的现状更正一下：当时学生页确实已有"导入"按钮，但它没走这里，
 * 而是另写了一套 `split('\n')` + `split(',')`、且把表头原名当字段名的解析 ——
 * 于是"下载模板 → 填好 → 导入"这条路径不但存在，还**实测会产出空白学生**
 * （姓名、学号为空，内容全进 customFields，界面仍报导入成功）。现已统一。
 *
 * 当时的几处实际缺陷：
 *
 *   1. 同义词按 Object.entries 的书写顺序命中，且"包含匹配"没按具体程度排序，
 *      于是短同义词会抢走长同义词的列：
 *        「家长电话」被 phone 的"电话"抢先 → 写成学生本人手机号
 *        「家长姓名」被 name 的"姓名"抢先 → **覆盖掉学生的姓名**
 *        「紧急联系电话」同样被 phone 抢走
 *        「班级排名」被 class 的"班级"抢先 → 写成班级
 *      而前三个列名正是 generateTemplate(true) 自己生成的表头 —— 一旦接上导入，
 *      "下载模板 → 填好 → 导入"这条最正常的路径就会静默写错。
 *
 *   2. parseCsv 用 text.split(/\r?\n/) 切行，引号里的换行会被当成行尾，
 *      一行裂成两行；而 exportStudentsCsv 恰恰会给含换行的单元格加引号 ——
 *      导出再导入不是恒等变换。
 *
 *   3. 同义词表里混着大小写（'QQ'、'GPA'），而代码只对表头调了 toLowerCase，
 *      表头写 'QQ' 返回 null。
 *
 *   4. exportStudentsCsv 固定导出"备注"列，SYNONYMS 里却没有任何字段认它，
 *      导出再导入会丢掉全部备注。
 *
 * 所以下面的往返测试（导出→导入、模板→导入）比单点断言更重要：它们才真正
 * 锁住"数据原样回来"这件事。
 */

describe('列名映射', () => {
  it('常见中文/英文表头都能对上', () => {
    const cases = {
      学号: 'studentNo',
      姓名: 'name',
      性别: 'gender',
      出生日期: 'birthday',
      民族: 'nation',
      身份证号: 'idCard',
      手机号: 'phone',
      邮箱: 'email',
      班级: 'class',
      专业: 'major',
      学院: 'department',
      年级: 'grade',
      学籍状态: 'status',
      辅导员: 'counselorName',
      生源地: 'hometown',
      宿舍楼: 'dormBuilding',
      宿舍号: 'dormRoom',
      政治面貌: 'politicalStatus',
      学业成绩: 'academicScore',
      学分: 'credits',
      班级排名: 'classRank',
      student_no: 'studentNo',
      gender: 'gender',
      email: 'email',
      dorm: 'dormRoom'
    }
    for (const [header, field] of Object.entries(cases)) {
      expect(matchColumn(header), `表头「${header}」应映射到 ${field}`).toBe(field)
    }
  })

  it('回归：家长/紧急联系人列不能被更短的"电话""姓名"抢走', () => {
    // 这些正是 generateTemplate(true) 生成的表头
    expect(matchColumn('家长电话')).toBe('parentPhone')
    expect(matchColumn('家长姓名')).toBe('parentName')
    expect(matchColumn('紧急联系电话')).toBe('emergencyPhone')
    expect(matchColumn('紧急联系人')).toBe('emergencyContact')
    expect(matchColumn('家长手机号')).toBe('parentPhone')
    // 没有"家长"前缀的，仍然归学生本人
    expect(matchColumn('电话')).toBe('phone')
    expect(matchColumn('联系电话')).toBe('phone')
    expect(matchColumn('姓名')).toBe('name')
  })

  it('括号里的补充说明不影响匹配', () => {
    expect(matchColumn('学生姓名（必填）')).toBe('name')
    expect(matchColumn('手机号(必填)')).toBe('phone')
    expect(matchColumn('学籍状态【必填】')).toBe('status')
  })

  it('认不出来的列名返回 null，而不是硬塞给某个字段', () => {
    for (const h of ['爱好', '特长', '照片', '身高', '', '   ', 'idontknow']) {
      expect(matchColumn(h), `「${h}」不该被匹配`).toBe(null)
    }
  })

  it('备注列不再被丢弃（exportStudentsCsv 一定会导出它）', () => {
    expect(matchColumn('备注')).toBe('notes')
    expect(matchColumn('备注说明')).toBe('notes')
    expect(matchColumn('notes')).toBe('notes')
  })

  it('户籍列归户口所在地，不抢生源地', () => {
    expect(matchColumn('户口所在地')).toBe('hukouLocation')
    expect(matchColumn('户籍所在地')).toBe('hukouLocation')
    expect(matchColumn('户口性质')).toBe('hukouType')
    expect(matchColumn('户籍性质')).toBe('hukouType')
    // 「户籍」以前挂在 hometown 上，现在归 hukouLocation —— 同一个词挂两个字段
    // 会让按长度打平的规则变得不确定
    expect(matchColumn('户籍')).toBe('hukouLocation')
    expect(matchColumn('生源地')).toBe('hometown')
    expect(matchColumn('籍贯')).toBe('hometown')
  })

  it('空值/非字符串不炸', () => {
    expect(() => matchColumn('')).not.toThrow()
  })
})

describe('CSV 解析', () => {
  it('把表头映射成字段，未知列忽略', () => {
    const rows = parseCsv('学号,姓名,爱好\n2024001,张三,篮球')
    expect(rows).toEqual([{ studentNo: '2024001', name: '张三' }])
  })

  it('引号内的逗号不当分隔符', () => {
    const rows = parseCsv('姓名,家庭住址\n张三,"河北省石家庄市,裕华区"')
    expect(rows[0].homeAddr).toBe('河北省石家庄市,裕华区')
  })

  it('双引号转义成一个字面引号', () => {
    const rows = parseCsv('姓名,备注\n张三,"他说""你好"""')
    expect(rows[0]).toEqual({ name: '张三', notes: '他说"你好"' })
  })

  it('只有一个表头、或空文本，返回空数组', () => {
    expect(parseCsv('学号,姓名')).toEqual([])
    expect(parseCsv('')).toEqual([])
    expect(parseCsv('\n\n  \n')).toEqual([])
  })

  it('忽略空行', () => {
    const rows = parseCsv('学号,姓名\n2024001,张三\n\n2024002,李四\n')
    expect(rows).toHaveLength(2)
    expect(rows[1]).toEqual({ studentNo: '2024002', name: '李四' })
  })

  it('CRLF 换行也能解析', () => {
    const rows = parseCsv('学号,姓名\r\n2024001,张三\r\n')
    expect(rows).toEqual([{ studentNo: '2024001', name: '张三' }])
  })

  it('回归：引号里的换行不能被切成两行', () => {
    const csv = '姓名,家庭住址\n张三,"河北省\n石家庄市"'
    const rows = parseCsv(csv)
    // 以前 split(/\r?\n/) 会把它裂成两行：第一行 homeAddr 只到"河北省，
    // 第二行 逗号前是空、后面成了姓名
    expect(rows).toHaveLength(1)
    expect(rows[0].name).toBe('张三')
    expect(rows[0].homeAddr).toBe('河北省\n石家庄市')
  })
})

describe('导出 → 导入 往返', () => {
  it('普通字段原样回来', () => {
    const students = [{
      studentNo: '2024001',
      name: '张三',
      gender: '男',
      class: '计算机1班',
      major: '计算机科学与技术',
      department: '信息学院',
      phone: '13800138000',
      email: 'z@example.com',
      status: '在读',
      hometown: '河北石家庄',
      hukouLocation: '河北省石家庄市长安区',
      hukouType: '居民户口',
      dormRoom: '3-412',
      notes: '无'
    }]
    const back = parseCsv(exportStudentsCsv(students))
    expect(back).toEqual(students)
  })

  it('含逗号和引号的字段往返后不丢', () => {
    const students = [{ name: '张三', homeAddr: '河北省,石家庄市"裕华区"' }]
    const back = parseCsv(exportStudentsCsv(students, true))
    expect(back[0].homeAddr).toBe('河北省,石家庄市"裕华区"')
  })

  it('回归：备注里有换行时，往返后仍然是同一条记录', () => {
    const students = [{ name: '张三', notes: '第一行\n第二行' }]
    const back = parseCsv(exportStudentsCsv(students))
    expect(back).toHaveLength(1)
    expect(back[0].notes).toBe('第一行\n第二行')
  })

  it('回归：含敏感字段导出后，敏感列各归各位', () => {
    const students = [{
      name: '张三',
      phone: '13800138000',
      idCard: '130102200001010011',
      homeAddr: '河北省石家庄市',
      parentName: '张建国',
      parentPhone: '13900139000',
      emergencyContact: '李梅',
      emergencyPhone: '13700137000'
    }]
    const back = parseCsv(exportStudentsCsv(students, true))
    expect(back[0]).toMatchObject({
      name: '张三',
      // 这一条是重点：以前"家长姓名"会映射成 name，把学生姓名覆盖掉
      phone: '13800138000',
      idCard: '130102200001010011',
      homeAddr: '河北省石家庄市',
      parentName: '张建国',
      parentPhone: '13900139000',
      emergencyContact: '李梅',
      emergencyPhone: '13700137000'
    })
  })
})

describe('模板 → 导入 往返', () => {
  it('生成的模板能被自己解析，且敏感列映射正确', () => {
    const csv = generateTemplate(true)
    const rows = parseCsv(csv)
    expect(rows).toHaveLength(1)
    const row = rows[0]
    expect(row.studentNo).toBe('2024001')
    expect(row.name).toBe('张三')
    expect(row.idCard).toBe('130102200001010011')
    expect(row.parentPhone).toBe('13900139000')
    // 敏感列不能串到学生本人字段上
    expect(row.phone).toBe('13800138000')
  })

  it('不带敏感字段时就不该出现这几列', () => {
    const rows = parseCsv(generateTemplate(false))
    expect(rows[0].idCard).toBeUndefined()
    expect(rows[0].parentPhone).toBeUndefined()
    expect(generateTemplate(false)).not.toContain('敏感')
  })

  it('带 BOM，Excel 打开不乱码', () => {
    expect(generateTemplate().startsWith('﻿')).toBe(true)
    expect(exportStudentsCsv([]).startsWith('﻿')).toBe(true)
  })
})

describe('importFromFile', () => {
  const fakeFile = (name, text) => ({ name, text: async () => text })

  it('.csv 走 CSV 解析', async () => {
    const rows = await importFromFile(fakeFile('名单.csv', '学号,姓名\n2024001,张三'))
    expect(rows).toEqual([{ studentNo: '2024001', name: '张三' }])
  })

  it('.json 是数组就用数组', async () => {
    const rows = await importFromFile(fakeFile('a.json', '[{"name":"张三"}]'))
    expect(rows).toEqual([{ name: '张三' }])
  })

  it('.json 是 {students:[...]} 或 {data:[...]} 也认', async () => {
    expect(await importFromFile(fakeFile('a.json', '{"students":[{"name":"张三"}]}')))
      .toEqual([{ name: '张三' }])
    expect(await importFromFile(fakeFile('a.json', '{"data":[{"name":"李四"}]}')))
      .toEqual([{ name: '李四' }])
  })

  it('.json 是别的形状时返回空数组，而不是抛错', async () => {
    expect(await importFromFile(fakeFile('a.json', '{"foo":1}'))).toEqual([])
  })

  it('回归：损坏的 JSON 要说人话，不能把 V8 的英文原文弹给用户', async () => {
    // 用户选中一个损坏的文件（或一个不是本应用导出的 .json）时，
    // 以前抛出去的是 `SyntaxError: Unexpected token '}', ...` —— 英文、还带一段
    // 原文片段，而导入对话框是 `ElMessage.error(err.message)` 直接显示的，
    // 于是界面上就出现一句英文技术报错。
    await expect(importFromFile(fakeFile('bad.json', '{ "students": [ , ] }')))
      .rejects.toThrow(/不是合法的 JSON/)
  })

  it('不支持的扩展名给出中文提示', async () => {
    await expect(importFromFile(fakeFile('a.txt', 'x'))).rejects.toThrow(/不支持的文件格式/)
  })

  it('扩展名大小写不敏感', async () => {
    const rows = await importFromFile(fakeFile('名单.CSV', '学号,姓名\n2024001,张三'))
    expect(rows).toHaveLength(1)
  })

  // 真实 File 对象有 arrayBuffer()，走字节嗅探；测试替身没有则退回 text()
  it('.csv 用字节嗅探：UTF-8 BOM 正常解', async () => {
    const buf = new TextEncoder().encode('﻿学号,姓名\n2024001,张三').buffer
    const rows = await importFromFile({ name: 'a.csv', arrayBuffer: async () => buf })
    expect(rows).toEqual([{ studentNo: '2024001', name: '张三' }])
  })

  it('回归：GBK 编码的中文 CSV 不再整列读空', async () => {
    // 「学号,姓名\n2024001,张三」的 GB2312/GBK 字节
    const gbk = new Uint8Array([
      0xD1, 0xA7, 0xBA, 0xC5, 0x2C, 0xD0, 0xD5, 0xC3, 0xFB, 0x0A,
      0x32, 0x30, 0x32, 0x34, 0x30, 0x30, 0x31, 0x2C, 0xD5, 0xC5, 0xC8, 0xFD
    ])
    const rows = await importFromFile({ name: '名单.csv', arrayBuffer: async () => gbk.buffer })
    expect(rows).toEqual([{ studentNo: '2024001', name: '张三' }])
  })
})

describe('文本编码嗅探 decodeBytes', () => {
  it('UTF-8 原样、ASCII 原样', () => {
    expect(decodeBytes(new TextEncoder().encode('学号'))).toBe('学号')
    expect(decodeBytes(new TextEncoder().encode('abc,123'))).toBe('abc,123')
  })

  it('非法 UTF-8 字节序列回退 GB18030，不留替换字符', () => {
    // 0xBA 0xC5 是「号」的 GBK 字节，作为 UTF-8 起始字节非法
    const out = decodeBytes(new Uint8Array([0xBA, 0xC5]))
    expect(out.includes('�')).toBe(false)
    expect(out).toBe('号')
  })
})

describe('Excel 日期单元格', () => {
  const sheetOf = (rows) => {
    const ws = XLSX.utils.aoa_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'S1')
    return ws
  }

  it('回归：日期单元格不再读成序列号（38732 → 2006-01-15）', async () => {
    const ws = XLSX.utils.aoa_to_sheet([
      ['学号', '姓名', '出生日期'],
      ['2024001', '张三', 38732]
    ])
    ws.C2.z = 'yyyy-mm-dd' // 数字 + 日期格式 = Excel 里日期单元格的常见形态
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'S1')
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    const rows = await parseExcel(buf)
    expect(rows[0].birthday).toBe('2006-01-15')
  })

  it('Date 对象单元格也归一成 YYYY-MM-DD', async () => {
    const ws = sheetOf([
      ['学号', '姓名', '出生日期'],
      ['2024001', '张三', new Date(2006, 0, 15)]
    ])
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'S1')
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
    const rows = await parseExcel(buf)
    expect(rows[0].birthday).toBe('2006-01-15')
  })
})
