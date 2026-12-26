import { describe, it, expect } from 'vitest'
import {
  isBusinessHost,
  buildHostSummary,
  summarizeMiddleware,
  normalizeAlerts,
  summarizeAlerts,
  buildSituationBanner,
  buildEarthModel,
  buildResourceRanks,
  buildAlertTimeline,
  resolveGeoCoord,
  formatDuration,
} from './situationModel'
import { PRESSURE_CONFIG } from '../../../composables/healthScore'

const node = (hostname, over = {}) => ({ hostname, mode: 'host', status: 'online', group: '生产', ...over })

describe('situationModel 主机分类与拓扑分组', () => {
  it('排除 edge/hub 代理节点与缺主机名的记录', () => {
    expect(isBusinessHost(node('a'))).toBe(true)
    expect(isBusinessHost({ hostname: 'e', mode: 'edge' })).toBe(false)
    expect(isBusinessHost({ hostname: 'h', mode: 'hub' })).toBe(false)
    expect(isBusinessHost({ hostname: '', mode: 'host' })).toBe(false)
  })

  it('区分离线、超阈值、指标缺失和正常，未知指标不当作 0', () => {
    const nodes = [
      node('h-off', { status: 'offline', group: '数据库' }),
      node('h-high', { group: '数据库' }),
      node('h-miss', { group: '应用' }),
      node('h-ok', { group: '应用' }),
      node('h-edge', { mode: 'edge', group: '代理' }),
    ]
    const metrics = {
      'h-high': { cpu: 92.4, mem: 50, disk: 40 },
      'h-ok': { cpu: 20, mem: 30, disk: 40 },
    }
    const s = buildHostSummary(nodes, metrics, [])
    expect(s.total).toBe(4)
    expect(s.online).toBe(3)
    expect(s.offline).toBe(1)
    expect(s.missing).toBe(1)
    expect(s.overLimit).toBe(1)
    expect(s.normal).toBe(1)
    expect(s.onlinePct).toBeCloseTo(75)
    expect(s.groups.map((g) => g.name)).toEqual(['数据库', '应用']) // 代理组被排除，未分组永远在最后

    const high = s.hosts.find((h) => h.hostname === 'h-high')
    expect(high.tone).toBe('danger') // 92.4 >= 70+15
    expect(high.overMetric).toBe('cpu')
    const miss = s.hosts.find((h) => h.hostname === 'h-miss')
    expect(miss.tone).toBe('unknown')
    expect(miss.cpu).toBeNull()

    const db = s.groups.find((g) => g.id === '数据库')
    expect(db.tone).toBe('danger')
    expect(db.online).toBe(1)
    expect(db.total).toBe(2)
  })

  it('null/空字符串指标不当作 0% 正常值', () => {
    const s = buildHostSummary([node('n1')], { n1: { cpu: null, mem: '', disk: undefined } }, [])
    expect(s.missing).toBe(1)
    expect(s.normal).toBe(0)
    expect(s.hosts[0].tone).toBe('unknown')
  })

  it('有紧急告警或资源超阈值的分组优先排序，未分组排最后', () => {
    const nodes = [node('a', { group: '' }), node('b', { group: '正常组' }), node('c', { group: '预警组' }), node('d', { group: '故障组' })]
    const metrics = { a: { cpu: 1, mem: 1, disk: 1 }, b: { cpu: 1, mem: 1, disk: 1 }, c: { cpu: 75, mem: 10, disk: 10 }, d: { cpu: 10, mem: 10, disk: 10 } }
    const alerts = [{ id: 'x', node: 'd', severity: 'critical', ruleName: '失联', state: 'firing' }]
    const s = buildHostSummary(nodes, metrics, alerts)
    expect(s.groups.map((g) => g.id)).toEqual(['故障组', '预警组', '正常组', '未分组'])
    expect(s.groups[0].tone).toBe('danger')
    expect(s.groups[1].tone).toBe('warn')
    expect(s.groups[3].tone).toBe('ok')
  })

  it('阈值口径与 healthScore 共用 PRESSURE_CONFIG', () => {
    expect(PRESSURE_CONFIG.map((p) => p.warnAt)).toEqual([70, 80, 85])
  })

  it('空主机时在线率返回 null 而不是 100%', () => {
    const s = buildHostSummary([], {}, [])
    expect(s.total).toBe(0)
    expect(s.onlinePct).toBeNull()
  })
})

