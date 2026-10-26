<!-- 隐私政策弹窗：本地应用，政策文本与「关于」页入口一致，不引入远程内容 -->
<template>
  <el-dialog
    :model-value="modelValue"
    title="隐私政策"
    width="min(640px, 94vw)"
    append-to-body
    class="privacy-policy-dialog"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div class="pp">
      <p class="pp__lead">更新日期：2026-10-26 · 适用产品：辅导员工作平台 / 班干部工作平台</p>

      <h4 class="pp__h">1. 本地优先</h4>
      <p>本产品是本地优先的桌面应用。学生档案、业务记录、材料附件、备份等数据默认保存在你自己的电脑（应用数据目录）中，不上传到任何服务器。</p>

      <h4 class="pp__h">2. 数据存储位置</h4>
      <p>业务数据保存在应用专属数据目录（辅导员端与班委端各自独立）；附件文件保存在对应附件目录；完整备份以加密或普通 ZIP 的形式由你选择保存位置。</p>

      <h4 class="pp__h">3. 会联网的场景</h4>
      <p>仅在以下你主动或已启用的能力中出现网络请求：</p>
      <ul>
        <li>检查与下载软件更新（读取公开的更新信息并下载安装包）；</li>
        <li>按你的设置下载本地 AI 模型，或在启用时访问你配置的模型服务；</li>
        <li>按你的设置自动抓取政策通知等信息；</li>
        <li>你主动发起的反馈与诊断导出（导出前会先显示将携带哪些信息）。</li>
      </ul>
      <p>未启用的联网能力不会上传任何数据；核心工作流程完全离线可用。</p>

      <h4 class="pp__h">4. 我们不做什么</h4>
      <p>不收集使用统计与遥测；不向第三方出售或共享你的学生数据；不把学生数据用于广告。</p>

      <h4 class="pp__h">5. 激活与授权</h4>
      <p>激活码在本机离线校验（RSA 签名），不需要上传数据；授权信息仅用于判断功能档位与试用状态。</p>

      <h4 class="pp__h">6. 诊断与反馈</h4>
      <p>诊断包只在你主动发起时生成，生成前提供内容预览，敏感字段默认脱敏或不进入；你可以在导出前关闭诊断信息。</p>

      <h4 class="pp__h">7. 加密</h4>
      <p>完整备份支持口令加密；班级交接包中的敏感模块默认加密；界面锁与密钥找回遵循本机安全策略。请妥善保管备份口令与找回信息。</p>

      <h4 class="pp__h">8. 删除与退出</h4>
      <p>你随时可以在设置中恢复出厂设置清空本机数据；退出班级/卸载前会提示备份。删除操作不会把本机数据发送到任何服务器。</p>

      <h4 class="pp__h">9. 联系方式</h4>
      <p>对本政策有疑问，可通过应用内「反馈」入口联系开发者。</p>
    </div>
    <template #footer>
      <el-button type="primary" @click="$emit('update:modelValue', false)">我知道了</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
defineProps({ modelValue: { type: Boolean, default: false } })
defineEmits(['update:modelValue'])
</script>

<style scoped>
.pp { font-size: 13px; line-height: 1.7; color: var(--text-2); }
.pp__lead { color: var(--text-3); margin: 0 0 12px; }
.pp__h { font-size: 14px; color: var(--text-1); margin: 14px 0 6px; }
.pp p { margin: 4px 0; }
.pp ul { margin: 4px 0 8px; padding-left: 18px; }
.pp li { margin: 2px 0; }
</style>
