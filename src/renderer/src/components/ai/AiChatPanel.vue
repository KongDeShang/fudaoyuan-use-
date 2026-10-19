/* ==================================================
 * 辅导员工作平台 edu-workbench
 * Copyright © 2026 石家庄铁道大学 机械工程学院 孔德尚
 * 版权所有 · All rights reserved
 * ================================================== */

<template>
  <div class="ai-panel" :class="{ 'ai-panel--compact': compact }">
    <!-- 内容列：整个面板铺满内容区，但**正文**限到 820px 居中。
         包一层而不是给 .chat-messages / .chat-input 各写一遍 max-width：
         分两处写时，输入区那条 border-top 只跨 820，滚动条也会从面板右缘跳到 820 处。 -->
    <div class="chat-inner">
      <!-- 「回答由本机数据算出」这句**整页只说一次**，就这里。
           它以前印在**每一条**回答的头上（.ans-label 里那行字），翻十轮就读十遍，
           而这件事是"这个助手整体的性质"，不是单条答案的信息。
           放面板里而不是 Ai.vue 的页头：同一个面板还会以 `<AiChatPanel compact />`
           出现在右下角抽屉里（440px），放页头的话抽屉那边就成了"每条标识都删了、
           却一句解释也没有"。也**常驻**（不跟欢迎块 `v-if="!messages.length"` 走）——
           重开的会话没有欢迎块，那句说明就没了。
           批次八加了「连接外部网络」开关之后加了"默认"两个字：问答本身确实
           一次网都不发（这是「本机数据算出」的含义，也是下面这些开关管不着的地方），
           但"这个程序绝不联网"从今往后不再是**无条件**为真 —— 下载模型那四件事
           可以联网，只是默认关着。**不要给它加 v-if**：它就是那句"整页只说一次"的
           常驻说明，条件渲染会让重开的会话里这句话消失。 -->
      <div class="chat-authority-note">
        <el-icon><Lock /></el-icon>
        <span>回答都由本机数据算出，默认不联网、不上传</span>
        <el-button
          link
          size="small"
          class="chat-search-toggle"
          :title="searching ? '关闭搜索' : '搜索本次对话'"
          aria-label="搜索本次对话"
          @click="toggleSearch"
        >
          <el-icon><Search /></el-icon>
        </el-button>
      </div>

      <!-- 对话内搜索（回滚/查询/导出里的「查询」）：不新建会话、不改任何数据，
           只在当前会话里按关键词找消息 —— 命中气泡描边、未命中的压暗，
           ↑↓ 或回车在命中之间跳转。清空关键词自动回到普通视图。 -->
      <div v-if="searching" class="chat-search">
        <el-input
          v-model="searchQuery"
          size="small"
          placeholder="搜索本次对话…"
          clearable
          aria-label="搜索本次对话关键词"
          @input="onSearchInput"
          @keyup.enter="nextHit"
          @keyup.esc="searching = false"
        >
          <template #prefix><el-icon><Search /></el-icon></template>
        </el-input>
        <span v-if="searchQuery.trim()" class="chat-search__count">
          {{ hits.length ? `${hitIndex + 1} / ${hits.length}` : '无结果' }}
        </span>
        <el-button
          v-if="searchQuery.trim()" link size="small" :disabled="!hits.length"
          aria-label="上一个匹配" title="上一个匹配" @click="prevHit"
        ><el-icon><ArrowUp /></el-icon></el-button>
        <el-button
          v-if="searchQuery.trim()" link size="small" :disabled="!hits.length"
          aria-label="下一个匹配" title="下一个匹配" @click="nextHit"
        ><el-icon><ArrowDown /></el-icon></el-button>
        <el-button link size="small" aria-label="关闭搜索" @click="searching = false">关闭</el-button>
      </div>

      <!-- 消息列表 -->
      <div class="chat-messages" ref="messagesRef" @scroll="onScroll">
      <!-- 这条会话丢过字（聊满 200 条后最早的被丢掉了）。**必须写在界面上**：
           不写的话，"我明明问过这句"只能靠用户自己怀疑记忆，而这是唯一能解释
           "为什么往上翻不到"的地方。放在列表**顶部**而不是底部 —— 丢的是上面那段。 -->
      <div v-if="activeTruncated" class="chat-truncated">
        <el-icon><InfoFilled /></el-icon>
        <span>这条会话较长，最早的消息已不再保留（对话上限 200 条）。</span>
      </div>

      <div v-if="!messages.length" class="chat-welcome">
        <div class="chat-welcome__title">{{ welcomeGreeting }}</div>
        <div class="chat-welcome__desc">直接问本机数据：学生、成绩、考勤、谈话、预警、待办。</div>
        <div
          v-if="welcomeExamples.length && !proactiveItems.length"
          class="chat-welcome__examples"
          aria-label="试试这样问"
        >
          <button
            v-for="q in welcomeExamples"
            :key="q.text"
            type="button"
            class="chat-welcome__example"
            @click="ask(q.text)"
          >{{ q.label || q.text }}</button>
        </div>
        <div v-if="proactiveItems.length" class="chat-welcome__proactive" aria-label="今天值得关注">
          <div class="chat-welcome__proactive-head">今天值得关注</div>
          <div v-for="item in proactiveItems" :key="item.id" class="chat-welcome__proactive-item">
            <button type="button" class="chat-welcome__proactive-main" @click="ask(item.ask)">
              <span class="chat-welcome__proactive-title">{{ item.title }}</span>
              <span class="chat-welcome__proactive-detail">{{ item.detail }}</span>
            </button>
            <button type="button" class="chat-welcome__proactive-dismiss" @click="dismissProactive(item.id)">
              不再提醒
            </button>
          </div>
        </div>
        <!-- 批次 8：记得上次聊到哪 —— 点一下就接着那个会话 -->
        <button v-if="lastSession" type="button" class="chat-welcome__last" @click="openLastSession">
          上次聊到：{{ lastSession.title }}
        </button>
        <!-- 批次 8：常问记忆外显（只放欢迎块，不往每条回答下面刷） -->
        <div v-if="memoryHint" class="chat-welcome__memory">
          <span>我记得你常关注「{{ memoryHint.value }}」</span>
          <button type="button" class="chat-welcome__memory-link" @click="useMemoryHint">接着问</button>
          <button type="button" class="chat-welcome__memory-link is-quiet" @click="clearMemoryHint">不用记了</button>
        </div>
        <div v-if="noModel" class="chat-welcome__notice">
          <el-icon><InfoFilled /></el-icon>
          <!-- J4：把"能力边界"说在前面 —— 不装模型不等于不能用（规则问答照常），
               下载也不再是"引导里催着做的事"，而是一个随时可以做的升级。 -->
          <strong>不装模型也能用</strong>：学生查询、统计、预警问答由规则引擎直接回答。
          装本地模型后增加：复杂分析、自然语言改数据 —— 随时可在设置里下载；
          <router-link :to="{ path: '/settings', query: { tab: 'profile' } }">
            下载本地模型
          </router-link>
        </div>
      </div>

      <div v-for="msg in messages" :key="msg.id" class="chat-msg" :class="[`chat-msg--${msg.role}`, {
        'chat-msg--hit': isHit(msg),
        'chat-msg--muted': searching && searchQuery.trim() && !isHit(msg)
      }]" :data-mid="msg.id">
        <div class="chat-msg__avatar" :class="`chat-msg__avatar--${msg.role}`">
          <img v-if="msg.role === 'user'" :src="userAvatar" alt="我" class="chat-msg__avatar-img">
          <img v-else :src="AI_AVATAR" alt="AI 助手" class="chat-msg__avatar-img">
        </div>
        <!-- 助手消息两块并列：**权威结论在上、润色在下**。
             上块是数字的唯一来源（本机算法算出，模型只负责"查什么/做什么"，
             见下面的 engine 徽标）；下块是本地模型把同一段结论改写成人话。

             顺序不能倒、更不能让润色覆盖原文：0.5B 实测会把并列句的意思改反
             （"当前有 2 条待跟进，已结案 1 条" → "已结案的 1 条待跟进"），
             而数字全在、子集关系也对、形状正常，**任何校验都判 PASS**。
             既然拦不住，就只能让两块并排、让人自己对照 ——
             所以润色块的标签上写着"仅供参考"，而复制 / 报告页
             一律只取 authority（见 narrate.js 顶部那两条取舍）。 -->
        <div
          v-if="msg.role === 'assistant'"
          class="chat-msg__content"
          :class="{
            'chat-msg__content--reading': readingMessage(msg),
            'chat-msg__content--data': dataWideMessage(msg)
          }"
        >
          <div class="chat-msg__bubble">
          <!-- 气泡右上角只放"这条回答怎么来的"：纠正 / 数据缺口 / 无法确认 / 依据。
               依据入口不从底部再折一层，避免和下一步建议抢同一个位置。 -->
          <div
            v-if="msg.corrected || msg.isEmpty || (msg.isHelp && msg.tierGap) || hasEvidence(msg)"
            class="ans-bubble__meta"
          >
            <span v-if="msg.corrected" class="ans-badge ans-badge--fixed">
              已按档案纠正 {{ msg.corrected }} 处
            </span>
            <span v-else-if="msg.isEmpty" class="ans-badge ans-badge--gap">本机暂无这类记录</span>
            <span v-else-if="msg.isHelp && msg.tierGap" class="ans-badge ans-badge--unknown">这条暂时无法确认</span>
            <button
              v-if="hasEvidence(msg)"
              type="button"
              class="ans-sources-trigger"
              aria-label="打开证据与执行过程"
              @click="openFocus(msg)"
            >
              {{ msg.sources && msg.sources.length ? `依据 ${sourceTotal(msg)} 条` : '证据与过程' }}
            </button>
          </div>
          <div v-if="msg.shown" class="ans-block ans-block--authority">
            <!-- 正文（批次八重排）。三层意思，都在这一小块里：
                 ① **逐行渲染**：`shownLines` 给的是 `msg.shown`（`answerLayout`
                    排版之后的那一份，卡片已经画过的重复行不在里面），第 0 行当提要
                    单独排版（15px/字重 500/最深的字色），其余行是明细（14px/次一档）。
                    以前是一个 `white-space: pre-wrap` 的大块，于是标题、数字、
                    说明全是同一个 14px —— 这正是用户说的"重点不突出"。
                 ② **数字强调**：`richSegments` 把行内**独立的**数字挑出来套
                    `<em class="ans-num">`。「独立」由 `answerLayout.splitNumbers` 判
                    （`90 分` 算、`计算机2班` 里那个 2 不算），判据写在那里。
                 ③ 批次一 1B：正文里的姓名**可点**，点了直接开那个学生的档案。
                    只给「权威结论」这一段加链接，润色段（下面 msg.content）不加 ——
                    润色是模型写的，模型会把名字写错、写串，拿它做链接等于把
                    "点开看看是谁"变成一次赌博。
                 用分段渲染而不是 v-html：结论里带的是学生姓名与备注这类用户数据，
                 拼进 HTML 再解析回来，等于给自己开一条注入口子；分段渲染下
                 每个字都是文本节点，怎么都注入不了（`tests/aiLayout.test.js`
                 里有一条"面板不许出现 v-html"的守卫钉着这件事）。 -->
            <div class="chat-msg__text">
              <div
                v-for="(line, li) in shownLines(msg)"
                :key="li"
                :class="li === 0 ? 'ans-lead' : 'ans-line'"
              >
                <template v-for="(seg, si) in richSegments(line)" :key="si">
                  <a
                    v-if="seg.studentId"
                    v-activate
                    class="name-link"
                    :title="`打开 ${seg.text} 的档案`"
                    @click="goStudent(seg.studentId, seg.text)"
                  >{{ seg.text }}</a>
                  <em v-else-if="seg.num" class="ans-num">{{ seg.text }}</em>
                  <template v-else>{{ seg.text }}</template>
                </template>
              </div>
            </div>

            <!-- 结构化卡片（3c-2）：**同一批数字的另一种摆法**，所以留在权威结论块**里**，
                 不另起一块 —— 它和上面那段文字是同一份计算结果的两个视图。
                 一行行读「1. 张伟 88.5 分 / 2. 李四 88.2 分…」能核对，但看不出形状：
                 「只有 9 月有一根柱子」「两个班差了不到 1 分」这类事，文字里要逐行比才看得见。
                 柱子上的数字直接打印后端给的 text，界面**不自己格式化** ——
                 图和字必须是同一个数（见 answerShape.js 的卡片约定 ①）。 -->
            <div v-if="msg.cards && msg.cards.length" class="ans-cards">
              <!-- 「明细」：给卡片这一组起个名字。以前卡片直接跟在正文后面，
                   没有任何标记说"这以下是同一批数字的图"。只在真有柱子或时间点
                   （`hasDetail`）时印 —— 纯 CSV 卡没有明细可叫，它自己写着行数。 -->
              <div v-if="hasDetail(displayCards(msg))" class="ans-sec">明细</div>
              <div v-for="(c, ci) in displayCards(msg)" :key="ci" class="ans-card">
                <div class="ans-card__head">
                  <!-- 标题与提要同一句话、且整段只有这一张卡时藏起来
                       （`cardTitleRedundant`）—— 那时它纯粹是把上一行又印一遍。
                       `metric`（「平均分」这类度量名）**不跟着藏**：正文里那几行
                       允许被抑制，前提就是卡片把它画出来了（见 answerLayout）。 -->
                  <div v-if="showCardTitle(msg)" class="ans-card__title">{{ c.title }}</div>
                  <span v-if="c.metric" class="ans-card__metric">{{ c.metric }}</span>
                </div>

                <div v-if="c.kind === 'bars'" class="ans-card__bars" :class="barClass(c)">
                  <div v-for="(r, ri) in bubbleBars(c)" :key="ri" class="ans-card__row">
                    <!-- 名次列。排名卡片才画（`renderRank` 逐行带了 `rank`）；
                        `answerLayout` 正是靠"卡片画了名次"才敢把正文里那个
                        `1. ` 一起省掉 —— 少画一列，屏幕上就会少一个名次。 -->
                    <span v-if="r.rank != null" class="ans-card__rank">{{ r.rank }}</span>
                    <span class="ans-card__label" :title="r.label">
                      <span class="ans-card__name">{{ r.label }}</span>
                      <!-- 样本量（「3 个班」）。同样是抑制正文那一行的前提条件之一。 -->
                      <span v-if="r.meta" class="ans-card__meta">{{ r.meta }}</span>
                    </span>
                    <span class="ans-card__track">
                      <span class="ans-card__fill" :style="{ width: barWidth(bubbleBars(c), r.value) }" />
                    </span>
                    <span class="ans-card__num">{{ r.text }}</span>
                  </div>
                </div>

                <div v-else-if="c.kind === 'trend'" class="ans-card__cols">
                  <div v-for="(p, pi) in bubblePoints(c)" :key="pi" class="ans-card__col">
                    <span
                      class="ans-card__colbar"
                      :style="{ height: colHeight(bubblePoints(c), p.value) }"
                      :title="p.label + ' ' + p.text"
                    />
                    <span class="ans-card__collabel">{{ shortLabel(p.label) }}</span>
                  </div>
                </div>

                <!-- 模块导出的完整 CSV：正文里只有 6 行预览，剩下的几百行在报告页。
                     气泡里**不画**那份 CSV（几十万字符会把消息区拖死），
                     但要说清"去哪看、有多少行"—— 只留一张空卡片等于没说。 -->
                <div v-else-if="c.kind === 'csv'" class="ans-card__csv">
                  <span class="ans-card__csv-rows">完整 CSV · {{ c.rows }} 行</span>
                  <span class="ans-card__csv-hint">点下面的「导出报告页」，在浏览器里整段复制到表格软件</span>
                </div>

                <div v-if="c.delta" class="ans-card__delta">{{ c.delta }}</div>
                <div v-if="c.note" class="ans-card__note">{{ c.note }}</div>
                <div v-if="bubbleNote(c)" class="ans-card__note">{{ bubbleNote(c) }}</div>
              </div>
            </div>

            <!-- P5 数字口径说明：统计数字是"怎么算出来的"要在数字旁边讲清楚。
                 权威结论由本机算法算出，口径与成绩页/制度一致；这里按结论中出现的
                 关键词挂对应口径卡（hover/点击可看）。纯展示层，不改变任何数字。 -->
            <div v-if="caliberNotes(msg).length" class="ans-caliber">
              <span class="ans-caliber__label">数字口径</span>
              <el-popover
                v-for="n in caliberNotes(msg)"
                :key="n.key"
                placement="top"
                :width="280"
                trigger="hover"
                popper-class="ans-caliber__popper"
              >
                <template #reference>
                  <span class="ans-caliber__chip">ⓘ {{ n.key }}</span>
                </template>
                <div class="ans-caliber__body">{{ n.note }}</div>
              </el-popover>
            </div>
          </div>

          <!-- 叙述层（本地模型润色）。三态由 msg.narration 驱动：
                 running → 只画一个转圈；done → 润色正文；none → 只剩下面那条原因。
               **running 期间不显示半截文本**：生成完还要过数字/形状/复读三道校验，
               没过就得把已经显示出去的字收回来 —— 那是"假装成功"的另一种写法，
               所以这里等到整段通过才渲染（见 narrate.js 的 narrateConclusion 注释）。
               失败原因（narrationLabel）单独一行，用中性色而不是红色：
               这不是错误，是"这次没轮到它"，结论本身照常可用。 -->
          <!-- 人话占主位时（档位 ≥4B 且这段过了核对），原来的结论收进这里 ——
               想核对数字就点开，不点开也不碍事。复制/导出/报告页读的仍是那份原文。 -->
          <details v-if="msg.originalShown" class="ans-original">
            <summary>看具体数字</summary>
            <div class="chat-msg__text ans-original__body">{{ msg.originalShown }}</div>
          </details>

          <div v-if="msg.narration === 'running'" class="ans-block ans-block--narration">
            <div class="ans-label">
              <el-icon class="ans-spin"><Loading /></el-icon>
              <span>正在把这段说得更顺…</span>
              <!-- 就地把这一条停掉：润色要数秒，而结论在上一条块里已经能用了，
                   用户不必为此等完（停止后这里会换成一句"已停止本地改写"）。 -->
              <el-button link size="small" class="ans-stop" @click="onStop">停止</el-button>
            </div>
          </div>

          <div
            v-else-if="msg.narration === 'done' && msg.content && !msg.originalShown"
            class="ans-block ans-block--narration"
          >
            <div class="ans-label">
              <el-icon><MagicStick /></el-icon>
              <span>换一种说法</span>
            </div>
            <div class="chat-msg__text">{{ displayText(msg.content) }}</div>
          </div>

          <div v-if="msg.narrationLabel" class="chat-msg__note ans-narration-note">
            <el-icon><InfoFilled /></el-icon>
            <span>{{ msg.narrationLabel }}</span>
          </div>

          <!-- 这一条结论对应的页面入口（批次 7：收成气泡右下角一个极小 ↗，
               正文里不再摆一排"相关页面"）。
               每一条意图都在算 refs，以前模板里 0 处使用 —— 用户看完数字想去看明细，
               只能自己到侧边栏找。refs 由 answer.js 给出，指向的都是真实注册过的路由。
               批次一之后 refs 分三种，点法各不相同（见 goRef）：
                 · 带 studentId 的 → 就地开那个学生的档案抽屉，**不跳页**；
                 · 带 className 的 → 跳到目标页并让它按 query 展开这个班；
                 · 其余（栏目入口）→ 照旧 router-link。 -->
          <div v-if="panelRefs(msg).length" class="ans-refs-hover">
            <button type="button" class="ans-refs-hover__btn" aria-label="相关页面" title="相关页面">↗</button>
            <div class="ans-refs-hover__list">
              <template v-for="r in panelRefs(msg)" :key="refKey(r)">
                <a
                  v-if="r.studentId"
                  v-activate
                  class="ans-refs-hover__link"
                  @click="goRef(r)"
                >{{ r.label }}</a>
                <router-link
                  v-else
                  :to="r.query ? { path: r.route, query: r.query } : r.route"
                  class="ans-refs-hover__link"
                >{{ r.label }}</router-link>
              </template>
            </div>
          </div>

          <!-- AI 写提案确认卡（writeConfirm 链路）：
               模型/规则层**只提议、不落库** —— 用户点了「确认写入」才真的写。
               卡片上把"这次要写什么"列成 原值→新值，让用户在不离开聊天的前提下
               看清改动再决定。状态徽标随队列驱动（done/cancelled/invalid）。
               提案只在当下可确认；会话重启后读回来的历史提案一律只读展示。
               批量录入（任务 6）：一句话拆出多条写操作时挂 writeProposals 数组，
               逐条渲染确认卡，每张卡独立确认/取消。 -->
          <template v-if="msg.writeProposals && msg.writeProposals.length">
            <div
              v-for="wp in msg.writeProposals"
              :key="wp.id"
              class="write-card"
              :class="`write-card--${writeCardStatus(msg, wp)}`"
            >
              <div class="write-card__head">
                <el-icon><EditPen /></el-icon>
                <span>{{ wp.title }}</span>
                <span class="write-card__badge">{{ writeStatusText(writeCardStatus(msg, wp)) }}</span>
              </div>
            <div class="write-card__meta">
              <span>对象：{{ wp.targetLabel || '本机数据' }}</span>
              <span>影响：{{ wp.impact || 1 }} {{ wp.impactUnit || '条记录' }}</span>
              <span v-if="wp.riskText" class="write-card__risk">{{ wp.riskText }}</span>
            </div>
              <div class="write-card__rows">
                <div v-for="(d, di) in wp.diff" :key="di" class="write-card__row">
                  <span class="write-card__field">{{ d.label }}</span>
                  <span class="write-card__old">{{ d.old }}</span>
                  <span class="write-card__arrow">→</span>
                  <span class="write-card__new">{{ d.new }}</span>
                </div>
              </div>
              <div v-if="wp.status === 'pending'" class="write-card__actions">
                <el-button
                  type="primary"
                  size="small"
                  :disabled="busy || !writePending(wp.id)"
                  @click="confirmProposal(msg, wp)"
                >确认写入</el-button>
                <el-button
                  size="small"
                  :disabled="busy || !writePending(wp.id)"
                  @click="cancelProposal(msg, wp)"
                >取消</el-button>
              </div>
              <div v-else-if="wp.status === 'done'" class="write-card__actions">
                <el-button size="small" @click="rollbackProposal(msg, wp)">撤销这条</el-button>
              </div>
            </div>
          </template>
          <div v-else-if="msg.writeProposal" class="write-card" :class="`write-card--${writeCardStatus(msg)}`">
            <div class="write-card__head">
              <el-icon><EditPen /></el-icon>
              <span>{{ msg.writeProposal.title }}</span>
              <span class="write-card__badge">{{ writeStatusText(writeCardStatus(msg)) }}</span>
            </div>
            <div class="write-card__meta">
              <span>对象：{{ msg.writeProposal.targetLabel || '本机数据' }}</span>
              <span>影响：{{ msg.writeProposal.impact || 1 }} {{ msg.writeProposal.impactUnit || '条记录' }}</span>
              <span v-if="msg.writeProposal.riskText" class="write-card__risk">{{ msg.writeProposal.riskText }}</span>
            </div>
            <div class="write-card__rows">
              <div v-for="(d, di) in msg.writeProposal.diff" :key="di" class="write-card__row">
                <span class="write-card__field">{{ d.label }}</span>
                <span class="write-card__old">{{ d.old }}</span>
                <span class="write-card__arrow">→</span>
                <span class="write-card__new">{{ d.new }}</span>
              </div>
            </div>
            <div v-if="msg.writeProposal.status === 'pending'" class="write-card__actions">
              <el-button
                type="primary"
                size="small"
                :disabled="busy || !writePending(msg.writeProposal.id)"
                @click="confirmProposal(msg)"
              >确认写入</el-button>
              <el-button
                size="small"
                :disabled="busy || !writePending(msg.writeProposal.id)"
                @click="cancelProposal(msg)"
              >取消</el-button>
            </div>
            <div v-else-if="msg.writeProposal.status === 'done'" class="write-card__actions">
              <el-button size="small" @click="rollbackProposal(msg)">撤销这条</el-button>
            </div>
          </div>

          <!-- 下一步建议（批次 7 + Phase 18 F4）：只留一条淡字，不再有「更多」。
               相关页面已经收进右下角 ↗，不占正文。 -->
          <div
            v-if="nextStepsOf(msg).length && !msg.failure && !msg.partial && !msg.tierGap"
            class="ans-next"
          >
            <span class="ans-next__label">下一步建议</span>
            <button
              type="button"
              class="ans-next__link"
              :disabled="busy"
              @click="runNextStep(msg, nextStepsOf(msg)[0])"
            >↳ {{ nextStepsOf(msg)[0].label }}</button>
          </div>

          <!-- 答不上来时指向档位：话术由 answerBuilders 的 tierGapLines 给
               （「太复杂的问题，当前档位回复不了」），这里只给出口。
               判据用 msg.tierGap 而**不是** msg.isHelp：`answer.id === 'help'`
               是过载的 —— 写操作参数不全时（chatSession 里那条「这条记录提不出完整
               信息」）也是 'help'，那种气泡该说的是"把这句话说全"，不是介绍档位。
               ⚠️ 点它会用**系统浏览器**打开产品推广页（landing，GitHub Pages）。
               自动化探针里不要点它。 -->
          <!-- 出口给哪一个，由**话术层**算出来（msg.tierGapAction）：
                 · 'download' —— 本机装的模型比这一档允许的小（真机上最常见）：
                   去设置里下载就能解决，**不用花钱**，所以走应用内跳转；
                 · 其余（含本次改动前存下来的老会话没有这个字段）—— 档位确实到顶了：
                   走产品页看档位对比（系统浏览器）。
               ⚠️ 默认落在"看档位对比"上是有意的：老会话正文里写的正是
               「升级到X就能下载更大的模型」，给它配下载按钮会文不对题。
               判据用 msg.tierGap 而**不是** msg.isHelp：`answer.id === 'help'`
               是过载的 —— 写操作参数不全时也是 'help'，那种气泡该说的是"把这句话
               说全"，不是介绍档位。
               ⚠️ 'upgrade' 那条会用**系统浏览器**打开产品推广页（landing，GitHub Pages）。
               自动化探针里不要点它。 -->
          <div v-if="msg.tierGap && !msg.failure" class="ans-tier-hint">
            <span v-if="msg.tierGapNote" class="ans-tier-hint__note">{{ msg.tierGapNote }}</span>
            <el-button
              v-if="msg.tierGapAction === 'download'"
              link
              size="small"
              class="ans-tier-hint__link"
              @click="goDownloadModel"
            >
              换更强的本地模型 →
            </el-button>
            <el-button v-else link size="small" class="ans-tier-hint__link" @click="showTierDoc">看档位对比 →</el-button>
          </div>

          <!-- 回退/停止的如实说明。空串表示不必提示（浏览器预览、没什么可润色）。 -->
          <div v-if="msg.note && !msg.failure" class="chat-msg__note">
            <el-icon><InfoFilled /></el-icon>{{ msg.note }}
          </div>
          <div v-if="msg.failure" class="ans-failure">
            <el-icon><InfoFilled /></el-icon>
            <template v-if="msg.failure.draft">
              <!-- 空回答不原样重发：把原问题预填回输入框，用户改一句再发。 -->
              <span class="ans-failure__detail">{{ msg.failure.detail }}</span>
              <el-button
                v-if="msg.failure.actionLabel"
                link
                size="small"
                :disabled="busy"
                @click="draftRetry(msg)"
              >{{ msg.failure.actionLabel }}</el-button>
            </template>
            <template v-else>
              <span class="ans-failure__title">{{ msg.failure.title }}</span>
              <span class="ans-failure__detail">{{ msg.failure.detail }}</span>
              <el-button
                v-if="msg.failure.retryable"
                link
                size="small"
                :disabled="busy"
                @click="retryMessage(msg)"
              >{{ msg.failure.actionLabel || '重试' }}</el-button>
              <span v-else-if="msg.failure.actionLabel" class="ans-failure__action">
                下一步：{{ msg.failure.actionLabel }}
              </span>
            </template>
          </div>
          <!-- 复制只留一枚小图标，放在气泡右下角；文字留给读屏。 -->
          <button
            v-if="msg.shown || msg.authority"
            type="button"
            class="ans-copy-btn"
            aria-label="复制"
            title="复制"
            @click="copyAnswer(msg)"
          >
            <el-icon><DocumentCopy /></el-icon>
          </button>
          </div>

          <div class="chat-msg__foot">
            <div class="chat-msg__tools">
              <!-- 意外失败（规则层统计出错）的那一条：用当时那句原问题再问一次。 -->
              <el-button v-if="msg.error" link size="small" :disabled="busy" @click="retryMessage(msg)">
                <el-icon><RefreshRight /></el-icon> 重试
              </el-button>
              <el-button v-if="msg.truncated" link size="small" :disabled="busy" @click="continueMessage(msg)">
                <el-icon><ArrowRight /></el-icon> 继续写
              </el-button>
              <!-- 批次 5：报告 / 回滚收进「⋯」下拉 —— 常驻一排太吵。
                   「转成待办」已按用户口径移除。 -->
              <el-dropdown
                v-if="wantsReport(msg) || rollbackable(msg)"
                trigger="click"
                @command="(cmd) => onToolCommand(cmd, msg)"
              >
                <el-button link size="small" aria-label="更多操作" title="更多操作">⋯</el-button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item v-if="wantsReport(msg)" command="report">
                      <el-icon><Document /></el-icon> 查看完整报告
                    </el-dropdown-item>
                    <el-dropdown-item v-if="rollbackable(msg)" command="rollback">
                      <el-icon><Back /></el-icon> 回滚到此
                    </el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </div>
            <div class="chat-msg__time">{{ msg.time }}</div>
          </div>
        </div>

        <!-- 用户消息：还是原来那个单气泡 -->
        <div v-else class="chat-msg__content">
          <div class="chat-msg__text">{{ displayText(msg.content) }}</div>
          <div class="chat-msg__time">{{ msg.time }}</div>
        </div>
      </div>

      <div v-if="busy" class="chat-msg chat-msg--assistant">
        <div class="chat-msg__avatar chat-msg__avatar--assistant">
        <img :src="AI_AVATAR" alt="AI 助手" class="chat-msg__avatar-img">
      </div>

        <div class="chat-msg__content">
          <!-- 批次 3b：回答正文边生成边显示。写清"完成后会核对"——
               这段是**生成中**的临时展示，最终答案仍会过护栏再定型。 -->
          <div v-if="liveAnswer" class="ans-live">
            <div class="ans-live__label">正在生成，完成后会核对</div>
            <div class="ans-live__text">{{ liveAnswer }}</div>
          </div>
          <div class="typing-indicator" role="status" aria-live="polite">
            <span class="typing-indicator__text">{{ waiting.text }}</span>
            <span class="typing-indicator__dots" aria-hidden="true">
              <span></span><span></span><span></span>
            </span>
          </div>
        </div>
      </div>

      <!-- 答案工作台：宽屏右侧抽屉，窄屏底部抽屉。只承载证据、执行过程与页面入口，
           不复制整段对话正文，关闭后仍停在原会话位置。 -->
      <el-drawer
        v-model="focusOpen"
        :direction="focusDrawerDirection"
        :size="focusDrawerSize"
        :with-header="false"
        append-to-body
        destroy-on-close
        class="ai-evidence-drawer"
      >
        <div class="ans-workbench" role="dialog" aria-label="证据与执行过程">
          <div class="ans-workbench__head">
            <div>
              <div class="ans-workbench__eyebrow">答案工作台</div>
              <div class="ans-workbench__title">{{ focusQuestion }}</div>
            </div>
            <button type="button" class="ans-workbench__close" aria-label="关闭证据面板" @click="focusOpen = false">
              <el-icon><Close /></el-icon>
            </button>
          </div>

          <section v-if="focusMsg && focusMsg.sources && focusMsg.sources.length" class="ans-workbench__section">
            <div class="ans-workbench__section-title">依据</div>
            <div v-for="s in focusMsg.sources" :key="s.label" class="ans-sources__group">
              <div class="ans-sources__item">{{ s.label }} · {{ s.count }} 条</div>
              <ul v-if="s.items && s.items.length" class="ans-sources__snippets">
                <li v-for="(t, i) in s.items" :key="i">{{ t }}</li>
              </ul>
            </div>
          </section>

          <section v-if="focusMsg && focusMsg.trace && focusMsg.trace.length" class="ans-workbench__section">
            <div class="ans-workbench__section-title">执行过程</div>
            <AgentTracePanel :trace="displayTrace(focusMsg)" :source="focusMsg.traceSource || 'rule'" />
          </section>

          <section v-if="focusMsg && panelRefs(focusMsg).length" class="ans-workbench__section">
            <div class="ans-workbench__section-title">相关页面</div>
            <div class="ans-workbench__links">
              <template v-for="r in panelRefs(focusMsg)" :key="refKey(r)">
                <a v-if="r.studentId" v-activate class="ans-workbench__link" @click="goRef(r)">{{ r.label }}</a>
                <router-link
                  v-else
                  v-activate
                  :to="r.query ? { path: r.route, query: r.query } : r.route"
                  class="ans-workbench__link"
                  @click="focusOpen = false"
                >{{ r.label }}</router-link>
              </template>
            </div>
          </section>

          <div v-if="!hasEvidence(focusMsg)" class="ans-workbench__empty">
            这条回答没有额外的证据或页面入口。
          </div>
        </div>
      </el-drawer>

      <!-- 滚离底部时回到最新：对话永远"停在最新的位置"，但用户往上翻读历史时
           不被新消息拽走 —— 给一枚可点的「最新」浮标，想看最新点一下就到。 -->
      <button v-if="!atBottom && messages.length" class="chat-jump-latest" @click="scrollToBottom()">
        <el-icon><ArrowDown /></el-icon> 最新
      </button>
    </div>

    <!-- 输入区 -->
    <div class="chat-input">
      <!-- 当前工作范围：放在输入框上方，用户打字时能直接看到 AI 会按哪个班/学期理解。 -->
      <div class="chat-context">
        <span class="chat-context__label">当前范围</span>
        <button
          v-if="hasClassScope"
          type="button"
          class="chat-context__class"
          title="切回全部班级"
          @click="clearWorkspaceClass"
        >{{ workspaceClass }}</button>
        <span v-else class="chat-context__class is-all">全部班级</span>
        <span class="chat-context__sep">·</span>
        <span class="chat-context__term">{{ workspaceSemester || '未设置学期' }}</span>
        <span v-if="contextStudent" class="chat-context__student">· {{ contextStudent.name }}</span>
        <button
          v-if="lastTask"
          type="button"
          class="chat-context__continue"
          :title="`继续：${lastTask.question}`"
          @click="continueTask"
        >继续上次</button>
        <span class="chat-context__hint">AI 按这个范围理解「这个班 / 他」</span>
      </div>
      <div class="chat-input__status">
        <button
          type="button"
          class="chat-input__length"
          :aria-label="`回答长度：${answerLengthLabel}，点击切换`"
          :title="`回答长度：${answerLengthLabel}，点击切换`"
          @click="cycleAnswerLength"
        >
          <span class="chat-input__length-key">回答</span>
          <span>{{ answerLengthLabel }}</span>
        </button>
        <span class="chat-input__right">
          <span class="chat-input__model">{{ llmTag.text }}</span>
          <span v-if="generating" class="chat-input__generating">正在生成…</span>
        </span>
      </div>
      <el-input
        ref="inputRef"
        v-model="inputText"
        type="textarea"
        :rows="compact ? 1 : 2"
        placeholder="输入问题… (Enter 发送)"
        aria-label="给 AI 助手提问"
        @keydown="handleKeydown"
        :disabled="busy"
      />
      <div class="chat-input__actions">
        <div class="chat-input__buttons">
          <!-- 停止：只在真的有东西在生成时出现（模型规划 / 结论上屏 / 本地改写）。
               它不等于"取消这一问" —— 结论通常已经算好，停止是让它立刻整段显示，
               并把还在跑的本地改写真的中止掉。没有它之前，用户唯一的办法是
               盯着一个禁用的发送按钮等完，慢机器上一等就是十几秒。 -->
          <el-button v-if="generating" @click="onStop">
            <el-icon><VideoPause /></el-icon> 停止
          </el-button>
          <el-button
            type="primary"
            :disabled="!inputText.trim() || busy"
            @click="send()"
          >
            <el-icon><Promotion /></el-icon> 发送
          </el-button>
        </div>
      </div>
    </div>
    </div>
  </div>
