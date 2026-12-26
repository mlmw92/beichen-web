<template>
  <section class="sit-card sit-trend-card" data-test="trend-panel">
    <div class="sit-card-hd">
      <h3>网络吞吐</h3>
      <span class="sit-card-sub">{{ scopeNote }}</span>
      <div class="sit-card-tools">
        <span v-if="state === 'partial'" class="sit-chip sit-chip-warn" title="部分主机的时序查询失败">部分主机未采到</span>
        <button v-if="hasPoints" class="sit-btn sit-btn-sm" data-test="trend-table-btn" @click="tableOpen = true">数据表</button>
      </div>
    </div>
    <div class="sit-card-bd">
      <div ref="chartEl" class="trend-chart" :class="{ dim: !showChart }"></div>
      <div v-if="!showChart" class="trend-empty" data-test="trend-state-tip">
        <span>{{ stateText }}</span>
        <button v-if="state === 'failed' || state === 'partial' || state === 'idle'" class="sit-link" data-test="trend-retry" @click="emit('retry')">重新加载</button>
      </div>
    </div>

    <!-- 数据表视图：与折线图同源数据，满足无障碍读数与精确核对 -->
    <el-dialog v-model="tableOpen" class="sit-dialog" title="近 1 小时网络吞吐采样表（汇总 B/s）" width="min(680px, 94vw)" append-to-body>
      <div class="sit-table-wrap">
        <table class="sit-table">
          <thead><tr><th>时间</th><th>入站吞吐</th><th>出站吞吐</th></tr></thead>
          <tbody>
            <tr v-for="row in tableRows" :key="row.ts">
              <td>{{ row.time }}</td>
              <td>{{ row.inText }}</td>
              <td>{{ row.outText }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </el-dialog>
  </section>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { initChart, rateShort, rateFull } from '../../../charts/echarts'
import { echarts } from '../../../charts/echarts'

// 颜色通过 dataviz 色板校验（暗色面 #0b1d33 上亮度带/CVD/对比度全过）：
// 入站 = #139fe6 实线，出站 = #d88a12 虚线（颜色之外再用线型区分，色盲友好）
const COLOR_IN = '#139fe6'
const COLOR_OUT = '#d88a12'

const props = defineProps({
  trendIn: { type: Array, default: () => [] }, // [[tsMs, bytesPerSec], ...]
  trendOut: { type: Array, default: () => [] },
  state: { type: String, default: 'idle' },
  sampleCount: { type: Number, default: 0 },
  onlineTotal: { type: Number, default: 0 },
  active: { type: Boolean, default: true }, // 面板是否可见（focus 布局隐藏时避免无效重绘）
})
const emit = defineEmits(['retry'])

const chartEl = ref(null)
const tableOpen = ref(false)
let chart = null
let renderTimer = null

const hasPoints = computed(() => props.trendIn.length > 0 || props.trendOut.length > 0)
const showChart = computed(() => hasPoints.value && ['ok', 'partial'].includes(props.state))
const scopeNote = computed(() => {
  if (props.state === 'denied' || props.state === 'no-hosts') return '近 1 小时 · 2 分钟步长'
  return `前 ${props.sampleCount} 台在线主机汇总（共 ${props.onlineTotal} 台在线）· 近 1 小时`
})
const stateText = computed(() => {
  switch (props.state) {
    case 'loading': return '正在查询近 1 小时网络吞吐时序…'
    case 'failed': return '网络吞吐时序查询失败（未按 0 展示）'
    case 'empty': return '时序接口返回成功，但近 1 小时无采样点（指标未上报或时间范围内无数据）'
    case 'no-hosts': return '当前无在线业务主机，无吞吐可统计'
    case 'denied': return '无 nodes:read 权限，无法查询网络吞吐时序'
    default: return '网络吞吐数据准备中…'
  }
})

const tableRows = computed(() => {
  const inMap = new Map(props.trendIn.map(([t, v]) => [t, v]))
  const outMap = new Map(props.trendOut.map(([t, v]) => [t, v]))
  const ts = [...new Set([...inMap.keys(), ...outMap.keys()])].sort((a, b) => b - a)
  return ts.map((t) => {
    const d = new Date(t)
    const p = (n) => String(n).padStart(2, '0')
    const iv = inMap.get(t)
    const ov = outMap.get(t)
    return {
      ts: t,
      time: `${p(d.getHours())}:${p(d.getMinutes())}`,
      inText: iv != null ? rateFull(iv) : '--',
      outText: ov != null ? rateFull(ov) : '--',
    }
  })
})

function buildOption() {
  return {
    animation: false,
    backgroundColor: 'transparent',
    grid: { left: 62, right: 16, top: 30, bottom: 24 },
    legend: {
      top: 2, left: 4, itemWidth: 16, itemHeight: 8,
      textStyle: { color: '#a9cbe8', fontSize: 11 },
      data: [{ name: '入站' }, { name: '出站' }],
    },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'cross', label: { backgroundColor: '#173b5e', color: '#e5f3ff' } },
      backgroundColor: 'rgba(10, 28, 48, 0.94)',
      borderColor: 'rgba(96, 182, 245, 0.4)',
      textStyle: { color: '#e8f4ff', fontSize: 12 },
      valueFormatter: (v) => (v == null ? '--' : rateFull(v)),
    },
    xAxis: {
      type: 'time',
      axisLine: { lineStyle: { color: 'rgba(110, 160, 205, 0.35)' } },
      axisLabel: {
        color: '#8fb2d3',
        fontSize: 10,
        hideOverlap: true,
        formatter: (val) => {
          const d = new Date(val)
          const p = (n) => String(n).padStart(2, '0')
          return `${p(d.getHours())}:${p(d.getMinutes())}`
        },
      },
      splitLine: { show: false },
    },
    yAxis: {
      type: 'value',
      min: 0,
      axisLabel: { color: '#8fb2d3', fontSize: 10, formatter: (v) => rateShort(v) },
      splitLine: { lineStyle: { color: 'rgba(90, 145, 200, 0.12)' } },
    },
    series: [
      {
        name: '入站',
        type: 'line',
        showSymbol: false,
        symbolSize: 5,
        lineStyle: { width: 2, color: COLOR_IN, type: 'solid' },
        itemStyle: { color: COLOR_IN },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(19, 159, 230, 0.28)' },
            { offset: 1, color: 'rgba(19, 159, 230, 0.02)' },
          ]),
        },
        emphasis: { focus: 'series' },
        data: props.trendIn,
      },
      {
        name: '出站',
        type: 'line',
        showSymbol: false,
        symbolSize: 5,
        lineStyle: { width: 2, color: COLOR_OUT, type: 'dashed' },
        itemStyle: { color: COLOR_OUT },
        emphasis: { focus: 'series' },
        data: props.trendOut,
      },
    ],
  }
}

function renderChart() {
  if (!chart || !props.active || !chartEl.value) return
  if (chartEl.value.clientWidth > 0 && chartEl.value.clientHeight > 0) chart.resize()
  if (showChart.value) chart.setOption(buildOption(), true)
  else chart.clear()
}

onMounted(() => {
  chart = initChart(chartEl.value)
  renderChart()
})

watch(
  () => [props.trendIn, props.trendOut, props.state, props.active],
  () => {
    if (renderTimer) clearTimeout(renderTimer)
    // 合并同一轮刷新中的多次赋值
    renderTimer = setTimeout(() => {
      renderTimer = null
      renderChart()
    }, 40)
  },
)

onBeforeUnmount(() => {
  if (renderTimer) clearTimeout(renderTimer)
  if (chart) {
    chart.dispose()
    chart = null
  }
})
</script>

<style scoped>
.sit-trend-card { flex: none; height: 178px; }
.trend-chart { flex: 1; min-height: 0; width: 100%; position: relative; }
.trend-chart.dim { opacity: 0.12; }
.trend-empty { position: absolute; inset: 36px 12px 10px; display: flex; align-items: center; justify-content: center; gap: 10px; font-size: 12px; color: var(--sit-muted); text-align: center; }
</style>
