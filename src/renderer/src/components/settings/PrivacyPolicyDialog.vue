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
      <p>业务数据保存在应用专属数据目录（辅导员端与班委端各自独立）；附件文件保存在对应附件目录；完整备份以加密或普通 ZIP 的形式由你选择保存位置。静态数据加密开启后，谈心谈话、心理摸排、记过处分、家庭困难、家长联系五类敏感集合在磁盘上以密文保存。</p>

      <h4 class="pp__h">3. 谁能看到数据</h4>
      <p>只有本机使用者在解锁界面锁 / 数据口令后可以看到；班内协作仅在你自己发起的局域网设备间同步，不经过任何服务器。班委端通过交接包（.ewclass）向辅导员端递交数据，由你手动传递。除你自己导出或主动递交外，任何第三方（包括开发者）都无法读取本机数据。</p>

      <h4 class="pp__h">4. 会联网的场景</h4>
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
      <p>诊断包只在你主动发起时生成，生成前提供内容预览，敏感字段默认脱敏或不进入；你可以在导出前关闭诊断信息。崩溃发生时，崩溃报告（minidump）只保存在本机 Crashpad 目录，不自动上传；下次启动如检测到异常退出，会提示你决定是否导出诊断包。</p>

      <h4 class="pp__h">7. 加密</h4>
      <p>完整备份支持口令加密；班级交接包中的敏感模块默认加密；界面锁与密钥找回遵循本机安全策略。忘记数据口令时无法找回，只能重置加密（会清空受保护集合）或从最近备份恢复。请妥善保管备份口令与找回信息。</p>

      <h4 class="pp__h">8. 数据保留与删除</h4>
      <p>操作日志默认保留 30 天（可在设置中调整），到期自动清理；自动备份保留最近 5 份并按天轮换；删除的记录进入回收站、可在日志中撤销。卸载程序<strong>不会删除</strong>本机数据（重装即可继续使用）；「恢复出厂设置」才会清空全部业务数据，执行前会要求二次确认。</p>

      <h4 class="pp__h">9. 未成年人信息与敏感数据</h4>
      <p>学生数据可能包含未成年人信息以及心理、处分、家庭困难等敏感内容。本产品将它们与你自己的设备同等对待：仅本机保存、字段级脱敏规则随演示/导出生效、不用于任何画像或广告。请遵循所在学校的数据管理规定使用与保管。</p>

      <h4 class="pp__h">10. 联系方式</h4>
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
