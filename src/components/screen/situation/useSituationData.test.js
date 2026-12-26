import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useSituationData } from './useSituationData'

function makeGet(routes, counters = {}) {
  return vi.fn(async (url) => {
    const base = url.split('?')[0]
    counters[url] = (counters[url] || 0) + 1
    for (const [key, val] of Object.entries(routes)) {
      const match = key.includes('?') ? url.startsWith(key) : base === key
      if (match) {
        const v = typeof val === 'function' ? val(url) : val
        if (v instanceof Error) throw v
        return v
      }
    }
    throw new Error('未 mock 的地址: ' + url)
  })
}

describe('useSituationData 数据加载与可信降级', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('一次性汇总主机、指标、告警、docker/k8s 特殊键与地理来源，剔除代理主机', async () => {
    const get = makeGet({
      '/api/v1/nodes': { nodes: [{ hostname: 'h1', mode: 'host', status: 'online', group: 'g1' }, { hostname: 'hub1', mode: 'hub', status: 'online' }] },
      '/api/v1/nodes/latest': { metrics: { h1: { cpu: 20, mem: 30, disk: 40 } } },
      '/api/v1/alerts': { alerts: [{ id: 'a1', severity: 'warning', node: 'h1', ruleName: '磁盘高', startsAt: Date.now() }] },
      '/api/v1/middleware/overview': { counts: { docker: 1, k8s: 1, mysql: 2 } },
      '/api/v1/middleware/docker/containers': { containers: [{ name: 'c1', up: true }] },
      '/api/v1/middleware/k8s/instances': { clusters: [{ name: 'k1', up: false }] },
      '/api/v1/middleware/mysql/instances': { instances: [{ name: 'm1', up: true }, { name: 'm2', up: true }] },
      '/api/v1/middleware/nginx/access/geo?scope=cn': { points: [{ name: '广东', requests: 10 }], deployPoints: [{ name: '上海' }], lines: [] },
      '/api/v1/middleware/nginx/access/geo?scope=world': { points: [{ name: '中国', requests: 10 }], lines: [] },
      '/api/v1/middleware/nginx/access/summary': { totalRate: 12.5, totalRequests: 900 },
      '/api/v1/query/range': { series: [] },
    })
    const d = useSituationData({ get, can: () => true })
    await d.refreshSnapshot({ withTrend: true })

    expect(d.hostSummary.value.total).toBe(1) // hub1 被过滤
    expect(d.mwSummary.value.items.map((i) => i.key).sort()).toEqual(['docker', 'k8s', 'mysql'])
    expect(d.mwSummary.value.offline).toBe(1) // k8s clusters 中 up:false
    expect(d.nginxSummary.value.totalRate).toBe(12.5)
    expect(d.geoModel.value.hasAccessGeo).toBe(true)
    expect(d.alertSummary.value.warning).toBe(1)
    expect(d.failedSources.value).toEqual([])
    expect(d.initialLoading.value).toBe(false)
    expect(d.lastUpdatedAt.value).not.toBeNull()
    d.stop()
  })

  it('部分接口失败只标记对应数据源，不将其它正常项判为异常也不把失败项算作 0', async () => {
    const get = makeGet({
      '/api/v1/nodes': { nodes: [{ hostname: 'h1', mode: 'host', status: 'online', group: 'g1' }] },
      '/api/v1/nodes/latest': new Error('HTTP 500'),
      '/api/v1/alerts': { alerts: [] },
      '/api/v1/middleware/overview': { counts: {} },
      '/api/v1/middleware/nginx/access/geo?scope=cn': new Error('403'),
      '/api/v1/middleware/nginx/access/geo?scope=world': new Error('403'),
      '/api/v1/middleware/nginx/access/summary': new Error('403'),
    })
    const d = useSituationData({ get, can: () => true })
    await d.refreshSnapshot({ withTrend: false })

    expect(d.failedSources.value).toContain('最新指标')
    expect(d.failedSources.value).toContain('访问来源地理')
    expect(d.hostSummary.value.total).toBe(1)
    expect(d.hostSummary.value.missing).toBe(1) // 指标接口失败时主机指标缺失，但不把 missing 误报为指标未上报
    expect(d.geoModel.value.geoFailed).toBe(true)
    expect(d.banner.value.tone).not.toBe('ok')
    expect(d.banner.value.title).not.toBe('系统运行正常')
    d.stop()
  })

  it('无权限的数据源不发请求，记录为无权限而非网络失败', async () => {
    const get = makeGet({
      '/api/v1/nodes': { nodes: [] },
      '/api/v1/nodes/latest': { metrics: {} },
      '/api/v1/alerts': { alerts: [] },
      '/api/v1/query/range': { series: [] },
    })
    const can = (perm) => perm !== 'middleware:read'
    const d = useSituationData({ get, can })
    await d.refreshSnapshot({ withTrend: false })

    expect(get.mock.calls.some(([u]) => u.startsWith('/api/v1/middleware/'))).toBe(false)
    expect(d.deniedSources.value.some((s) => s.includes('中间件'))).toBe(true)
    expect(d.mwSummary.value.items).toEqual([])
    d.stop()
  })

  it('并发触发刷新只执行一轮请求', async () => {
    const counters = {}
    const get = makeGet({
      '/api/v1/nodes': { nodes: [] },
      '/api/v1/nodes/latest': { metrics: {} },
      '/api/v1/alerts': { alerts: [] },
      '/api/v1/middleware/overview': { counts: {} },
    }, counters)
    const d = useSituationData({ get, can: () => true })
    await Promise.all([d.refreshSnapshot({ withTrend: false }), d.refreshSnapshot({ withTrend: false }), d.refreshSnapshot({ withTrend: false })])
    expect(counters['/api/v1/nodes']).toBe(1)
    d.stop()
  })

  it('start 后按间隔轮询，页面隐藏暂停，stop 后不再发起请求', async () => {
    const counters = {}
    const get = makeGet({
      '/api/v1/nodes': { nodes: [] },
      '/api/v1/nodes/latest': { metrics: {} },
      '/api/v1/alerts': { alerts: [] },
      '/api/v1/middleware/overview': { counts: {} },
    }, counters)
    const d = useSituationData({ get, can: () => true })
    await d.start(20)
    const initial = counters['/api/v1/nodes']

    await vi.advanceTimersByTimeAsync(20000)
    expect(counters['/api/v1/nodes']).toBe(initial + 1)

    // 模拟切到后台
    const desc = Object.getOwnPropertyDescriptor(document, 'visibilityState') || Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState')
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(60000)
    expect(counters['/api/v1/nodes']).toBe(initial + 1)

    // 恢复可见触发一次立即刷新
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(10)
    expect(counters['/api/v1/nodes']).toBe(initial + 2)

    d.stop()
    await vi.advanceTimersByTimeAsync(120000)
    expect(counters['/api/v1/nodes']).toBe(initial + 2)
    if (desc) Object.defineProperty(document, 'visibilityState', desc)
  })

  it('网络吞吐趋势：聚合在线主机序列，全部失败标 failed，部分失败标 partial，无主机标 no-hosts', async () => {
    let rangeBehavior = 'ok'
    const get = makeGet({
      '/api/v1/nodes': { nodes: [{ hostname: 'h1', mode: 'host', status: 'online' }, { hostname: 'h2', mode: 'host', status: 'online' }] },
      '/api/v1/nodes/latest': { metrics: { h1: { netIn: 100 }, h2: { netIn: 200 } } },
      '/api/v1/alerts': { alerts: [] },
      '/api/v1/middleware/overview': { counts: {} },
      '/api/v1/query/range': (url) => {
        if (rangeBehavior === 'all-fail') return new Error('503')
        if (rangeBehavior === 'partial-fail' && url.includes('h2') && url.includes('network_recv_rate')) return new Error('503')
        const val = url.includes('h1') ? 10 : 20
        return { series: [{ labels: {}, points: [{ timestamp: 1000, value: val }] }] }
      },
    })
    const d = useSituationData({ get, can: () => true })
    await d.refreshSnapshot({ withTrend: true })
    expect(d.trendState.value).toBe('ok')
    expect(d.trendIn.value).toEqual([[1000, 30]]) // h1(10) + h2(20)

    rangeBehavior = 'partial-fail'
    await d.loadTrend(true)
    expect(d.trendState.value).toBe('partial')

    rangeBehavior = 'all-fail'
    await d.loadTrend(true)
    expect(d.trendState.value).toBe('failed')
    expect(d.trendIn.value).toEqual([])

    d.nodes.value = []
    await d.loadTrend(true)
    expect(d.trendState.value).toBe('no-hosts')
    d.stop()
  })
})

