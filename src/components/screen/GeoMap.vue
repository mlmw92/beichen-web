<template>
  <div class="glass geo-map">
    <div class="gm-head">
      <span class="gm-title">请求来源地理分布</span>
      <div class="gm-scope">
        <button :class="{ on: scope === 'cn' }" @click="change('cn')">中国</button>
        <button :class="{ on: scope === 'world' }" @click="change('world')">世界</button>
      </div>
    </div>
    <div class="gm-tip" v-if="!hasData">暂无 access log 数据，请在 agent.yaml 配置 nginx 实例 accessLog 路径</div>
    <div ref="mapChart" class="gm-chart" :class="{ dim: !hasData }"></div>
  </div>
</template>

<script setup>
import { ref, nextTick, watch, onMounted, onUnmounted } from 'vue'
import { initChart, mapGeoOption } from '../../charts/echarts'
import { registerMaps } from '../../charts/geoData'

const props = defineProps({
  scope: { type: String, default: 'cn' },
  data: { type: Object, default: () => null },
  // 所在舞台是否可见（v-show 隐藏时容器宽高为 0，不能 resize 或 setOption）
  active: { type: Boolean, default: true },
})
const emit = defineEmits(['update:scope'])

const mapChart = ref(null)
let chart = null

const hasData = ref(false)

// ip2region 对内网/保留地址返回 Reserved，视为无效地理点
function isValidPoint(p) {
  return p && p.name && p.name !== 'Reserved' && p.name !== '0'
}

// 后端 geo 响应 → mapGeoOption 数据：保留原始 name/countryEn/fromEn/toEn，由 geo 坐标表定位
function toGeo(d) {
  if (!d) return {}
  const scope = props.scope
  return {
    points: (d.points || []).filter(isValidPoint).map((p) => ({ name: p.name, countryEn: p.countryEn, requests: p.requests, bytes: p.bytes })),
    deployPoints: (d.deployPoints || []).map((p) => ({ name: p.name, countryEn: p.countryEn, requests: p.requests })),
    lines: (d.lines || []).map((l) => ({
      from: l.from,
      fromEn: l.fromEn,
      to: l.to,
      toEn: l.toEn,
      fromName: l.from,
      toName: l.to,
      value: l.value,
    })),
  }
}

function render() {
  if (!chart || !props.active) return
  const d = props.data
  const pts = (d?.points || []).filter(isValidPoint)
  hasData.value = !!(d && (pts.length || d.lines?.length || d.deployPoints?.length))
  chart.setOption(mapGeoOption(props.scope, toGeo(d)), true)
}

function change(s) {
  if (s === props.scope) return
  emit('update:scope', s)
}

let disposed = false

onMounted(async () => {
  // GeoJSON 通过动态 import 异步注册：必须等注册完成后再 initChart + setOption，
  // 否则首屏接口数据先于地图就绪返回时 setOption 找不到地图，后续数据不变就会一直空白。
  try {
    await registerMaps()
  } catch {
    // 地图文件加载失败仍继续尝试初始化，由 ECharts 自身兜底，不阻断其它面板
  }
  if (disposed || !mapChart.value) return
  // 尺寸自适应统一交给 initChart 内置的带「宽高 > 0」保护的 ResizeObserver，
  // 不再重复注册裸 chart.resize()，避免 v-show 隐藏时把画布 resize 成 0×0 触发 drawImage 异常
  chart = initChart(mapChart.value)
  render()
})
onUnmounted(() => {
  disposed = true
  chart && chart.dispose()
  chart = null
})

watch(() => props.data, render, { deep: false })
watch(() => props.scope, render)
// 重新可见时先恢复画布尺寸再补渲染
watch(() => props.active, (val) => {
  if (val && chart) nextTick(() => { chart.resize(); render() })
})
</script>

<style scoped>
.geo-map {
  display: flex;
  flex-direction: column;
  padding: 10px 12px 6px;
  min-height: 0;
  position: relative;
}
.gm-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
}
.gm-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--t1);
}
.gm-scope {
  display: flex;
  gap: 6px;
}
.gm-scope button {
  background: transparent;
  border: 1px solid var(--bd);
  color: var(--t2);
  font-size: 13px;
  padding: 3px 12px;
  border-radius: 12px;
  cursor: pointer;
  transition: all 0.15s;
}
.gm-scope button:hover {
  border-color: var(--accent);
  color: var(--accent);
}
.gm-scope button.on {
  background: var(--accent-dim);
  border-color: var(--accent);
  color: var(--accent);
}
.gm-chart {
  flex: 1;
  min-height: 0;
  width: 100%;
  transition: opacity 0.3s;
}
.gm-chart.dim {
  opacity: 0.35;
}
.gm-tip {
  position: absolute;
  top: 40px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 2;
  background: rgba(6, 11, 22, 0.85);
  border: 1px solid var(--bd);
  border-radius: 8px;
  padding: 6px 14px;
  font-size: 13px;
  color: var(--t2);
  white-space: nowrap;
}
</style>