describe('situationModel 中间件汇总', () => {
  it('按 up 统计在线/离线，支持 docker/containers 与 k8s/clusters 由调用方归一后的数组', () => {
    const byType = {
      mysql: [{ up: true, name: 'm1' }, { up: false, name: 'm2' }],
      redis: [{ up: true, name: 'r1' }],
      k8s: [{ up: true, name: 'k1' }],
    }
    const m = summarizeMiddleware(byType, {}, { mysql: 2, redis: 1 })
    expect(m.items.map((i) => i.key)).toEqual(['mysql', 'redis', 'k8s']) // 有离线实例的类型排最前
    expect(m.offline).toBe(1)
    expect(m.total).toBe(4)
    expect(m.online).toBe(3)
    expect(m.failedCount).toBe(0)
  })

  it('counts 声明有实例但拉取为空时标记加载不完整，不能把失败当 0', () => {
    const m = summarizeMiddleware({ mysql: [] }, {}, { mysql: 3 })
    const my = m.items.find((i) => i.key === 'mysql')
    expect(my.failed).toBe(true)
    expect(m.failedCount).toBe(1)
  })

  it('显式请求失败的类型即使返回空对象也标记 failed', () => {
    const m = summarizeMiddleware({ redis: [] }, { redis: true }, { redis: 2 })
    expect(m.items[0].failed).toBe(true)
  })
})

describe('situationModel 告警规范化与持续时间', () => {
  const now = new Date('2026-12-26T12:00:00').getTime()

  it('正确映射 ruleName/message/startsAt 字段并按级别与触发时间排序', () => {
    const list = [
      { id: 'i1', severity: 'info', node: 'n3', ruleName: '提示告警', startsAt: now - 60000, state: 'firing' },
      { id: 'w1', severity: 'warning', node: 'n2', message: '内存超阈值详情', startsAt: now - 12 * 60000, state: 'firing' },
      { id: 'c1', severity: 'critical', node: 'n1', ruleName: '主机离线', message: '心跳中断', value: 0, threshold: 1, operator: '<', startsAt: now - 18 * 60000, state: 'firing' },
      { id: 'c2', severity: 'critical', node: 'n0', ruleName: '更早的紧急', startsAt: now - 40 * 60000, state: 'firing' },
    ]
    const items = normalizeAlerts(list, now)
    expect(items.map((i) => i.id)).toEqual(['c2', 'c1', 'w1', 'i1'])
    expect(items[1].title).toBe('主机离线')
    expect(items[1].durationText).toBe('18 分钟')
    expect(items[2].title).toBe('内存超阈值详情') // 无 ruleName 回退 message
    const sum = summarizeAlerts(items)
    expect(sum).toEqual({ total: 4, critical: 2, warning: 1, info: 1 })
  })

  it('缺失 startsAt 时显示持续未知而不是负数', () => {
    expect(formatDuration(null)).toBe('未知')
    const items = normalizeAlerts([{ severity: 'critical', ruleName: 'x' }], now)
    expect(items[0].durationText).toBe('持续时长未知')
  })

  it('构建告警触发时间线按时间倒序', () => {
    const items = normalizeAlerts([
      { id: 'a', severity: 'warning', node: 'n1', ruleName: 'r1', startsAt: now - 600000 },
      { id: 'b', severity: 'critical', node: 'n2', ruleName: 'r2', startsAt: now - 60000 },
    ], now)
    const line = buildAlertTimeline(items)
    expect(line.map((l) => l.id)).toEqual(['b', 'a'])
  })
})

describe('situationModel 顶部最严重态势横幅', () => {
  const base = {
    hostSummary: buildHostSummary([node('ok1')], { ok1: { cpu: 10, mem: 10, disk: 10 } }, []),
    mwSummary: summarizeMiddleware({ mysql: [{ up: true }] }, {}, { mysql: 1 }),
    alertSummary: { total: 0, critical: 0, warning: 0, info: 0 },
    alerts: [],
    failedSources: [],
    initialLoading: false,
  }

  it('紧急告警优先于主机离线、超阈值与其它一切状态', () => {
    const alerts = normalizeAlerts([{ id: 'c', severity: 'critical', ruleName: '数据库主机离线', node: 'mysql-02', startsAt: Date.now() - 1080000 }])
    const b = buildSituationBanner({
      ...base,
      alerts,
      alertSummary: summarizeAlerts(alerts),
      hostSummary: buildHostSummary([node('mysql-02', { status: 'offline' })], {}, []),
    })
    expect(b.tone).toBe('danger')
    expect(b.title).toBe('数据库主机离线')
    expect(b.targetType).toBe('alert')
    expect(b.targetId).toBe('c')
  })

  it('无告警但有主机离线时报告离线台数并指向对应分组', () => {
    const hosts = buildHostSummary([node('db1', { status: 'offline', group: 'DB' }), node('db2', { group: 'DB' })], { db2: { cpu: 1, mem: 1, disk: 1 } }, [])
    const b = buildSituationBanner({ ...base, hostSummary: hosts })
    expect(b.tone).toBe('danger')
    expect(b.title).toContain('1 台主机离线')
    expect(b.targetType).toBe('group')
    expect(b.targetId).toBe('DB')
  })

  it('主机中间件都正常但告警接口失败时绝不显示系统正常', () => {
    const b = buildSituationBanner({ ...base, failedSources: ['活跃告警'] })
    expect(b.tone).not.toBe('ok')
    expect(b.title).toContain('数据')
    expect(b.title).not.toContain('正常')
  })

  it('首次加载中显示加载状态而不是 100 分或正常', () => {
    const b = buildSituationBanner({ ...base, initialLoading: true, hostSummary: buildHostSummary([], {}, []) })
    expect(b.title).toContain('加载')
    expect(b.tone).toBe('unknown')
  })

  it('全部来源正常加载且无异常才显示运行正常', () => {
    const b = buildSituationBanner(base)
    expect(b.tone).toBe('ok')
    expect(b.title).toBe('系统运行正常')
  })
})

