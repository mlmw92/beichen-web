<template>
  <div class="ai-analysis-backdrop" @click.self="$emit('close')">
    <div class="ai-analysis-modal" role="dialog" aria-modal="true" aria-label="AI 分析">
      <!-- 固定头部：品牌、更新时间与刷新/关闭 -->
      <header class="ai-modal-head">
        <div class="ai-modal-brand">
          <div class="ai-brand-icon">✦</div>
          <div>
            <h1 class="ai-modal-title">AI 分析</h1>
            <p class="ai-modal-sub">
              基于当前监控数据的智能诊断{{ timeText }}<span v-if="analysis && analysis.model"> · 模型 {{ analysis.model }}</span>
            </p>
          </div>
        </div>
        <div class="ai-modal-head-actions">
          <button
            class="ai-icon-btn ai-modal-refresh"
            :class="{ spin: loading }"
            type="button"
            title="重新分析"
            aria-label="重新分析"
            :disabled="loading"
            @click="$emit('refresh')"
          >
            ↻
          </button>
          <button
            class="ai-icon-btn ai-modal-close"
            type="button"
            title="关闭 (Esc)"
            aria-label="关闭分析弹窗"
            @click="$emit('close')"
          >
            ×
          </button>
        </div>
      </header>

      <!-- 内容区独立滚动 -->
      <div class="ai-modal-body">
        <div v-if="error" class="ai-modal-error">
          {{ error }}
          <button type="button" @click="$emit('refresh')">重试</button>
        </div>

        <div v-if="loading && !analysis" class="ai-modal-state">正在分析当前监控态势…</div>

        <template v-else-if="stats && ready">
          <!-- 结论横幅：整体状态 + 健康分 -->
          <section class="ai-verdict" :class="'is-' + health.level">
            <div class="ai-verdict-mark">{{ health.level === 'ok' ? '✓' : '!' }}</div>
            <div class="ai-verdict-main">
              <div class="ai-verdict-title">
                {{ health.title }}
                <span class="ai-verdict-pill">{{ health.pill }}</span>
              </div>
              <p class="ai-verdict-summary">{{ health.summary }}</p>
            </div>
            <div class="ai-score">
              <div class="ai-score-num">{{ health.score }}<span>/100</span></div>
              <div class="ai-score-label">系统健康分</div>
            </div>
          </section>

          <!-- 三张指标卡：主机 / 告警 / 拨测 -->
          <section class="ai-metrics">
            <div class="ai-metric">
              <div class="ai-metric-head">
                <h3>主机状态</h3>
                <span class="ai-metric-tag">{{ stats.hosts.total }} 台</span>
              </div>
              <div class="ai-metric-body">
                <div class="ai-ring" :style="{ background: hostRing }">
                  <div class="ai-ring-inner">
                    <b>{{ hostPct }}%</b>
                    <small>在线率</small>
                  </div>
                </div>
                <div class="ai-metric-stats">
                  <div class="ai-stat-row"><i class="ai-dot g"></i>在线 <b>{{ stats.hosts.online }}</b></div>
                  <div class="ai-stat-row"><i class="ai-dot r"></i>离线 <b>{{ stats.hosts.offline }}</b></div>
                </div>
              </div>
              <div class="ai-metric-note">{{ hostNote }}</div>
            </div>

            <div class="ai-metric">
              <div class="ai-metric-head">
                <h3>告警分布</h3>
                <span class="ai-metric-tag">活跃</span>
              </div>
              <div class="ai-alarm-total">
                <b>{{ stats.alerts.total }}</b>
                <span>条待处理告警</span>
              </div>
              <div class="ai-stack">
                <div v-if="alertPcts.critical > 0" class="ai-seg critical" :style="{ width: alertPcts.critical + '%' }"></div>
                <div v-if="alertPcts.warning > 0" class="ai-seg warning" :style="{ width: alertPcts.warning + '%' }"></div>
                <div v-if="alertPcts.info > 0" class="ai-seg info" :style="{ width: alertPcts.info + '%' }"></div>
              </div>
              <div class="ai-alarm-legend">
                <div class="c"><b>{{ stats.alerts.critical }}</b>紧急</div>
                <div class="w"><b>{{ stats.alerts.warning }}</b>警告</div>
                <div><b>{{ stats.alerts.info }}</b>提示</div>
              </div>
              <div class="ai-metric-note">{{ alertNote }}</div>
            </div>

            <div class="ai-metric">
              <div class="ai-metric-head">
                <h3>拨测状态</h3>
                <span class="ai-metric-tag">{{ stats.dial.total }} 个任务</span>
              </div>
              <div class="ai-metric-body">
                <div class="ai-ring" :style="{ background: dialRing }">
                  <div class="ai-ring-inner">
                    <b>{{ dialPct }}%</b>
                    <small>正常</small>
                  </div>
                </div>
                <div class="ai-metric-stats">
                  <div class="ai-stat-row"><i class="ai-dot g"></i>任务 <b>{{ stats.dial.total }}</b></div>
                  <div class="ai-stat-row"><i class="ai-dot r"></i>异常 <b>{{ stats.dial.down }}</b></div>
                </div>
              </div>
              <div class="ai-metric-note">{{ dialNote }}</div>
            </div>
          </section>

          <!-- 优先处理建议 -->
          <section class="ai-actions">
            <div class="ai-sec-head">
              <h2>优先处理建议</h2>
              <span>按紧急程度排序 · 点击按钮前往对应页面</span>
            </div>
            <div class="ai-action-list">
              <div v-for="(act, i) in actions" :key="i" class="ai-action" :class="'prio-' + act.priority.toLowerCase()">
                <span class="ai-prio">{{ act.priority }}</span>
                <div class="ai-action-main">
                  <div class="ai-action-title">{{ act.title }}</div>
                  <div class="ai-action-desc">{{ act.desc }}</div>
                  <div class="ai-action-next">{{ act.next }}</div>
                </div>
                <button class="ai-action-btn" type="button" @click="$emit('navigate', act.target)">
                  {{ act.actionLabel }}
                </button>
              </div>
            </div>
          </section>

          <!-- 完整诊断折叠区 -->
          <details class="ai-modal-detail">
            <summary class="ai-detail-summary">
              <span>查看完整诊断分析（AI 原文）</span>
              <span class="ai-chev">⌄</span>
            </summary>
            <div class="ai-detail-body">
              <div class="ai-dsec risk">
                <h4>现状概览</h4>
                <p>{{ health.summary }}</p>
              </div>
              <div class="ai-dsec">
                <h4>AI 诊断结论</h4>
                <div class="ai-detail-md" v-html="renderMarkdown(analysis.summary || '模型未返回分析结论')"></div>
              </div>
              <div class="ai-dsec plan">
                <h4>处置路径</h4>
                <ol>
                  <li v-for="(act, i) in actions" :key="i">{{ act.title }}：{{ act.next.replace(/^→\s*/, '') }}</li>
                </ol>
              </div>
            </div>
          </details>
        </template>

        <div v-else class="ai-modal-state">{{ message }}</div>
      </div>

      <!-- 固定底部：免责声明与操作 -->
      <footer class="ai-modal-foot">
        <span class="ai-foot-note">AI 生成内容仅供参考，请结合现场信息判断</span>
        <div class="ai-foot-actions">
          <button class="ai-foot-btn ai-copy-btn" type="button" @click="copyReport">复制报告</button>
          <button class="ai-foot-btn ai-ask-btn" type="button" @click="$emit('ask')">继续追问</button>
          <button class="ai-foot-btn primary ai-reanalyze-btn" type="button" :disabled="loading" @click="$emit('refresh')">
            {{ loading ? '分析中…' : '重新分析' }}
          </button>
        </div>
      </footer>

      <div v-if="copied" class="ai-modal-toast">已复制诊断摘要</div>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { renderMarkdown } from '../../utils/markdown'
