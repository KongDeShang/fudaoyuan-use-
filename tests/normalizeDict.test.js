import { describe, it, expect } from 'vitest'
import {
  normalizeNation, normalizeGrade, isStandardNation, isStandardGrade, optionsWith
} from '../src/renderer/src/utils/normalize/dict.js'
import { normalizeStudent } from '../src/renderer/src/utils/normalize/index.js'
import { ETHNICITIES, GRADES } from '../src/renderer/src/utils/constants/dict.js'

/**
 * 年级 / 民族的写法归一。
 *
 * 这一层的价值全在"同一个事实被写成几个不同的值"上：界面上一个字都看不出
 * 差别，按民族/年级统计时才会多出一行。所以用例盯的是**等价类**——
 * `汉`/`汉 族`/`汉族 ` 必须落到同一个字符串，而**认不出来的必须原样留着**
 * （猜错是静默改数据，比不认识严重）。后半句同样重要：把 `穿青人` 猜成
 * `汉族`，用户永远不会知道自己的档案被改了。
 */

describe('normalizeNation：只做无歧义的归一', () => {
  it('「族」后缀可有可无，空白一律去掉（含全角空格）', () => {
    expect(normalizeNation('汉')).toBe('汉族')
    expect(normalizeNation('汉族')).toBe('汉族')
    expect(normalizeNation(' 汉族 ')).toBe('汉族')
    expect(normalizeNation('汉　族')).toBe('汉族')   // 全角空格：中文输入法下很常见
    expect(normalizeNation('维吾尔')).toBe('维吾尔族')
    expect(normalizeNation('维吾尔族')).toBe('维吾尔族')
  })

  it('单字简称跟着「族」后缀规则一起走（去掉族字能在字典里找到，就算它）', () => {
    // 「汉族」去掉族是「汉」、「回族」去掉族是「回」—— 单字名一律这样对上
    expect(normalizeNation('回')).toBe('回族')
    expect(normalizeNation('壮')).toBe('壮族')
    expect(normalizeNation('苗')).toBe('苗族')
    expect(normalizeNation('满')).toBe('满族')
  })

  it('只有一个字对不上的多字简称才靠别名表（维吾尔/蒙古）', () => {
    // 「维吾尔族」去掉族是「维吾尔」，不是「维」；「蒙古族」是「蒙古」，不是「蒙」。
    // 这两张是唯一收进来的别名 —— 其余一律不猜：收错了是静默改数据。
    expect(normalizeNation('维')).toBe('维吾尔族')
    expect(normalizeNation('蒙')).toBe('蒙古族')
    // 去掉族字就能对上的写法，本来就不需要别名表
    expect(normalizeNation('维吾尔')).toBe('维吾尔族')
    expect(normalizeNation('蒙古')).toBe('蒙古族')
  })

  it('字典外的值原样返回 —— 不发明、不猜测', () => {
    expect(normalizeNation('穿青人')).toBe('穿青人')
    expect(normalizeNation('汗族')).toBe('汗族')     // 错别字交给人看，代码不替人改
    expect(normalizeNation('外国人')).toBe('外国人')
  })

  it('空值一律空串（不变成 "undefined" 这种字面量）', () => {
    expect(normalizeNation('')).toBe('')
    expect(normalizeNation('   ')).toBe('')
    expect(normalizeNation(null)).toBe('')
    expect(normalizeNation(undefined)).toBe('')
    expect(normalizeNation(0)).toBe('0')
  })

  it('字典里每一个民族都归一成它自己（不许把标准写法改坏）', () => {
    for (const n of ETHNICITIES) expect(normalizeNation(n)).toBe(n)
  })

  it('幂等：归一过的值再归一还是它自己', () => {
    for (const v of ['汉', '汉族 ', '维', '穿青人', '汗族', '']) {
      expect(normalizeNation(normalizeNation(v))).toBe(normalizeNation(v))
    }
  })
})

describe('normalizeGrade：只补「N级」这一种写法', () => {
  it('裸四位年份补上「级」字 —— 应用自己的写法就是 2024级', () => {
    expect(normalizeGrade('2024')).toBe('2024级')
    expect(normalizeGrade(2024)).toBe('2024级')
    expect(normalizeGrade(' 2024 ')).toBe('2024级')
    expect(normalizeGrade('2024级')).toBe('2024级')
  })

  it('其余写法原样留着（各有各的来历，猜不得）', () => {
    expect(normalizeGrade('2024-2025')).toBe('2024-2025')  // 学年，不是入学年份
    expect(normalizeGrade('2024届')).toBe('2024届')        // 届是毕业年份，与级不是一个概念
    expect(normalizeGrade('20级')).toBe('20级')            // 究竟是 2020 还是 1920？
    expect(normalizeGrade('研一')).toBe('研一')
    expect(normalizeGrade('')).toBe('')
    expect(normalizeGrade(null)).toBe('')
  })

  it('幂等', () => {
    for (const v of ['2024', '2024级', '2024-2025', '']) {
      expect(normalizeGrade(normalizeGrade(v))).toBe(normalizeGrade(v))
    }
  })
})

