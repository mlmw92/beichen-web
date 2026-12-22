<template>
  <div class="overview">
    <PageHeader title="系统概览" desc="异常优先：先看未恢复告警与异常对象，正常项收起" :guide="false">
      <template #actions>
        <el-button size="small" :icon="RefreshRight" @click="refresh" :loading="loading">刷新</el-button>
      </template>
    </PageHeader>

    <el-alert v-if="loadError" type="error" :closable="false" show-icon class="ov-load-error">
      <template #title>{{ loadError }}
        <el-button link type="primary" @click="refresh">重试</el-button>
      </template>
    </el-alert>

    <!-- 状态一行：有没有事、先处理谁，一行说清 -->
    <div class="ov-status card">
      <span class="led" :class="statusTone"></span>
      <span class="ov-status-text">{{ statusText }}</span>
      <span class="ov-status-meta mono">
        主机 {{ health.online }}/{{ health.total }} 在线 · 告警 {{ alertsAll.length }} 条未恢复
        <template v-if="updatedAt"> · 更新 {{ updatedAt }}</template>
      </span>
      <WorkbenchTodos class="ov-todos" />
    </div>

    <!-- 仪器读数条：分段刻度，不做大数字卡 -->
    <div class="ov-readouts card">
      <div v-for="r in readouts" :key="r.label" class="ov-readout">
        <div class="ov-readout-top">
          <span class="ov-readout-label">{{ r.label }}</span>
          <span class="ov-readout-value mono" :class="r.tone">{{ r.value }}</span>
        </div>
        <div class="ov-segs" aria-hidden="true">
          <span v-for="i in 10" :key="i" class="ov-seg" :class="[r.tone, { on: i <= r.segs }]"></span>
        </div>
        <div class="ov-readout-sub">{{ r.sub }}</div>
      </div>
    </div>

    <div class="ov-cols">
      <!-- 01 未恢复告警 -->
      <section class="card ov-panel">
        <div class="ov-panel-head">
          <span class="sec-code">01 /</span>
          <h2>未恢复告警</h2>
          <span class="sec-code">ALERTS</span>
          <router-link class="ov-more" to="/alerts">告警中心 →</router-link>
        </div>
        <table v-if="sortedAlerts.length" class="tbl ov-tbl">
          <thead>
            <tr><th>级别</th><th>规则</th><th>对象</th><th>开始时间</th><th>持续</th></tr>
          </thead>
          <tbody>
            <tr
              v-for="(a, i) in sortedAlerts"
              :key="a.id || i"
              class="ov-row"
              tabindex="0"
              @click="openAlert(a)"
              @keydown.enter.prevent="openAlert(a)"
            >
              <td><span class="led" :class="sevTone(a.severity)"></span> {{ sevText(a.severity) }}</td>
              <td class="ov-ellipsis" :title="a.ruleName">{{ a.ruleName || '未命名告警' }}</td>
              <td class="mono">{{ a.node || '-' }}<span v-if="a.nodeIp" class="ov-dim"> {{ a.nodeIp }}</span></td>
              <td class="mono">{{ fmtTime(a.startsAt) }}</td>
              <td class="mono">{{ duration(a.startsAt) }}</td>
            </tr>
          </tbody>
        </table>
        <div v-else class="ov-empty"><span class="led ok"></span> 当前无未恢复告警</div>
        <div v-if="alertsAll.length > sortedAlerts.length" class="ov-foot">
          仅显示前 {{ sortedAlerts.length }} 条，共 {{ alertsAll.length }} 条
        </div>
      </section>

      <!-- 02 异常主机与中间件 -->
      <section class="card ov-panel">
        <div class="ov-panel-head">
          <span class="sec-code">02 /</span>
          <h2>异常主机与中间件</h2>
          <span class="sec-code">ABNORMAL</span>
          <router-link class="ov-more" to="/hosts">主机列表 →</router-link>
        </div>
        <table v-if="abnormalRows.length" class="tbl ov-tbl">
          <thead>
            <tr><th>对象</th><th>类型</th><th>问题</th><th>数值</th></tr>
          </thead>
          <tbody>
            <tr v-for="(r, i) in abnormalRows" :key="i" class="ov-row" tabindex="0" @click="go(r.to)" @keydown.enter.prevent="go(r.to)">
              <td class="mono">{{ r.name }}</td>
              <td>{{ r.kind }}</td>
              <td><span class="led" :class="r.tone"></span> {{ r.problem }}</td>
              <td class="mono">{{ r.value }}</td>
            </tr>
          </tbody>
        </table>
        <div v-else class="ov-empty"><span class="led ok"></span> 主机与中间件无异常</div>
      </section>
    </div>

    <!-- 03 资源趋势（本机采样：概览每 30s 刷新时记录全网平均，存 localStorage） -->
    <section class="card ov-panel ov-trend">
      <div class="ov-panel-head">
        <span class="sec-code">03 /</span>
        <h2>资源趋势</h2>
        <span class="sec-code">TREND · 全网平均 · 本机采样</span>
        <span class="ov-legend mono">
          <span class="lg cpu">CPU {{ avgText('cpu') }}</span>
          <span class="lg mem">内存 {{ avgText('mem') }}</span>
          <span class="lg disk">磁盘 {{ avgText('disk') }}</span>
        </span>
      </div>
      <svg v-if="trendSamples.length >= 2" class="ov-chart" viewBox="0 0 960 180" preserveAspectRatio="none" role="img" aria-label="CPU、内存、磁盘全网平均趋势">
        <g class="ov-grid-lines">
          <line v-for="y in [0, 50, 85, 100]" :key="y" x1="36" x2="952" :y1="chartY(y)" :y2="chartY(y)" :class="{ threshold: y === 85 }" />
        </g>
        <text v-for="y in [0, 50, 100]" :key="'t' + y" x="30" :y="chartY(y) + 4" text-anchor="end" class="ov-axis">{{ y }}</text>
        <text x="952" :y="chartY(85) - 4" text-anchor="end" class="ov-axis">85%</text>
        <polyline :points="trendPoints('disk')" class="ov-line disk" />
        <polyline :points="trendPoints('mem')" class="ov-line mem" />
        <polyline :points="trendPoints('cpu')" class="ov-line cpu" />
      </svg>
      <div v-else class="ov-empty">采样积累中（每 30 秒一个点，打开概览后开始记录）</div>
    </section>

    <!-- 正常项折叠一行 -->
    <section class="card ov-normal">
      <button type="button" class="ov-normal-head" :aria-expanded="String(normalOpen)" @click="normalOpen = !normalOpen">
        <span class="sec-code">04 /</span>
        <span>正常项</span>
        <span class="ov-dim mono">主机 {{ normalHosts }} 台 · 中间件 {{ normalMw }} 个实例正常</span>
        <span class="ov-more">{{ normalOpen ? '收起' : '展开' }}</span>
      </button>
      <div v-if="normalOpen" class="ov-normal-body">
        <HostOverview :grouped-hosts="groupedHosts" />
        <MiddlewareOverview :summaries="mwSummaries" :loading="loading" />
      </div>
    </section>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { RefreshRight } from '@element-plus/icons-vue'