import { buildActions, buildReportText, healthSummary, normalizeStats } from './analysisModel'

// AI 分析弹窗：参考设计稿的「结论横幅 + 三张指标卡 + 优先建议 + 折叠原文」布局。
const props = defineProps({
  // 后端 /api/v1/ai/analysis 的返回；可能为 null（尚未加载）
  analysis: { type: Object, default: null },
  loading: { type: Boolean, default: false },
  error: { type: String, default: '' },
})

const emit = defineEmits(['close', 'refresh', 'ask', 'navigate'])

const copied = ref(false)
let copyTimer = null

const ready = computed(() => !!(props.analysis && props.analysis.enabled !== false && props.analysis.ready !== false))

const stats = computed(() => {
  if (!props.analysis || !props.analysis.stats) return null
  return normalizeStats(props.analysis.stats)
})

const health = computed(() => (stats.value ? healthSummary(stats.value) : null))
const actions = computed(() => (stats.value ? buildActions(stats.value) : []))

const message = computed(() => {
  if (props.error) return props.error
  const a = props.analysis
  if (!a) return '暂无分析结果'
  return a.message || a.summary || '暂无分析结果'
})

// 相对更新时间：刚分析完显示「刚刚更新」，避免每次打开都看到绝对时间。
const timeText = computed(() => {
  const ts = props.analysis && props.analysis.generatedAt
  if (!ts) return ''
  const diff = Math.max(0, Date.now() - ts)
  if (diff < 60000) return ' · 刚刚更新'
  if (diff < 3600000) return ` · 更新于 ${Math.floor(diff / 60000)} 分钟前`
  if (diff < 86400000) return ` · 更新于 ${Math.floor(diff / 3600000)} 小时前`
  return ` · 更新于 ${new Date(ts).toLocaleString('zh-CN')}`
})

