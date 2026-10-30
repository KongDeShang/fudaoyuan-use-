/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */
// @ts-check

// 设置页的栏与搜索落点只在这一份清单里维护。
// 页面模板、搜索、深链和测试都从这里取，避免出现第二份手写清单。

export const SETTINGS_TABS = [
  { key: 'profile', label: '资料', icon: 'User' },
  { key: 'data', label: '安全与数据', icon: 'Lock' },
  { key: 'ai', label: 'AI', icon: 'Cpu' },
  { key: 'support', label: '关于', icon: 'QuestionFilled' }
]

export const SETTINGS_TAB_KEYS = SETTINGS_TABS.map(t => t.key)

// 旧栏目名 → 新栏目键的别名（`/settings?tab=models` 这类深链与老收藏照常可达）。
/** @type {Record<string, string>} */
const LEGACY_TAB_ALIAS = {
  common: 'profile',
  class: 'profile',
  display: 'profile',
  models: 'ai',
  net: 'ai',
  security: 'data',
  reset: 'support',
  about: 'support',
  sys: 'support',
  tier: 'support'
}

/**
 * 把任意 tab 值归一成合法栏目键；认不出来一律回第一栏「资料」，不留空白页。
 * @param {any} raw
 * @returns {string}
 */
export function normalizeSettingsTab(raw) {
  const t = LEGACY_TAB_ALIAS[String(raw)] || String(raw)
  return SETTINGS_TAB_KEYS.includes(t) ? t : 'profile'
}

export const SETTINGS_SECTIONS = [
  { key: 'sec-profile', tab: 'profile', title: '基本信息', kw: '姓名 学校 学院 性别 年级 班级 身份' },
  { key: 'sec-class', tab: 'profile', title: '班级概览', kw: '班级 班级档案 名单 学生 人数' },
  { key: 'sec-semester', tab: 'profile', title: '学期与摸排', kw: '学期 摸排 心理 开学 日期 时间 周次' },
  { key: 'sec-lock', tab: 'data', title: '界面锁', kw: '界面锁 锁屏 PIN 密码 找回码 安全 启动密码 上锁' },
  { key: 'sec-net', tab: 'data', title: '连接外部网络', kw: '网络 联网 外部网络 连接 开关 采集' },
  { key: 'sec-models', tab: 'ai', title: '本地模型', kw: '模型 本地模型 AI 下载 连接' },
  { key: 'sec-backup', tab: 'data', title: '备份与恢复', kw: '备份 换机 导出 导入 恢复 存档' },
  { key: 'sec-encryption', tab: 'data', title: '数据加密', kw: '加密 数据加密 口令 静态加密 隐私 敏感' },
  { key: 'sec-import', tab: 'data', title: '批量导入', kw: '批量导入 Excel CSV 学生名单 成绩 课表', action: '/import-center' },
  { key: 'sec-storage', tab: 'data', title: '数据存储位置', kw: '存储 空间 清理 缓存 临时文件 诊断 清空缓存 数据 体积' },
  { key: 'sec-health', tab: 'data', title: '数据健康', kw: '数据体检 重复 学生 缺失 质量' },
  { key: 'sec-license', tab: 'support', title: '授权与升级', kw: '授权 档位 升级 会员 密钥 激活 挡位' },
  { key: 'sec-support', tab: 'support', title: '反馈', kw: '帮助 反馈 诊断 环境 错误 微信 邮箱 开发者' },
  { key: 'sec-update', tab: 'support', title: '软件更新', kw: '关于 版本 更新 检查更新' },
  { key: 'sec-details', tab: 'support', title: '关于本程序', kw: '版本 开发者 版权 信息 详细信息 隐私政策 运行方式' },
  { key: 'sec-reset', tab: 'support', title: '恢复出厂设置', kw: '重置 清空 删除 全部数据 恢复初始 卸载 卸载程序' },
  { key: 'action-check-update', tab: 'support', title: '检查软件更新', kw: '检查更新 新版本 升级', actionName: 'check-update' },
  { key: 'action-install-update', tab: 'support', title: '下载或安装更新', kw: '下载更新 安装更新 重启安装', actionName: 'update-primary' },
  { key: 'action-backup', tab: 'data', title: '完整备份', kw: '备份 导出 换机 存档', actionName: 'backup-export' },
  { key: 'action-restore', tab: 'data', title: '从完整备份恢复', kw: '恢复 导入 备份文件', actionName: 'backup-import' },
  { key: 'action-open-data-dir', tab: 'data', title: '打开数据目录', kw: '打开文件夹 数据目录 存储位置', actionName: 'open-data-dir' },
  { key: 'action-storage-details', tab: 'data', title: '查看数据明细', kw: '清空缓存 清理缓存 存储明细 临时文件 诊断', actionName: 'open-storage' },
  { key: 'action-open-lock', tab: 'security', title: '管理界面锁 / 修改 PIN', kw: '修改 PIN 关闭界面锁 找回码 安全', actionName: 'open-lock' },
  { key: 'action-open-feedback', tab: 'support', title: '打开反馈', kw: '反馈 建议 问题 诊断 联系开发者', actionName: 'open-feedback' },
  { key: 'action-add-class', tab: 'profile', title: '添加班级', kw: '添加班级 新建班级 班级名单', actionName: 'add-class' },
  { key: 'action-recent-log', tab: 'profile', title: '查看设置修改记录', kw: '最近修改 操作日志 设置历史', actionName: 'recent-log' },
  { key: 'action-restore-security', tab: 'data', title: '恢复安全设置默认', kw: '恢复本节默认 恢复默认 界面锁 锁定时机', actionName: 'restore-security' },
  { key: 'action-restore-ai', tab: 'ai', title: '恢复 AI 设置默认', kw: '恢复本节默认 恢复默认 AI 深度思考 自然表达', actionName: 'restore-ai' }
]
