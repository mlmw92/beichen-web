// AI 分析弹窗：按参考设计渲染结论横幅、指标卡、优先建议与完整诊断。
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import AiAnalysisModal from './AiAnalysisModal.vue'

const analysis = {
  enabled: true,
  ready: true,
  model: 'test-model',
  generatedAt: Date.now(),
  summary: '重点异常：\n- **主机离线** `beichen-probe`\n- 建议先检查网络与 Agent 心跳',
  stats: {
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
  },
}

function mountModal(props = {}) {
  return mount(AiAnalysisModal, {
    props: { analysis, loading: false, error: '', ...props },
  })
}

describe('AiAnalysisModal 分析弹窗', () => {
  it('渲染结论横幅、三张指标卡与优先处理建议', () => {
    const w = mountModal()
    expect(w.find('.ai-analysis-modal').exists()).toBe(true)
    const text = w.text()
    expect(text).toContain('AI 分析')
    expect(text).toContain('系统整体状态异常')
    expect(text).toContain('需立即处理')
    expect(text).toContain('系统健康分')
    expect(w.findAll('.ai-metric').length).toBe(3)
    expect(text).toContain('主机状态')
    expect(text).toContain('50%')
    expect(text).toContain('告警分布')
    expect(text).toContain('95')
    expect(text).toContain('拨测状态')
    expect(text).toContain('100%')
    expect(text).toContain('优先处理建议')
    expect(w.findAll('.ai-action').length).toBeGreaterThanOrEqual(3)
    expect(text).toContain('2 台主机离线')
    expect(text).toContain('紧急告警')
  })

  it('完整诊断区展示模型原文并按 Markdown 渲染', () => {
    const w = mountModal()
    const detail = w.find('.ai-modal-detail')
    expect(detail.exists()).toBe(true)
    expect(detail.text()).toContain('查看完整诊断分析')
    expect(detail.find('strong').text()).toBe('主机离线')
    expect(detail.find('code').text()).toBe('beichen-probe')
    expect(detail.text()).not.toContain('**')
  })

  it('关闭、重新分析、继续追问与建议跳转分别触发对应事件', async () => {
    const w = mountModal()
    await w.find('.ai-modal-close').trigger('click')
    expect(w.emitted('close')).toBeTruthy()

    await w.find('.ai-reanalyze-btn').trigger('click')
    expect(w.emitted('refresh')).toBeTruthy()

    await w.find('.ai-ask-btn').trigger('click')
    expect(w.emitted('ask')).toBeTruthy()

    await w.find('.ai-action-btn').trigger('click')
    expect(w.emitted('navigate')[0]).toEqual(['/hosts'])
  })

  it('AI 未就绪时展示提示信息而不是空白指标卡', () => {
    const w = mountModal({
      analysis: {
        enabled: false,
        ready: false,
        summary: '',
        message: 'AI 助手未启用，请管理员在「系统设置 → AI 助手」中配置模型',
      },
    })
    expect(w.text()).toContain('未启用')
    expect(w.findAll('.ai-metric').length).toBe(0)
  })
})
