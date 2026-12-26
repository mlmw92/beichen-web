<template>
  <section class="sit-card sit-stage-card" data-test="topology-stage">
    <div class="sit-stage-viewport">
      <!-- 三维画布与标签层：切场景时通过外层 v-show 保持挂载以保留拖拽视角 -->
      <div v-show="!useFallback" ref="canvasBox" class="sit-stage-viewport"></div>
      <div v-show="!useFallback" ref="labelBox" class="sit-stage-labels"></div>

      <TopologyFallback
        v-if="useFallback"
        :groups="groups"
        :online="online"
        :total="total"
        :drill-group-id="drillGroupId"
        :focus-host="focusHost"
        :empty-hint="emptyHint"
        @drill="(id) => emit('drill', id)"
        @select-host="(hn) => emit('select-host', hn)"
      />

      <!-- 顶部悬浮控制层 -->
      <div class="sit-stage-overlay-top">
        <div class="sit-seg" role="tablist" aria-label="主场景切换">
          <button :class="{ on: scene === 'topo' }" role="tab" :aria-selected="scene === 'topo'" data-test="tab-topo" @click="emit('switch-scene', 'topo')">运维拓扑</button>
          <button :class="{ on: scene === 'earth' }" role="tab" :aria-selected="scene === 'earth'" data-test="tab-earth" @click="emit('switch-scene', 'earth')">数字地球</button>
        </div>

        <div class="sit-seg sit-seg-sm" style="align-items:center">
          <span v-if="drillGroupId" class="sit-stage-crumb" style="border:none;background:transparent;padding:0 6px">
            <a class="sit-link" data-test="back-root" @click="emit('drill', null)">全域</a>
            <span>/</span>
            <b>{{ drillGroupId }}</b>
          </span>
          <button v-if="drillGroupId" class="sit-btn-sm" data-test="drill-back" @click="emit('drill', null)">返回全域</button>
          <button v-if="!useFallback" :class="['sit-btn-sm', { on: autoRotate }]" title="静置时缓慢自转" @click="emit('update:autoRotate', !autoRotate)">自转</button>
          <button v-if="!useFallback" title="复位视角" @click="resetView">复位</button>
          <span class="sit-chip sit-chip-info" title="当前场景渲染方式">{{ useFallback ? '2D' : '3D' }}</span>
        </div>
      </div>

      <!-- 底部说明与图例 -->
      <div class="sit-stage-foot">
        <div class="sit-stage-legend">
          <span><i class="sit-dot sit-dot-ok" style="background:#2f95e8"></i>运行正常</span>
          <span><i class="sit-dot sit-dot-warn"></i>资源超阈值 / 警告</span>
          <span><i class="sit-dot sit-dot-danger"></i>离线 / 紧急告警</span>
          <span><i class="sit-dot sit-dot-unknown"></i>指标未知</span>
        </div>
        <div class="sit-stage-legend" style="font-weight:400">
          {{ drillGroupId ? `分组内主机 ${drillHosts.length} 台 · 点击机柜查看详情` : '按主机分组聚合 · 连线为分组归属关系，非物理网络拓扑' }}
          <span v-if="!useFallback">拖拽旋转 · 滚轮缩放 · 双击空白返回</span>
        </div>
      </div>

      <!-- 加载中或失败且无数据时的轻提示 -->
      <div v-if="showHint" class="sit-stage-banner-tip">{{ emptyHint }}</div>
    </div>
  </section>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import TopologyFallback from './TopologyFallback.vue'

const props = defineProps({
  scene: { type: String, default: 'topo' },
  groups: { type: Array, default: () => [] },
  online: { type: Number, default: 0 },
  total: { type: Number, default: 0 },
  drillGroupId: { type: String, default: null },
  focusHost: { type: String, default: null },
  autoRotate: { type: Boolean, default: true },
  force2D: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
  failed: { type: Boolean, default: false },
  denied: { type: Boolean, default: false },
})
const emit = defineEmits(['drill', 'select-host', 'switch-scene', 'update:autoRotate', 'render-mode'])

const canvasBox = ref(null)
const labelBox = ref(null)
const webglFailed = ref(false)
let inst = null
let disposed = false
let createSeq = 0

const useFallback = computed(() => props.force2D || webglFailed.value)
const drillHosts = computed(() => {
  if (!props.drillGroupId) return []
  const g = props.groups.find((x) => x.id === props.drillGroupId)
  return g ? g.hosts : []
})
const emptyHint = computed(() => {
  if (props.denied) return '当前账号无 nodes:read 权限，无法展示主机拓扑'
  if (props.failed) return '主机或指标数据加载失败，拓扑可能不完整'
  if (props.loading) return '正在加载主机与分组数据…'
  if (!props.total) return '当前资源范围内暂无业务主机'
  return ''
})
const showHint = computed(() => Boolean(props.denied || props.failed || (props.loading && !props.total) || (!props.total && !props.loading)))

async function initScene() {
  const seq = ++createSeq
  if (props.force2D || disposed) return
  try {
    // 动态导入 three 场景模块，实现三维库懒加载与独立分包
    const mod = await import('./TopologyScene.js')
    if (disposed || props.force2D || seq !== createSeq || !canvasBox.value) return
    inst = mod.createTopologyScene({
      container: canvasBox.value,
      labelContainer: labelBox.value,
      autoRotate: props.autoRotate,
      onSelectGroup: (id) => emit('drill', id),
      onSelectHost: (hn) => emit('select-host', hn),
      onSelectHub: () => emit('drill', null),
      onBackgroundDblClick: () => { if (props.drillGroupId) emit('drill', null) },
    })
    syncData(true)
    emit('render-mode', '3d')
  } catch (e) {
    // WebGL 不可用、上下文创建失败或显存异常：降级为 2D SVG 拓扑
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

function syncData(forceDrill = false) {
  if (!inst) return
  inst.setData({ groups: props.groups, online: props.online, total: props.total })
  inst.setAutoRotate(props.autoRotate)
  if (props.drillGroupId) {
    inst.setDrillGroup(props.drillGroupId, drillHosts.value, { focusHost: props.focusHost })
  } else if (forceDrill) {
    inst.setDrillGroup(null)
  }
}

function resetView() {
  if (inst) inst.resetView()
}

watch(useFallback, async (fallback) => {
  if (fallback) destroyScene()
  else {
    webglFailed.value = false
    await nextTick()
    initScene()
  }
})

watch(() => [props.groups, props.online, props.total], () => {
  // 仅刷新数据：下钻态由 TopologyScene.setData 内部增量更新机柜，不重置用户拖拽的视角
  if (inst) inst.setData({ groups: props.groups, online: props.online, total: props.total })
})

let lastDrillKey = ''
watch(() => [props.drillGroupId, props.focusHost, drillHosts.value.length], () => {
  if (!inst) return
  const key = `${props.drillGroupId || ''}|${props.focusHost || ''}`
  if (props.drillGroupId) {
    if (key !== lastDrillKey) inst.setDrillGroup(props.drillGroupId, drillHosts.value, { focusHost: props.focusHost })
    else if (props.focusHost) inst.focusHost(props.focusHost)
  } else if (lastDrillKey !== '') {
    inst.setDrillGroup(null)
  }
  lastDrillKey = key
})

watch(() => props.autoRotate, (v) => { if (inst) inst.setAutoRotate(v) })

onMounted(initScene)
onBeforeUnmount(() => {
  disposed = true
  destroyScene()
})
</script>
