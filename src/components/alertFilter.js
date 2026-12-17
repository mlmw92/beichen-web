/* 告警事件列表的筛选口径（纯函数，可单测）。
 *
 * 抽出来的原因：`AlertsView` 里 el-table 在单测中是 stub，行级断言拿不到；
 * 而「首页研判条 → 查看详情」带 node/rule 深链进来的筛选必须能被验证——
 * 否则"点了跳转但列表没过滤"这种静默失效测不出来。
 *
 * state 用告警自身的 state（firing/resolved…），与 AlertsView 的 eventFilter 同口径；
 * node / rule 是精确匹配（深链来自某一条具体告警，模糊匹配会带出无关项）。
 * severity / suppressed / withinHours 对应告警概览卡片下钻：
 * - severity：按告警级别精确过滤；
 * - suppressed：只保留被抑制的告警；
 * - withinHours：按事件时间（有 endsAt 取 endsAt，否则 startsAt）过滤最近 N 小时，
 *   与后端 /alerts/stats 的 24h 口径一致——排除测试事件与未来时间。
 */
export function filterAlerts({
  alerts = [],
  state = '',
  node = '',
  rule = '',
  severity = '',
  suppressed = false,
  withinHours = 0,
  now = Date.now(),
} = {}) {
  let list = alerts
  if (state) list = list.filter((a) => a.state === state)
  if (node) list = list.filter((a) => a.node === node)
  if (rule) list = list.filter((a) => a.ruleName === rule)
  if (severity) list = list.filter((a) => a.severity === severity)
  if (suppressed) list = list.filter((a) => !!a.suppressed)
  if (withinHours > 0) {
    const cutoff = now - withinHours * 3600_000
    list = list.filter((a) => {
      if (a.test) return false
      const t = a.endsAt ? a.endsAt : a.startsAt || 0
      return t >= cutoff && t <= now
    })
  }
  return list
}

export default filterAlerts
