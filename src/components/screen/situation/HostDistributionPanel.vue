<template>
  <section class="sit-card" style="flex:1">
    <div class="sit-card-hd">
      <h3>主机分布</h3>
      <span class="sit-card-sub">按业务分组</span>
      <div class="sit-card-tools">
        <button class="sit-link" data-test="host-all-btn" @click="emit('drill', null)">全域</button>
      </div>
    </div>
    <div class="sit-card-bd">
      <!-- 汇总条 -->
      <div class="hd-stats">
        <div><small>业务主机</small><b>{{ denied || failed ? '--' : hs.total }}</b></div>
        <div><small>在线</small><b class="ok">{{ denied || failed ? '--' : hs.online }}</b></div>
        <div><small>离线</small><b :class="{ danger: hs.offline > 0 }">{{ denied || failed ? '--' : hs.offline }}</b></div>
        <div><small>指标缺失</small><b class="muted">{{ denied || failed ? '--' : hs.missing }}</b></div>
      </div>

      <!-- 全局比例分段条：正常(蓝) / 超阈值或警告(琥珀) / 离线或严重(红) / 指标未知(灰) -->
      <div v-if="!denied && !failed && hs.total" class="sit-bar-track" style="margin:7px 0 4px;height:7px" aria-label="主机状态占比">
        <span v-for="seg in segments" :key="seg.key" class="sit-bar-seg" :class="'sit-bar-seg-' + seg.tone" :style="{ flexGrow: seg.value }" :title="seg.label + ' ' + seg.value"></span>
      </div>

      <div v-if="denied" class="sit-empty">无 nodes:read 权限<small>当前账号不可查看主机与分组数据</small></div>
      <div v-else-if="failed" class="sit-empty">主机数据加载失败<small>未把请求失败当作 0 台主机</small></div>
      <div v-else-if="loading && !hs.total" class="sit-empty">正在加载主机分布…</div>
      <div v-else-if="!hs.groups.length" class="sit-empty">当前资源范围内无业务主机</div>

      <template v-else>
        <div class="sit-scroll hd-list">
          <div
            v-for="g in hs.groups"
            :key="g.id"
            :class="['sit-row', 'hd-row', { active: activeGroupId === g.id }]"
            :data-group="g.id"
            @click="emit('drill', g.id)"
          >
            <i class="sit-dot" :class="'sit-dot-' + dotTone(g.tone)"></i>
            <div class="hd-mid">
              <div class="hd-line1">
                <span class="hd-name" :title="g.name">{{ g.name }}</span>
                <span class="hd-frac" :class="{ warn: g.offline > 0 }">{{ g.online }}/{{ g.total }}</span>
              </div>
              <div class="sit-bar-track">
                <span v-if="g.total - g.offline - g.overLimit - (g.missing || 0) > 0" class="sit-bar-seg sit-bar-seg-ok" :style="{ flexGrow: Math.max(0, g.total - g.offline - g.overLimit - (g.missing || 0)) }"></span>
                <span v-if="g.overLimit > 0" class="sit-bar-seg sit-bar-seg-warn" :style="{ flexGrow: g.overLimit }"></span>
                <span v-if="g.offline > 0" class="sit-bar-seg sit-bar-seg-danger" :style="{ flexGrow: g.offline }"></span>
                <span v-if="g.missing > 0" class="sit-bar-seg sit-bar-seg-unknown" :style="{ flexGrow: g.missing }"></span>
              </div>
            </div>
            <div class="hd-right">
              <span v-if="g.offline" class="sit-chip sit-chip-danger">离线 {{ g.offline }}</span>
              <span v-else-if="g.overLimit" class="sit-chip sit-chip-warn">超限 {{ g.overLimit }}</span>
              <span v-else-if="g.missing" class="sit-chip sit-chip-unknown">缺失 {{ g.missing }}</span>
              <button class="sit-link hd-detail" title="查看分组详情" :data-test="'group-detail-' + g.id" @click.stop="emit('open-group', g.id)">详情</button>
            </div>
          </div>
        </div>

        <!-- 重点主机速览：离线 / 资源超阈值 / 指标缺失主机直达详情，填满卡片剩余空间 -->
        <div class="hd-focus" data-test="host-focus-list">
          <div class="hd-focus-hd">
            <span>{{ focusHosts.length ? '重点关注主机' : '主机健康状态' }}</span>
            <span v-if="abnormalHosts.length" class="hd-focus-cnt">共 {{ abnormalHosts.length }} 台</span>
          </div>
          <div v-if="abnormalHosts.length" class="sit-scroll hd-focus-list">
            <button
              v-for="h in focusHosts"
              :key="h.hostname"
              type="button"
              class="hd-focus-row"
              :data-host="h.hostname"
              @click="emit('select-host', h.hostname)"
            >
              <i class="sit-dot" :class="'sit-dot-' + (h.tone === 'danger' ? 'danger' : h.tone === 'unknown' ? 'unknown' : 'warn')"></i>
              <span class="hd-f-name" :title="h.label">{{ h.label }}</span>
              <span class="hd-f-reason" :class="'tone-' + h.tone">{{ h.reasonText }}</span>
            </button>
          </div>
          <div v-else class="hd-ok-note">当前无离线、超阈值或指标缺失的业务主机</div>
        </div>
      </template>
    </div>
  </section>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  hostSummary: { type: Object, required: true },
  activeGroupId: { type: String, default: null },
  loading: { type: Boolean, default: false },
  failed: { type: Boolean, default: false },
  denied: { type: Boolean, default: false },
})
const emit = defineEmits(['drill', 'open-group', 'select-host'])
const hs = computed(() => props.hostSummary)

