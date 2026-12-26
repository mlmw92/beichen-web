<template>
  <section class="sit-card" :style="{ flex: fill ? '1' : 'none' }" data-test="alert-panel">
    <div class="sit-card-hd" style="padding:0 10px;gap:6px">
      <h3>活跃告警</h3>
      <div class="sit-card-tools" style="gap:6px">
        <div class="sit-seg sit-seg-sm al-filter">
          <button :class="{ on: filter === 'all' }" data-test="alert-filter-all" @click="filter = 'all'">全部 {{ alerts.length }}</button>
          <button :class="{ on: filter === 'critical' }" @click="filter = 'critical'">紧急 {{ summary.critical }}</button>
          <button :class="{ on: filter === 'warning' }" @click="filter = 'warning'">警告 {{ summary.warning }}</button>
        </div>
        <button v-if="!denied" class="sit-link" style="font-size:11px" data-test="go-alerts" @click="emit('navigate', { path: '/alerts' })">告警中心</button>
      </div>
    </div>
    <div class="sit-card-bd">
      <div v-if="denied" class="sit-empty" data-test="alert-denied">无 alerts:read 权限<small>当前账号不可查看告警事件</small></div>
      <div v-else-if="failed" class="sit-empty" data-test="alert-failed">告警数据加载失败<small>无法确认当前是否存在未恢复告警（不显示为 0 告警）</small></div>
      <div v-else-if="loading && !alerts.length" class="sit-empty">正在加载告警事件…</div>
      <div v-else-if="!filtered.length" class="sit-empty" data-test="alert-empty">
        {{ alerts.length ? '当前筛选级别下无告警' : '当前无未恢复告警' }}
        <small v-if="!alerts.length">数据来自 /alerts?state=active 轮询（已过滤已认领项）</small>
      </div>

      <div v-else class="sit-scroll al-list" :class="{ 'al-list-fill': fill }">
        <div
          v-for="a in filtered"
          :key="a.id"
          class="sit-row al-row"
          :data-sev="a.severity"
          @click="emit('select', a)"
        >
          <span :class="['sit-chip', chipClass(a.severity)]">{{ a.severityLabel }}</span>
          <div class="al-mid">
            <div class="al-title" :title="a.title">{{ a.title }}</div>
            <div class="al-sub">{{ [a.node || a.instance || '未知对象', a.metric && a.metric !== a.title ? a.metric : ''].filter(Boolean).join(' · ') }}</div>
          </div>
          <span class="al-dur" :title="'触发后已持续：' + a.durationText">{{ a.durationMs != null ? a.durationText : '未知' }}</span>
        </div>
      </div>

      <!-- 分组维度分布：填充少告警时的留白，并提供一键下钻到对应分组的入口 -->
      <div v-if="!denied && !failed && groupDist.length" class="al-group-wrap" data-test="alert-group-dist">
        <div class="al-group-hd">告警涉及分组（点击下钻）</div>
        <div class="al-group-rows">
          <button
            v-for="g in groupDist"
            :key="g.name"
            type="button"
            class="al-group-row"
            :data-group-name="g.name"
            @click="emit('drill-group', g.name)"
          >
            <span class="al-group-name">{{ g.name }}</span>
            <span class="al-group-bar"><i :style="{ width: g.pct + '%' }"></i></span>
            <b>{{ g.count }}</b>
          </button>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { ref, computed } from 'vue'

const props = defineProps({
  alerts: { type: Array, default: () => [] },
  summary: { type: Object, default: () => ({ total: 0, critical: 0, warning: 0, info: 0 }) },
  loading: { type: Boolean, default: false },
  failed: { type: Boolean, default: false },
  denied: { type: Boolean, default: false },
  fill: { type: Boolean, default: false }, // duty 等单列告警布局下撑满整列
  // 告警节点所属分组映射（hostname -> group），未传时告警条目自带 group 优先
  groupOfNode: { type: Function, default: null },
})
const emit = defineEmits(['select', 'navigate', 'drill-group'])

const filter = ref('all')
const filtered = computed(() => {
  if (filter.value === 'all') return props.alerts
  return props.alerts.filter((a) => a.severity === filter.value)
})
function chipClass(sev) {
  return sev === 'critical' ? 'sit-chip-danger' : sev === 'warning' ? 'sit-chip-warn' : 'sit-chip-info'
}

/** 按节点所属分组统计未恢复告警数（紧急加权仅用于排序展示，计数保持真实条数）。 */
const groupDist = computed(() => {
  const map = new Map()
  for (const a of props.alerts) {
    let g = a.group || ''
    if (!g && props.groupOfNode) g = props.groupOfNode(a.node) || ''
    if (!g) g = a.node ? '未分组' : '实例级告警'
    map.set(g, (map.get(g) || 0) + 1)
  }
  const list = [...map.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 5)
  const max = list.length ? list[0].count : 1
  return list.map((x) => ({ ...x, pct: Math.max(10, Math.round((x.count / max) * 100)) }))
})
</script>

<style scoped>
.al-filter button { padding: 2px 6px !important; font-size: 10px !important; }
.al-list { flex: none; min-height: 44px; max-height: 310px; margin: -2px -4px; padding: 0 4px; }
.al-list.al-list-fill { flex: 1; max-height: none; }
.al-row { padding: 6px 7px; align-items: flex-start; }
.al-mid { flex: 1; min-width: 0; }
.al-title { font-size: 12px; color: #e8f3ff; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 1.35; }
.al-sub { font-size: 11px; color: var(--sit-muted); margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.al-dur { flex: none; font-size: 11px; color: #9cc3e4; font-family: var(--sit-font-num); white-space: nowrap; }

.al-group-wrap { flex: none; margin-top: 8px; padding-top: 8px; border-top: 1px solid rgba(74, 138, 196, 0.18); }
.al-group-hd { font-size: 11px; color: var(--sit-faint); margin-bottom: 4px; flex: none; }
.al-group-rows { display: flex; flex-direction: column; gap: 5px; }
.al-group-row { display: flex; align-items: center; gap: 8px; width: 100%; background: none; border: none; cursor: pointer; padding: 6px 8px; border-radius: 5px; color: var(--sit-text); text-align: left; background: rgba(20, 50, 82, 0.34); border: 1px solid rgba(74, 138, 196, 0.14); }
.al-group-row:hover { background: rgba(62, 168, 255, 0.12); }
.al-group-name { width: 68px; flex: none; font-size: 12px; color: #cfe6fa; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.al-group-bar { flex: 1; height: 6px; border-radius: 3px; background: rgba(74, 138, 196, 0.14); overflow: hidden; display: block; }
.al-group-bar i { display: block; height: 100%; border-radius: 3px; background: linear-gradient(90deg, #d88a12, #ff7d6e); }
.al-group-row b { width: 24px; text-align: right; font: 600 13px var(--sit-font-num); color: #ffca70; }
</style>