const hostPct = computed(() => (stats.value && stats.value.hosts.total ? Math.round((stats.value.hosts.online / stats.value.hosts.total) * 100) : 0))
const dialPct = computed(() => (stats.value && stats.value.dial.total ? Math.round((stats.value.dial.up / stats.value.dial.total) * 100) : 0))

// 环形图背景：按比例在正常/异常两色间切分；无数据时用低对比轨道色。
function ringBackground(pct, hasData) {
  if (!hasData) return 'var(--fill-3, rgba(148, 178, 224, 0.14))'
  if (pct >= 100) return 'var(--ok, #22c55e)'
  if (pct <= 0) return 'var(--danger, #ff5d6c)'
  return `conic-gradient(var(--ok, #22c55e) 0 ${pct}%, var(--danger, #ff5d6c) ${pct}% 100%)`
}

const hostRing = computed(() => ringBackground(hostPct.value, !!stats.value && stats.value.hosts.total > 0))
const dialRing = computed(() => ringBackground(dialPct.value, !!stats.value && stats.value.dial.total > 0))

const alertPcts = computed(() => {
  const a = stats.value && stats.value.alerts
  if (!a || !a.total) return { critical: 0, warning: 0, info: 0 }
  const critical = (a.critical / a.total) * 100
  const warning = (a.warning / a.total) * 100
  const info = Math.max(0, 100 - critical - warning)
  return { critical, warning, info }
})

const hostNote = computed(() => {
  const h = stats.value && stats.value.hosts
  if (!h || !h.total) return '暂无主机数据'
  if (!h.offline) return '全部主机在线'
  const names = h.offlineHosts.length ? `：${h.offlineHosts.join('、')}` : ''
  return `离线主机${names}`
})

const alertNote = computed(() => {
  const a = stats.value && stats.value.alerts
  if (!a || !a.total) return '当前无活跃告警'
  const top = a.top.find((x) => x.severity.toLowerCase() === 'critical') || a.top[0]
  if (!top) return '按级别查看告警明细'
  return `重点告警：${top.ruleName}${top.node ? ` @ ${top.node}` : ''}`
})