</template>

<script setup>
/**
 * 聊天面板：**AI 助手页与全局抽屉共用同一份界面**。
 *
 * 状态与流程都在 utils/ai/chatSession.js（模块级单例），这里只做两件事：
 * 把它画出来、把"当前页面"这个信息喂给它。之所以能这样切，是因为会话数据
 * 本来就不属于某个视图 —— 用户不会认为"切到成绩页之后刚才的对话就是另一场"。
 */
import { ref, computed, watch, watchEffect, onMounted, onUnmounted, nextTick } from 'vue'

import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '../../stores/appStore'
import { avatarFor, AI_AVATAR } from '../../utils/avatar'
import { useFeature } from '../../features/useFeature'
import { buildNameIndex, linkifyNames } from '../../utils/ai/studentRefs'
import {
  messages, inputText, busy, noModel, activeTruncated, generating,
  waitPhase, busySince, llmState, llmTag, liveThinking, liveAnswer, liveProgress,
  sendMessage, quickAsk, sendLens, copyAnswer, initSession, refreshModelPresence,
  confirmWriteProposal, cancelWriteProposal, rollbackWriteProposal, writePending,
  stopGenerating, materializeReportCards, rollbackTo, continueMessage, openSession,
  setAiContext, lastTask, continueLastTask
} from '../../utils/ai/chatSession'
import { waitingStatus } from '../../utils/ai/waitingStatus'
import { getAnswerLength, setAnswerLength } from '../../utils/ai/answerLength'
import { ElMessage, ElMessageBox } from 'element-plus'
import { quickAsksFor, DEFAULT_QUICK_ASKS, QUICK_ASK_LIMIT } from '../../utils/ai/pageContext'
import { buildProactiveSuggestions, dismissSuggestion } from '../../utils/ai/proactiveSuggest'
import { shapeLenses, bubbleBars, bubblePoints, bubbleNote } from '../../utils/ai/answerShape'
import { splitNumbers, cardTitleRedundant, hasDetail } from '../../utils/ai/answerLayout'
import { buildHtmlReport, wantsReport } from '../../utils/ai/htmlReport'
import { openReportNative } from '../../utils/ebridge'
import { LANDING_URL } from '../../utils/version'
import { useTierStore } from '../../features/tierStore'
// 批次 8：开场「上次聊到」与常问记忆外显
import { loadSessions } from '../../utils/ai/conversation'
import { readMemory, forget, writeMemory } from '../../utils/ai/memory'
// 推理过程面板（第 3 期收尾）：已抽成独立组件 —— 它只认一个 prop，
// 于是能**不带任何 mock** 挂起来测（AiChatPanel 自己要拖进路由/store/element-plus 一大串）
import AgentTracePanel from './AgentTracePanel.vue'
// 演示模式脱敏（第 6 期）：报告页是「离开界面」的出口之一
import { demoNamesOf, maskTextForDemo, maskStringsForDemo } from '../../utils/demoMask'
import { useWorkspaceContext } from '../../utils/workspaceContext'