describe('isStandardNation / isStandardGrade：体检用的尺子', () => {
  it('民族：空值不算不规范，那是「没填」，另有检查负责', () => {
    expect(isStandardNation('')).toBe(true)
    expect(isStandardNation(null)).toBe(true)
    expect(isStandardNation(undefined)).toBe(true)
  })

  it('民族：逐字对上字典 —— 凡是"归一得掉却还留着"的一律算不规范', () => {
    expect(isStandardNation('汉族')).toBe(true)
    expect(isStandardNation('彝族')).toBe(true)
    // 「汉」能归一成「汉族」却还留在库里，说明这条数据绕过了 normalizeStudent
    // （示例数据、手改的 JSON、别处直接 assign）—— 体检就该看得见它。
    // 若这里放行「汉」，「绕过了构造口」这件事就永远不会被发现。
    expect(isStandardNation('汉')).toBe(false)
    expect(isStandardNation('维吾尔')).toBe(false)
    expect(isStandardNation('维')).toBe(false)
    expect(isStandardNation('穿青人')).toBe(false)
    expect(isStandardNation('汗族')).toBe(false)
  })

  it('民族：字典里每一个值都过得去', () => {
    for (const n of ETHNICITIES) expect(isStandardNation(n)).toBe(true)
  })

  it('年级：尺子是「四位年份+级」，不是 GRADES —— 2021级（老生）不算不规范', () => {
    expect(isStandardGrade('2024级')).toBe(true)
    expect(isStandardGrade('2021级')).toBe(true)
    expect(isStandardGrade('2099级')).toBe(true)
    // 拿 GRADES（2022–2026，只管辅导员当下带的这几届）当尺子，这一条会是 false，
    // 于是第四届老生全被报成"年级不规范" —— 假警报比漏报更快让人不再看体检页
    expect(GRADES).not.toContain('2021级')
    expect(isStandardGrade('')).toBe(true)
    expect(isStandardGrade(null)).toBe(true)
  })

  it('年级：漏了「级」、拿学年当年级，都算不规范', () => {
    expect(isStandardGrade('2024')).toBe(false)
    expect(isStandardGrade('2024-2025')).toBe(false)
    expect(isStandardGrade('2024届')).toBe(false)
    expect(isStandardGrade('研一')).toBe(false)
  })

  it('字典里的年级都过得去（GRADES 加了新写法而尺子没跟上，这里会先失败）', () => {
    for (const g of GRADES) expect(isStandardGrade(g)).toBe(true)
  })
})

describe('optionsWith：字典 ∪ 数据里已经出现的值', () => {
  it('字典在前，数据里的补在后面并去重', () => {
    expect(optionsWith(GRADES, ['2021级', '2024级', '']))
      .toEqual([...GRADES, '2021级'])
  })

  it('空值/undefined 不进选项（option 的 value 是空串会让它渲染成一个空行）', () => {
    expect(optionsWith(['A'], [null, undefined, '', '  ', 'B'])).toEqual(['A', 'B'])
  })

  it('不改动传进来的字典（否则调用方的那份常量会被越加越长）', () => {
    const base = ['A']
    optionsWith(base, ['B', 'C'])
    expect(base).toEqual(['A'])
  })

  it('数据为空也能用（新装的库，还没有任何学生）', () => {
    expect(optionsWith(GRADES, [])).toEqual([...GRADES])
    expect(optionsWith(GRADES, undefined)).toEqual([...GRADES])
  })
})

describe('normalizeStudent 接线：三个入口一次覆盖', () => {
  it('读备份 → 民族/年级在构造时就归一', () => {
    const s = normalizeStudent({ name: '张伟', nation: '汉', grade: '2024' })
    expect(s.nation).toBe('汉族')
    expect(s.grade).toBe('2024级')
  })

  it('旧字段名认得出（ethnicity / enrollYear）', () => {
    const s = normalizeStudent({ name: '李四', ethnicity: '维', enrollYear: '2023' })
    expect(s.nation).toBe('维吾尔族')
    expect(s.grade).toBe('2023级')
  })

  it('认不出来的写法原样过构造口（构造口不是改数据的地方）', () => {
    const s = normalizeStudent({ name: '王芳', nation: '穿青人', grade: '2024-2025' })
    expect(s.nation).toBe('穿青人')
    expect(s.grade).toBe('2024-2025')
  })

  it('过一遍构造口以后，体检不会再报这两条（归一与体检口径一致）', () => {
    for (const raw of [{ nation: '汉', grade: '2024' }, { nation: '汉 族', grade: ' 2023 ' }]) {
      const s = normalizeStudent({ name: '甲', ...raw })
      expect(isStandardNation(s.nation)).toBe(true)
      expect(isStandardGrade(s.grade)).toBe(true)
    }
  })
})