const dialNote = computed(() => {
  const d = stats.value && stats.value.dial
  if (!d || !d.total) return '暂无拨测任务'
  if (!d.down) return '拨测链路正常'
  const names = d.downNames.length ? `：${d.downNames.join('、')}` : ''
  return `异常任务${names}`
})

// 复制报告：优先使用剪贴板 API，失败时仍提示已生成摘要，避免打断用户。
async function copyReport() {
  const text = buildReportText(props.analysis)
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text)
    }
  } catch (e) {
    /* 浏览器拒绝剪贴板权限时忽略，下面仍给出反馈 */
  }
  copied.value = true
  clearTimeout(copyTimer)
  copyTimer = setTimeout(() => {
    copied.value = false
  }, 1800)
}

function onKeydown(e) {
  if (e.key === 'Escape') emit('close')
}

onMounted(() => document.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown)
  clearTimeout(copyTimer)
})
</script>

<style scoped>
.ai-analysis-backdrop {
  position: fixed;
  inset: 0;
  z-index: 3100;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 28px 20px;
  background: rgba(4, 8, 16, 0.74);
  backdrop-filter: blur(3px);
}
.ai-analysis-modal {
  position: relative;
  width: min(980px, 100%);
  max-height: calc(100vh - 56px);
  display: flex;
  flex-direction: column;
  background: linear-gradient(180deg, var(--s3, #111d31) 0%, var(--s1, #101a2c) 140px);
  border: 1px solid var(--bd-hi, #25334d);
  border-radius: 16px;
  box-shadow: 0 30px 90px rgba(0, 0, 0, 0.7);
  color: var(--t1, #e8eefb);
  overflow: hidden;
  animation: ai-modal-pop 0.24s cubic-bezier(0.2, 0.8, 0.2, 1);
}
@keyframes ai-modal-pop {
  from {
    opacity: 0;
    transform: translateY(10px) scale(0.97);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

/* 头部 */
.ai-modal-head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 18px 26px 15px;
  border-bottom: 1px solid var(--bd, rgba(255, 255, 255, 0.07));
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.02), transparent);
}
.ai-modal-brand {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}
.ai-brand-icon {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  flex: none;
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, var(--accent, #3d8bff), var(--violet, #7d5cff));
  box-shadow: 0 6px 18px var(--accent-glow, rgba(77, 159, 255, 0.35));
  font-size: 18px;
  color: #fff;
}
.ai-modal-title {
  margin: 0;
  font-size: 16px;
  font-weight: 650;
  letter-spacing: 0.3px;
}
.ai-modal-sub {
  margin: 3px 0 0;
  font-size: 11.5px;
  color: var(--t3, #6d80a0);
  overflow-wrap: anywhere;
}
.ai-modal-head-actions {
  display: flex;
  gap: 8px;
  flex: none;
}
.ai-icon-btn {
  width: 32px;
  height: 32px;
  border-radius: 9px;
  border: 1px solid var(--bd-strong, #25334d);
  background: rgba(255, 255, 255, 0.025);
  color: var(--t2, #9db0cd);
  cursor: pointer;
  display: grid;
  place-items: center;
  font-size: 16px;
  line-height: 1;
  transition: 0.2s;
}
.ai-icon-btn:hover:not(:disabled) {
  background: var(--s3, #1a2a46);
  color: var(--t1, #e8eefb);
  border-color: var(--bd-hi, #3a4b69);
}
.ai-icon-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.ai-icon-btn.spin {
  animation: ai-spin 0.8s linear infinite;
}
@keyframes ai-spin {
  to {
    transform: rotate(360deg);
  }
}

/* 内容区 */
.ai-modal-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 18px 26px 0;
  scrollbar-width: thin;
  scrollbar-color: var(--bd-hi, #2c3d5a) transparent;
}
.ai-modal-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
  padding: 10px 14px;
  border: 1px solid var(--danger-bd, rgba(255, 92, 108, 0.4));
  border-radius: 10px;
  background: var(--danger-dim, rgba(255, 92, 108, 0.12));
  color: var(--danger, #ff5c6c);
  font-size: 12px;
}
.ai-modal-error button {
  border: 1px solid var(--danger-bd, rgba(255, 92, 108, 0.5));
  background: transparent;
  color: inherit;
  border-radius: 6px;
  padding: 4px 10px;
  cursor: pointer;
}
.ai-modal-state {
  padding: 40px 12px;
  text-align: center;
  color: var(--t2, #9db0cd);
  font-size: 13px;
  line-height: 1.8;
}

/* 结论横幅 */
.ai-verdict {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 16px 18px;
  border: 1px solid var(--danger-bd, rgba(255, 92, 108, 0.28));
  border-left: 3px solid var(--danger, #ff5c6c);
  border-radius: 12px;
  background: linear-gradient(90deg, var(--danger-dim, rgba(255, 92, 108, 0.12)), rgba(255, 92, 108, 0.03) 65%, transparent);
}
.ai-verdict.is-warn {
  border-color: var(--warn-bd, rgba(255, 181, 71, 0.28));
  border-left-color: var(--warn, #ffb547);
  background: linear-gradient(90deg, var(--warn-dim, rgba(255, 181, 71, 0.12)), transparent 65%);
}
.ai-verdict.is-ok {
  border-color: var(--ok-bd, rgba(46, 204, 143, 0.28));
  border-left-color: var(--ok, #2ecc8f);
  background: linear-gradient(90deg, var(--ok-dim, rgba(46, 204, 143, 0.12)), transparent 65%);
}
.ai-verdict-mark {
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: var(--danger, #ff5c6c);
  color: #1a0d10;
  display: grid;
  place-items: center;
  font-weight: 800;
  font-size: 17px;
  box-shadow: 0 0 0 5px var(--danger-dim, rgba(255, 92, 108, 0.12));
}
.is-warn .ai-verdict-mark {
  background: var(--warn, #ffb547);
  box-shadow: 0 0 0 5px var(--warn-dim, rgba(255, 181, 71, 0.12));
}
.is-ok .ai-verdict-mark {
  background: var(--ok, #2ecc8f);
  box-shadow: 0 0 0 5px var(--ok-dim, rgba(46, 204, 143, 0.12));
}
.ai-verdict-main {
  flex: 1;
  min-width: 0;
}
.ai-verdict-title {
  display: flex;
  align-items: center;
  gap: 9px;
  flex-wrap: wrap;
  font-size: 15px;
  font-weight: 700;
}
.ai-verdict-pill {
  font-size: 10px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 20px;
  background: var(--danger, #ff5c6c);
  color: #1a0d10;
}
.is-warn .ai-verdict-pill {
  background: var(--warn, #ffb547);
}
.is-ok .ai-verdict-pill {
  background: var(--ok, #2ecc8f);
}
.ai-verdict-summary {
  margin: 6px 0 0;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--t2, #9db0cd);
}
.ai-score {
  flex: none;
  padding-left: 18px;
  border-left: 1px solid var(--bd, rgba(255, 255, 255, 0.09));
  text-align: right;
}
.ai-score-num {
  font-size: 30px;
  font-weight: 750;
  line-height: 1;
  color: var(--danger, #ff5c6c);
  font-variant-numeric: tabular-nums;
}
.is-warn .ai-score-num {
  color: var(--warn, #ffb547);
}
.is-ok .ai-score-num {
  color: var(--ok, #2ecc8f);
}
.ai-score-num span {
  font-size: 13px;
  font-weight: 500;
  color: var(--t3, #6d80a0);
}
.ai-score-label {
  margin-top: 5px;
  font-size: 11px;
  color: var(--t3, #6d80a0);
}

/* 指标卡 */
.ai-metrics {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 14px;
  margin-top: 16px;
}
.ai-metric {
  min-width: 0;
  padding: 16px 17px 14px;
  border: 1px solid var(--bd-strong, #25334d);
  border-radius: 13px;
  background: var(--s2, #16233b);
  transition: 0.2s;
}
.ai-metric:hover {
  background: var(--s3, #1a2a46);
  transform: translateY(-2px);
}
.ai-metric-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}
.ai-metric-head h3 {
  margin: 0;
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0.3px;
  color: var(--t2, #9db0cd);
}
.ai-metric-tag {
  font-size: 10px;
  color: var(--t3, #6d80a0);
  padding: 2px 7px;
  border: 1px solid var(--bd-strong, #25334d);
  border-radius: 6px;
  white-space: nowrap;
}
.ai-metric-body {
  display: flex;
  align-items: center;
  gap: 14px;
}
.ai-ring {
  position: relative;
  flex: none;
  width: 72px;
  height: 72px;
  border-radius: 50%;
  display: grid;
  place-items: center;
}
.ai-ring::before {
  content: '';
  position: absolute;
  inset: 8px;
  border-radius: 50%;
  background: var(--s2, #16233b);
}
.ai-ring-inner {
  position: relative;
  text-align: center;
  line-height: 1.15;
}
.ai-ring-inner b {
  font-size: 18px;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
}
.ai-ring-inner small {
  display: block;
  margin-top: 1px;
  font-size: 9.5px;
  color: var(--t3, #6d80a0);
}
.ai-metric-stats {
  flex: 1;
  min-width: 0;
}
.ai-stat-row {
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 5px 0;
  font-size: 11.5px;
  color: var(--t2, #9db0cd);
}
.ai-stat-row b {
  margin-left: auto;
  color: var(--t1, #e8eefb);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}
.ai-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex: none;
}
.ai-dot.g {
  background: var(--ok, #2ecc8f);
  box-shadow: 0 0 7px var(--ok-bd, rgba(46, 204, 143, 0.5));
}
.ai-dot.r {
  background: var(--danger, #ff5c6c);
  box-shadow: 0 0 7px var(--danger-bd, rgba(255, 92, 108, 0.5));
}
.ai-metric-note {
  margin-top: 10px;
  padding-top: 9px;
  border-top: 1px dashed var(--bd-strong, #25334d);
  font-size: 10.5px;
  color: var(--t3, #6d80a0);
  overflow-wrap: anywhere;
}
.ai-alarm-total {
  display: flex;
  align-items: baseline;
  gap: 7px;
  margin-bottom: 4px;
}
.ai-alarm-total b {
  font-size: 26px;
  font-weight: 750;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}
.ai-alarm-total span {
  font-size: 11px;
  color: var(--t3, #6d80a0);
}
.ai-stack {
  display: flex;
  height: 8px;
  margin: 10px 0 12px;
  border-radius: 5px;
  overflow: hidden;
  background: var(--s0, #0d1627);
}
.ai-seg {
  height: 100%;
}
.ai-seg.critical {
  background: var(--danger, #ff5c6c);
}
.ai-seg.warning {
  background: var(--warn, #ffb547);
}
.ai-seg.info {
  background: var(--info, #6b93c4);
}
.ai-alarm-legend {
  display: flex;
  justify-content: space-between;
  gap: 6px;
}
.ai-alarm-legend div {
  flex: 1;
  text-align: center;
  font-size: 10.5px;
  color: var(--t3, #6d80a0);
}
.ai-alarm-legend b {
  display: block;
  margin-bottom: 2px;
  font-size: 15px;
  color: var(--t1, #e8eefb);
  font-variant-numeric: tabular-nums;
}
.ai-alarm-legend .c b {
  color: var(--danger, #ff5c6c);
}
.ai-alarm-legend .w b {
  color: var(--warn, #ffb547);
}

/* 优先建议 */
.ai-actions {
  margin-top: 22px;
}
.ai-sec-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
}
.ai-sec-head h2 {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  white-space: nowrap;
}
.ai-sec-head span {
  font-size: 11px;
  color: var(--t3, #6d80a0);
  text-align: right;
}
.ai-action-list {
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.ai-action {
  display: flex;
  align-items: flex-start;
  gap: 13px;
  padding: 13px 15px;
  border: 1px solid var(--bd-strong, #25334d);
  border-radius: 11px;
  background: var(--s2, #142137);
  transition: 0.2s;
}
.ai-action:hover {
  background: var(--s3, #1a2a46);
  border-color: var(--bd-hi, #3a4b69);
}
.ai-action.prio-p0 {
  border-color: var(--danger-bd, rgba(255, 92, 108, 0.3));
  background: linear-gradient(90deg, var(--danger-dim, rgba(255, 92, 108, 0.12)), var(--s2, #142137) 45%);
}
.ai-action.prio-p1 {
  border-color: var(--warn-bd, rgba(255, 181, 71, 0.25));
  background: linear-gradient(90deg, var(--warn-dim, rgba(255, 181, 71, 0.12)), var(--s2, #142137) 45%);
}
.ai-prio {
  flex: none;
  margin-top: 1px;
  padding: 4px 8px;
  border-radius: 6px;
  font-size: 10px;
  font-weight: 750;
  letter-spacing: 0.5px;
}
.prio-p0 .ai-prio {
  background: var(--danger, #ff5c6c);
  color: #1a0d10;
}
.prio-p1 .ai-prio {
  background: var(--warn, #ffb547);
  color: #241704;
}
.prio-p2 .ai-prio {
  background: var(--accent-dim, rgba(77, 159, 255, 0.12));
  color: var(--accent, #4d9fff);
  border: 1px solid var(--accent-glow, rgba(77, 159, 255, 0.3));
}
.ai-action-main {
  flex: 1;
  min-width: 0;
}
.ai-action-title {
  font-size: 13px;
  font-weight: 650;
  line-height: 1.5;
}
.ai-action-desc {
  margin-top: 4px;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--t2, #9db0cd);
}
.ai-action-next {
  margin-top: 6px;
  font-size: 11px;
  color: var(--accent, #4d9fff);
}
.ai-action-btn {
  flex: none;
  align-self: center;
  padding: 6px 12px;
  border: 1px solid var(--bd-strong, #25334d);
  border-radius: 7px;
  background: rgba(255, 255, 255, 0.04);
  color: var(--t2, #9db0cd);
  font-size: 11px;
  cursor: pointer;
  transition: 0.2s;
}
.ai-action-btn:hover {
  background: var(--accent, #4d9fff);
  border-color: var(--accent, #4d9fff);
  color: #06101f;
  font-weight: 600;
}
.prio-p0 .ai-action-btn {
  border-color: var(--danger-bd, rgba(255, 92, 108, 0.4));
  color: var(--danger, #ff5c6c);
}
.prio-p0 .ai-action-btn:hover {
  background: var(--danger, #ff5c6c);
  border-color: var(--danger, #ff5c6c);
  color: #1a0d10;
}

/* 完整诊断折叠区 */
.ai-modal-detail {
  margin: 18px 0;
  border: 1px solid var(--bd-strong, #25334d);
  border-radius: 11px;
  background: rgba(255, 255, 255, 0.015);
  overflow: hidden;
}
.ai-detail-summary {
  list-style: none;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 15px;
  font-size: 12px;
  font-weight: 600;
  color: var(--t2, #9db0cd);
  user-select: none;
  transition: 0.2s;
}
.ai-detail-summary::-webkit-details-marker {
  display: none;
}
.ai-detail-summary:hover {
  background: rgba(255, 255, 255, 0.03);
  color: var(--t1, #e8eefb);
}
.ai-chev {
  color: var(--t3, #6d80a0);
  transition: transform 0.2s;
}
.ai-modal-detail[open] .ai-chev {
  transform: rotate(180deg);
}
.ai-detail-body {
  padding: 4px 16px 16px;
  border-top: 1px solid var(--bd, rgba(255, 255, 255, 0.07));
}
.ai-dsec {
  margin-top: 14px;
  padding-left: 12px;
  border-left: 2px solid var(--accent, #4d9fff);
}
.ai-dsec.risk {
  border-left-color: var(--danger, #ff5c6c);
}
.ai-dsec.plan {
  border-left-color: var(--ok, #2ecc8f);
}
.ai-dsec h4 {
  margin: 0 0 6px;
  font-size: 12px;
  font-weight: 700;
}
.ai-dsec p,
.ai-detail-md {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.85;
  color: var(--t2, #9db0cd);
  overflow-wrap: anywhere;
}
.ai-detail-md :deep(p) {
  margin: 0 0 6px;
}
.ai-detail-md :deep(p:last-child) {
  margin-bottom: 0;
}
.ai-detail-md :deep(ul),
.ai-detail-md :deep(ol) {
  margin: 4px 0 8px;
  padding-left: 18px;
}
.ai-detail-md :deep(strong) {
  color: var(--t1, #e8eefb);
}
.ai-detail-md :deep(code) {
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.06);
  color: var(--info, #bcd3f5);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.92em;
}
.ai-dsec ol {
  margin: 4px 0 0 16px;
  font-size: 11.5px;
  line-height: 1.9;
  color: var(--t2, #9db0cd);
}

/* 底部 */
.ai-modal-foot {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 13px 26px;
  border-top: 1px solid var(--bd, rgba(255, 255, 255, 0.07));
  background: rgba(0, 0, 0, 0.18);
}
.ai-foot-note {
  font-size: 10.5px;
  color: var(--t3, #6d80a0);
}
.ai-foot-actions {
  display: flex;
  gap: 8px;
  flex: none;
}
.ai-foot-btn {
  padding: 7px 14px;
  border: 1px solid var(--bd-strong, #25334d);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.04);
  color: var(--t2, #9db0cd);
  font-size: 11.5px;
  cursor: pointer;
  transition: 0.2s;
}
.ai-foot-btn:hover:not(:disabled) {
  background: var(--s3, #1a2a46);
  color: var(--t1, #e8eefb);
}
.ai-foot-btn.primary {
  background: var(--accent, #4d9fff);
  border-color: var(--accent, #4d9fff);
  color: #06101f;
  font-weight: 650;
}
.ai-foot-btn.primary:hover:not(:disabled) {
  filter: brightness(1.1);
  color: #06101f;
}
.ai-foot-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.ai-modal-toast {
  position: absolute;
  left: 50%;
  bottom: 68px;
  transform: translateX(-50%);
  padding: 8px 16px;
  border: 1px solid var(--bd-hi, #25334d);
  border-radius: 9px;
  background: var(--s3, #1c2b45);
  color: var(--t1, #e8eefb);
  font-size: 12px;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.4);
}

@media (max-width: 760px) {
  .ai-analysis-backdrop {
    padding: 8px;
  }
  .ai-analysis-modal {
    max-height: calc(100vh - 16px);
  }
  .ai-modal-head,
  .ai-modal-foot {
    padding-left: 16px;
    padding-right: 16px;
  }
  .ai-modal-body {
    padding: 16px 16px 0;
  }
  .ai-metrics {
    grid-template-columns: 1fr;
  }
  .ai-verdict {
    flex-wrap: wrap;
  }
  .ai-score {
    width: 100%;
    padding-left: 0;
    padding-top: 10px;
    border-left: none;
    border-top: 1px solid var(--bd, rgba(255, 255, 255, 0.09));
    text-align: left;
  }
  .ai-action-btn {
    display: none;
  }
  .ai-foot-note {
    display: none;
  }
}
</style>
