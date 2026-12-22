// PageHeader 页面说明框与路由说明配置的契约测试。
//
// 为什么要有这个文件：每个菜单页顶部都要有「这个功能是干啥的、数据从哪来、怎么用」的
// 说明框（类似 Element Plus 文档的提示块）。说明配置按路由 name 索引，漏配或路由改名后
// 页面会静默变回没有说明的状态，只能靠遍历全部路由名来钉住。
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import PageHeader from './PageHeader.vue'
import { pageGuides, guideForRoute } from '../../config/pageGuides'

const MENU_ROUTE_NAMES = [
  'overview',
  'hosts',
  'node',
  'middleware',
  'container',
  'logs',
  'dialtest',
  'metrics-explore',
  'system-dashboards',
  'assets',
  'assets-topology',
  'assets-model',
  'inspect',
  'ops',
  'approvals',
  'alerts',
  'intelligence',
  'notify',
  'report',
  'security',
  'audit',
  'system-settings',
  'system-profile',
  'system-upgrade',
  'system-users',
  'system-roles',
]

describe('页面说明配置', () => {
  it('每个菜单路由都配有说明（标题 + 概述 + 至少一条要点）', () => {
    for (const name of MENU_ROUTE_NAMES) {
      const g = pageGuides[name]
      expect(g, `缺少路由 ${name} 的页面说明`).toBeTruthy()
      expect(g.title, `${name} 缺少说明标题`).toBeTruthy()
      expect(g.summary, `${name} 缺少说明概述`).toBeTruthy()
      expect(Array.isArray(g.points) && g.points.length > 0, `${name} 缺少说明要点`).toBe(true)
    }
  })

  it('集中日志说明覆盖功能、数据来源与获取方式', () => {
    const g = guideForRoute('logs')
    const all = [g.summary, ...g.points].join('\n')
    expect(all).toContain('VictoriaLogs')
    expect(all).toContain('logSources')
    expect(all).toContain('Agent')
  })

  it('关系视图说明讲清聚合与图各自回答什么，以及关系来源', () => {
    const g = guideForRoute('assets-topology')
    const all = [g.summary, ...g.points].join('\n')
    expect(all).toContain('聚合')
    expect(all).toContain('采集')
    expect(all).toContain('人工')
  })
})

describe('PageHeader 说明框', () => {
  // 模拟 vue-router 注入的全局 $route（真实应用由 router.install 挂到 globalProperties）。
  const routePlugin = (name) => ({
    install(app) {
      app.config.globalProperties.$route = { name }
    },
  })

  it('说明默认收起，点标题旁 ? 后按路由渲染说明框', async () => {
    const w = mount(PageHeader, {
      props: { title: '集中日志', desc: '检索日志' },
      global: { plugins: [routePlugin('logs')] },
    })
    expect(w.find('.page-guide').exists()).toBe(false)
    await w.find('.ph-guide-btn').trigger('click')
    const guide = w.find('.page-guide')
    expect(guide.exists()).toBe(true)
    expect(guide.text()).toContain('VictoriaLogs')
    expect(w.find('.ph-title').text()).toBe('集中日志')
  })

  it('说明框标题与页头标题相同时不重复显示标题', async () => {
    const w = mount(PageHeader, {
      props: { title: '系统概览', desc: '主机、中间件与告警的实时健康总览' },
      global: { plugins: [routePlugin('overview')] },
    })
    await w.find('.ph-guide-btn').trigger('click')
    expect(w.find('.ph-title').text()).toBe('系统概览')
    expect(w.find('.page-guide .pg-title').exists()).toBe(false)
  })

  it('路由没有配置说明时不渲染说明框，也不报错', () => {
    const w = mount(PageHeader, {
      props: { title: '未知页' },
      global: { plugins: [routePlugin('not-exist')] },
    })
    expect(w.find('.page-guide').exists()).toBe(false)
  })

  it('未注入路由（组件单测场景）时安全降级，不报错', () => {
    const w = mount(PageHeader, { props: { title: '标题', desc: '描述' } })
    expect(w.find('.ph-title').text()).toBe('标题')
    expect(w.find('.page-guide').exists()).toBe(false)
  })
})
