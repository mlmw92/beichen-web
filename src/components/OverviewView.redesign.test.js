import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import http from '../api/http'
import { mount, flushPromises } from '@vue/test-utils'

const { push } = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('vue-router', () => ({
  useRouter: () => ({ push }),
  useRoute: () => ({ path: '/', name: 'overview', query: {} }),
}))
vi.mock('../api/http', () => ({
  default: {
    get: vi.fn((url) => {
      if (url.includes('/nodes/latest')) return Promise.resolve({ metrics: { 'web-01': { cpu: 92.4, mem: 61.2, disk: 55 }, 'db-01': { cpu: 20, mem: 40, disk: 88.1 } } })
      if (url.includes('/alerts')) return Promise.resolve({ alerts: [{ id: '1', ruleName: 'CPU 使用率过高', node: 'web-01', nodeIp: '10.0.0.1', severity: 'critical', startsAt: Date.now() - 3600000 }] })
      if (url.includes('/nodes')) return Promise.resolve({ nodes: [
        { hostname: 'web-01', displayName: 'web-01', ip: '10.0.0.1', status: 'online', group: 'web' },
        { hostname: 'db-01', displayName: 'db-01', ip: '10.0.0.2', status: 'offline', group: 'db' },
      ] })
      if (url.includes('/workbench')) return Promise.resolve({ todos: [], errors: [] })
      if (url.includes('/middleware/overview')) return Promise.resolve({ counts: {} })
      return Promise.resolve({ instances: [] })
    }),
  },
}))

import OverviewView from './OverviewView.vue'
import AppTopBar from './AppTopBar.vue'
import { applyTheme } from '../utils/theme'

const stubs = {
  'el-popover': { template: '<div><slot name="reference" /></div>' },
  'el-button': { template: '<button><slot /></button>' },
  'el-alert': { template: '<div><slot name="title" /><slot /></div>' },
  'el-icon': { template: '<i><slot /></i>' },
  'el-tooltip': { template: '<span><slot /></span>' },
  'el-badge': { template: '<span><slot /></span>' },
  'el-dropdown': { template: '<span><slot /><slot name="dropdown" /></span>' },
  'el-dropdown-menu': { template: '<span><slot /></span>' },
  'el-dropdown-item': { template: '<span><slot /></span>' },
  'el-tag': { template: '<span><slot /></span>' },
  'router-link': { template: '<a><slot /></a>' },
}

beforeEach(() => { localStorage.clear(); applyTheme('dark') })

