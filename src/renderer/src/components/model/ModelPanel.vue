/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="model-hub">
    <!-- ============ 顶部状态横幅 ============ -->
    <div class="hero" :class="`hero--${status.state}`">
      <div class="hero__main">
        <div class="hero__title">
          <el-icon :size="20"><Cpu /></el-icon>
          <span>本地模型</span>
          <el-tag :type="statusTagType" effect="dark" size="small">{{ statusLabel }}</el-tag>
        </div>
        <div class="hero__sub">{{ statusDesc }}</div>
        <div class="hero__badges">
          <span><el-icon><Connection /></el-icon> 断网可用</span>
          <span><el-icon><Lock /></el-icon> 数据不出本机</span>
          <span><el-icon><MagicStick /></el-icon> 数字可审计</span>
        </div>
      </div>
      <div class="hero__actions">
        <!-- 这个开关的**现状**（叙述层接线之后核对，2026-10-04）：
             叙述层已经接线（5892f1e），关了它 AI 助手就只展示规则层结论 ——
             这句不再是空话；同时也仍然决定**启动时要不要预加载本地模型**
             （App.vue 的 warmUpLocalModel）。下面那句提示语必须照实说。

             全项目只有这一个润色开关（「AI 助手页头部还有同一个」是当时的写法，
             那一个后来撤了）。开关名沿用「润色」、读写原来那个 localStorage 偏好键，
             老用户的偏好因此不会丢。 -->
        <!-- 两边文字都是画在旁边的，开关本身没有名字 -->
        <el-switch
          v-model="narrationEnabled"
          active-text="自然一点"
          inactive-text="原样"
          inline-prompt
          aria-label="把回答说得更自然一点"
          @change="onToggleNarration"
        />
        <el-button
          v-if="status.state === 'idle' || status.state === 'failed'"
          type="primary"
          size="small"
          :loading="loading"
          @click="loadNow"
        >加载模型</el-button>
      </div>
    </div>

    <!-- ============ 模型档位 ============ -->
    <el-card shadow="never" class="tier-card">
      <template #header>
        <div class="card-header">
          <span><el-icon><Box /></el-icon> 模型档位</span>
          <span class="tier-hint">切换即自动加载；换档会释放旧模型内存</span>
        </div>
      </template>
      <div class="model-pref">
        <div class="model-pref__text">
          <span class="model-pref__title">AI 思考</span>
          <span class="model-pref__desc">复杂问题先让本地模型多想一遍，规则答案仍作底线；只有具备规划能力的模型才会自动启用。</span>
        </div>
        <el-switch v-model="agentFirst" aria-label="复杂问题先让本地模型多想一遍" />
      </div>
      <!-- 主笔（2026-11-03）：数据查询的规则答案上屏后，让模型在后台重写全文并替换。
           8B/智能档默认自动；4B 需显式打开。规则答案永远先出（300ms 保底），模型只是升级。 -->
      <div class="model-pref">
        <div class="model-pref__text">
          <span class="model-pref__title">AI 深度回答</span>
          <span class="model-pref__desc">查询结果先秒出，随后由本地模型（8B/智能档）写一段更完整的回答替换；数字仍以规则结果为准，对不上就不替换。</span>
        </div>
        <el-switch v-model="deepAnswer" aria-label="查询后由本地模型重写回答" />
      </div>
      <!-- 本机硬件概览 + 推荐档位（2.4）：硬件检测结果与「检测我的电脑」同一份采集 -->
      <div v-if="hwScan" class="hw-card">
        <div class="hw-card__head">
          <span class="hw-card__title"><el-icon><Cpu /></el-icon> 这台电脑</span>
          <el-button link size="small" :loading="hwLoading" @click="scanHardware">重新检测</el-button>
        </div>
        <!-- 批次九：**推荐档位那一行留在明面**，五个原始数值折进详情 ——
             推荐结论旁边就是"切换到该档/下载该档"那颗按钮，折起来等于把动作藏了；
             而 CPU 型号、线程数、显卡名这类东西是"想核对时才看"的。
             两者拆开之后，卡面上剩下的正好是"结论 + 能做什么"。 -->
        <div v-if="recommendedTier" class="hw-card__rec">
          <el-tag type="warning" effect="light">推荐 {{ recommendedTier.displayName }}</el-tag>
          <span class="hw-card__why">依据：{{ hwScan.recommendation.reasons.join(' · ') }}</span>
          <el-button
            v-if="recommendedTier.id !== currentTierId"
            size="small"
            type="primary"
            :loading="switching === recommendedTier.id || downloading"
            @click="applyRecommendation"
          >{{ recommendedTier.installed ? '切换到该档' : '下载该档' }}</el-button>
          <span v-else class="hw-card__current"><el-icon><CircleCheck /></el-icon> 已在用推荐档</span>
        </div>
        <div v-else-if="hwUnsupported" class="hw-card__rec hw-card__rec--blocked">
          <el-tag type="info" effect="plain">不支持本地模型</el-tag>
          <span class="hw-card__why">
            本机内存低于 4B 模型的最低要求。规则查询、统计、导入导出和管理功能仍可正常使用，不需要下载模型。
          </span>
        </div>
        <el-collapse class="fold">
          <el-collapse-item name="hw">
            <template #title>
              <span class="fold__title">这台电脑的配置（技术信息）</span>
            </template>
            <div class="hw-card__grid">
              <div class="hw-item"><div class="hw-item__k">CPU</div><div class="hw-item__v" :title="hwScan.hw.cpuModel">{{ hwScan.hw.cpuModel }}</div></div>
              <div class="hw-item"><div class="hw-item__k">线程</div><div class="hw-item__v">{{ hwScan.hw.cores }}</div></div>
              <div class="hw-item"><div class="hw-item__k">内存</div><div class="hw-item__v">{{ hwScan.hw.totalMemGB }}GB</div></div>
              <div class="hw-item"><div class="hw-item__k">磁盘可用</div><div class="hw-item__v">{{ Math.round(hwScan.hw.freeDiskGB) }}GB</div></div>
              <div class="hw-item">
                <div class="hw-item__k">显卡</div>
                <div class="hw-item__v">{{ hwScan.hw.gpuAccel ? (hwScan.hw.gpus || []).join(' / ') : '没有独立显卡（用 CPU 算）' }}</div>
              </div>
            </div>
          </el-collapse-item>
        </el-collapse>
      </div>
      <div v-if="legacyModels.length" class="legacy-cleanup">
        <div class="legacy-cleanup__main">
          <el-icon class="legacy-cleanup__icon"><WarningFilled /></el-icon>
          <div>
            <div class="legacy-cleanup__title">发现旧版模型文件</div>
            <div class="legacy-cleanup__desc">
              v2.8 已不再使用这些文件，当前占用约 {{ formatSize(legacyBytes) }}。它们不会影响 4B / 8B 模型下载；
              如需释放空间，可在这里清理。
            </div>
          </div>
        </div>
        <el-button size="small" plain type="warning" :loading="legacyCleaning" @click="cleanupLegacy">
          清理旧模型
        </el-button>
      </div>
      <div class="tier-grid" :class="{ 'tier-grid--empty': !tiers.length }">
        <!-- 空列表必须说出来原因。什么都不画的话，这一张卡在浏览器预览里就是"标题下面一片白"，
             看起来像功能坏了，而不是像"这里本来就没有东西"。 -->
        <div v-if="!tiers.length" class="tier-empty">
          <el-icon><WarningFilled /></el-icon>
          <span v-if="!engineReachable">
            当前是浏览器预览，读不到模型档位清单；在桌面端运行才会显示。
          </span>
          <span v-else>
            没能读到模型清单（读不到分发引擎返回的数据）。下面的「模型文件放在哪儿」同样不可用。
          </span>
        </div>
        <div
          v-for="t in tiers"
          :key="t.id"
          class="tier-item"
          :class="{ 'tier-item--current': t.id === currentTierId }"
        >
          <div class="tier-top">
            <span class="tier-name">{{ t.displayName }}</span>
            <el-tag v-if="t.id === currentTierId" type="success" effect="dark" size="small">当前档位</el-tag>
            <el-tag v-else-if="t.installed" type="success" size="small">已安装</el-tag>
            <el-tag v-else type="info" size="small">未安装</el-tag>
          </div>
          <div class="tier-desc">{{ t.description }}</div>
          <div class="tier-meta">
            <span class="tm">{{ formatSize(t.sizeBytes) }}</span>
            <span class="tm">内存 ≥ {{ t.minMemoryGB || 0 }}GB</span>
            <!-- 本机内存不够这一档时如实标出来。**不是报错**：档位能不能装是一回事，
                 这台机器跑不跑得动是另一回事，用户有权知道是哪一种。 -->
            <span
              v-if="t.memoryOk === false"
              class="tm tm--nomem"
              :title="`本机约 ${memoryGBText}，低于该档位要求的 ${t.minMemoryGB || 0}GB`"
            >本机内存不足</span>
            <span
              v-for="c in t.capabilities"
              :key="c"
              class="tm cap"
              :class="{ 'cap--reserved': !ACTIVE_CAPS.has(c) }"
            >{{ capLabel(c) }}</span>
          </div>
          <!-- v2.4 迁移：检测到旧版模型文件（Qwen2.5-3B/7B 换档后的孤儿）。
               提示替换，不自动删 —— 删用户的几个 GB 文件要用户自己点头。 -->
          <div v-if="t.legacyPath" class="tier-legacy">
            <span class="tier-legacy__dot" />
            <span class="tier-legacy__text">
              检测到旧版模型文件（换档后不再使用）。安装新版后可在「打开模型目录」中删除，释放约 {{ formatSize(t.sizeBytes) }} 空间。
            </span>
          </div>
          <!-- 下载中：整卡宽进度区。失败态留在这里并给出重试入口，
               否则用户看到的只是一个不动的进度条 + 一排点不动的按钮。 -->
          <div v-if="downloadState && downloadState.id === t.id" class="tier-dl">
            <template v-if="downloadState.error">
              <div class="tier-dl__fail">
                <span class="tier-dl__err">下载失败：{{ downloadState.error }}</span>
                <el-button size="small" type="primary" plain @click="retryDownload">重试</el-button>
                <el-button size="small" @click="dismissDownload">关闭</el-button>
              </div>
            </template>
            <template v-else>
              <div class="tier-dl__row">
                <el-progress :percentage="downloadState.pct" :stroke-width="10" :show-text="false" style="flex:1" />
                <span class="tier-dl__pct">{{ downloadState.pct }}%</span>
              </div>
              <div class="tier-dl__meta">
                {{ formatSize(downloadState.received) }} / {{ formatSize(downloadState.total) }}
                <!-- 「最后一厘米」5.1：有足够样本时给"还要等多久"，不猜也乱跳 -->
                <span v-if="downloadEtaText" class="tier-dl__eta">{{ downloadEtaText }}</span>
                <!-- F7：4.7GB 的下载此前没有任何退出途径，误点只能等完或杀进程 -->
                <el-button size="small" link type="danger" @click="cancelDownload">取消下载</el-button>
              </div>
            </template>
          </div>
          <div class="tier-actions">
            <template v-if="t.installed">
              <el-button
                v-if="t.id !== currentTierId"
                size="small"
                type="primary"
                :loading="switching === t.id"
                @click="switchTo(t.id)"
              >切换到该档</el-button>
              <span v-else class="tier-current-tip"><el-icon><CircleCheck /></el-icon> 使用中</span>
              <!-- 只有"下载来的那份副本"才谈得上删除：随包内置的是安装目录里的只读资源。
                   对内置副本渲染删除按钮会返回 "没有可删的（ok:true）"而界面照样弹
                   "已删除" —— 假成功。所以这里看 removable，不看 installed。 -->
              <el-button
                v-if="t.removable"
                size="small"
                type="danger"
                plain
                :disabled="downloading"
                @click="removeModel(t)"
              >删除</el-button>
              <span v-else class="tier-readonly">
                <el-icon><Lock /></el-icon>{{ t.bundled ? '随程序安装·只读' : '只读' }}
                <el-tooltip
                  placement="top"
                  :content="t.bundled
                    ? '这是随程序装上的只读副本，不会被删；卸载程序时一并移除。'
                    : '拿不到下载目录的信息（读不到模型目录），为避免误删暂不提供删除操作。'"
                >
                  <el-icon class="tier-readonly__help"><QuestionFilled /></el-icon>
                </el-tooltip>
              </span>
            </template>
            <template v-else>
              <!-- 内存不达标就灰掉下载：1.9GB / 4.7GB 下回来跑不动，是真金白银的浪费。
                   理由用 tooltip 挂在外层 span 上 —— disabled 的按钮不派发鼠标事件，
                   直接把 tooltip 包在按钮上会永远不显示。 -->
              <el-tooltip
                v-if="t.available && t.memoryOk === false"
                placement="top"
                :content="`该档位需要 ${t.minMemoryGB || 0}GB 以上内存，本机约 ${memoryGBText}，下载后很可能加载失败。`"
              >
                <span class="tier-dl-blocked">
                  <el-button size="small" plain disabled>内存不足</el-button>
                </span>
              </el-tooltip>
              <el-button
                v-else-if="t.available"
                size="small"
                type="primary"
                plain
                :disabled="downloading"
                @click="startDownload(t)"
              >下载</el-button>
              <span v-else class="tier-pending">暂无下载源</span>
            </template>
          </div>
        </div>
      </div>
      <!-- 下载模型的存放位置：用户下过 1GB 模型后必须能找到它。
           位置与程序**装在哪个盘无关**，卸载程序也不会删它 —— 这一行就是把这件事说出来。
           批次九：路径与那两段解释一起折进「模型文件放在哪儿」——
           它们是"核实时才看"的技术信息，而且在卡面上紧挨着一排档位按钮时
           最容易被当成操作区的一部分。 -->
      <el-collapse class="fold">
        <el-collapse-item name="dirs">
          <template #title>
            <span class="fold__title">模型文件放在哪儿</span>
          </template>
          <div class="tier-dirs">
            <el-icon><FolderOpened /></el-icon>
            <span class="tier-dirs__label">下载模型存放位置</span>
            <span class="tier-dirs__path">{{ modelsDir || '（还没读到模型目录）' }}</span>
            <el-button v-if="modelsDir" link size="small" @click="openModelsDir">打开目录</el-button>
          </div>
          <div class="tier-dir-note">
            随程序安装的那一份（<strong>不可删除</strong>，卸载程序时一并移除）就在安装目录里；
            这里下载的模型固定放在<strong>用户数据目录</strong>（上面这个路径），与程序装在哪个盘无关，卸载也不会删除。
          </div>
        </el-collapse-item>
      </el-collapse>
    </el-card>

    <div class="hub-grid">
      <!-- ============ 试玩区 ============ -->
      <el-card shadow="never" class="trial-card">
        <template #header>
          <div class="card-header">
            <span><el-icon><ChatDotRound /></el-icon> 现场试玩：测测本地模型的智能</span>
          </div>
        </template>
        <div class="trial-body">
          <p class="trial-guide">
            模型就绪后，输入任意问题点发送即可测试它的智能与可用性（全程离线）。
            也可以点下面的预设问题，快速体验不同能力。
          </p>
          <el-input
            v-model="trialText"
            type="textarea"
            :rows="3"
            placeholder="直接输入你的问题，例如：我们班出勤率下降了，帮我分析原因"
            aria-label="测试问题"
          />
          <div class="trial-presets">
            <button
              v-for="p in presets"
              :key="p.label"
              class="trial-preset"
              @click="trialText = p.text; trialOutput = ''"
            >{{ p.label }}</button>
          </div>
          <div class="trial-actions">
            <el-button
              type="primary"
              :loading="trialRunning"
              :disabled="status.state !== 'ready'"
              @click="runTrial"
            ><el-icon><MagicStick /></el-icon> 让本地模型回答</el-button>
            <el-button v-if="trialRunning" type="warning" plain @click="stopTrial">
              <el-icon><CircleClose /></el-icon> 停止生成
            </el-button>
            <span v-if="status.state !== 'ready'" class="trial-hint">模型就绪后可试玩（当前：{{ statusLabel }}）</span>
          </div>
          <div v-if="trialOutput" class="trial-output">
            <div class="trial-output__label"><el-icon><Cpu /></el-icon> 本地模型输出</div>
            <div class="trial-output__text">{{ trialOutput }}</div>
            <div v-if="trialStopped" class="trial-check trial-check--stop">
              <el-icon><WarningFilled /></el-icon>
              已停止生成，以上是部分回答，仅供参考
            </div>
          </div>
        </div>
      </el-card>

      <!-- ============ 规格卡 ============ -->
      <el-card shadow="never" class="spec-card">
        <template #header>
          <div class="card-header">
            <span><el-icon><Odometer /></el-icon> 模型规格与能力</span>
          </div>
        </template>
        <!-- 批次九：整块折起来。这些是"跑起来之后才有的读数"，
             卡面平时只需要知道"模型在不在、什么档位"（hero 上已经有了）。
             要说人话的几处：`Q4_K_M` 这个量化代号对老师没有任何意义，
             换成"回答更通顺、但更慢"这种可感知的说法；`4096 tokens`
             换成"一次能读多长"；`加载耗时` 换成"启动准备时间"。 -->
        <el-collapse class="fold">
          <el-collapse-item name="spec">
            <template #title>
              <span class="fold__title">这台电脑上的模型规格</span>
            </template>
            <div class="spec-grid">
              <div class="spec-item">
                <div class="spec-label">当前模型</div>
                <div class="spec-value">{{ status.info ? status.info.name : '（未加载）' }}</div>
              </div>
              <div class="spec-item">
                <div class="spec-label">文件格式</div>
                <div class="spec-value">已压缩（省内存、跑得快）</div>
              </div>
              <div class="spec-item">
                <div class="spec-label">一次能读多长</div>
                <div class="spec-value">{{ currentTier ? contextSizeText(currentTier.contextSize) : '—' }}</div>
              </div>
              <div class="spec-item">
                <div class="spec-label">启动准备时间</div>
                <!-- 实测首次加载 5–6.5 s（视推理后端而定），且换机差异大 ——
                     所以这里显示实测值，不写死一个看起来很准的常量。 -->
                <div class="spec-value">{{ status.info && status.info.loadMs ? (status.info.loadMs / 1000).toFixed(1) + ' 秒' : '—' }}</div>
              </div>
              <div class="spec-item">
                <div class="spec-label">模型体积</div>
                <div class="spec-value">{{ status.info ? formatSize(status.info.size) : '—' }}</div>
              </div>
              <div class="spec-item">
                <div class="spec-label">运行环境</div>
                <div class="spec-value">只在自己的电脑上算，数据不出本机</div>
              </div>
              <div class="spec-item">
                <div class="spec-label">AI 加速</div>
                <!-- 2026-11-19「最后一厘米」1.2：主文案只说「更快/较慢」，
                     具体参与推理的层数是诊断信息，放进悬停提示（截屏取证能力保留）。 -->
                <div class="spec-value" :title="gpuStateDetail">{{ gpuStateText }}</div>
              </div>
            </div>
            <div v-if="status.info && status.info.path" class="spec-path">
              模型位置：{{ status.info.path }}
            </div>
          </el-collapse-item>
        </el-collapse>
      </el-card>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
