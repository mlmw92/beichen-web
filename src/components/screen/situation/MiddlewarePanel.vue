<template>
  <section class="sit-card" style="flex:none">
    <div class="sit-card-hd">
      <h3>中间件实例</h3>
      <span class="sit-card-sub">{{ denied ? '无权限' : mwOverviewFailed ? '加载失败' : '在线 ' + ms.online + '/' + ms.total }}</span>
      <div class="sit-card-tools">
        <button v-if="!denied" class="sit-link" @click="emit('navigate', { path: '/middleware' })">全部</button>
      </div>
    </div>
    <div class="sit-card-bd">
      <div v-if="denied" class="sit-empty" data-test="mw-denied">无 middleware:read 权限<small>无法获取中间件实例状态</small></div>
      <div v-else-if="loading && !ms.items.length" class="sit-empty">正在加载中间件实例…</div>
      <div v-else-if="mwOverviewFailed && !ms.items.length" class="sit-empty">中间件数据加载失败<small>请稍后重试</small></div>
      <div v-else-if="!ms.items.length" class="sit-empty">当前资源范围内未发现已部署中间件实例</div>

      <template v-else>
        <div class="mw-grid mw-grid-wrap">
          <button
            v-for="item in ms.items"
            :key="item.key"
            :class="['mw-tile', { 'has-offline': item.offline > 0, 'has-failed': item.failed }]"
            :data-mw="item.key"
            :title="tileTip(item)"
            @click="openType(item)"
          >
            <img class="mw-icon" :src="item.icon" :alt="item.label" />
            <span class="mw-label">{{ item.label }}</span>
            <span v-if="item.failed" class="mw-frac text-warn">加载不全</span>
            <span v-else class="mw-frac" :class="{ 'text-danger': item.offline > 0 }">
              {{ item.offline > 0 ? item.offline + ' 异常 · ' : '' }}{{ item.online }}/{{ item.total }}
            </span>
          </button>
        </div>
        <!-- 实例整体在线率：填充宫格下方空隙并给出整体可用性概览 -->
        <div v-if="ms.total" class="mw-rate" data-test="mw-online-rate">
          <div class="mw-rate-hd">
            <span>实例整体在线率</span>
            <b :class="{ danger: ms.offline > 0 }">{{ msRateText }}<small>（离线 {{ ms.offline }} / 共 {{ ms.total }}）</small></b>
          </div>
          <div class="sit-bar-track" style="height:6px">
            <span class="sit-bar-seg" :class="ms.offline > 0 ? 'sit-bar-seg-warn' : 'sit-bar-seg-ok'" :style="{ flexGrow: ms.online }"></span>
            <span v-if="ms.offline > 0" class="sit-bar-seg sit-bar-seg-danger" :style="{ flexGrow: ms.offline }"></span>
          </div>
          <div v-if="offlineTypesText" class="mw-offline-types">异常类型：{{ offlineTypesText }}</div>
        </div>
      </template>
      <div v-if="ms.failedCount > 0 && !denied" class="mw-foot-note">{{ ms.failedCount }} 类中间件实例列表加载不完整，异常数可能偏低</div>
    </div>

    <!-- 某类中间件的实例列表弹窗 -->
    <el-dialog
      v-model="listOpen"
      class="sit-dialog"
      :title="activeType ? `${activeType.label} 实例列表（${activeType.online}/${activeType.total} 在线）` : '实例列表'"
      width="min(720px, 94vw)"
      append-to-body
    >
      <div v-if="activeType && activeType.list.length" class="sit-table-wrap">
        <table class="sit-table">
          <thead>
            <tr><th>状态</th><th>名称 / 实例</th><th>所属节点</th><th>地址 / 角色</th><th>版本</th></tr>
          </thead>
          <tbody>
            <tr v-for="(inst, i) in activeType.list" :key="i" class="clickable" @click="openInstance(inst)">
              <td><span :class="['sit-chip', inst.up ? 'sit-chip-ok' : 'sit-chip-danger']">{{ inst.up ? '在线' : '离线' }}</span></td>
              <td>{{ inst.name || inst.instance || inst.container || '-' }}</td>
              <td>{{ inst.node || inst.hostname || '-' }}</td>
              <td>{{ [inst.ip, inst.role].filter(Boolean).join(' · ') || '-' }}</td>
              <td>{{ inst.version || '-' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="sit-empty" style="min-height:140px">
        {{ activeType?.failed ? '该类型实例接口返回异常或数量不一致' : '未获取到该类型的实例列表' }}
      </div>
      <template #footer>
        <button class="sit-btn" @click="emit('navigate', { path: '/middleware', query: { tab: activeType?.tab || activeType?.key } })">前往中间件监控</button>
      </template>
    </el-dialog>

    <InstanceDetailDialog
      v-model:visible="instOpen"
      class="sit-dialog"
      :instance="activeInstance"
    />
  </section>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import InstanceDetailDialog from '../InstanceDetailDialog.vue'

const props = defineProps({
  mwSummary: { type: Object, required: true },
  denied: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
  mwOverviewFailed: { type: Boolean, default: false },
})
const emit = defineEmits(['navigate', 'modal-change'])

// 中间件汇总视图模型（兜底空结构，避免首帧或异常注入空对象时报错）
const ms = computed(() => props.mwSummary || { items: [], total: 0, online: 0, offline: 0, failedCount: 0 })

const listOpen = ref(false)
const activeKey = ref(null)
const instOpen = ref(false)
const activeInstance = ref(null)

// activeType 从最新 mwSummary 派生，30s 刷新后弹窗内在线状态同步更新
const activeType = computed(() => (props.mwSummary?.items || []).find((i) => i.key === activeKey.value) || null)
// 实例在线率百分比与存在离线实例的类型摘要
const msRateText = computed(() => (ms.value.total ? ((ms.value.online / ms.value.total) * 100).toFixed(1) + '%' : '--'))
const offlineTypesText = computed(() => (ms.value.items || []).filter((i) => i.offline > 0).map((i) => `${i.label}(${i.offline})`).join(' · '))

function tileTip(item) {
  if (item.failed) return `${item.label}：实例数据加载不完整（汇总计数存在但实例未拉全），点击查看`
  return `${item.label}：共 ${item.total} 个实例，在线 ${item.online}，离线 ${item.offline}，点击查看列表`
}
function openType(item) {
  activeKey.value = item.key
  listOpen.value = true
}
function openInstance(inst) {
  activeInstance.value = inst
  instOpen.value = true
}
watch([listOpen, instOpen], () => emit('modal-change', listOpen.value || instOpen.value))

/** 供顶部态势横幅「N 个中间件实例异常」直接打开对应类型的实例列表 */
function openTypeByKey(key) {
  if (!key) return
  activeKey.value = key
  listOpen.value = true
}

defineExpose({ openTypeByKey })
</script>

<style scoped>
.mw-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; align-content: start; }
.mw-tile {
  min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 2px;
  padding: 6px 4px 5px; border-radius: 6px; cursor: pointer;
  background: rgba(18, 46, 76, 0.46); border: 1px solid rgba(74, 138, 196, 0.18);
  color: var(--sit-text); transition: all 0.15s;
}
.mw-tile:hover { background: rgba(32, 78, 124, 0.5); border-color: rgba(96, 182, 245, 0.48); }
.mw-tile.has-offline { background: rgba(66, 24, 36, 0.42); border-color: rgba(255, 93, 115, 0.4); }
.mw-tile.has-failed:not(.has-offline) { border-color: rgba(240, 161, 40, 0.4); }
.mw-icon { width: 20px; height: 20px; object-fit: contain; }
.mw-label { font-size: 11px; color: #dcecfb; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mw-frac { font: 10px var(--sit-font-num); color: #9cc3e4; }
.text-danger { color: #ff8394 !important; }
.text-warn { color: #ffc76b !important; }
.mw-foot-note { flex: none; margin-top: 5px; font-size: 11px; color: #ffc76b; }
.mw-grid-wrap { flex: none; align-content: start; max-height: 100%; }
.mw-rate { margin-top: 10px; padding-top: 8px; border-top: 1px solid rgba(74,138,196,0.14); flex: none; }
.mw-rate-hd { display: flex; align-items: baseline; justify-content: space-between; font-size: 11px; color: var(--sit-muted); margin-bottom: 6px; }
.mw-rate-hd b { font: 600 14px var(--sit-font-num); color: #7de8b9; }
.mw-rate-hd b.danger { color: #ffc15e; }
.mw-rate-hd b small { font-weight: 400; font-size: 11px; color: var(--sit-faint); margin-left: 2px; }
.mw-offline-types { margin-top: 6px; font-size: 11px; color: #ff9aa7; }
</style>
