<template>
  <!-- 根节点阻止内部点击冒泡到 document，确保只有点击组件外部才收起弹窗 -->
  <div ref="rootEl" class="ai-robot" @click.stop>
    <!-- 头顶分析气泡：展示当前监控态势的 AI 摘要 -->
    <transition name="ai-pop">
      <div v-if="bubbleVisible && !panelOpen" class="ai-robot-bubble" role="status">
        <div class="ai-bubble-head">
          <span class="ai-bubble-title">
            <span class="ai-bubble-dot"></span>
            AI 分析
          </span>
          <span class="ai-bubble-actions">
            <button
              class="ai-bubble-refresh"
              type="button"
              title="重新分析"
              aria-label="重新分析"
              :disabled="analysisLoading"
              @click="loadAnalysis"
            >
              ↻
            </button>
            <button
              class="ai-bubble-close"
              type="button"
              title="关闭"
              aria-label="关闭分析气泡"
              @click="bubbleVisible = false"
            >
              ×
            </button>
          </span>
        </div>
        <div class="ai-bubble-body">
          <span v-if="analysisLoading" class="ai-bubble-loading">正在分析当前监控态势…</span>
          <span v-else-if="analysisError" class="ai-bubble-error">{{ analysisError }}</span>
          <div v-else class="ai-bubble-text" v-html="renderMarkdown(bubbleText)"></div>
        </div>
        <button class="ai-bubble-ask" type="button" @click="openPanel">点我问运维问题</button>
      </div>
    </transition>

    <!-- 问答面板 -->
    <transition name="ai-pop">
      <div v-if="panelOpen" class="ai-chat-panel" role="dialog" aria-label="AI 运维助手">
        <div class="ai-chat-head">
          <div class="ai-chat-title-wrap">
            <span class="ai-chat-title">运维 AI 助手</span>
            <span v-if="modelLabel" class="ai-chat-sub">{{ modelLabel }}</span>
          </div>
          <div class="ai-chat-head-actions">
            <button class="ai-chat-clear" type="button" title="清空对话" @click="clearChat">清空</button>
            <button class="ai-chat-close" type="button" title="关闭" aria-label="关闭对话" @click="panelOpen = false">
              ×
            </button>
          </div>
        </div>

        <div ref="msgBox" class="ai-chat-messages">
          <div v-if="!messages.length" class="ai-chat-empty">
            <p>可以问我当前告警、主机离线、拨测异常等运维问题。</p>
            <div class="ai-quick-list">
              <button
                v-for="q in quickQuestions"
                :key="q"
                class="ai-quick-chip"
                type="button"
                :disabled="sending"
                @click="ask(q)"
              >
                {{ q }}
              </button>
            </div>
          </div>
          <div v-for="(m, i) in messages" :key="i" class="ai-msg" :class="'ai-msg-' + m.role">
            <div class="ai-msg-role">{{ m.role === 'user' ? '我' : 'AI' }}</div>
            <div
              v-if="m.role === 'assistant' && !m.error"
              class="ai-msg-content ai-msg-md"
              v-html="renderMarkdown(m.content)"
            ></div>
            <div v-else class="ai-msg-content">{{ m.content }}</div>
          </div>
          <div v-if="sending" class="ai-msg ai-msg-assistant">
            <div class="ai-msg-role">AI</div>
            <div class="ai-msg-content ai-msg-pending">正在思考…</div>
          </div>
        </div>

        <div class="ai-chat-input-row">
          <input
            v-model="question"
            class="ai-chat-input"
            type="text"
            placeholder="输入运维问题，回车发送"
            :disabled="sending"
            @keyup.enter="send"
          />
          <button class="ai-chat-send" type="button" :disabled="sending || !question.trim()" @click="send">
            发送
          </button>
        </div>
      </div>
    </transition>

    <!-- 右下角机器人按钮 -->
    <button
      class="ai-robot-toggle"
      :class="{ open: panelOpen }"
      type="button"
      aria-label="打开 AI 运维助手"
      @click="togglePanel"
    >
      <svg viewBox="0 0 64 64" class="ai-robot-svg" aria-hidden="true">
        <line x1="32" y1="6" x2="32" y2="16" stroke="currentColor" stroke-width="3" stroke-linecap="round" />
        <circle cx="32" cy="5" r="3" fill="currentColor" />
        <rect x="12" y="16" width="40" height="30" rx="9" fill="none" stroke="currentColor" stroke-width="3.5" />
        <circle cx="24" cy="30" r="3.5" fill="currentColor" />
        <circle cx="40" cy="30" r="3.5" fill="currentColor" />
        <path d="M24 38 Q32 43 40 38" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" />
        <rect x="6" y="26" width="5" height="10" rx="2.5" fill="currentColor" />
        <rect x="53" y="26" width="5" height="10" rx="2.5" fill="currentColor" />
        <path d="M22 46 L18 55 M42 46 L46 55" stroke="currentColor" stroke-width="3" stroke-linecap="round" />
      </svg>
    </button>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import http from '../../api/http'