// 下面的相对路径都是 `../../`：这个文件是从 views/ModelHub.vue 原样搬到
// components/model/ 的，**深了一层**。复制文件时最容易漏的就是这一步，
// 而路径写错只在打包时炸（UNRESOLVED_IMPORT），单测与 dev 都可能先跑得好好的。
import { useAppStore } from '../../stores/appStore'
// 主进程的拒绝原因要剥壳再显示（见 utils/ipcError.js）
import { readableIpcError } from '../../utils/ipcError'
import {
  llmAvailable, llmStatus, llmLoad, llmGenerate, llmCancel,
  llmListModels, llmSwitchModel
} from '../../utils/llmClient'
import {
  modelsList, modelsDownload, modelsCancelDownload, modelsDelete,
  modelsCleanupLegacy, modelsOpenDir, onModelsProgress
} from '../../utils/modelsClient'
import { ensureNet } from '../../utils/netAccess'
import { isNarrationEnabled, setNarrationEnabled } from '../../utils/ai/narrate'
import { estimateEtaSeconds, formatEtaText, pushEtaSample } from '../../utils/downloadEta'
import { refreshModelPresence } from '../../utils/ai/chatSession'
import { logChangeTo } from '../../utils/operationLog'
import { editionPersona } from '../../utils/ai/persona'