import http from '../api/http'
import { middlewareTypes, instMetric } from './overview/middlewareConfig'
import templateIcon from '../assets/img/template.svg'
import { formatMetric } from './overview/format'
import { calculateSystemHealth } from '../composables/healthScore'

import PageHeader from './common/PageHeader.vue'
import HostOverview from './overview/HostOverview.vue'
import MiddlewareOverview from './overview/MiddlewareOverview.vue'
import WorkbenchTodos from './overview/WorkbenchTodos.vue'

const router = useRouter()
const loading = ref(false)
const loadError = ref('')
const nodes = ref([])
const alertsAll = ref([])
const latest = ref({ metrics: {} })
const mwData = ref({})
const dynamicMw = ref([])
const updatedAt = ref('')
const normalOpen = ref(false)

async function loadAll() {
  loading.value = true
  const failed = []
  const get = (url, label) =>
    http.get(url).then((r) => r || {}).catch(() => { failed.push(label); return {} })
  try {
    const [nRes, aRes, lRes, ...mw] = await Promise.all([
      get('/api/v1/nodes', '主机列表'),
      get('/api/v1/alerts?state=active', '活跃告警'),
      get('/api/v1/nodes/latest', '最新指标'),
      ...middlewareTypes.map((t) => get(t.endpoint, t.label)),
    ])
    nodes.value = nRes.nodes || []
    alertsAll.value = aRes.alerts || []
    latest.value = lRes || { metrics: {} }
    try {
      const ov = await http.get('/api/v1/middleware/overview')
      dynamicMw.value = (ov.types || []).filter((t) => t.kind === 'template')
    } catch (e) {
      dynamicMw.value = []
      failed.push('中间件总览')
    }
    const map = {}
    middlewareTypes.forEach((t, i) => {
      const r = mw[i] || {}
      let arr = []
      if (Array.isArray(r.instances)) arr = r.instances
      else if (Array.isArray(r.containers)) arr = r.containers
      else if (Array.isArray(r.clusters)) arr = r.clusters
      else if (Array.isArray(r)) arr = r
      map[t.key] = arr
    })
    mwData.value = map
    loadError.value = failed.length ? `${failed.join('、')} 加载失败` : ''
    const d = new Date()
    updatedAt.value = [d.getHours(), d.getMinutes(), d.getSeconds()]
      .map((n) => String(n).padStart(2, '0')).join(':')
    recordSample()
  } finally {
    loading.value = false
  }
}

