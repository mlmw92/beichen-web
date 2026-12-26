<template>
  <section class="sit-card" style="flex:1">
    <div class="sit-card-hd">
      <h3>资源压力排行</h3>
      <div class="sit-card-tools">
        <div class="sit-seg sit-seg-sm">
          <button v-for="t in tabs" :key="t.key" :class="{ on: metric === t.key }" :data-test="'rank-tab-' + t.key" @click="metric = t.key">{{ t.label }}</button>
        </div>
      </div>
    </div>
    <div class="sit-card-bd">
      <div v-if="denied" class="sit-empty">无 nodes:read 权限</div>
      <div v-else-if="failed" class="sit-empty">指标数据加载失败<small>排行不可用</small></div>
      <div v-else-if="!ranks.length" class="sit-empty">{{ loading ? '正在计算排行…' : '暂无该指标的在线主机采样值' }}</div>
      <div v-else class="sit-scroll sit-grow rr-list">
        <div
          v-for="(r, i) in ranks"
          :key="r.hostname"
          class="sit-row rr-row"
          @click="emit('select-host', r.hostname)"
        >
          <span class="rr-idx">{{ i + 1 }}</span>
          <div class="rr-mid">
            <div class="rr-line1">
              <span class="rr-name" :title="r.label">{{ r.label }}</span>
              <b :class="['rr-val', r.tone === 'danger' ? 'val-danger' : r.tone === 'warn' ? 'val-warn' : '']">{{ r.value.toFixed(1) }}%</b>
            </div>
            <div class="sit-bar-track">
              <span class="rr-bar" :class="'rr-' + r.tone" :style="{ width: Math.min(100, r.value) + '%' }"></span>
            </div>
          </div>
        </div>
      </div>
      <div class="rr-note">阈值 {{ warnAt }}%（与系统概览压力口径一致）· 点击主机查看详情</div>
    </div>
  </section>
</template>

<script setup>
import { ref, computed } from 'vue'
import { buildResourceRanks } from './situationModel'
import { PRESSURE_CONFIG } from '../../../composables/healthScore'

const props = defineProps({
  hostSummary: { type: Object, required: true },
  failed: { type: Boolean, default: false },
  denied: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
  limit: { type: Number, default: 5 }, // 展示条数，宽屏下传 8 以利用面板高度
})
const emit = defineEmits(['select-host'])

const tabs = [{ key: 'cpu', label: 'CPU' }, { key: 'mem', label: '内存' }, { key: 'disk', label: '磁盘' }]
const metric = ref('cpu')
const ranks = computed(() => buildResourceRanks(props.hostSummary, metric.value, props.limit))
const warnAt = computed(() => PRESSURE_CONFIG.find((p) => p.key === metric.value)?.warnAt || 70)
</script>

<style scoped>
.rr-list { margin: -2px -4px; padding: 0 4px; display: flex; flex-direction: column; justify-content: space-between; gap: 4px; }
.rr-row { padding: 6px; gap: 7px; flex: none; min-height: 38px; }
.rr-idx { width: 16px; font: 600 11px var(--sit-font-num); color: var(--sit-faint); text-align: center; flex: none; }
.rr-mid { flex: 1; min-width: 0; }
.rr-line1 { display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 3px; }
.rr-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #dcecfb; }
.rr-val { font: 600 12px var(--sit-font-num); color: #bfe0ff; }
.val-warn { color: #ffc15e; }
.val-danger { color: #ff7d8f; }
.rr-bar { height: 100%; border-radius: 3px; background: #2f95e8; display: block; }
.rr-warn { background: #d88a12; }
.rr-danger { background: #e34b61; }
.rr-note { flex: none; font-size: 10px; color: var(--sit-faint); margin-top: 4px; }
</style>
