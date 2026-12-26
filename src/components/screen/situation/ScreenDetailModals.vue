<template>
  <!-- 主机详情（复用现有 HostDetailDialog，通过 footer 插槽追加定位与跳转出口） -->
  <HostDetailDialog v-model:visible="hostOpen" class="sit-dialog" :host="hostObj">
    <template #footer>
      <div class="dlg-foot">
        <button class="sit-btn" @click="hostObj && emit('navigate', { path: '/hosts', query: { node: hostObj.hostname } })">主机列表</button>
        <button v-if="hostObj" class="sit-btn" data-test="host-locate-btn" @click="locateHost(hostObj.hostname)">在拓扑中定位</button>
      </div>
    </template>
  </HostDetailDialog>

  <!-- 分组详情 -->
  <el-dialog v-model="groupOpen" class="sit-dialog" :title="groupObj ? `分组详情 · ${groupObj.name}` : '分组详情'" width="min(760px, 94vw)" append-to-body>
    <template v-if="groupObj">
      <div class="sit-desc-grid" style="grid-template-columns:repeat(4,minmax(0,1fr))">
        <div class="sit-desc-item"><small>业务主机</small><b>{{ groupObj.total }}</b></div>
        <div class="sit-desc-item"><small>在线</small><b>{{ groupObj.online }}</b></div>
        <div class="sit-desc-item"><small>离线</small><b :style="{ color: groupObj.offline ? '#ff7d8f' : '' }">{{ groupObj.offline }}</b></div>
        <div class="sit-desc-item"><small>超阈值 / 指标缺失</small><b>{{ groupObj.overLimit }} / {{ groupObj.missing }}</b></div>
      </div>
      <div class="sit-table-wrap">
        <table class="sit-table">
          <thead><tr><th>主机</th><th>IP</th><th>状态</th><th>CPU</th><th>内存</th><th>磁盘</th></tr></thead>
          <tbody>
            <tr v-for="h in groupObj.hosts" :key="h.hostname" class="clickable" @click="openHost(h)">
              <td>{{ h.label }}</td>
              <td>{{ h.ip }}</td>
              <td><span :class="['sit-chip', h.online ? (h.tone === 'warn' ? 'sit-chip-warn' : 'sit-chip-ok') : 'sit-chip-danger']">{{ h.online ? (h.overLimit ? '超阈值' : '在线') : '离线' }}</span></td>
              <td>{{ pctText(h.cpu) }}</td>
              <td>{{ pctText(h.mem) }}</td>
              <td>{{ pctText(h.disk) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="dlg-note">点击任意主机行查看单台详情 · 连线在拓扑中表达分组归属，不代表物理网络连线</p>
    </template>
    <template #footer>
      <div class="dlg-foot">
        <button class="sit-btn" @click="groupObj && emit('navigate', { path: '/hosts' })">前往主机列表</button>
        <button class="sit-btn sit-btn-primary" @click="enterDrillFromModal">在拓扑中下钻</button>
      </div>
    </template>
  </el-dialog>

  <!-- 告警详情（字段严格来自后端 AlertEvent） -->
  <el-dialog v-model="alertOpen" class="sit-dialog" :title="'告警详情 · ' + (alertObj?.severityLabel || '')" width="min(660px, 94vw)" append-to-body>
    <template v-if="alertObj">
      <div class="al-head">
        <span :class="['sit-chip', alertObj.severity === 'critical' ? 'sit-chip-danger' : alertObj.severity === 'warning' ? 'sit-chip-warn' : 'sit-chip-info']">{{ alertObj.severityLabel }}</span>
        <b class="al-head-title">{{ alertObj.title }}</b>
      </div>
      <div v-if="alertObj.message && alertObj.message !== alertObj.title" class="al-msg">{{ alertObj.message }}</div>
      <div class="sit-desc-grid">
        <div class="sit-desc-item"><small>告警主机 / 节点</small><b>{{ alertObj.node || '--' }}</b></div>
        <div class="sit-desc-item"><small>实例 / IP</small><b>{{ [alertObj.instance, alertObj.nodeIp].filter(Boolean).join(' · ') || '--' }}</b></div>
        <div class="sit-desc-item"><small>监控指标</small><b>{{ alertObj.metric || '--' }}</b></div>
        <div class="sit-desc-item"><small>触发值 / 阈值</small><b>{{ fmtThreshold(alertObj) }}</b></div>
        <div class="sit-desc-item"><small>触发时间</small><b>{{ startText(alertObj.startsAt) }}</b></div>
        <div class="sit-desc-item"><small>持续时长</small><b>{{ alertObj.durationText }}</b></div>
      </div>
      <p v-if="!stillFiring" class="dlg-note" style="color:#8fe0c0">该告警在最近一次刷新中已恢复或关闭，此处保留打开时的详情快照。</p>
      <p v-else class="dlg-note">已认领/已关闭告警由服务端在 state=active 中剔除；认领与处置请在告警中心完成。</p>
    </template>
    <template #footer>
      <div class="dlg-foot">
        <button
          class="sit-btn"
          :disabled="!alertHost"
          :title="alertHost ? '切换到运维拓扑并定位该主机' : '未在当前可见业务主机列表中找到该告警对象'"
          data-test="alert-locate-btn"
          @click="alertHost && locateHost(alertHost.hostname)"
        >在拓扑中定位</button>
        <button class="sit-btn sit-btn-primary" data-test="alert-go-center" @click="goAlertCenter">前往告警中心</button>
      </div>
    </template>
  </el-dialog>

  <!-- 来源地域详情 -->
  <el-dialog v-model="srcOpen" class="sit-dialog" :title="'来源地域 · ' + (srcObj?.name || '')" width="min(520px, 94vw)" append-to-body>
    <template v-if="srcObj">
      <div class="sit-desc-grid">
        <div class="sit-desc-item"><small>地域名称</small><b>{{ srcObj.name }}</b></div>
        <div class="sit-desc-item"><small>英文标识</small><b>{{ srcObj.countryEn || '--' }}</b></div>
        <div class="sit-desc-item"><small>窗口内请求次数</small><b>{{ Number(srcObj.requests || 0).toLocaleString('zh-CN') }}</b></div>
        <div class="sit-desc-item"><small>占已解析来源比例</small><b>{{ srcShare }}</b></div>
        <div class="sit-desc-item"><small>近似经度</small><b>{{ fmtCoord(srcObj.lon) }}</b></div>
        <div class="sit-desc-item"><small>近似纬度</small><b>{{ fmtCoord(srcObj.lat) }}</b></div>
      </div>
      <p class="dlg-note">地理坐标按省份 / 国家中心近似解析（非精确到客户端 IP）；内网保留地址（Reserved）已过滤，不会出现在来源中。</p>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import HostDetailDialog from '../HostDetailDialog.vue'

const props = defineProps({
  hostSummary: { type: Object, required: true },
  alertItems: { type: Array, default: () => [] },
  geoModel: { type: Object, required: true },
})
const emit = defineEmits(['navigate', 'locate-host', 'enter-group', 'modal-change'])

const hostOpen = ref(false)
const hostKey = ref('')
const hostFallback = ref(null)

const groupOpen = ref(false)
const groupId = ref(null)

const alertOpen = ref(false)
const alertId = ref('')
const alertSnapshot = ref(null)

const srcOpen = ref(false)
const srcObj = ref(null)

// 主机详情从最新汇总派生：轮询刷新时弹窗里的实时指标同步更新
const hostObj = computed(() => (props.hostSummary?.hosts || []).find((h) => h.hostname === hostKey.value) || hostFallback.value)
const groupObj = computed(() => (props.hostSummary?.groups || []).find((g) => g.id === groupId.value) || null)
const alertObj = computed(() => props.alertItems.find((a) => a.id === alertId.value) || alertSnapshot.value)
const stillFiring = computed(() => props.alertItems.some((a) => a.id === alertId.value))
const alertHost = computed(() => {
  if (!alertObj.value) return null
  const key = alertObj.value.node || ''
  if (!key) return null
  return (props.hostSummary?.hosts || []).find((h) => h.hostname === key || h.ip === key) || null
})
const srcShare = computed(() => {
  const total = props.geoModel?.totalRequests || 0
  if (!total || !srcObj.value) return '--'
  return ((Number(srcObj.value.requests || 0) / total) * 100).toFixed(2) + '%'
})

watch([hostOpen, groupOpen, alertOpen, srcOpen], () => {
  emit('modal-change', hostOpen.value || groupOpen.value || alertOpen.value || srcOpen.value)
})

function openHost(h) {
  const obj = typeof h === 'string' ? (props.hostSummary?.hosts || []).find((x) => x.hostname === h) : h
  hostKey.value = obj ? obj.hostname : String(h)
  hostFallback.value = obj || (typeof h === 'object' ? h : { hostname: String(h), online: false, cpu: null, mem: null, disk: null })
  groupOpen.value = false
  hostOpen.value = true
}
function openGroup(id) {
  groupId.value = id
  hostOpen.value = false
  groupOpen.value = true
}
function openAlert(a) {
  const obj = typeof a === 'string' ? props.alertItems.find((x) => x.id === a) : a
  alertId.value = obj ? obj.id : String(a)
  alertSnapshot.value = obj || null
  alertOpen.value = true
}
function openSource(s) {
  if (!s) return
  srcObj.value = s
  srcOpen.value = true
}

function locateHost(hostname) {
  hostOpen.value = false
  alertOpen.value = false
  emit('locate-host', hostname)
}
function enterDrillFromModal() {
  const id = groupId.value
  groupOpen.value = false
  if (id) emit('enter-group', id)
}
function goAlertCenter() {
  if (!alertObj.value) return
  const query = {}
  if (alertObj.value.node) query.node = alertObj.value.node
  if (alertObj.value.ruleName) query.rule = alertObj.value.ruleName // AlertsView 按 ruleName 精确过滤
  emit('navigate', { path: '/alerts', query })
}

function pctText(v) { return v == null ? '--' : Number(v).toFixed(1) + '%' }
function fmtCoord(v) { return Number.isFinite(Number(v)) ? Number(v).toFixed(2) + '°' : '--' }
function fmtThreshold(a) {
  const val = a.value !== undefined && a.value !== null && a.value !== '' ? String(a.value) : '--'
  const th = a.threshold !== undefined && a.threshold !== null && a.threshold !== '' ? `${a.operator || ''} ${a.threshold}`.trim() : '--'
  return `${val}（阈值 ${th}）`
}
function startText(ts) {
  if (ts == null) return '未知'
  const d = new Date(ts)
  const p = (n) => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

defineExpose({ openHost, openGroup, openAlert, openSource })
</script>

<style scoped>
.dlg-foot { display: flex; justify-content: flex-end; gap: 8px; }
.dlg-note { margin: 10px 0 0; font-size: 11px; color: #8fb2d3; line-height: 1.5; }
.al-head { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
.al-head-title { font-size: 15px; color: #f0f7ff; }
.al-msg { padding: 9px 12px; margin-bottom: 12px; border-radius: 6px; background: rgba(18, 46, 76, 0.55); border-left: 3px solid #3ea8ff; font-size: 13px; line-height: 1.55; color: #d9ecff; word-break: break-word; }
</style>
