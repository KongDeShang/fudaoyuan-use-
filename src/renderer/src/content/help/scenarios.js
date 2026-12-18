/**
 * 应用内使用指南：按“什么时候用 → 怎么做 → 做完看到什么 → 出错怎么办”组织。
 *
 * 只放用户看得懂的操作步骤；开发/架构说明留在 docs/。
 * 路由路径必须真实存在（tests/helpCenter.test.js 会校验）。
 */
export const HELP_SCENARIOS = [
  {
    id: 'first-import',
    category: '入门',
    title: '第一次把学生名单导进来',
    when: '新装、新学期、换班之后',
    intro: '先把名单装进来，后面的成绩、考勤、谈话才有“人”可挂。',
    steps: [
      { text: '打开「批量导入中心」', route: '/import-center', routeLabel: '打开' },
      { text: '在学生名单卡片上点「下载模板」，按表头填好学号、姓名、班级等列。' },
      { text: '点「导入」，选择 CSV / Excel；在「对列」里确认每个字段都对上了。' },
      { text: '在预演里看新增/更新/跳过的条数，确认无误后点「确认导入」。' }
    ],
    result: '首页出现班级人数；「学生档案」里可以按班查看每个学生。',
    troubleshooting: [
      { symptom: '提示学号重复', action: '在预演里选择“跳过”或“更新”，不要重复导入同一份名单。' },
      { symptom: '某一列没有导入', action: '回到「对列」把该列指认到正确字段，或先下载模板对齐表头。' }
    ],
    relatedRoutes: [
      { path: '/students', label: '学生档案' },
      { path: '/import-center', label: '批量导入中心' }
    ]
  },
  {
    id: 'daily-talk',
    category: '学生事务',
    title: '记一次谈心谈话并跟进',
    when: '每次谈话后 / 回访前',
    intro: '谈话记录是后面预警、总结、迎检材料的事实来源。',
    steps: [
      { text: '打开「谈心谈话」', route: '/talks', routeLabel: '打开' },
      { text: '点「新增谈话」，选择学生、时间、方式，写下谈话内容和研判。' },
      { text: '需要回访时，到「工作任务」建一条待办，设好提醒日期。', route: '/tasks', routeLabel: '去建待办' },
      { text: '之后在学生档案的「关怀记录」里能看到这次谈话和后续记录。' }
    ],
    result: '谈话有留痕，回访不会漏；学生档案里的动态会同步出现。',
    troubleshooting: [
      { symptom: '学生下拉里找不到人', action: '先到学生档案确认这个学生已建档，且班级没写错。' },
      { symptom: '记错内容', action: '在「操作日志」里找到这次编辑并撤销，或直接再编辑一次。' }
    ],
    relatedRoutes: [
      { path: '/talks', label: '谈心谈话' },
      { path: '/tasks', label: '工作任务' }
    ]
  },
  {
    id: 'backup-migrate',
    category: '数据安全',
    title: '换电脑：先备份，再恢复',
    when: '换机、重装、系统盘将满',
    intro: '数据只在本机；换机前必须先备份，卸载重装不会自动带走。',
    steps: [
      { text: '打开「设置 → 数据与备份」', route: '/settings?tab=data&section=sec-backup', routeLabel: '打开' },
      { text: '点「备份到文件」，选一个你能找到的位置；需要带走时再用「导出加密备份」。' },
      { text: '把备份文件拷到新电脑；新机安装后打开「设置 → 数据与备份」。' },
      { text: '点「从文件恢复」，确认导入报告后写入。' }
    ],
    result: '新电脑上的学生、成绩、考勤、谈话等记录与备份时一致。',
    troubleshooting: [
      { symptom: '恢复时提示口令错误', action: '加密备份的口令丢失后无法恢复；请找到导出时设置的口令。' },
      { symptom: '恢复后发现少了最近的数据', action: '备份是整体替换；恢复前先确认这份备份的时间点。' }
    ],
    relatedRoutes: [
      { path: '/settings?tab=data&section=sec-backup', label: '设置 · 数据' },
      { path: '/import-center', label: '批量导入中心' }
    ]
  },
  {
    id: 'model-download',
    category: 'AI',
    title: '下载并启用本地模型',
    when: '想用复杂分析、自然语言改数据；或不装模型也能用规则问答',
    intro: '模型跑在本机，下载后断网也能用；不装模型时学生查询、统计、预警仍可用。',
    steps: [
      { text: '打开「设置 → AI 与模型」', route: '/settings?tab=ai&section=sec-models', routeLabel: '打开' },
      { text: '在「模型与联网」里点「检测我的电脑」，按推荐选 4B 或 8B。' },
      { text: '点下载，等待校验完成；下载期间可以继续用其他页面。' },
      { text: '回到「AI 助手」提问，模型就绪后复杂问题会走本地模型。' },
      { text: '高配电脑（32GB 内存）可手动选「智能档」：约 17.36GB，能力更强、体感速度接近 8B；它不会自动推荐，按需选择。' },
      { text: '「AI 加速」状态显示是否用上了显卡：已启用（更快）/ 未启用（较慢）；具体参与层数在悬停提示里可查，未启用时换更强档位也不会变快。' }
    ],
    result: '模型状态显示已就绪；复杂分析、自然语言写改可用。',
    troubleshooting: [
      { symptom: '下载很慢或失败', action: '检查磁盘空间与网络；模型约 2.33GB（4B）/ 4.68GB（8B）/ 17.36GB（智能档）。' },
      { symptom: '提示档位不支持', action: '基础版不含 AI；标准版起可用，见「授权与升级」。' },
      { symptom: '智能档下载后选不了', action: '智能档需要 32GB 以上内存；内存不够时选强力档（8B）同样能做复杂分析。' }
    ],
    relatedRoutes: [
      { path: '/settings?tab=ai&section=sec-models', label: '设置 · AI 与模型' },
      { path: '/ai', label: 'AI 助手' }
    ]
  },
  {
    id: 'ai-ask',
    category: 'AI',
    title: '把问题问清楚：AI 提问的四种写法',
    when: '第一次用 AI / 回答不理想',
    intro: '带上对象、范围、时间和指标，规则层才能算得准。',
    steps: [
      { text: '打开「AI 助手」', route: '/ai', routeLabel: '打开' },
      { text: '第一种：带班级或学生，例如「计算机1班这学期成绩怎么样」。' },
      { text: '第二种：带时间范围，例如「这个月缺勤超过 3 次的学生」。' },
      { text: '第三种：一次问一件事；要对比就明确说「对比 A 班和 B 班」。' },
      { text: '第四种：想改数据就说清对象和内容，例如「记一次谈话：张伟，今天 30 分钟」，确认卡出现后再确认。' }
    ],
    result: '回答先给结论，再给依据；数字来自本机数据，写操作必须经你确认。',
    troubleshooting: [
      { symptom: '回答“没太听懂”', action: '补上班级/学生/时间范围，或换一种更具体的问法。' },
      { symptom: '提示模型未就绪', action: '规则问答不需要模型；复杂分析先到设置里下载模型。' },
      { symptom: '数字对不上', action: '点回答里的引用打开对应页面核对；以页面/数据体检为准。' },
      { symptom: '有的问题秒答，有的要等一会儿', action: '秒答的是本机统计；要等的在让本地模型多想几步（深入分析），答案出来前会显示分析中，等它一下。' },
      { symptom: '分析还没完，我又想到一个问题', action: '直接发出去：它会自动排队，上一条分析完就回答它（只保留最新一条）；等不及就点「停止」。' },
      { symptom: '回答下面多了一段“本地模型撰写版”', action: '那是基于同一份数据写的流畅版本，方便直接引用；数字若有出入，一律以上方可编辑内容为准。' }
    ],
    relatedRoutes: [
      { path: '/ai', label: 'AI 助手' },
      { path: '/students', label: '学生档案' }
    ]
  },
  {
    id: 'degrade-contacts',
    category: '数据安全',
    title: '系统故障时怎么降级办公与联系谁',
    when: '程序打不开 / 同步失败 / 需要找人处理',
    intro: '故障期间先保住数据可用：导出 Excel 与花名册档案包线下办公，再联系系统负责人处理。',
    steps: [
      { text: '先导出需要的业务表为 Excel（各页「导出」按钮，导出件自动打码并带班级与辅导员水印）。' },
      { text: '需要整班资料时到「班干部管理 → 学期归档」生成班级花名册档案包（含花名册、照片与记录表）。', route: '/cadre-appointments', routeLabel: '打开' },
      { text: '附件与材料统一按「学号-姓名-材料名称」命名（例：2024001-张三-请假证明.pdf），避免同名覆盖。' },
      { text: '联系信息维护在「系统管理」（系统负责人、班级联系人、故障降级说明），顶部卡片会同步显示。', route: '/system-admin', routeLabel: '打开' }
    ],
    result: '页面顶部能看到当前系统负责人与班级联系人；故障期间用导出件线下办公，恢复后再补录。',
    troubleshooting: [
      { symptom: '联系人一栏显示“未填写”', action: '由辅导员打开「系统管理」填写系统负责人与班级联系人后保存。' },
      { symptom: '导出件没有水印', action: '在「设置 → 班级概览」补全班级名称与辅导员姓名后重新导出。' },
      { symptom: '桌面端无法保存档案包', action: '档案包只能在桌面版导出；网页预览模式仅用于查看界面。' }
    ],
    relatedRoutes: [
      { path: '/help', label: '使用指南' },
      { path: '/settings', label: '设置' }
    ]
  }
]