import { renderMarkdown } from '../../utils/markdown'

// 快捷问题：覆盖最常见的值班排查入口，点击后直接发送
const quickQuestions = [
  '当前有哪些紧急告警？',
  '哪些主机离线了？',
  '拨测有没有异常？',
  '总结一下当前系统状态',
]

const analysis = ref(null)
const analysisLoading = ref(false)
const analysisError = ref('')
const bubbleVisible = ref(true)
const panelOpen = ref(false)
const messages = ref([])
const question = ref('')
const sending = ref(false)
const msgBox = ref(null)
const rootEl = ref(null)

const bubbleText = computed(() => {
  const a = analysis.value
  if (!a) return ''
  if (a.enabled === false || a.ready === false) {
    return a.message || 'AI 助手未启用，请管理员在「系统设置 → AI 助手」中配置模型'
  }
  return a.summary || a.message || '暂无分析结果'
})

const modelLabel = computed(() => (analysis.value && analysis.value.model ? `模型 ${analysis.value.model}` : ''))

// 加载当前监控态势分析；失败时在气泡内给出可重试的错误
async function loadAnalysis() {
  analysisLoading.value = true
  analysisError.value = ''
  bubbleVisible.value = true
  try {
    analysis.value = await http.aiAnalysis()
  } catch (e) {
    analysisError.value = (e && e.message) || 'AI 分析失败，请稍后重试'
  } finally {
    analysisLoading.value = false
  }
}

function openPanel() {
  panelOpen.value = true
  scrollToBottom()
}

function togglePanel() {
  panelOpen.value = !panelOpen.value
  if (panelOpen.value) {
    scrollToBottom()
  }
}

function clearChat() {
  messages.value = []
  question.value = ''
}

function scrollToBottom() {
  nextTick(() => {
    if (msgBox.value) msgBox.value.scrollTop = msgBox.value.scrollHeight
  })
}

// 发送问题：携带最近 10 条成功对话作为上下文；失败也落到对话里方便查看
async function ask(text) {
  const q = (text == null ? question.value : text).trim()
  if (!q || sending.value) return
  const history = messages.value
    .filter((m) => !m.error)
    .map((m) => ({ role: m.role, content: m.content }))
    .slice(-10)
  messages.value.push({ role: 'user', content: q })
  question.value = ''
  sending.value = true
  scrollToBottom()
  try {
    const res = await http.aiChat({ question: q, history })
    messages.value.push({ role: 'assistant', content: (res && res.answer) || '（模型未返回内容）' })
    if (res && res.model && analysis.value) {
      analysis.value = { ...analysis.value, model: res.model }
    }
  } catch (e) {
    messages.value.push({
      role: 'assistant',
      content: '请求失败：' + ((e && e.message) || '请稍后重试'),
      error: true,
    })
  } finally {
    sending.value = false
    scrollToBottom()
  }
}

function send() {
  ask()
}