describe('situationModel 数字地球地理模型', () => {
  it('省级坐标优先于国家级坐标，Reserved 内网地址被过滤', () => {
    expect(resolveGeoCoord({ name: '广东', countryEn: 'China' })).toEqual(expect.arrayContaining([expect.any(Number)]))
    expect(resolveGeoCoord({ name: '广东' })[0]).toBeCloseTo(113.27, 1)
    expect(resolveGeoCoord({ name: 'Reserved' })).toBeNull()
    expect(resolveGeoCoord({ name: '韩国' })).not.toBeNull()
  })

  it('合并国内省份 cn 与国外国家 world 点，按真实 deployPoint 连线且不重复统计中国国家级点', () => {
    const model = buildEarthModel({
      cn: {
        points: [{ name: '广东', requests: 300, bytes: 1024 }, { name: 'Reserved', requests: 999 }],
        lines: [{ from: '广东', to: '上海', value: 300 }],
      },
      world: {
        points: [{ name: '中国', requests: 500 }, { name: '日本', countryEn: 'Japan', requests: 120 }, { name: '韩国', countryEn: 'Korea', requests: 80 }],
        deployPoints: [{ name: '上海', requests: 500 }],
        lines: [{ from: '日本', fromEn: 'Japan', to: '上海', toEn: 'Shanghai', value: 120 }],
      },
    })
    expect(model.sources.map((s) => s.name)).toEqual(expect.arrayContaining(['广东', '日本', '韩国']))
    expect(model.sources.find((s) => s.name === '中国')).toBeUndefined() // 已有国内省份时不叠加国家级重复点
    expect(model.targets.some((t) => t.name === '上海')).toBe(true)
    expect(model.arcs.length).toBe(2)
    expect(model.arcs.every((a) => a.from.lon !== undefined && a.to.lat !== undefined)).toBe(true)
    expect(model.totalRequests).toBe(300 + 120 + 80)
    expect(model.hasAccessGeo).toBe(true)
  })

  it('cn 无省份数据但 world 有中国国家级数据时用中国点兜底', () => {
    const m = buildEarthModel({ cn: { points: [] }, world: { points: [{ name: '中国', countryEn: 'China', requests: 500 }], lines: [] } })
    expect(m.sources.map((s) => s.name)).toContain('中国')
  })

  it('纯内网或全部 Reserved 时不产生假飞线，并回退到配置的服务器所在地', () => {
    const m = buildEarthModel({
      cn: { points: [{ name: 'Reserved', requests: 50 }], lines: [{ from: 'Reserved', to: '上海', value: 50 }] },
      world: { points: [], lines: [] },
      deployLocation: '北京',
    })
    expect(m.hasAccessGeo).toBe(false)
    expect(m.arcs).toHaveLength(0)
    expect(m.sources).toHaveLength(0)
    expect(m.deployCoord).not.toBeNull()
  })

  it('地理数据加载失败时标记 geoFailed，不混同无数据', () => {
    const m = buildEarthModel({ cn: null, world: null, failed: true })
    expect(m.geoFailed).toBe(true)
    expect(m.hasAccessGeo).toBe(false)
  })
})

describe('situationModel 资源压力排行', () => {
  it('只统计在线且有对应指标的主机，按值降序取前 N', () => {
    const s = buildHostSummary(
      [node('a'), node('b'), node('c'), node('d', { status: 'offline' })],
      { a: { cpu: 91 }, b: { cpu: 88 }, c: { mem: 95 }, d: { cpu: 99 } },
      [],
    )
    const ranks = buildResourceRanks(s, 'cpu', 5)
    expect(ranks.map((r) => r.hostname)).toEqual(['a', 'b']) // 按 CPU 91 > 88 降序
  })
})