describe('概览状态和数量', () => {
  const defaultGet = http.get.getMockImplementation()
  let wrapper
  afterEach(() => {
    wrapper?.unmount()
    http.get.mockImplementation(defaultGet)
  })

  // 使用真实的概览组件和健康度计算，只替换网络边界。
  // 与 Java /middleware/overview 契约对齐：返回 { counts: { [type]: 实例数 } }，不含 Go 模板的 types。
  async function overview({ hosts = ['web'], metrics = { web: { cpu: 20, mem: 30, disk: 40 } }, alerts = [], redis = [], fail, extra = {} } = {}) {
    const responses = {
      '/api/v1/nodes': { nodes: hosts.map(hostname => ({ hostname, status: 'online' })) },
      '/api/v1/nodes/latest': { metrics },
      '/api/v1/alerts?state=active': { alerts },
      '/api/v1/middleware/redis/instances': { instances: redis },
      '/api/v1/middleware/overview': { counts: redis.length ? { redis: redis.length } : {} },
      '/api/v1/workbench/summary': { todos: [], errors: [] },
      ...extra,
    }
    http.get.mockImplementation(async url => {
      if (url === fail) throw new Error('接口不可用')
      return responses[url] || { instances: [] }
    })
    wrapper = mount(OverviewView, { global: { stubs } })
    await flushPromises()
    return wrapper
  }

  it('在线主机多个指标同时越线，只记一台，状态与异常表一致', async () => {
    const w = await overview({ metrics: { web: { cpu: 70, mem: 80, disk: 85 } } })
    expect(w.get('.ov-status-text').text()).toContain('1 台主机资源超阈值')
    expect(w.get('.ov-status .led').classes()).toContain('warn')
    expect(w.get('.ov-normal-head').text()).toContain('主机 0 台')
  })

  it('中间件异常时，即使没有主机也不能显示正常或暂无数据', async () => {
    const w = await overview({ hosts: [], redis: [
      { instance: '10.0.0.1:6379', name: 'r1', up: true, usedMemory: 1073741824 },
      { instance: '10.0.0.2:6379', name: 'r2', up: false },
      { instance: '10.0.0.3:6379', name: 'r3', up: false },
    ] })
    expect(w.get('.ov-status-text').text()).toContain('2 个中间件实例异常')
    expect(w.get('.ov-status .led').classes()).toContain('warn')
    // 异常表按类型汇总在线/总数，与实例 up 字段一致。
    expect(w.get('.ov-tbl').text()).toContain('Redis')
    expect(w.get('.ov-tbl').text()).toContain('2 个实例异常')
    expect(w.get('.ov-tbl').text()).toContain('1/3 在线')
  })

  it('超过 12 条仅截断表格，不截断异常统计和正常主机数', async () => {
    const hosts = Array.from({ length: 14 }, (_, i) => `host-${i}`)
    const metrics = Object.fromEntries(hosts.map(name => [name, { cpu: 91 }]))
    const w = await overview({ hosts: [...hosts, 'web'], metrics: { ...metrics, web: { cpu: 0 } } })
    expect(w.findAll('.ov-row')).toHaveLength(12)
    expect(w.get('.ov-normal-head').text()).toContain('主机 1 台')
    expect(w.get('.ov-status-text').text()).toContain('14 台主机资源超阈值')
    expect(w.get('.ov-foot').text()).toContain('共 14 条')
  })

  it('提示级活跃告警也不能显示无未恢复告警', async () => {
    const w = await overview({ alerts: [{ severity: 'info', ruleName: '容量提示' }] })
    expect(w.get('.ov-status-text').text()).toContain('1 条告警未恢复')
    expect(w.get('.ov-status .led').classes()).not.toContain('ok')
  })

  it('服务端返回 counts 时，轻采集类型也参与异常统计', async () => {
    const w = await overview({ extra: {
      '/api/v1/middleware/overview': { counts: { rabbitmq: 2, nacos: 1 } },
      '/api/v1/middleware/rabbitmq/instances': { instances: [{ up: false }, { up: true }] },
      '/api/v1/middleware/nacos/instances': { instances: [{ up: false }] },
    } })
    expect(w.get('.ov-status-text').text()).toContain('2 个中间件实例异常')
    expect(w.get('.ov-normal-head').text()).toContain('中间件 1 个实例正常')
    expect(w.get('.ov-tbl').text()).toContain('RabbitMQ')
  })

  it('告警接口失败不展示零告警或健康满分，重试恢复后重新判断', async () => {
    const w = await overview({ fail: '/api/v1/alerts?state=active' })
    expect(w.get('.ov-status-text').text()).toContain('数据不完整')
    expect(w.text()).not.toContain('当前无未恢复告警')
    expect(w.text()).not.toContain('告警 0 条未恢复')
    expect(w.findAll('.ov-readout-value')[0].text()).toBe('-')
    expect(w.findAll('.ov-readout-value')[2].text()).toBe('-')
    http.get.mockImplementation(defaultGet)
    await w.vm.reload()
    await flushPromises()
    expect(w.get('.ov-status-text').text()).toContain('紧急告警未恢复')
    expect(w.find('.ov-load-error').exists()).toBe(false)
  })

  it('资源指标缺失不能把在线主机判为正常', async () => {
    const w = await overview({ metrics: {} })
    expect(w.get('.ov-status-text').text()).toContain('指标缺失')
    expect(w.get('.ov-normal-head').text()).toContain('主机 0 台')
    expect(w.text()).not.toContain('主机与中间件无异常')
  })

  it('空环境不能显示健康 100 和全部在线', async () => {
    const w = await overview({ hosts: [] })
    expect(w.get('.ov-status .led').classes()).toContain('off')
    expect(w.findAll('.ov-readout-value')[0].text()).toBe('-')
    expect(w.text()).not.toContain('全部在线')
  })

  it('中间件接口失败不展示无异常，已知紧急告警仍优先', async () => {
    // counts 声明有 Redis 实例才会拉取 Redis 实例接口，从而使接口失败路径生效。
    const w = await overview({ fail: '/api/v1/middleware/redis/instances', alerts: [{ severity: 'critical' }],
      extra: { '/api/v1/middleware/overview': { counts: { redis: 2 } } } })
    expect(w.get('.ov-status-text').text()).toContain('紧急告警未恢复')
    expect(w.text()).not.toContain('主机与中间件无异常')
    expect(w.findAll('.ov-readout-value')[3].text()).toBe('-')
  })

  it('展开正常项不重复列出异常主机和离线实例', async () => {
    const w = await overview({ hosts: ['web', 'db'], metrics: { web: { mem: 50 }, db: { cpu: 95 } },
      redis: [{ up: true, name: 'good' }, { up: false, name: 'bad' }] })
    await w.get('.ov-normal-head').trigger('click')
    const body = w.get('.ov-normal-body')
    expect(body.get('.group-count').text()).toBe('1')
    expect(body.findAll('.mw-total').map(x => x.text())).toEqual(['1'])
  })

  it('指标正常且无告警时仍显示正常', async () => {
    const w = await overview()
    expect(w.get('.ov-status-text').text()).toContain('系统正常')
    expect(w.get('.ov-status .led').classes()).toContain('ok')
  })
})

