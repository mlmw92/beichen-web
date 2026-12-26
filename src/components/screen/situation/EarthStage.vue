<template>
  <section class="sit-card sit-stage-card" data-test="earth-stage">
    <div class="sit-stage-viewport">
      <div v-show="!useFallback" ref="canvasBox" class="sit-stage-viewport"></div>
      <div v-show="!useFallback" ref="labelBox" class="sit-stage-labels"></div>

      <!-- 2D 降级：复用现有 GeoMap（ECharts 中国/世界地图 + 来源飞线），不依赖 WebGL -->
      <div v-if="useFallback" class="sit-geomap-wrap">
        <GeoMap
          class="sit-geomap"
          :scope="effectiveScope"
          :data="effectiveGeoData"
          :active="scene === 'earth'"
          @update:scope="(s) => { localScope = s }"
        />
      </div>

      <div class="sit-stage-overlay-top">
        <div class="sit-seg" role="tablist" aria-label="主场景切换">
          <button :class="{ on: scene === 'topo' }" role="tab" :aria-selected="scene === 'topo'" data-test="tab-topo" @click="emit('switch-scene', 'topo')">运维拓扑</button>
          <button :class="{ on: scene === 'earth' }" role="tab" :aria-selected="scene === 'earth'" data-test="tab-earth" @click="emit('switch-scene', 'earth')">数字地球</button>
        </div>

        <div class="sit-seg sit-seg-sm" style="align-items:center">
          <button v-if="!useFallback" :class="['sit-btn-sm', { on: autoRotate }]" title="静置时地球缓慢自转" @click="emit('update:autoRotate', !autoRotate)">自转</button>
          <button v-if="!useFallback" title="对准入口所在地" @click="resetView">复位</button>
          <span class="sit-chip sit-chip-info">{{ useFallback ? '2D 地图' : '3D' }}</span>
        </div>
      </div>

      <div v-if="statusTip" class="sit-stage-banner-tip" style="pointer-events:auto">
        {{ statusTip }}
        <button v-if="geoFailed && !denied" class="sit-link" style="margin-left:6px" data-test="geo-retry" @click="emit('retry')">重新加载</button>
      </div>

      <div class="sit-stage-foot">
        <div class="sit-stage-legend">
          <span><i class="sit-dot" style="background:#58d6ff"></i>部署入口</span>
          <span><i class="sit-dot" style="background:#4fb4ff"></i>请求来源（大小反映请求量）</span>
          <span v-if="model.arcs.length">飞线 {{ model.arcs.length }} 条 · 来自真实访问地理</span>
        </div>
        <div class="sit-stage-legend">入口：{{ model.deployName || '自动探测' }}<span v-if="!useFallback">拖拽旋转 · 滚轮缩放</span></div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import GeoMap from '../GeoMap.vue'

const props = defineProps({
  scene: { type: String, default: 'earth' },
  model: { type: Object, required: true }, // buildEarthModel 产出的模型
  rawCn: { type: Object, default: null },
  rawWorld: { type: Object, default: null },
  autoRotate: { type: Boolean, default: true },
  force2D: { type: Boolean, default: false },
  denied: { type: Boolean, default: false }, // 无 middleware:read 权限
  geoFailed: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
})
const emit = defineEmits(['select-source', 'select-deploy', 'switch-scene', 'update:autoRotate', 'retry', 'render-mode'])

const canvasBox = ref(null)
const labelBox = ref(null)
const webglFailed = ref(false)
const localScope = ref('cn')
let inst = null
let disposed = false
let createSeq = 0

const useFallback = computed(() => props.force2D || webglFailed.value)

// 2D 地图数据：优先取当前 scope 原始响应；缺某 scope 时回退另一份并同步 scope，保证坐标解析一致
const effectiveScope = computed(() => {
  if (localScope.value === 'cn') return props.rawCn ? 'cn' : (props.rawWorld ? 'world' : 'cn')
  return props.rawWorld ? 'world' : (props.rawCn ? 'cn' : 'world')
})
const effectiveGeoData = computed(() => (effectiveScope.value === 'cn' ? (props.rawCn || props.rawWorld) : (props.rawWorld || props.rawCn)))

const statusTip = computed(() => {
  if (props.denied) return '无 middleware:read 权限，无法获取 Nginx 访问来源与飞线数据'
  if (props.geoFailed) return '访问地理数据加载失败，当前不展示来源飞线'
  if (!props.model.hasAccessGeo) {
    return `暂未解析到公网来源地域（内网访问或未配置 accessLog）${props.model.deployCoord ? ' · 已标注部署位置' : ''} · 不生成模拟飞线`
  }
  return ''
})

async function initScene() {
  const seq = ++createSeq
  if (props.force2D || disposed) return
  try {
    const mod = await import('./EarthScene.js')
    if (disposed || props.force2D || seq !== createSeq || !canvasBox.value) return
    inst = mod.createEarthScene({
      container: canvasBox.value,
      labelContainer: labelBox.value,
      autoRotate: props.autoRotate,
      onSelectSource: (s) => emit('select-source', s),
      onSelectDeploy: (t) => emit('select-deploy', t),
    })
    inst.setData(props.model)
    emit('render-mode', '3d')
  } catch (e) {
    webglFailed.value = true
    inst = null
    emit('render-mode', '2d-fallback')
  }
}

function destroyScene() {
  createSeq++
  if (inst) {
    try { inst.dispose() } catch { /* ignore */ }
    inst = null
  }
  if (canvasBox.value) canvasBox.value.innerHTML = ''
}

watch(useFallback, async (fallback) => {
  if (fallback) destroyScene()
  else {
    webglFailed.value = false
    await nextTick()
    initScene()
  }
})

watch(() => props.model, (m) => { if (inst && m) inst.setData(m) })
watch(() => props.autoRotate, (v) => { if (inst) inst.setAutoRotate(v) })

function resetView() { if (inst) inst.resetView() }

onMounted(initScene)
onBeforeUnmount(() => {
  disposed = true
  destroyScene()
})
</script>

<style scoped>
.sit-geomap-wrap { position: absolute; inset: 0; display: flex; flex-direction: column; padding-top: 44px; }
.sit-geomap-wrap :deep(.geo-map) { flex: 1; background: transparent; border: none; box-shadow: none; padding: 4px 14px 40px; }
.sit-geomap-wrap :deep(.gm-head) { justify-content: flex-end; margin-bottom: 0; }
.sit-geomap-wrap :deep(.gm-title) { display: none; } /* 标题由舞台顶部统一承载，保留中国/世界切换按钮 */
.sit-geomap-wrap :deep(.gm-scope button) { font-size: 11px; padding: 2px 10px; color: #9cc3e4; border-color: rgba(74,138,196,0.3); }
.sit-geomap-wrap :deep(.gm-tip) { color: #8db0cf; font-size: 12px; }
</style>