const store = useAppStore()

const status = ref({ state: 'idle', error: '', info: null })
const loading = ref(false)
/** 本地润色开关（全项目仅此一个，localStorage 持久化；兼管启动预热） */
const narrationEnabled = ref(true)
/**
 * AI 思考（阶段 3）：复杂问题先让本地模型多想一遍，默认开。
 *
 * 读法与 chatSession.agentPriorityEnabled 一字不差（`!== false`）：老用户库里
 * 没有这个键，缺省必须是"开"。
 */
const agentFirst = computed({
  get: () => store.settings?.aiAgentPriority !== false,
  set: (v) => {
    const before = store.settings?.aiAgentPriority !== false
    store.settings = { ...store.settings, aiAgentPriority: !!v }
    store.markDirty('settings')
    logChangeTo(store, {
      collection: 'settings',
      action: '配置',
      source: 'settings',
      before: { aiAgentPriority: before },
      after: { aiAgentPriority: !!v },
      detail: `${v ? '开启' : '关闭'} AI 深度思考优先`
    })
    // 「最后一厘米」6.3：开关的后果当场说清，用户不必去别处验证效果。
    ElMessage.info(v
      ? '已开启：复杂问题会先让本地模型多想一遍，数字仍以规则计算为准'
      : '已关闭：复杂问题只走规则问答，回答更短但马上给出')
  }
})

/** 主笔开关（2026-11-03）：缺省开；显式关掉后数据查询不再被模型重写。 */
const deepAnswer = computed({
  get: () => store.settings?.aiDeepAnswer !== false,
  set: (v) => {
    const before = store.settings?.aiDeepAnswer !== false
    store.settings = { ...store.settings, aiDeepAnswer: !!v }
    store.markDirty('settings')
    logChangeTo(store, {
      collection: 'settings',
      action: '配置',
      source: 'settings',
      before: { aiDeepAnswer: before },
      after: { aiDeepAnswer: !!v },
      detail: `${v ? '开启' : '关闭'} AI 深度回答`
    })
    // 「最后一厘米」6.3：开关的后果当场说清（查询结果先秒出是保底，重写只是升级）。
    ElMessage.info(v
      ? '已开启：查询结果先秒出，随后本地模型会写一版更完整的回答（数字仍以规则结果为准）'
      : '已关闭：数据查询只给规则结果，不再由模型重写')
  }
})

