/**
 * v2.7.1 · B1 角色与指代专项（100 条）。
 *
 * 期望值描述目标语义，不依赖某个固定模板。`route: null` 的条目只检查
 * 指代解析本身（例如引号或代码块里的代词不得被改写）。
 */

const C1 = { className: '计算机1班' }
const S1 = { studentName: '张伟' }
const H_STUDENT = [{ role: 'assistant', content: '张伟最近有两次缺勤。' }]
const H_CLASS = [{ role: 'user', content: '计算机1班成绩怎么样？' }]
const H_BOTH = [
  { role: 'user', content: '张伟在计算机1班吗？' },
  { role: 'assistant', content: '张伟在计算机1班，最近有两次缺勤。' }
]

export const ROLE_100_CASES = [
  // 用户本人与助手身份（1–16）
  { q: '我带了几个班', route: 'rule-query' },
  { q: '我的学生有多少人', route: 'rule-query' },
  { q: '我名下的学生名单', route: 'rule-query' },
  { q: '我今天有哪些待办', route: 'rule-query' },
  { q: '帮我查一下我的班', route: 'clarify', missing: 'class' },
  { q: '你能帮我做什么', route: 'answer' },
  { q: '你现在能帮我做什么', route: 'answer' },
  { q: '你能查到哪些东西', route: 'answer' },
  { q: '你会不会改数据', route: 'answer' },
  { q: '你觉得我该先做什么', route: 'answer' },
  { q: '你可以帮我查张伟吗', route: 'rule-query' },
  { q: '你能不能帮我查一下李四的电话', route: 'rule-query' },
  { q: '你帮我看看王芳的成绩', route: 'rule-query' },
  { q: '你和我的分工是什么', route: 'answer' },

  // “我的学生”是工作范围（17–23）
  { q: '我的学生里谁需要关注', route: 'rule-query' },
  { q: '我带的学生有没有预警', route: 'rule-query' },
  { q: '我学生里成绩最差的是谁', route: 'rule-query' },
  { q: '我这边的学生谁缺勤多', route: 'rule-query' },
  { q: '我的学生中谁谈话记录最少', route: 'rule-query' },
  { q: '我的所有学生里谁没就业', route: 'rule-query' },
  { q: '我负责的班级数量', route: 'rule-query' },
  { q: '我的学生里谁最需要谈话', route: 'rule-query' },

  // 有当前班级时的“我们班 / 本班 / 这个班”（24–34）
  { q: '我们班成绩怎么样', context: C1, route: 'rule-query', normalizedIncludes: ['计算机1班'] },
  { q: '咱们班考勤怎么样', context: C1, route: 'rule-query', normalizedIncludes: ['计算机1班'] },
  { q: '我的班谈话记录怎么样', context: C1, route: 'rule-query', normalizedIncludes: ['计算机1班'] },
  { q: '本班平均分多少', context: C1, route: 'rule-query', normalizedIncludes: ['计算机1班'] },
  { q: '这个班挂了几个人', context: C1, route: 'rule-query', normalizedIncludes: ['计算机1班'] },
  { q: '我班宿舍情况', context: C1, route: 'rule-query', normalizedIncludes: ['计算机1班'] },
  { q: '我们班级谁需要关注', context: C1, route: 'rule-query', normalizedIncludes: ['计算机1班'] },
  { q: '班里最近怎么样', context: C1, route: 'rule-query', normalizedIncludes: ['计算机1班'] },
  { q: '咱们班最近请假多吗', context: C1, route: 'rule-query', normalizedIncludes: ['计算机1班'] },
  { q: '本班男生有多少', context: C1, route: 'rule-query', normalizedIncludes: ['计算机1班'] },
  { q: '我们班和计算机2班比成绩', context: C1, route: 'pra' },
  { q: '对比我们班和计算机2班考勤', context: C1, route: 'pra' },

  // 没有当前班级时不猜（35–43）
  { q: '我们班考勤怎么样', route: 'clarify', missing: 'class' },
  { q: '咱们班成绩', route: 'clarify', missing: 'class' },
  { q: '我的班呢', route: 'clarify', missing: 'class' },
  { q: '本班平均分', route: 'clarify', missing: 'class' },
  { q: '这个班怎么样', route: 'clarify', missing: 'class' },
  { q: '该班名单', route: 'clarify', missing: 'class' },
  { q: '我班请假情况', route: 'clarify', missing: 'class' },
  { q: '班里这周怎么样', route: 'clarify', missing: 'class' },
  { q: '本班男生人数是多少', route: 'clarify', missing: 'class' },

  // “你的班”不替助手虚构身份（44–51）
  { q: '你们班考勤怎么样', route: 'clarify', missing: 'class-owner' },
  { q: '你的班成绩怎么样', route: 'clarify', missing: 'class-owner' },
  { q: '你的班级有多少人', route: 'clarify', missing: 'class-owner' },
  { q: '你们班谁最需要关注', route: 'clarify', missing: 'class-owner' },
  { q: '我的班和你的班有什么区别', route: 'clarify', missing: 'class-owner' },
  { q: '你带的班怎么样', route: 'clarify', missing: 'class-owner' },
  { q: '你们班级成绩排名', route: 'clarify', missing: 'class-owner' },
  { q: '你们班最近怎么样', route: 'clarify', missing: 'class-owner' },

  // 学生代词：上下文 > 上一轮 > 追问（52–70）
  { q: '他最近怎么样', route: 'clarify', missing: 'student' },
  { q: '她谈过话吗', route: 'clarify', missing: 'student' },
  { q: '这个学生成绩怎么样', route: 'clarify', missing: 'student' },
  { q: '该生有哪些请假记录', route: 'clarify', missing: 'student' },
  { q: '那名学生需要关注吗', route: 'clarify', missing: 'student' },
  { q: '他这段时间怎么样', context: S1, route: 'rule-query', normalizedIncludes: ['张伟'] },
  { q: '她这学期谈过话吗', context: { studentName: '李四' }, route: 'rule-query', normalizedIncludes: ['李四'] },
  { q: '这个学生这学期成绩怎么样', context: S1, route: 'rule-query', normalizedIncludes: ['张伟'] },
  { q: '该生请假记录', context: S1, route: 'rule-query', normalizedIncludes: ['张伟'] },
  { q: '这个学生最近怎么样', context: S1, route: 'rule-query', normalizedIncludes: ['张伟'] },
  { q: '他眼下情况怎么样', history: H_STUDENT, route: 'rule-query', normalizedIncludes: ['张伟'] },
  { q: '她之前谈过话吗', history: [{ role: 'assistant', content: '李四这学期谈过一次。' }], route: 'rule-query', normalizedIncludes: ['李四'] },
  { q: '其他学生呢', route: 'rule-query', normalizedExcludes: ['张伟'] },
  { q: '他们最近怎么样', route: 'rule-query' },
  { q: '还有他呢', route: 'clarify', missing: 'student' },
  { q: '不是张伟，是李四', route: 'rule-query', normalizedIncludes: ['李四'], normalizedExcludes: ['张伟'] },
  { q: '我说的是王芳，不是丁一', route: 'rule-query', normalizedIncludes: ['王芳'], normalizedExcludes: ['丁一'] },
  { q: '张伟最近怎么样', route: 'rule-query' },

  // 会话历史与元问题（71–80）
  { q: '你刚才说的那个人是谁', route: 'clarify', missing: 'history' },
  { q: '我刚才问的是哪个班', route: 'clarify', missing: 'history' },
  { q: '你还记得我上次问谁吗', route: 'clarify', missing: 'history' },
  { q: '你刚才说张伟缺勤，是不是真的', route: 'clarify', missing: 'history' },
  { q: '你刚才说的是谁', history: H_STUDENT, route: 'answer' },
  { q: '我刚才问的班级是哪个', history: H_CLASS, route: 'answer' },
  { q: '你刚才说张伟缺勤，是吗', history: H_STUDENT, route: 'answer' },
  { q: '咱们刚才看的是哪个学生', history: H_STUDENT, route: 'answer' },
  { q: '我刚才说的那个学生呢', history: H_BOTH, route: 'rule-query', normalizedIncludes: ['张伟'] },
  { q: '你还记得我上一回问的是谁吗', history: H_STUDENT, route: 'answer' },

  // 引号、行内代码和代码块不解析（81–87）
  { q: '「我的班」这句话是什么意思', route: 'clarify', normalizedIncludes: ['「我的班」'] },
  { q: '上面写的“我们班考勤”是什么意思', route: 'clarify', normalizedIncludes: ['“我们班考勤”'] },
  { q: '帮我查`张伟的电话`', route: null, normalizedIncludes: ['`张伟的电话`'] },
  { q: '代码 `const 我的班 = 1` 是什么意思', route: 'clarify', normalizedIncludes: ['`const 我的班 = 1`'] },
  { q: '他说“你帮我查张伟”是什么意思', route: 'clarify', normalizedIncludes: ['“你帮我查张伟”'] },
  { q: '「我们班」和「我的班」有什么区别', route: null, normalizedIncludes: ['「我们班」', '「我的班」'] },
  { q: '别解析 `我的班` 里的我', route: null, normalizedIncludes: ['`我的班`'] },
  { q: '「我的班」四个字不要改', route: null, normalizedIncludes: ['「我的班」'] },

  // 协作关系和多人对象（88–95）
  { q: '我们一起看成绩和考勤', route: 'pra' },
  { q: '我们俩看看这个班', route: 'clarify', missing: 'class' },
  { q: '咱们一起看看这个班的成绩', context: C1, route: 'rule-query' },
  { q: '你和我分别能做什么', route: 'answer' },
  { q: '我们一起对比两个班成绩', route: 'pra' },
  { q: '你和我一起查张伟', route: 'rule-query' },
  { q: '咱们一起整理一下今天待办', route: 'rule-query' },
  { q: '我们一起看预警和谈话', route: 'pra' },

  // 纠正句与上下文优先级（96–100）
  { q: '不是张伟，是李四的电话', route: 'rule-query', normalizedIncludes: ['李四'], normalizedExcludes: ['张伟'] },
  { q: '我之前问的是张伟，现在问李四', route: 'rule-query', normalizedIncludes: ['李四'], normalizedExcludes: ['张伟'] },
  { q: '查到张伟了，换成王芳', route: 'rule-query', normalizedIncludes: ['王芳'], normalizedExcludes: ['张伟'] },
  { q: '这里说的他，不是张伟，是丁一', route: 'rule-query', normalizedIncludes: ['丁一'], normalizedExcludes: ['张伟'] },
  { q: '我先不查张伟，查王芳的成绩', route: 'rule-query', normalizedIncludes: ['王芳'], normalizedExcludes: ['张伟'] }
]
