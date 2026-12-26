// 页脚只展示品牌和自定义文案，运行版本由侧栏统一展示。
import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { useBrand } from '../composables/useBrand'
import SiteFooter from './SiteFooter.vue'

describe('站点页脚', () => {
  const { brand } = useBrand()

  beforeEach(() => {
    brand.name = '北辰'
    brand.footer = ''
  })

  it('默认只展示品牌名，不附加前端构建版本', () => {
    const w = mount(SiteFooter)
    expect(w.text()).toBe('北辰')
    w.unmount()
  })

  it('配置了页脚文案时显示在右侧', () => {
    brand.footer = '内部使用 · 请勿外传'
    const w = mount(SiteFooter)
    expect(w.find('.site-footer__meta').text()).toBe('内部使用 · 请勿外传')
    w.unmount()
  })

  it('未配置页脚文案时不渲染右侧区（也不渲染任何链接死代码）', () => {
    const w = mount(SiteFooter)
    expect(w.find('.site-footer__meta').exists()).toBe(false)
    // links / icp 死代码已删除
    expect(w.findAll('a')).toHaveLength(0)
    w.unmount()
  })
})