// ---------- 模型档位 ----------
const tiers = ref([])
const legacyModels = ref([])
const legacyCleaning = ref(false)
/** 下载模型的存放目录（由主进程 models:list 给出；拿不到就不显示） */
const modelsDir = ref('')
const currentTierId = ref(null)
const switching = ref('')
const downloadState = ref(null)
/** 下载速度样本（仅保留最近 10 秒，见 utils/downloadEta.js） */
const etaSamples = ref(/** @type {Array<{t:number, received:number}>} */ ([]))
/** 「约剩余 x 分」文案；样本不足时为空（不显示） */
const downloadEtaText = ref('')
/**
 * 是否**正在下载**。
 * downloadState 非空也可能是"上次失败、等着用户重试"，那种状态不能把
 * 按钮全锁死（`!!downloadState` 就是 A10 那个"整页永久禁用"的成因）。
 */
const downloading = computed(() => !!downloadState.value && !downloadState.value.error)
let unsubProgress = () => {}

const CAP_LABELS = { narrate: '叙述', diagnose: '诊断', summarize: '摘要', reason: '推演', plan: '规划' }
/**
 * 已真正接线的能力：**叙述 + 规划**。
 *   · 叙述（narrate）—— utils/ai/narrate.js 的 narrateConclusion 已被
 *     chatSession 调用（权威结论上屏后异步润色），AI 助手每一轮都在用；
 *   · 规划（plan）—— utils/ai/planning.js 提供（4B/8B 挡位：把问题拆成
 *     查询计划/写操作，数字仍由本机算出，写操作须经确认卡）。
 * 其余（diagnose / summarize / reason）仍是注册表声明但无调用点，
 * 加后缀、弱化配色才是如实展示。
 */
const ACTIVE_CAPS = new Set(['narrate', 'plan'])
function capLabel(c) { return (CAP_LABELS[c] || c) + (ACTIVE_CAPS.has(c) ? '' : '（预留）') }

const currentTier = computed(() => tiers.value.find(t => t.id === currentTierId.value) || null)
const legacyBytes = computed(() => legacyModels.value.reduce((sum, x) => sum + (Number(x.sizeBytes) || 0), 0))

/**
 * 「一次能读多长」的显示口径。
 *
 * ⚠️ `contextSize` 的单位是**词元（token），不是汉字**。这里原来直接写成
 * `约 1024 字`，把词元当成了字 —— 而 1 个词元大约只装得下 0.6~1 个汉字，
 * 于是界面把上限说大了 1.5~2 倍。用户按这个数字去估"我这段话它读得下吗"，
 * 得到的结论就是错的。
 *
 * 给的是**区间**而不是一个数：不同文本的词元密度差得多（一串英文数字比一段
 * 中文形容词密得多），写死一个换算系数又是一次猜。下界取 0.6 是保守的一侧。
 */
function contextSizeText(n) {
  const t = Number(n) || 0
  if (!t) return '—'
  return `约 ${t} 词元（${Math.round(t * 0.6)}–${t} 个汉字）`
}

// ---------- 升级提示（体验层，不改任何算法） ----------
/** 本机总内存（GB），由主进程随档位清单一并给出；0 = 拿不到。 */
const memoryGB = ref(0)
/** 内存数字的展示口径：四舍五入到整数（16GB 机器系统实际报 15.6，显示 16 才不会让人困惑） */
const memoryGBText = computed(() => (memoryGB.value ? `${Math.round(memoryGB.value)}GB` : '未知'))

// ---------- 硬件检测与推荐档位（2.4） ----------
/** 硬件扫描结果 { hw, recommendation }；浏览器预览读不到 → null */
const hwScan = ref(null)
const hwLoading = ref(false)
async function scanHardware() {
  if (!window.electronAPI || !window.electronAPI.hardware) {
    hwScan.value = null
    return
  }
  hwLoading.value = true
  try {
    hwScan.value = await window.electronAPI.hardware.scan()
  } catch (e) {
    ElMessage.warning('硬件检测失败：' + readableIpcError(e))
  } finally {
    hwLoading.value = false
  }
}
/** 推荐档位（与档位清单合并，拿到 displayName/installed） */
const recommendedTier = computed(() => {
  if (!hwScan.value || !hwScan.value.recommendation) return null
  return tiers.value.find(t => t.id === hwScan.value.recommendation.tierId) || null
})
const hwUnsupported = computed(() => !!(hwScan.value && hwScan.value.recommendation && hwScan.value.recommendation.unsupported))
/** 一键按推荐行动：已装 → 切档；未装 → 下载 */
async function applyRecommendation() {
  const t = recommendedTier.value
  if (!t) return
  if (t.installed) await switchTo(t.id)
  else await startDownload(t)
}

/** 是否跑在 Electron 里（有 preload 桥）。浏览器预览下这里是 false —— 用来把
 *  空档位清单的两种成因分开说：没桥 vs 桥在但引擎没给数据。 */
const engineReachable = computed(() => llmAvailable())

/**
 * 档位列表要合并**两个来源**，缺一不可：
 *   llmListModels（llm:listModels）→ 档位定义 + 本地安装状态，但**不含** available/urls/sha256；
 *   modelsList   （models:list）   → 下载清单，带 available/urls/sha256/removable。
 * 只取前者的话，模板里「下载」按钮的 v-if="t.available" 恒为假，未安装档位一律显示
 * "暂无下载源" —— 多源下载器永远够不着。
 */
async function listTiers() {
  const [r, dist] = await Promise.all([llmListModels(), modelsList()])
  modelsDir.value = (dist && dist.dirs && dist.dirs.userData) || ''
  legacyModels.value = Array.isArray(dist && dist.legacyModels) ? dist.legacyModels : []
  if (r && r.ok) {
    memoryGB.value = r.totalMemoryGB || 0
    // 按**实际形状**取，不用 `dist.ok && dist.models || []` 那种写法：
    // 后者在 `models` 是"真值但不是数组"时会把那个值端给 `.map`，当场抛 ——
    // 而这里在 mounted 的调用链上，抛出去就是整页半死（见 onMounted 的 catch）。
    // 同样的坑 `r.tiers` 也有，一并按形状取。
    const distById = new Map((Array.isArray(dist && dist.models) ? dist.models : []).map(m => [m.id, m]))
    tiers.value = (Array.isArray(r.tiers) ? r.tiers : []).map((t) => {
      const d = distById.get(t.id)
      // 拿不到分发侧信息时**不补默认值**：removable 保持 undefined，
      // 删除按钮就不出现（宁可少一个按钮，也不给一个点了必然假成功的按钮）。
      if (!d) return t
      return {
        ...t,
        available: !!d.available,
        urls: d.urls || [],
        sha256: d.sha256 || null,
        version: d.version || null,
        license: d.license || '',
        sizeBytes: d.sizeBytes || t.sizeBytes,
        bundled: !!d.bundled,
        // 「能不能删」问的是"下载副本在不在"，不是"档位装没装"
        removable: !!d.removable,
        downloadedPath: d.downloadedPath || null,
        bundledPath: d.bundledPath || null
      }
    })
    currentTierId.value = r.current || null
  } else {
    tiers.value = []
    currentTierId.value = null
  }
}

/** 旧模型清理：先确认，再交给主进程按白名单删除。 */
async function cleanupLegacy() {
  if (!legacyModels.value.length) return
  try {
    await ElMessageBox.confirm(
      `将清理旧版模型文件，释放约 ${formatSize(legacyBytes.value)} 空间。清理后不会影响 4B / 8B 模型，也不会自动重新下载。`,
      '清理旧模型文件',
      { type: 'warning', confirmButtonText: '确认清理', cancelButtonText: '取消' }
    )
  } catch {
    return
  }
  legacyCleaning.value = true
  try {
    const r = await modelsCleanupLegacy()
    if (r && r.ok && r.deleted) {
      ElMessage.success(`旧模型文件已清理（释放 ${formatSize(r.freedBytes)}）`)
      log('配置', `清理旧版模型文件：释放 ${formatSize(r.freedBytes)}`)
    } else {
      ElMessage.warning((r && r.error) || '没有可清理的旧模型文件')
    }
  } catch (err) {
    ElMessage.error('清理失败：' + ((err && err.message) || err))
  } finally {
    legacyCleaning.value = false
    await listTiers()
  }
}

