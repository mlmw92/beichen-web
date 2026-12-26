// 主题：深色（默认）/ 浅色双版。
// 历史版本是三套深色主题 a/b/c（星云青绿/极光蓝/星河紫），重设计后收敛为
// 深/浅两版；localStorage 里存的旧值 a/b/c 打开时自动迁移为 dark 并回写，
// 避免老用户升级后落到一个不存在的主题上。
export const THEME_KEY = 'beichen_theme'

export function normalizeTheme(v) {
  if (v === 'light') return 'light'
  return 'dark' // 'dark'、旧 a/b/c、空值、未知值一律深色
}

// 根画布和页面内容共用同一主题，html.dark 同步驱动 Element Plus。
export function applyTheme(v, { persist = true, dispatch = false } = {}) {
  const t = normalizeTheme(v)
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = t
    document.body.dataset.theme = t
    document.documentElement.classList.toggle('dark', t === 'dark')
  }
  if (persist) {
    try { localStorage.setItem(THEME_KEY, t) } catch (e) { /* ignore */ }
  }
  if (dispatch && typeof window !== 'undefined') {
    // 图表组件监听此事件重新取色（与既有约定一致）
    window.dispatchEvent(new CustomEvent('beichen:theme-changed', { detail: t }))
  }
  return t
}

// 启动时读取并应用（含旧值迁移回写），返回生效主题。
export function initTheme() {
  let saved = null
  try { saved = localStorage.getItem(THEME_KEY) } catch (e) { /* ignore */ }
  return applyTheme(saved)
}

export function currentTheme() {
  if (typeof document !== 'undefined' && document.body.dataset.theme) {
    return normalizeTheme(document.body.dataset.theme)
  }
  try { return normalizeTheme(localStorage.getItem(THEME_KEY)) } catch (e) { return 'dark' }
}