// 点击页面其他区域时收起问答面板与气泡，避免遮挡页面内容
function onDocumentClick(e) {
  if (rootEl.value && e.target instanceof Node && !rootEl.value.contains(e.target)) {
    panelOpen.value = false
    bubbleVisible.value = false
  }
}

onMounted(() => {
  loadAnalysis()
  document.addEventListener('click', onDocumentClick)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick)
})
</script>

<style scoped>
.ai-robot {
  position: fixed;
  right: 22px;
  bottom: 22px;
  z-index: 3000;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
}

.ai-robot-bubble {
  position: absolute;
  right: 0;
  bottom: 86px;
  width: 420px;
  max-width: calc(100vw - 44px);
  max-height: min(440px, calc(100vh - 140px));
  overflow-y: auto;
  padding: 14px 16px;
  border: 1px solid var(--bd, #2a3342);
  border-radius: var(--r-lg, 14px);
  background: var(--s1, #151b26);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.35);
  color: var(--t1, #e6edf5);
}

.ai-bubble-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.ai-bubble-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--t2, #a9b4c2);
  letter-spacing: 0.02em;
}

.ai-bubble-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--accent, #4f8cff);
  box-shadow: 0 0 8px var(--accent, #4f8cff);
}

.ai-bubble-actions {
  display: inline-flex;
  gap: 4px;
}

.ai-bubble-refresh,
.ai-bubble-close,
.ai-chat-close,
.ai-chat-clear {
  border: none;
  background: transparent;
  color: var(--t3, #7f8b99);
  cursor: pointer;
  font-size: 15px;
  line-height: 1;
  padding: 2px 5px;
  border-radius: 6px;
}

.ai-bubble-refresh:hover,
.ai-bubble-close:hover,
.ai-chat-close:hover,
.ai-chat-clear:hover {
  color: var(--t1, #e6edf5);
  background: var(--fill-1, rgba(255, 255, 255, 0.06));
}

.ai-bubble-body {
  font-size: 14px;
  line-height: 1.75;
  word-break: break-word;
}

/* 模型输出经 renderMarkdown 转义后渲染，这里只负责排版 */
.ai-bubble-text :deep(p),
.ai-msg-md :deep(p) {
  margin: 0 0 8px;
}

.ai-bubble-text :deep(p:last-child),
.ai-msg-md :deep(p:last-child) {
  margin-bottom: 0;
}

.ai-bubble-text :deep(ul),
.ai-bubble-text :deep(ol),
.ai-msg-md :deep(ul),
.ai-msg-md :deep(ol) {
  margin: 4px 0 10px;
  padding-left: 20px;
}

.ai-bubble-text :deep(li),
.ai-msg-md :deep(li) {
  margin: 3px 0;
}

.ai-bubble-text :deep(h4),
.ai-msg-md :deep(h4) {
  margin: 10px 0 6px;
  font-size: 14px;
  font-weight: 600;
}

.ai-bubble-text :deep(strong),
.ai-msg-md :deep(strong) {
  color: var(--t1, #f3f7fc);
  font-weight: 600;
}

.ai-bubble-text :deep(code),
.ai-msg-md :deep(code) {
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.09);
  color: #9ecbff;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.92em;
}

.ai-bubble-text :deep(hr),
.ai-msg-md :deep(hr) {
  margin: 10px 0;
  border: none;
  border-top: 1px solid var(--bd, #2a3342);
}

.ai-bubble-loading {
  color: var(--t3, #7f8b99);
}

.ai-bubble-error {
  color: var(--danger, #f56c6c);
}

.ai-bubble-ask {
  margin-top: 10px;
  border: 1px solid var(--bd, #2a3342);
  background: var(--fill-1, rgba(255, 255, 255, 0.05));
  color: var(--accent, #4f8cff);
  border-radius: 8px;
  padding: 5px 10px;
  font-size: 12px;
  cursor: pointer;
}

.ai-bubble-ask:hover {
  background: var(--fill-2, rgba(79, 140, 255, 0.12));
}

.ai-chat-panel {
  position: absolute;
  right: 0;
  bottom: 86px;
  width: 520px;
  max-width: calc(100vw - 32px);
  height: min(420px, calc(100vh - 120px));
  min-height: 320px;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--bd, #2a3342);
  border-radius: var(--r-lg, 14px);
  background: var(--s1, #151b26);
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.4);
  color: var(--t1, #e6edf5);
  overflow: hidden;
}

.ai-chat-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 16px;
  border-bottom: 1px solid var(--bd, #2a3342);
}

.ai-chat-title-wrap {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.ai-chat-title {
  font-size: 15px;
  font-weight: 600;
}

.ai-chat-sub {
  font-size: 11px;
  color: var(--t3, #7f8b99);
}

.ai-chat-head-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.ai-chat-clear {
  font-size: 12px;
}

.ai-chat-messages {
  flex: 1;
  overflow-y: auto;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.ai-chat-empty {
  color: var(--t3, #7f8b99);
  font-size: 13px;
  line-height: 1.6;
}

.ai-chat-empty p {
  margin: 0 0 10px;
}

.ai-quick-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.ai-quick-chip {
  border: 1px solid var(--bd, #2a3342);
  background: var(--fill-1, rgba(255, 255, 255, 0.05));
  color: var(--t2, #a9b4c2);
  border-radius: 999px;
  padding: 5px 10px;
  font-size: 12px;
  cursor: pointer;
}

.ai-quick-chip:hover:not(:disabled) {
  border-color: var(--accent, #4f8cff);
  color: var(--accent, #4f8cff);
}

.ai-msg {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-width: 94%;
}

.ai-msg-user {
  align-self: flex-end;
  align-items: flex-end;
}

.ai-msg-assistant {
  align-self: flex-start;
  align-items: flex-start;
}

.ai-msg-role {
  font-size: 11px;
  color: var(--t3, #7f8b99);
}

.ai-msg-content {
  padding: 10px 12px;
  border-radius: 10px;
  font-size: 14px;
  line-height: 1.75;
  white-space: pre-wrap;
  word-break: break-word;
}

.ai-msg-md {
  white-space: normal;
}

.ai-msg-user .ai-msg-content {
  background: var(--accent, #4f8cff);
  color: #fff;
}

.ai-msg-assistant .ai-msg-content {
  background: var(--fill-1, rgba(255, 255, 255, 0.06));
  color: var(--t1, #e6edf5);
}

.ai-msg-pending {
  color: var(--t3, #7f8b99);
}

.ai-chat-input-row {
  display: flex;
  gap: 10px;
  padding: 12px 14px;
  border-top: 1px solid var(--bd, #2a3342);
}

.ai-chat-input {
  flex: 1;
  min-width: 0;
  border: 1px solid var(--bd, #2a3342);
  border-radius: 8px;
  background: var(--bg, #0d1117);
  color: var(--t1, #e6edf5);
  padding: 10px 12px;
  font-size: 14px;
  outline: none;
}

.ai-chat-input:focus {
  border-color: var(--accent, #4f8cff);
}

.ai-chat-send {
  border: none;
  border-radius: 8px;
  background: var(--accent, #4f8cff);
  color: #fff;
  padding: 0 14px;
  font-size: 13px;
  cursor: pointer;
}

.ai-chat-send:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.ai-robot-toggle {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: linear-gradient(135deg, #2d6cdf, #4f8cff);
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  box-shadow: 0 8px 24px rgba(34, 94, 214, 0.45);
  transition: transform 0.18s ease, box-shadow 0.18s ease;
}

.ai-robot-toggle:hover,
.ai-robot-toggle.open {
  transform: translateY(-2px) scale(1.04);
  box-shadow: 0 12px 28px rgba(34, 94, 214, 0.55);
}

.ai-robot-svg {
  width: 38px;
  height: 38px;
}

.ai-pop-enter-active,
.ai-pop-leave-active {
  transition: opacity 0.16s ease, transform 0.16s ease;
}

.ai-pop-enter-from,
.ai-pop-leave-to {
  opacity: 0;
  transform: translateY(6px) scale(0.98);
}
</style>
