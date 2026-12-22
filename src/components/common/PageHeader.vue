<template>
  <div class="page-head">
    <div class="page-header">
      <div class="ph-text">
        <div class="ph-title-row">
          <h2 class="ph-title">{{ title }}</h2>
          <button
            v-if="resolvedGuide"
            type="button"
            class="ph-guide-btn"
            :aria-expanded="String(guideOpen)"
            title="页面说明"
            @click="guideOpen = !guideOpen"
          >?</button>
        </div>
        <p v-if="desc" class="ph-desc">{{ desc }}</p>
      </div>
      <div v-if="$slots.actions" class="ph-actions">
        <slot name="actions" />
      </div>
    </div>
    <!-- 页面说明：默认收起，点标题旁 ? 展开（常驻说明框是每页的噪音）。
         按当前路由 name 从 pageGuides 取；传 :guide="false" 可隐藏，传对象可覆盖。 -->
    <div v-if="resolvedGuide && guideOpen" class="page-guide" role="note">
      <div class="pg-head">
        <span class="pg-badge">说明</span>
        <span v-if="showGuideTitle" class="pg-title">{{ resolvedGuide.title }}</span>
        <span class="pg-summary">{{ resolvedGuide.summary }}</span>
      </div>
      <ul v-if="resolvedGuide.points && resolvedGuide.points.length" class="pg-points">
        <li v-for="(p, i) in resolvedGuide.points" :key="i">{{ p }}</li>
      </ul>
    </div>
  </div>
</template>

<script setup>
// 全站统一页头：标题 + 描述 + 右侧操作区 + 页面说明框。
// 刻意不使用渐变文字——标题只是标题，层级靠字号与字重表达。
import { computed, getCurrentInstance, ref } from 'vue'
import { guideForRoute } from '../../config/pageGuides'

const props = defineProps({
  title: { type: String, default: '' },
  desc: { type: String, default: '' },
  // 默认按路由自动取说明；false 隐藏，对象则覆盖当前页说明。
  guide: { type: [Object, Boolean], default: undefined },
})

// 部分组件单测不注入 vue-router，这里安全读取全局 $route，避免测试因缺少路由报错或告警。
const inst = getCurrentInstance()
const guideOpen = ref(false)
const resolvedGuide = computed(() => {
  if (props.guide === false) return null
  if (props.guide && typeof props.guide === 'object') return props.guide
  const gp = inst && inst.appContext && inst.appContext.config.globalProperties
  const route = gp && gp.$route
  return guideForRoute(route && route.name)
})

// 说明框标题与页头标题一致时不再重复显示（绝大多数页面说明标题就是页面名）。
const showGuideTitle = computed(() => {
  const g = resolvedGuide.value
  return !!(g && g.title && g.title !== props.title)
})
</script>

<style scoped>
.page-head {
  margin-bottom: 16px;
}
.page-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  /* 操作区是 flex-shrink:0，一旦总宽超出就把标题压成一条窄竖列。
     允许换行后，窄屏是「标题一行、按钮另起一行」，而不是整页横向溢出。 */
  flex-wrap: wrap;
}
.ph-text {
  min-width: 0;
}
.ph-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.ph-guide-btn {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 1px solid var(--bd-strong);
  background: transparent;
  color: var(--t3);
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
  flex-shrink: 0;
}
.ph-guide-btn:hover {
  color: var(--accent);
  border-color: var(--accent);
}
.ph-title {
  font-size: 16px;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.01em;
  color: var(--t1);
  /* 长 ID / 长资源名不要把容器撑破 */
  overflow-wrap: break-word;
}
.ph-desc {
  font-size: var(--fs-sm);
  color: var(--t3);
  margin-top: 4px;
}
.ph-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  flex-wrap: wrap;
}
.page-guide {
  margin-top: 12px;
  padding: 10px 14px;
  border: 1px solid var(--bd);
  border-left: 3px solid var(--accent);
  border-radius: var(--r-md);
  background: var(--fill-1);
  color: var(--t2);
  font-size: var(--fs-sm);
  line-height: 1.65;
}
.pg-head {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 6px 8px;
}
.pg-badge {
  flex: 0 0 auto;
  padding: 0 6px;
  border-radius: 4px;
  background: var(--accent-dim);
  color: var(--accent);
  font-size: var(--fs-xs);
  line-height: 1.6;
  font-weight: 600;
}
.pg-title {
  flex: 0 0 auto;
  font-weight: 600;
  color: var(--t1);
}
.pg-summary {
  flex: 1 1 260px;
  min-width: 0;
}
.pg-points {
  margin: 6px 0 0;
  padding-left: 18px;
  color: var(--t3);
  font-size: var(--fs-xs);
  line-height: 1.75;
}
.pg-points li + li {
  margin-top: 2px;
}
</style>
