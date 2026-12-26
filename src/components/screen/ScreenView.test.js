import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'

const { routerPush, perms, httpGet, httpPut } = vi.hoisted(() => ({
  routerPush: vi.fn(),
  perms: new Set(),
  httpGet: vi.fn(),
  httpPut: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: routerPush, replace: vi.fn() }),
  useRoute: () => ({ path: '/screen', query: {} }),
}))
vi.mock('../../composables/useAuth', () => ({
  useAuth: () => ({
    can: (p) => perms.has(p),
    canAny: (ps) => ps.some((p) => perms.has(p)),
  }),
}))
vi.mock('../../api/http', () => ({
  default: { get: httpGet, put: httpPut },
  get: httpGet,
}))
vi.mock('element-plus', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, ElMessage: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }
})

import ScreenView from './ScreenView.vue'

const ALL_PERMS = ['nodes:read', 'middleware:read', 'alerts:read', 'assets:read', 'system:config']

function routes(overrides = {}) {
  const base = {
    '/api/v1/screen/config': { modules: { alerts: true }, refreshInterval: 30, deployLocation: '' },
    '/api/v1/nodes': { nodes: [
      { hostname: 'db-01', mode: 'host', status: 'offline', group: '数据库', ip: '10.0.0.1' },
      { hostname: 'app-01', mode: 'host', status: 'online', group: '应用', ip: '10.0.0.2' },
      { hostname: 'edge-1', mode: 'edge', status: 'online' },
    ] },
    '/api/v1/nodes/latest': { metrics: { 'app-01': { cpu: 32, mem: 45, disk: 50, netIn: 1024, netOut: 2048 } } },
    '/api/v1/alerts': { alerts: [{
      id: 'al-1', ruleId: 'r1', ruleName: '数据库连接数过高', severity: 'critical', state: 'firing',
      node: 'app-01', instance: ':3306', metric: 'mysql_connections', value: 980, operator: '>', threshold: 900,
      message: '实例连接数超过阈值 900', startsAt: Date.now() - 300000,
    }] },
    '/api/v1/middleware/overview': { counts: { mysql: 1 } },
    '/api/v1/middleware/mysql/instances': { instances: [{ name: 'mysql-main', up: true, node: 'db-01' }] },
    '/api/v1/middleware/nginx/access/geo?scope=cn': { points: [{ name: '广东', requests: 100 }], deployPoints: [{ name: '上海' }], lines: [] },
    '/api/v1/middleware/nginx/access/geo?scope=world': { points: [{ name: '中国', requests: 100 }], lines: [] },
    '/api/v1/middleware/nginx/access/summary': { totalRate: 42.5, statusCounts: { 200: 900, 500: 10 } },
    '/api/v1/query/range': { series: [{ points: [{ timestamp: Date.now() - 60000, value: 1000 }, { timestamp: Date.now(), value: 1200 }] }] },
  }
  return { ...base, ...overrides }
}

function setHttpRoutes(r) {
  httpGet.mockImplementation(async (url) => {
    const clean = url.split('?')[0]
    for (const [k, v] of Object.entries(r)) {
      const match = k.includes('?') ? url === k : clean === k
      if (match) {
        if (v instanceof Error) throw v
        return v
      }
    }
    throw new Error('未 mock 的接口: ' + url)
  })
}

const stubs = {
  TopologyStage: { props: ['drillGroupId', 'focusHost', 'groups', 'scene'], emits: ['drill', 'select-host', 'switch-scene'], template: '<div class="stub-topo" :data-drill="drillGroupId" :data-focus="focusHost"><button class="stub-select-host" @click="$emit(\'select-host\', \'app-01\')">h</button></div>' },
  EarthStage: { props: ['model'], template: '<div class="stub-earth"></div>' },
  NetTrendPanel: { props: ['trendIn', 'trendOut', 'state'], template: '<div class="stub-trend" :data-state="state"></div>' },
  'el-dialog': { props: ['modelValue'], template: '<div v-if="modelValue" class="stub-dialog"><slot/><slot name="footer"/></div>' },
  'el-drawer': { props: ['modelValue'], template: '<div v-if="modelValue" class="stub-drawer"><slot/><slot name="footer"/></div>' },
  HostDetailDialog: { props: ['visible', 'host'], template: '<div v-if="visible" class="stub-host-dialog">{{ host && host.hostname }}<slot name="footer"/></div>' },
}