function refresh() { loadAll() }
function go(to) { if (to) router.push(to) }

// ---------- 派生 ----------
const latestMap = computed(() => latest.value.metrics || {})
const health = computed(() => calculateSystemHealth(nodes.value, latestMap.value, alertsAll.value))

const sortedNodes = computed(() =>
  [...nodes.value].sort((a, b) => {
    const g = (a.group || '').localeCompare(b.group || '')
    if (g !== 0) return g
    return (a.displayName || a.hostname).localeCompare(b.displayName || b.hostname)
  })
)
const groupedHosts = computed(() => {
  const map = {}; const order = []
  sortedNodes.value.forEach((n) => {
    const g = n.group && n.group.trim() ? n.group : '未分组'
    if (!map[g]) { map[g] = []; order.push(g) }
    map[g].push({ ...n, metrics: latestMap.value[n.hostname] || {} })
  })
  order.sort((a, b) => (a === '未分组' ? 1 : b === '未分组' ? -1 : a.localeCompare(b)))
  return order.map((g) => ({ group: g, hosts: map[g] }))
})

const mwSummaries = computed(() => {
  const builtin = middlewareTypes.map((t) => {
    const inst = mwData.value[t.key] || []
    const online = inst.filter((i) => i.up).length
    const top = [...inst.filter((i) => i.up)]
      .sort((a, b) => (Number(instMetric(b, t.topKey)) || 0) - (Number(instMetric(a, t.topKey)) || 0))
      .slice(0, 3)
      .map((i) => ({
        label: i.name || i.instance || i.node,
        valueText: formatMetric(t.fmt, instMetric(i, t.topKey)),
        subText: t.subKey ? formatMetric(t.subFmt, instMetric(i, t.subKey)) : '',
      }))
    return { ...t, total: inst.length, online, offline: inst.length - online, topN: top }
  })
  const dynamic = dynamicMw.value.map((t) => ({
    key: t.type, label: t.label, icon: templateIcon, tab: t.type,
    total: t.total, online: t.up, offline: t.down,
    topN: (t.summary || []).slice(0, 3).map((s) => ({
      label: s.label, valueText: `${s.value}${s.unit ? ' ' + s.unit : ''}`, subText: '',
    })),
    emptyTitle: '已配置但无数据',
    emptySub: '检查生效分组与目标可达性，或点开「采集项模板」查看',
  }))
  return builtin.concat(dynamic)
})

