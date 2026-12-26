<template>
  <div ref="rootRef" class="sit-root" :data-variant="prefs.variant">
    <!-- 顶部：品牌、布局切换、场景轮播、时钟、设置、全屏与返回 -->
    <header class="sit-topbar">
      <div class="sit-brand">
        <div class="sit-brand-mark" aria-hidden="true">
          <svg viewBox="0 0 32 32" width="24" height="24" fill="none">
            <circle cx="16" cy="16" r="13" stroke="#58d6ff" stroke-width="1.6" opacity="0.7" />
            <path d="M16 3 L20 16 L16 29 L12 16 Z" fill="#3ea8ff" />
            <path d="M3 16 L16 12 L29 16 L16 20 Z" fill="#58d6ff" opacity="0.85" />
          </svg>
        </div>
        <div class="sit-brand-txt">
          <b>北辰 · 运维态势</b>
          <small>BEICHEN SITUATION AWARENESS</small>
        </div>
      </div>

      <div class="sit-seg" role="group" aria-label="大屏布局切换">
        <button type="button" :class="{ on: prefs.variant === 'overview' }" data-test="variant-overview" @click="setVariant('overview')">全局态势</button>
        <button type="button" :class="{ on: prefs.variant === 'focus' }" data-test="variant-focus" @click="setVariant('focus')">沉浸展示</button>
        <button type="button" :class="{ on: prefs.variant === 'duty' }" data-test="variant-duty" @click="setVariant('duty')">值班追踪</button>
      </div>

      <div class="sit-top-right">
        <button type="button" class="sit-btn" :class="{ on: prefs.autoPlay }" data-test="autoplay-btn" :title="prefs.autoPlay ? '暂停场景自动轮播' : '开启运维拓扑 / 数字地球自动轮播'" @click="toggleAutoPlay">
          {{ prefs.autoPlay ? `轮播中 ${playRemaining}s` : '轮播' }}
        </button>
        <div class="sit-clock">
          <b>{{ clockTime }}</b>
          <small>{{ clockDate }}</small>
        </div>
        <button type="button" class="sit-btn" data-test="open-settings" title="大屏配置" @click="openSettings">配置</button>
        <button type="button" class="sit-btn" data-test="fullscreen-btn" title="快捷键 F" @click="toggleFullscreen">{{ isFullscreen ? '退出全屏' : '全屏' }}</button>
        <button type="button" class="sit-btn" data-test="back-overview" @click="goBack">返回概览</button>
      </div>
    </header>

    <!-- 核心态势横幅 + 四项关键指标：失败/无权限如实显示 '--'，绝不伪造健康 -->
    <div class="sit-banner" :class="'tone-' + banner.tone">
      <div class="sit-banner-icon" aria-hidden="true">{{ bannerIcon }}</div>
      <div class="sit-banner-main" :style="{ cursor: banner.targetType === 'none' ? 'default' : 'pointer' }" @click="onBannerAction">
        <div class="sit-banner-title">
          <span>{{ banner.title }}</span>
          <span class="sit-banner-badge">{{ banner.badge }}</span>
        </div>
        <div class="sit-banner-sub">{{ banner.subtitle || bannerHint }}</div>
      </div>
      <div class="sit-kpis">
        <div class="sit-kpi">
          <small>主机在线</small>
          <b :class="hostKpiClass">{{ hostKpiText }}</b>
        </div>
        <div class="sit-kpi">
          <small>中间件实例在线</small>
          <b :class="mwKpiClass">{{ mwKpiText }}</b>
        </div>
        <div class="sit-kpi">
          <small>入口 QPS</small>
          <b>{{ qpsKpiText }}</b>
        </div>
        <div class="sit-kpi">
          <small>未恢复告警</small>
          <b :class="alertKpiClass">{{ alertKpiText }}</b>
        </div>
      </div>
    </div>

    <!-- 三列主体 -->
    <div class="sit-body">
      <!-- 左列 -->
      <div class="sit-col">
        <HostDistributionPanel
          v-show="scene === 'topo'"
          :host-summary="hostSummary"
          :active-group-id="drillGroupId"
          :loading="initialLoading"
          :failed="hostsFailed"
          :denied="!canNodes"
          @drill="onDrill"
          @open-group="(id) => modalsRef?.openGroup(id)"
          @select-host="(hn) => modalsRef?.openHost(hn)"
        />
        <SourceGeoPanel
          v-show="scene === 'earth'"
          :model="geoModel"
          :nginx-summary="nginxSummary"
          :summary-failed="summaryFailed"
          :denied="!canMw"
          :loading="initialLoading"
          @select-source="(s) => modalsRef?.openSource(s)"
        />
        <!-- 用 v-show 常驻挂载，保证中间件弹窗在横幅唤起时始终可用 -->
        <MiddlewarePanel
          v-show="prefs.variant === 'overview'"
          ref="mwPanelRef"
          :mw-summary="mwSummary"
          :denied="!canMw"
          :loading="initialLoading"
          :mw-overview-failed="mwOverviewFailed"
          @navigate="navigate"
          @modal-change="(v) => { mwModalOpen = v }"
        />
        <TimelinePanel
          v-if="prefs.variant === 'duty'"
          :items="alertTimeline"
          :failed="alertsFailed"
          :denied="!canAlerts"
          @select-id="(id) => modalsRef?.openAlert(id)"
        />
      </div>

      <!-- 中列：双场景常驻挂载（切场景保留三维视角），底部网络吞吐趋势 -->
      <div class="sit-center">
        <TopologyStage
          v-show="scene === 'topo'"
          :scene="scene"
          :groups="hostSummary.groups"
          :online="hostSummary.online"
          :total="hostSummary.total"
          :drill-group-id="drillGroupId"
          :focus-host="focusHost"
          :auto-rotate="prefs.autoRotate"
          :force2-d="prefs.force2D"
          :loading="initialLoading"
          :failed="hostsFailed"
          :denied="!canNodes"
          @drill="onDrill"
          @select-host="(hn) => modalsRef?.openHost(hn)"
          @switch-scene="switchScene"
          @update:auto-rotate="prefs.autoRotate = $event"
        />
        <EarthStage
          v-show="scene === 'earth'"
          :scene="scene"
          :model="geoModel"
          :raw-cn="geoCn"
          :raw-world="geoWorld"
          :auto-rotate="prefs.autoRotate"
          :force2-d="prefs.force2D"
          :denied="!canMw"
          :geo-failed="geoFailed || Boolean(errors.geo)"
          :loading="initialLoading"
          @select-source="(s) => modalsRef?.openSource(s)"
          @select-deploy="() => settingOpen = true"
          @switch-scene="switchScene"
          @update:auto-rotate="prefs.autoRotate = $event"
          @retry="() => data.refreshSnapshot()"
        />
        <NetTrendPanel
          v-show="prefs.variant !== 'focus'"
          :trend-in="trendIn"
          :trend-out="trendOut"
          :state="trendState"
          :sample-count="trendSampleCount"
          :online-total="trendOnlineTotal"
          :active="prefs.variant !== 'focus'"
          @retry="() => data.loadTrend(true)"
        />
      </div>

      <!-- 右列 -->
      <div class="sit-col">
        <AlertPanel
          :alerts="alertItems"
          :summary="alertSummary"
          :loading="initialLoading"
          :failed="alertsFailed"
          :denied="!canAlerts"
          :fill="prefs.variant === 'duty'"
          :group-of-node="groupOfNode"
          @select="(a) => modalsRef?.openAlert(a)"
          @navigate="navigate"
          @drill-group="(g) => { switchScene('topo'); onDrill(g) }"
        />
        <ResourceRankPanel
          v-show="prefs.variant !== 'duty'"
          :host-summary="hostSummary"
          :failed="hostsFailed"
          :denied="!canNodes"
          :loading="initialLoading"
          :limit="prefs.variant === 'focus' ? 6 : 8"
          @select-host="(hn) => modalsRef?.openHost(hn)"
        />
      </div>
    </div>

    <!-- 底栏：数据源状态明细、告警滚动播报与快捷出口 -->
    <footer class="sit-footer">
      <div class="sit-src-wrap">
        <button type="button" class="sit-src-btn" data-test="source-status-btn" @click="errPanelOpen = !errPanelOpen">
          <i class="sit-status-dot" :style="{ background: footerDotColor }"></i>
          <span>{{ footerStatusText }}</span>
          <span v-if="refreshing" class="sit-faint">刷新中…</span>
          <span class="sit-faint">· {{ countdownSec }}s 后刷新</span>
        </button>
        <div v-if="errPanelOpen" class="sit-err-pop" data-test="source-status-pop">
          <div class="sit-err-title">数据源与刷新状态</div>
          <div v-if="!Object.keys(errors).length && !deniedSources.length" class="sit-err-ok">全部已授权数据源均加载成功</div>
          <div v-for="(label, k) in errors" :key="'e-' + k" class="sit-err-line err-fail">加载失败：{{ label }}</div>
          <div v-for="d in deniedSources" :key="'d-' + d" class="sit-err-line err-deny">无权限未计入统计：{{ d }}</div>
          <div class="sit-err-meta">
            <span>轮询刷新（未使用告警 WebSocket） · 上次更新 {{ lastUpdatedText }}</span>
            <button type="button" class="sit-btn sit-btn-sm" data-test="refresh-now" @click="refreshNow">立即刷新</button>
          </div>
        </div>
      </div>

      <div class="sit-ticker" :title="tickerCurrent ? '点击查看该告警详情' : ''" @click="tickerCurrent && modalsRef?.openAlert(tickerCurrent)">
        <template v-if="!cfg.modules.alerts">
          <span class="sit-faint">告警滚动播报已关闭</span>
        </template>
        <template v-else-if="!canAlerts">
          <span class="sit-chip sit-chip-unknown">无权限</span>
          <span>无 alerts:read 权限，告警未纳入展示</span>
        </template>
        <template v-else-if="alertsFailed">
          <span class="sit-chip sit-chip-warn">失败</span>
          <span>告警接口加载失败，底部不展示「无告警」结论</span>
        </template>
        <template v-else-if="tickerCurrent">
          <span class="sit-chip" :class="tickerCurrent.severity === 'critical' ? 'sit-chip-danger' : tickerCurrent.severity === 'warning' ? 'sit-chip-warn' : 'sit-chip-info'">{{ tickerCurrent.severityLabel }}</span>
          <span class="sit-ticker-text">{{ tickerCurrent.title }} · {{ tickerCurrent.node || tickerCurrent.instance || '未关联对象' }} · 持续 {{ tickerCurrent.durationText }}</span>
          <span class="sit-faint" style="flex:none">{{ tickerIdx + 1 }}/{{ alertItems.length }}</span>
        </template>
        <template v-else>
          <span class="sit-chip sit-chip-ok">正常</span>
          <span>当前无未恢复告警</span>
        </template>
      </div>

      <div class="sit-quick-links">
        <button v-if="canNodes" type="button" data-test="quick-hosts" @click="navigate({ path: '/hosts' })">主机列表</button>
        <button v-if="canMw" type="button" data-test="quick-mw" @click="navigate({ path: '/middleware' })">中间件</button>
        <button v-if="canAlerts" type="button" data-test="quick-alerts" @click="navigate({ path: '/alerts' })">告警中心</button>
        <button v-if="can('assets:read')" type="button" @click="navigate({ path: '/assets/topology' })">资产拓扑</button>
      </div>
    </footer>

    <!-- 下钻详情弹窗集合（告警、主机、分组、来源） -->
    <ScreenDetailModals
      ref="modalsRef"
      :host-summary="hostSummary"
      :alert-items="alertItems"
      :geo-model="geoModel"
      @navigate="navigate"
      @locate-host="locateHost"
      @enter-group="enterGroup"
      @modal-change="(v) => { detailModalOpen = v }"
    />

    <!-- 大屏配置抽屉：服务端配置 + 本机展示偏好 -->
    <el-drawer v-model="settingOpen" class="sit-drawer" title="大屏配置" size="360px" append-to-body>
      <div class="sit-drawer-body">
        <h4>运行与数据</h4>
        <div class="sit-form-row">
          <label class="sit-form-label">数据刷新间隔（秒）</label>
          <el-select v-model="cfg.refreshInterval" style="width:100%">
            <el-option v-for="s in REFRESH_INTERVALS" :key="s" :label="`${s} 秒`" :value="s" />
          </el-select>
        </div>
        <div class="sit-form-row sit-form-inline">
          <label class="sit-form-label" style="margin:0">底栏滚动播报告警</label>
          <el-switch v-model="cfg.modules.alerts" />
        </div>
        <div class="sit-form-row">
          <label class="sit-form-label">服务器所在地（数字地球部署入口）</label>
          <el-select v-model="cfg.deployLocation" filterable clearable placeholder="留空则自动探测" style="width:100%">
            <el-option v-for="p in CN_PROVINCES" :key="p" :label="p" :value="p" />
          </el-select>
          <small class="sit-form-tip">未配置或无权限时按本机保存的配置展示；手动指定可修正入口光点位置</small>
        </div>

        <h4>展示偏好（仅保存在本机浏览器）</h4>
        <div class="sit-form-row">
          <label class="sit-form-label">默认布局</label>
          <div class="sit-seg" style="width:100%">
            <button type="button" style="flex:1" :class="{ on: prefs.variant === 'overview' }" @click="setVariant('overview')">全局态势</button>
            <button type="button" style="flex:1" :class="{ on: prefs.variant === 'focus' }" @click="setVariant('focus')">沉浸展示</button>
            <button type="button" style="flex:1" :class="{ on: prefs.variant === 'duty' }" @click="setVariant('duty')">值班追踪</button>
          </div>
        </div>
        <div class="sit-form-row sit-form-inline">
          <label class="sit-form-label" style="margin:0">双场景自动轮播</label>
          <el-switch v-model="prefs.autoPlay" />
        </div>
        <div class="sit-form-row">
          <label class="sit-form-label">自动轮播间隔</label>
          <el-select v-model="prefs.playInterval" style="width:100%">
            <el-option v-for="s in PLAY_INTERVALS" :key="s" :label="`${s} 秒`" :value="s" />
          </el-select>
        </div>
        <div class="sit-form-row sit-form-inline">
          <label class="sit-form-label" style="margin:0">三维场景静置自转</label>
          <el-switch v-model="prefs.autoRotate" />
        </div>
        <div class="sit-form-row sit-form-inline">
          <label class="sit-form-label" style="margin:0">强制 2D 渲染（无 WebGL 或低性能机器）</label>
          <el-switch v-model="prefs.force2D" data-test="force2d-switch" />
        </div>
        <p v-if="configScope === 'local'" class="sit-form-note">当前为无 system:config 权限账号：刷新间隔与所在地将保存为本机配置，本机展示偏好直接生效。</p>

        <h4>快捷键</h4>
        <ul class="sit-keys">
          <li><b>1 / 2 / 3</b> 切换全局态势 / 沉浸展示 / 值班追踪</li>
          <li><b>T / E</b> 切换运维拓扑 / 数字地球</li>
          <li><b>F</b> 进入或退出全屏</li>
        </ul>
      </div>
      <template #footer>
        <div style="display:flex;justify-content:space-between;gap:8px">
          <button type="button" class="sit-btn" @click="resetPrefs">重置展示偏好</button>
          <div style="display:flex;gap:8px">
            <button type="button" class="sit-btn" @click="settingOpen = false">取消</button>
            <button type="button" class="sit-btn sit-btn-primary" data-test="save-config" :disabled="savingCfg" @click="onSaveConfig">{{ savingCfg ? '保存中…' : '保存配置' }}</button>
          </div>
        </div>
      </template>
    </el-drawer>
  </div>
