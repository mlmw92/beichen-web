// 全局右下角 AI 运维机器人：分析气泡、问答面板、快捷问题与错误展示。
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import http from '../../api/http'
import AiRobot from './AiRobot.vue'

vi.mock('../../api/http', () => ({
  default: {
    aiAnalysis: vi.fn(),
    aiChat: vi.fn(),
  },
}))

let wrapper

function mountRobot() {
  wrapper = mount(AiRobot, { attachTo: document.body })
  return wrapper
}

beforeEach(() => {
  vi.clearAllMocks()
  http.aiAnalysis.mockResolvedValue({
    enabled: true,
    ready: true,
    summary: '当前有 2 条紧急告警，建议优先处理 MySQL 服务离线。',
  })
  http.aiChat.mockResolvedValue({ answer: '建议先检查主机是否在线与 Agent 进程。' })
})

afterEach(() => {
  if (wrapper) wrapper.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

describe('AiRobot 全局机器人', () => {
  it('加载后展示 AI 分析结果气泡，点击刷新会重新请求', async () => {
    const w = mountRobot()
    await flushPromises()

    expect(http.aiAnalysis).toHaveBeenCalledTimes(1)
    expect(w.find('.ai-robot-bubble').exists()).toBe(true)
    expect(w.find('.ai-robot-bubble').text()).toContain('当前有 2 条紧急告警')

    await w.find('.ai-bubble-refresh').trigger('click')
    await flushPromises()
    expect(http.aiAnalysis).toHaveBeenCalledTimes(2)
  })

  it('分析气泡展示健康概览，点击「查看完整分析」打开设计版弹窗', async () => {
    http.aiAnalysis.mockResolvedValue({
      enabled: true,
      ready: true,
      summary: '当前系统整体状态异常。',
      model: 'test-model',
      stats: {
        hosts: { total: 4, online: 2, offline: 2, offlineHosts: ['bytevirt-1'] },
        alerts: { total: 95, critical: 10, warning: 85, info: 0, top: [] },
        dial: { total: 5, down: 0, downNames: [] },
      },
    })
    const w = mountRobot()
    await flushPromises()

    const bubble = w.find('.ai-robot-bubble')
    expect(bubble.text()).toContain('系统整体状态异常')
    expect(bubble.text()).toContain('95')
    expect(w.find('.ai-analysis-modal').exists()).toBe(false)

    await bubble.find('.ai-bubble-open').trigger('click')
    const modal = w.find('.ai-analysis-modal')
    expect(modal.exists()).toBe(true)
    expect(modal.text()).toContain('主机状态')
    expect(modal.text()).toContain('告警分布')
    expect(modal.text()).toContain('拨测状态')
    expect(modal.text()).toContain('优先处理建议')

    await modal.find('.ai-modal-close').trigger('click')
    expect(w.find('.ai-analysis-modal').exists()).toBe(false)
  })

  it('弹窗内点击「继续追问」切到问答面板', async () => {
    http.aiAnalysis.mockResolvedValue({
      enabled: true,
      ready: true,
      summary: '当前系统整体状态异常。',
      stats: {
        hosts: { total: 4, online: 2, offline: 2, offlineHosts: [] },
        alerts: { total: 95, critical: 10, warning: 85, info: 0, top: [] },
        dial: { total: 5, down: 0, downNames: [] },
      },
    })
    const w = mountRobot()
    await flushPromises()
    await w.find('.ai-bubble-open').trigger('click')
    await w.find('.ai-ask-btn').trigger('click')
    expect(w.find('.ai-analysis-modal').exists()).toBe(false)
    expect(w.find('.ai-chat-panel').exists()).toBe(true)
  })

  it('AI 未启用时气泡展示配置提示，不显示空白', async () => {
    http.aiAnalysis.mockResolvedValue({
      enabled: false,
      ready: false,
      message: 'AI 助手未启用，请管理员在「系统设置 → AI 助手」中配置模型',
    })
    const w = mountRobot()
    await flushPromises()

    expect(w.find('.ai-robot-bubble').text()).toContain('未启用')
    expect(w.find('.ai-robot-bubble').text()).toContain('系统设置')
  })

  it('分析加载失败时给出错误与重试入口', async () => {
    http.aiAnalysis.mockRejectedValue(new Error('AI 端点返回 502'))
    const w = mountRobot()
    await flushPromises()

    expect(w.find('.ai-robot-bubble').text()).toContain('AI 端点返回 502')
    expect(w.find('.ai-bubble-refresh').exists()).toBe(true)
  })

  it('关闭气泡后隐藏，点击机器人打开问答面板', async () => {
    const w = mountRobot()
    await flushPromises()

    await w.find('.ai-bubble-close').trigger('click')
    expect(w.find('.ai-robot-bubble').exists()).toBe(false)

    await w.find('.ai-robot-toggle').trigger('click')
    expect(w.find('.ai-chat-panel').exists()).toBe(true)
  })

  it('输入问题发送后展示回复，并把历史对话带入下一次请求', async () => {
    const w = mountRobot()
    await flushPromises()
    await w.find('.ai-robot-toggle').trigger('click')

    await w.find('.ai-chat-input').setValue('当前系统怎么样？')
    await w.find('.ai-chat-send').trigger('click')
    await flushPromises()

    expect(http.aiChat).toHaveBeenCalledTimes(1)
    expect(http.aiChat.mock.calls[0][0].question).toBe('当前系统怎么样？')
    expect(w.find('.ai-chat-panel').text()).toContain('建议先检查主机是否在线')

    await w.find('.ai-chat-input').setValue('那拨测呢？')
    await w.find('.ai-chat-send').trigger('click')
    await flushPromises()
    const second = http.aiChat.mock.calls[1][0]
    expect(second.question).toBe('那拨测呢？')
    expect(second.history.some((m) => m.role === 'user' && m.content === '当前系统怎么样？')).toBe(true)
    expect(second.history.some((m) => m.role === 'assistant' && m.content.includes('建议先检查主机'))).toBe(true)
  })

  it('点击快捷问题直接发送', async () => {
    const w = mountRobot()
    await flushPromises()
    await w.find('.ai-robot-toggle').trigger('click')

    const chip = w.findAll('.ai-quick-chip')[0]
    await chip.trigger('click')
    await flushPromises()

    expect(http.aiChat).toHaveBeenCalledTimes(1)
    expect(http.aiChat.mock.calls[0][0].question).toBe(chip.text())
  })

  it('AI 回复与分析气泡按 Markdown 渲染，不显示原始星号与反引号', async () => {
    http.aiAnalysis.mockResolvedValue({
      enabled: true,
      ready: true,
      summary: '重点异常：\n- **主机离线** `beichen-probe`',
    })
    http.aiChat.mockResolvedValue({
      answer: '1. **主机离线**\n- `beichen-probe` 已离线',
    })
    const w = mountRobot()
    await flushPromises()

    expect(w.find('.ai-robot-bubble strong').text()).toBe('主机离线')
    expect(w.find('.ai-robot-bubble code').text()).toBe('beichen-probe')
    expect(w.find('.ai-robot-bubble').text()).not.toContain('**')

    await w.find('.ai-robot-toggle').trigger('click')
    await w.find('.ai-chat-input').setValue('系统怎么样？')
    await w.find('.ai-chat-send').trigger('click')
    await flushPromises()

    const answer = w.find('.ai-msg-assistant .ai-msg-content')
    expect(answer.find('strong').text()).toBe('主机离线')
    expect(answer.find('code').text()).toBe('beichen-probe')
    expect(answer.find('ol li').exists()).toBe(true)
    expect(answer.find('ul li').exists()).toBe(true)
  })

  it('点击机器人以外的区域会收起问答面板与气泡', async () => {
    const w = mountRobot()
    await flushPromises()
    await w.find('.ai-robot-toggle').trigger('click')
    expect(w.find('.ai-chat-panel').exists()).toBe(true)

    document.body.click()
    await flushPromises()

    expect(w.find('.ai-chat-panel').exists()).toBe(false)
    expect(w.find('.ai-robot-bubble').exists()).toBe(false)
  })

  it('点击面板内部与快捷问题不会收起面板', async () => {
    const w = mountRobot()
    await flushPromises()
    await w.find('.ai-robot-toggle').trigger('click')

    await w.find('.ai-chat-panel').trigger('click')
    expect(w.find('.ai-chat-panel').exists()).toBe(true)

    await w.findAll('.ai-quick-chip')[0].trigger('click')
    await flushPromises()
    expect(w.find('.ai-chat-panel').exists()).toBe(true)
  })

  it('问答失败时在对话里展示错误信息', async () => {
    http.aiChat.mockRejectedValue(new Error('AI 端点返回 401'))
    const w = mountRobot()
    await flushPromises()
    await w.find('.ai-robot-toggle').trigger('click')

    await w.find('.ai-chat-input').setValue('你好')
    await w.find('.ai-chat-send').trigger('click')
    await flushPromises()

    expect(w.find('.ai-chat-panel').text()).toContain('请求失败')
    expect(w.find('.ai-chat-panel').text()).toContain('401')
  })
})
