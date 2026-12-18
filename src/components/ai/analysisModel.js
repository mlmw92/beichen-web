// AI 分析弹窗的纯数据整理：把后端 stats 转成健康分、结论文案与优先处理建议。
// 单独抽成模块便于单测，也避免弹窗模板里堆叠计算逻辑。

// 把任意值转为非负数字，缺失或非法时回退为 0。
function num(v) {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0
}

// 把字符串数组安全归一化：过滤空值并限制长度。
function names(v, max = 5) {
  if (!Array.isArray(v)) return []
  return v
    .filter((x) => typeof x === 'string' && x.trim())
    .slice(0, max)
}

// 归一化后端 stats，保证前端计算时不会出现 NaN 或 undefined 访问。
export function normalizeStats(stats) {
  const s = stats && typeof stats === 'object' ? stats : {}
  const h = s.hosts && typeof s.hosts === 'object' ? s.hosts : {}
  const a = s.alerts && typeof s.alerts === 'object' ? s.alerts : {}
  const d = s.dial && typeof s.dial === 'object' ? s.dial : {}
  const hostTotal = num(h.total)
  const hostOnline = Math.min(num(h.online), hostTotal)
  const dialTotal = num(d.total)
  const dialDown = Math.min(num(d.down), dialTotal)
  const top = Array.isArray(a.top)
    ? a.top
        .filter((x) => x && typeof x === 'object')
        .map((x) => ({
          severity: typeof x.severity === 'string' ? x.severity : '',
          ruleName: typeof x.ruleName === 'string' ? x.ruleName : '',
          node: typeof x.node === 'string' ? x.node : '',
          instance: typeof x.instance === 'string' ? x.instance : '',
        }))
    : []
  return {
    hosts: {
      total: hostTotal,
      online: hostOnline,
      offline: Math.max(num(h.offline), hostTotal - hostOnline),
      offlineHosts: names(h.offlineHosts),
    },
    alerts: {
      total: num(a.total),
      critical: num(a.critical),
      warning: num(a.warning),
      info: num(a.info),
      top,
    },
    dial: {
      total: dialTotal,
      down: dialDown,
      up: dialTotal - dialDown,
      downNames: names(d.downNames),
    },
  }
}

// 生成一句话态势概览，用于结论横幅与完整诊断的「现状概览」。
export function statsSentence(stats) {
  const { hosts, alerts, dial } = normalizeStats(stats)
  const parts = []
  if (hosts.total) {
    parts.push(
      `${hosts.total} 台主机 ${hosts.online} 台在线${hosts.offline ? `、${hosts.offline} 台离线` : ''}`,
    )
  } else {
    parts.push('暂无主机数据')
  }
  if (alerts.total) {
    parts.push(
      `活跃告警 ${alerts.total} 条（${alerts.critical} 紧急 / ${alerts.warning} 警告 / ${alerts.info} 提示）`,
    )
  } else {
    parts.push('当前无活跃告警')
  }
  if (dial.total) {
    parts.push(dial.down ? `拨测任务 ${dial.total} 个，${dial.down} 个异常` : `拨测任务 ${dial.total} 个，无异常`)
  } else {
    parts.push('暂无拨测任务')
  }
  return parts.join('；') + '。'
}

// 计算系统健康分：主机在线率 40% + 告警健康度 40% + 拨测正常率 20%。
export function healthSummary(stats) {
  const s = normalizeStats(stats)
  const hostScore = s.hosts.total ? (s.hosts.online / s.hosts.total) * 100 : 100
  const alertScore = Math.max(
    0,
    100 - s.alerts.critical * 8 - s.alerts.warning * 1.5 - s.alerts.info * 0.5,
  )
  const dialScore = s.dial.total ? (s.dial.up / s.dial.total) * 100 : 100
  const score = Math.max(
    0,
    Math.min(100, Math.round(hostScore * 0.4 + alertScore * 0.4 + dialScore * 0.2)),
  )
  let level = 'danger'
  let title = '系统整体状态异常'
  let pill = '需立即处理'
  if (score >= 80) {
    level = 'ok'
    title = '系统运行良好'
    pill = '运行平稳'
  } else if (score >= 60) {
    level = 'warn'
    title = '系统存在风险'
    pill = '建议关注'
  }
  return { score, level, title, pill, summary: statsSentence(s) }
}

