import { describe, it, expect } from 'vitest'
import { placeLabels } from './sceneCommon'

/** 从 transform 字符串解析标签中心屏幕坐标 */
function xy(el) {
  const m = /translate3d\((-?\d+)px, (-?\d+)px/.exec(el.style.transform || '')
  return m ? [Number(m[1]), Number(m[2])] : [NaN, NaN]
}

function makeItem(id) {
  const el = document.createElement('button')
  document.body.appendChild(el)
  return [id, { el }]
}

describe('placeLabels 标签投影定位与碰撞处理', () => {
  it('不可见或越界标签隐藏，可见标签显示并应用屏幕偏移', () => {
    const cache = new Map([makeItem('a'), makeItem('b'), makeItem('c')])
    const posMap = new Map([
      ['a', { sx: 200, sy: 200, z: 0.5, visible: true, dx: 10, dy: -20 }],
      ['b', { sx: 200, sy: 200, z: 0.5, visible: false }],
      ['c', { sx: -500, sy: 200, z: 0.5, visible: true }],
    ])
    placeLabels(cache, posMap, 800, 600)
    expect(cache.get('a').el.style.display).toBe('')
    expect(xy(cache.get('a').el)).toEqual([210, 180])
    expect(cache.get('b').el.style.display).toBe('none')
    expect(cache.get('c').el.style.display).toBe('none')
  })

  it('位置接近的标签自动错开避免矩形重叠', () => {
    const cache = new Map([makeItem('a'), makeItem('b'), makeItem('c')])
    const posMap = new Map([
      ['a', { sx: 300, sy: 300, z: 0.5, visible: true, priority: 0 }],
      ['b', { sx: 304, sy: 302, z: 0.5, visible: true, priority: 1 }],
      ['c', { sx: 302, sy: 296, z: 0.5, visible: true, priority: 2 }],
    ])
    placeLabels(cache, posMap, 800, 600, { boxW: 110, boxH: 48 })
    const coords = ['a', 'b', 'c'].map((k) => xy(cache.get(k).el))
    for (let i = 0; i < coords.length; i++) {
      for (let j = i + 1; j < coords.length; j++) {
        const overlap = Math.abs(coords[i][0] - coords[j][0]) < 110 && Math.abs(coords[i][1] - coords[j][1]) < 48
        expect(overlap).toBe(false)
      }
    }
  })

  it('hideOnCollision 开启且所有偏移位置都冲突时，隐藏低优先级标签', () => {
    const cache = new Map([makeItem('hi'), makeItem('lo')])
    const posMap = new Map([
      ['hi', { sx: 400, sy: 300, z: 0.5, visible: true, priority: -10 }],
      ['lo', { sx: 400, sy: 300, z: 0.5, visible: true, priority: 5 }],
    ])
    placeLabels(cache, posMap, 800, 600, { hideOnCollision: true, offsets: [[0, 0]], boxW: 110, boxH: 48 })
    expect(cache.get('hi').el.style.display).toBe('')
    expect(cache.get('lo').el.style.display).toBe('none')
  })
})