/** 打开下载模型的存放目录（路径由主进程给出，渲染层不拼路径） */
async function openModelsDir() {
  const r = await modelsOpenDir()
  if (!r || !r.ok) ElMessage.warning('打开模型目录失败：' + ((r && r.error) || '未知原因'))
}

function log(action, detail) {
  store.addLog({ action, detail })
}

async function switchTo(id) {
  const previousTier = currentTierId.value
  switching.value = id
  try {
    const r = await llmSwitchModel(id)
    if (r && r.ok) {
      ElMessage.success('已切换到 ' + ((r.info && r.info.name) || id))
      logChangeTo(store, {
        collection: 'settings',
        action: '配置',
        source: 'settings',
        before: { modelTier: previousTier || '' },
        after: { modelTier: id },
        detail: '切换本地模型档位'
      })
    } else {
      const err = (r && r.error) || '未知原因'
      ElMessage.error('切换档位失败：' + err)
      log('配置', `切换本地模型档位失败：${err}`)
    }
  } catch (err) {
    ElMessage.error('切换档位异常：' + readableIpcError(err))
  } finally {
    switching.value = ''
    await refresh()
    await listTiers()
  }
}

/**
 * 下载云端模型（进度由 models:progress 事件推送）。
 *
 * 失败路径必须走完，三件事缺一不可：
 *   · 下载走 IPC，主进程抛错／通道消失时 promise 是 **reject** 的。原先只有
 *     `.then`，于是 reject 之后 `downloadState` 永远停在那里 —— 进度条不动，
 *     而下载/删除按钮当时都绑在 `:disabled="!!downloadState"` 上，
 *     **整页操作被永久锁死**，
 *     连重试都没有入口（只能重启应用）。
 *   · 失败要留下来让人看见原因，所以失败态**不清空** downloadState，而是带上 error；
 *     "是否正在下载"由 downloading 单独判断，按钮不再被失败态锁住。
 *   · 成功与失败都刷新一次列表，让"已安装/可删除"跟着变。
 */
/** 取消当前下载（F7）：主进程侧掐断流，.part 保留供续传 */
async function cancelDownload() {
  const r = await modelsCancelDownload()
  if (!r || !r.ok) ElMessage.error((r && r.error) || '取消失败')
  // canceled=false = 主进程说"本来就没有下载在跑"：界面状态兜底清掉即可，不必报错
  else if (!r.canceled && downloadState.value) downloadState.value = null
  resetEta()
}

/** 清掉下载预计时间的样本与文案（开始 / 完成 / 取消 / 失败时调用）。 */
function resetEta() {
  etaSamples.value = []
  downloadEtaText.value = ''
}

async function startDownload(t) {
  const label = t.displayName || t.name
  // 「连接外部网络」关着时先问一句（批次八 · 8B）。选「只这一次」会在主进程
  // 留下一份单次放行，紧接着这次 models:download 正好把它消费掉。
  // 「取消」就什么都不做 —— 连 downloadState 都不设，界面停在原样。
  if (!(await ensureNet('model'))) return
  downloadState.value = { id: t.id, pct: 0, received: 0, total: t.sizeBytes || 0, error: '' }
  // 新一次下载：清掉上一次的速度样本与预计时间（失败后重试也走这里）
  resetEta()
  try {
    let r = await modelsDownload(t.id)
    // 放行了但请求仍被拒：只可能是那份一次性放行已经过期（弹窗开着一分多钟
    // 才点）。再问一次 —— 只补这一次，不写成循环，免得某种情况下反复弹窗。
    if (r && !r.ok && r.reason === 'net-off') {
      if (!(await ensureNet('model'))) { downloadState.value = null; return }
      r = await modelsDownload(t.id)
    }
    if (r && r.ok) {
      const verified = r.sha256 ? '《SHA-256 校验通过》' : '（清单未提供校验值，未校验）'
      ElMessage.success(`${label} 下载完成`)
      log('配置', `下载本地模型完成：${label} ${verified}`)
      downloadState.value = null
      resetEta()
    } else if (r && r.canceled) {
      // 取消不是失败：进度区整个收起，.part 留在磁盘上，下次从断点继续
      ElMessage.info('已取消下载，已下载的部分已保留，下次将从断点继续')
      log('配置', `下载本地模型已取消：${label}`)
      downloadState.value = null
      resetEta()
    } else {
      const err = (r && r.error) || '下载失败'
      downloadState.value = { ...downloadState.value, error: err }
      log('配置', `下载本地模型失败：${label} —— ${err}`)
      resetEta()
    }
  } catch (err) {
    const msg = (err && err.message) || String(err || '未知原因')
    downloadState.value = { ...downloadState.value, error: msg }
    log('配置', `下载本地模型异常：${label} —— ${msg}`)
    resetEta()
  } finally {
    await refresh()
    await listTiers()
    // 下载完成（或失败）后重算"有没有装模型"：AI 助手那边不用等重启就能识别到。
    await refreshModelPresence()
  }
}

/**
 * 失败后重试。
 * 按 id 到当前 tiers 里找回档位对象 —— refresh() 刚把数组换过一批新对象，
 * 不能拿闭包里那个旧的引用。
 */
function retryDownload() {
  const id = downloadState.value && downloadState.value.id
  const t = tiers.value.find(x => x.id === id)
  if (!t) {
    // 档位已经不在列表里（清单变了），只清掉失败态，别留个点了没反应的按钮
    downloadState.value = null
    return
  }
  startDownload(t)
}

/** 关掉失败提示，回到可操作状态 */
function dismissDownload() {
  downloadState.value = null
  resetEta()
}

/**
 * 删除已下载模型（释放空间）
 *
 * 三条如实：
 *   · 删的是**下载副本**，随包只读副本不动（文案里说清楚，别让用户以为把内置模型删了）；
 *   · 删的如果是当前档位，主进程会先卸载它再删（不卸载必然 EPERM），并自动改指针，
 *     文案要预告这件事，结果里也要如实转述改到了哪一档；
 *   · 结果只看 deleted，不看 ok —— 主进程对"没有可删副本"返回 ok:true + deleted:false。
 */
async function removeModel(t) {
  const isCurrent = t.id === currentTierId.value
  const confirmText = `将删除「${t.displayName || t.name}」的下载副本，释放约 ${formatSize(t.installedSize)} 空间，删除后如需再用要重新下载。`
    + (isCurrent ? '该档位正在使用中：会先卸载它（立即释放内存），再自动切到其它已安装的档位。' : '')
    + (t.bundled ? '随程序安装的只读副本不受影响。' : '')
    + (modelsDir.value ? ` 存放位置：${modelsDir.value}` : '')
  try {
    await ElMessageBox.confirm(confirmText, '删除模型', {
      type: 'warning',
      confirmButtonText: '确认删除',
      cancelButtonText: '取消'
    })
  } catch {
    return
  }
  const r = await modelsDelete(t.id)
  const label = t.displayName || t.name
  if (r && r.ok && r.deleted) {
    // 删掉当前档位后引擎会换一个档位（或一个都不剩），这两件事都要说出来，
    // 否则用户看到的只是"已删除"，不知道叙述层现在用哪个模型。
    let tail = ''
    if (r.current === null) tail = '；本地已无可用档位，需重新下载后才能使用本地模型'
    else if (r.released && r.current) tail = `；已卸载并自动切到「${tierName(r.current)}」`
    ElMessage.success(`${label} 已删除（释放 ${formatSize(r.freedBytes)}）${tail}`)
    log('删除', `删除本地模型副本：${label}（释放 ${formatSize(r.freedBytes)}）${tail}`)
  } else if (r && r.ok && !r.deleted) {
    ElMessage.warning(`${label}：没有可删除的下载副本`)
  } else {
    const err = (r && r.error) || '未知原因'
    ElMessage.error('删除失败：' + err)
    log('删除', `删除本地模型失败：${label} —— ${err}`)
  }
  await refresh()
  await listTiers()
  // 删除档位后重算 noModel，AI 助手及时反映"现在还有没有可用的本地模型"。
  await refreshModelPresence()
}

