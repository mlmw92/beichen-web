import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ElMessage } from 'element-plus'
import http from '../../../api/http'
import { useScreenConfig, SCREEN_LOCAL_CFG_KEY } from './useScreenConfig'

vi.mock('../../../api/http', () => ({
  default: { get: vi.fn(), put: vi.fn() },
}))
vi.mock('element-plus', () => ({
  ElMessage: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

describe('useScreenConfig 服务端配置与本机降级', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
  })

  it('服务端读取成功时应用配置并写入本机缓存', async () => {
    http.get.mockResolvedValue({ modules: { alerts: false }, refreshInterval: 20, deployLocation: '上海' })
    const { cfg, loadScreenConfig } = useScreenConfig()
    await loadScreenConfig()
    expect(cfg.refreshInterval).toBe(20)
    expect(cfg.modules.alerts).toBe(false)
    expect(cfg.deployLocation).toBe('上海')
    expect(JSON.parse(localStorage.getItem(SCREEN_LOCAL_CFG_KEY)).refreshInterval).toBe(20)
  })

  it('服务端读取失败（403）时回退到本机缓存配置', async () => {
    localStorage.setItem(SCREEN_LOCAL_CFG_KEY, JSON.stringify({ modules: { alerts: false }, refreshInterval: 60, deployLocation: '北京' }))
    http.get.mockRejectedValue(Object.assign(new Error('无权限执行该操作'), { status: 403 }))
    const { cfg, loadScreenConfig } = useScreenConfig()
    await loadScreenConfig()
    expect(cfg.refreshInterval).toBe(60)
    expect(cfg.modules.alerts).toBe(false)
    expect(cfg.deployLocation).toBe('北京')
  })

  it('保存遇到 403 时写入本机缓存并关闭抽屉，不弹错误提示', async () => {
    http.put.mockRejectedValue(Object.assign(new Error('无权限执行该操作'), { status: 403 }))
    const { cfg, settingOpen, savingCfg, saveScreenConfig } = useScreenConfig()
    cfg.refreshInterval = 20
    cfg.deployLocation = '广东'
    settingOpen.value = true
    await saveScreenConfig()
    expect(savingCfg.value).toBe(false)
    expect(settingOpen.value).toBe(false)
    expect(ElMessage.error).not.toHaveBeenCalled()
    expect(ElMessage.success).toHaveBeenCalled()
    const cached = JSON.parse(localStorage.getItem(SCREEN_LOCAL_CFG_KEY))
    expect(cached).toMatchObject({ refreshInterval: 20, deployLocation: '广东' })
  })

  it('服务端非权限故障（500）保存失败时保留抽屉并提示错误', async () => {
    http.put.mockRejectedValue(Object.assign(new Error('服务异常'), { status: 500 }))
    const { settingOpen, saveScreenConfig } = useScreenConfig()
    settingOpen.value = true
    await saveScreenConfig()
    expect(settingOpen.value).toBe(true)
    expect(ElMessage.error).toHaveBeenCalled()
  })

  it('保存成功后同步写入本机缓存', async () => {
    http.put.mockResolvedValue({ ok: true })
    const { cfg, settingOpen, saveScreenConfig } = useScreenConfig()
    cfg.refreshInterval = 10
    settingOpen.value = true
    await saveScreenConfig()
    expect(settingOpen.value).toBe(false)
    expect(JSON.parse(localStorage.getItem(SCREEN_LOCAL_CFG_KEY)).refreshInterval).toBe(10)
  })
})
