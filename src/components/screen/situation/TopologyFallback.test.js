import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import TopologyFallback from './TopologyFallback.vue'

const groups = [
  { id: '数据库', name: '数据库', total: 2, online: 1, offline: 1, overLimit: 0, tone: 'danger', hosts: [
    { hostname: 'db-1', label: 'db-1', online: true, cpu: 42, tone: 'ok' },
    { hostname: 'db-2', label: 'db-2', online: false, cpu: null, tone: 'danger' },
  ] },
  { id: '应用', name: '应用', total: 3, online: 3, offline: 0, overLimit: 0, tone: 'ok', hosts: [] },
]

describe('TopologyFallback 2D SVG 降级拓扑', () => {
  it('全域渲染分组节点与在线汇总，点击分组触发 drill', async () => {
    const w = mount(TopologyFallback, { props: { groups, online: 4, total: 5 } })
    expect(w.find('[data-role="hub"]').text()).toContain('4/5 在线')
    const gNodes = w.findAll('[data-role="group"]')
    expect(gNodes).toHaveLength(2)
    await gNodes[0].trigger('click')
    expect(w.emitted('drill')[0]).toEqual(['数据库'])
  })

  it('下钻时渲染该分组主机卡片，点击触发 select-host', async () => {
    const w = mount(TopologyFallback, { props: { groups, drillGroupId: '数据库' } })
    const hosts = w.findAll('[data-role="host"]')
    expect(hosts).toHaveLength(2)
    await hosts[1].trigger('click')
    expect(w.emitted('select-host')[0]).toEqual(['db-2'])
  })
})
