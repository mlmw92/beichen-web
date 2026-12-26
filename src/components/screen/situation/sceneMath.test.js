import { describe, it, expect } from 'vitest'
import { boundedArcPoints, layoutRingPositions, layoutGridPositions, lonLatToVec3, greatCirclePoints, earthRotationForTarget, arcVisibilityFactor } from './sceneMath'

describe('sceneMath 三维几何辅助', () => {
  it('环形布局点在椭圆轨道上且环绕一圈不重叠', () => {
    const pts = layoutRingPositions(6, 200, 130)
    expect(pts).toHaveLength(6)
    pts.forEach(([x, z]) => {
      expect((x * x) / (200 * 200) + (z * z) / (130 * 130)).toBeCloseTo(1, 5)
    })
    const unique = new Set(pts.map(([x, z]) => `${x.toFixed(2)},${z.toFixed(2)}`))
    expect(unique.size).toBe(6)
  })

  it('方阵布局行列数合理且中心对称', () => {
    const { points, cols, rows, size } = layoutGridPositions(10, 40, 36)
    expect(points).toHaveLength(10)
    expect(cols * rows).toBeGreaterThanOrEqual(10)
    expect(cols).toBe(4) // ceil(sqrt(10))
    const xs = points.map((p) => p[0])
    expect(Math.min(...xs) + Math.max(...xs)).toBeCloseTo(0, 5)
    expect(size).toBeGreaterThan(0)
  })

  it('经纬度转球面坐标满足球面半径约束', () => {
    const [x, y, z] = lonLatToVec3(121.47, 31.23, 100)
    expect(Math.hypot(x, y, z)).toBeCloseTo(100, 6)
    expect(y).toBeGreaterThan(0) // 北纬为正 y
    const [xEq, yEq, zEq] = lonLatToVec3(0, 0, 100)
    expect(yEq).toBeCloseTo(0, 6)
    expect(zEq).toBeCloseTo(100, 6)
  })

  it('大圆弧线两端贴合球面、中间向外抬升', () => {
    const arc = greatCirclePoints({ lon: 113.26, lat: 23.13 }, { lon: 121.47, lat: 31.23 }, 100, 0.2, 32)
    expect(arc.length).toBeGreaterThan(30)
    expect(Math.hypot(...arc[0])).toBeCloseTo(100, 4)
    expect(Math.hypot(...arc[arc.length - 1])).toBeCloseTo(100, 4)
    const mid = Math.hypot(...arc[Math.floor(arc.length / 2)])
    expect(mid).toBeGreaterThan(105) // 中间明显高于半径 100
    expect(Math.hypot(...arc[Math.floor(arc.length / 2)])).toBeLessThan(115)
  })

  it('地球初始旋转角把目标经度对准 +Z 相机方向', () => {
    const { rotY, rotX } = earthRotationForTarget(121.47, 31.23)
    // 目标点旋转后的世界坐标：经度 lon + rotY(deg) 应接近 0
    expect(rotY * (180 / Math.PI) + 121.47).toBeCloseTo(0, 4)
    expect(rotX).toBeGreaterThan(0)
    expect(rotX).toBeLessThanOrEqual(0.8)
  })
})

describe('boundedArcPoints 限制抬升范围的球面弧线', () => {
  it('端点在球面上，中点抬升落在 [minLift, maxLift] 区间内', () => {
    // 短距离（广东->上海约 10°）应使用保底最小抬升，长距离（德国->上海约 80°）不应超过最大抬升
    const short = boundedArcPoints({ lon: 113.26, lat: 23.13 }, { lon: 121.47, lat: 31.23 }, 101, 14, 40, 64)
    const long = boundedArcPoints({ lon: 10.45, lat: 51.17 }, { lon: 121.47, lat: 31.23 }, 101, 14, 40, 64)
    expect(short).toHaveLength(65)
    const len = (p) => Math.hypot(p[0], p[1], p[2])
    expect(len(short[0])).toBeCloseTo(101, 4)
    expect(len(short[64])).toBeCloseTo(101, 4)
    expect(len(short[32])).toBeGreaterThanOrEqual(101 + 14 - 0.5)
    expect(len(short[32])).toBeLessThanOrEqual(101 + 14 + 0.5)
    expect(len(long[32])).toBeGreaterThanOrEqual(101 + 14)
    expect(len(long[32])).toBeLessThanOrEqual(101 + 40 + 0.5)
  })
})

describe('飞线远端淡入淡出系数 arcVisibilityFactor', () => {
  it('来源在背半球或地平线下时隐藏，靠近地平线平滑过渡，正对面完全显示', () => {
    const horizon = 0.86
    expect(arcVisibilityFactor(0.5, horizon)).toBe(0)
    expect(arcVisibilityFactor(horizon - 0.04, horizon)).toBe(0)
    expect(arcVisibilityFactor(horizon + 0.12, horizon)).toBe(1)
    expect(arcVisibilityFactor(horizon + 0.04, horizon)).toBeCloseTo(0.5, 5)
  })
})
