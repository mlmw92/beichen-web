// 品牌默认值测试：未配置系统名称时应使用「北辰」，避免回退到旧品牌名。
import { describe, it, expect } from 'vitest'
import { useBrand } from './useBrand'

describe('useBrand 默认品牌', () => {
  it('未配置品牌时默认名称为北辰', () => {
    const { brand } = useBrand()
    expect(brand.name).toBe('北辰')
    expect(brand.subtitle).toBe('运维平台')
  })
})
