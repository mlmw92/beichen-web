// AI 分析弹窗的数据整理：统计归一化、健康分与优先处理建议。
import { describe, it, expect } from 'vitest'
import { normalizeStats, healthSummary, buildActions, statsSentence } from './analysisModel'

const sample = {
  hosts: { total: 4, online: 2, offline: 2, offlineHosts: ['bytevirt-1', 'bytevirt-2'] },
  alerts: {
    total: 95,
    critical: 10,
    warning: 85,
    info: 0,
    top: [
      { severity: 'critical', ruleName: 'MySQL 服务离线', node: 'VM-0-10-ubuntu' },
      { severity: 'critical', ruleName: 'Docker 服务离线', node: 'VM-0-10-ubuntu' },
    ],
  },
  dial: { total: 5, down: 0, downNames: [] },
}

describe('analysisModel', () => {
  it('归一化统计并兜底缺失字段', () => {
    const s = normalizeStats(sample)
    expect(s.hosts.total).toBe(4)
    expect(s.hosts.offlineHosts).toEqual(['bytevirt-1', 'bytevirt-2'])
    expect(s.alerts.top.length).toBe(2)
    expect(s.dial.up).toBe(5)
    const empty = normalizeStats({})
    expect(empty.hosts.total).toBe(0)
    expect(empty.alerts.top).toEqual([])
    expect(empty.dial.downNames).toEqual([])
  })

  it('按主机、告警、拨测计算健康分与状态级别', () => {
    const h = healthSummary(normalizeStats(sample))
    expect(h.score).toBeGreaterThanOrEqual(0)
    expect(h.score).toBeLessThanOrEqual(100)
    expect(h.level).toBe('danger')
    expect(h.title).toContain('异常')
    expect(h.pill).toBe('需立即处理')
    expect(h.summary).toContain('4 台主机')
    expect(h.summary).toContain('活跃告警 95 条')
  })

  it('全部正常时给出高健康分与平稳状态', () => {
    const h = healthSummary(
      normalizeStats({
        hosts: { total: 3, online: 3, offline: 0, offlineHosts: [] },
        alerts: { total: 0, critical: 0, warning: 0, info: 0, top: [] },
        dial: { total: 2, down: 0, downNames: [] },
      }),
    )
    expect(h.score).toBe(100)
    expect(h.level).toBe('ok')
    expect(h.title).toContain('良好')
  })

  it('按紧急程度生成 P0/P1/P2 处理建议，并带跳转目标', () => {
    const actions = buildActions(normalizeStats(sample))
    expect(actions.length).toBeGreaterThanOrEqual(3)
    expect(actions[0].priority).toBe('P0')
    expect(actions[0].title).toContain('2 台主机离线')
    expect(actions[0].desc).toContain('bytevirt-1')
    expect(actions[0].target).toBe('/hosts')
    expect(actions.some((a) => a.priority === 'P0' && a.title.includes('紧急告警'))).toBe(true)
    expect(actions.some((a) => a.priority === 'P1' && a.title.includes('警告告警'))).toBe(true)
    expect(actions.some((a) => a.actionLabel === '查看告警' && a.target === '/alerts')).toBe(true)
  })

  it('无异常时给出保持巡检的建议', () => {
    const actions = buildActions(
      normalizeStats({
        hosts: { total: 2, online: 2, offline: 0, offlineHosts: [] },
        alerts: { total: 0, critical: 0, warning: 0, info: 0, top: [] },
        dial: { total: 1, down: 0, downNames: [] },
      }),
    )
    expect(actions.length).toBe(1)
    expect(actions[0].priority).toBe('P2')
    expect(actions[0].target).toBe('/')
  })

  it('生成概览句时覆盖主机、告警与拨测', () => {
    const text = statsSentence(normalizeStats(sample))
    expect(text).toContain('4 台主机')
    expect(text).toContain('2 台在线')
    expect(text).toContain('活跃告警 95 条')
    expect(text).toContain('拨测任务 5 个')
  })
})