// 按紧急程度生成优先处理建议；每条带目标路由供弹窗按钮跳转。
export function buildActions(stats) {
  const s = normalizeStats(stats)
  const list = []
  if (s.hosts.offline > 0) {
    const shown = s.hosts.offlineHosts
    const more = s.hosts.offline > shown.length ? ' 等' : ''
    const descNames = shown.length ? `：${shown.join('、')}${more}` : ''
    const rate = s.hosts.total ? Math.round((s.hosts.online / s.hosts.total) * 100) : 0
    list.push({
      priority: 'P0',
      title: `${s.hosts.offline} 台主机离线`,
      desc: `离线主机${descNames}，主机在线率 ${rate}%。`,
      next: '→ 确认主机在线状态、网络连通性与 Agent 心跳',
      actionLabel: '查看主机',
      target: '/hosts',
    })
  }
  if (s.alerts.critical > 0) {
    const topCritical = s.alerts.top.filter((a) => a.severity.toLowerCase() === 'critical').slice(0, 2)
    const detail = topCritical.length
      ? `例如 ${topCritical
          .map((a) => `${a.ruleName}${a.node ? ` @ ${a.node}` : ''}`)
          .join('、')}。`
      : ''
    list.push({
      priority: 'P0',
      title: `${s.alerts.critical} 条紧急告警待处理`,
      desc: `${detail}建议优先处理 critical 告警，确认关联主机与服务状态。`,
      next: '→ 在告警中心筛选 critical 级别逐条确认',
      actionLabel: '查看告警',
      target: '/alerts',
    })
  }
  if (s.alerts.warning > 0) {
    list.push({
      priority: 'P1',
      title: `${s.alerts.warning} 条警告告警待排查`,
      desc: '建议按主机与服务维度聚合，查找关联故障，避免逐条处理遗漏共性根因。',
      next: '→ 按节点与规则聚合警告告警',
      actionLabel: '查看告警',
      target: '/alerts',
    })
  }
  if (s.dial.down > 0) {
    const descNames = s.dial.downNames.length ? `：${s.dial.downNames.join('、')}` : ''
    list.push({
      priority: 'P1',
      title: `${s.dial.down} 个拨测任务异常`,
      desc: `异常任务${descNames}，请检查探测目标可用性与网络链路。`,
      next: '→ 在服务拨测中查看最近结果与延迟',
      actionLabel: '查看拨测',
      target: '/dialtest',
    })
  }
  if (s.alerts.info > 0 && list.length < 4) {
    list.push({
      priority: 'P2',
      title: `${s.alerts.info} 条提示级告警`,
      desc: '提示级告警风险较低，可在告警中心集中查看。',
      next: '→ 按时间与节点查看提示告警',
      actionLabel: '查看告警',
      target: '/alerts',
    })
  }
  if (!list.length) {
    list.push({
      priority: 'P2',
      title: '当前未发现需要立即处理的问题',
      desc: '主机、告警与拨测均处于正常状态，保持例行巡检即可。',
      next: '→ 继续关注系统概览与告警中心',
      actionLabel: '查看概览',
      target: '/',
    })
  }
  return list.slice(0, 4)
}

// 生成可复制到剪贴板的诊断摘要文本。
export function buildReportText(analysis) {
  const a = analysis || {}
  const stats = a.stats
  const lines = ['【AI 诊断摘要】']
  if (stats) {
    const h = healthSummary(stats)
    lines.push(`健康分 ${h.score}/100（${h.title}）`)
    lines.push(h.summary)
    const actions = buildActions(stats)
    if (actions.length) {
      lines.push('优先建议：')
      for (const act of actions) {
        lines.push(`- ${act.priority} ${act.title}：${act.next.replace(/^→\s*/, '')}`)
      }
    }
  }
  if (a.summary) {
    lines.push('AI 分析：')
    lines.push(String(a.summary))
  }
  if (a.model) lines.push(`模型：${a.model}`)
  return lines.join('\n')
}