/** 档位 id → 界面名（结果文案里说"切到了哪一档"用） */
function tierName(id) {
  const t = tiers.value.find(x => x.id === id)
  return (t && t.displayName) || id
}

const statusLabel = computed(() => ({
  ready: '已就绪',
  loading: '加载中',
  generating: '生成中',
  failed: '加载失败',
  unavailable: '网页预览版',
  idle: '待加载'
}[status.value.state] || status.value.state))

const statusTagType = computed(() => ({
  ready: 'success',
  loading: 'primary',
  generating: 'primary',
  failed: 'danger',
  unavailable: 'warning',
  idle: 'info'
}[status.value.state] || 'info'))

const statusDesc = computed(() => {
  const s = status.value.state
  if (s === 'ready') return '模型已就绪：可以直接测试它的智能，全程离线，数据不出这台电脑。'
  if (s === 'loading') return '正在加载本地模型，首次约 4–6 秒（视机器而定），请稍候……'
  if (s === 'generating') return '模型正在生成中……'
  if (s === 'failed') return `模型加载失败：${status.value.error || '未知原因'}。可以点右侧「加载模型」重试。`
  if (s === 'unavailable') return '当前为网页预览版，暂不加载本地模型；安装桌面版后自动启用。'
  return '模型待加载：提问时自动加载，也可点右侧「加载模型」立即加载。'
})

/**
 * AI 加速状态（2026-11-03 批 1，2026-11-19「最后一厘米」1.2 人话化）：
 * 推理后端由 node-llama-cpp 自动选择（Vulkan 二进制随包），界面上此前**没有
 * 任何地方**能看到这次推理到底走没走显卡 ——"独显机器也觉得慢"时无从分辨。
 * 数据来自主进程 llm:status 的 runtime.gpuLayers（ModelSession.runtimeInfo 上报）。
 *
 * 口径：主文案只回答用户关心的「更快/较慢」；层数属于诊断信息，放 gpuStateDetail
 * 的悬停提示里（支持请求仍可让用户截这一行定位性能问题）。
 */
const gpuStateText = computed(() => {
  const s = status.value.state
  if (s !== 'ready' && s !== 'generating') return '加载模型后显示'
  const rt = status.value.runtime
  const layers = rt ? Number(rt.gpuLayers) : NaN
  if (Number.isFinite(layers) && layers > 0) return '已启用（更快）'
  return '未启用（较慢）'
})
/** 诊断细节：悬停可见，不占主文案（用户不需要理解「层」是什么）。 */
const gpuStateDetail = computed(() => {
  const rt = status.value.runtime
  const layers = rt ? Number(rt.gpuLayers) : NaN
  if (Number.isFinite(layers) && layers > 0) return `显卡承担 ${layers} 层推理（诊断信息）`
  return '显卡未参与推理，全部由 CPU 计算（诊断信息）'
})

// ---------- 试玩区 ----------
/** 预设问题（指引）：点一下就填入输入框，快速测不同能力 */
const presets = [
  {
    label: '改写统计结论',
    text: '【计算机1班】共 42 人，重点关注 6 人（一级 2 人、二级 4 人），本月谈话 15 人次，逾期任务 3 项，上学期平均得分率 76.4%，及格率 88%。请把这组数据改写成一段通顺的工作汇报。'
  },
  {
    label: '分析工作重点',
    text: '我们班 42 人，重点关注 6 人，本月谈话 15 人次，逾期任务 3 项，平均得分率 76.4%。请帮我分析一下目前的工作重点，并给三条建议。'
  },
  {
    label: '解释概念',
    text: '用大白话解释一下什么是学分绩点，它和平均分有什么区别？'
  },
  {
    label: '给工作建议',
    text: '作为辅导员，面对 4 名学业预警的学生，我应该先做哪几步？为什么？'
  }
]

const trialText = ref('')
const trialOutput = ref('')
const trialRunning = ref(false)
const trialStopped = ref(false)

/** 测试用系统提示：按端把模型当本平台的助手，让它直接回答用户的问题 */
function buildTestPrompt(question) {
  const persona = editionPersona()
  return `你是${persona.platformName}的 AI 助手，面向${persona.audience}，擅长学生管理、数据分析与文案写作。请直接、清楚、有条理地回答下面的问题：\n\n${question}`
}

async function stopTrial() {
  const ok = await llmCancel()
  ElMessage[ok ? 'info' : 'warning'](ok ? '已停止生成' : '当前没有正在进行的生成')
}

async function runTrial() {
  const text = trialText.value.trim()
  if (!text) { ElMessage.warning('请先输入一个问题'); return }
  if (status.value.state !== 'ready') { ElMessage.warning('模型未就绪，请等待加载完成后再试'); return }
  trialRunning.value = true
  trialOutput.value = ''
  trialStopped.value = false
  try {
    const r = await llmGenerate(buildTestPrompt(text), {
      mode: 'qa',
      onChunk: (t) => { trialOutput.value += t }
    })
    /**
     * 用户主动停止：引擎把中断当正常收尾（状态回 ready），返回 { ok:false, aborted:true }。
     * 这不是故障，不走下面的失败分支报红 —— 已经流出来的片段留着（用户按停止就是想"够了"）。
     */
    if (r.aborted) {
      trialOutput.value = trialOutput.value.trim()
      if (!trialOutput.value) {
        trialStopped.value = false
        ElMessage.info('已停止生成')
      } else {
        trialStopped.value = true
      }
      return
    }
    // 并发守卫挡下的（比如 AI 助手那边正在生成），不是故障：如实提醒即可，
    // 别让"手快点了两下"显示成红色的"生成失败"。
    if (r.busy) {
      ElMessage.warning(r.error || '本地模型一次只能处理一条生成，请稍后再试')
      return
    }
    if (!r.ok || !r.text || !r.text.trim()) {
      trialOutput.value = ''
      ElMessage.error('生成失败：' + (r.error || '模型无输出'))
      return
    }
    trialOutput.value = r.text.trim()
  } catch (err) {
    trialOutput.value = ''
    ElMessage.error('生成异常：' + (err && err.message || err))
  } finally {
    trialRunning.value = false
  }
}