// 状态一行
const critCount = computed(() => alertsAll.value.filter((a) => (a.severity || '').toLowerCase() === 'critical').length)
const warnCount = computed(() => alertsAll.value.filter((a) => (a.severity || '').toLowerCase() === 'warning').length)
const statusTone = computed(() => (critCount.value ? 'danger' : warnCount.value || health.value.offline ? 'warn' : 'ok'))
const statusText = computed(() => {
  if (!nodes.value.length && !alertsAll.value.length) return '暂无数据（后端未连接或尚未纳管主机）'
  if (critCount.value) return `${critCount.value} 条紧急告警未恢复，先处理紧急项`
  if (warnCount.value) return `${warnCount.value} 条警告告警未恢复`
  if (health.value.offline) return `${health.value.offline} 台主机离线`
  return '系统正常，无未恢复告警'
})

// 读数条
const mwOffline = computed(() => mwSummaries.value.reduce((s, m) => s + (m.offline || 0), 0))
const mwTotal = computed(() => mwSummaries.value.reduce((s, m) => s + (m.total || 0), 0))
const readouts = computed(() => {
  const h = health.value
  const seg = (ratio) => Math.max(0, Math.min(10, Math.round(ratio * 10)))
  return [
    { label: '健康度', value: String(Math.round(h.score)), sub: h.statusText, segs: seg(h.score / 100), tone: h.rank === 'bad' ? 'danger' : h.rank === 'warn' ? 'warn' : 'ok' },
    { label: '主机在线', value: `${h.online}/${h.total}`, sub: h.offline ? `${h.offline} 台离线` : '全部在线', segs: seg(h.total ? h.online / h.total : 0), tone: h.offline ? 'warn' : 'ok' },
    { label: '未恢复告警', value: String(alertsAll.value.length), sub: `紧急 ${critCount.value} · 警告 ${warnCount.value}`, segs: seg(Math.min(1, alertsAll.value.length / 10)), tone: critCount.value ? 'danger' : warnCount.value ? 'warn' : 'ok' },
    { label: '中间件异常', value: String(mwOffline.value), sub: `共 ${mwTotal.value} 个实例`, segs: seg(mwTotal.value ? mwOffline.value / mwTotal.value : 0), tone: mwOffline.value ? 'warn' : 'ok' },
    { label: '离线主机', value: String(h.offline), sub: h.offline ? '见异常表' : '无', segs: seg(h.total ? h.offline / h.total : 0), tone: h.offline ? 'danger' : 'ok' },
  ]
})

