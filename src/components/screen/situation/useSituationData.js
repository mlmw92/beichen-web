// 大屏态势数据装配 composable：负责并发拉取、权限跳过、防重入、可见性暂停轮询与分源失败记录。
// 不使用 WebSocket 告警订阅：Java 后端 MetricsWsHandler 仅支持 topic=metrics，订阅 alerts 会被 1007 关闭并空转重连。
import { ref, computed, getCurrentInstance, onBeforeUnmount } from 'vue'
import http from '../../../api/http'
import { useAuth } from '../../../composables/useAuth'
import { middlewareTypes } from '../../overview/middlewareConfig'
import {
  buildHostSummary,
  summarizeMiddleware,
  normalizeAlerts,
  summarizeAlerts,
  buildSituationBanner,
  buildEarthModel,
  buildResourceRanks,
  buildAlertTimeline,
  isBusinessHost,
} from './situationModel'

/** 判断异常是否为 403 权限不足（兼容 HTTP 状态码、'HTTP 403'、'无权限'、'无权访问' 等文案）。 */
function isForbiddenError(e) {
  if (e?.status === 403) return true
  const msg = String(e?.message || '')
  return msg.includes('HTTP 403') || msg.includes('无权限') || msg.includes('无权访问') || msg.includes('权限不足')
}

const TREND_MIN_GAP_MS = 60000 // 历史趋势最短重拉间隔，避免 10 秒刷新档位高频打时序库
const TREND_MAX_HOSTS = 20 // 单次聚合最多取前 20 台在线主机，控制 range 并发请求数
const TREND_STEP_MS = 120000 // 近 1 小时按 2 分钟步长，约 31 个点

