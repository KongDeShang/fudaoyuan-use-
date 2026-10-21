/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check —— 这个文件参与 `npm run typecheck`（见 tsconfig.json 的说明）


/**
 * 拼音匹配工具
 * 参考辅导员平台 pinyin.js
 * 简易实现：基于声母映射的拼音首字母匹配
 */

// 常见姓氏拼音
const SURNAME_MAP = {
  '赵': 'zhao', '钱': 'qian', '孙': 'sun', '李': 'li', '周': 'zhou', '吴': 'wu',
  '郑': 'zheng', '王': 'wang', '冯': 'feng', '陈': 'chen', '褚': 'chu', '卫': 'wei',
  '蒋': 'jiang', '沈': 'shen', '韩': 'han', '杨': 'yang', '朱': 'zhu', '秦': 'qin',
  '尤': 'you', '许': 'xu', '何': 'he', '吕': 'lv', '施': 'shi', '张': 'zhang',
  '孔': 'kong', '曹': 'cao', '严': 'yan', '华': 'hua', '金': 'jin', '魏': 'wei',
  '陶': 'tao', '姜': 'jiang', '戚': 'qi', '谢': 'xie', '邹': 'zou', '喻': 'yu',
  '柏': 'bo', '水': 'shui', '窦': 'dou', '章': 'zhang', '云': 'yun', '苏': 'su',
  '潘': 'pan', '葛': 'ge', '奚': 'xi', '范': 'fan', '彭': 'peng', '郎': 'lang',
  '鲁': 'lu', '韦': 'wei', '昌': 'chang', '马': 'ma', '苗': 'miao', '方': 'fang',
  '俞': 'yu', '任': 'ren', '袁': 'yuan', '柳': 'liu', '邓': 'deng', '鲍': 'bao',
  '史': 'shi', '唐': 'tang', '费': 'fei', '廉': 'lian', '岑': 'cen', '薛': 'xue',
  '雷': 'lei', '贺': 'he', '倪': 'ni', '汤': 'tang', '滕': 'teng', '殷': 'yin',
  '罗': 'luo', '毕': 'bi', '郝': 'hao', '邬': 'wu', '安': 'an', '常': 'chang',
  '乐': 'le', '于': 'yu', '时': 'shi', '傅': 'fu', '皮': 'pi', '卞': 'bian',
  '齐': 'qi', '康': 'kang', '伍': 'wu', '余': 'yu', '元': 'yuan', '卜': 'bu',
  '顾': 'gu', '孟': 'meng', '平': 'ping', '黄': 'huang', '和': 'he', '穆': 'mu',
  '萧': 'xiao', '尹': 'yin', '姚': 'yao', '邵': 'shao', '湛': 'zhan', '汪': 'wang',
  '祁': 'qi', '毛': 'mao', '禹': 'yu', '狄': 'di', '米': 'mi', '贝': 'bei',
  '明': 'ming', '臧': 'zang', '计': 'ji', '伏': 'fu', '成': 'cheng', '戴': 'dai',
  '谈': 'tan', '宋': 'song', '茅': 'mao', '庞': 'pang', '熊': 'xiong', '纪': 'ji',
  '舒': 'shu', '屈': 'qu', '项': 'xiang', '祝': 'zhu', '董': 'dong', '梁': 'liang',
  '杜': 'du', '阮': 'ruan', '蓝': 'lan', '闵': 'min', '席': 'xi', '季': 'ji',
  '麻': 'ma', '强': 'qiang', '贾': 'jia', '路': 'lu', '娄': 'lou', '危': 'wei',
  '江': 'jiang', '童': 'tong', '颜': 'yan', '郭': 'guo', '梅': 'mei', '盛': 'sheng',
  '林': 'lin', '刁': 'diao', '钟': 'zhong', '徐': 'xu', '邱': 'qiu', '骆': 'luo',
  '高': 'gao', '夏': 'xia', '蔡': 'cai', '田': 'tian', '樊': 'fan', '胡': 'hu',
  '凌': 'ling', '霍': 'huo', '虞': 'yu', '万': 'wan', '支': 'zhi', '柯': 'ke',
  '昝': 'zan', '管': 'guan', '卢': 'lu', '莫': 'mo', '经': 'jing', '房': 'fang',
  '裘': 'qiu', '缪': 'miao', '干': 'gan', '解': 'xie', '应': 'ying', '宗': 'zong',
  '丁': 'ding', '宣': 'xuan', '贲': 'ben', '郁': 'yu', '单': 'shan',
  '杭': 'hang', '洪': 'hong', '包': 'bao', '诸': 'zhu', '左': 'zuo', '石': 'shi',
  '崔': 'cui', '吉': 'ji', '钮': 'niu', '龚': 'gong', '程': 'cheng', '嵇': 'ji',
  '邢': 'xing', '滑': 'hua', '裴': 'pei', '陆': 'lu', '荣': 'rong', '翁': 'weng',
  '荀': 'xun', '羊': 'yang', '於': 'yu', '惠': 'hui', '甄': 'zhen', '曲': 'qu',
  '家': 'jia', '封': 'feng', '芮': 'rui', '羿': 'yi', '储': 'chu', '靳': 'jin',
  '汲': 'ji', '邴': 'bing', '糜': 'mi', '松': 'song', '井': 'jing', '段': 'duan',
  '富': 'fu', '巫': 'wu', '乌': 'wu', '焦': 'jiao', '巴': 'ba', '弓': 'gong',
  '牧': 'mu', '隗': 'wei', '山': 'shan', '谷': 'gu', '车': 'che', '侯': 'hou',
  '宓': 'mi', '蓬': 'peng', '全': 'quan', '郗': 'xi', '班': 'ban', '仰': 'yang',
  '秋': 'qiu', '仲': 'zhong', '伊': 'yi', '宫': 'gong', '宁': 'ning', '仇': 'qiu',
  '栾': 'luan', '暴': 'bao', '甘': 'gan', '钭': 'tou', '厉': 'li', '戎': 'rong',
  '祖': 'zu', '武': 'wu', '符': 'fu', '刘': 'liu', '景': 'jing', '詹': 'zhan',
  '束': 'shu', '龙': 'long', '叶': 'ye', '幸': 'xing', '司': 'si', '韶': 'shao',
  '郜': 'gao', '黎': 'li', '蓟': 'ji', '薄': 'bo', '印': 'yin', '宿': 'su',
  '白': 'bai', '怀': 'huai', '蒲': 'pu', '邰': 'tai', '从': 'cong', '鄂': 'e',
  '索': 'suo', '咸': 'xian', '籍': 'ji', '赖': 'lai', '卓': 'zhuo', '蔺': 'lin',
  '屠': 'tu', '蒙': 'meng', '池': 'chi', '乔': 'qiao', '阴': 'yin', '胥': 'xu',
  '能': 'neng', '苍': 'cang', '双': 'shuang', '闻': 'wen', '莘': 'shen', '党': 'dang',
  '翟': 'zhai', '谭': 'tan', '贡': 'gong', '劳': 'lao', '逢': 'pang', '姬': 'ji',
  '申': 'shen', '扶': 'fu', '堵': 'du', '冉': 'ran', '宰': 'zai', '郦': 'li',
  '雍': 'yong', '却': 'que', '璩': 'qu', '桑': 'sang', '桂': 'gui', '濮': 'pu',
  '牛': 'niu', '寿': 'shou', '通': 'tong', '边': 'bian', '扈': 'hu', '燕': 'yan',
  '冀': 'ji', '郏': 'jia', '浦': 'pu', '尚': 'shang', '农': 'nong', '温': 'wen',
  '别': 'bie', '庄': 'zhuang', '晏': 'yan', '柴': 'chai', '瞿': 'qu', '阎': 'yan',
  '充': 'chong', '慕': 'mu', '连': 'lian', '茹': 'ru', '习': 'xi', '宦': 'huan',
  '艾': 'ai', '鱼': 'yu', '容': 'rong', '向': 'xiang', '古': 'gu', '易': 'yi',
  '慎': 'shen', '戈': 'ge', '廖': 'liao', '庾': 'yu', '终': 'zhong', '暨': 'ji',
  '居': 'ju', '衡': 'heng', '步': 'bu', '都': 'du', '耿': 'geng', '满': 'man',
  '弘': 'hong', '匡': 'kuang', '国': 'guo', '文': 'wen', '寇': 'kou', '广': 'guang',
  '禄': 'lu', '阙': 'que', '东': 'dong', '欧': 'ou', '殳': 'shu', '沃': 'wo',
  '利': 'li', '蔚': 'wei', '越': 'yue', '夔': 'kui', '隆': 'long', '师': 'shi',
  '巩': 'gong', '厍': 'she', '聂': 'nie', '晁': 'chao', '勾': 'gou', '敖': 'ao',
  '融': 'rong', '冷': 'leng', '訾': 'zi', '辛': 'xin', '阚': 'kan', '那': 'na',
  '简': 'jian', '饶': 'rao', '空': 'kong', '曾': 'zeng', '母': 'mu', '沙': 'sha',
  '乜': 'nie', '养': 'yang', '鞠': 'ju', '须': 'xu', '丰': 'feng', '巢': 'chao',
  '关': 'guan', '蒯': 'kuai', '相': 'xiang', '查': 'zha', '后': 'hou', '荆': 'jing',
  '红': 'hong', '游': 'you', '竺': 'zhu', '权': 'quan', '逯': 'lu', '盖': 'gai',
  '益': 'yi', '桓': 'huan', '公': 'gong', '晋': 'jin'
}

