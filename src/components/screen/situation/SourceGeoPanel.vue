<template>
  <section class="sit-card" style="flex:1.05">
    <div class="sit-card-hd">
      <h3>来源地域分布</h3>
      <span class="sit-card-sub">Nginx 访问</span>
      <div class="sit-card-tools">
        <span v-if="!denied && !geoFailed && model.totalRequests" class="sit-card-sub">{{ formatWan(model.totalRequests) }} 次</span>
      </div>
    </div>
    <div class="sit-card-bd">
      <div v-if="denied" class="sit-empty">无 middleware:read 权限<small>访问来源地域统计需要中间件读取权限</small></div>
      <div v-else-if="geoFailed" class="sit-empty">访问地理数据加载失败<small>不展示估算值</small></div>
      <div v-else-if="!model.sources.length" class="sit-empty" data-test="source-empty">
        {{ loading ? '正在获取访问来源…' : '暂无公网来源地域数据' }}
        <small v-if="!loading">内网访问来源（Reserved）已过滤，或未配置 Nginx accessLog；<br />数字地球不生成模拟来源与飞线</small>
      </div>
      <template v-else>
        <div class="sg-summary">
          <div><small>解析来源</small><b>{{ model.sources.length }}</b><span>个地域</span></div>
          <div><small>跨域飞线</small><b>{{ model.arcs.length }}</b><span>条</span></div>
        </div>
        <div class="sit-scroll sit-grow sg-list">
          <div
            v-for="(s, idx) in topSources"
            :key="s.id"
            class="sit-row sg-row"
            @click="emit('select-source', s)"
          >
            <span class="sg-rank" :class="{ top: idx < 3 }">{{ idx + 1 }}</span>
            <div class="sg-mid">
              <div class="sg-line1">
                <span class="sg-name">{{ s.name }}</span>
                <span class="sg-val">{{ formatWan(s.requests) }}</span>
              </div>
              <div class="sit-bar-track">
                <span class="sit-bar-seg sit-bar-seg-ok" :style="{ width: barWidth(s.requests) }"></span>
              </div>
            </div>
            <span class="sg-share">{{ shareText(s.requests) }}</span>
          </div>
        </div>
      </template>

      <!-- 底部状态码概况：仅来自 nginx access summary 真实数据 -->
      <div v-if="statusView" class="sg-status">
        <div><small>2xx 占比</small><b>{{ statusView.okPct }}</b></div>
        <div><small>4xx</small><b class="warn-txt">{{ statusView.c4 }}</b></div>
        <div><small>5xx</small><b :class="{ 'danger-txt': statusView.c5 > 0 }">{{ statusView.c5 }}</b></div>
        <div><small>入口 QPS</small><b>{{ qpsText }}</b></div>
      </div>
      <div v-else-if="summaryFailed && !denied" class="sg-status-fail">入口访问统计加载失败，QPS 与状态码暂缺</div>
    </div>
  </section>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  model: { type: Object, required: true }, // geoModel
  nginxSummary: { type: Object, default: null },
  summaryFailed: { type: Boolean, default: false },
  denied: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
})
const emit = defineEmits(['select-source'])

const topSources = computed(() => (props.model?.sources || []).slice(0, 6))
// 地理来源加载失败标记（由地球模型携带，区别于摘要接口失败 summaryFailed）
const geoFailed = computed(() => Boolean(props.model?.geoFailed))
const qpsText = computed(() => {
  const r = props.nginxSummary?.totalRate
  return r == null || !Number.isFinite(Number(r)) ? '--' : Number(r).toFixed(1)
})
const statusView = computed(() => {
  const sc = props.nginxSummary?.statusCounts
  if (!sc || typeof sc !== 'object') return null
  let ok = 0, c4 = 0, c5 = 0, all = 0
  for (const [k, v] of Object.entries(sc)) {
    const n = Number(v) || 0
    all += n
    if (k.startsWith('2')) ok += n
    else if (k.startsWith('4')) c4 += n
    else if (k.startsWith('5')) c5 += n
  }
  if (!all) return null
  return { okPct: ((ok / all) * 100).toFixed(1) + '%', c4, c5 }
})

function formatWan(n) {
  const v = Number(n) || 0
  if (v >= 100000000) return (v / 100000000).toFixed(2) + '亿'
  if (v >= 10000) return (v / 10000).toFixed(1) + '万'
  return v.toLocaleString('zh-CN')
}
function barWidth(v) { return Math.max(3, (Number(v) / Math.max(1, props.model.maxRequests || 1)) * 100) + '%' }
function shareText(v) {
  const t = props.model.totalRequests
  return t > 0 ? ((Number(v) / t) * 100).toFixed(1) + '%' : '--'
}
</script>

<style scoped>
.sg-summary { display: flex; gap: 10px; flex: none; margin-bottom: 4px; }
.sg-summary > div { flex: 1; background: rgba(20, 50, 82, 0.4); border-radius: 5px; padding: 4px 8px; display: flex; align-items: baseline; gap: 5px; }
.sg-summary small { color: var(--sit-muted); font-size: 11px; margin-right: auto; }
.sg-summary b { font: 600 15px var(--sit-font-num); color: #8fe6ff; }
.sg-summary span { font-size: 10px; color: var(--sit-faint); }
.sg-list { margin-top: 3px; }
.sg-row { padding: 5px 4px; gap: 8px; }
.sg-rank { width: 18px; height: 18px; border-radius: 4px; background: rgba(60, 110, 160, 0.24); color: #b8d4ee; font: 600 11px var(--sit-font-num); display: grid; place-items: center; flex: none; }
.sg-rank.top { background: rgba(62, 168, 255, 0.24); color: #8fe0ff; }
.sg-mid { flex: 1; min-width: 0; }
.sg-line1 { display: flex; justify-content: space-between; margin-bottom: 3px; font-size: 12px; }
.sg-name { color: #e4f1ff; }
.sg-val { font-family: var(--sit-font-num); color: #b9d9f5; }
.sg-share { width: 40px; text-align: right; font: 11px var(--sit-font-num); color: var(--sit-muted); flex: none; }
.sg-status { flex: none; display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; margin-top: 6px; padding-top: 7px; border-top: 1px solid rgba(74, 138, 196, 0.16); }
.sg-status small { display: block; font-size: 10px; color: var(--sit-faint); }
.sg-status b { font: 600 13px var(--sit-font-num); color: #dcecfb; }
.warn-txt { color: #ffc15e !important; }
.danger-txt { color: #ff7d8f !important; }
.sg-status-fail { margin-top: 6px; font-size: 11px; color: var(--sit-faint); flex: none; }
</style>
