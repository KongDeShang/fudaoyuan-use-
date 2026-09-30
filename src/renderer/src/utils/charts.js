/**
 * 内联 SVG 图表工具
 * 参考辅导员平台 charts.js
 * 轻量级图表，不依赖 ECharts
 */

/**
 * 生成水平条形图 HTML
 * @param {Object[]} data - [{ label, value, color? }]
 * @param {Object} options
 * @param {number} options.max - 最大值
 * @param {number} options.height - 条高度
 * @returns {string} HTML 字符串
 */
export function horizontalBar(data, options = {}) {
  const { max, height = 28 } = options
  const maxVal = max || Math.max(...data.map(d => d.value), 1)

  return `<div style="display:flex;flex-direction:column;gap:6px">
    ${data.map(d => {
      const pct = Math.round((d.value / maxVal) * 100)
      const color = d.color || 'var(--accent)'
      return `<div style="display:flex;align-items:center;gap:8px">
        <span style="min-width:60px;font-size:13px;color:var(--text-2);text-align:right">${d.label}</span>
        <div style="flex:1;height:${height}px;background:var(--card-2);border-radius:4px;overflow:hidden">
          <div style="width:${pct}%;height:100%;background:${color};border-radius:4px;transition:width 0.3s"></div>
        </div>
        <span style="min-width:40px;font-size:13px;font-weight:600;color:var(--text-1)">${d.value}</span>
      </div>`
    }).join('')}
  </div>`
}

/**
 * 生成环形进度 SVG
 * @param {number} percent - 百分比 0-100
 * @param {Object} options
 * @param {number} options.size - SVG 尺寸
 * @param {number} options.stroke - 线宽
 * @param {string} options.color - 颜色
 * @returns {string} SVG 字符串
 */
export function ringProgress(percent, options = {}) {
  const { size = 80, stroke = 6, color = 'var(--accent)' } = options
  const r = (size - stroke) / 2
  const c = size / 2
  const circumference = 2 * Math.PI * r
  const offset = circumference * (1 - Math.min(percent, 100) / 100)

  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="var(--line)" stroke-width="${stroke}" />
    <circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}"
      stroke-dasharray="${circumference}" stroke-dashoffset="${offset}"
      stroke-linecap="round" transform="rotate(-90 ${c} ${c})"
      style="transition:stroke-dashoffset 0.6s ease" />
    <text x="${c}" y="${c}" text-anchor="middle" dominant-baseline="central"
      font-size="${size * 0.22}" font-weight="700" fill="var(--text-1)">${Math.round(percent)}%</text>
  </svg>`
}