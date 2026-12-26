import { describe, it, expect } from 'vitest'
import { DEFAULT_PREFS, loadScreenPrefs, saveScreenPrefs } from './screenPrefs'

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial))
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    _map: map,
  }
}

describe('screenPrefs 本机展示偏好', () => {
  it('无存储时返回默认全局态势 + 运维拓扑，且不自动轮播', () => {
    const p = loadScreenPrefs(fakeStorage())
    expect(p).toEqual(DEFAULT_PREFS)
    expect(p.variant).toBe('overview')
    expect(p.scene).toBe('topo')
    expect(p.autoPlay).toBe(false)
  })

  it('持久化后读取回相同偏好，保存时剔除未知字段', () => {
    const storage = fakeStorage()
    saveScreenPrefs({ ...DEFAULT_PREFS, variant: 'duty', scene: 'earth', autoPlay: true, playInterval: 60, force2D: true, extra: 123 }, storage)
    const raw = JSON.parse(storage._map.values().next().value)
    expect(raw.extra).toBeUndefined()
    const p = loadScreenPrefs(storage)
    expect(p.variant).toBe('duty')
    expect(p.scene).toBe('earth')
    expect(p.autoPlay).toBe(true)
    expect(p.playInterval).toBe(60)
    expect(p.force2D).toBe(true)
  })

  it('忽略非法枚举值和损坏的 JSON', () => {
    const bad = fakeStorage({ beichen_screen_prefs: '{"variant":"bad","scene":"mars","playInterval":999,"autoPlay":"yes"}' })
    expect(loadScreenPrefs(bad)).toEqual(DEFAULT_PREFS)
    const broken = fakeStorage({ beichen_screen_prefs: '{broken json' })
    expect(loadScreenPrefs(broken)).toEqual(DEFAULT_PREFS)
  })

  it('浏览器禁用 localStorage 时静默降级为内存默认', () => {
    const throwing = {
      getItem() { throw new Error('SecurityError') },
      setItem() { throw new Error('SecurityError') },
    }
    expect(loadScreenPrefs(throwing)).toEqual(DEFAULT_PREFS)
    expect(saveScreenPrefs(DEFAULT_PREFS, throwing)).toBe(false)
  })
})
