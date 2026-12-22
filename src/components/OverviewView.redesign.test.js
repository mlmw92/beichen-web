import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn() }),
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
      if (url.includes('/middleware/overview')) return Promise.resolve({ types: [] })
      return Promise.resolve({ instances: [] })
    }),
  },
}))

import OverviewView from './OverviewView.vue'
import AppTopBar from './AppTopBar.vue'
import { applyTheme } from '../utils/theme'

const stubs = {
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

describe('重设计冒烟', () => {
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
    w.unmount()
  })

  it('顶栏浅深切换同步 html.dark 与持久化', async () => {
    const w = mount(AppTopBar, { props: { alertCount: 3, username: 'admin' }, global: { stubs } })
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    // 密度/主题/刷新三个图标按钮都在
    expect(w.findAll('.icon-btn').length).toBeGreaterThanOrEqual(3)
    expect(w.find('.clock').exists()).toBe(true)
    applyTheme('light')
    expect(document.body.dataset.theme).toBe('light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(localStorage.getItem('beichen_theme')).toBe('light')
    w.unmount()
  })
})
