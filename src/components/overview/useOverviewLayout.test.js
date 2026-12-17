import { describe, it, expect, beforeEach } from 'vitest'
import { useOverviewLayout } from './useOverviewLayout'

beforeEach(() => localStorage.clear())

describe('首页区块默认布局', () => {
  it('待我处理固定置顶', () => {
    const { blocks, pinnedKeys } = useOverviewLayout()
    expect(blocks.value[0].key).toBe('todos')
    expect(pinnedKeys).toContain('todos')
  })

  it('后端未实现的智能运维区块不出现在默认布局中', () => {
    const { blocks } = useOverviewLayout()
    const keys = blocks.value.map((b) => b.key)
    expect(keys).not.toContain('intelligence')
  })

  it('旧本地布局里的智能运维区块会被清理掉', () => {
    // 旧版把智能运维固定在第一位，且该能力后端尚未实现，加载时直接过滤
    localStorage.setItem('yingzhao-overview-layout', JSON.stringify([
      { key: 'intelligence', span: 12, visible: true },
      { key: 'health', span: 4, visible: true },
      { key: 'kpi', span: 4, visible: true },
      { key: 'criticalAlerts', span: 4, visible: true },
      { key: 'hostOverview', span: 12, visible: true },
      { key: 'middleware', span: 12, visible: true },
      { key: 'recentAlerts', span: 12, visible: true },
    ]))
    const { blocks } = useOverviewLayout()
    const keys = blocks.value.map((b) => b.key)
    expect(keys[0]).toBe('todos')
    expect(keys).not.toContain('intelligence')
  })
})