defineProps({
  /** 抽屉里的窄面板：气泡更宽、欢迎块更小、输入框一行 */
  compact: { type: Boolean, default: false }
})

const route = useRoute()
const router = useRouter()
const store = useAppStore()
const proactiveItems = computed(() => buildProactiveSuggestions(store, {
  dismissed: store.settings?.proactiveDismissed || []
}))
function dismissProactive(id) {
  store.settings = {
    ...store.settings,
    proactiveDismissed: dismissSuggestion(store.settings?.proactiveDismissed, id)
  }
  store.markDirty('settings')
}
const workspace = useWorkspaceContext()
const workspaceClass = workspace.className
const workspaceSemester = workspace.semesterLabel
const hasClassScope = workspace.hasClassScope
/** 用户（辅导员）动画头像：按「设置 → 基本信息 → 性别」区分男女，默认男 */
const userAvatar = computed(() => avatarFor(store.settings?.userGender))
const messagesRef = ref(null)
const inputRef = ref(null)
const answerLength = ref(getAnswerLength())
const answerLengthLabel = computed(() => ({
  short: '快答',
  standard: '标准',
  detailed: '细看'
})[answerLength.value] || '标准')
function cycleAnswerLength() {
  const order = ['short', 'standard', 'detailed']
  const next = order[(order.indexOf(answerLength.value) + 1) % order.length]
  answerLength.value = setAnswerLength(next)
}
const focusOpen = ref(false)
const focusMsg = ref(null)
const focusDrawerDirection = ref('rtl')
const focusDrawerSize = ref('720px')
const focusQuestion = computed(() => String(focusMsg.value?.question || '这次回答的依据'))
function openFocus(msg) {
  focusMsg.value = msg || null
  const narrow = typeof window !== 'undefined' && Number(window.innerWidth) < 900
  focusDrawerDirection.value = narrow ? 'btt' : 'rtl'
  focusDrawerSize.value = narrow ? '78%' : '720px'
  focusOpen.value = true
}
/**
 * 当前学生：优先读路由里的 profile（学生档案页），其次读 student 查询参数。
 * 抽屉里没有路由参数时就是空 —— 不猜"上一条聊到的学生"。
 */
const contextStudent = computed(() => {
  const id = String(route.query.profile || '')
  if (id) {
    return (store.students || []).find(s => String(s.id) === id) || null
  }
  const name = String(route.query.student || '')
  if (name) return store.studentByName?.(name) || (store.students || []).find(s => s.name === name) || null
  return null
})

watchEffect(() => {
  const patch = {
    className: workspaceClass.value,
    semesterLabel: workspaceSemester.value,
    page: route.path
  }
  // 没有当前学生时**不要写空串**：恢复会话时刚读回来的「上次那个学生」
  // 会被这一下抹掉，用户再说「他」就指代不到了。
  if (contextStudent.value) {
    patch.studentId = contextStudent.value.id
    patch.studentName = contextStudent.value.name
  }
  setAiContext(patch)
})
/**
 * 当前档位（基础版/标准版/…）。**只在这里读**，读出来随每次提问交给 chatSession ——
 * 那一层刻意不认识任何 store（它的文件头写着"不认识任何业务口径"），而且
 * tests/stopGeneration.test.js 只 mock 了 appStore、没 setActivePinia，
 * 一旦 chatSession 里调 useTierStore() 就会抛 "getActivePinia was called with no
 * active Pinia"，把一整片用例带红。界面这一层读 store 是安全的。
 */
const tier = useTierStore()

/* ── 批次一：精准跳转 ────────────────────────────────────────────
 * 结论里提到的学生和班级可以直接点开。开关是 `ai.precisionJump`（标准版+），
 * 关掉时的降级策略是 **hide** —— 但"藏起来"藏的是**这一批新加的东西**，
 * 不是那些本来就有的入口：批次一之前 refs 里那条笼统的「学生档案」必须还在，
 * 否则用户升不升级都少了一个入口，那是把旧功能拿来当人质。见 panelRefs。
 */
const preciseJump = useFeature('ai.precisionJump')

/* ── 批次二：智能推荐问法 ────────────────────────────────────────
 * 开关是 `ai.smartRecommend`（标准版+），降级策略是 **hide** ——
 * 关掉之后这一排按钮**原样还在**（它本来就是老功能），只是不再按数据和时间
 * 挑拣：该有的问法一条不少，只是可能点下去是"暂无记录"。这就是升级前那个样子。
 */
const smartRecommend = useFeature('ai.smartRecommend')

/** 姓名 → 学生。走 store.studentNames（长的在前）与 store.studentByName（一处真相） */
const nameIndex = computed(() => buildNameIndex(store.studentNames, n => store.studentByName(n)))

/**
 * 一段文字按"普通片段 / 某个学生"切段（1B）。拼起来逐字等于入参 ——
 * 这一点有 linkifyNames 的用例钉着。**取哪一段文字由调用方给**：
 * 以前这里写死读 `msg.authority`，现在正文是逐行渲染的（批次八），
 * 每一行各自过一遍。
 */
function linkSegments(text) {
  const s = String(text == null ? '' : text)
  if (!s) return []
  const idx = nameIndex.value
  if (!preciseJump.ok.value || !idx.names.length) return [{ text: s }]
  return linkifyNames(s, idx).map(seg =>
    seg.student && seg.student.id
      ? { text: seg.text, studentId: String(seg.student.id), studentName: seg.text }
      : { text: seg.text }
  )
}