// 首字母索引 —— 由 SURNAME_MAP 一次构建。
// 此前 getInitial() 每次都遍历整张 SURNAME_MAP（约 400 条）做线性查找，
// 而它位于筛选 computed 内、每条记录每个字符都要调用一次，输入时明显卡顿。
const SURNAME_INITIAL = Object.create(null)
for (const [ch, pinyin] of Object.entries(SURNAME_MAP)) {
  SURNAME_INITIAL[ch] = pinyin[0]
}

/**
 * 获取汉字拼音首字母（简易版）
 *
 * 只认 SURNAME_MAP 里那约 400 个字，其余汉字**不给它编一个声母**。
 * 见下面未收录分支的说明 —— 搜错比搜不到更糟。
 */
/** @param {string} char */
function getInitial(char) {
  if (/[a-zA-Z]/.test(char)) return char.toLowerCase()

  const mapped = SURNAME_INITIAL[char]
  if (mapped) return mapped

  // 未收录的汉字原样返回，不猜声母。
  //
  // 这里以前是 `FALLBACK_INITIALS[(code - 0x4e00) % 26]`：按 Unicode 码位对 26
  // 取模，等于给每个生僻字**随机分配一个字母**。后果是搜 "x" 会命中一个名字里
  // 带生僻字、实际跟 x 毫无关系的学生 —— 而且这个假匹配还是稳定复现的，看起来
  // 特别像真结果。宁可搜不到（用户改用名字直接搜），也不能搜出一个错的人。
  //
  // 原样返回该字后，它只可能通过 pinyinMatch 里那条"直接包含"命中，
  // 拼音首字母这条路上它不贡献任何字母。
  return char.toLowerCase()
}

// 结果缓存：pinyinMatch 会对同一批记录反复求首字母，缓存后每串只算一次。
// 上限 2000 条，超出后整体清空，避免在长会话中无限增长。
const initialsCache = new Map()
const INITIALS_CACHE_MAX = 2000

/**
 * 拼音首字母缩写
 */
/** @param {string} str */
export function toPinyinInitials(str) {
  if (!str) return ''
  const cached = initialsCache.get(str)
  if (cached !== undefined) return cached

  const result = [...str].map(c => getInitial(c)).join('')
  if (initialsCache.size >= INITIALS_CACHE_MAX) initialsCache.clear()
  initialsCache.set(str, result)
  return result
}

/**
 * 拼音模糊匹配
 * @param {string} query - 搜索关键词
 * @param {string} target - 目标字符串（中文姓名等）
 * @returns {boolean}
 */
export function pinyinMatch(query, target) {
  if (!query || !target) return false
  const q = query.toLowerCase()
  const t = target.toLowerCase()

  // 直接包含匹配
  if (t.includes(q)) return true

  // 拼音首字母匹配
  const initials = toPinyinInitials(target)
  if (initials.includes(q)) return true

  // 前缀匹配
  if (initials.startsWith(q)) return true

  return false
}