/** 限并发执行任务池：避免 40 个 range 查询同时挂起。 */
async function mapLimit(items, limit, worker) {
  const results = new Array(items.length)
  let cursor = 0
  async function run() {
    while (cursor < items.length) {
      const idx = cursor++
      try {
        results[idx] = { ok: true, value: await worker(items[idx], idx) }
      } catch (err) {
        results[idx] = { ok: false, error: err }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run))
  return results
}

/**
 * 把 range 响应序列按查询时间网格归并求和为 [[ts, value], ...]。
 * 不同主机的样本抓取时刻可能相差数秒，若按精确毫秒合并会拆成多组相邻时间点，
 * 画成「单台↔N 台」交替锯齿。以 anchorStart + k*stepMs 网格为中心四舍五入归并，
 * 避免桶边界把同窗口样本拆开；输出保留桶内首个原始时间戳，仅将网格桶作内部分组键。
 */
function sumSeriesList(seriesArrays, anchorStart = null, stepMs = TREND_STEP_MS) {
  const bucketMs = Math.max(1000, Math.round(stepMs / 2))
  const acc = new Map() // key -> { ts, sum }
  for (const list of seriesArrays) {
    for (const s of list || []) {
      for (const p of s?.points || []) {
        if (!p || typeof p.timestamp !== "number" || !Number.isFinite(Number(p.value))) continue
        const k = anchorStart != null
          ? anchorStart + Math.round((p.timestamp - anchorStart) / stepMs) * stepMs
          : Math.round(p.timestamp / bucketMs)
        const cur = acc.get(k)
        if (cur) cur.sum += Number(p.value)
        else acc.set(k, { ts: p.timestamp, sum: Number(p.value) })
      }
    }
  }
  return [...acc.values()].sort((a, b) => a.ts - b.ts).map((o) => [o.ts, o.sum])
}

/**
 * @param {object} deps 可注入依赖（测试用）
 * @param {Function} deps.get HTTP GET，默认 http.get
 * @param {Function} deps.can 权限判断，默认 useAuth().can
 */
export function useSituationData(deps = {}) {
  const auth = useAuth()
  const get = deps.get || ((url) => http.get(url))
  const can = deps.can || ((perm) => auth.can(perm))

  const nodes = ref([])
  const metrics = ref({})
  const rawAlerts = ref([])
  const mwByType = ref({})
  const mwFailed = ref({})
  const mwCounts = ref(null)
  const geoCn = ref(null)
  const geoWorld = ref(null)
  const geoFailed = ref(false)
  const nginxSummary = ref(null)
  const summaryFailed = ref(false)
  const trendIn = ref([])
  const trendOut = ref([])
  const trendState = ref('idle') // idle | loading | ok | partial | failed | empty | no-hosts | denied
  const trendSampleCount = ref(0)
  const trendOnlineTotal = ref(0)
  const trendUpdatedAt = ref(null)

  // errors: { key: 中文标签 } 网络或服务端失败；deniedLabels: string[] 权限不足导致未请求/被拒
  const errors = ref({})
  const deniedLabels = ref([])
  const initialLoading = ref(true)
  const refreshing = ref(false)
  const lastUpdatedAt = ref(null)
  const refreshInterval = ref(30)

  // 运行状态（非响应式内部变量）
  let inFlight = null
  let trendInFlight = null
  let timer = null
  let running = false
  let lastTrendAt = 0
  let visBound = false

  const failedSources = computed(() => [...Object.values(errors.value), ...deniedLabels.value])

  const hostSummary = computed(() => buildHostSummary(nodes.value, metrics.value, rawAlerts.value))
  const mwSummary = computed(() => summarizeMiddleware(mwByType.value, mwFailed.value, mwCounts.value))
  const alertItems = computed(() => normalizeAlerts(rawAlerts.value, lastUpdatedAt.value || undefined))
  const alertSummary = computed(() => summarizeAlerts(alertItems.value))
  const banner = computed(() => buildSituationBanner({
    hostSummary: hostSummary.value,
    mwSummary: mwSummary.value,
    alertSummary: alertSummary.value,
    alerts: alertItems.value,
    failedSources: failedSources.value,
    initialLoading: initialLoading.value,
  }))
  const geoModel = computed(() => buildEarthModel({
    cn: geoCn.value,
    world: geoWorld.value,
    deployLocation: deps.deployLocationRef?.value || '',
    failed: geoFailed.value,
  }))
  const alertTimeline = computed(() => buildAlertTimeline(alertItems.value, 8))

  /** 请求辅助：捕获错误并按 403 / 权限文案归类。 */
  async function tryFetch(url, label, errBag, denyBag) {
    try {
      return await get(url)
    } catch (e) {
      const msg = String(e?.message || '')
      if (isForbiddenError(e)) denyBag.push(label)
      else errBag[label] = label
      return null
    }
  }

  async function doLoadSnapshot(withTrend) {
    refreshing.value = true
    const nextErrors = {}
    const nextDenied = []
    const hasPerm = (perm) => {
      try { return can(perm) } catch { return true }
    }

    const canNodes = hasPerm('nodes:read')
    const canAlerts = hasPerm('alerts:read')
    const canMw = hasPerm('middleware:read')

    if (!canNodes) {
      nextDenied.push('主机与指标(nodes:read)')
    }
    if (!canAlerts) {
      nextDenied.push('告警(alerts:read)')
    }
    if (!canMw) {
      nextDenied.push('中间件(middleware:read)')
    }

    const nodesP = canNodes ? tryFetch('/api/v1/nodes', '主机列表', nextErrors, nextDenied) : Promise.resolve(null)
    const metricsP = canNodes ? tryFetch('/api/v1/nodes/latest', '最新指标', nextErrors, nextDenied) : Promise.resolve(null)
    const alertsP = canAlerts ? tryFetch('/api/v1/alerts?state=active', '活跃告警', nextErrors, nextDenied) : Promise.resolve(null)

    // 中间件：先拿 overview.counts 决定要拉哪些类型；总览失败但非无权限时仍尝试 15 类实例接口
    const mwTask = (async () => {
      if (!canMw) return { byType: {}, failed: {}, counts: null }
      let ov = null
      try {
        ov = await get('/api/v1/middleware/overview')
      } catch (e) {
        if (isForbiddenError(e)) nextDenied.push('中间件总览(middleware:read)')
        else nextErrors.mwOverview = '中间件总览'
      }
      const counts = ov && ov.counts ? ov.counts : null
      const types = counts
        ? middlewareTypes.filter((t) => Number(counts[t.key]) > 0 || t.key === 'k8s')
        : middlewareTypes
      const failedMap = {}
      const byType = {}
      await Promise.all(types.map(async (t) => {
        try {
          const r = await get(t.endpoint)
          const list = Array.isArray(r) ? r : (r?.instances ?? r?.containers ?? r?.clusters)
          byType[t.key] = Array.isArray(list) ? list : []
          if (counts && Number(counts[t.key]) > 0 && !byType[t.key].length && t.key !== 'k8s') failedMap[t.key] = true
        } catch (e) {
          failedMap[t.key] = true
          byType[t.key] = []
          if (isForbiddenError(e) && !nextDenied.includes(`中间件实例权限(middleware:read)`)) {
            nextDenied.push('中间件实例权限(middleware:read)')
          }
        }
      }))
      return { byType, failed: failedMap, counts }
    })()

    const geoTask = (async () => {
      if (!canMw) return { cn: null, world: null, failed: false, summary: null, summaryFailed: true }
      const geoErrors = {}
      const geoDenied = []
      const [cnRes, worldRes, sumRes] = await Promise.all([
        tryFetch('/api/v1/middleware/nginx/access/geo?scope=cn', '国内访问地理', geoErrors, geoDenied),
        tryFetch('/api/v1/middleware/nginx/access/geo?scope=world', '全球访问地理', geoErrors, geoDenied),
        tryFetch('/api/v1/middleware/nginx/access/summary', '入口访问统计', geoErrors, geoDenied),
      ])
      // 两个 scope 都拿不到才判地理失败（例如无 accessLog 但接口 200 返回空对象也算正常空）
      const bothGeoFailed = cnRes === null && worldRes === null
      if (bothGeoFailed) nextErrors.geo = '访问来源地理'
      if (sumRes === null) nextErrors.nginxSummary = '入口请求统计'
      // 合并 geo 的 denied 与 error 提示（避免子标签重复，统一由 nextErrors.geo / 权限标签表达）
      if (geoDenied.length && bothGeoFailed) {
        // 已通过 !canMw 处理 middleware:read 全拒；若个别接口 403 单独补充
        if (!nextDenied.includes('访问地理权限')) nextDenied.push('访问来源地理权限')
      }
      return { cn: cnRes, world: worldRes, failed: bothGeoFailed, summary: sumRes, summaryFailed: sumRes === null }
    })()

    const [nRes, mRes, aRes, mwRes, geoRes] = await Promise.all([nodesP, metricsP, alertsP, mwTask, geoTask])

    // 同一次采样全部落定后一起替换，避免半新半旧混算异常数
    nodes.value = nRes?.nodes || []
    metrics.value = mRes?.metrics || {}
    rawAlerts.value = aRes?.alerts || []
    mwByType.value = mwRes.byType
    mwFailed.value = mwRes.failed
    mwCounts.value = mwRes.counts
    geoCn.value = geoRes.cn
    geoWorld.value = geoRes.world
    geoFailed.value = geoRes.failed
    nginxSummary.value = geoRes.summary
    summaryFailed.value = geoRes.summaryFailed
    errors.value = nextErrors
    deniedLabels.value = [...new Set(nextDenied)]
    lastUpdatedAt.value = Date.now()
    initialLoading.value = false
    refreshing.value = false

    if (withTrend) await loadTrend()
  }

  function refreshSnapshot({ withTrend = false } = {}) {
    if (inFlight) return inFlight
    inFlight = doLoadSnapshot(withTrend).finally(() => { inFlight = null })
    return inFlight
  }

  async function doLoadTrend() {
    let hasNodePerm = true
    try { hasNodePerm = can('nodes:read') } catch { /* 放行 */ }
    if (!hasNodePerm) {
      trendState.value = 'denied'
      trendIn.value = []
      trendOut.value = []
      return
    }
    // 离线主机不贡献网络流量；在线但主机列表失败时不伪造「无主机」
    if (errors.value.nodes || errors.value['主机列表']) {
      trendState.value = 'failed'
      trendIn.value = []
      trendOut.value = []
      return
    }
    const onlineNames = (nodes.value || [])
      .filter((n) => isBusinessHost(n) && n.status === 'online')
      .map((n) => n.hostname)
    trendOnlineTotal.value = onlineNames.length
    if (!onlineNames.length) {
      trendState.value = 'no-hosts'
      trendIn.value = []
      trendOut.value = []
      trendSampleCount.value = 0
      return
    }

    const sample = onlineNames.slice(0, TREND_MAX_HOSTS)
    trendSampleCount.value = sample.length
    trendState.value = 'loading'
    const end = Date.now()
    const start = end - 3600000
    const tasks = []
    for (const metric of ['network_recv_rate', 'network_sent_rate']) {
      for (const host of sample) tasks.push({ metric, host })
    }
    const results = await mapLimit(tasks, 8, ({ metric, host }) => get(
      `/api/v1/query/range?node=${encodeURIComponent(host)}&metric=${encodeURIComponent(metric)}&start=${start}&end=${end}&step=${TREND_STEP_MS}`,
    ))

    const okCount = results.filter((r) => r.ok).length
    const failCount = results.length - okCount
    if (okCount === 0) {
      trendIn.value = []
      trendOut.value = []
      trendState.value = 'failed'
      trendUpdatedAt.value = Date.now()
      lastTrendAt = Date.now()
      return
    }
    // results 与 tasks 顺序一致，按 metric 拆分序列
    const inSeries = []
    const outSeries = []
    results.forEach((r, idx) => {
      if (!r.ok) return
      const target = tasks[idx].metric === 'network_recv_rate' ? inSeries : outSeries
      if (r.value?.series) target.push(r.value.series)
    })
    trendIn.value = sumSeriesList(inSeries, start, TREND_STEP_MS)
    trendOut.value = sumSeriesList(outSeries, start, TREND_STEP_MS)
    trendUpdatedAt.value = Date.now()
    lastTrendAt = Date.now()
    if (!trendIn.value.length && !trendOut.value.length) trendState.value = 'empty'
    else trendState.value = failCount > 0 ? 'partial' : 'ok'
  }

  function loadTrend(force = false) {
    if (!force && trendState.value !== 'idle' && Date.now() - lastTrendAt < TREND_MIN_GAP_MS) return Promise.resolve()
    if (trendInFlight) return trendInFlight
    trendInFlight = doLoadTrend().finally(() => { trendInFlight = null })
    return trendInFlight
  }

  function clearTimer() {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
  }

  function scheduleNext() {
    clearTimer()
    if (!running) return
    timer = setTimeout(() => {
      timer = null
      if (!running || document.visibilityState !== 'visible') return
      scheduleNext()
      refreshSnapshot({ withTrend: Date.now() - lastTrendAt >= TREND_MIN_GAP_MS })
    }, Math.max(5, refreshInterval.value) * 1000)
  }

  async function onVisibilityChange() {
    if (!running) return
    if (document.visibilityState === 'visible') {
      scheduleNext()
      await refreshSnapshot({ withTrend: Date.now() - lastTrendAt >= TREND_MIN_GAP_MS })
    } else {
      clearTimer()
    }
  }

  async function start(intervalSec = refreshInterval.value) {
    stop()
    if (intervalSec > 0) refreshInterval.value = intervalSec
    running = true
    if (!visBound && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange)
      visBound = true
    }
    await refreshSnapshot({ withTrend: true })
    scheduleNext()
  }

  function stop() {
    running = false
    clearTimer()
    if (visBound && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      visBound = false
    }
  }

  function setRefreshInterval(sec) {
    if (!(sec > 0)) return
    refreshInterval.value = sec
    if (running) scheduleNext()
  }

  // 组件内使用时兜底卸载清理
  if (getCurrentInstance()) onBeforeUnmount(stop)

  const resourceRanks = (metricKey, limit = 5) => buildResourceRanks(hostSummary.value, metricKey, limit)

  return {
    nodes,
    metrics,
    rawAlerts,
    hostSummary,
    mwSummary,
    alertItems,
    alertSummary,
    banner,
    geoModel,
    geoCn,
    geoWorld,
    geoFailed,
    alertTimeline,
    nginxSummary,
    summaryFailed,
    errors,
    deniedSources: computed(() => deniedLabels.value),
    failedSources,
    initialLoading,
    refreshing,
    lastUpdatedAt,
    refreshInterval,
    trendIn,
    trendOut,
    trendState,
    trendSampleCount,
    trendOnlineTotal,
    trendUpdatedAt,
    resourceRanks,
    loadTrend,
    refreshSnapshot,
    setRefreshInterval,
    start,
    stop,
  }
}