// ---------- 引擎状态 ----------
function formatSize(bytes) {
  if (!bytes) return '—'
  const mb = bytes / 1024 / 1024
  return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toFixed(0)} MB`
}

async function refresh() {
  status.value = await llmStatus()
  narrationEnabled.value = isNarrationEnabled()
}

async function loadNow() {
  loading.value = true
  try {
    const r = await llmLoad()
    await refresh()
    if (r && r.ok) {
      ElMessage.success('本地模型已加载')
    } else {
      const err = (r && r.error) || '未知原因'
      ElMessage.error('加载失败：' + err)
      log('配置', `本地模型加载失败：${err}`)
    }
  } finally {
    loading.value = false
  }
}

function onToggleNarration(val) {
  setNarrationEnabled(val)
  logChangeTo(store, {
    collection: 'settings',
    action: '配置',
    source: 'settings',
    before: { narrationEnabled: !val },
    after: { narrationEnabled: !!val },
    detail: `${val ? '开启' : '关闭'} AI 自然表达`
  })
  // 拨一下开关**同时**改了两件事，提示语就得把两件都说了：
  // ① 叙述层（关了之后 AI 助手只给规则层结论，不再多一块润色文本）；
  // ② 启动预热（见模板里的注释）。只说②的话，用户按着「润色」两个字拨，
  //    屏幕上回的却是"预加载"—— 他没法知道自己要的那件事到底生效没有。
  ElMessage.info(val
    ? '已开启：回答会说得更自然一些（启动时会先准备好）'
    : '已停用：回答直接给你原始结论（提问要用到模型时仍会按需准备）')
  // 开启时顺手把模型加载起来，省得用户问第一句时还要等
  if (val && llmAvailable() && status.value.state === 'idle') loadNow()
}

/**
 * 组件是否已经卸载（审计 M21）。
 *
 * 进度订阅原先注册在**两次 await 之后**（`await refresh()` / `await listTiers()`），
 * 而退订只挂在 `onBeforeUnmount` 上读 `unsubProgress` —— 于是在那两次 IPC 返回前
 * 切走页面时：卸载钩子跑的时候 `unsubProgress` 还是那个空函数，随后注册的监听
 * **永远不会被解除**。表现是反复进出模型页会累积订阅：同一条下载进度被回调 N 次
 * （界面看不出异常），而且每一条都捏着已销毁组件的闭包。
 */
let disposed = false

onMounted(async () => {
  // 这两步是这一页的**全部数据来源**（档位定义 + 下载清单）。
  // 原先它们裸着：任何一步抛出去，Vue 只往控制台写一句"Unhandled error during
  // execution of mounted hook"，界面上停在"什么都没有"的样子 —— 用户看到的是半死的页面，
  // 却没有任何一句话告诉他怎么了，也不知道能不能重试。
  try {
    await refresh()
    await listTiers()
  } catch (err) {
    const msg = (err && err.message) || String(err)
    ElMessage.error('模型页数据没加载出来：' + msg + '（可切到别的页再回来重试）')
    log('模型', '模型页加载失败：' + msg)
  }
  scanHardware() // 2.4：进页面即给出本机配置与推荐档位（不阻塞其它加载）
  // 等数据回来的这段时间里组件可能已经卸载了：那就**别注册** —— 注册了也没人退订
  if (disposed) return
  unsubProgress = onModelsProgress((p) => {
    // 失败态不再接进度：主进程那条下载可能还在收尾，迟到的进度事件会把
    // 「下载失败」的提示顶掉，让用户以为又正常了
    if (!p || !downloadState.value || downloadState.value.error) return
    if (p.id !== downloadState.value.id) return
    downloadState.value = { ...downloadState.value, pct: p.pct || 0, received: p.received || 0, total: p.total || downloadState.value.total }
    // 「最后一厘米」5.1：最近 10 秒的平均速度 → 「约剩余 x 分 y 秒」。
    // 样本不足/速度算不出来时 formatEtaText 返回空串，界面就不显示，绝不瞎猜。
    const now = Date.now()
    etaSamples.value = pushEtaSample(etaSamples.value, { t: now, received: downloadState.value.received })
    downloadEtaText.value = formatEtaText(estimateEtaSeconds(etaSamples.value, downloadState.value.total, now))
  })
  // 刻意**不**在进页面时自动加载模型：这一页的存在意义是管理模型，
  // 而首启时一个档位都没装（安装包不随包带模型），自动加载会先吃满一次 6 秒的失败加载。
  // 该加载的地方是 App.vue 的启动预热、上面的开关，以及提问走模型查询/规划时
  // 的按需加载（llm:load 里的 ensureLoaded）。
  // 以前这里写的是"提问时见 utils/ai/narrate.js 的 idle 分支"——那个分支属于
  // 没接线的叙述层，从来不会在提问时跑到。
  //
  // 不挂 onActivated：路由没有用 KeepAlive（App.vue 是裸 <component :is>），
  // 每次进来都会重新挂载、走一遍 onMounted，状态自然是最新的。
})

onBeforeUnmount(() => {
  // 先立旗子再退订：晚到的 mounted 续体会看到 disposed，从而不再注册（审计 M21）
  disposed = true
  unsubProgress()
})
</script>

<style scoped>
.model-hub { max-width: 1200px; margin: 0 auto; display: flex; flex-direction: column; gap: var(--sp-4); }

/* ---------- 顶部状态横幅 ---------- */
.hero {
  display: flex; align-items: flex-start; justify-content: space-between; gap: var(--sp-4);
  padding: var(--sp-4) var(--sp-5); border-radius: var(--r-md);
  background: var(--card); border: 1px solid var(--line);
}
.hero--ready { border-color: var(--success-ink); background: var(--card); }
.hero--failed { border-color: var(--danger-line); background: var(--danger-soft); }
.hero--loading, .hero--generating { border-color: var(--accent-line); background: var(--accent-soft); }
.hero--unavailable { border-color: var(--warn-line); background: var(--warn-soft); }

.hero__title { display: flex; align-items: center; gap: var(--sp-2); font-size: var(--fs-h3); font-weight: var(--weight-sb); color: var(--text-1); }
.hero__sub { margin-top: var(--sp-2); font-size: var(--fs-sm); color: var(--text-2); line-height: 1.6; }
.hero__badges { display: flex; gap: var(--sp-4); margin-top: var(--sp-3); flex-wrap: wrap; }
.hero__badges span { display: inline-flex; align-items: center; gap: var(--sp-1); font-size: var(--fs-xs); color: var(--text-3); }
.hero__actions { display: flex; align-items: center; gap: var(--sp-2); flex-shrink: 0; }

/* ---------- 卡片通用 ---------- */
.card-header { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-2); }
.card-header > span { display: inline-flex; align-items: center; gap: var(--sp-2); font-weight: var(--weight-md); color: var(--text-1); }

/* ---------- 详情折叠（批次九）----------
   技术说明的入口。标题统一用 .fold__title，与 Settings.vue 里 .details-title 同一套
   （插槽内容带父组件的 scoped 属性，不需要 :deep）。 */
.fold { margin-top: var(--sp-3); }
.fold__title { font-size: var(--fs-sm); color: var(--text-2); font-weight: var(--weight-md); }

/* ---------- 硬件卡（2.4） ---------- */
.hw-card {
  padding: var(--sp-4); border-radius: var(--r-md);
  background: var(--card); border: 1px solid var(--line);
  display: flex; flex-direction: column; gap: var(--sp-3);
}
.hw-card__head { display: flex; align-items: center; justify-content: space-between; }
.hw-card__title { display: inline-flex; align-items: center; gap: var(--sp-2); font-weight: var(--weight-md); color: var(--text-1); }
.hw-card__grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: var(--sp-2); }
.hw-item { padding: var(--sp-2) var(--sp-3); border-radius: var(--r-sm); background: var(--card-2); border: 1px solid var(--line); }
.hw-item__k { font-size: var(--fs-xs); color: var(--text-3); margin-bottom: 2px; }
.hw-item__v { font-size: var(--fs-sm); color: var(--text-1); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hw-card__rec { display: flex; align-items: center; gap: var(--sp-2); flex-wrap: wrap; padding-top: var(--sp-2); border-top: 1px dashed var(--line); }
.hw-card__why { font-size: var(--fs-xs); color: var(--text-2); flex: 1 1 180px; }
.hw-card__current { display: inline-flex; align-items: center; gap: var(--sp-1); font-size: var(--fs-sm); color: var(--success-ink); }
.hw-card__rec--blocked { border-top-color: var(--warn-line); }

/* 旧模型清理：单独一条，不和可下载档位混在一起 */
.legacy-cleanup {
  display: flex; align-items: center; justify-content: space-between; gap: var(--sp-3);
  margin-bottom: var(--sp-3); padding: var(--sp-3);
  border: 1px solid var(--warn-line); border-radius: var(--r-sm);
  background: var(--warn-soft);
}
.legacy-cleanup__main { display: flex; align-items: flex-start; gap: var(--sp-2); min-width: 0; }
.legacy-cleanup__icon { color: var(--warn-ink); margin-top: 2px; flex: none; }
.legacy-cleanup__title { font-size: var(--fs-sm); font-weight: var(--weight-md); color: var(--text-1); }
.legacy-cleanup__desc { margin-top: 2px; font-size: var(--fs-xs); color: var(--text-2); line-height: 1.6; }

/* ---------- 档位 ---------- */
.tier-hint { font-size: var(--fs-xs); color: var(--text-3); }
.model-pref {
  display: flex; align-items: center; justify-content: space-between; gap: var(--sp-3);
  margin-bottom: var(--sp-3); padding: var(--sp-3);
  border: 1px solid var(--line); border-radius: var(--r-sm);
  background: var(--bg-sunken);
}
.model-pref__text { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.model-pref__title { font-size: var(--fs-sm); font-weight: var(--weight-md); color: var(--text-1); }
.model-pref__desc { font-size: var(--fs-xs); color: var(--text-3); line-height: 1.6; }
.tier-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: var(--sp-3); }
.tier-item { padding: var(--sp-3); border-radius: var(--r-sm); border: 1px solid var(--line); background: var(--card); display: flex; flex-direction: column; gap: var(--sp-2); }
.tier-item--current { border-color: var(--accent-line); background: var(--accent-soft); }
.tier-grid--empty { grid-template-columns: 1fr; }
.tier-empty {
  display: flex; align-items: center; gap: var(--sp-2);
  padding: var(--sp-4); border-radius: var(--r-sm); border: 1px dashed var(--line);
  background: var(--bg-sunken); font-size: var(--fs-xs); color: var(--text-3); line-height: 1.6;
}
.tier-top { display: flex; align-items: center; gap: var(--sp-2); flex-wrap: wrap; }
.tier-name { font-size: var(--fs-body); font-weight: var(--weight-sb); color: var(--text-1); }
.tier-desc { font-size: var(--fs-xs); color: var(--text-3); }
.tier-meta { display: flex; flex-wrap: wrap; gap: var(--sp-2); }
.tm { font-size: var(--fs-2xs); color: var(--text-3); padding: 2px var(--sp-1); border-radius: var(--r-xs); background: var(--card-2); }
.tm.cap { background: var(--accent-soft); color: var(--accent-active); }
.tm.cap--reserved { background: var(--bg-sunken); color: var(--text-mute); }
/* 内存不达标角标：用"提示"的配色而不是"错误"的红 —— 这是硬件事实，不是故障 */
.tm--nomem { background: var(--warn-soft); color: var(--warn-ink); cursor: help; }
/* 灰掉的下载按钮外面这层只是 tooltip 的锚点（disabled 的按钮不派发鼠标事件） */
.tier-dl-blocked { display: inline-flex; }
.tier-dl { display: flex; flex-direction: column; gap: var(--sp-1); }
.tier-dl__row { display: flex; align-items: center; gap: var(--sp-2); }
.tier-dl__pct { font-size: var(--fs-xs); color: var(--text-2); font-variant-numeric: tabular-nums; }
.tier-dl__meta { font-size: var(--fs-2xs); color: var(--text-3); }
/* 「最后一厘米」5.1：预计剩余时间单独一点颜色，和体积数字分开读 */
.tier-dl__eta { margin-left: var(--sp-2); color: var(--text-2); font-variant-numeric: tabular-nums; }
.tier-dl__err { color: var(--danger-ink); margin-left: var(--sp-2); }
/* 失败行：原因 + 重试/关闭，换行时不挤在一起 */
.tier-dl__fail { display: flex; align-items: center; gap: var(--sp-2); flex-wrap: wrap; font-size: var(--fs-2xs); }
.tier-dl__fail .tier-dl__err { margin-left: 0; line-height: 1.6; }
.tier-actions { display: flex; align-items: center; gap: var(--sp-2); margin-top: auto; flex-wrap: wrap; }
/* v2.4 迁移提示：旧版模型孤儿（换档后不再使用，但不自动删用户文件） */
.tier-legacy { display: flex; align-items: flex-start; gap: var(--sp-1); margin-top: var(--sp-1); padding: var(--sp-1) var(--sp-2); border-radius: var(--r-sm); border: 1px solid var(--warn-line); background: var(--warn-soft); font-size: var(--fs-2xs); color: var(--text-2); line-height: 1.6; }
.tier-legacy__dot { flex: none; width: 8px; height: 8px; margin-top: 5px; border-radius: 50%; background: var(--warn-ink); }
.tier-legacy__text { flex: 1; min-width: 12em; }
.tier-current-tip, .tier-readonly, .tier-pending { display: inline-flex; align-items: center; gap: var(--sp-1); font-size: var(--fs-xs); color: var(--text-3); }
.tier-readonly__help { cursor: help; color: var(--text-mute); }
.tier-dirs { display: flex; align-items: center; gap: var(--sp-2); margin-top: var(--sp-1); padding-top: var(--sp-3); border-top: 1px solid var(--line); font-size: var(--fs-xs); color: var(--text-3); flex-wrap: wrap; }
.tier-dirs__path { font-family: var(--font-mono); color: var(--text-2); word-break: break-all; }
.tier-dir-note { margin-top: var(--sp-2); font-size: var(--fs-2xs); color: var(--text-mute); line-height: 1.7; }

/* ---------- 试玩 + 规格 ---------- */
.hub-grid { display: grid; grid-template-columns: 1.3fr 1fr; gap: var(--sp-4); align-items: start; }
@media (max-width: 980px) { .hub-grid { grid-template-columns: 1fr; } }
.trial-body { display: flex; flex-direction: column; gap: var(--sp-3); }
.trial-actions { display: flex; align-items: center; gap: var(--sp-2); flex-wrap: wrap; }
.trial-hint { font-size: var(--fs-xs); color: var(--text-3); }
.trial-guide { font-size: var(--fs-sm); color: var(--text-3); line-height: 1.6; margin: 0; }
.trial-presets { display: flex; flex-wrap: wrap; gap: var(--sp-2); }
.trial-preset {
  padding: 5px 12px;
  border: 1px solid var(--line-2);
  border-radius: 999px;
  background: var(--card);
  cursor: pointer;
  font-size: var(--fs-sm);
  color: var(--text-2);
  transition: all var(--dur-fast);
}
.trial-preset:hover {
  border-color: var(--accent);
  color: var(--accent);
  background: var(--accent-soft);
}
.trial-output { display: flex; flex-direction: column; gap: var(--sp-2); padding: var(--sp-3); border-radius: var(--r-sm); background: var(--card-2); }
.trial-output__label { display: inline-flex; align-items: center; gap: var(--sp-1); font-size: var(--fs-xs); color: var(--text-3); }
.trial-output__text { font-size: var(--fs-body); color: var(--text-1); line-height: 1.7; white-space: pre-wrap; }
.trial-check { display: flex; align-items: flex-start; gap: var(--sp-1); font-size: var(--fs-xs); line-height: 1.6; }
.trial-check--ok { color: var(--success-ink); }
.trial-check--fail, .trial-check--stop { color: var(--warn-ink); }

.spec-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: var(--sp-3); }
.spec-item { display: flex; flex-direction: column; gap: var(--sp-1); }
.spec-label { font-size: var(--fs-2xs); color: var(--text-3); }
.spec-value { font-size: var(--fs-sm); color: var(--text-1); word-break: break-all; }
.spec-path { margin-top: var(--sp-3); padding-top: var(--sp-3); border-top: 1px solid var(--line); font-size: var(--fs-2xs); color: var(--text-mute); font-family: var(--font-mono); word-break: break-all; }
</style>