// 未恢复告警表
const SEV_ORDER = { critical: 0, warning: 1, info: 2 }
const sortedAlerts = computed(() =>
  [...alertsAll.value]
    .sort((a, b) => {
      const d = (SEV_ORDER[(a.severity || '').toLowerCase()] ?? 3) - (SEV_ORDER[(b.severity || '').toLowerCase()] ?? 3)
      if (d !== 0) return d
      return new Date(b.startsAt || 0) - new Date(a.startsAt || 0)
    })
    .slice(0, 10)
)
function sevTone(s) {
  const v = (s || '').toLowerCase()
  return v === 'critical' ? 'danger' : v === 'warning' ? 'warn' : 'off'
}
function sevText(s) {
  const v = (s || '').toLowerCase()
  return v === 'critical' ? '紧急' : v === 'warning' ? '警告' : '提示'
}
function fmtTime(t) {
  if (!t) return '-'
  const d = new Date(t)
  if (isNaN(d)) return '-'
  const pad = (n) => String(n).padStart(2, '0')
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
function duration(t) {
  if (!t) return '-'
  const s = Math.floor((Date.now() - new Date(t).getTime()) / 1000)
  if (isNaN(s) || s < 0) return '-'
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))}m`
  if (s < 86400) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`
  return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`
}
function openAlert(a) {
  const query = {}
  if (a.node) query.node = String(a.node)
  if (a.ruleName) query.rule = String(a.ruleName)
  router.push({ path: '/alerts', query })
}

// 异常主机与中间件（阈值与 HostOverview 一致：CPU 70 / 内存 80 / 磁盘 85）
const TH = { cpu: 70, mem: 80, disk: 85 }
const abnormalRows = computed(() => {
  const rows = []
  sortedNodes.value.forEach((n) => {
    const m = latestMap.value[n.hostname] || {}
    if (n.status !== 'online') {
      rows.push({ name: n.displayName || n.hostname, kind: '主机', problem: '离线', value: n.ip || '-', tone: 'danger', to: '/hosts' })
      return
    }
    const hits = [['cpu', 'CPU'], ['mem', '内存'], ['disk', '磁盘']]
      .filter(([k]) => typeof m[k] === 'number' && m[k] >= TH[k])
      .sort((a, b) => m[b[0]] - TH[b[0]] - (m[a[0]] - TH[a[0]]))
    if (hits.length) {
      const [k, label] = hits[0]
      rows.push({
        name: n.displayName || n.hostname, kind: '主机',
        problem: `${label} 过高`, value: `${m[k].toFixed(1)}%`,
        tone: m[k] >= TH[k] + 15 ? 'danger' : 'warn', to: '/hosts',
      })
    }
  })
  mwSummaries.value.forEach((m) => {
    if (m.offline > 0) {
      rows.push({
        name: m.label, kind: '中间件', problem: `${m.offline} 个实例异常`,
        value: `${m.online}/${m.total} 在线`, tone: 'warn', to: '/middleware',
      })
    }
  })
  return rows.slice(0, 12)
})
const normalHosts = computed(() => Math.max(0, health.value.online - abnormalRows.value.filter((r) => r.kind === '主机' && r.problem !== '离线').length))
const normalMw = computed(() => Math.max(0, mwTotal.value - mwOffline.value))

// 资源趋势本机采样
const TREND_KEY = 'beichen-overview-trend'
const trendSamples = ref(loadSamples())
function loadSamples() {
  try {
    const a = JSON.parse(localStorage.getItem(TREND_KEY) || '[]')
    return Array.isArray(a) ? a.filter((x) => x && typeof x.t === 'number') : []
  } catch (e) { return [] }
}
function avgMetric(key) {
  const vals = nodes.value
    .filter((n) => n.status === 'online')
    .map((n) => latestMap.value[n.hostname]?.[key])
    .filter((v) => typeof v === 'number' && !isNaN(v))
  return vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null
}
function recordSample() {
  const cpu = avgMetric('cpu'); const mem = avgMetric('mem'); const disk = avgMetric('disk')
  if (cpu == null && mem == null && disk == null) return
  const next = [...trendSamples.value, { t: Date.now(), cpu, mem, disk }].slice(-120)
  trendSamples.value = next
  try { localStorage.setItem(TREND_KEY, JSON.stringify(next)) } catch (e) { /* ignore */ }
}
function avgText(key) {
  const v = avgMetric(key)
  return v == null ? '-' : `${v.toFixed(1)}%`
}
function chartY(v) { return 168 - (Math.max(0, Math.min(100, v)) / 100) * 156 }
function trendPoints(key) {
  const pts = trendSamples.value.filter((x) => typeof x[key] === 'number')
  if (pts.length < 2) return ''
  const t0 = pts[0].t; const t1 = pts[pts.length - 1].t || t0 + 1
  return pts.map((x) => {
    const px = 36 + ((x.t - t0) / Math.max(1, t1 - t0)) * 916
    return `${px.toFixed(1)},${chartY(x[key]).toFixed(1)}`
  }).join(' ')
}

// 轮询：页面不可见时暂停
let timer = null
function startTimer() { stopTimer(); timer = setInterval(loadAll, 30000) }
function stopTimer() { if (timer) { clearInterval(timer); timer = null } }
function onVisibilityChange() {
  if (document.hidden) stopTimer()
  else { loadAll(); startTimer() }
}
onMounted(() => {
  loadAll(); startTimer()
  document.addEventListener('visibilitychange', onVisibilityChange)
})
onBeforeUnmount(() => {
  stopTimer()
  document.removeEventListener('visibilitychange', onVisibilityChange)
})
defineExpose({ reload: loadAll })
</script>

<style scoped>
.overview { padding: 0; }
.ov-load-error { margin-bottom: 12px; }
.ov-status {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding: 10px 16px;
  margin-bottom: 16px;
  background-image: radial-gradient(var(--dot-grid) 1px, transparent 1px);
  background-size: 18px 18px;
}
.ov-status-text { font-weight: 600; font-size: var(--fs-md); }
.ov-status-meta { color: var(--t3); font-size: var(--fs-sm); }
.ov-todos { margin-left: auto; }
.ov-todos :deep(.wb-row) { display: inline-flex; margin-left: 16px; padding: 0; }
.ov-todos :deep(.wb-empty) { padding: 0; }

.ov-readouts {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  margin-bottom: 16px;
  overflow: hidden;
}
.ov-readout { padding: 12px 16px; }
.ov-readout + .ov-readout { border-left: 1px solid var(--bd); }
.ov-readout-top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.ov-readout-label { color: var(--t2); font-size: var(--fs-sm); }
.ov-readout-value { font-size: 18px; font-weight: 600; font-variant-numeric: tabular-nums; }
.ov-readout-value.ok { color: var(--ok); }
.ov-readout-value.warn { color: var(--warn); }
.ov-readout-value.danger { color: var(--danger); }
.ov-segs { display: flex; gap: 2px; margin: 8px 0 6px; }
.ov-seg { flex: 1; height: 5px; background: var(--fill-3); border-radius: 1px; }
.ov-seg.on.ok { background: var(--ok); }
.ov-seg.on.warn { background: var(--warn); }
.ov-seg.on.danger { background: var(--danger); }
.ov-readout-sub { color: var(--t3); font-size: 12px; }

.ov-cols {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
  margin-bottom: 16px;
  align-items: start;
}
.ov-panel { padding: 0; overflow: hidden; }
.ov-panel-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--bd);
}
.ov-panel-head h2 { font-size: var(--fs-sm); font-weight: 600; }
.ov-more { margin-left: auto; font-size: var(--fs-sm); color: var(--accent); }
.ov-tbl th { text-transform: none; letter-spacing: 0; font-size: 12px; padding: 8px 12px; }
.ov-tbl td { padding: 8px 12px; font-size: var(--fs-sm); }
body[data-density='compact'] .ov-tbl td { padding: 6px 12px; }
.ov-row { cursor: pointer; }
.ov-row:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.ov-ellipsis { max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ov-dim { color: var(--t3); }
.ov-empty { display: flex; align-items: center; gap: 8px; padding: 20px 16px; color: var(--t2); font-size: var(--fs-sm); }
.ov-foot { padding: 8px 16px; color: var(--t3); font-size: 12px; border-top: 1px solid var(--bd); }

.ov-trend { margin-bottom: 16px; }
.ov-legend { margin-left: auto; display: flex; gap: 16px; font-size: 12px; color: var(--t2); }
.lg::before { content: ''; display: inline-block; width: 14px; height: 2px; margin-right: 6px; vertical-align: middle; background: currentColor; }
.lg.cpu { color: var(--accent); }
.lg.mem { color: var(--t2); }
.lg.disk { color: var(--warn); }
.ov-chart { display: block; width: 100%; height: 180px; }
.ov-grid-lines line { stroke: var(--grid-line); stroke-width: 1; }
.ov-grid-lines line.threshold { stroke: var(--warn-bd); stroke-dasharray: 4 4; }
.ov-axis { fill: var(--t3); font-size: 11px; font-family: var(--mono); }
.ov-line { fill: none; stroke-width: 1.6; vector-effect: non-scaling-stroke; }
.ov-line.cpu { stroke: var(--accent); }
.ov-line.mem { stroke: var(--t2); }
.ov-line.disk { stroke: var(--warn); }

.ov-normal { overflow: hidden; }
.ov-normal-head {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 12px 16px;
  background: none;
  border: none;
  color: var(--t1);
  font-family: var(--font);
  font-size: var(--fs-sm);
  font-weight: 600;
  cursor: pointer;
  text-align: left;
}
.ov-normal-head .ov-more { font-weight: 400; }
.ov-normal-body { padding: 0 16px 16px; display: flex; flex-direction: column; gap: 16px; }

@media (max-width: 1280px) {
  .ov-readouts { grid-template-columns: repeat(3, 1fr); }
  .ov-readout + .ov-readout { border-left: none; }
}
@media (max-width: 1024px) {
  .ov-cols { grid-template-columns: 1fr; }
  .ov-readouts { grid-template-columns: repeat(2, 1fr); }
}
</style>