function dotTone(tone) { return tone === 'ok' ? 'ok' : tone === 'warn' ? 'warn' : tone === 'danger' ? 'danger' : 'unknown' }

const segments = computed(() => {
  const g = hs.value
  const danger = g.offline
  const warn = g.overLimit
  const unknown = g.missing
  const ok = Math.max(0, g.total - danger - warn - unknown)
  const out = []
  if (ok > 0) out.push({ key: 'ok', tone: 'ok', value: ok, label: '正常' })
  if (warn > 0) out.push({ key: 'warn', tone: 'warn', value: warn, label: '超阈值' })
  if (danger > 0) out.push({ key: 'danger', tone: 'danger', value: danger, label: '离线' })
  if (unknown > 0) out.push({ key: 'unknown', tone: 'unknown', value: unknown, label: '指标缺失' })
  return out
})

/** 按严重度整理异常主机（离线 > 超阈值 > 指标缺失），附带一句可读的异常原因。 */
const abnormalHosts = computed(() => {
  const rank = { danger: 0, warn: 1, unknown: 2, ok: 3 }
  return (hs.value.hosts || [])
    .filter((h) => !h.online || h.overLimit || h.metricMissing || h.tone === 'danger' || h.tone === 'warn')
    .map((h) => {
      const reasonText = !h.online
        ? '离线'
        : h.overLimit
          ? `${h.overLabel || '指标'} ${Number(h.overValue || 0).toFixed(0)}%`
          : '指标缺失'
      return { ...h, reasonText }
    })
    .sort((a, b) => (rank[a.tone] ?? 4) - (rank[b.tone] ?? 4) || (b.overValue || 0) - (a.overValue || 0))
})
const focusHosts = computed(() => abnormalHosts.value.slice(0, 10))
</script>

<style scoped>
.hd-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; flex: none; }
.hd-stats > div { background: rgba(20, 50, 82, 0.4); border-radius: 5px; padding: 4px 6px; text-align: center; }
.hd-stats small { display: block; font-size: 10px; color: var(--sit-muted); }
.hd-stats b { display: block; margin-top: 2px; font: 600 16px var(--sit-font-num); color: #eaf4ff; }
.hd-stats b.ok { color: #8fd2ff; }
.hd-stats b.danger { color: #ff788a; }
.hd-stats b.muted { color: #b9cce0; }
.hd-list { flex: none; max-height: 58%; margin-top: 4px; }
@media (max-height: 860px) {
  .hd-list { max-height: 50%; }
  .hd-focus-list { flex: none; max-height: 68px; }
}
.hd-row { padding: 5px 5px; gap: 6px; }
.hd-mid { flex: 1; min-width: 0; }
.hd-line1 { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 3px; gap: 6px; }
.hd-name { font-size: 12px; color: #e3f0ff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hd-frac { font: 600 12px var(--sit-font-num); color: #b9d8f5; flex: none; }
.hd-frac.warn { color: #ff9aa7; }
.hd-right { display: flex; align-items: center; gap: 5px; flex: none; }
.hd-detail { font-size: 11px; opacity: 0.85; }

.hd-focus { flex: 1; min-height: 0; margin-top: 6px; padding-top: 6px; border-top: 1px solid rgba(74, 138, 196, 0.18); display: flex; flex-direction: column; }
.hd-focus-hd { flex: none; display: flex; align-items: center; justify-content: space-between; font-size: 11px; color: var(--sit-faint); margin-bottom: 4px; }
.hd-focus-cnt { color: #ffb36b; font-family: var(--sit-font-num); }
.hd-focus-list { flex: 1; min-height: 0; display: flex; flex-direction: column; justify-content: space-between; gap: 4px; }
.hd-focus-row { width: 100%; flex: none; min-height: 30px; max-height: 38px; display: flex; align-items: center; gap: 6px; background: rgba(20, 50, 82, 0.34); border: 1px solid rgba(74, 138, 196, 0.14); cursor: pointer; padding: 5px 8px; border-radius: 5px; color: var(--sit-text); text-align: left; }
.hd-focus-row:hover { background: rgba(62, 168, 255, 0.12); }
.hd-f-name { flex: 1; min-width: 0; font-size: 12px; color: #dcecfb; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hd-f-reason { flex: none; font-size: 11px; font-family: var(--sit-font-num); }
.hd-f-reason.tone-danger { color: #ff8796; }
.hd-f-reason.tone-warn { color: #ffc15e; }
.hd-f-reason.tone-unknown { color: #9fb8d0; }
.hd-ok-note { font-size: 11px; color: #6eeab7; padding: 6px 2px; }
</style>