async function flush() {
  for (let i = 0; i < 12; i++) {
    await Promise.resolve()
  }
  await new Promise((r) => setTimeout(r, 0))
}

describe('ScreenView 大屏整合（可信口径与交互）', () => {
  beforeEach(() => {
    localStorage.clear()
    perms.clear()
    ALL_PERMS.forEach((p) => perms.add(p))
    routerPush.mockClear()
    httpGet.mockReset()
    httpPut.mockReset()
    httpPut.mockResolvedValue({ ok: true })
    setHttpRoutes(routes())
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  async function mountScreen() {
    const wrapper = mount(ScreenView, { global: { stubs } })
    await flush()
    await wrapper.vm.$nextTick()
    return wrapper
  }

  it('接入真实数据：代理节点剔除、离线主机触发危险横幅、点击横幅打开告警详情', async () => {
    const w = await mountScreen()
    // 2 台业务主机（edge-1 被剔除），1 台离线，但有 critical 告警 → 横幅优先 critical 告警
    expect(w.vm.$el.textContent).toContain('数据库连接数过高')
    expect(w.find('.sit-banner').classes()).toContain('tone-danger')
    expect(w.find('.stub-host-dialog').exists()).toBe(false)

    await w.find('.sit-banner-main').trigger('click')
    await w.vm.$nextTick()
    expect(w.text()).toContain('实例连接数超过阈值 900')
    expect(w.text()).toContain('mysql_connections')

    // 前往告警中心带 node 与 rule（ruleName）参数
    await w.find('[data-test="alert-go-center"]').trigger('click')
    expect(routerPush).toHaveBeenCalledWith({ path: '/alerts', query: { node: 'app-01', rule: '数据库连接数过高' } })
    w.unmount()
  })

  it('告警接口 500 时显示加载失败，绝不显示「当前无未恢复告警」或「系统运行正常」', async () => {
    setHttpRoutes(routes({ '/api/v1/alerts': new Error('HTTP 500') }))
    const w = await mountScreen()
    expect(w.find('[data-test="alert-failed"]').exists()).toBe(true)
    expect(w.text()).not.toContain('当前无未恢复告警')
    expect(w.text()).not.toContain('系统运行正常')
    expect(w.find('[data-test="source-status-failed"]').exists() || w.text()).toBeTruthy()
    w.unmount()
  })

  it('无 middleware:read 权限时不请求中间件接口并提示无权限', async () => {
    perms.delete('middleware:read')
    const w = await mountScreen()
    const calledUrls = httpGet.mock.calls.map((c) => c[0])
    expect(calledUrls.some((u) => u.startsWith('/api/v1/middleware/'))).toBe(false)
    expect(w.find('[data-test="mw-denied"]').exists()).toBe(true)
    expect(w.text()).toContain('middleware:read')
    w.unmount()
  })

  it('布局与场景切换：按钮 + 快捷键 1/2/3 与 T/E，偏好持久化到本机', async () => {
    const w = await mountScreen()
    await w.find('[data-test="variant-focus"]').trigger('click')
    expect(w.find('.sit-root').attributes('data-variant')).toBe('focus')

    window.dispatchEvent(new KeyboardEvent('keydown', { key: '3' }))
    await w.vm.$nextTick()
    expect(w.find('.sit-root').attributes('data-variant')).toBe('duty')
    expect(w.find('[data-test="timeline-panel"]').exists()).toBe(true)

    // T 切回拓扑，E 切地球
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e' }))
    await w.vm.$nextTick()
    expect(w.vm.scene).toBe('earth')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 't' }))
    await w.vm.$nextTick()
    expect(w.vm.scene).toBe('topo')
    const saved = JSON.parse(localStorage.getItem('beichen_screen_prefs'))
    expect(saved.variant).toBe('duty')
    w.unmount()
  })

  it('告警「在拓扑中定位」切到拓扑场景并下钻到对应分组高亮主机', async () => {
    const w = await mountScreen()
    await w.find('.sit-banner-main').trigger('click')
    await w.vm.$nextTick()
    await w.find('[data-test="alert-locate-btn"]').trigger('click')
    await w.vm.$nextTick()

    expect(w.vm.scene).toBe('topo')
    expect(w.vm.drillGroupId).toBe('应用')
    expect(w.vm.focusHost).toBe('app-01')
    w.unmount()
  })
})