/**
 * 一行文字切成三种片段：姓名（可点） / 强调的数字 / 普通文字。拼起来逐字等于入参。
 *
 * 两把尺子叠着用，**顺序有讲究**：先切姓名，再在"非姓名"的片段里切数字。
 * 反过来的话，名字里的数字会被拆开 —— `24机械1班` 会被切成 `24` + `机械1班`，
 * 一个链接变成两半（数字那半没有 studentId，点不动）。
 */
function richSegments(text) {
  const out = []
  for (const seg of linkSegments(text)) {
    if (seg.studentId) {
      out.push({ text: seg.text, num: false, studentId: seg.studentId })
      continue
    }
    for (const p of splitNumbers(seg.text)) out.push({ text: p.text, num: p.num, studentId: '' })
  }
  return out
}

/**
 * 结论块里**要打出来的**那几行。第 0 行是提要，其余是明细（排版规则见
 * `answerLayout.displayText` —— 卡片已经画过的重复行不在 `msg.shown` 里）。
 *
 * 读的是 `msg.shown` 而**不是** `msg.authority`：后者是全文，给复制/报告/转待办用。
 * 打字机打的也是 `shown`，所以不存在"打完字再塌一下"。
 */
/**
 * 演示模式的**显示投影**（第 6 期）。
 *
 * 刻意放在渲染这一层、而不是构造消息时：`msg.authority`（权威结论全文）
 * **一个字都不动** —— 它只被写一次，报告页与导出各自按需打码，这条不变式不能破。
 *
 * 为什么是一个投影，而不是「在渲染文字那里加一行」：气泡里的姓名不止在正文里 ——
 * 卡片标签、润色段、推理过程、复制按钮，五条路都会带出去。
 * **只堵一条比不堵更危险**：它看起来受保护了，实际还在漏。
 */
const demoNames = computed(() => demoNamesOf(store))
function displayText (s) { return demoNames.value.length ? maskTextForDemo(s, demoNames.value) : s }
function displayValue (v) { return demoNames.value.length ? maskStringsForDemo(v, demoNames.value) : v }
/** 卡片整棵打码：标题、度量名、标签、提要都在里面（柱子高度那些数字不受影响） */
function displayCards (msg) { return displayValue((msg && msg.cards) || []) }
function displayTrace (msg) { return displayValue((msg && msg.trace) || []) }

function shownLines(msg) {
  // 打码在切段之前：于是被打了码的姓名不会变成可点链接（点开会是真实学生）
  return String((msg && msg.shown) || '').split('\n').map(displayText)
}

/**
 * 卡片标题该不该画。`cardTitleRedundant` 只在"整段只有一张卡片、且标题就是提要"
 * 时为真 —— 那是唯一一种"标题纯属把上一行又印一遍"的情形，此时才藏。
 * 所以这个判断与是哪一张卡片无关（多卡片时它恒为假），模板里直接传 `msg`。
 */
function showCardTitle(msg) {
  return !cardTitleRedundant(displayText((msg && msg.shown) || ''), displayCards(msg))
}

function goStudent(id) {
  if (!id) return
  store.openGlobalProfile(String(id))
}

/** 入口去重键：同一个 label 下可能挂着不同的学生/班级，按 route 去重会吃掉一个 */
function refKey(r) {
  return `${r.route}|${r.label}|${r.studentId || ''}|${r.className || ''}`
}

/**
 * 开关关掉时要把 refs **降级**回批次一之前的样子，而不是滤掉。
 * 学生入口 → 那条笼统的「学生档案」；班级入口 → 同一条（route 一样）去重后只剩一条。
 */
function readingMessage(msg) {
  if (!msg) return false
  const length = String(msg.authority || msg.shown || '').length
  const structured = (Array.isArray(msg.cards) && msg.cards.length > 0) ||
    (Array.isArray(msg.sources) && msg.sources.length > 0) ||
    (Array.isArray(msg.trace) && msg.trace.length > 2)
  // 短寒暄、单句失败引导不套面板；只要有多段、数字卡或证据，就进入轻阅读面板。
  return structured || length >= 120
}

function dataWideMessage(msg) {
  if (!msg) return false
  return (Array.isArray(msg.cards) && msg.cards.length > 0) ||
    (Array.isArray(msg.sources) && msg.sources.length > 0) ||
    String(msg.authority || msg.shown || '').length >= 300
}

function hasEvidence(msg) {
  if (!msg) return false
  return (Array.isArray(msg.sources) && msg.sources.length > 0) ||
    (Array.isArray(msg.trace) && msg.trace.length > 0) ||
    (Array.isArray(msg.refs) && msg.refs.length > 0)
}

function panelRefs(msg) {
  const list = Array.isArray(msg && msg.refs) ? msg.refs : []
  if (preciseJump.ok.value) return list
  const out = []
  for (const r of list) {
    if (!r.studentId && !r.className) { out.push(r); continue }
    if (!out.some(x => x.route === r.route && !x.studentId && !x.className)) {
      out.push({ label: '学生档案', route: r.route })
    }
  }
  return out
}

/** 点一个入口：带学生身份的就地开抽屉（不跳页），带班级的让目标页按 query 展开 */
function goRef(r) {
  if (!r) return
  if (r.studentId) { store.openGlobalProfile(String(r.studentId), r.section || ''); return }
  if (r.route) router.push(r.query ? { path: r.route, query: r.query } : r.route)
}

/* ── 卡片柱子的长度（3c-2）──────────────────────────────────────
 * 一律**从 0 起算**，不做"从最小值起算"的放大：两个班 79.2 / 80 分画出来
 * 几乎一样长，这是实话 —— 那 0.8 分本来就该看着一样长，差值是文字在说。
 * 为了一根好看的柱子把 32.8 倍差距画出来，是在用一个正确数字做一张骗人的图。
 * 最小 3% 是为了让"很小但不为零"的柱子还看得见（0 就是 0，不给柱）。
 */
function maxValue (list) {
  const nums = (list || []).map(x => x.value).filter(v => typeof v === 'number' && Number.isFinite(v) && v > 0)
  return nums.length ? Math.max(...nums) : 0
}
function barWidth (rows, value) {
  const max = maxValue(rows)
  if (!max || typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return '0%'
  return Math.max(3, Math.min(100, Math.round(value / max * 100))) + '%'
}
function colHeight (points, value) {
  const max = maxValue(points)
  if (!max || typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return '0%'
  return Math.max(4, Math.min(100, Math.round(value / max * 100))) + '%'
}
/**
 * 柱状行的列模板（批次八）。**名次列是整列加出来的**，只有排名卡片有，
 * 所以只能写在容器上、按卡片定，不能按行判 —— `display: contents` 下
 * 同一张卡的每一行共用同一套列，一行带名次一行不带就会错位。
 * 判据取第一行：`renderRank` 要么逐行都带 `rank`，要么一行都不带。
 */
function barClass (c) {
  const rows = bubbleBars(c)
  return rows.length && rows[0].rank != null ? 'ans-card__bars--rank' : ''
}

/** 轴上只留够认年月的部分：2026-10 → 10 月，2026-10-03 → 10-03，别把一列挤成一团 */
function shortLabel (label) {
  const s = String(label || '')
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (m) return `${Number(m[2])}-${m[3]}`
  m = /^(\d{4})-(\d{2})$/.exec(s)
  if (m) return `${Number(m[2])}月`
  return s.length > 6 ? s.slice(-6) : s
}

/* ── P5 数字口径说明 ──────────────────────────────────────────
 * 统计数字旁要讲清楚"怎么算的"。口径与成绩页 scoreStats / 综测满分 100 /
 * GPA 满绩 4.0 / 学业预警制度 全部一致（answerBuilders.js 注释里的同一套口径）。
 * 纯展示层：按权威结论里出现的关键词挂对应说明卡，不改变任何数字。
 */
const CALIBER_DICT = [
  {
    key: '加权平均分',
    keys: ['加权平均分'],
    note: '加权平均分 = Σ(各科最新成绩 × 学分) ÷ Σ学分；同一科目取最近一次（正考/补考/重修后）的成绩计算，与成绩页一致。'
  },
  {
    key: '及格率',
    keys: ['及格率'],
    note: '及格率 = 60 分及以上人次 ÷ 参与考试人次 × 100%；缺满分按百分制 100 计（与成绩页同一口径）。'
  },
  {
    key: '优秀率',
    keys: ['优秀率'],
    note: '优秀率 = 85 分及以上人次 ÷ 参与考试人次 × 100%。'
  },
  {
    key: '综测',
    keys: ['综测'],
    note: '综测为百分制，满分 100 分；平均分为各学期综测分的算术平均。'
  },
  {
    key: 'GPA',
    keys: ['绩点', 'GPA'],
    note: 'GPA 满绩为 4.0，按成绩页 11 档绩点表换算（如 90 分以上为 4.0 档）。'
  },
  {
    key: '不及格',
    keys: ['不及格'],
    note: '不及格按正考（首考）成绩低于 60 分计；补考/重修轮次另计，不及格门数与学业预警口径一致。'
  }
]
function caliberNotes (msg) {
  const a = String(msg?.authority || '')
  return CALIBER_DICT.filter(d => d.keys.some(k => a.includes(k)))
}

/**
 * 当前页面该给的问法。路由一变就换 —— 这就是"上下文感知"的全部实现。
 *
 * store 一并传进去（批次二 · 2A）：**没有数据的问法不摆出来**。问法本身答得出来，
 * 但答案只能是"暂无记录"时，用户看到的是"按了两下都是空的"，第三下他就不按了 ——
 * 那比没有这排按钮更伤。`has()` 读的是 store 上的集合，因此数据一变、
 * 路由一变，这个 computed 都会重算。
 *
 * now 传的是**每次重算时的当下**：有它才会加时间信号（周一/月初/期中…）。
 * 不传就永远不出现时间信号，所以这一条必须传 —— 但不能把它做成定时器，
 * 一个面板挂一整天也不值得为了一句按钮文案每秒重算一次。
 */
const asks = computed(() => quickAsksFor(
  route.path,
  QUICK_ASK_LIMIT,
  // 关掉开关 = 不传 ctx = 老行为（不筛数据、不加时间信号），一行的差别
  smartRecommend.ok.value ? { store, now: new Date() } : {}
))
const welcomeExamples = computed(() => {
  const list = asks.value.length ? asks.value : DEFAULT_QUICK_ASKS
  return list.slice(0, 3)
})

/* ── 批次 8：开场个性化 ───────────────────────────────────────
 * 欢迎块是用户打开助手看到的第一个东西。按时段问候、叫出名字、
 * 记得上次聊到哪 —— 这三件小事决定"它认不认识我"。 */
function greetingByHour(h) {
  if (h < 6) return '夜深了'
  if (h < 9) return '早上好'
  if (h < 12) return '上午好'
  if (h < 14) return '中午好'
  if (h < 18) return '下午好'
  return '晚上好'
}
const welcomeGreeting = computed(() => {
  const name = String((store.settings && store.settings.userName) || '').trim()
  const g = greetingByHour(new Date().getHours())
  return name ? `${g}，${name}` : g
})
const lastSession = computed(() => {
  const { sessions } = loadSessions(store.conversations || [])
  const list = (sessions || [])
    .filter(s => s && s.id && Array.isArray(s.messages) && s.messages.length)
    .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0))
  return list[0] || null
})
function openLastSession() {
  if (lastSession.value) openSession(lastSession.value.id)
}

/* 常问记忆外显：只取用户自己说过的一类（班级优先、其次学生）。
   只放欢迎块 —— 每条回答下面都挂一句"我记得…"会变成新的噪音。 */
const memoryHint = computed(() => {
  const mem = readMemory(store.settings)
  const pick = (kind) => {
    const list = (mem.items || [])
      .filter(it => it && it.kind === kind)
      .sort((a, b) => (b.count - a.count) || (b.at - a.at))
    return list[0] || null
  }
  const hit = pick('class') || pick('student')
  if (!hit) return null
  const isClass = hit.kind === 'class'
  return {
    kind: isClass ? '班级' : '学生',
    value: String(hit.value || ''),
    text: isClass ? `${hit.value} 的情况怎么样` : `${hit.value} 最近有什么记录`
  }
})
function useMemoryHint() {
  if (memoryHint.value) ask(memoryHint.value.text)
}
function clearMemoryHint() {
  const hit = memoryHint.value
  if (!hit) return
  const kind = hit.kind === '班级' ? 'class' : 'student'
  store.settings = writeMemory(store.settings, forget(readMemory(store.settings), kind, hit.value))
  store.markDirty('settings')
  ElMessage.success('已忘掉这条记忆')
}

/**
 * 兜底气泡的建议按钮。
 * 老会话（第 2 刀之前存的）没有 suggest 字段，读回来是空 —— 这时退回当前页面的问法，
 * 而不是什么都不显示：一个"我答不了"且没有任何出口的气泡，正是这次要修的那个东西。
 */
function suggestOf(msg) {
  return (msg.suggest && msg.suggest.length) ? msg.suggest : (asks.value.length ? asks.value : DEFAULT_QUICK_ASKS)
}

function scrollToBottom() {
  nextTick(() => {
    if (messagesRef.value) {
      messagesRef.value.scrollTop = messagesRef.value.scrollHeight
    }
  })
}

// 挂载时滚到底：读回来的历史会话要停在最新一条，而不是开头
onMounted(async () => {
  await initSession()
  // 每次进 AI 助手都重算"有没有装模型"：在模型页下载/删除了档位，
  // 切回来这里要能及时识别到，而不是一直显示"没检测到本地模型"。
  await refreshModelPresence()
  scrollToBottom()
})

/* ── 等待文案与慢加载提示 ──────────────────────────────────────
 * busy 期间每秒跳一次"现在几点"，用它减去 busySince 算 elapsedMs ——
 * 超过 15 秒（首次加载）就换慢提示；文案本身由 waitingStatus 纯函数给，
 * 这里只负责把界面上的状态喂过去。aria-live 会让读屏软件按需播报。
 */
const nowMs = ref(Date.now())
let waitClock = null

watch(busy, (v) => {
  if (v) {
    nowMs.value = Date.now()
    waitClock = setInterval(() => { nowMs.value = Date.now() }, 1000)
  } else if (waitClock) {
    clearInterval(waitClock)
    waitClock = null
  }
})

onUnmounted(() => {
  if (waitClock) clearInterval(waitClock)
})

const waiting = computed(() => waitingStatus({
  busy: busy.value,
  waitPhase: waitPhase.value,
  llmState: llmState.value,
  noModel: noModel.value,
  elapsedMs: nowMs.value - busySince.value,
  thinkingStarted: !!liveThinking.value,
  answerStarted: !!liveAnswer.value,
  progress: liveProgress.value?.text || ''
}))

