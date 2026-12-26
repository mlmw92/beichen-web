// useScreenConfig.js — 大屏配置 composable（服务端 /screen/config 优先，无 system:config 权限时降级本机存储）
import { reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import http from '../../../api/http'
import { CN_PROVINCES } from '../../../charts/geoCoords'

// 大屏刷新间隔可选档位（秒），与后端 config.ScreenRefreshIntervals 保持一致
export const REFRESH_INTERVALS = [10, 20, 30, 60]
export const SCREEN_LOCAL_CFG_KEY = 'beichen_screen_local_cfg'

/** 将任意来源的配置对象按白名单清洗后合并进目标 cfg。 */
function applyClean(target, source) {
  if (!source || typeof source !== 'object') return
  if (source.modules && typeof source.modules === 'object') {
    if (typeof source.modules.alerts === 'boolean') target.modules = { ...target.modules, alerts: source.modules.alerts }
  }
  if (REFRESH_INTERVALS.includes(source.refreshInterval)) target.refreshInterval = source.refreshInterval
  // 允许显式清空回自动探测；非空时须为合法省级行政区
  if (source.deployLocation === '') target.deployLocation = ''
  else if (CN_PROVINCES.includes(source.deployLocation)) target.deployLocation = source.deployLocation
}

function readLocalCache() {
  try {
    const raw = localStorage.getItem(SCREEN_LOCAL_CFG_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function writeLocalCache(cfg) {
  try {
    localStorage.setItem(SCREEN_LOCAL_CFG_KEY, JSON.stringify({
      modules: { alerts: cfg.modules?.alerts !== false },
      refreshInterval: cfg.refreshInterval,
      deployLocation: cfg.deployLocation,
    }))
  } catch {
    /* 隐私模式或容量满时忽略 */
  }
}

export function useScreenConfig() {
  // deployLocation 留空表示由 server 自动探测所在地；
  // 仅当自动探测失败（如纯内网无公网 IP）时，才在此手动指定省级行政区兜底。
  const cfg = reactive({ modules: { alerts: true }, refreshInterval: 30, deployLocation: '' })
  const settingOpen = ref(false)
  const savingCfg = ref(false)
  const configScope = ref('server') // server | local —— 当前生效配置来源，供设置抽屉提示

  async function loadScreenConfig() {
    // 先套用本机缓存，避免服务端慢或 403 时停留默认档位
    const local = readLocalCache()
    if (local) {
      applyClean(cfg, local)
      configScope.value = 'local'
    }
    try {
      const res = await http.get('/api/v1/screen/config')
      applyClean(cfg, res)
      writeLocalCache(cfg)
      configScope.value = 'server'
    } catch (e) {
      // 无 system:config 权限或服务不可达：保留本机缓存值
      if (local) configScope.value = 'local'
    }
  }

  async function saveScreenConfig() {
    savingCfg.value = true
    try {
      await http.put('/api/v1/screen/config', {
        modules: { ...cfg.modules },
        refreshInterval: cfg.refreshInterval,
        deployLocation: cfg.deployLocation,
      })
      writeLocalCache(cfg)
      configScope.value = 'server'
      ElMessage.success('大屏配置已保存')
      settingOpen.value = false
    } catch (e) {
      const msg = String(e?.message || '')
      const forbidden = e?.status === 403 || msg.includes('HTTP 403') || msg.includes('无权限')
      if (forbidden) {
        // 只读值班角色无 system:config：保存为本机配置并关闭抽屉
        writeLocalCache(cfg)
        configScope.value = 'local'
        ElMessage.success('已保存为本机配置（服务端配置需 system:config 权限）')
        settingOpen.value = false
      } else {
        ElMessage.error(e?.message || '保存失败')
      }
    } finally {
      savingCfg.value = false
    }
  }

  return { cfg, settingOpen, savingCfg, configScope, loadScreenConfig, saveScreenConfig }
}