</template>

<script setup>
// 北辰数据大屏（方案 C）主视图：
// 整合 Three.js 三维运维拓扑 / 数字地球双场景、真实监控指标、告警与中间件面板，
// 严格遵循「未加载 / 加载失败 / 无权限 / 无数据 / 指标缺失 ≠ 正常」的可信数据原则。
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useAuth } from '../../composables/useAuth'
import { CN_PROVINCES } from '../../charts/geoCoords'
import { useSituationData } from './situation/useSituationData'
import { useScreenConfig, REFRESH_INTERVALS } from './composables/useScreenConfig'
import { loadScreenPrefs, saveScreenPrefs, DEFAULT_PREFS, PLAY_INTERVALS } from './situation/screenPrefs'
import TopologyStage from './situation/TopologyStage.vue'
import EarthStage from './situation/EarthStage.vue'
import HostDistributionPanel from './situation/HostDistributionPanel.vue'
import SourceGeoPanel from './situation/SourceGeoPanel.vue'
import MiddlewarePanel from './situation/MiddlewarePanel.vue'
import AlertPanel from './situation/AlertPanel.vue'
import ResourceRankPanel from './situation/ResourceRankPanel.vue'
import TimelinePanel from './situation/TimelinePanel.vue'
import NetTrendPanel from './situation/NetTrendPanel.vue'
import ScreenDetailModals from './situation/ScreenDetailModals.vue'
import './situation/situation.css'