/**
 * 提问 = 带上当前页面的问法（兜底时界面要用）+ 本面板的滚动容器 + 当前档位。
 * `tierId` 和 `tierLabel` 一起给：话术里"升级到**哪一档**"是按 id 在档位表里推的
 * （见 answerBuilders 的 modelUpgradeSentence），而正文里那句"当前档位（标准版）"
 * 用的是中文名 —— 两个都要，且都从界面这一层传，chatSession 不去碰 store。
 */
function ctx() {
  return {
    suggest: asks.value,
    scrollToBottom,
    tierId: tier.effectiveTier,
    tierLabel: tier.tierLabel,
    context: {
      className: workspaceClass.value,
      semesterLabel: workspaceSemester.value,
      studentId: contextStudent.value?.id || '',
      studentName: contextStudent.value?.name || '',
      page: route.path
    }
  }
}

function clearWorkspaceClass() {
  if (!hasClassScope.value) return
  workspace.clearClassName()
  ElMessage.success('已切回全部班级')
}

function continueTask() {
  return continueLastTask(ctx())
}

/**
 * 打开档位对比页（系统浏览器）。答不上来时那条气泡和 noModel 提示都走这里。
 * 与设置页「升级档位」同一入口：打开产品推广页（GitHub Pages 上的 landing），
 * 内含档位对比、下载与升级引导。走 window.open 交给主进程 openExternalGuarded，
 * 「连接外部网络」关着时会先弹窗问一次。
 * 失败**要说出来**：点了没反应是最差的结果。
 * ⚠️ 自动化探针里不要点 —— 它真的会在用户桌面上开一个浏览器标签页。
 */
async function showTierDoc() {
  try {
    window.open(LANDING_URL, '_blank', 'noopener')
  } catch (e) {
    ElMessage.error(`打不开档位对比页：${(e && e.message) || e}`)
  }
}

/**
 * 去「设置 → 常用」下载更大的本地模型（应用内跳转，不开浏览器）。
 *
 * 与 showTierDoc 是**两个出口，不能合并**：这一条解决的问题是"你本机只装了轻量档，
 * 而你的档位本来就允许下载更大的" —— 用户点两下、等下载就能自己修好，**不用花钱**。
 * 把它做成"看档位对比"会把用户引到升级页，而他要的东西其实就在设置里。
 * 该走哪一条由话术层决定（`answerBuilders.tierGapRemedy`），这里只负责照做。
 */
function goDownloadModel() {
  router.push({ path: '/settings', query: { tab: 'profile' } })
}

function send() {
  return sendMessage(inputText.value, ctx())
}

/** 意外失败的那条回答，重试 = 用当时那句原问题再问一次，用户不必重新输入。 */
function retryMessage(msg) {
  if (!msg || !msg.question) return
  return sendMessage(msg.question, ctx())
}

/**
 * 空回答的“换个说法”：把原问题放回输入框并聚焦，用户改一句再发。
 * 不直接重发同一句 —— 同一句再发一次很可能还是空回答。
 */
function draftRetry(msg) {
  if (!msg || !msg.question) return
  inputText.value = String(msg.question)
  nextTick(() => {
    const el = inputRef.value
    if (el && typeof el.focus === 'function') el.focus()
  })
}

/**
 * 停止生成。
 *
 * 停到什么程度由 chatSession 决定（模型侧真中止、上屏侧整段显示），这里只做一件
 * 界面的事：**什么都没停到时说一句**。不说的话，用户点了停止看见一切照旧，
 * 只能理解成"这个按钮是坏的"——比没有按钮更伤信任。
 * 停到了就不提示：效果本身看得见（字整段出来、润色块换成"已停止本地改写"）。
 */
async function onStop() {
  const r = await stopGenerating()
  if (!r.typing && !r.cancelled) ElMessage.info('当前没有正在进行的生成')
}

function ask(text) {
  return quickAsk(text, ctx())
}

/* ── 换个视角（3c-3）───────────────────────────────────────────
 * 候选由 answerShape.shapeLenses 按**能力表**给（不在这里另写一份
 * "成绩能看排名、心理不能"的清单 —— 两份清单必然分叉）。
 * 只在答了单一栏目时给按钮：多意图时 shape 会套到每一个命中栏目上，
 * 「换个视角」不该把用户没问的那一段也一起改掉。
 * 老气泡没有 ids 字段（第 3 刀之前存的）→ 一个按钮都不给，不猜。 */
function lensesOf(msg) {
  const ids = msg.ids || []
  if (ids.length !== 1) return []
  return shapeLenses(ids[0], msg.shapeMode || null)
}
function lens(msg, l) {
  return sendLens(msg, l, ctx())
}

/**
 * 下一步建议（批次 7）：把「换个视角」和「可以再问我」合成一组候选。
 * 排序：换视角在前（同一批数据的另一种看法，最贴当前这一问），追问在后。
 * 每项 `{ key, label, kind: 'lens'|'ask', lens?, text? }`。
 * 批次 8 会在这里接"上一轮意图 + 当前页面 + 常问记忆"的更聪明候选，
 * 接口保持"候选数组"，展示层只取第 1 条。
 */
function nextStepsOf(msg) {
  const out = []
  const seen = new Set()
  for (const l of lensesOf(msg)) {
    const key = `lens:${l.mode}:${l.label}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ key, label: l.label, kind: 'lens', lens: l })
  }
  // 老会话（第 2 刀之前存的）没有 suggest 字段；只在**兜底气泡**上退回当前页问法，
  // 普通回答没有建议就保持干净（不再无脑塞一排通用问法）。
  const hasOwn = !!(msg && Array.isArray(msg.suggest) && msg.suggest.length)
  const asks = hasOwn ? msg.suggest : (msg && msg.isHelp ? suggestOf(msg) : [])
  for (const q of asks) {
    if (!q || !q.label || !q.text) continue
    const key = `ask:${q.text}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ key, label: q.label, kind: 'ask', text: q.text })
  }
  return out
}

/** 点下一步建议：换视角走 sendLens、追问走 ask（与原来两条路完全一致） */
function runNextStep(msg, step) {
  if (!step) return
  if (step.kind === 'lens') return lens(msg, step.lens)
  if (step.kind === 'ask') return ask(step.text)
}

/** RAG 依据总条数（批次 9）：气泡底部那句"参考了 N 条记录"用 */
function sourceTotal(msg) {
  return (msg && Array.isArray(msg.sources) ? msg.sources : [])
    .reduce((n, s) => n + (Number(s && s.count) || 0), 0)
}

function handleKeydown(e) {
  // 中文输入法候选框里按回车是「选词」，不是「发送」：组合中一律不处理，
  // 否则用户打「张」的拼音挑字时会带着半确定的字把消息直接发出去。
  if (e.isComposing || e.keyCode === 229) return
  // 回车直接发送；Shift+Enter 换行
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    send()
  }
}

/* ── 写提案确认卡 ────────────────────────────────────────────
 * 确认/取消走 chatSession 的联动（内部调用 writeConfirm 队列 + 落盘），
 * 这里只做按钮绑定与状态文案 —— 不在这层直接碰队列，避免两处界面
 * （AI 页 + 全局抽屉）各写一份"确认逻辑"然后分叉。 */
const WRITE_STATUS_TEXT = {
  pending: '待确认',
  done: '已写入',
  cancelled: '已取消',
  // 「写进去过、又撤回来了」≠「从没写过」。两者都是数据没受影响，
  // 但一个是动过又还原，一个压根没动 —— 混成一句「已取消」就看不出来了
  rolledback: '已撤销',
  invalid: '未写入',
  failed: '写入失败',
  expired: '已失效'
}
function writeStatusText(status) {
  return WRITE_STATUS_TEXT[status] || '待确认'
}
// 徽标与队列联动：卡片还在但队列里已无该提案（如刷新/热更新），显示「已失效」
function writeCardStatus(msg, wp) {
  const p = wp || msg.writeProposal
  if (!p) return 'expired'
  if (p.status === 'pending' && !writePending(p.id)) return 'expired'
  return p.status
}
async function confirmProposal(msg, wp) {
  const p = wp || (msg && msg.writeProposal)
  if (!p || p.status !== 'pending') return
  if (p.riskLevel === 'sensitive') {
    try {
      await ElMessageBox.confirm(
        `将写入：${p.summary || p.title}。这是敏感操作，确认前请核对对象与字段。`,
        '确认敏感写入',
        { type: 'warning', confirmButtonText: '确认写入', cancelButtonText: '取消' }
      )
    } catch (_) {
      return
    }
  }
  return confirmWriteProposal(msg, wp)
}
function cancelProposal(msg, wp) {
  return cancelWriteProposal(msg, wp)
}
// 撤销这条写入：走 chatSession 的联动（精确回滚 + 记成 rolledback + 落盘），
// 这一层只管按钮绑定 —— 状态与落盘都留在 chatSession 一处，两处界面才不会分叉
function rollbackProposal(msg, wp) {
  return rollbackWriteProposal(msg, wp)
}

// 会话是单例，滚动容器是本面板的 —— 别的地方往会话里写了消息，这里也要跟上。
// 用 watch 而不是把容器交给 chatSession 去记：滚动只在"看得见的那一个面板"上有意义，
// 交给 session 会让两处界面互相把滚动位置抢来抢去。
// 只在两种情况下滚到底：本来就在底部（保持"始终最新"），或来的是**用户自己**的
// 新提问（他刚在输入框打的字，理应立刻看到）。正在往上翻读历史时来一条新回答，
// 不强行抽走 —— 那枚「最新」浮标会替他接住"我还没看最新"这件事。
watch(() => messages.value.length, () => {
  const last = messages.value[messages.value.length - 1]
  if (atBottom.value || (last && last.role === 'user')) scrollToBottom()
})

/* ── 对话内搜索（回滚/查询/导出里的「查询」）──────────────────────
 * 只找**当前这一个会话**的消息（user 的问句 + assistant 的结论正文），
 * 不新建状态、不改数据。命中气泡描边、未命中的压暗；↑↓/回车在命中之间跳转。
 * 关键词清空即回到普通视图 —— 界面由 hits 是否为空驱动，不额外开"退出搜索"。 */
const searching = ref(false)
const searchQuery = ref('')
const hitIndex = ref(0)

function toggleSearch() {
  searching.value = !searching.value
  if (!searching.value) {
    searchQuery.value = ''
    hitIndex.value = 0
    return
  }
  nextTick(() => { document.querySelector('.chat-search input')?.focus() })
}

/** 一条消息的全文（问句或结论，搜索在这些文本里找） */
function msgText(msg) {
  if (!msg) return ''
  return [msg.content, msg.shown, msg.authority].filter(Boolean).join('\n')
}

/** 命中的消息下标（按出现顺序） */
const hits = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return []
  const out = []
  messages.value.forEach((m, i) => {
    if (m && msgText(m).toLowerCase().includes(q)) out.push(i)
  })
  return out
})

/** 模板给单条气泡判"命中/压暗"用。搜索开着且有关键词时才生效 */
function isHit(msg) {
  const q = searchQuery.value.trim().toLowerCase()
  if (!searching.value || !q) return false
  return !!msg && msgText(msg).toLowerCase().includes(q)
}

function jumpTo(i) {
  const idx = hits.value[i]
  if (idx == null) return
  hitIndex.value = i
  nextTick(() => {
    const el = messagesRef.value?.querySelector(`.chat-msg[data-mid="${messages.value[idx].id}"]`)
    if (el && messagesRef.value) {
      messagesRef.value.scrollTop = Math.max(0, el.offsetTop - messagesRef.value.offsetTop - 12)
    }
  })
}
function nextHit() { if (hits.value.length) jumpTo((hitIndex.value + 1) % hits.value.length) }
function prevHit() { if (hits.value.length) jumpTo((hitIndex.value - 1 + hits.value.length) % hits.value.length) }
function onSearchInput() {
  hitIndex.value = 0
  if (hits.value.length) jumpTo(hits.value[0])
}

/* ── 回滚到此 ──────────────────────────────────────────────
 * 只在助手消息、且它不是最后一条时给入口。确认框与落盘都在 chatSession
 * （rollbackTo）—— 界面只管"哪条能滚、滚完回到底部"。 */
function rollbackable(msg) {
  if (busy.value || !msg || msg.role !== 'assistant') return false
  const last = messages.value[messages.value.length - 1]
  return !!last && Number(last.id) !== Number(msg.id)
}
async function rollback(msg) {
  const r = await rollbackTo(msg.id)
  if (r && r.ok) scrollToBottom()
}

/** 「⋯」下拉的命令分发（报告 / 回滚）——模板里只写 command 名，动作收在这一处 */
function onToolCommand(cmd, msg) {
  if (cmd === 'report') openReport(msg)
  else if (cmd === 'rollback') rollback(msg)
}

/* ── 滚动跟随：对话始终停在最新 ──────────────────────────────
 * 滚到顶/中段读历史时不强制拉走（那会把"我正在读的东西"抽走），
 * 而是显示一枚「最新」浮标；点击或新消息自然到达底部时浮标消失。 */
const atBottom = ref(true)
function onScroll() {
  const el = messagesRef.value
  if (!el) return
  atBottom.value = el.scrollTop + el.clientHeight >= el.scrollHeight - 48
}

/* ── HTML 报告页（模块 2）──────────────────────────────────────
 * 把这条回答渲染成完整 HTML，再打开给人看。
 *
 * 两条路，桌面端优先走主进程：
 *   ① Electron（打包后的真实场景）：`report:open` 落盘到 userData/reports 后
 *      交给系统默认浏览器。**这条是唯一在包里能通的路** —— 主进程的
 *      setWindowOpenHandler 只放行 http/https/mailto，原来那句
 *      `window.open(blobUrl)` 会被 deny，退回 <a target=_blank> 也一样被拦，
 *      于是"导出报告页"在交付的包里点了完全没反应。落盘还额外换来可存档、
 *      可转发、链接不会因 revoke 失效。
 *   ② 浏览器 dev / web 模式：没有 IPC 通道，仍走 Blob URL（那条路在浏览器里是好的）。
 *      Blob URL 延时回收：新窗口可能还在加载，立刻 revoke 会让它白屏。 */
