<template>
  <div class="trial-preview">
    <div class="tp-head">
      <div>
        <h2>专业版能力预览</h2>
        <p class="tp-sub">以下为效果演示（静态示意），正式能力在激活专业版后可用。数据均为示例。</p>
      </div>
      <el-button @click="$router.push('/settings')">返回设置</el-button>
    </div>

    <!-- 模型档位对比 -->
    <el-card class="tp-card" shadow="never">
      <template #header>本地模型档位对比</template>
      <div class="tp-grid">
        <div class="tp-model">
          <div class="tp-model__name">0.5B · 随包内置</div>
          <div class="tp-model__tag">基础辅助</div>
          <ul>
            <li>日常查询、润色、总结</li>
            <li>响应最快，离线可用</li>
            <li>适用：轻办公</li>
          </ul>
        </div>
        <div class="tp-model tp-model--mid">
          <div class="tp-model__name">3B · 推荐升级</div>
          <div class="tp-model__tag">思考增强</div>
          <ul>
            <li>可查阅 RAG 数据库回答</li>
            <li>多步推理、写入确认</li>
            <li>适用：日常工作流</li>
          </ul>
        </div>
        <div class="tp-model tp-model--pro">
          <div class="tp-model__name">7B · 高性能</div>
          <div class="tp-model__tag">深度分析</div>
          <ul>
            <li>复杂分析、跨域综合</li>
            <li>自然语言读写数据</li>
            <li>适用：高阶办公</li>
          </ul>
        </div>
      </div>
      <div class="tp-detect">
        <el-button type="primary" plain :loading="detecting" @click="onDetect">检测我的电脑</el-button>
        <span class="tp-detect__hint">自动评估硬件，推荐适合本地部署的模型档位</span>
      </div>
    </el-card>

    <!-- NL 写改演示 -->
    <el-card class="tp-card" shadow="never">
      <template #header>自然语言写改（NL Write）</template>
      <div class="tp-demo">
        <div class="tp-demo__in">
          <div class="tp-demo__label">你对 AI 说：</div>
          <div class="tp-demo__bubble">把机械 24-1 班班长张伟的综测分改为 86.5</div>
        </div>
        <div class="tp-demo__out">
          <div class="tp-demo__label">AI 将：</div>
          <ol>
            <li>定位到学生档案 → 综测成绩 → 对应学期条目</li>
            <li>展示修改前后对比</li>
            <li><b>等你确认后</b>才写入数据（双保险校验）</li>
          </ol>
        </div>
      </div>
    </el-card>

    <!-- RAG 演示 -->
    <el-card class="tp-card" shadow="never">
      <template #header>RAG 知识检索</template>
      <div class="tp-demo">
        <div class="tp-demo__in">
          <div class="tp-demo__label">你对 AI 说：</div>
          <div class="tp-demo__bubble">这学期我们班有几个人触发红色预警？</div>
        </div>
        <div class="tp-demo__out">
          <div class="tp-demo__label">AI 将：</div>
          <div class="tp-demo__bubble tp-demo__bubble--out">
            机械 24-1 班本学期共 <b>2 人</b>触发红色预警（不及格学分 ≥10）：王磊（12 学分）、李雪（10.5 学分）。
            已核对学业预警规则（黄色 5~10 学分 / 红色 ≥10 学分），数据来自学生成绩库。
            <div class="tp-src">信息来源：学业成绩 → 2025-2026 秋季学期</div>
          </div>
        </div>
      </div>
    </el-card>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'

// 2.4：硬件检测接通（与模型中心「本机硬件」卡共用同一份采集）
const detecting = ref(false)
async function onDetect() {
  if (!window.electronAPI || !window.electronAPI.hardware) {
    ElMessage.info('浏览器预览读不到本机硬件；在桌面端运行即可一键检测并推荐档位。')
    return
  }
  detecting.value = true
  try {
    const { hw, recommendation } = await window.electronAPI.hardware.scan()
    const r = recommendation
    const gpuText = hw.gpuAccel
      ? (hw.gpus || []).join(' / ')
      : '未检测到独立 GPU（默认 CPU 推理）'
    await ElMessageBox.alert(
      '<div style="font-size:13px;line-height:1.9">' +
        '<p style="margin:0">CPU：' + hw.cpuModel + '（' + hw.cores + ' 线程）</p>' +
        '<p style="margin:0">内存：' + hw.totalMemGB + 'GB ｜ 磁盘可用：' + Math.round(hw.freeDiskGB) + 'GB</p>' +
        '<p style="margin:0">显卡：' + gpuText + '</p>' +
        '<p style="margin:6px 0 0;padding-top:8px;border-top:1px dashed #e4e3dd">' +
          '<b style="color:#B8820F">推荐档位：' + (r.tierId === 'strong' ? '强力档 Qwen2.5-7B' : r.tierId === 'plus' ? '增强档 Qwen2.5-3B' : '轻量档 Qwen2.5-0.5B') + '</b>' +
        '</p>' +
        '<p style="margin:4px 0 0;color:#6b7280">依据：' + r.reasons.join(' · ') + '</p>' +
        '<p style="margin:6px 0 0;color:#6b7280">可在「模型中心」一键下载/切换到推荐档位。</p>' +
      '</div>',
      '硬件检测结果',
      { dangerouslyUseHTMLString: true, confirmButtonText: '知道了', customStyle: { maxWidth: '520px' } }
    )
  } catch (e) {
    ElMessage.warning('硬件检测失败：' + (e && e.message ? e.message : e))
  } finally {
    detecting.value = false
  }
}
</script>

<style scoped>
.trial-preview { max-width: 920px; margin: 0 auto; padding: 16px 20px 40px; }
.tp-head { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 16px; }
.tp-head h2 { margin: 0 0 4px; }
.tp-sub { margin: 0; color: var(--text-3, #777); font-size: 13px; }
.tp-card { margin-bottom: 16px; }
.tp-grid { display: flex; gap: 12px; flex-wrap: wrap; }
.tp-model { flex: 1 1 180px; min-width: 0; padding: 14px; border: 1px solid var(--line, #e5e7eb); border-radius: 10px; }
.tp-model--mid { border-color: var(--accent); }
.tp-model--pro { background: linear-gradient(135deg, rgba(51,51,51,.04), rgba(51,51,51,.08)); }
.tp-model__name { font-weight: 600; font-size: 14px; }
.tp-model__tag { display: inline-block; margin: 6px 0; padding: 2px 8px; font-size: 11px; border-radius: 999px; background: var(--accent-soft, rgba(51,51,51,.08)); color: var(--accent); }
.tp-model ul { margin: 8px 0 0; padding-left: 16px; font-size: 12px; color: var(--text-2, #444); line-height: 1.8; }
.tp-detect { margin-top: 14px; display: flex; align-items: center; gap: 10px; }
.tp-detect__hint { font-size: 12px; color: var(--text-3, #777); }
.tp-demo { display: flex; flex-direction: column; gap: 12px; }
.tp-demo__label { font-size: 12px; color: var(--text-3, #777); margin-bottom: 4px; }
.tp-demo__bubble { display: inline-block; padding: 10px 14px; border-radius: 10px; background: var(--card-2, #f5f5f5); font-size: 13px; line-height: 1.7; }
.tp-demo__bubble--out { background: var(--accent-soft, rgba(51,51,51,.06)); }
.tp-demo ol { margin: 0; padding-left: 20px; font-size: 13px; color: var(--text-2, #444); line-height: 2; }
.tp-src { margin-top: 8px; font-size: 11px; color: var(--text-3, #777); }
</style>