describe('403 状态码权限归类', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('后端返回 status=403 但文案为「无权访问」时归入权限不足而非加载失败', async () => {
    const forbidden = Object.assign(new Error('无权访问该节点'), { status: 403 })
    const get = makeGet({
      '/api/v1/nodes': { nodes: [{ hostname: 'h1', mode: 'host', status: 'online' }] },
      '/api/v1/nodes/latest': forbidden,
      '/api/v1/alerts': { alerts: [] },
      '/api/v1/middleware/overview': { counts: {} },
      '/api/v1/middleware/nginx/access/geo?scope=cn': forbidden,
      '/api/v1/middleware/nginx/access/geo?scope=world': forbidden,
      '/api/v1/middleware/nginx/access/summary': forbidden,
    })
    const d = useSituationData({ get, can: () => true })
    await d.refreshSnapshot({ withTrend: false })
    expect(d.deniedSources.value).toContain('最新指标')
    expect(Object.keys(d.errors.value)).not.toContain('最新指标')
    d.stop()
  })
})

describe('网络吞吐时间桶对齐', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('不同主机采样时间戳相差数秒时按步长桶合并求和，不出现单台锯齿跳变', async () => {
    const get = vi.fn(async (url) => {
      const base = url.split('?')[0]
      if (base === '/api/v1/nodes') return { nodes: [
        { hostname: 'h1', mode: 'host', status: 'online' },
        { hostname: 'h2', mode: 'host', status: 'online' },
      ] }
      if (base === '/api/v1/nodes/latest') return { metrics: {} }
      if (base === '/api/v1/alerts') return { alerts: [] }
      if (base === '/api/v1/query/range') {
        const q = new URLSearchParams(url.split('?')[1])
        const start = Number(q.get('start'))
        const step = Number(q.get('step'))
        // 模拟 h1 与 h2 上报样本时间戳错开 4.3 秒（真实采集器各自抓取时间不同）
        const offset = url.includes('node=h1') ? 0 : 4300
        const points = []
        for (let i = 0; i <= 30; i++) points.push({ timestamp: start + i * step + offset, value: 100 })
        return { series: [{ points }] }
      }
      return {}
    })
    const d = useSituationData({ get, can: () => true })
    await d.refreshSnapshot({ withTrend: false })
    await d.loadTrend(true)
    // 每个时间桶内应为 2 台主机之和 200，而不是 100/200 交替的锯齿，也不应翻倍成 62 个点
    expect(d.trendIn.value.length).toBeLessThanOrEqual(32)
    expect(d.trendIn.value.length).toBeGreaterThanOrEqual(30)
    expect(d.trendIn.value.every(([, v]) => v === 200)).toBe(true)
    d.stop()
  })
})