const router = useRouter()
const auth = useAuth()

/** 安全判断权限：认证未启用或测试替身异常时默认放行。 */
function can(perm) {
  try { return auth.can(perm) } catch { return true }
}
const canNodes = computed(() => can('nodes:read'))
const canAlerts = computed(() => can('alerts:read'))
const canMw = computed(() => can('middleware:read'))

// 服务端/本机配置（刷新间隔、所在地、底栏播报开关）
const { cfg, settingOpen, savingCfg, configScope, loadScreenConfig, saveScreenConfig } = useScreenConfig()

// 实时数据装配层
const data = useSituationData({ deployLocationRef: computed(() => cfg.deployLocation) })
const {
  hostSummary, mwSummary, alertItems, alertSummary, banner, geoModel,
  geoCn, geoWorld, geoFailed, alertTimeline, nginxSummary, summaryFailed,
  errors, deniedSources, initialLoading, refreshing, lastUpdatedAt,
  trendIn, trendOut, trendState, trendSampleCount, trendOnlineTotal,
} = data

// 本机展示偏好（布局、场景、轮播、自转、2D 降级），深监听落盘
const prefs = reactive(loadScreenPrefs())
watch(prefs, () => saveScreenPrefs(prefs), { deep: true })

// 主场景：与 prefs.scene 双向同步（键盘快捷键或外部调用 scene.value 均写回偏好）
let playElapsed = 0 // 当前场景已停留秒数（非响应式累计值）
const scene = computed({
  get: () => prefs.scene,
  set: (v) => switchScene(v),
})