describe('重设计冒烟', () => {
  it('缓存概览离开时停止轮询，返回时概览和待办各刷新一次', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    http.get.mockClear()
    const w = mount({
      components: { OverviewView },
      data: () => ({ show: true }),
      template: '<KeepAlive><OverviewView v-if="show" /></KeepAlive>',
    }, { global: { stubs } })
    const requests = path => http.get.mock.calls.filter(([url]) => url === path).length
    try {
      await flushPromises()
      expect(requests('/api/v1/nodes')).toBe(1)
      await w.setData({ show: false })
      vi.advanceTimersByTime(30000)
      await flushPromises()
      expect(requests('/api/v1/nodes')).toBe(1)
      await w.setData({ show: true })
      await flushPromises()
      expect(requests('/api/v1/nodes')).toBe(2)
      expect(requests('/api/v1/workbench/summary')).toBe(2)
    } finally {
      w.unmount()
      vi.useRealTimers()
    }
  })

  it('概览异常优先渲染：状态行/读数/告警表/异常表/正常折叠', async () => {
    const w = mount(OverviewView, { global: { stubs } })
    await flushPromises()
    const t = w.text()
    expect(t).toContain('紧急告警未恢复')
    expect(t).toContain('未恢复告警')
    expect(t).toContain('CPU 使用率过高')
    expect(t).toContain('异常主机与中间件')
    expect(t).toContain('离线')
    expect(t).toContain('资源趋势')
    expect(t).toContain('正常项')
    expect(w.findAll('.ov-readout')).toHaveLength(5)
    await w.get('.ov-row').trigger('click')
    expect(push).toHaveBeenCalledWith({ path: '/alerts', query: { node: 'web-01', rule: 'CPU 使用率过高' } })
    w.unmount()
  })

  it('顶栏浅深切换同步 html.dark 与持久化', async () => {
    const w = mount(AppTopBar, { props: { alertCount: 3, username: 'admin' }, global: { stubs } })
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    // 密度/主题/刷新三个图标按钮都在
    expect(w.findAll('.icon-btn').length).toBeGreaterThanOrEqual(3)
    expect(w.find('.clock').exists()).toBe(true)
    const onThemeChanged = vi.fn()
    window.addEventListener('beichen:theme-changed', onThemeChanged, { once: true })
    await w.findAll('.icon-btn')[1].trigger('click')
    expect(onThemeChanged).toHaveBeenCalledOnce()
    expect(document.body.dataset.theme).toBe('light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(localStorage.getItem('beichen_theme')).toBe('light')
    w.unmount()
  })
})
