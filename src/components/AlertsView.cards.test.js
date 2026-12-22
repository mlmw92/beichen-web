// 告警概览卡片下钻：点击「活跃 / 紧急 / 警告 / 信息 / 已抑制 / 24h 事件」过滤下方告警事件。
// 用真实 ElementPlus 渲染表格，确保过滤结果确实落到行数据上，而不只是卡片高亮。
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import http from '../api/http'

vi.mock('../api/http', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() },
  getToken: vi.fn(() => ''),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useRoute: () => ({ query: {}, path: '/alerts' }),
}))

vi.mock('echarts/core', () => ({
  use: vi.fn(),
  registerMap: vi.fn(),
  graphic: { LinearGradient: vi.fn() },
  init: vi.fn(() => ({ setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn(), on: vi.fn(), off: vi.fn(), isDisposed: vi.fn(() => false) })),
}))
// charts/echarts.js 已改按需引入（echarts/core + 子模块），mock 需同步覆盖
vi.mock('echarts/charts', () => ({
  LineChart: {}, BarChart: {}, PieChart: {}, GaugeChart: {},
  EffectScatterChart: {}, LinesChart: {}, GraphChart: {}, MapChart: {},
}))
vi.mock('echarts/components', () => ({
  GridComponent: {}, TooltipComponent: {}, LegendComponent: {}, TitleComponent: {},
  DataZoomComponent: {}, GeoComponent: {},
  MarkLineComponent: {}, MarkAreaComponent: {}, MarkPointComponent: {},
}))
vi.mock('echarts/renderers', () => ({ CanvasRenderer: {}, SVGRenderer: {} }))

vi.mock('../composables/useAuth', () => ({
  default: () => ({ can: () => true, principal: { loaded: true, permissions: [] } }),
}))

import AlertsView from './AlertsView.vue'

const NOW = Date.now()
const HOUR = 3600_000
const ALERTS = [
  { ruleName: '紧急规则', node: 'web-01', severity: 'critical', state: 'firing', suppressed: false, startsAt: NOW - HOUR, message: '紧急' },
  { ruleName: '警告规则', node: 'web-01', severity: 'warning', state: 'firing', suppressed: false, startsAt: NOW - 2 * HOUR, message: '警告' },
  { ruleName: '抑制规则', node: 'web-01', severity: 'warning', state: 'firing', suppressed: true, startsAt: NOW - 3 * HOUR, message: '抑制' },
  { ruleName: '旧事件', node: 'web-01', severity: 'info', state: 'resolved', suppressed: false, startsAt: NOW - 30 * HOUR, endsAt: NOW - 29 * HOUR, message: '旧' },
]

let wrappers = []

function mountView() {
  const w = mount(AlertsView, { global: { plugins: [ElementPlus] }, attachTo: document.body })
  wrappers.push(w)
  return w
}

function cardByLabel(w, label) {
  return w.findAll('.alert-stats .kpi').find((el) => el.text().includes(label))
}

beforeEach(() => {
  vi.clearAllMocks()
  wrappers = []
  document.body.innerHTML = ''
  http.get.mockImplementation(async (path) => {
    const p = String(path)
    if (p.includes('/api/v1/alerts/stats')) {
      return {
        firing: 3,
        suppressed: 1,
        total: 4,
        bySeverity: { critical: 1, warning: 2, info: 0 },
      }
    }
    if (p.includes('/api/v1/alerts/acks')) return { acks: {} }
    if (p.includes('/api/v1/alerts')) return { alerts: ALERTS }
    if (p.includes('/api/v1/rules')) return { rules: [] }
    if (p.includes('/api/v1/groups')) return { groups: [] }
    if (p.includes('/api/v1/inhibit')) return { rules: [] }
    return {}
  })
})

afterEach(() => {
  for (const w of wrappers) w.unmount()
  document.body.innerHTML = ''
})

describe('AlertsView 概览卡片过滤', () => {
  it('点击「紧急」卡片只保留紧急告警并回显级别筛选', async () => {
    const w = mountView()
    await flushPromises()

    await cardByLabel(w, '紧急').trigger('click')
    await flushPromises()

    expect(w.find('.fc-chip').text()).toContain('级别：紧急')
    expect(w.text()).toContain('紧急规则')
    expect(w.text()).not.toContain('警告规则')
    expect(cardByLabel(w, '紧急').classes()).toContain('active')
  })

  it('点击「已抑制」卡片只保留被抑制的活跃告警', async () => {
    const w = mountView()
    await flushPromises()

    await cardByLabel(w, '已抑制').trigger('click')
    await flushPromises()

    expect(w.find('.fc-chip').text()).toContain('抑制：已抑制')
    expect(w.text()).toContain('抑制规则')
    expect(w.text()).not.toContain('紧急规则')
  })

  it('点击「24h 事件」切到全部并按近 24 小时过滤', async () => {
    const w = mountView()
    await flushPromises()

    await cardByLabel(w, '24h 事件').trigger('click')
    await flushPromises()

    expect(w.find('.fc-chip').text()).toContain('时间：近 24 小时')
    expect(w.text()).toContain('紧急规则')
    expect(w.text()).not.toContain('旧事件')
    const alertCalls = http.get.mock.calls.map((c) => String(c[0])).filter((p) => p.includes('/api/v1/alerts?') || p === '/api/v1/alerts')
    expect(alertCalls.some((p) => p.includes('limit=200'))).toBe(true)
  })

  it('点击「活跃告警」清除级别/抑制/时间筛选', async () => {
    const w = mountView()
    await flushPromises()

    await cardByLabel(w, '紧急').trigger('click')
    await flushPromises()
    expect(w.findAll('.fc-chip').length).toBe(1)

    await cardByLabel(w, '活跃告警').trigger('click')
    await flushPromises()
    expect(w.findAll('.fc-chip').length).toBe(0)
    expect(w.text()).toContain('警告规则')
    expect(cardByLabel(w, '活跃告警').classes()).toContain('active')
  })
})