// 拓扑下钻与聚焦状态
const drillGroupId = ref(null)
const focusHost = ref(null)

// DOM 引用与子组件实例
const rootRef = ref(null)
const modalsRef = ref(null)
const mwPanelRef = ref(null)

// 弹窗/抽屉打开标记：打开期间暂停场景自动轮播，避免画面被切走
const mwModalOpen = ref(false)
const detailModalOpen = ref(false)
const anyModalOpen = computed(() => mwModalOpen.value || detailModalOpen.value || settingOpen.value || errPanelOpen.value)

// 时钟、全屏、数据源明细浮层与底栏轮播索引
const clockNow = ref(Date.now())
const lastDoneAt = ref(Date.now())
const isFullscreen = ref(false)
const errPanelOpen = ref(false)
const tickerIdx = ref(0)
let clockTimer = null
let tickerTimer = null

/** 数据源级失败标记：区分「失败」与「真实无数据」。 */
const hostsFailed = computed(() => Boolean(errors.value['主机列表'] || errors.value['最新指标']))
const alertsFailed = computed(() => Boolean(errors.value['活跃告警']))
const mwOverviewFailed = computed(() => Boolean(errors.value.mwOverview))

// 时钟展示
const clockTime = computed(() => {
  const d = new Date(clockNow.value)
  return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':')
})
const clockDate = computed(() => {
  const d = new Date(clockNow.value)
  const week = ['日', '一', '二', '三', '四', '五', '六'][d.getDay()]
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} 星期${week}`
})
const lastUpdatedText = computed(() => {
  if (!lastUpdatedAt.value) return '--'
  const d = new Date(lastUpdatedAt.value)
  return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':')
})

// 下次自动刷新倒计时
const countdownSec = computed(() => {
  const elapsed = (clockNow.value - lastDoneAt.value) / 1000
  return Math.max(0, Math.ceil(cfg.refreshInterval - elapsed))
})

// 横幅图标与兜底副标题
const bannerIcon = computed(() => (banner.value.tone === 'danger' ? '!' : banner.value.tone === 'warn' ? '▲' : banner.value.tone === 'ok' ? '✓' : 'i'))
const bannerHint = computed(() => {
  if (banner.value.tone === 'ok') return `全部已授权监控数据源正常 · 最后更新 ${lastUpdatedText.value}`
  if (banner.value.tone === 'unknown') return initialLoading.value ? '正在拉取首轮监控数据…' : '部分数据源未就绪或不可用，请查看底栏数据源明细'
  return '点击横幅查看处置入口'
})

// 四项 KPI 文案与颜色（无权限或失败时显示 '--'）
const hostKpiText = computed(() => (!canNodes.value || hostsFailed.value ? '--' : `${hostSummary.value.online}/${hostSummary.value.total}`))
const hostKpiClass = computed(() => {
  if (hostKpiText.value === '--') return ''
  if (hostSummary.value.offline > 0) return 'kpi-danger'
  if (hostSummary.value.overLimit > 0) return 'kpi-warn'
  return ''
})
const mwKpiText = computed(() => {
  if (!canMw.value) return '--'
  if (mwOverviewFailed.value && !mwSummary.value.total) return '--'
  return `${mwSummary.value.online}/${mwSummary.value.total}`
})
const mwKpiClass = computed(() => {
  if (mwKpiText.value === '--') return ''
  if (mwSummary.value.offline > 0) return 'kpi-danger'
  if (mwSummary.value.failedCount > 0) return 'kpi-warn'
  return ''
})
const qpsKpiText = computed(() => {
  const r = nginxSummary.value?.totalRate
  if (!canMw.value || summaryFailed.value || r == null || !Number.isFinite(Number(r))) return '--'
  return Number(r).toFixed(1)
})
const alertKpiText = computed(() => (!canAlerts.value || alertsFailed.value ? '--' : String(alertSummary.value.total)))
const alertKpiClass = computed(() => {
  if (alertKpiText.value === '--') return ''
  if (alertSummary.value.critical > 0) return 'kpi-danger'
  if (alertSummary.value.warning > 0) return 'kpi-warn'
  return ''
})

// 底栏状态与告警播报
const footerDotColor = computed(() => {
  if (Object.keys(errors.value).length) return 'var(--sit-danger)'
  if (deniedSources.value.length) return 'var(--sit-warn)'
  return 'var(--sit-ok)'
})
const footerStatusText = computed(() => {
  const failCount = Object.keys(errors.value).length
  if (failCount) return `${failCount} 项数据源失败`
  if (deniedSources.value.length) return `${deniedSources.value.length} 项无权限`
  return `数据正常 · 更新 ${lastUpdatedText.value}`
})
const tickerCurrent = computed(() => {
  const list = alertItems.value
  if (!list.length) return null
  return list[tickerIdx.value % list.length]
})
const playRemaining = computed(() => Math.max(1, Math.ceil(prefs.playInterval - playElapsed)))

/**
 * 切换布局档位并清零轮播计时。
 * @param {'overview'|'focus'|'duty'} variant 布局标识
 */
function setVariant(variant) {
  prefs.variant = variant
  playElapsed = 0
}

/**
 * 切换主场景（运维拓扑 / 数字地球），并清零轮播计时。
 * @param {'topo'|'earth'} next 场景标识
 */
function switchScene(next) {
  if (next !== 'topo' && next !== 'earth') return
  prefs.scene = next
  playElapsed = 0
}

function toggleAutoPlay() {
  prefs.autoPlay = !prefs.autoPlay
  playElapsed = 0
}

/**
 * 下钻或退出分组（ TopologyStage / HostDistributionPanel / 分组弹窗共用）。
 * @param {string|null} groupId 分组 id，null 表示返回全域
 */
function onDrill(groupId) {
  prefs.scene = 'topo'
  drillGroupId.value = groupId || null
  focusHost.value = null
  playElapsed = 0
}

function enterGroup(groupId) {
  onDrill(groupId)
}

/**
 * 在三维拓扑中定位并高亮某台主机：自动切回拓扑场景并下钻到其所属分组。
 * @param {string} hostname 主机名
 */
function locateHost(hostname) {
  if (!hostname) return
  const h = hostSummary.value.hosts.find((x) => x.hostname === hostname)
  prefs.scene = 'topo'
  drillGroupId.value = h ? (h.group || '未分组') : null
  focusHost.value = hostname
  playElapsed = 0
}

/** 顶部横幅点击动作：按最严重态势类型下钻到告警、分组、主机、中间件或重试。 */
function onBannerAction() {
  const b = banner.value
  if (!b) return
  if (b.targetType === 'alert') modalsRef.value?.openAlert(b.targetId)
  else if (b.targetType === 'group') onDrill(b.targetId)
  else if (b.targetType === 'host') locateHost(b.targetId)
  else if (b.targetType === 'mw') {
    if (mwPanelRef.value?.openTypeByKey && b.targetId) mwPanelRef.value.openTypeByKey(b.targetId)
    else navigate({ path: '/middleware', query: b.targetId ? { tab: b.targetId } : {} })
  } else if (b.targetType === 'retry') refreshNow()
}

/** 根据主机名查询所属分组（供告警面板按分组聚合下钻）。 */
function groupOfNode(hostname) {
  const h = hostSummary.value.hosts.find((x) => x.hostname === hostname)
  return h ? h.group || '未分组' : ''
}

/** 路由跳转出口：统一关闭设置抽屉与数据源浮层。 */
function navigate(to) {
  settingOpen.value = false
  errPanelOpen.value = false
  router.push(to)
}

/** 立即刷新快照并强制拉取最新网络吞吐时序。 */
function refreshNow() {
  errPanelOpen.value = false
  lastDoneAt.value = Date.now()
  data.refreshSnapshot({ withTrend: false })
  data.loadTrend(true)
}

function openSettings() {
  errPanelOpen.value = false
  settingOpen.value = true
}

async function onSaveConfig() {
  await saveScreenConfig()
  data.setRefreshInterval(cfg.refreshInterval)
}

/** 恢复本机展示偏好默认值（不影响服务端配置项）。 */
function resetPrefs() {
  Object.assign(prefs, DEFAULT_PREFS)
  drillGroupId.value = null
  focusHost.value = null
  playElapsed = 0
}

/** 切换浏览器全屏；不支持 Fullscreen API 的环境静默忽略。 */
async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await rootRef.value?.requestFullscreen?.()
  } catch { /* 部分受限 iframe 或终端浏览器不支持全屏，忽略 */ }
}
function onFullscreenChange() {
  isFullscreen.value = Boolean(document.fullscreenElement)
}

/** 返回主站概览页，退出全屏以保证概览页正常布局。 */
async function goBack() {
  if (document.fullscreenElement) {
    try { await document.exitFullscreen() } catch { /* 忽略 */ }
  }
  router.push({ name: 'overview' })
}

/**
 * 全局快捷键：1/2/3 布局，T/E 场景，F 全屏；输入框与修饰键组合不拦截。
 */
function onKeydown(e) {
  const tag = e.target?.tagName
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || e.target?.isContentEditable) return
  if (e.metaKey || e.ctrlKey || e.altKey) return
  const k = e.key
  if (k === '1') setVariant('overview')
  else if (k === '2') setVariant('focus')
  else if (k === '3') setVariant('duty')
  else if (k === 't' || k === 'T') switchScene('topo')
  else if (k === 'e' || k === 'E') switchScene('earth')
  else if (k === 'f' || k === 'F') toggleFullscreen()
}

// 每秒心跳：更新时钟、刷新倒计时与场景自动轮播进度
function tick() {
  clockNow.value = Date.now()
  if (document.visibilityState !== 'visible') return
  if (prefs.autoPlay && !anyModalOpen.value) {
    playElapsed += 1
    if (playElapsed >= prefs.playInterval) {
      playElapsed = 0
      prefs.scene = prefs.scene === 'topo' ? 'earth' : 'topo'
    }
  }
}

watch(() => prefs.playInterval, () => { playElapsed = 0 })
watch(refreshing, (val, prev) => { if (prev && !val) lastDoneAt.value = Date.now() })
watch(() => cfg.refreshInterval, (sec) => { data.setRefreshInterval(sec) })

onMounted(() => {
  // 先读服务端配置（4 秒超时兜底，无权限时自动落本机配置），再启动轮询
  Promise.race([
    loadScreenConfig(),
    new Promise((r) => setTimeout(r, 4000)),
  ]).finally(() => {
    data.setRefreshInterval(cfg.refreshInterval)
    data.start(cfg.refreshInterval)
  })
  clockTimer = setInterval(tick, 1000)
  tickerTimer = setInterval(() => { tickerIdx.value += 1 }, 5000)
  document.addEventListener('fullscreenchange', onFullscreenChange)
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  data.stop()
  if (clockTimer) clearInterval(clockTimer)
  if (tickerTimer) clearInterval(tickerTimer)
  document.removeEventListener('fullscreenchange', onFullscreenChange)
  window.removeEventListener('keydown', onKeydown)
})

// 暴露关键状态供测试与外部集成读取
defineExpose({ scene, drillGroupId, focusHost, prefs, banner })
</script>

<style>
/* 配置抽屉强制暗色，避免浅色主题下文字不可读 */
html body .sit-drawer.el-drawer {
  background: #0a1d33;
  color: #dcecfb;
  --el-text-color-primary: #e4f2ff;
  --el-text-color-regular: #b9d4ec;
  --el-bg-color: #102944;
  --el-fill-color-blank: #102944;
  --el-border-color: rgba(96, 182, 245, 0.28);
}
html body .sit-drawer .el-drawer__title { color: #eef7ff; font-weight: 600; }
html body .sit-drawer .el-drawer__header { margin-bottom: 12px; padding-bottom: 12px; border-bottom: 1px solid rgba(74, 138, 196, 0.2); }
html body .sit-drawer .el-drawer__footer { border-top: 1px solid rgba(74, 138, 196, 0.2); }
.sit-drawer-body h4 { margin: 14px 0 10px; font-size: 13px; color: #8ee6ff; font-weight: 600; }
.sit-drawer-body h4:first-child { margin-top: 0; }
.sit-form-row { margin-bottom: 12px; }
.sit-form-inline { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.sit-form-label { color: #9cc3e4; }
.sit-form-tip { display: block; margin-top: 5px; font-size: 11px; color: #6f95b8; line-height: 1.45; }
.sit-form-note { padding: 8px 10px; border-radius: 6px; background: rgba(62, 168, 255, 0.12); color: #a9dcff; font-size: 12px; line-height: 1.5; }
.sit-keys { margin: 0; padding-left: 18px; font-size: 12px; color: #b9d4ec; line-height: 1.9; }
.sit-keys b { color: #58d6ff; font-family: var(--sit-font-num); margin-right: 4px; }

/* 底栏数据源明细按钮与浮层 */
.sit-src-wrap { position: relative; flex: none; }
.sit-src-btn {
  display: inline-flex; align-items: center; gap: 6px; background: none; border: none;
  color: #b8d6f0; font-size: 11px; cursor: pointer; padding: 4px 6px; border-radius: 4px;
}
.sit-src-btn:hover { background: rgba(62, 168, 255, 0.12); }
.sit-faint { color: #6488aa; }
.sit-err-pop {
  position: absolute; left: 0; bottom: 32px; z-index: 20; width: 340px;
  padding: 10px 12px; border-radius: 8px;
  background: rgba(9, 26, 46, 0.98); border: 1px solid rgba(96, 182, 245, 0.38);
  box-shadow: 0 10px 32px rgba(0, 0, 0, 0.5); user-select: text;
}
.sit-err-title { font-size: 12px; font-weight: 600; color: #e4f2ff; margin-bottom: 6px; }
.sit-err-ok { font-size: 12px; color: #6eeab7; }
.sit-err-line { font-size: 11px; line-height: 1.6; }
.sit-err-line.err-fail { color: #ff95a3; }
.sit-err-line.err-deny { color: #ffca70; }
.sit-err-meta { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 8px; padding-top: 7px; border-top: 1px solid rgba(74, 138, 196, 0.2); font-size: 11px; color: #92b4d3; }
.sit-topbar .sit-btn-primary { color: #fff; }
</style>
