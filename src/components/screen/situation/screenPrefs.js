// 大屏本机展示偏好：只保存布局、轮播与渲染方式等界面选项，不保存任何业务数据。
// 服务端 /api/v1/screen/config 需要 system:config 权限，展示偏好独立存本机，值班账号也可使用。

export const SCREEN_PREFS_KEY = 'beichen_screen_prefs'
export const LAYOUT_VARIANTS = ['overview', 'focus', 'duty']
export const SCENE_KEYS = ['topo', 'earth']
export const PLAY_INTERVALS = [15, 30, 60, 120]

export const DEFAULT_PREFS = Object.freeze({
  variant: 'overview', // overview 全局态势 | focus 沉浸展示 | duty 值班追踪
  scene: 'topo', // 打开大屏时的初始场景：topo 运维拓扑 | earth 数字地球
  autoPlay: false, // 是否自动轮播双场景（默认关闭，避免干扰值班查看）
  playInterval: 30, // 自动轮播间隔（秒）
  autoRotate: true, // 三维场景静置时缓慢自转
  force2D: false, // 强制使用 2D Canvas 拓扑（供无 WebGL 或低性能值班机手动降级）
})

function defaultStorage() {
  try {
    return globalThis.localStorage
  } catch {
    return null
  }
}

/**
 * 读取并校验本机展示偏好，非法字段回退默认值。
 * @param {Storage} [storage] 可注入的存储实现，便于测试
 * @returns {object} 完整偏好对象（新副本）
 */
export function loadScreenPrefs(storage = defaultStorage()) {
  const out = { ...DEFAULT_PREFS }
  if (!storage) return out
  try {
    const raw = storage.getItem(SCREEN_PREFS_KEY)
    if (!raw) return out
    const p = JSON.parse(raw)
    if (!p || typeof p !== 'object') return out
    if (LAYOUT_VARIANTS.includes(p.variant)) out.variant = p.variant
    if (SCENE_KEYS.includes(p.scene)) out.scene = p.scene
    if (typeof p.autoPlay === 'boolean') out.autoPlay = p.autoPlay
    if (PLAY_INTERVALS.includes(p.playInterval)) out.playInterval = p.playInterval
    if (typeof p.autoRotate === 'boolean') out.autoRotate = p.autoRotate
    if (typeof p.force2D === 'boolean') out.force2D = p.force2D
  } catch {
    // 隐私模式、存储满或 JSON 损坏时保持默认，不影响大屏打开
  }
  return out
}

/**
 * 保存展示偏好（仅白名单字段）。
 * @param {object} prefs 偏好对象
 * @param {Storage} [storage] 可注入的存储实现
 * @returns {boolean} 是否写入成功
 */
export function saveScreenPrefs(prefs, storage = defaultStorage()) {
  if (!storage) return false
  try {
    const clean = {
      variant: LAYOUT_VARIANTS.includes(prefs.variant) ? prefs.variant : DEFAULT_PREFS.variant,
      scene: SCENE_KEYS.includes(prefs.scene) ? prefs.scene : DEFAULT_PREFS.scene,
      autoPlay: Boolean(prefs.autoPlay),
      playInterval: PLAY_INTERVALS.includes(prefs.playInterval) ? prefs.playInterval : DEFAULT_PREFS.playInterval,
      autoRotate: Boolean(prefs.autoRotate),
      force2D: Boolean(prefs.force2D),
    }
    storage.setItem(SCREEN_PREFS_KEY, JSON.stringify(clean))
    return true
  } catch {
    return false
  }
}
