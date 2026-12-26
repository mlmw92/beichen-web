// 三维场景纯几何计算：与 Three.js 解耦，便于单元测试与复用。
const DEG = Math.PI / 180

/**
 * 椭圆环上均匀分布 count 个位置。
 * @returns {Array<[number, number]>} [[x, z], ...]
 */
export function layoutRingPositions(count, rx, rz, startAngle = Math.PI / 2) {
  const pts = []
  if (count <= 0) return pts
  for (let i = 0; i < count; i++) {
    const a = startAngle + (i * Math.PI * 2) / count
    pts.push([Math.cos(a) * rx, Math.sin(a) * rz])
  }
  return pts
}

/**
 * 方阵布局：以中心对称排布 count 个机柜位置。
 */
export function layoutGridPositions(count, spacingX = 40, spacingZ = 36) {
  const n = Math.max(0, count)
  const cols = n ? Math.ceil(Math.sqrt(n)) : 1
  const rows = n ? Math.ceil(n / cols) : 1
  const points = []
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / cols)
    const c = i % cols
    // 末行不足 cols 时居中
    const rowItems = r === rows - 1 ? (n - r * cols) : cols
    const offsetX = ((cols - rowItems) / 2)
    points.push([(c + offsetX - (cols - 1) / 2) * spacingX, (r - (rows - 1) / 2) * spacingZ])
  }
  const size = Math.max(cols * spacingX, rows * spacingZ)
  return { points, cols, rows, size }
}

/**
 * 经纬度（度）转球面三维坐标：lon=0 位于 +Z（面向相机初始方向），东经 +X 方向递增。
 */
export function lonLatToVec3(lon, lat, radius) {
  const phi = lat * DEG
  const theta = lon * DEG
  const cosPhi = Math.cos(phi)
  return [radius * cosPhi * Math.sin(theta), radius * Math.sin(phi), radius * cosPhi * Math.cos(theta)]
}

/**
 * 球面大圆弧线插值点：随中点抬高高度形成立体飞线弧。
 * @returns {Array<[number, number, number]>}
 */
export function greatCirclePoints(from, to, radius, liftScale = 0.18, segments = 64) {
  const a = lonLatToVec3(from.lon, from.lat, 1)
  const b = lonLatToVec3(to.lon, to.lat, 1)
  // 用归一化线性插值（nlerp）求单位球面方向，配合高度抬升足够平滑
  const dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))
  const angle = Math.acos(dot) // 角距离（弧度）
  const lift = radius * liftScale * Math.min(1.4, 0.35 + angle * 1.4)
  const out = []
  for (let i = 0; i <= segments; i++) {
    const t = i / segments
    let x = a[0] + (b[0] - a[0]) * t
    let y = a[1] + (b[1] - a[1]) * t
    let z = a[2] + (b[2] - a[2]) * t
    const len = Math.hypot(x, y, z) || 1
    const r = radius + Math.sin(Math.PI * t) * lift
    out.push([(x / len) * r, (y / len) * r, (z / len) * r])
  }
  return out
}

/**
 * 带最小/最大抬升约束的球面弧线：短距离来源保底抬升确保可见，长距离限制高度避免弧顶冲出视野像尖刺。
 * @param {{lon:number,lat:number}} from 起点经纬度
 * @param {{lon:number,lat:number}} to 终点经纬度
 * @param {number} radius 球面基准半径
 * @param {number} minLift 最小中点抬升
 * @param {number} maxLift 最大中点抬升
 * @param {number} segments 分段数
 * @returns {Array<[number, number, number]>}
 */
export function boundedArcPoints(from, to, radius, minLift = 14, maxLift = 40, segments = 64) {
  const a = lonLatToVec3(from.lon, from.lat, 1)
  const b = lonLatToVec3(to.lon, to.lat, 1)
  const dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))
  const angle = Math.acos(dot)
  const chord = 2 * radius * Math.sin(angle / 2)
  const lift = Math.max(minLift, Math.min(maxLift, chord * 0.38))
  const out = []
  for (let i = 0; i <= segments; i++) {
    const t = i / segments
    const x = a[0] + (b[0] - a[0]) * t
    const y = a[1] + (b[1] - a[1]) * t
    const z = a[2] + (b[2] - a[2]) * t
    const len = Math.hypot(x, y, z) || 1
    const r = radius + Math.sin(Math.PI * t) * lift
    out.push([(x / len) * r, (y / len) * r, (z / len) * r])
  }
  return out
}

/**
 * 计算让目标经纬度转向面向相机的地球初始旋转角（弧度）。
 */
export function earthRotationForTarget(lon, lat) {
  const rotY = -((lon || 0) * DEG)
  const clampedLat = Math.max(-75, Math.min(75, lat || 20))
  const rotX = clampedLat * DEG * 0.6
  return { rotY, rotX: Math.max(-0.7, Math.min(0.7, rotX)) }
}

/**
 * 计算飞线来源点相对当前视线的可见度系数（0~1）：
 * 位于背半球时完全隐藏，避免弧线/流光在半空悬空；接近地平线时平滑淡入淡出。
 * @param {number} facing 来源点外法线与指向相机方向的点积
 * @param {number} horizonCos 地平线余弦阈值（R / 相机到球心距离）
 * @returns {number} 0~1 不透明度系数
 */
export function arcVisibilityFactor(facing, horizonCos) {
  const t = (facing - (horizonCos - 0.04)) / 0.16
  return Math.max(0, Math.min(1, t))
}
