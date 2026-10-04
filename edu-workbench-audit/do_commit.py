# -*- coding: utf-8 -*-
import subprocess, io, os

os.chdir(r'D:\辅导员工作平台-最新版本\新版')

msg = """P1-P17 三批优化全部完成（AI 产品化 + 体验深化 + 中期方向）

第一批 AI 能力产品化
- P1 数据体检中心独立页面（Health.vue + domain，240 人 18 栏目健康度）
- P2 预警规则管理面板（设置-预警规则，15 条规则开关/阈值/严重度/恢复默认）
- P3 命令面板升级（Ctrl+K：操作命令/页面/学生档案/内容搜索四组）
- P4 HTML 报告页视觉升级（KPI 卡/渐变条形/SVG 折线面积/品牌页头，对标豆包）
- P5 AI 回答口径说明（加权平均分/及格率/GPA 等 6 条口径 chips）
- P6 换视角四形态（排名/分组/趋势/对比）

第二批 体验深化
- P7 表单草稿自动保存（EditorModal 内置草稿 + 防抖落盘）
- P8 桌面通知 + 通知铃铛（预警/体检聚合、未读、跳转、节流重扫）
- P9 各业务页分析面板（DataPanel：成绩/考勤/心理/谈话顶部可折叠 KPI+班级对比）
- P10 表单常用模板（套用/存为模板，谈话弹窗内置）

第三批 中期方向
- P11 批量操作统一框架（BatchBar：多选学生→统一字段→批量提交，接入谈话/家长联系）
- P12 预警趋势追踪（每日快照 + 首页 14 日迷你柱，90 天留存）
- P13 快捷键 + 帮助面板（? / Ctrl+/ 打开 ShortcutHelp；Alt+1..9 导航）
- P14 学生画像标签体系（挂科/补考重修/心理关注/贫困/获奖/班干部/宿舍长/校外住宿/处分/待回访 + 标签筛选）
- P15 导出多样化（JSON / CSV / Excel .xls / 打印 HTML，档案/成绩/谈话）
- P16 照片与主数据分离（独立 wb:photos 桶 + 自动迁移，主库瘦身）
- P17 路由懒加载（动态 import + vendor 拆分，chunkSizeWarningLimit 1200）

验证：59 files / 1224 tests 全过；eslint . 全过；npm run build 成功；浏览器实测通过。"""
msg_path = os.path.join(os.getcwd(), '_commit_msg.txt')
io.open(msg_path, 'w', encoding='utf-8').write(msg)

r = subprocess.run(['git', 'add', '-A'], capture_output=True, text=True, encoding='utf-8')
print('ADD', r.returncode, r.stderr[-200:] if r.stderr else '')
r = subprocess.run(['git', 'commit', '-F', msg_path], capture_output=True, text=True, encoding='utf-8')
print(r.stdout[-800:])
print(r.stderr[-300:] if r.stderr else '')
os.remove(msg_path)
