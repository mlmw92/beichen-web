// 数字地球三维场景（Three.js）：离线陆地发光点阵 + Fresnel 大气光晕 + 经纬网 + 来源到入口的真实飞线。
// 所有飞线均来自 buildEarthModel 计算的真实来源点，纯内网无来源时不产生任何假飞线。
import * as THREE from 'three'
import { lonLatToVec3, boundedArcPoints, earthRotationForTarget, arcVisibilityFactor } from './sceneMath'
import { getLandCoordinates } from './landMask'
import { getGlowTexture, clearLayer, reconcileLabels, placeLabels } from './sceneCommon'

const R = 100

/**
 * 创建数字地球三维场景。
 * @param {object} opts { container, labelContainer, onSelectSource, onSelectDeploy, autoRotate }
 */
export function createEarthScene(opts) {
  const { container, labelContainer } = opts
  const callbacks = {
    onSelectSource: opts.onSelectSource || (() => {}),
    onSelectDeploy: opts.onSelectDeploy || (() => {}),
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
  const camera = new THREE.PerspectiveCamera(40, w / h, 1, 2000)

  /** 根据容器宽高比计算地球完整入画（给飞线弧顶与标签留出上下边距）的默认视距 */
  function computeFitDistance() {
    const halfV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    const halfH = halfV * (w / h || 1.5)
    const marginR = 118
    return Math.round(Math.max(320, marginR / (halfV * 0.72), marginR / (halfH * 0.64)))
  }
  let fitDist = computeFitDistance()
  let camDist = fitDist
  let targetCamDist = fitDist
  let userZoomed = false

  scene.add(new THREE.HemisphereLight(0xc2e2ff, 0x0a1f35, 1.5))
  const sun = new THREE.DirectionalLight(0xe6f4ff, 2.0)
  sun.position.set(160, 180, 220)
  scene.add(sun)

  const globe = new THREE.Group()
  scene.add(globe)

  const shared = new Set()
  const reg = (x) => { shared.add(x); return x }
  const glowTex = getGlowTexture()
  shared.add(glowTex)

  // 1. 深海球体（低反射深蓝底，让陆地光点与飞线更突出）
  const sphere = new THREE.Mesh(
    reg(new THREE.SphereGeometry(R, 72, 54)),
    reg(new THREE.MeshPhongMaterial({ color: 0x0a2745, emissive: 0x051629, specular: 0x1c5684, shininess: 20 })),
  )
  globe.add(sphere)

  // 2. Fresnel 大气外发光壳（边缘亮、中心透明）
  const atmosMat = reg(new THREE.ShaderMaterial({
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float rim = 1.0 - max(dot(normalize(vNormal), normalize(vViewDir)), 0.0);
        float a = pow(rim, 3.6) * 0.8;
        gl_FragColor = vec4(0.30, 0.74, 1.0, a);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }))
  const atmos = new THREE.Mesh(reg(new THREE.SphereGeometry(R * 1.09, 64, 48)), atmosMat)
  globe.add(atmos)

  // 3. 经纬网格（合并为单个 LineSegments，1 次 draw call）
  const gridVerts = []
  for (let lon = -180; lon < 180; lon += 20) {
    for (let lat = -90; lat < 90; lat += 4) {
      const a = lonLatToVec3(lon, lat, R + 0.25)
      const b = lonLatToVec3(lon, lat + 4, R + 0.25)
      gridVerts.push(...a, ...b)
    }
  }
  for (let lat = -60; lat <= 60; lat += 20) {
    for (let lon = -180; lon < 180; lon += 4) {
      const a = lonLatToVec3(lon, lat, R + 0.25)
      const b = lonLatToVec3(lon + 4, lat, R + 0.25)
      gridVerts.push(...a, ...b)
    }
  }
  const gridGeo = reg(new THREE.BufferGeometry())
  gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(gridVerts, 3))
  globe.add(new THREE.LineSegments(gridGeo, reg(new THREE.LineBasicMaterial({ color: 0x2d6c9e, transparent: true, opacity: 0.28 }))))

  // 4. 陆地发光点阵（离线位图解码，一次 draw call）
  const landCoords = getLandCoordinates()
  const landPos = new Float32Array(landCoords.length * 3)
  landCoords.forEach(([lon, lat], i) => {
    const [x, y, z] = lonLatToVec3(lon, lat, R + 0.5)
    landPos[i * 3] = x
    landPos[i * 3 + 1] = y
    landPos[i * 3 + 2] = z
  })
  const landGeo = reg(new THREE.BufferGeometry())
  landGeo.setAttribute('position', new THREE.BufferAttribute(landPos, 3))
  const landPoints = new THREE.Points(landGeo, reg(new THREE.PointsMaterial({
    color: 0x62c4ff,
    map: glowTex,
    size: 2.5,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })))
  globe.add(landPoints)

  // 动态层：飞线、标记、脉冲环
  const ARC_BASE_OPACITY = 0.86
  const arcLayer = new THREE.Group()
  const markLayer = new THREE.Group()
  globe.add(arcLayer, markLayer)

  let descs = []
  let labelCache = new Map()
  let pulses = [] // { mesh, offset }
  let arcCurves = [] // 每条弧的 Vector3 采样点数组
  let arcMeshes = [] // 与 arcCurves 一一对应：{ mesh, mat, srcDir }，用于按来源朝向控制弧线与流光显隐
  let flowPoints = null
  let flowPosArr = null
  let lastModel = null
  let signature = ''
  let inited = false

  // 初始朝向（默认面向东亚，检测到入口后对准入口）
  let homeRotY = earthRotationForTarget(112, 26).rotY
  let homeRotX = earthRotationForTarget(112, 26).rotX
  let targetRotY = homeRotY
  let targetRotX = homeRotX
  globe.rotation.set(targetRotX, targetRotY, 0)

  let autoRotate = opts.autoRotate !== false
  const reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  let dragging = false
  let drag = null
  let lastInteract = 0
  let disposed = false
  let rafId = 0
  let lastFrame = 0

  function pointOnSphereDir(lon, lat, radius) {
    const [x, y, z] = lonLatToVec3(lon, lat, radius)
    return new THREE.Vector3(x, y, z)
  }

  function rebuild(model) {
    clearLayer(arcLayer, shared)
    clearLayer(markLayer, shared)
    descs = []
    pulses = []
    arcCurves = []
    arcMeshes = []

    // 飞线弧：圆管保证线宽可见（WebGL Line 恒为 1px 过细）；压低最大抬升到 0.14R 避免弧顶像天线一样伸出地平线上方
    // 每条弧独立材质（不放进 shared，由 clearLayer 统一释放）：来源转到背半球时单独淡出，消除指向不可见落点的「悬空长棍」
    for (const arc of model.arcs) {
      const pts = boundedArcPoints(arc.from, arc.to, R + 1.2, 6, R * 0.14, 64).map(([x, y, z]) => new THREE.Vector3(x, y, z))
      arcCurves.push(pts)
      const curvePath = new THREE.CatmullRomCurve3(pts)
      const mat = new THREE.MeshBasicMaterial({ color: 0x45cbff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curvePath, 56, 0.62, 5, false), mat)
      arcLayer.add(tube)
      const [nx, ny, nz] = lonLatToVec3(arc.from.lon, arc.from.lat, 1)
      arcMeshes.push({ mesh: tube, mat, srcDir: new THREE.Vector3(nx, ny, nz).normalize() })
    }

    // 飞线流光粒子（统一放入一个 Points，每帧只更新坐标数组）
    if (arcCurves.length) {
      flowPosArr = new Float32Array(arcCurves.length * 2 * 3)
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(flowPosArr, 3))
      flowPoints = new THREE.Points(geo, new THREE.PointsMaterial({
        color: 0xdcf8ff,
        map: glowTex,
        size: 4.6,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }))
      arcLayer.add(flowPoints)
    } else {
      flowPoints = null
      flowPosArr = null
    }

    // 入口信标：优先 deployPoints，无则使用配置的服务器所在地坐标
    const deployList = model.targets.length
      ? model.targets
      : (model.deployCoord ? [{ name: model.deployName || '部署入口', lon: model.deployCoord[0], lat: model.deployCoord[1], requests: null, fallback: true }] : [])

    for (const [i, t] of deployList.entries()) {
      const pos = pointOnSphereDir(t.lon, t.lat, R + 0.8)
      const dot = new THREE.Mesh(new THREE.SphereGeometry(2.2, 16, 16), new THREE.MeshBasicMaterial({ color: 0xb8f8ff }))
      dot.position.copy(pos)
      markLayer.add(dot)

      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x59d7ff, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }))
      sp.scale.set(12, 12, 1)
      sp.position.copy(pos)
      markLayer.add(sp)

      const ringGeo = new THREE.RingGeometry(3.0, 3.8, 40)
      for (let k = 0; k < 2; k++) {
        const rm = new THREE.MeshBasicMaterial({ color: 0x6fe3ff, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
        const ring = new THREE.Mesh(ringGeo, rm)
        ring.position.copy(pos)
        ring.lookAt(pos.clone().multiplyScalar(2))
        markLayer.add(ring)
        pulses.push({ mesh: ring, offset: k * 0.5 + i * 0.21, maxScale: 3.0 })
      }

      descs.push({
        key: 'deploy:' + i,
        className: 'scene-tag scene-tag-deploy',
        title: `入口 · ${t.name}`,
        sub: t.requests ? '来源汇入' : (t.fallback ? '服务器所在地' : '部署节点'),
        lx: pos.x * 1.04, ly: pos.y * 1.04, lz: pos.z * 1.04, dy: -36, priority: -20,
        tooltip: `${t.name}：入口位置，点击查看详情`,
        onClick: () => callbacks.onSelectDeploy(t),
      })
    }

    // 来源点：全部画发光点，Top 8 大来源显示文字标签（碰撞时隐藏低优先级，避免遮挡）
    const maxReq = Math.max(1, model.maxRequests || 1)
    model.sources.forEach((s, idx) => {
      const ratio = Math.sqrt(Math.max(0, s.requests) / maxReq)
      const pos = pointOnSphereDir(s.lon, s.lat, R + 0.7)
      const size = 1.3 + ratio * 0.9
      const dot = new THREE.Mesh(new THREE.SphereGeometry(size, 12, 12), new THREE.MeshBasicMaterial({ color: 0x8be0ff }))
      dot.position.copy(pos)
      markLayer.add(dot)

      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x38a8ff, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }))
      const sc = 6 + ratio * 7
      sp.scale.set(sc, sc, 1)
      sp.position.copy(pos)
      markLayer.add(sp)

      if (idx < 8) {
        descs.push({
          key: 'src:' + s.id,
          className: 'scene-tag scene-tag-source',
          title: s.name,
          sub: `${Number(s.requests).toLocaleString('zh-CN')} 次`,
          lx: pos.x * 1.05, ly: pos.y * 1.05, lz: pos.z * 1.05, dy: 38, priority: idx,
          tooltip: `${s.name}：请求 ${s.requests} 次，点击查看详情`,
          onClick: () => callbacks.onSelectSource(s),
        })
      }
    })

    reconcileLabels(labelContainer, labelCache, descs)
  }

  function setData(model) {
    lastModel = model
    const sig = model.arcs.map((a) => `${a.key}:${a.value}`).join('|')
      + '#' + model.sources.map((s) => `${s.id}:${s.lon.toFixed(1)}:${s.lat.toFixed(1)}:${s.requests}`).join(',')
      + '#' + model.deployCoord?.join(',')
    const nextHome = model.deployCoord
      ? earthRotationForTarget(model.deployCoord[0], model.deployCoord[1])
      : earthRotationForTarget(112, 26)
    homeRotY = nextHome.rotY
    homeRotX = nextHome.rotX

    if (sig !== signature || !inited) {
      // 首次构建时直接定位到入口朝向；后续仅数据变化不强行扭转用户当前视角
      if (!inited) {
        targetRotY = homeRotY
        targetRotX = homeRotX
        globe.rotation.set(targetRotX, targetRotY, 0)
        inited = true
      }
      signature = sig
      rebuild(model)
    }
  }

  const tmpVec = new THREE.Vector3()
  const tmpN = new THREE.Vector3()
  const tmpV = new THREE.Vector3()

  function frame(now) {
    if (disposed) return
    rafId = requestAnimationFrame(frame)
    if (document.visibilityState !== 'visible') return
    if (now - lastFrame < 32) return
    lastFrame = now
    if (w <= 2 || h <= 2) return // 舞台被 v-show 隐藏时暂停渲染

    if (!dragging && autoRotate && !reducedMotion && now - lastInteract > 3500) {
      targetRotY -= 0.0016 // 地球自西向东自转
    }
    // 阻尼平滑逼近目标旋转角
    globe.rotation.y += (targetRotY - globe.rotation.y) * 0.14
    globe.rotation.x += (targetRotX - globe.rotation.x) * 0.14

    const sec = now / 1000
    for (const p of pulses) {
      const phase = (sec * 0.55 + p.offset) % 1
      const s = 1 + phase * (p.maxScale - 1)
      p.mesh.scale.set(s, s, 1)
      p.mesh.material.opacity = (1 - phase) * 0.85
    }

    // 更新飞线流光位置（沿预计算弧线采样点插值）
    if (flowPoints && flowPosArr) {
      for (let i = 0; i < arcCurves.length; i++) {
        const pts = arcCurves[i]
        const n = pts.length - 1
        const arcHidden = arcMeshes[i] ? arcMeshes[i].mat.opacity <= 0.03 : false
        for (let k = 0; k < 2; k++) {
          const t = (sec * 0.28 + k * 0.5 + i * 0.17) % 1
          const fi = t * n
          const i0 = Math.floor(fi)
          const i1 = Math.min(n, i0 + 1)
          const frac = fi - i0
          const a = pts[i0]
          const b = pts[i1]
          const idx = (i * 2 + k) * 3
          // 来源在背半球（弧线已隐藏）时把流光粒子收进球心，由不透明深海球体遮挡，不画悬空光点
          if (arcHidden) {
            flowPosArr[idx] = 0; flowPosArr[idx + 1] = 0; flowPosArr[idx + 2] = 0
            continue
          }
          flowPosArr[idx] = a.x + (b.x - a.x) * frac
          flowPosArr[idx + 1] = a.y + (b.y - a.y) * frac
          flowPosArr[idx + 2] = a.z + (b.z - a.z) * frac
        }
      }
      flowPoints.geometry.attributes.position.needsUpdate = true
    }

    camDist += (targetCamDist - camDist) * 0.14
    camera.position.set(0, camDist * 0.235, camDist * 0.972)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    globe.updateMatrixWorld()

    renderer.render(scene, camera)

    // 标签投影 + 地平线外剔除 + 锚点过近的省份预抽稀（防止长三角密集点互相碰撞后标签大量消失）
    const globeCenter = new THREE.Vector3().setFromMatrixPosition(globe.matrixWorld)
    const horizonCos = R / Math.max(R + 1, camera.position.distanceTo(globeCenter))
    // 按来源朝向更新每条飞线的不透明度（转到背面时自然消失，转回正面平滑淡入）
    tmpV.copy(camera.position).sub(globeCenter).normalize()
    for (const am of arcMeshes) {
      tmpN.copy(am.srcDir).applyQuaternion(globe.quaternion).normalize()
      const visFactor = arcVisibilityFactor(tmpN.dot(tmpV), horizonCos)
      am.mat.opacity = ARC_BASE_OPACITY * visFactor
      am.mesh.visible = visFactor > 0.02
    }
    const projected = []
    for (const d of descs) {
      tmpVec.set(d.lx, d.ly, d.lz).applyMatrix4(globe.matrixWorld)
      tmpN.copy(tmpVec).normalize() // 球心在世界原点，向量方向即外法线
      tmpV.copy(camera.position).sub(tmpVec).normalize()
      const facing = tmpN.dot(tmpV)
      tmpVec.project(camera)
      const isDeploy = d.priority < 0
      const sx = (tmpVec.x * 0.5 + 0.5) * w
      const sy = (-tmpVec.y * 0.5 + 0.5) * h
      const onScreen = facing > horizonCos - 0.01 && tmpVec.z < 1 && sx > -30 && sx < w + 30 && sy > -20 && sy < h + 20
      projected.push({ d, sx, sy, isDeploy, onScreen, z: tmpVec.z })
    }
    projected.sort((a, b) => (a.d.priority || 0) - (b.d.priority || 0))
    const keptAnchors = []
    const posMap = new Map()
    for (const p of projected) {
      let vis = p.onScreen
      // 非入口来源点若与已保留来源锚点几乎重合（如长三角 <30px 内相邻省份），只保留请求量更大的标签；光点仍照常绘制
      if (vis && !p.isDeploy && keptAnchors.some((k) => Math.abs(k.sx - p.sx) < 28 && Math.abs(k.sy - p.sy) < 16)) {
        vis = false
      }
      if (vis) keptAnchors.push(p)
      posMap.set(p.d.key, {
        sx: p.sx,
        sy: p.sy,
        z: p.z,
        priority: p.d.priority || 0,
        dx: p.d.dx || 0,
        dy: p.d.dy || 0,
        visible: vis,
      })
    }
    // 注意候选偏移量必须大于碰撞框宽/高（水平 >= boxW、垂直 >= boxH），否则水平偏移会被碰撞检测直接否决
    placeLabels(labelCache, posMap, w, h, {
      boxW: 76,
      boxH: 40,
      hideOnCollision: true,
      offsets: [[0, 0], [0, 44], [0, -44], [-86, 0], [86, 0], [-82, 44], [82, 44], [-82, -44], [82, -44], [0, 86], [0, -88], [-156, 0], [156, 0]],
    })
  }

  function onPointerDown(e) {
    if (e.button !== undefined && e.button !== 0) return
    dragging = true
    drag = { x: e.clientX, y: e.clientY, rotY: targetRotY, rotX: targetRotX }
    try { canvas.setPointerCapture(e.pointerId) } catch { /* ignore */ }
    canvas.style.cursor = 'grabbing'
  }

  function onPointerMove(e) {
    if (!drag) {
      canvas.style.cursor = 'grab'
      return
    }
    const dx = e.clientX - drag.x
    const dy = e.clientY - drag.y
    targetRotY = drag.rotY + dx * 0.006
    targetRotX = Math.max(-1.15, Math.min(1.15, drag.rotX + dy * 0.005))
    lastInteract = performance.now()
  }

  function onPointerUp(e) {
    if (!drag) return
    drag = null
    dragging = false
    canvas.style.cursor = 'grab'
    try { canvas.releasePointerCapture(e.pointerId) } catch { /* ignore */ }
    lastInteract = performance.now()
  }

  function onWheel(e) {
    e.preventDefault()
    userZoomed = true
    targetCamDist = Math.max(fitDist * 0.55, Math.min(fitDist * 1.8, targetCamDist + e.deltaY * 0.35))
    lastInteract = performance.now()
  }

  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('pointercancel', onPointerUp)
  canvas.addEventListener('wheel', onWheel, { passive: false })
  canvas.style.cursor = 'grab'

  function resize() {
    if (disposed) return
    w = Math.max(1, container.clientWidth)
    h = Math.max(1, container.clientHeight)
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    fitDist = computeFitDistance()
    if (!userZoomed) targetCamDist = fitDist
  }
  const ro = new ResizeObserver(resize)
  ro.observe(container)
  rafId = requestAnimationFrame(frame)

  return {
    mode: '3d',
    setData,
    setAutoRotate(flag) { autoRotate = Boolean(flag) },
    resetView() {
      targetRotY = homeRotY
      targetRotX = homeRotX
      fitDist = computeFitDistance()
      userZoomed = false
      targetCamDist = fitDist
      lastInteract = performance.now()
    },
    resize,
    dispose() {
      disposed = true
      cancelAnimationFrame(rafId)
      ro.disconnect()
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointercancel', onPointerUp)
      canvas.removeEventListener('wheel', onWheel)
      clearLayer(arcLayer, shared)
      clearLayer(markLayer, shared)
      for (const item of labelCache.values()) item.el.remove()
      labelCache.clear()
      scene.traverse((obj) => {
        if (obj.geometry && !shared.has(obj.geometry)) obj.geometry.dispose()
        const mats = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : [])
        mats.forEach((m) => { if (!shared.has(m)) m.dispose() })
      })
      for (const s of shared) { if (s && typeof s.dispose === 'function' && s !== glowTex) s.dispose() }
      renderer.dispose()
      try { renderer.forceContextLoss() } catch { /* ignore */ }
      canvas.remove()
      void lastModel
    },
  }
}