async function openReport (msg) {
  const question = msg.question || msg.content || ''
  // 演示模式（第 6 期）：把名册里的姓名交给报告页，让它把正文与卡片里的姓名打掉。
  // 报告是要打印/存档/发出去的东西 —— 录屏时点「查看完整报告」就带出明文，
  // 是这个开关存在的理由之一。
  const html = buildHtmlReport({
    demoNames: demoNamesOf(store),
    question,
    authority: msg.authority,
    // 模块导出的卡片只记了模块 id：CSV 正文在**这一刻**按当前数据现生成
    // （见 chatSession.materializeReportCards）。
    cards: materializeReportCards(msg.cards),
    refs: msg.refs,
    // 引擎抽到的视角决定报告按哪种版式摆（排名/对比/分布/时间线）。
    // 不传也不会画错（matchShape 返回 null 时走逐卡渲染），但用户点开报告
    // 是想看"那次排名的样子"，而不只是一张没摆过的大图。
    shapeMode: msg.shapeMode,
    time: msg.time
  })

  const native = await openReportNative({ html, name: question })
  if (native.ok) {
    ElMessage.success('报告已用浏览器打开')
    return
  }
  if (native.reason !== 'no-electron') {
    // 已经落到盘上但打不开时，路径要告诉用户，否则他以为报告丢了
    ElMessage.error(native.error || '导出报告失败')
    if (native.path) ElMessage.info(`报告已保存到：${native.path}`)
    return
  }

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const w = window.open(url, '_blank')
  if (!w) {
    const a = document.createElement('a')
    a.href = url
    a.target = '_blank'
    a.rel = 'noopener'
    document.body.appendChild(a)
    a.click()
    a.remove()
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
</script>

<style scoped>
.ai-panel { flex: 1; display: flex; flex-direction: column; min-height: 0; }

/* 内容列：面板铺满整个内容区，**正文**限到 1080px 居中 ——
   宽屏上一行文字拉满会读串行，而聊天页本身没有别的宽度约束了（Ai.vue 那边已去掉 900px）。
   flex:1 + min-height:0 不能省：少了它们，里面那个 overflow-y:auto 的消息区
   会把整列顶出去，滚动条跑到面板外面。 */
/* 限宽（max-width）**只写在下面「参照豆包」那一层的 .chat-inner 里**：
   分三处写会出现断头线和跳动的滚动条，所以这一条由 `aiLayout.test.js` 的
   「正文限宽只有一处」盯着（那条用例与本块一起改过）。这里只留滚动布局。 */
.chat-inner {
  flex: 1; min-height: 0; width: 100%; margin-inline: auto;
  display: flex; flex-direction: column}

/* 「回答由本机数据算出，不联网、不上传」——整页一次（见模板顶部那段）。
   刻意做得很轻：它是背景说明，不是提示条，不该跟内容抢注意力。
   抽屉里（compact）只收字号与内边距，**不另写一句文案**。 */
.chat-authority-note {
  display: flex; align-items: center; gap: 5px;
  padding: 8px 16px 0; font-size: 12px; color: var(--text-mute);
}
.ai-panel--compact .chat-authority-note { padding: 6px 12px 0; font-size: 11px; }
.chat-search-toggle { margin-left: auto; font-size: 12px; height: auto; padding: 0; }

/* 当前工作范围：一行轻文字，不占一块卡片。 */
.chat-context {
  display: flex; align-items: center; gap: 5px; flex-wrap: wrap;
  padding: 5px 16px 0; font-size: 12px; color: var(--text-3);
}
.ai-panel--compact .chat-context { padding: 4px 12px 0; font-size: 11px; }
.chat-context__label { color: var(--text-mute); }
.chat-context__class {
  border: 0; padding: 0; background: transparent;
  color: var(--accent); font: inherit; font-weight: 600;
  cursor: pointer; text-decoration: underline; text-underline-offset: 2px;
}
.chat-context__class:hover { color: var(--text-1); }
.chat-context__class.is-all { color: var(--text-2); cursor: default; text-decoration: none; }
.chat-context__sep { color: var(--text-mute); }
.chat-context__student { color: var(--text-2); }
.chat-context__continue {
  border: 0; padding: 0 2px; background: transparent;
  color: var(--accent); font: inherit; font-size: 11px;
  cursor: pointer; text-decoration: underline; text-underline-offset: 2px;
}
.chat-context__continue:hover { color: var(--text-1); }
.chat-context__continue:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; border-radius: 3px; }
.chat-context__hint { margin-left: auto; color: var(--text-mute); font-size: 11px; }

/* 对话内搜索条：一行输入 + 命中计数 + 跳转。宽度收窄到消息列同宽，
   不把整条面板撑满（compact 抽屉里尤其）。 */
.chat-search {
  display: flex; align-items: center; gap: 6px;
  padding: 8px 16px 0;
}
.ai-panel--compact .chat-search { padding: 6px 12px 0; }
.chat-search .el-input { flex: 1; min-width: 0; max-width: 320px; }
.chat-search__count {
  flex-shrink: 0; font-size: 12px; color: var(--text-mute);
  font-variant-numeric: tabular-nums;
}

/* 搜索命中：气泡描边（accent 色）、未命中压暗 —— 一眼看出"结果在哪" */
.chat-msg--muted { opacity: 0.32; }

/* 滚离底部的「最新」浮标：sticky 在消息区底部，不跟着内容滚走 */
.chat-jump-latest {
  position: sticky; bottom: 12px; align-self: center; z-index: 5;
  display: inline-flex; align-items: center; gap: 4px;
  padding: 5px 12px; border-radius: 999px;
  border: 1px solid var(--line-2, #ddd);
  background: color-mix(in srgb, var(--card) 94%, transparent);
  color: var(--accent-ink, #2563eb); font-size: 12px;
  cursor: pointer; box-shadow: 0 4px 14px rgba(0, 0, 0, 0.12);
  transition: transform 0.2s var(--ease);
}
.chat-jump-latest:hover { transform: translateY(-1px); }

.chat-messages { flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 20px; }
.ai-panel--compact .chat-messages { padding: 12px; gap: 16px; }

/* 截断提示：一条贴在列表顶部的横条。用 warn 令牌而不是 accent ——
   这是一条"有东西不见了"的说明，不是一条普通提示，两者在配色上不能长一样。 */
.chat-truncated {
  display: flex; align-items: center; gap: 6px;
  padding: 7px 10px; border-radius: var(--r-sm);
  background: var(--warn-soft); border: 1px solid var(--warn-line);
  font-size: 12px; color: var(--warn-ink); line-height: 1.5;
}
.chat-truncated .el-icon { flex-shrink: 0; }

.chat-welcome {
  animation: welcome-fade-in 0.5s var(--ease) both}
.ai-panel--compact .chat-welcome { padding: 20px 8px; }
@keyframes welcome-fade-in { from { opacity: 0; transform: scale(0.95); } to { opacity: 1; transform: scale(1); } }
.chat-welcome__title { font-size: 20px; font-weight: 700; color: var(--text-1); margin-bottom: 8px; }
.chat-welcome__desc { font-size: 14px; color: var(--text-3); line-height: 1.6; margin-bottom: 16px; }
.ai-panel--compact .chat-welcome__desc { font-size: 13px; margin-bottom: 10px; }
.chat-welcome__examples {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin: -4px 0 16px;
}
.chat-welcome__example {
  padding: 6px 11px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--card-2);
  color: var(--text-2);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.chat-welcome__example:hover { color: var(--accent); border-color: var(--accent-line); }
.chat-welcome__example:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

/* 批次 8：开场个性化 —— 上次聊到 / 常问记忆 */
.chat-welcome__last {
  display: inline-block;
  margin: -6px 0 12px; padding: 0;
  border: 0; background: transparent;
  font-size: 13px; color: var(--accent); cursor: pointer;
}
.chat-welcome__last:hover { text-decoration: underline; }
.chat-welcome__memory {
  display: inline-flex; align-items: baseline; flex-wrap: wrap; gap: 6px;
  margin: 0 0 14px; padding: 6px 10px;
  border-radius: var(--r-sm); background: var(--accent-soft);
  font-size: 12px; color: var(--text-2);
}
.chat-welcome__memory-link {
  border: 0; background: transparent; padding: 0;
  font-size: 12px; color: var(--accent); cursor: pointer;
}
.chat-welcome__memory-link:hover { text-decoration: underline; }
.chat-welcome__memory-link.is-quiet { color: var(--text-mute); }

/* 主动建议：只在欢迎块，最多 3 条；像同事顺手提醒，不做红点焦虑。 */
.chat-welcome__proactive {
  width: min(560px, 100%);
  margin: 6px auto 18px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--r-md, 12px);
  background: var(--card-2);
  text-align: left;
}
.chat-welcome__proactive-head {
  margin-bottom: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-2);
}
.chat-welcome__proactive-item {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 5px 0;
}
.chat-welcome__proactive-item + .chat-welcome__proactive-item {
  border-top: 1px dashed var(--line);
}
.chat-welcome__proactive-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 0;
  border: 0;
  background: transparent;
  text-align: left;
  cursor: pointer;
}
.chat-welcome__proactive-title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-1);
}
.chat-welcome__proactive-detail {
  font-size: 11.5px;
  color: var(--text-3);
  line-height: 1.5;
}
.chat-welcome__proactive-main:hover .chat-welcome__proactive-title { color: var(--accent); }
.chat-welcome__proactive-dismiss {
  flex-shrink: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--text-mute);
  font-size: 11px;
  cursor: pointer;
}
.chat-welcome__proactive-dismiss:hover { color: var(--text-2); text-decoration: underline; }

.chat-welcome__notice {
  display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; justify-content: center;
  margin-bottom: 16px; padding: 8px 12px; border-radius: var(--r-sm);
  background: var(--warn-soft); border: 1px solid var(--warn-line);
  font-size: 13px; color: var(--warn-ink);
}

.chat-msg { display: flex; gap: 12px; animation: chat-msg-in 0.3s var(--ease) both; }
.ai-panel--compact .chat-msg { gap: 8px; }
@keyframes chat-msg-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
.chat-msg--user { flex-direction: row-reverse; }
.chat-msg__avatar { width: 32px; height: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center; flex-shrink: 0; overflow: hidden; }
.chat-msg__avatar-img { width: 100%; height: 100%; object-fit: cover; display: block; }
.ai-panel--compact .chat-msg__avatar { width: 26px; height: 26px; }
/* 抽屉窄，最大宽度放到 88% —— 80% 在 420px 的抽屉里会把每条结论折成七八行 */
.chat-msg__content { max-width: 88%; min-width: 0; }
.ai-panel--compact .chat-msg__content { max-width: 86%; }
.chat-msg__text { padding: 10px 14px; border-radius: 12px; font-size: 14px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: break-word; }
.ai-panel--compact .chat-msg__text { padding: 8px 12px; font-size: 14px; line-height: 1.7; }
.chat-msg--user .chat-msg__text {
  background: var(--chat-user-bg);
  color: var(--chat-user-text);
  border: 1px solid var(--chat-user-line);
  border-radius: 14px;
  border-bottom-right-radius: 6px;
}
.chat-msg--assistant .chat-msg__text { background: transparent; color: var(--text-1); }

/* 批次 6：整条助手回答（正文 + 卡片 + 润色 + 下一步）收进**一个**气泡。
   以前只有正文那几行有底色，其余全悬在外面，整条回答看起来是碎的。
   底色 / 边框 / 圆角 / 阴影全部走 tokens.css 的 --chat-ai-bubble-*，深浅两态各一套。
   左上角收小（--chat-ai-bubble-corner）是给头像那边留的"对话尾巴"。 */
.chat-msg__bubble {
  position: relative;
  padding: 14px 16px 28px;
  background: var(--chat-ai-bubble-bg);
  border: 1px solid var(--chat-ai-bubble-line);
  border-radius: var(--chat-ai-bubble-radius);
  border-top-left-radius: var(--chat-ai-bubble-corner);
  box-shadow: var(--chat-ai-bubble-shadow);
}
.ai-panel--compact .chat-msg__bubble {
  padding: 10px 12px 26px;
  border-radius: 14px;
  border-top-left-radius: 6px;
}

/* 搜索命中：气泡描边（accent 色）。**必须放在 .chat-msg__content 原规则之后** ——
   aiLayout.test.js 抓的是文件里第一条 `.chat-msg__content {` 规则块，插在它前面
   会把那条"正文限宽只有一处"的守卫带偏。 */
.chat-msg--hit .chat-msg__content {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
  border-radius: 12px;
}

/* —— 结论正文的三档（批次八）——
   改之前整段是一个 `white-space: pre-wrap` 的大块：标题、数字、说明、括注
   全是同一个 14px/同一个字色，用户说的"重点不突出、逻辑不清晰"就是这个。
   现在按行分档：
     · .ans-lead  第 0 行，这一段的标题 —— 16px / 字重 600 / 最深的字色
     · .ans-line  其余明细行 —— 14px / 次一档的字色
     · .ans-num   行内**独立**的数字 —— 600 重、强调色、等宽数位
   字号只用 15/14 两档（不再往上堆），层级靠**字重 + 字色 + 数字强调**拉出来：
   一屏里有五六个不同字号时，人只会觉得乱。
   紧凑模式（右下角抽屉）正文 14px，标题 16px，保持同一套层级。 */
/* —— 正文层级（本轮强化：结论 → 依据，视觉上分两档）——
   结论（第 0 行）：16px/600，配一条渐变强调边，一眼是"这句话是答案"。
   依据（其余行）：14px，左侧细竖线串成列表 —— 多行依据不再是一坨平铺文字，
   每一条都看得见边界。字号只用 16/14 两档，层级靠字重、字色、竖线与数字拉。 */
.ans-lead {
  font-size: 16px; font-weight: 600; color: var(--text-1);
  line-height: 1.65;
}
.ans-line {
  font-size: 14px; color: var(--text-2); line-height: 1.7;
}
.ans-lead + .ans-line { margin-top: 8px; }
.ans-line + .ans-line { margin-top: 6px; }
/* 依据行的"列表感"：左侧细竖线（只挂在权威结论块里 —— 润色块本身有虚线边线，
   再叠一根竖线就乱了）。 */
.ans-block--authority .chat-msg__text .ans-line {
  position: relative;
  padding-left: 11px;
}
.ans-block--authority .chat-msg__text .ans-line::before {
  content: '';
  position: absolute;
  left: 0;
  top: 4px;
  bottom: 4px;
  width: 2px;
  border-radius: 2px;
  background: linear-gradient(180deg, rgba(79, 140, 255, 0.38), rgba(34, 211, 238, 0.16));
}
/* 强调数字而不是整句话变重：一句里变重的字一多，就等于没有重点 */
.ans-num {
  font-style: normal; font-weight: 700; color: var(--accent-ink);
  font-variant-numeric: tabular-nums;
  text-shadow: 0 0 10px rgba(79, 140, 255, 0.22);
}
.ai-panel--compact .ans-lead { font-size: 15px; line-height: 1.65; }
.ai-panel--compact .ans-line { font-size: 14px; line-height: 1.7; }

/* —— 分组小标题（批次八）——
   「明细」「相关页面」这类**分组名**。11px + 第三档字色 + 一点点字距：
   它要能一眼看出"以下是一组"，又不能比正文响 —— 它是路牌，不是内容。
   上下留白一律交给所在容器（.ans-cards 的 gap / .ans-refs 的 align-self），
   自己不写 margin —— 同一枚标签在纵向排与横向排里各写一遍 margin，
   就是两处迟早对不上的样式。 */
.ans-sec {
  font-size: 11px; font-weight: 500; color: var(--text-3);
  letter-spacing: 0.04em;
}

/* —— 回答块：整条回答已经有气泡底（批次 6），权威结论不再叠第二层底色 —— */
.ans-block { margin-bottom: 8px; }
.ans-block--authority .chat-msg__text {
  border-radius: 0;
  background: transparent;
  padding: 0;
}
.ans-label {
  display: flex; align-items: center; gap: 4px; margin-bottom: 4px;
  font-size: 11px; font-weight: 600; color: var(--text-3);
}
.ans-block--authority .ans-label { color: var(--accent); }
.ans-label__hint { font-weight: 400; color: var(--text-mute); }

