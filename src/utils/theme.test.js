import { describe, it, expect, beforeEach } from 'vitest'
import { normalizeTheme, applyTheme, initTheme, THEME_KEY } from './theme'
import { readFileSync } from 'node:fs'

beforeEach(() => {
  localStorage.clear()
  document.body.removeAttribute('data-theme')
  document.documentElement.removeAttribute('data-theme')
  document.documentElement.classList.remove('dark')
})

describe('主题归一化与旧值迁移', () => {
  it('旧三主题 a/b/c 一律迁移为 dark', () => {
    expect(normalizeTheme('a')).toBe('dark')
    expect(normalizeTheme('b')).toBe('dark')
    expect(normalizeTheme('c')).toBe('dark')
  })

  it('light 保持，空值/未知值回落 dark', () => {
    expect(normalizeTheme('light')).toBe('light')
    expect(normalizeTheme(null)).toBe('dark')
    expect(normalizeTheme('whatever')).toBe('dark')
  })

  it('initTheme 把旧值回写为 dark 并同步 html.dark', () => {
    localStorage.setItem(THEME_KEY, 'c')
    expect(initTheme()).toBe('dark')
    expect(localStorage.getItem(THEME_KEY)).toBe('dark')
    expect(document.body.dataset.theme).toBe('dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })

  it('长页面的根画布和首屏使用相同底色，刷新恢复浅色、切回深色均生效', () => {
    // jsdom 不绘制滚动区域，使用真实样式表检查页面底色令牌。
    const style = document.createElement('style')
    style.textContent = readFileSync('src/assets/style.css', 'utf8')
    document.head.appendChild(style)
    const surface = el => getComputedStyle(el).getPropertyValue('--s0').trim()
    try {
      localStorage.setItem(THEME_KEY, 'light')
      initTheme()
      const light = surface(document.body)
      expect(light).toBeTruthy()
      expect(surface(document.documentElement)).toBe(light)
      applyTheme('dark')
      expect(surface(document.documentElement)).toBe(surface(document.body))
      expect(surface(document.documentElement)).not.toBe(light)
      applyTheme('light')
      expect(surface(document.documentElement)).toBe(light)
    } finally {
      style.remove()
    }
  })

  it('切到浅色时移除 html.dark 并持久化', () => {
    applyTheme('dark')
    applyTheme('light')
    expect(document.body.dataset.theme).toBe('light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(localStorage.getItem(THEME_KEY)).toBe('light')
  })
})
