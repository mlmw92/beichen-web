<template>
  <footer class="site-footer">
    <div class="site-footer__inner">
      <span class="site-footer__name">{{ brandName }}</span>
      <div v-if="footerText" class="site-footer__meta">{{ footerText }}</div>
    </div>
  </footer>
</template>

<script setup>
import { computed } from 'vue'
import { useBrand } from '../composables/useBrand'

const { brand } = useBrand()
const brandName = computed(() => brand.name || '北辰')
const footerText = computed(() => brand.footer || '')
</script>

<style scoped>
.site-footer {
  flex: 0 0 auto;
  width: 100%;
  padding: 10px 20px;
  color: var(--t3);
  border-top: 1px solid var(--bd);
  background: var(--s1);
  font-size: var(--fs-sm);
}

.site-footer__inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  max-width: 1440px;
  margin: 0 auto;
  min-width: 0;
}

.site-footer__name {
  min-width: 0;
  color: var(--t2);
  font-weight: 600;
  letter-spacing: 0.02em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.site-footer__meta {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: right;
}

@media (max-width: 768px) {
  .site-footer { padding: 10px 16px; }
  .site-footer__inner { flex-direction: column; align-items: flex-start; gap: 4px; }
  .site-footer__meta { text-align: left; }
}
</style>
