import * as THREE from 'three'

let cachedGlow = null

/**
 * 生成径向渐变圆形纹理：供 THREE.Points 画圆形光点（PointsMaterial 不设 map 默认是方块）及光晕 Sprite 复用。
 * 所有场景共享同一张纹理，避免重复生成。
 */
export function getGlowTexture() {
  if (cachedGlow) return cachedGlow
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.28, 'rgba(255,255,255,0.85)')
  g.addColorStop(0.62, 'rgba(255,255,255,0.22)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  cachedGlow = tex
  return tex
}

/** 释放全局共享纹理（仅在页面完全不需要时调用；一般保留单例即可）。 */
export function disposeSharedTextures() {
  if (cachedGlow) {
    cachedGlow.dispose()
    cachedGlow = null
  }
}

/**
 * 清理指定 Group 下的子对象：跳过 shared 集合中的共享几何/材质，只释放独立创建的资源。
 * @param {THREE.Object3D} layer 要清空的层
 * @param {Set} shared 共享几何与材质集合（不可被释放）
 */
export function clearLayer(layer, shared) {
  const disposables = new Set()
  const collectMaterial = (m) => {
    if (!m || shared.has(m)) return
    if (m.map && !shared.has(m.map)) disposables.add(m.map)
    disposables.add(m)
  }
  layer.traverse((obj) => {
    if (obj.geometry && !shared.has(obj.geometry)) disposables.add(obj.geometry)
    if (Array.isArray(obj.material)) obj.material.forEach(collectMaterial)
    else collectMaterial(obj.material)
  })
  layer.clear()
  disposables.forEach((d) => { if (typeof d.dispose === 'function') d.dispose() })
}

/**
 * 增量同步 DOM 标签（按 key 复用按钮节点，只更新变化的文本与样式，避免数据刷新时闪动或丢失焦点）。
 * @param {HTMLElement} container 标签容器
 * @param {Map} cache key -> { el, titleEl, subEl, badgeEl, onClick }
 * @param {Array} descs 标签描述 { key, className, title, sub, badge, onClick }
 * @returns {Map} 更新后的 cache
 */
export function reconcileLabels(container, cache, descs) {
  const keep = new Set()
  for (const d of descs) {
    keep.add(d.key)
    let item = cache.get(d.key)
    if (!item) {
      const el = document.createElement('button')
      el.type = 'button'
      const inner = document.createElement('span')
      inner.className = 'tag-body'
      const titleEl = document.createElement('b')
      const subEl = document.createElement('small')
      const badgeEl = document.createElement('em')
      inner.append(titleEl, subEl, badgeEl)
      el.append(inner)
      container.append(el)
      item = { el, titleEl, subEl, badgeEl, onClick: null }
      el.addEventListener('click', (ev) => {
        ev.stopPropagation()
        if (typeof item.onClick === 'function') item.onClick()
      })
      cache.set(d.key, item)
    }
    if (item.className !== d.className) {
      item.el.className = d.className
      item.className = d.className
    }
    const titleText = d.title || ''
    if (item.titleText !== titleText) {
      item.titleEl.textContent = titleText
      item.el.title = d.tooltip || titleText
      item.titleText = titleText
    }
    const subText = d.sub || ''
    if (item.subText !== subText) {
      item.subEl.textContent = subText
      item.subText = subText
    }
    const badgeText = d.badge || ''
    if (item.badgeText !== badgeText) {
      item.badgeEl.textContent = badgeText
      item.badgeEl.style.display = badgeText ? '' : 'none'
      item.badgeText = badgeText
    }
    item.el.style.display = 'none' // 默认先隐藏，由投影函数按可见性显示
    item.onClick = d.onClick || null
  }
  for (const [key, item] of cache) {
    if (!keep.has(key)) {
      item.el.remove()
      cache.delete(key)
    }
  }
  return cache
}

/**
 * 投影并定位标签（translate3d GPU 合成，不读取 offsetWidth 避免回流），按优先级做矩形碰撞避让。
 * @param {Map} cache reconcileLabels 产出的缓存
 * @param {Map} posMap key -> { sx, sy, z, visible, priority, dx, dy }（dx/dy 为屏幕像素偏移）
 * @param {number} width 容器宽
 * @param {number} height 容器高
 * @param {object} opts { collide, hideOnCollision, boxW, boxH, offsets }
 */
export function placeLabels(cache, posMap, width, height, opts = {}) {
  const boxW = opts.boxW || 108
  const boxH = opts.boxH || 48
  const halfW = boxW / 2
  const halfH = boxH / 2
  // 候选偏移顺序：原位 -> 下方一行 -> 上方一行 -> 左下 -> 右下 -> 左 -> 右
  const offsets = opts.offsets || [
    [0, 0], [0, boxH], [0, -boxH], [-halfW, boxH * 0.6], [halfW, boxH * 0.6], [-boxW, 0], [boxW, 0], [0, boxH * 2],
  ]
  const entries = []
  for (const [key, item] of cache) {
    const p = posMap.get(key)
    if (!p || !p.visible || p.sx < -40 || p.sx > width + 40 || p.sy < -24 || p.sy > height + 24) {
      item.el.style.display = 'none'
      continue
    }
    entries.push([item, p])
  }
  // priority 数值越小越重要，先放置高优先级标签
  entries.sort((a, b) => (a[1].priority || 0) - (b[1].priority || 0))
  const placed = []
  for (const [item, p] of entries) {
    const baseX = Math.max(halfW + 4, Math.min(width - halfW - 4, p.sx + (p.dx || 0)))
    let chosen = null
    const candidates = opts.collide === false ? [[0, 0]] : offsets
    for (const [ox, oy] of candidates) {
      const cx = Math.max(halfW + 4, Math.min(width - halfW - 4, baseX + ox))
      const cy = Math.max(halfH + 4, Math.min(height - halfH - 4, p.sy + (p.dy || 0) + oy))
      const hit = placed.some((r) => Math.abs(r.x - cx) < boxW && Math.abs(r.y - cy) < boxH)
      if (!hit) {
        chosen = { x: cx, y: cy }
        break
      }
    }
    if (!chosen) {
      if (opts.hideOnCollision) {
        item.el.style.display = 'none'
        continue
      }
      const fallbackX = baseX
      const fallbackY = Math.max(halfH + 4, Math.min(height - halfH - 4, p.sy + (p.dy || 0) + boxH * 2))
      chosen = { x: fallbackX, y: fallbackY }
    }
    placed.push(chosen)
    item.el.style.display = ''
    if (typeof p.z === 'number') item.el.style.zIndex = String(Math.round((1 - p.z) * 10000))
    item.el.style.transform = `translate3d(${Math.round(chosen.x)}px, ${Math.round(chosen.y)}px, 0) translate(-50%, -50%)`
  }
}
