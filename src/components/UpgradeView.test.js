import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import ElementPlus, { ElMessage, ElMessageBox } from 'element-plus'
import http from '../api/http'
import UpgradeView from './UpgradeView.vue'

vi.mock('../api/http', () => ({
  default: { get: vi.fn(), post: vi.fn(), upload: vi.fn() },
}))

// 用真实 Element Plus 挂载（要断言表格行与页签）；只把消息提示换成间谍，避免测试里弹提示。
const msgSuccess = vi.spyOn(ElMessage, 'success').mockImplementation(() => {})
const msgError = vi.spyOn(ElMessage, 'error').mockImplementation(() => {})
vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(true)

function mountView() {
  return mount(UpgradeView, {
    global: {
      plugins: [ElementPlus],
      stubs: { 'el-upload': { template: '<div class="upload-stub" />' } },
    },
  })
}

let wrapper
let pendingTask
let history
let archive

beforeEach(() => {
  vi.clearAllMocks()
  pendingTask = null
  history = []
  archive = []
  http.get.mockImplementation(async (path) => {
    if (path === '/api/v1/version') {
      return { server: '0.1.0-SNAPSHOT', agent: '1.45.1', buildTime: '' }
    }
    if (path === '/api/v1/system/upgrade/current') return { current: pendingTask }
    if (path === '/api/v1/system/upgrade/history') return { history }
    if (path === '/api/v1/system/upgrade/archive') return { versions: archive }
    if (path === '/api/v1/system/geoip') return { source: 'builtin' }
    throw new Error(`未知路径: ${path}`)
  })
  http.post.mockResolvedValue({ status: 'success' })
})

afterEach(() => {
  if (wrapper) wrapper.unmount()
  wrapper = undefined
})

function applyButton() {
  return wrapper.findAll('button').find((b) => b.text().includes('立即应用'))
}

describe('UpgradeView Server 与 Agent 升级分开', () => {
  it('默认展示 Agent 升级与最新 Agent 版本，Server 升级页签显示后期再做占位', async () => {
    wrapper = mountView()
    await flushPromises()

    expect(wrapper.text()).toContain('Agent 升级')
    expect(wrapper.text()).toContain('最新 Agent 版本')
    expect(wrapper.text()).toContain('1.45.1')

    await wrapper.findAll('.subnav-item').find((b) => b.text().includes('Server 升级')).trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('后期再做')
    expect(wrapper.find('#sec-upload').exists()).toBe(false)
    expect(wrapper.find('#sec-pending').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('回退到此版本')
  })

  it('仅含 Agent 组件的升级包可立即应用，且不进入 Server 重启等待流程', async () => {
    pendingTask = {
      id: 'u1', version: '1.45.2', status: 'pending', serverArch: '', webSize: 0,
      agentArches: ['amd64'],
      components: [{ name: 'agent', arch: 'amd64', checksum: 'sha256:abc' }],
    }
    wrapper = mountView()
    await flushPromises()

    expect(wrapper.text()).toContain('v1.45.2')
    const btn = applyButton()
    expect(btn).toBeTruthy()
    expect(btn.attributes('disabled')).toBeUndefined()
    await btn.trigger('click')
    await flushPromises()

    expect(http.post).toHaveBeenCalledWith('/api/v1/system/upgrade/apply?operator=web', {})
    expect(msgSuccess).toHaveBeenCalledWith(expect.stringContaining('Agent 升级包已应用'))
    expect(msgError).not.toHaveBeenCalled()
  })

  it('包含 Server/Web 组件的升级包在 Agent 页签提示仅支持 Agent 升级包并禁用应用', async () => {
    pendingTask = {
      id: 'u2', version: '0.2.0', status: 'pending', serverArch: 'amd64', webSize: 1024,
      agentArches: ['amd64'],
      components: [{ name: 'server', arch: 'amd64', checksum: 'sha256:abc' }],
    }
    wrapper = mountView()
    await flushPromises()

    expect(wrapper.text()).toContain('仅支持 Agent 升级包')
    expect(applyButton().attributes('disabled')).toBeDefined()
  })

  it('不含 Agent 组件的升级包禁用应用并提示', async () => {
    pendingTask = {
      id: 'u3', version: '0.2.0', status: 'pending', serverArch: '', webSize: 1024,
      agentArches: [],
      components: [{ name: 'web', checksum: 'sha256:abc' }],
    }
    wrapper = mountView()
    await flushPromises()

    expect(wrapper.text()).toContain('未包含 Agent 组件')
    expect(applyButton().attributes('disabled')).toBeDefined()
  })

  it('升级记录展示历史与升级包，可删除但不提供回退按钮', async () => {
    history = [
      { id: 'h1', version: '1.45.1', action: 'apply', result: 'success', detail: '', at: '2026-12-17T10:00:00Z' },
      { id: 'h2', version: '1.45.0', action: 'apply', result: 'success', detail: '', at: '2026-12-16T10:00:00Z' },
    ]
    archive = [
      { id: 'a1', version: '1.45.1', size: 1024 * 1024, uploadedAt: '2026-12-17T09:00:00Z' },
      { id: 'a2', version: '1.45.0', size: 2 * 1024 * 1024, uploadedAt: '2026-12-16T09:00:00Z' },
    ]
    http.post.mockImplementation(async (path, body) => {
      if (path === '/api/v1/system/upgrade/archive/delete' && body.version === '1.45.0') {
        archive = archive.filter((p) => p.version !== '1.45.0')
        return { versions: archive }
      }
      throw new Error('未知请求: ' + path)
    })
    wrapper = mountView()
    await flushPromises()

    const rows = wrapper.findAll('.el-table__row')
    expect(rows.length).toBe(2)
    expect(wrapper.text()).toContain('已保留')
    expect(wrapper.text()).not.toContain('回退到此版本')

    const row = rows.find((r) => r.text().includes('v1.45.0'))
    const del = row.findAll('button').find((b) => b.text().includes('删除'))
    await del.trigger('click')
    await flushPromises()
    expect(http.post).toHaveBeenCalledWith('/api/v1/system/upgrade/archive/delete', { version: '1.45.0' })
    expect(row.text()).toContain('已删除')
  })
})