/* —— 润色块：降一档的字色 + 灰底，与上面权威结论的淡蓝底区分开。
     刻意做弱，是因为模型对并列句的改写校验拦不住（见模板顶部那段）——
     两块并排给人对照时，先看的必须是有数字那份。 —— */
.ans-block--narration .chat-msg__text {
  border-radius: 8px;
  background: var(--card-2, #fafafa);
  color: var(--text-2, #555);
}
.ans-block--narration .ans-label { color: var(--text-3); }
/* 润色那一行里的「停止」：跟着标签的字号走，别用按钮的默认尺寸把这行撑高 */
.ans-stop { margin-left: auto; font-size: 11px; height: auto; padding: 0; }
/* 转圈：图标自带 svg，用 CSS 转它就行，不必引 el-loading 那套整页遮罩 */
.ans-spin { animation: ans-spin 1s linear infinite; }
@keyframes ans-spin { to { transform: rotate(360deg); } }

/* AI 比对徽标（模块 A）：小号胶囊，放结论标签同一行，不另起一行占地方 */
.ans-badge {
  margin-left: 2px; padding: 0 7px; border-radius: 999px;
  font-size: 10px; font-weight: 500; line-height: 18px;
}
/* 四条来源徽标的样式（--plan/--query/--agent/--rule）随徽标一起删掉了：
   没有元素再用它们。留着只会让人以为"这一版还在标来源"。 */
.ans-badge--fixed { color: #b45309; background: rgba(245, 158, 11, 0.16); }
.ans-badge--gap { color: var(--accent-ink); background: var(--accent-soft); }
.ans-badge--unknown { color: var(--text-3); background: var(--card-2); }

.chat-msg__note {
  display: inline-flex; align-items: center; gap: 4px; margin-top: 6px;
  font-size: 12px; color: var(--text-3); line-height: 1.5;
}
/* 没润色的具名原因（"本次数字校验没过"之类）。它紧跟在一个 margin-bottom: 8px
   的块后面，默认那 6px 会撑出一段没来由的空白；中性色是对的 ——
   它说的是"这次没轮到润色"，不是这条答案有错。 */
.chat-msg__note.ans-narration-note { margin-top: 2px; }

/* 失败原因：一条安静的事实说明，不是第二张错误卡。 */
.ans-failure {
  display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 8px;
  margin-top: 8px; padding-top: 7px; border-top: 1px dashed var(--line);
  font-size: 12px; color: var(--text-3); line-height: 1.55;
}
.ans-failure .el-icon { align-self: center; color: var(--warn-ink, var(--text-3)); }
.ans-failure__title { font-weight: 600; color: var(--text-2); }
.ans-failure__detail { color: var(--text-3); }
.ans-failure__action { color: var(--text-2); }

.chat-msg__foot {
  display: flex; align-items: center; justify-content: space-between;
  gap: 12px; margin-top: 4px;
}
.chat-msg__time { font-size: 12px; color: var(--text-mute); }
.chat-msg--user .chat-msg__time { text-align: right; }
/* 复制/更多操作等按钮：平时隐藏，鼠标悬停消息或键盘聚焦到按钮上才显现 ——
   它们不是每条都要用的东西，需要时就在那儿，不悬停时让正文保持干净。
   focus-within 保证纯键盘用户 Tab 进来也能看见（不能只靠 hover）。 */
.chat-msg__tools {
  display: flex; align-items: center; gap: 2px;
  opacity: 0; transition: opacity .18s ease;
}
.chat-msg:hover .chat-msg__tools,
.chat-msg__tools:focus-within { opacity: 1; }
.chat-msg__tools :deep(.el-button) { font-size: 12px; height: auto; padding: 2px 4px; color: var(--text-3); }
.chat-msg__tools :deep(.el-button:hover) { color: var(--accent); }

/* —— 结构化卡片（3c-2）：权威结论块里的"另一张摆法" ——
   配色沿用 --accent / --card-2 一套，不引入新色：卡片不是新的一层信息，
   是同一批数字的另一个视图，长得像"另一种数据源"反而是误导。 */
.ans-cards { display: flex; flex-direction: column; gap: 8px; margin-top: 8px; }
/* 数据卡片：玻璃拟态 + 渐变描边（与工作台大屏同一套视觉语言） */
.ans-card {
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid transparent;
  background:
    linear-gradient(160deg, rgba(239, 246, 255, 0.75), rgba(255, 255, 255, 0.6)) padding-box,
    linear-gradient(135deg, rgba(79, 140, 255, 0.3), rgba(34, 211, 238, 0.2)) border-box;
  box-shadow: 0 6px 18px -10px rgba(37, 99, 235, 0.22);
}
/* 卡片头一行：标题 + 度量名。用 flex 而不是各自成行 —— 度量名是个短词
   （「加权平均分」），独占一行会让每张卡高出十几像素，一屏少看一条回答。 */
.ans-card__head {
  display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px;
  margin-bottom: 6px;
}
.ans-card__title {
  font-size: 12px; font-weight: 600; color: var(--text-2);
  overflow-wrap: break-word;
}
/* 度量名（「加权平均分」「本月出勤率」）。**它不跟着标题一起藏** ——
   正文里那几行之所以允许被抑制，前提就是卡片把度量名也画出来了
   （见 answerLayout 的 coveredByRow），藏掉它就是让界面对不上自己的话。
   多意图时三张卡标题逐字相同，这一枚小字是唯一分得开它们的东西。 */
.ans-card__metric {
  padding: 0 6px; border-radius: 999px; font-size: 10px; line-height: 16px;
  color: var(--text-3); background: var(--bg-sunken, rgba(0,0,0,.03));
  border: 1px solid var(--line, #eee);
}
/* 榜 / 分组 / 两侧：名字 + 横条 + 数。
   用 grid 而不是"每行各自 flex"：三列的宽度由容器**一次算定**，于是每一行的
   轨道一样长。每行各自 flex 时名字列取自身宽度，轨道长度就跟着名字长短变 ——
   探针量到的实况是同一张卡里轨道从 220px 到 160px，
   于是"78.4 分"（220 的 98%）的柱子比"80.2 分"（172 的 100%）还长。
   数字全对，图在说谎。
   名次列（--rank）由 `barClass` 按卡片加上：只有排名卡片有这一列，
   它占的是最左边那个窄格，加上之后名字列相应收窄。 */
.ans-card__bars {
  display: grid; grid-template-columns: minmax(0, 34%) minmax(40px, 1fr) auto;
  gap: 4px 8px; align-items: center;
}
.ans-card__bars--rank {
  grid-template-columns: auto minmax(0, 28%) minmax(40px, 1fr) auto;
}
/* 行容器本身不产生盒子，几个 span 直接当 grid 的格子 */
.ans-card__row { display: contents; }
/* 名次列：「1」「2」这类序号。它**必须画出来** —— 正文里那个行首序号
   （`1. 张伟 88.5 分`）正是靠它才敢省掉（见 answerLayout 的 coveredByRow）。 */
.ans-card__rank {
  justify-self: end; font-size: 11px; color: var(--text-3);
  font-variant-numeric: tabular-nums;
}
/* 名字格：主行是姓名，底下可以再挂一行样本量。两行同属一格，
   于是 grid 里它仍只是一列 —— 轨道不会因为多了一行而变位置。 */
.ans-card__label { display: flex; flex-direction: column; min-width: 0; }
.ans-card__name {
  font-size: 12px; color: var(--text-2); min-width: 0;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
/* 样本量（「3 个班」「2 条」）。比名字再淡一档：它是"这个数是怎么算出来的"
   里的分母，读者第二眼才需要它。同样不许藏 —— 正文那一行的抑制依据里有它。 */
.ans-card__meta { font-size: 10px; color: var(--text-mute); white-space: nowrap; }
/* 轨道用 --line-strong：它要说明的是"满格到这里"，看不见就白画 ——
   第一版用的 --line-2 量出来是 #f0f0f0 铺在 #fafafa 的卡上（深色下
   0.05 铺在 0.06 上），两个主题里轨道和卡面几乎同色，
   于是"30 条 / 42 条"只剩两根悬空的线，看不出满格在哪。
   高度 8px → 6px（批次八）：柱子的**数**才是要看的，轨道只是刻度尺；
   8px 的实心条在 12px 的名字旁边太抢眼，卡里最响的应该是数字。 */
.ans-card__track {
  flex: 1 1 auto; height: 6px; min-width: 40px;
  background: var(--line-strong); border-radius: 3px; overflow: hidden;
}
.ans-card__fill {
  display: block; height: 100%; border-radius: 3px;
  background: var(--accent); transition: width 0.25s var(--ease, ease);
}
/* 数字列取最宽那串的宽度并右对齐：数字串长短不一也会让轨道差几个像素
   （tabular-nums 只保证数字等宽，"80 分"仍比"78.4 分"短两个字符）。
   **这是卡片里最重的一档**（14px / 700 / --text-1）：柱子画的正是它，
   之前它 12px 且用的是 --text-2，比旁边的姓名还淡 —— 用户说的
   "重点不突出"，在卡片里就是这一处。 */
.ans-card__num {
  justify-self: end; font-size: 14px; font-weight: 700; color: var(--text-1);
  font-variant-numeric: tabular-nums; white-space: nowrap;
}
/* 趋势：一排竖柱 + 底下的轴标签。柱子高度按各自的值算，空桶就是 0 高 */
.ans-card__cols {
  display: flex; align-items: flex-end; gap: 4px;
  height: 62px; padding-bottom: 14px; border-bottom: 1px solid var(--line, #eee);
}
.ans-card__col {
  flex: 1 1 0; min-width: 0; height: 100%;
  display: flex; flex-direction: column; justify-content: flex-end; align-items: center;
  gap: 3px; position: relative;
}
.ans-card__colbar {
  width: 100%; max-width: 22px; border-radius: 3px 3px 0 0;
  background: var(--accent); transition: height 0.25s var(--ease, ease);
}
.ans-card__collabel {
  position: absolute; bottom: -14px; font-size: 10px; color: var(--text-3);
  white-space: nowrap;
}
.ans-card__delta {
  margin-top: 8px; padding-top: 6px; border-top: 1px dashed var(--line, #eee);
  font-size: 12px; color: var(--text-2); overflow-wrap: break-word;
}
.ans-card__note { margin-top: 4px; font-size: 11px; color: var(--text-mute); }
/* 模块导出的完整 CSV 在气泡里只留一行说明（正文里那份 CSV 一行都不进 DOM） */
.ans-card__csv { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; }
.ans-card__csv-rows {
  font-size: 12px; font-weight: 600; color: var(--text-1);
  font-variant-numeric: tabular-nums;
}
.ans-card__csv-hint { font-size: 11px; color: var(--text-mute); }

/* P5 数字口径说明：结论块底部一行小字卡，hover/点击看口径 */
.ans-caliber {
  display: flex; flex-wrap: wrap; align-items: center; gap: 6px;
  margin-top: 10px; padding-top: 8px; border-top: 1px dashed var(--line);
}
.ans-caliber__label { font-size: 11px; color: var(--text-3); margin-right: 2px; }
.ans-caliber__chip {
  cursor: help; font-size: 11.5px; color: var(--text-2);
  padding: 1px 8px; border-radius: 999px;
  border: 1px solid var(--line); background: var(--card-2);
}
.ans-caliber__chip:hover { color: var(--accent); border-color: var(--accent); }
.ans-caliber__body { font-size: 12.5px; line-height: 1.6; color: var(--text-1); }


/* 批次 7：相关页面收成气泡右下角一个极小 ↗，hover / 键盘聚焦才展开。
   正文里不再摆一排「相关页面」，按钮森林从这一层开始消失。 */
.ans-refs-hover { position: absolute; right: 36px; bottom: 4px; }
.ans-refs-hover__btn {
  border: 0; background: transparent; padding: 2px 5px;
  font-size: 13px; line-height: 1; color: var(--text-mute);
  cursor: pointer; border-radius: 6px;
  opacity: 0; transition: opacity .15s ease;
}
.chat-msg__bubble:hover .ans-refs-hover__btn,
.ans-refs-hover:focus-within .ans-refs-hover__btn { opacity: 1; }
.ans-refs-hover__btn:hover { background: var(--accent-soft); color: var(--accent); }
.ans-refs-hover__list {
  position: absolute; right: 0; bottom: 100%;
  display: none; flex-direction: column; gap: 5px;
  min-width: 150px; padding: 7px 10px;
  background: var(--surface-overlay); border: 1px solid var(--line);
  border-radius: var(--r-sm); box-shadow: var(--sh);
  z-index: 6;
}
.ans-refs-hover:hover .ans-refs-hover__list,
.ans-refs-hover:focus-within .ans-refs-hover__list { display: flex; }
.ans-refs-hover__link {
  font-size: 12px; color: var(--text-2); text-decoration: none;
  white-space: nowrap; cursor: pointer;
}
.ans-refs-hover__link:hover { color: var(--accent); text-decoration: underline; }
@media (hover: none) { .ans-refs-hover__btn { opacity: .55; } }

/* 复制：气泡右下角只留一枚极小的图标，文字给读屏。 */
.ans-copy-btn {
  position: absolute; right: 10px; bottom: 4px;
  width: 20px; height: 20px; padding: 0;
  display: inline-flex; align-items: center; justify-content: center;
  border: 0; border-radius: 6px; background: transparent;
  color: var(--text-mute); font-size: 13px; cursor: pointer;
  opacity: .45;
  transition: opacity .15s ease, background .15s ease, color .15s ease;
}
.chat-msg__bubble:hover .ans-copy-btn,
.ans-copy-btn:focus-visible {
  opacity: 1;
  background: var(--accent-soft);
  color: var(--accent);
}
.ans-copy-btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
@media (hover: none) { .ans-copy-btn { opacity: .65; } }

/* 批次一 1B：正文里的姓名。**下划线要一直有**，不能只在 hover 时出现 ——
   正文里混着"成绩""谈话"这些普通词，只在悬停时才显形的链接等于没有提示，
   用户不会一边读一边扫鼠标。颜色用 accent，和结论正文区分开但不抢眼。 */
.name-link {
  color: var(--accent);
  text-decoration: underline;
  text-decoration-style: dotted;
  text-underline-offset: 2px;
  cursor: pointer;
}
.name-link:hover { text-decoration-style: solid; }

/* AI 写提案确认卡：确认/取消只在这张卡上发生，样式突出"这一步还没落库"。
   底色用 accent-soft 而不是 card-2 —— 它是会话里唯一"等你点头"的东西，
   和普通气泡、兜底块要一眼分得开。状态变绿/变灰后整卡弱化，只剩记录作用。 */
.write-card {
  margin-top: 8px; padding: 10px 12px; border-radius: var(--r-sm);
  background: var(--accent-soft); border: 1px solid var(--accent-line);
  transition: opacity 0.2s var(--ease);
}
.write-card--done,
.write-card--cancelled,
.write-card--invalid,
.write-card--failed,
.write-card--expired {
  background: var(--card-2, #fafafa); border-color: var(--line, #eee); opacity: 0.85;
}
.write-card__head {
  display: flex; align-items: center; gap: 6px;
  font-size: 12px; font-weight: 600; color: var(--text-1); margin-bottom: 6px;
}
.write-card__head .el-icon { color: var(--accent); }
.write-card__meta {
  display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 10px;
  margin: 6px 0 8px; font-size: 11.5px; color: var(--text-3);
}
.write-card__risk { color: var(--warn-ink); }
.write-card__badge {
  margin-left: auto; padding: 1px 8px; border-radius: 999px;
  font-size: 11px; font-weight: 500; color: var(--accent);
  background: var(--accent-line);
}
.write-card--done .write-card__badge { color: var(--success-ink); background: var(--ok-soft, #f6ffed); }
.write-card--cancelled .write-card__badge,
.write-card--expired .write-card__badge { color: var(--text-mute); background: var(--line, #eee); }
.write-card__rows { display: flex; flex-direction: column; gap: 3px; margin-bottom: 8px; }
.write-card__row { display: flex; align-items: center; gap: 8px; font-size: 12px; line-height: 1.5; }
.write-card__field { flex: 0 0 72px; color: var(--text-3); }
.write-card__old { color: var(--text-mute); text-decoration: line-through; word-break: break-all; }
.write-card__old:empty { display: none; }
.write-card__arrow { color: var(--text-mute); }
.write-card__new { color: var(--text-1); font-weight: 600; word-break: break-all; }
.write-card__actions { display: flex; gap: 8px; }

/* 下一步建议：只留一条淡字（↳ 开头），不再有「更多」。
   它像"顺嘴一问"，不是按钮组；相关页面另走右下角 ↗。 */
.ans-next {
  display: flex; align-items: baseline; gap: 6px;
  margin-top: 10px;
}
.ans-next__label { font-size: 10px; color: var(--text-mute); letter-spacing: .04em; }
.ans-next__link {
  border: 0; background: transparent; padding: 0;
  font: inherit; font-size: 12px; color: var(--accent);
  cursor: pointer; text-align: left;
}
.ans-next__link:hover { text-decoration: underline; }
.ans-next__link:disabled { opacity: .5; cursor: default; }

/* 依据入口：气泡右上角极小的一行字，点开弹层看分组。
   依据多时弹层自己滚，不另开第二套页面。 */
.ans-bubble__meta {
  display: flex; align-items: center; justify-content: flex-end;
  gap: 6px; min-height: 18px; margin-bottom: 4px;
}
.ans-sources-trigger {
  border: 0; background: transparent; padding: 0;
  color: var(--text-mute); font: inherit; font-size: 10.5px;
  cursor: pointer;
}
.ans-sources-trigger:hover { color: var(--accent); text-decoration: underline; }
.ans-sources-trigger:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; border-radius: 3px; }
.ans-sources-pop__body {
  display: flex; flex-direction: column; gap: 8px;
  max-height: 360px; overflow-y: auto;
}
.ans-sources-pop__title { font-size: 12px; color: var(--text-2); }
.ans-sources__group { display: flex; flex-direction: column; gap: 2px; }
.ans-sources__item { font-size: 11.5px; color: var(--text-3); }
.ans-sources__snippets { margin: 0; padding-left: 14px; }
.ans-sources__snippets li { font-size: 11.5px; color: var(--text-mute); line-height: 1.5; overflow-wrap: break-word; }

/* 答不上来时的档位提示（批次 4）。原来是一个虚线主色底的"按钮块"，
   压迫感太强；现在压成气泡底部一行淡字 + 一个小链接，像"顺带提一句"。 */
.ans-tier-hint {
  display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 8px;
  margin-top: 8px;
}
.ans-tier-hint__note { font-size: 12px; color: var(--text-mute); line-height: 1.5; }
.ans-tier-hint__link { font-size: 12px; }

/* 纯 CSS keyframes 是不尊重 prefers-reduced-motion 的（typewriter.js 里那套尊重）。
   这一处只在"等第一层答案"的极短窗口内出现，保留动画，
   但补上媒体查询，让系统设了"减少动态效果"的用户看到的是一句静态文案。 */
/* 这个指示器原来靠 .chat-msg__text 拿到气泡底色，现在助手气泡改成了 .ans-block，
   底色得自己带 —— 否则等待第一层答案的那两秒里，屏幕上只有三个点悬在空中。 */
.typing-indicator {
  display: flex; align-items: center; gap: 10px; padding: 14px 18px;
  border-radius: 12px; border-bottom-left-radius: 4px;
  background: var(--card-2, #fafafa);
}
.typing-indicator__text { font-size: 13px; color: var(--text-2); }
.typing-indicator__dots { display: flex; gap: 4px; flex: 0 0 auto; }
.typing-indicator__dots span { width: 6px; height: 6px; border-radius: 50%; background: var(--text-mute); animation: typing 1.4s infinite; }
.typing-indicator__dots span:nth-child(2) { animation-delay: 0.2s; }
.typing-indicator__dots span:nth-child(3) { animation-delay: 0.4s; }
@keyframes typing { 0%, 60%, 100% { transform: translateY(0); } 30% { transform: translateY(-6px); } }
@media (prefers-reduced-motion: reduce) {
  .typing-indicator__dots span { animation: none; opacity: 0.6; }
  .chat-welcome, .chat-msg, .ans-spin { animation: none !important; }
  .chat-msg__tools, .ans-card__fill, .ans-card__colbar { transition: none !important; }
}

/* 快捷问法已撤掉；输入区自己带一条轻分隔线。 */

.ai-panel--compact .chat-input { padding: 10px 12px 12px; }
.chat-input :deep(.el-textarea__inner) { resize: none; }
.chat-input__actions { display: flex; justify-content: space-between; align-items: center; margin-top: 8px; }
.chat-input__buttons { display: flex; align-items: center; gap: 8px; }

/* ============================================================
   视觉重做 · 参照豆包（第 2 步 / 只加不改）
   ------------------------------------------------------------
   写法说明：**追加覆盖**，不动上面任何一条规则。
   原因有二：① 上面是一年多攒下来的，删一条不知道会牵动哪个视图；
   ② CSS 同块内后写的同优先级规则会赢，所以这一层能稳定盖住旧值 ——
   等这一版你点头了，再回头把被盖住的旧规则清掉（那时有截图对照，敢删）。

   豆包那种"干净"，靠三件事：**留白大、卡片化少、边框轻**。
   所以这一层主要在做减法：把"每块都像一张卡"改成"一条一条的正文"。
   ============================================================ */

/* ① 会话列：宽屏给到 920，正文仍收在舒适阅读宽度；窄屏逐级回落到 880 / 820 */
.chat-inner {
  max-width: 920px;
  margin: 0 auto;
  width: 100%;
}

@media (max-width: 1365px) {
  .chat-inner { max-width: 880px; }
}

@media (max-width: 1120px) {
  .chat-inner { max-width: 820px; }
}

.ai-panel--compact .chat-inner {
  max-width: 100%;
}

/* ② 助手消息：去卡片化 —— 无底、无框、无影，就是一段文字 */
.chat-msg--assistant .chat-msg__content {
  background: transparent;
  border: 0;
  box-shadow: none;
  padding: 0;
  border-radius: 0;
  line-height: var(--lh-body, 1.66);
}

.chat-msg--assistant .chat-msg__content {
  max-width: 820px;
}

.chat-msg--assistant .chat-msg__content--data {
  max-width: 100%;
}

.chat-msg--user .chat-msg__content {
  max-width: 70%;
}

.chat-messages {
  background-image: linear-gradient(180deg, var(--accent-soft), transparent 180px);
  background-repeat: no-repeat;
}

/* 短回答不套面板：只是正文 + 时间，不再像一只大气泡。 */
.chat-msg--assistant .chat-msg__content:not(.chat-msg__content--reading) .chat-msg__bubble {
  background: transparent;
  border: 0;
  box-shadow: none;
  padding-left: 0;
  padding-right: 0;
}

/* 长回答进入轻阅读面板：浅底、极轻边、左侧 2px 品牌线，无气泡尾巴、无重阴影。 */
.chat-msg--assistant .chat-msg__content--reading .chat-msg__bubble {
  position: relative;
  background: var(--chat-glass-bg);
  border: 1px solid var(--chat-glass-line);
  border-radius: 15px;
  border-top-left-radius: 15px;
  box-shadow: var(--chat-glass-shadow);
  -webkit-backdrop-filter: var(--chat-glass-blur);
  backdrop-filter: var(--chat-glass-blur);
  padding: 14px 16px 12px 18px;
}

.chat-msg--assistant .chat-msg__content--reading .chat-msg__bubble::before {
  content: '';
  position: absolute;
  left: 0;
  top: 14px;
  bottom: 14px;
  width: 2px;
  border-radius: 2px;
  background: var(--accent);
  opacity: 0.55;
}

.chat-msg--assistant .chat-msg__content--reading .ans-cards,
.chat-msg--assistant .chat-msg__content--data .ans-cards {
  margin-top: 10px;
}

/* 用户消息：低饱和品牌底 + 单层磨砂；不再使用主色实底。 */
.chat-msg--user .chat-msg__text {
  background: var(--chat-user-glass-bg);
  color: var(--chat-user-text);
  border: 1px solid var(--chat-user-glass-line);
  -webkit-backdrop-filter: var(--chat-glass-blur);
  backdrop-filter: var(--chat-glass-blur);
  box-shadow: none;
}

/* 输入区只做更轻的一层，滚动时模糊半径不变。 */
.chat-input {
  background: var(--chat-glass-bg);
  -webkit-backdrop-filter: var(--chat-glass-blur);
  backdrop-filter: var(--chat-glass-blur);
}

@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .chat-msg--assistant .chat-msg__content--reading .chat-msg__bubble,
  .chat-msg--user .chat-msg__text,
  .chat-input {
    background: var(--card-2);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}

.ai-panel--compact .chat-msg--assistant .chat-msg__content,
.ai-panel--compact .chat-msg--assistant .chat-msg__content--data,
.ai-panel--compact .chat-msg--user .chat-msg__content {
  max-width: 100%;
}

/* 证据与执行过程工作台：宽屏右侧、窄屏底部，只承载证据，不再复制整段正文。 */
.ai-evidence-drawer {
  max-width: 100vw;
}
.ai-evidence-drawer .el-drawer__body {
  padding: 0;
  overflow: hidden;
}
.ans-workbench {
  height: 100%;
  overflow-y: auto;
  padding: 22px 22px 28px;
  background: var(--bg);
  color: var(--text-1);
}
.ans-workbench__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--line-2);
}
.ans-workbench__eyebrow {
  font-size: 11px;
  letter-spacing: .08em;
  color: var(--text-mute);
}
.ans-workbench__title {
  margin-top: 4px;
  font-size: 18px;
  font-weight: 650;
  line-height: 1.45;
}
.ans-workbench__close {
  border: 0;
  background: transparent;
  color: var(--text-3);
  width: 28px;
  height: 28px;
  border-radius: 8px;
  cursor: pointer;
}
.ans-workbench__close:hover,
.ans-workbench__close:focus-visible {
  color: var(--accent);
  background: var(--accent-soft);
}
.ans-workbench__section {
  padding: 16px 0;
  border-bottom: 1px solid var(--line-2);
}
.ans-workbench__section:last-child {
  border-bottom: 0;
}
.ans-workbench__section-title {
  margin-bottom: 8px;
  font-size: 12px;
  font-weight: 650;
  color: var(--text-2);
}
.ans-workbench__links {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 14px;
}
.ans-workbench__link {
  color: var(--accent);
  font-size: 13px;
  text-decoration: none;
  cursor: pointer;
}
.ans-workbench__link:hover {
  text-decoration: underline;
}
.ans-workbench__empty {
  padding: 22px 0;
  color: var(--text-mute);
  font-size: 13px;
}

/* ③ 助手正文：提要一行略大，明细松行高（中文 1.75 比 1.5 好读得多） */
.ans-block { border-radius: var(--r-md, 12px); }
.ans-block--authority {
  background: transparent;
  border: 0;
  box-shadow: none;
  padding: 0;
}
.ans-block--authority .chat-msg__text { max-width: 700px; font-size: 15px; line-height: 1.75; }
.ans-block--authority .ans-lead { font-size: 16px; font-weight: 600; line-height: 1.6; }

/* ④ 输入条：贴底的圆角框，聚焦时只加深描边（不要发光） */
.chat-input {
  position: sticky;
  bottom: 0;
  background: var(--bg, transparent);
  border-top: 1px solid var(--line-2);
  padding: 10px 0 14px;
}
.chat-input__status {
  display: flex; align-items: center; justify-content: space-between;
  gap: 8px; margin-bottom: 6px; font-size: 12px; color: var(--text-mute);
}
.chat-input__length {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--card-2);
  color: var(--text-2);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.chat-input__length-key { color: var(--text-mute); }
.chat-input__length:hover { color: var(--accent); border-color: var(--accent-line); }
.chat-input__length:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 3px; }
.chat-input__right { display: inline-flex; align-items: center; gap: 8px; }
.chat-input__model { color: var(--text-3); }
.chat-input__generating { color: var(--accent); }
.ai-panel--compact .chat-input__status { margin-bottom: 4px; }
.chat-input :deep(.el-textarea__inner) {
  border-radius: var(--r-lg, 16px);
  padding: 12px 16px;
  box-shadow: none;
  border: 1px solid var(--line, rgba(0,0,0,.08));
}
.chat-input :deep(.el-textarea__inner:focus) {
  border-color: var(--accent, #2563eb);
  box-shadow: none;
}

/* ⑤ 空态：招呼语大一点、居中 */
.chat-welcome { text-align: center; padding: 24px 8px; }

/* ⑦ 折叠的原结论：一条安静的细线，别做成第二张卡 */
.ans-original { margin-top: 10px; }
.ans-original > summary {
  cursor: pointer;
  font-size: 13px;
  color: var(--text-3, #888);
  padding: 2px 0;
  list-style: none;
}
.ans-original > summary::before { content: '▸ '; }
.ans-original[open] > summary::before { content: '▾ '; }
.ans-original__body { margin-top: 6px; color: var(--text-2, #555); }

/* 批次 3b：回答正文流式 —— 生成中的临时块，做完核对后由最终气泡接替。 */
.ans-live {
  margin: 0 0 8px;
  padding: 10px 12px;
  border-radius: var(--r-sm, 8px);
  background: var(--card-2, #fafafa);
  border: 1px dashed var(--line, #e5e5e5);
}
.ans-live__label {
  font-size: 11px;
  font-weight: 600;
  color: var(--text-mute);
  margin-bottom: 4px;
}
.ans-live__text {
  font-size: 13px;
  line-height: 1.65;
  color: var(--text-2);
  white-space: pre-wrap;
  overflow-wrap: break-word;
  max-height: 220px;
  overflow-y: auto;
}

/* ⑧ 头像（2.3.4）：动画人物头像，助手不再弱化 —— 头像本来就该看得清 */
</style>
