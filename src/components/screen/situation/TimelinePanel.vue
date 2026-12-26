<template>
  <section class="sit-card" style="flex:1" data-test="timeline-panel">
    <div class="sit-card-hd">
      <h3>告警触发时间线</h3>
      <span class="sit-card-sub">按触发时间倒序</span>
    </div>
    <div class="sit-card-bd">
      <div v-if="denied" class="sit-empty">无 alerts:read 权限</div>
      <div v-else-if="failed" class="sit-empty">告警数据加载失败</div>
      <div v-else-if="!items.length" class="sit-empty">近期无告警触发记录<small>时间线仅记录真实触发的未恢复事件</small></div>
      <div v-else class="sit-scroll sit-grow tl-list">
        <div v-for="it in items" :key="it.id" class="sit-row tl-row" @click="emit('select-id', it.id)">
          <span class="tl-time">{{ it.timeText }}</span>
          <i class="sit-dot" :class="'sit-dot-' + (it.severity === 'critical' ? 'danger' : it.severity === 'warning' ? 'warn' : 'ok')"></i>
          <div class="tl-mid">
            <div class="tl-title">{{ it.title }}</div>
            <div class="tl-sub">{{ it.node }}</div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
defineProps({
  items: { type: Array, default: () => [] },
  failed: { type: Boolean, default: false },
  denied: { type: Boolean, default: false },
})
const emit = defineEmits(['select-id'])
</script>

<style scoped>
.tl-list { margin: -2px -4px; padding: 0 4px; position: relative; }
.tl-row { padding: 6px 6px; gap: 7px; align-items: flex-start; }
.tl-time { font: 600 12px var(--sit-font-num); color: #8ec8f8; flex: none; padding-top: 1px; }
.tl-mid { flex: 1; min-width: 0; }
.tl-title { font-size: 12px; color: #e3f1ff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tl-sub { font-size: 10px; color: var(--sit-faint); margin-top: 2px; }
</style>
