// 运维拓扑三维场景（Three.js）：全域分组环视图 + 分组内主机机柜下钻视图。
// 连线仅表达「分组归属」聚合关系，不虚构物理网络或业务调用链路。
import * as THREE from 'three'
import { layoutRingPositions, layoutGridPositions } from './sceneMath'
import { getGlowTexture, clearLayer, reconcileLabels, placeLabels } from './sceneCommon'

const TONE_HEX = { danger: 0xff5d73, warn: 0xffb84d, unknown: 0x8ba3bd, ok: 0x5bb8ff }
const TONE_TEXT = { danger: '#ff6b7e', warn: '#ffc266', unknown: '#9fb4c9', ok: '#66c1ff' }

/**
 * 创建拓扑三维场景实例。
 * @param {object} opts { container, labelContainer, onSelectGroup, onSelectHost, onSelectHub, onBackgroundDblClick, autoRotate }
 */
export function createTopologyScene(opts) {
  const { container, labelContainer } = opts
  const callbacks = {
    onSelectGroup: opts.onSelectGroup || (() => {}),
    onSelectHost: opts.onSelectHost || (() => {}),
    onSelectHub: opts.onSelectHub || (() => {}),
    onBackgroundDblClick: opts.onBackgroundDblClick || (() => {}),
  }

  let w = Math.max(1, container.clientWidth)
  let h = Math.max(1, container.clientHeight)
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.setSize(w, h, false)
  renderer.domElement.className = 'three-canvas'
  renderer.domElement.setAttribute('aria-hidden', 'true')
  container.appendChild(renderer.domElement)
  const canvas = renderer.domElement

  const scene = new THREE.Scene()
  scene.fog = new THREE.FogExp2(0x08182a, 0.00105)
  const camera = new THREE.PerspectiveCamera(38, w / h, 2, 3200)

  scene.add(new THREE.HemisphereLight(0xb8dcff, 0x0a1a2e, 1.75))
  const keyLight = new THREE.DirectionalLight(0xe8f4ff, 2.3)
  keyLight.position.set(120, 280, 160)
  scene.add(keyLight)
  const rimLight = new THREE.DirectionalLight(0x3d8bff, 1.2)
  rimLight.position.set(-180, 120, -140)
  scene.add(rimLight)

  const world = new THREE.Group()
  scene.add(world)

  // 共享几何与材质（登记在 shared 中，clearLayer 不会释放它们）
  const shared = new Set()
  const reg = (x) => { shared.add(x); return x }

  const bodyMat = reg(new THREE.MeshStandardMaterial({ color: 0x18446b, roughness: 0.38, metalness: 0.42 }))
  const baseMat = reg(new THREE.MeshStandardMaterial({ color: 0x0e2b46, roughness: 0.5, metalness: 0.35 }))
  const hubMat = reg(new THREE.MeshStandardMaterial({ color: 0x1c5682, roughness: 0.3, metalness: 0.5, emissive: 0x0a2c48, emissiveIntensity: 0.6 }))
  const crystalMat = reg(new THREE.MeshStandardMaterial({ color: 0x8ee2ff, emissive: 0x2ea8ff, emissiveIntensity: 1.6, roughness: 0.2, metalness: 0.2 }))

  const edgeMats = {}
  const glowMats = {}
  const haloMats = {}
  const linkMats = {}
  const moverMats = {}
  const glowTex = getGlowTexture()
  for (const [tone, hex] of Object.entries(TONE_HEX)) {
    edgeMats[tone] = reg(new THREE.LineBasicMaterial({ color: hex, transparent: true, opacity: tone === 'unknown' ? 0.5 : 0.9 }))
    glowMats[tone] = reg(new THREE.MeshBasicMaterial({ color: hex }))
    haloMats[tone] = reg(new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }))
    linkMats[tone] = reg(new THREE.LineBasicMaterial({ color: tone === 'ok' ? 0x58b4f5 : hex, transparent: true, opacity: 0.55, depthWrite: false }))
    moverMats[tone] = reg(new THREE.SpriteMaterial({ map: glowTex, color: tone === 'ok' ? 0x9be2ff : hex, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }))
  }
  const cyanLineMat = reg(new THREE.LineBasicMaterial({ color: 0x62c6ff, transparent: true, opacity: 0.8 }))
  const dimLineMat = reg(new THREE.LineBasicMaterial({ color: 0x235378, transparent: true, opacity: 0.55 }))
  const baseEdgeMat = reg(new THREE.LineBasicMaterial({ color: 0x2d6a96, transparent: true, opacity: 0.42 }))
  const slotDimMat = reg(new THREE.MeshBasicMaterial({ color: 0x3b7ba8 }))

  // 几何体
  const baseGeo = reg(new THREE.BoxGeometry(52, 5, 52))
  const baseEdgeGeo = reg(new THREE.EdgesGeometry(baseGeo))
  const cabGeo = reg(new THREE.BoxGeometry(10, 21, 9))
  const cabEdgeGeo = reg(new THREE.EdgesGeometry(cabGeo))
  const cabCapGeo = reg(new THREE.BoxGeometry(8, 1.3, 7))
  const smallSlotGeo = reg(new THREE.BoxGeometry(5.6, 1.4, 0.5))
  const ringGeo = reg(new THREE.RingGeometry(38, 39.6, 72))
  const pulseGeo = reg(new THREE.RingGeometry(37, 38.6, 72))
  const focusRingGeo = reg(new THREE.RingGeometry(23, 25, 64))
  const drillBaseGeo = reg(new THREE.BoxGeometry(32, 4, 30))
  const drillBaseEdge = reg(new THREE.EdgesGeometry(drillBaseGeo))
  const drillCabGeo = reg(new THREE.BoxGeometry(20, 36, 16))
  const drillCabEdge = reg(new THREE.EdgesGeometry(drillCabGeo))
  const drillCapGeo = reg(new THREE.BoxGeometry(16, 1.8, 12))
  const drillSlotGeo = reg(new THREE.BoxGeometry(12, 1.5, 0.5))
  const drillRingGeo = reg(new THREE.RingGeometry(21, 22.4, 64))

  // 常驻地面：极坐标网格环 + 径向线 + 底座圆盘
  const floorGroup = new THREE.Group()
  world.add(floorGroup)
  const disc = new THREE.Mesh(reg(new THREE.CircleGeometry(300, 96)), reg(new THREE.MeshBasicMaterial({ color: 0x081c30, transparent: true, opacity: 0.58, depthWrite: false })))
  disc.rotation.x = -Math.PI / 2
  disc.position.y = -0.4
  floorGroup.add(disc)

  const gridVerts = []
  for (let r = 60; r <= 280; r += 44) {
    for (let i = 0; i < 128; i++) {
      const a1 = (i / 128) * Math.PI * 2
      const a2 = ((i + 1) / 128) * Math.PI * 2
      gridVerts.push(Math.cos(a1) * r, 0, Math.sin(a1) * r, Math.cos(a2) * r, 0, Math.sin(a2) * r)
    }
  }
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2
    gridVerts.push(Math.cos(a) * 48, 0, Math.sin(a) * 48, Math.cos(a) * 280, 0, Math.sin(a) * 280)
  }
  const gridGeo = reg(new THREE.BufferGeometry())
  gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(gridVerts, 3))
  const gridLines = new THREE.LineSegments(gridGeo, dimLineMat)
  gridLines.position.y = -0.1
  floorGroup.add(gridLines)

  // 旋转扫描扇面（科技感底盘动效，低透明度不喧宾夺主）
  const scanFan = new THREE.Mesh(
    reg(new THREE.CircleGeometry(276, 40, 0, 0.42)),
    reg(new THREE.MeshBasicMaterial({ color: 0x3ea6ff, transparent: true, opacity: 0.055, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })),
  )
  scanFan.rotation.x = -Math.PI / 2
  scanFan.position.y = 0.1
  floorGroup.add(scanFan)

  // 中心信标（常驻）
  const hubGroup = new THREE.Group()
  world.add(hubGroup)
  const hubPickables = []
  const tiers = [
    { r: 32, h: 6, y: 3 },
    { r: 24, h: 8, y: 10 },
    { r: 16, h: 11, y: 19 },
  ]
  for (const t of tiers) {
    const g = new THREE.CylinderGeometry(t.r, t.r * 1.04, t.h, 8)
    const m = new THREE.Mesh(g, hubMat)
    m.position.y = t.y
    m.userData = { kind: 'hub' }
    hubGroup.add(m)
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(g), cyanLineMat)
    e.position.y = t.y
    hubGroup.add(e)
    hubPickables.push(m)
  }
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(8, 0), crystalMat)
  crystal.position.y = 47
  hubGroup.add(crystal)

  const beamMat = reg(new THREE.MeshBasicMaterial({ color: 0x4cc2ff, transparent: true, opacity: 0.14, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }))
  const beam = new THREE.Mesh(reg(new THREE.CylinderGeometry(2, 5.5, 95, 16, 1, true)), beamMat)
  beam.position.y = 62
  hubGroup.add(beam)

  const hubRing = new THREE.Mesh(reg(new THREE.RingGeometry(35, 38, 80)), haloMats.ok)
  hubRing.rotation.x = -Math.PI / 2
  hubRing.position.y = 0.3
  hubGroup.add(hubRing)

  const haloSprite = new THREE.Sprite(reg(new THREE.SpriteMaterial({ map: getGlowTexture(), color: 0x4cc2ff, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending })))
  haloSprite.scale.set(46, 46, 1)
  haloSprite.position.y = 47
  hubGroup.add(haloSprite)

  const ringLayer = new THREE.Group()
  const drillLayer = new THREE.Group()
  world.add(ringLayer, drillLayer)

  // 状态
  let drillGroupId = null
  let manualZoom = false // 用户滚轮缩放后暂停自适应视距，复位后恢复
  let latestData = { groups: [], online: 0, total: 0 }
  let latestDrillHosts = []
  let highlightHost = null
  let signature = ''
  let drillDefaultDistance = 480
  let ringDefaultDistance = 480
  let lastRingAspect = 0
  let descs = []
  let labelCache = new Map()
  let pickables = [...hubPickables]
  let pulses = [] // { mesh, offset, baseScale }
  let movers = [] // { mesh, curve, speed, offset }

  // 相机与交互参数
  let pitch = 0.68
  let distance = 480
  let targetDistance = 480
  let target = new THREE.Vector3(0, 10, 0)
  let desiredTarget = new THREE.Vector3(0, 10, 0)
  camera.position.set(0, Math.sin(pitch) * distance, Math.cos(pitch) * distance)
  camera.lookAt(target)

  let autoRotate = opts.autoRotate !== false
  const reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  let dragging = false
  let drag = null
  let lastInteract = 0
  let rafId = 0
  let lastFrame = 0
  let disposed = false

  function edgeFor(tone) { return edgeMats[tone] || edgeMats.ok }
  function glowFor(tone) { return glowMats[tone] || glowMats.ok }

  function buildRingView(groups) {
    clearLayer(ringLayer, shared)
    ringLayer.visible = true
    drillLayer.visible = false
    hubGroup.visible = true
    pulses = []
    movers = []
    pickables = [...hubPickables]
    const shown = groups.slice(0, 14)
    // 宽屏舞台横向空间富余，椭圆环横向半径随宽高比适度拉大；半径与底座光环(38-40)匹配，避免环内太空
    const aspect = w / h || 1.6
    const { rx, rz } = ringRadiiForAspect(aspect)
    lastRingAspect = aspect
    // 起始角取正前方（+Z 朝向相机），异常最重的分组排在最靠近观察者、最醒目的位置
    const pos = layoutRingPositions(shown.length, rx, rz, Math.PI / 2)

    shown.forEach((g, i) => {
      const [x, z] = pos[i]
      const tone = g.tone || 'ok'
      const groupObj = new THREE.Group()
      groupObj.position.set(x, 0, z)

      const base = new THREE.Mesh(baseGeo, baseMat)
      base.position.y = 2.5
      base.userData = { kind: 'group', id: g.id }
      groupObj.add(base)
      const be = new THREE.LineSegments(baseEdgeGeo, baseEdgeMat)
      be.position.y = 2.5
      groupObj.add(be)

      // 机柜簇数量反映分组规模（1~9 个小机柜），用居中网格排布保证在底座正中央
      const cabCount = Math.min(9, Math.max(1, Math.ceil(g.total / 2)))
      const cluster = layoutGridPositions(cabCount, 14, 13).points
      for (let k = 0; k < cabCount; k++) {
        const [cx, cz] = cluster[k]
        const sy = 0.85 + ((k * 37) % 5) * 0.07
        const cab = new THREE.Mesh(cabGeo, bodyMat)
        cab.scale.set(0.88, sy, 0.88)
        cab.position.set(cx, 5 + 10.5 * sy, cz)
        cab.userData = { kind: 'group', id: g.id }
        const ce = new THREE.LineSegments(cabEdgeGeo, edgeFor(tone))
        cab.add(ce)
        // 机柜正面灯槽（挂在机柜子级随缩放一致）
        const s1 = new THREE.Mesh(smallSlotGeo, glowFor(tone))
        s1.position.set(0, 4.2, 4.55)
        const s2 = new THREE.Mesh(smallSlotGeo, slotDimMat)
        s2.position.set(0, -1.5, 4.55)
        cab.add(s1, s2)
        const cap = new THREE.Mesh(cabCapGeo, glowFor(tone))
        cap.scale.set(1 / 0.88, 1 / sy, 1 / 0.88)
        cap.position.set(0, 10.5, 0)
        cab.add(cap)
        groupObj.add(cab)
        pickables.push(cab)
      }

      const halo = new THREE.Mesh(ringGeo, haloMats[tone] || haloMats.ok)
      halo.rotation.x = -Math.PI / 2
      halo.position.y = 0.4
      groupObj.add(halo)

      // 告警分组增加向外扩散的脉冲波纹
      if (tone === 'danger' || tone === 'warn') {
        const pm = new THREE.MeshBasicMaterial({ color: TONE_HEX[tone], transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
        const pmesh = new THREE.Mesh(pulseGeo, pm)
        pmesh.rotation.x = -Math.PI / 2
        pmesh.position.y = 0.5
        groupObj.add(pmesh)
        pulses.push({ mesh: pmesh, offset: i * 0.37, maxScale: 1.55 })
      }

      ringLayer.add(groupObj)

      // 归属连线与流光：起点从信标外环边缘引出（沿分组方向偏移 40），避免正前方连线穿过信标本体
      const dirLen = Math.hypot(x, z) || 1
      const sx0 = (x / dirLen) * 40
      const sz0 = (z / dirLen) * 40
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(sx0, 26, sz0),
        new THREE.Vector3(x * 0.48, 108, z * 0.48),
        new THREE.Vector3(x, 10, z),
      )
      const lineGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(40))
      ringLayer.add(new THREE.Line(lineGeo, linkMats[tone] || linkMats.ok))

      const lightCount = tone === 'danger' || tone === 'warn' ? 2 : 1
      for (let m = 0; m < lightCount; m++) {
        const sp = new THREE.Sprite(moverMats[tone] || moverMats.ok)
        sp.scale.set(13, 13, 1)
        ringLayer.add(sp)
        movers.push({ mesh: sp, curve, speed: tone === 'danger' ? 0.00028 : 0.00019, offset: m * 0.5 + i * 0.13 })
      }

      descs.push({
        key: 'g:' + g.id,
        className: `scene-tag scene-tag-group tone-${tone}`,
        title: g.name,
        sub: `在线 ${g.online}/${g.total}`,
        badge: g.offline ? `离线 ${g.offline}` : (g.overLimit ? `超限 ${g.overLimit}` : ''),
        tooltip: `${g.name}：主机在线 ${g.online}/${g.total}，点击进入分组下钻`,
        x, y: 22, z, dy: -62, priority: i,
        onClick: () => callbacks.onSelectGroup(g.id),
      })
    })

    descs.unshift({
      key: 'hub',
      className: 'scene-tag scene-tag-hub',
      title: '全域节点',
      sub: `在线 ${latestData.online}/${latestData.total}`,
      tooltip: '平台采集信标与主机总体在线情况，点击返回全域视图',
      x: 0, y: 112, z: 0, dy: -10, priority: -20,
      onClick: () => callbacks.onSelectHub(),
    })
  }

  function buildDrillView(hosts) {
    clearLayer(drillLayer, shared)
    ringLayer.visible = false
    drillLayer.visible = true
    hubGroup.visible = false // 下钻时隐藏中心信标，避免机柜与信标塔重叠
    pulses = []
    movers = []
    pickables = []
    const shown = hosts.slice(0, 64)
    const spacingX = 50
    const spacingZ = 52
    const { points, cols, rows } = layoutGridPositions(shown.length, spacingX, spacingZ)

    shown.forEach((hst, i) => {
      const [x, z] = points[i]
      const tone = hst.tone || 'unknown'
      const g = new THREE.Group()
      g.position.set(x, 0, z)

      const base = new THREE.Mesh(drillBaseGeo, baseMat)
      base.position.y = 2
      g.add(base)
      const be = new THREE.LineSegments(drillBaseEdge, edgeFor(tone))
      be.position.y = 2
      g.add(be)

      const cabH = hst.online ? 36 : 28
      const cab = new THREE.Mesh(drillCabGeo, bodyMat)
      cab.scale.y = cabH / 36
      cab.position.y = 4 + cabH / 2
      cab.userData = { kind: 'host', id: hst.hostname }
      const ce = new THREE.LineSegments(drillCabEdge, edgeFor(tone))
      ce.scale.copy(cab.scale)
      ce.position.copy(cab.position)
      g.add(cab, ce)
      pickables.push(cab)

      // 正面三道光槽与顶灯
      for (let s = 0; s < 3; s++) {
        const slot = new THREE.Mesh(drillSlotGeo, s === 0 ? glowFor(tone) : slotDimMat)
        slot.position.set(0, 4 + cabH * (0.25 + s * 0.24), 8.05 * (cabH / 36))
        g.add(slot)
      }
      const cap = new THREE.Mesh(drillCapGeo, glowFor(tone))
      cap.position.y = 4 + cabH + 0.8
      g.add(cap)

      const ring = new THREE.Mesh(drillRingGeo, haloMats[tone] || haloMats.unknown)
      ring.rotation.x = -Math.PI / 2
      ring.position.y = 0.3
      g.add(ring)

      // 需要定位高亮的主机加聚焦光环
      if (highlightHost && hst.hostname === highlightHost) {
        const focusMat = new THREE.MeshBasicMaterial({ color: 0xfff0a8, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
        const focusRing = new THREE.Mesh(focusRingGeo, focusMat)
        focusRing.rotation.x = -Math.PI / 2
        focusRing.position.y = 1
        g.add(focusRing)
        pulses.push({ mesh: focusRing, offset: 0, maxScale: 1.45 })
      }

      drillLayer.add(g)

      descs.push({
        key: 'h:' + hst.hostname,
        className: `scene-tag scene-tag-host tone-${tone}${highlightHost === hst.hostname ? ' is-highlight' : ''}`,
        title: hst.label,
        sub: hst.online ? (hst.cpu != null ? `CPU ${hst.cpu.toFixed(0)}% · 内存 ${hst.mem != null ? hst.mem.toFixed(0) + '%' : '-'}` : '指标缺失') : '离线',
        tooltip: `${hst.label}，点击查看主机详情`,
        x, y: 4 + cabH + 8, z, dy: -12, priority: 10 + i,
        onClick: () => callbacks.onSelectHost(hst.hostname),
      })
    })

    drillDefaultDistance = computeDrillDistance(cols, rows, spacingX, spacingZ)
    targetDistance = drillDefaultDistance
  }

  /** 全域椭圆环半径：随舞台宽高比变化，保证宽窄屏都紧凑协调 */
  function ringRadiiForAspect(aspect) {
    const rx = Math.round(Math.min(248, Math.max(166, 102 * aspect)))
    const rz = aspect >= 1.7 ? 104 : 112
    return { rx, rz }
  }

  /**
   * 精确透视投影下保证全域环最前缘（含底座外光环）与两侧分组完整落在安全区内的相机距离。
   * 相机 lookAt (0,10,0)，点 (0,y,z) 的相机系纵向坐标为 (y-10)cos(p)-z sin(p)，景深为 D-(y-10)sin(p)-z cos(p)。
   */
  function computeRingFitDistance(radii = ringRadiiForAspect(w / h || 1.6)) {
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    const tanH = tanV * (w / h || 1.6)
    const sinP = Math.sin(pitch || 0.68)
    const cosP = Math.cos(pitch || 0.68)
    const zf = radii.rz + 42 // 前缘光环外径
    // 底部图例约占下缘 10%，故允许下缘最大 NDC 0.80
    const distBottom = zf * cosP + (10 * cosP + zf * sinP) / (0.80 * tanV)
    const distSide = (radii.rx + 46) / (0.90 * tanH)
    return Math.round(Math.max(340, Math.min(1150, Math.max(distBottom, distSide))))
  }

  /** 按方阵行列数与当前画布宽高比，用精确透视投影计算机柜与上方标签完整入画的相机距离 */
  function computeDrillDistance(cols, rows, spacingX, spacingZ) {
    const gridW = Math.max(1, cols - 1) * spacingX + 58
    const gridD = Math.max(1, rows - 1) * spacingZ + 54
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    const tanH = tanV * (w / h || 1.6)
    const sinP = Math.sin(pitch || 0.96)
    const cosP = Math.cos(pitch || 0.96)
    const zf = gridD / 2
    const distBottom = zf * cosP + (10 * cosP + zf * sinP) / (0.80 * tanV)
    const upBack = 16 * cosP + zf * sinP
    const distTop = zf * cosP - 16 * sinP + upBack / (0.78 * tanV)
    const distSide = (gridW / 2) / (0.84 * tanH)
    return Math.round(Math.max(230, Math.min(1100, Math.max(distBottom, distTop, distSide))))
  }


  function rebuild(force = false) {
    const drillHosts = drillGroupId ? (latestData.groups.find((g) => g.id === drillGroupId)?.hosts || latestDrillHosts) : []
    if (drillGroupId) {
      latestDrillHosts = drillHosts
      const sig = `drill:${drillGroupId}:${pitch.toFixed(2)}:` + drillHosts.map((h) => `${h.hostname}:${h.tone}:${h.online}:${h.cpu != null ? Math.round(h.cpu) : '-'}:${h.mem != null ? Math.round(h.mem) : '-'}:${highlightHost === h.hostname ? 1 : 0}`).join('|')
      // 摘要未变化时不重建也不重排标签，避免 30s 轮询时标签闪烁或丢失
      if (!force && sig === signature) return
      signature = sig
      descs = []
      buildDrillView(drillHosts)
    } else {
      const sig = 'root:' + latestData.groups.slice(0, 14).map((g) => `${g.id}:${g.tone}:${g.online}:${g.total}:${g.offline}:${g.overLimit}`).join('|')
        + `|${latestData.online}/${latestData.total}`
      if (!force && sig === signature) return
      signature = sig
      descs = []
      buildRingView(latestData.groups)
      ringDefaultDistance = computeRingFitDistance()
      if (!manualZoom) targetDistance = ringDefaultDistance
    }
    reconcileLabels(labelContainer, labelCache, descs)
  }

  function setData(data) {
    latestData = { groups: data.groups || [], online: data.online || 0, total: data.total || 0 }
    // 若下钻分组已被重命名或消失，退回全域
    if (drillGroupId && !latestData.groups.some((g) => g.id === drillGroupId)) drillGroupId = null
    rebuild(false)
  }

  function setDrillGroup(groupId, hosts = [], opts2 = {}) {
    drillGroupId = groupId || null
    manualZoom = false
    if (groupId) latestDrillHosts = hosts
    if (opts2.focusHost !== undefined) highlightHost = opts2.focusHost
    else if (!groupId) highlightHost = null
    // 切换层级时回正水平旋转与俯仰角，保证机柜方阵朝向一致易读
    world.rotation.y = 0
    pitch = groupId ? 0.96 : 0.68
    lastInteract = performance.now()
    rebuild(true)
  }

  function focusHost(hostname) {
    highlightHost = hostname
    rebuild(true)
  }

  const tmpVec = new THREE.Vector3()
  function updateLabelPositions() {
    const posMap = new Map()
    for (const d of descs) {
      tmpVec.set(d.x, d.y, d.z).applyMatrix4(world.matrixWorld).project(camera)
      posMap.set(d.key, {
        sx: (tmpVec.x * 0.5 + 0.5) * w,
        sy: (-tmpVec.y * 0.5 + 0.5) * h,
        z: tmpVec.z,
        priority: d.priority || 0,
        dx: d.dx || 0,
        dy: d.dy || 0,
        visible: tmpVec.z > -1 && tmpVec.z < 1,
      })
    }
    placeLabels(labelCache, posMap, w, h, {
      collide: true,
      boxW: 112,
      boxH: 52,
      offsets: [[0, 0], [0, -60], [-120, 0], [120, 0], [0, 60]],
    })
  }

  function frame(now) {
    if (disposed) return
    rafId = requestAnimationFrame(frame)
    if (document.visibilityState !== 'visible') return
    if (now - lastFrame < 32) return // 限制约 30fps，值班大屏兼顾流畅与功耗
    lastFrame = now
    if (w <= 2 || h <= 2) return // 舞台被 v-show 隐藏时暂停渲染，把 GPU 让给当前可见场景

    const dt = now
    if (!dragging && autoRotate && !reducedMotion && now - lastInteract > 3500) {
      world.rotation.y += 0.00085
    }
    scanFan.rotation.y = reducedMotion ? 0.4 : -dt * 0.00045
    crystal.rotation.y = dt * 0.0012
    crystal.position.y = 47 + Math.sin(dt * 0.0024) * 2.2

    const sec = dt / 1000
    for (const p of pulses) {
      const phase = (sec * 0.65 + p.offset) % 1
      const s = 1 + phase * (p.maxScale - 1)
      p.mesh.scale.set(s, s, 1)
      p.mesh.material.opacity = (1 - phase) * 0.75
    }
    for (const m of movers) {
      const t = (dt * m.speed + m.offset) % 1
      m.mesh.position.copy(m.curve.getPoint(t))
    }

    distance += (targetDistance - distance) * 0.12
    target.lerp(desiredTarget, 0.12)
    const desiredX = target.x
    const desiredY = target.y + Math.sin(pitch) * distance
    const desiredZ = target.z + Math.cos(pitch) * distance
    camera.position.lerp(tmpVec.set(desiredX, desiredY, desiredZ), 0.14)
    camera.lookAt(target)

    world.updateMatrixWorld()
    renderer.render(scene, camera)
    updateLabelPositions()
  }

  // 交互：拖拽旋转、滚轮缩放、点击拾取
  const raycaster = new THREE.Raycaster()
  const pointer = new THREE.Vector2()
  function pickAt(clientX, clientY) {
    const rect = canvas.getBoundingClientRect()
    pointer.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1
    pointer.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1
    raycaster.setFromCamera(pointer, camera)
    const hits = raycaster.intersectObjects(pickables, false)
    for (const h of hits) {
      if (h.object.userData && h.object.userData.kind) return h.object.userData
    }
    return null
  }

  function onPointerDown(e) {
    if (e.button !== undefined && e.button !== 0) return
    dragging = true
    drag = { x: e.clientX, y: e.clientY, rotY: world.rotation.y, pitch, moved: false }
    try { canvas.setPointerCapture(e.pointerId) } catch { /* jsdom 或不支持指针捕获时忽略 */ }
  }

  function onPointerMove(e) {
    if (!drag) {
      canvas.style.cursor = pickAt(e.clientX, e.clientY) ? 'pointer' : 'grab'
      return
    }
    const dx = e.clientX - drag.x
    const dy = e.clientY - drag.y
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true
    world.rotation.y = drag.rotY + dx * 0.0068
    pitch = Math.max(0.28, Math.min(1.25, drag.pitch + dy * 0.0045))
    lastInteract = performance.now()
    canvas.style.cursor = 'grabbing'
  }

  function onPointerUp(e) {
    if (!drag) return
    const wasMoved = drag.moved
    drag = null
    dragging = false
    canvas.style.cursor = 'grab'
    try { canvas.releasePointerCapture(e.pointerId) } catch { /* ignore */ }
    lastInteract = performance.now()
    if (!wasMoved) {
      const hit = pickAt(e.clientX, e.clientY)
      if (hit) {
        if (hit.kind === 'group') callbacks.onSelectGroup(hit.id)
        else if (hit.kind === 'host') callbacks.onSelectHost(hit.id)
        else if (hit.kind === 'hub') callbacks.onSelectHub()
      }
    }
  }

  function onWheel(e) {
    e.preventDefault()
    manualZoom = true
    targetDistance = Math.max(drillGroupId ? 180 : 230, Math.min(1250, targetDistance + e.deltaY * 0.4))
    lastInteract = performance.now()
  }

  function onDblClick(e) {
    if (!pickAt(e.clientX, e.clientY)) callbacks.onBackgroundDblClick()
  }

  function onVisibility() {
    if (document.visibilityState === 'visible' && !disposed) {
      cancelAnimationFrame(rafId)
      rafId = requestAnimationFrame(frame)
    }
  }

  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('pointercancel', onPointerUp)
  canvas.addEventListener('wheel', onWheel, { passive: false })
  canvas.addEventListener('dblclick', onDblClick)
  canvas.style.cursor = 'grab'
  document.addEventListener('visibilitychange', onVisibility)

  function resize() {
    if (disposed) return
    w = Math.max(1, container.clientWidth)
    h = Math.max(1, container.clientHeight)
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    // 尺寸变化时同步默认视距（用户手动滚轮缩放后保持其设定）
    if (drillGroupId) {
      if (!manualZoom) {
        const n = Math.min(64, (latestData.groups.find((g) => g.id === drillGroupId)?.hosts || latestDrillHosts).length)
        const cols = n ? Math.ceil(Math.sqrt(n)) : 1
        const rows = n ? Math.ceil(n / cols) : 1
        drillDefaultDistance = computeDrillDistance(cols, rows, 50, 52)
        targetDistance = drillDefaultDistance
      }
    } else if (w > 2 && h > 2) {
      ringDefaultDistance = computeRingFitDistance()
      if (!manualZoom) targetDistance = ringDefaultDistance
      const aspect = w / h
      const prevR = ringRadiiForAspect(lastRingAspect || aspect)
      const nowR = ringRadiiForAspect(aspect)
      if (!lastRingAspect || Math.abs(prevR.rx - nowR.rx) > 18 || prevR.rz !== nowR.rz) {
        lastRingAspect = aspect
        if (!drillGroupId && latestData.groups.length) rebuild(true)
      }
    }
  }
  const ro = new ResizeObserver(resize)
  ro.observe(container)

  rebuild(true)
  rafId = requestAnimationFrame(frame)

  return {
    mode: '3d',
    setData,
    setDrillGroup,
    focusHost,
    setAutoRotate(flag) { autoRotate = Boolean(flag) },
    resetView() {
      world.rotation.y = 0
      pitch = drillGroupId ? 0.96 : 0.68
      manualZoom = false
      targetDistance = drillGroupId ? drillDefaultDistance : ringDefaultDistance
      lastInteract = performance.now()
    },
    resize,
    dispose() {
      disposed = true
      cancelAnimationFrame(rafId)
      ro.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointercancel', onPointerUp)
      canvas.removeEventListener('wheel', onWheel)
      canvas.removeEventListener('dblclick', onDblClick)
      clearLayer(ringLayer, shared)
      clearLayer(drillLayer, shared)
      for (const item of labelCache.values()) item.el.remove()
      labelCache.clear()
      // hub 与 floor 中未入 shared 的几何/材质统一释放
      scene.traverse((obj) => {
        if (obj.geometry && !shared.has(obj.geometry)) obj.geometry.dispose()
        const mats = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : [])
        mats.forEach((m) => { if (!shared.has(m)) m.dispose() })
      })
      for (const s of shared) { if (s && s !== glowTex && typeof s.dispose === 'function') s.dispose() }
      renderer.dispose()
      try { renderer.forceContextLoss() } catch { /* ignore */ }
      canvas.remove()
    },
  }
}
