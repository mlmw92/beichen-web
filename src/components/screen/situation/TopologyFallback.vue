<template>
  <div class="sit-fallback-wrap">
    <svg class="sit-fallback-svg" viewBox="0 0 800 500" preserveAspectRatio="xMidYMid meet" @dblclick.self="emit('drill', null)">
      <defs>
        <radialGradient id="fb-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#2ea8ff" stop-opacity="0.35" />
          <stop offset="100%" stop-color="#2ea8ff" stop-opacity="0" />
        </radialGradient>
      </defs>

      <!-- 全域：中心信标 + 椭圆环分组（连线表示分组归属，非物理链路） -->
      <g v-if="!drillGroupId">
        <ellipse cx="400" cy="252" rx="300" ry="180" fill="none" stroke="rgba(74,138,196,0.25)" stroke-dasharray="5 6" />
        <ellipse cx="400" cy="252" rx="212" ry="124" fill="none" stroke="rgba(74,138,196,0.18)" />
        <line
          v-for="n in ringNodes"
          :key="'line-' + n.id"
          x1="400" y1="252" :x2="n.x" :y2="n.y"
          :stroke="strokeColor(n.tone)" stroke-opacity="0.55" stroke-width="1.4"
        />
        <circle cx="400" cy="252" r="88" fill="url(#fb-glow)" />
        <g class="sit-fallback-node" data-role="hub" @click="emit('drill', null)">
          <circle cx="400" cy="252" r="40" fill="#0e2c49" stroke="#58c6ff" stroke-width="2" />
          <text x="400" y="248" text-anchor="middle" fill="#e8f5ff" font-size="13" font-weight="600">全域节点</text>
          <text x="400" y="267" text-anchor="middle" fill="#9cc6e8" font-size="12">{{ online }}/{{ total }} 在线</text>
        </g>
        <g
          v-for="n in ringNodes"
          :key="n.id"
          class="sit-fallback-node"
          data-role="group"
          :data-id="n.id"
          @click="emit('drill', n.id)"
        >
          <rect class="fb-box" :x="n.x - 64" :y="n.y - 29" width="128" height="58" rx="8" :fill="fillColor(n.tone)" :stroke="strokeColor(n.tone)" stroke-width="1.6" />
          <text :x="n.x" :y="n.y - 5" text-anchor="middle" fill="#f0f7ff" font-size="14" font-weight="600">{{ n.name }}</text>
          <text :x="n.x" :y="n.y + 15" text-anchor="middle" fill="#a9cae6" font-size="12">在线 {{ n.online }}/{{ n.total }}{{ badgeText(n) }}</text>
          <title>{{ n.name }}：点击下钻查看分组主机</title>
        </g>
        <text v-if="!ringNodes.length" x="400" y="368" text-anchor="middle" fill="#8db0cf" font-size="13">{{ emptyHint }}</text>
      </g>

      <!-- 下钻：主机卡片方阵 -->
      <g v-else>
        <g
          v-for="c in gridCards"
          :key="c.hostname"
          class="sit-fallback-node"
          data-role="host"
          :data-id="c.hostname"
          @click="emit('select-host', c.hostname)"
        >
          <rect class="fb-box" :x="c.x - 62" :y="c.y - 27" width="124" height="54" rx="7" :fill="fillColor(c.tone)" :stroke="highlightHost === c.hostname ? '#ffe28a' : strokeColor(c.tone)" :stroke-width="highlightHost === c.hostname ? 3 : 1.5" />
          <text :x="c.x" :y="c.y - 5" text-anchor="middle" fill="#f0f7ff" font-size="12" font-weight="600">{{ shortLabel(c.label) }}</text>
          <text :x="c.x" :y="c.y + 14" text-anchor="middle" fill="#a9cae6" font-size="11">{{ hostSub(c) }}</text>
          <title>{{ c.label }}：点击查看主机详情</title>
        </g>
        <text v-if="!gridCards.length" x="400" y="270" text-anchor="middle" fill="#8db0cf" font-size="13">该分组暂无主机</text>
      </g>
    </svg>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { layoutRingPositions, layoutGridPositions } from './sceneMath'

// 纯 SVG 2D 降级拓扑：不依赖 WebGL，低性能终端或 2D 模式下同样可下钻与点击主机。
const props = defineProps({
  groups: { type: Array, default: () => [] },
  online: { type: Number, default: 0 },
  total: { type: Number, default: 0 },
  drillGroupId: { type: String, default: null },
  focusHost: { type: String, default: null },
  hosts: { type: Array, default: () => [] }, // 下钻主机列表（默认取分组内 hosts）
  emptyHint: { type: String, default: '暂无分组主机数据' },
})
const emit = defineEmits(['drill', 'select-host'])

const TONE_COLOR = {
  danger: { stroke: '#ff6b7e', fill: 'rgba(62,22,36,0.92)' },
  warn: { stroke: '#f0b248', fill: 'rgba(54,39,16,0.92)' },
  unknown: { stroke: '#8ba3bd', fill: 'rgba(26,42,60,0.92)' },
  ok: { stroke: '#4fb4ff', fill: 'rgba(14,42,70,0.92)' },
}
function strokeColor(t) { return (TONE_COLOR[t] || TONE_COLOR.ok).stroke }
function fillColor(t) { return (TONE_COLOR[t] || TONE_COLOR.ok).fill }
function badgeText(g) {
  if (g.offline) return ` · 离线${g.offline}`
  if (g.overLimit) return ` · 超限${g.overLimit}`
  return ''
}
function shortLabel(s) { return String(s || '').slice(0, 11) }
function hostSub(h) {
  if (!h.online) return '离线'
  return h.cpu != null ? `CPU ${Math.round(h.cpu)}%` : '指标缺失'
}

const ringNodes = computed(() => {
  const shown = (props.groups || []).slice(0, 14)
  const pos = layoutRingPositions(shown.length, 288, 172, Math.PI / 2)
  return shown.map((g, i) => ({
    id: g.id, name: String(g.name || g.id).slice(0, 8), tone: g.tone || 'ok',
    online: g.online, total: g.total, offline: g.offline, overLimit: g.overLimit,
    x: 400 + pos[i][0], y: 252 + pos[i][1] * 0.88,
  }))
})

const gridCards = computed(() => {
  const group = props.drillGroupId ? (props.groups || []).find((g) => g.id === props.drillGroupId) : null
  const hosts = (group?.hosts?.length ? group.hosts : props.hosts) || []
  const shown = hosts.slice(0, 40)
  const cols = Math.min(5, Math.max(1, Math.ceil(Math.sqrt(shown.length))))
  const sx = 142
  const sz = 72
  const { points } = layoutGridPositions(shown.length, sx, sz)
  return shown.map((h, i) => ({ ...h, x: 400 + points[i][0], y: 252 + points[i][1] * 1.35 }))
})
</script>

<style scoped>
.sit-fallback-wrap { position: absolute; inset: 0; }
</style>
