// 大屏态势纯数据模型：不访问 DOM、不发请求，集中定义「正常 / 异常 / 缺失 / 失败」口径。
// 关键原则：接口失败与未上报指标绝不换算成 0 或 100% 健康，所有未知态显式标为 unknown 或 failed。
import { PRESSURE_CONFIG } from '../../../composables/healthScore'
import { middlewareTypes } from '../../overview/middlewareConfig'
import { CN_PROVINCE_COORDS, WORLD_COUNTRY_COORDS, geoCoord } from '../../../charts/geoCoords'

export const SEVERITY_META = {
  critical: { label: '紧急', weight: 0 },
  warning: { label: '警告', weight: 1 },
  info: { label: '提示', weight: 2 },
}

const TONE_WEIGHT = { danger: 0, warn: 1, unknown: 2, ok: 3 }

/** 把接口数值安全转成数字；null、undefined、空串、布尔与 NaN 一律返回 null（不当作 0）。 */
function numOrNull(v) {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/**
 * 判断是否业务主机：剔除 Agent 代理节点（edge / hub）和无主机名记录。
 * @param {object} node /api/v1/nodes 返回的单节点
 */
export function isBusinessHost(node) {
  return Boolean(node && typeof node.hostname === 'string' && node.hostname.trim() && node.mode !== 'edge' && node.mode !== 'hub')
}

function groupNameOf(node) {
  return node.group && String(node.group).trim() ? String(node.group).trim() : '未分组'
}

/**
 * 汇总主机与分组状态，供左侧主机分布、资源排行和 3D 拓扑共同使用。
 * @param {Array} nodes /api/v1/nodes 原始 nodes（函数内会过滤代理节点并去重）
 * @param {Object} metrics /api/v1/nodes/latest 返回的 metrics 映射
 * @param {Array} alerts 原始告警数组（用于把主机告警关联到机柜颜色）
 */
export function buildHostSummary(nodes = [], metrics = {}, alerts = []) {
  const seen = new Set()
  const hostNodes = (nodes || []).filter((n) => {
    if (!isBusinessHost(n) || seen.has(n.hostname)) return false
    seen.add(n.hostname)
    return true
  })

  // 按主机名索引关联告警（兼容传入原始告警或 normalizeAlerts 归一后的对象）
  const alertsByHost = new Map()
  for (const a of alerts || []) {
    const hn = a?.node || a?.hostname
    if (!hn) continue
    if (!alertsByHost.has(hn)) alertsByHost.set(hn, [])
    alertsByHost.get(hn).push(a)
  }

  const hosts = hostNodes.map((n) => {
    const m = (metrics && metrics[n.hostname]) || {}
    const cpu = numOrNull(m.cpu)
    const mem = numOrNull(m.mem)
    const disk = numOrNull(m.disk)
    const online = n.status === 'online'
    const hasMetrics = cpu !== null || mem !== null || disk !== null
    const linked = alertsByHost.get(n.hostname) || []
    const hasCrit = linked.some((a) => String(a.severity || '').toLowerCase() === 'critical')
    const hasWarn = linked.some((a) => String(a.severity || '').toLowerCase() === 'warning')

    // 与系统概览一致：同一台主机多项超限时，只展示偏离阈值最多的一项
    const overs = PRESSURE_CONFIG
      .map((cfg) => ({ ...cfg, value: cfg.key === 'cpu' ? cpu : cfg.key === 'mem' ? mem : disk }))
      .filter((x) => x.value !== null && x.value >= x.warnAt)
      .sort((a, b) => (b.value - b.warnAt) - (a.value - a.warnAt))
    const top = overs[0] || null
    const overLimit = Boolean(online && top)

    let tone = 'ok'
    if (!online || hasCrit) tone = 'danger'
    else if (!hasMetrics) tone = 'unknown'
    else if (top && top.value >= top.warnAt + 15) tone = 'danger'
    else if (top || hasWarn) tone = 'warn'

    return {
      hostname: n.hostname,
      label: n.displayName || n.hostname,
      displayName: n.displayName || '',
      group: groupNameOf(n),
      ip: n.ip || '-',
      online,
      status: n.status,
      cpu,
      mem,
      disk,
      netIn: numOrNull(m.netIn),
      netOut: numOrNull(m.netOut),
      load1: numOrNull(m.load1),
      memTotal: numOrNull(m.memTotal),
      memUsed: numOrNull(m.memUsed),
      load5: numOrNull(m.load5),
      load15: numOrNull(m.load15),
      diskIopsR: numOrNull(m.diskIopsR),
      diskIopsW: numOrNull(m.diskIopsW),
      netDrop: numOrNull(m.netDrop),
      tcpRetrans: numOrNull(m.tcpRetrans),
      procCount: numOrNull(m.procCount),
      hasMetrics,
      metricMissing: online && !hasMetrics,
      overLimit,
      overMetric: top ? top.key : null,
      overLabel: top ? top.label : '',
      overValue: top ? top.value : null,
      overWarnAt: top ? top.warnAt : null,
      alertCount: linked.length,
      tone,
    }
  })

  const total = hosts.length
  const online = hosts.filter((h) => h.online).length
  const offline = total - online
  const missing = hosts.filter((h) => h.metricMissing).length
  const overLimitCount = hosts.filter((h) => h.overLimit).length
  const normal = hosts.filter((h) => h.online && h.tone === 'ok').length

  // 分组聚合
  const groupMap = new Map()
  for (const h of hosts) {
    if (!groupMap.has(h.group)) groupMap.set(h.group, [])
    groupMap.get(h.group).push(h)
  }
  const groups = [...groupMap.entries()].map(([id, list]) => {
    const sorted = [...list].sort((a, b) => (TONE_WEIGHT[a.tone] - TONE_WEIGHT[b.tone]) || a.hostname.localeCompare(b.hostname))
    const gOnline = list.filter((h) => h.online).length
    const gTotal = list.length
    const gOffline = gTotal - gOnline
    const gOver = list.filter((h) => h.overLimit).length
    const gMissing = list.filter((h) => h.metricMissing).length
    const hasCritAlert = (alerts || []).some((a) => a && String(a.severity || '').toLowerCase() === 'critical' && list.some((h) => h.hostname === (a.node || a.hostname)))
    const hasWarnAlert = (alerts || []).some((a) => a && String(a.severity || '').toLowerCase() === 'warning' && list.some((h) => h.hostname === (a.node || a.hostname)))
    let tone = 'ok'
    if (gOffline > 0 || hasCritAlert) tone = 'danger'
    else if (gOver > 0 || hasWarnAlert) tone = 'warn'
    else if (gMissing > 0) tone = 'unknown'

    return {
      id,
      name: id,
      total: gTotal,
      online: gOnline,
      offline: gOffline,
      overLimit: gOver,
      missing: gMissing,
      tone,
      hosts: sorted,
    }
  })

  groups.sort((a, b) => {
    if ((a.id === '未分组') !== (b.id === '未分组')) return a.id === '未分组' ? 1 : -1
    return (TONE_WEIGHT[a.tone] - TONE_WEIGHT[b.tone])
      || ((b.offline + b.overLimit) - (a.offline + a.overLimit))
      || a.name.localeCompare(b.name, 'zh-CN')
  })

  return {
    total,
    online,
    offline,
    missing,
    overLimit: overLimitCount,
    normal,
    onlinePct: total > 0 ? (online / total) * 100 : null,
    hosts,
    groups,
  }
}

/**
 * 汇总 15 类内置中间件实例，异常类型排在前面。
 * @param {Object<string, Array>} instancesByType key -> 归一后的实例数组（instances / containers / clusters）
 * @param {Object<string, boolean>} failedMap key -> 该类型实例接口是否请求失败
 * @param {Object<string, number>|null} counts /middleware/overview 返回的 counts；null 表示总览接口未成功
 */
export function summarizeMiddleware(instancesByType = {}, failedMap = {}, counts = null) {
  const items = []
  middlewareTypes.forEach((t, index) => {
    const list = Array.isArray(instancesByType[t.key]) ? instancesByType[t.key] : []
    // k8s 不在部分总览 counts 中，但只有真实拉到集群时才展示，避免出现「0/0」空卡片占位
    if (counts && !(Number(counts[t.key]) > 0) && !(t.key === 'k8s' && list.length > 0)) return
    if (!counts && !Object.prototype.hasOwnProperty.call(instancesByType, t.key)) return
    const total = list.length
    const online = list.filter((i) => Boolean(i && i.up)).length
    const offline = total - online
    const failed = Boolean(failedMap[t.key]) || Boolean(counts && Number(counts[t.key]) > 0 && total === 0 && t.key !== 'k8s')
    items.push({ ...t, total, online, offline, failed, list, _index: index })
  })
  items.sort((a, b) => (b.offline - a.offline) || ((b.failed ? 1 : 0) - (a.failed ? 1 : 0)) || (a._index - b._index))
  const total = items.reduce((s, i) => s + i.total, 0)
  const online = items.reduce((s, i) => s + i.online, 0)
  const offline = items.reduce((s, i) => s + i.offline, 0)
  const failedCount = items.filter((i) => i.failed).length
  return { items, total, online, offline, failedCount }
}

/**
 * 把毫秒时长格式化为中文短文案。
 * @param {number|null} ms 毫秒数；null 返回 '未知'
 */
export function formatDuration(ms) {
  if (ms === null || ms === undefined || !Number.isFinite(Number(ms))) return '未知'
  const sec = Math.max(0, Math.floor(Number(ms) / 1000))
  if (sec < 60) return '不足 1 分钟'
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min} 分钟`
  const hour = Math.floor(min / 60)
  const restMin = min % 60
  if (hour < 24) return restMin ? `${hour} 小时 ${restMin} 分` : `${hour} 小时`
  const day = Math.floor(hour / 24)
  return hour % 24 ? `${day} 天 ${hour % 24} 小时` : `${day} 天`
}

/**
 * 归一化告警列表并按「紧急 > 警告 > 提示，同级持续最久优先」排序。
 * Java AlertEvent 字段：ruleName / message / node / instance / metric / value / operator / threshold / startsAt(ms)。
 */
export function normalizeAlerts(alerts = [], now = Date.now()) {
  return (alerts || [])
    .filter((a) => a && typeof a === 'object')
    .map((a, idx) => {
      const sevKey = String(a.severity || 'info').toLowerCase()
      const severity = SEVERITY_META[sevKey] ? sevKey : 'info'
      let startsAt = numOrNull(a.startsAt)
      if (startsAt !== null) {
        if (startsAt < 1e11) startsAt *= 1000 // 防御秒级时间戳
      } else {
        startsAt = null
      }
      const durationMs = startsAt !== null ? Math.max(0, now - startsAt) : null
      return {
        id: String(a.id || `${a.ruleId || 'rule'}|${a.node || ''}|${a.instance || ''}|${idx}`),
        severity,
        severityLabel: SEVERITY_META[severity].label,
        node: a.node || '',
        nodeIp: a.nodeIp || '',
        instance: a.instance || '',
        title: a.ruleName || a.message || (a.metric ? `${a.metric} 告警` : '未命名告警'),
        ruleId: a.ruleId || '',
        ruleName: a.ruleName || '',
        message: a.message || '',
        metric: a.metric || '',
        value: a.value,
        operator: a.operator || '',
        threshold: a.threshold,
        groupKey: a.groupKey || '',
        startsAt,
        durationMs,
        durationText: durationMs === null ? '持续时长未知' : formatDuration(durationMs),
      }
    })
    .sort((a, b) => (SEVERITY_META[a.severity].weight - SEVERITY_META[b.severity].weight)
      || ((a.startsAt ?? Number.POSITIVE_INFINITY) - (b.startsAt ?? Number.POSITIVE_INFINITY)))
}

/** 统计活跃告警各级别数量。 */
export function summarizeAlerts(items = []) {
  return {
    total: items.length,
    critical: items.filter((a) => a.severity === 'critical').length,
    warning: items.filter((a) => a.severity === 'warning').length,
    info: items.filter((a) => a.severity === 'info').length,
  }
}

/**
 * 计算顶部最严重态势横幅。只有所有关键数据源确认成功且无异常时才允许返回 tone='ok'。
 */
export function buildSituationBanner({ hostSummary, mwSummary, alertSummary, alerts = [], failedSources = [], initialLoading = false }) {
  const hs = hostSummary || { total: 0, online: 0, offline: 0, overLimit: 0, missing: 0, groups: [], hosts: [] }
  const ms = mwSummary || { total: 0, online: 0, offline: 0, failedCount: 0, items: [] }
  const as = alertSummary || { total: 0, critical: 0, warning: 0, info: 0 }

  if (as.critical > 0) {
    const first = alerts.find((a) => a.severity === 'critical') || alerts[0]
    const where = first ? [first.node || first.instance || '未知对象', first.durationMs != null ? `已持续 ${first.durationText}` : ''].filter(Boolean).join(' · ') : ''
    return { tone: 'danger', title: first.title, subtitle: where || `${as.critical} 条紧急告警未恢复`, badge: `紧急 ${as.critical}`, targetType: 'alert', targetId: first.id }
  }
  if (hs.offline > 0) {
    const offGroups = hs.groups.filter((g) => g.offline > 0).sort((a, b) => b.offline - a.offline)
    const offHosts = hs.hosts.filter((h) => !h.online).slice(0, 3).map((h) => h.label).join('、')
    return {
      tone: 'danger',
      title: `${hs.offline} 台主机离线`,
      subtitle: `${offHosts}${hs.offline > 3 ? ' 等' : ''}`,
      badge: `主机离线 ${hs.offline}`,
      targetType: 'group',
      targetId: offGroups[0]?.id || null,
    }
  }
  if (as.warning > 0) {
    const first = alerts.find((a) => a.severity === 'warning')
    const where = first ? [first.node || first.instance || '未知对象', first.durationMs != null ? `已持续 ${first.durationText}` : ''].filter(Boolean).join(' · ') : ''
    return { tone: 'warn', title: first.title, subtitle: where, badge: `警告 ${as.warning}`, targetType: 'alert', targetId: first.id }
  }
  if (ms.offline > 0) {
    const badTypes = ms.items.filter((i) => i.offline > 0).slice(0, 3).map((i) => `${i.label} ${i.offline}`).join(' · ')
    const firstBad = ms.items.find((i) => i.offline > 0)
    return { tone: 'warn', title: `${ms.offline} 个中间件实例异常`, subtitle: badTypes, badge: '实例离线', targetType: 'mw', targetId: firstBad ? firstBad.key : null }
  }
  if (hs.overLimit > 0) {
    const topHost = [...hs.hosts].filter((h) => h.overLimit).sort((a, b) => (b.overValue - b.overWarnAt) - (a.overValue - a.overWarnAt))[0]
    return {
      tone: 'warn',
      title: `${hs.overLimit} 台主机资源超阈值`,
      subtitle: topHost ? `最高：${topHost.label} ${topHost.overLabel} ${topHost.overValue.toFixed(1)}%` : '',
      badge: '资源超阈值',
      targetType: 'host',
      targetId: topHost ? topHost.hostname : null,
    }
  }
  if (as.total > 0) {
    const first = alerts[0]
    return { tone: 'info', title: `${as.total} 条提示告警未恢复`, subtitle: first ? `${first.title} · ${first.node || '-'}` : '', badge: `提示 ${as.info}`, targetType: 'alert', targetId: first ? first.id : null }
  }
  if (failedSources.length > 0 || ms.failedCount > 0) {
    const names = [...failedSources]
    if (ms.failedCount > 0 && !names.includes('中间件实例')) names.push(`${ms.failedCount} 类中间件实例`)
    return {
      tone: 'warn',
      title: '部分监控数据加载失败',
      subtitle: `未获取：${names.slice(0, 3).join('、')}${names.length > 3 ? ' 等' : ''}，态势可能不完整`,
      badge: '数据不完整',
      targetType: 'retry',
      targetId: null,
    }
  }
  if (initialLoading) {
    return { tone: 'unknown', title: '正在加载监控态势…', subtitle: '正在获取主机、中间件与告警数据', badge: '初始化', targetType: 'none', targetId: null }
  }
  if (hs.missing > 0) {
    return { tone: 'unknown', title: `${hs.missing} 台在线主机指标缺失`, subtitle: '指标未上报，不推断为正常或异常', badge: '指标缺失', targetType: 'none', targetId: null }
  }
  if (hs.total === 0 && ms.total === 0) {
    return { tone: 'unknown', title: '暂无监控数据', subtitle: '尚未纳管主机或中间件，或当前账号无可访问资源范围', badge: '空数据', targetType: 'none', targetId: null }
  }
  return {
    tone: 'ok',
    title: '系统运行正常',
    subtitle: `主机 ${hs.online}/${hs.total} 在线 · 中间件 ${ms.online}/${ms.total} 实例在线 · 无未恢复告警`,
    badge: '运行正常',
    targetType: 'none',
    targetId: null,
  }
}

// 常见国家中文名 -> geoCoords 中的英文/别名键，补齐 WORLD_COUNTRY_COORDS 中文别名较少的部分。
const COUNTRY_CN_ALIAS = {
  韩国: 'South Korea', 新加坡: 'Singapore', 马来西亚: 'Malaysia', 泰国: 'Thailand', 越南: 'Vietnam',
  印度尼西亚: 'Indonesia', 印尼: 'Indonesia', 菲律宾: 'Philippines', 澳大利亚: 'Australia', 加拿大: 'Canada',
  印度: 'India', 俄罗斯: 'Russia', 巴西: 'Brazil', 意大利: 'Italy', 西班牙: 'Spain', 荷兰: 'Netherlands',
  波兰: 'Poland', 瑞典: 'Sweden', 挪威: 'Norway', 芬兰: 'Finland', 丹麦: 'Denmark', 瑞士: 'Switzerland',
  奥地利: 'Austria', 比利时: 'Belgium', 希腊: 'Greece', 葡萄牙: 'Portugal', 土耳其: 'Turkey', 埃及: 'Egypt',
  南非: 'South Africa', 墨西哥: 'Mexico', 阿根廷: 'Argentina', 智利: 'Chile', 哥伦比亚: 'Colombia',
  阿联酋: 'United Arab Emirates', 沙特阿拉伯: 'Saudi Arabia', 以色列: 'Israel', 爱尔兰: 'Ireland',
  新西兰: 'New Zealand', 巴基斯坦: 'Pakistan', 孟加拉国: 'Bangladesh', 哈萨克斯坦: 'Kazakhstan',
}

/**
 * 解析省/国家地理点的经纬度 [lon, lat]；内网保留地址 Reserved 与未知地名返回 null。
 * 国内省份优先取省中心坐标（即便在 world 视图下也精确到省），再回退国家坐标。
 */
export function resolveGeoCoord(item, scope = 'world') {
  if (!item) return null
  const name = item.name || item.from || item.to
  if (!name || name === 'Reserved' || name === '0') return null
  const short = String(name).replace(/(省|市)$/, '')
  const cn = CN_PROVINCE_COORDS[name] || CN_PROVINCE_COORDS[short]
  if (cn) return [...cn]
  const en = item.countryEn || item.en || item.fromEn || item.toEn
  const c = WORLD_COUNTRY_COORDS[en]
    || WORLD_COUNTRY_COORDS[name]
    || WORLD_COUNTRY_COORDS[COUNTRY_CN_ALIAS[name]]
    || geoCoord(scope, item)
  return Array.isArray(c) && c.length === 2 && c.every(Number.isFinite) ? [...c] : null
}

function pointToSource(p, scope, prefix) {
  const coord = resolveGeoCoord(p, scope)
  if (!coord) return null
  return {
    id: `${prefix}:${p.countryEn || p.name}`,
    name: p.name,
    countryEn: p.countryEn || '',
    lon: coord[0],
    lat: coord[1],
    requests: Number(p.requests) || 0,
    bytes: Number(p.bytes) || 0,
  }
}

/**
 * 构建数字地球数据：合并国内省份（scope=cn）与海外国家（scope=world），
 * 飞线严格来自后端 lines 或明确的部署点，纯内网无来源时不产生假飞线。
 */
export function buildEarthModel({ cn = null, world = null, deployLocation = '', failed = false } = {}) {
  const cnSources = (cn?.points || []).map((p) => pointToSource(p, 'cn', 'cn')).filter(Boolean)
  const worldPoints = world?.points || []
  const foreignSources = worldPoints
    .filter((p) => p && p.name && p.name !== '中国')
    .map((p) => pointToSource(p, 'world', 'world'))
    .filter(Boolean)

  const sources = [...cnSources, ...foreignSources]
  if (!cnSources.length) {
    // cn 无省份数据时回退使用 world 中的中国国家级点，避免国内总量丢失
    worldPoints
      .filter((p) => p && p.name === '中国')
      .map((p) => pointToSource(p, 'world', 'world'))
      .filter(Boolean)
      .forEach((s) => sources.push(s))
  }

  // 来源点按经纬度保留 1 位小数合并，避免同一坐标叠多个标签；请求量累加
  const mergedSources = new Map()
  for (const s of sources) {
    const key = `${s.lon.toFixed(1)},${s.lat.toFixed(1)}`
    if (mergedSources.has(key)) {
      const prev = mergedSources.get(key)
      prev.requests += s.requests
      prev.bytes += s.bytes
    } else {
      mergedSources.set(key, { ...s })
    }
  }
  const sortedSources = [...mergedSources.values()].sort((a, b) => b.requests - a.requests)

  // 部署入口点：接口 deployPoints 去重
  const targetMap = new Map()
  for (const p of [...(cn?.deployPoints || []), ...(world?.deployPoints || [])]) {
    const t = pointToSource(p, 'world', 'deploy')
    if (t) targetMap.set(`${t.name}|${t.lon.toFixed(1)}`, t)
  }
  const targets = [...targetMap.values()]
  let deployCoord = targets.length ? [targets[0].lon, targets[0].lat] : null
  if (!deployCoord && deployLocation && CN_PROVINCE_COORDS[deployLocation]) {
    deployCoord = [...CN_PROVINCE_COORDS[deployLocation]]
  }
  const deployName = targets.length ? targets[0].name : (deployLocation || '部署入口')

  // 飞线：优先后端 lines（两端均可解析且不在同一位置）
  const arcMap = new Map()
  for (const l of [...(cn?.lines || []), ...(world?.lines || [])]) {
    const fc = resolveGeoCoord({ name: l.from, countryEn: l.fromEn }, 'world')
    const tc = resolveGeoCoord({ name: l.to, countryEn: l.toEn }, 'world')
    if (!fc || !tc) continue
    if (Math.hypot(fc[0] - tc[0], fc[1] - tc[1]) < 1.2) continue // 同城/极近不画跨区弧线
    const key = `${l.from}->${l.to}`
    const value = Number(l.value) || 0
    if (arcMap.has(key)) arcMap.get(key).value += value
    else arcMap.set(key, { key, from: { name: l.from, lon: fc[0], lat: fc[1] }, to: { name: l.to, lon: tc[0], lat: tc[1] }, value })
  }

  // 后端未返回 lines 但给出了来源和明确部署点时，按来源→入口补连线
  if (!arcMap.size && sortedSources.length && deployCoord) {
    for (const s of sortedSources) {
      if (Math.hypot(s.lon - deployCoord[0], s.lat - deployCoord[1]) < 1.2) continue
      arcMap.set(`${s.name}->deploy`, {
        key: `${s.id}->deploy`,
        from: { name: s.name, lon: s.lon, lat: s.lat },
        to: { name: deployName, lon: deployCoord[0], lat: deployCoord[1] },
        value: s.requests,
      })
    }
  }

  const totalRequests = sortedSources.reduce((s, x) => s + x.requests, 0)
  const maxRequests = sortedSources.length ? Math.max(1, sortedSources[0].requests) : 1

  return {
    sources: sortedSources,
    targets,
    arcs: [...arcMap.values()].sort((a, b) => b.value - a.value).slice(0, 40),
    deployCoord,
    deployName,
    totalRequests,
    maxRequests,
    hasAccessGeo: sortedSources.length > 0,
    geoFailed: Boolean(failed),
  }
}

/** 构建 CPU / 内存 / 磁盘资源排行（仅统计在线且有该指标的主机）。 */
export function buildResourceRanks(hostSummary, metricKey, limit = 5) {
  const warnAt = (PRESSURE_CONFIG.find((p) => p.key === metricKey) || { warnAt: 70 }).warnAt
  return (hostSummary?.hosts || [])
    .filter((h) => h.online && h[metricKey] !== null && Number.isFinite(h[metricKey]))
    .sort((a, b) => b[metricKey] - a[metricKey])
    .slice(0, limit)
    .map((h) => ({
      hostname: h.hostname,
      label: h.label,
      group: h.group,
      value: h[metricKey],
      warnAt,
      tone: h[metricKey] >= warnAt + 15 ? 'danger' : h[metricKey] >= warnAt ? 'warn' : 'normal',
    }))
}

/** 由活跃告警触发时间构建事件时间线（按最新触发在前），不编造恢复事件。 */
export function buildAlertTimeline(alertItems = [], limit = 8) {
  return alertItems
    .filter((a) => a.startsAt !== null)
    .sort((a, b) => b.startsAt - a.startsAt)
    .slice(0, limit)
    .map((a) => {
      const d = new Date(a.startsAt)
      const p = (x) => String(x).padStart(2, '0')
      return {
        id: a.id,
        timeText: `${p(d.getHours())}:${p(d.getMinutes())}`,
        node: a.node || a.instance || '-',
        title: a.title,
        severity: a.severity,
        severityLabel: a.severityLabel,
      }
    })
}
