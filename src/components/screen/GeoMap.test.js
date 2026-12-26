import { describe, it, expect, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

const { setOption, chartObj, resolveMaps, registerMapsMock } = vi.hoisted(() => {
  const setOption = vi.fn()
  const chartObj = { setOption, resize: vi.fn(), dispose: vi.fn(), on: vi.fn() }
  let release
  const registerMapsMock = vi.fn(() => new Promise((r) => { release = r }))
  return { setOption, chartObj, resolveMaps: () => release(), registerMapsMock }
})

vi.mock('../../charts/echarts', () => ({
  initChart: vi.fn(() => chartObj),
  mapGeoOption: vi.fn((scope, data) => ({ scope, data })),
}))
vi.mock('../../charts/geoData', () => ({
  registerMaps: registerMapsMock,
}))

import GeoMap from './GeoMap.vue'

globalThis.ResizeObserver = globalThis.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} }

describe('GeoMap 异步地图注册', () => {
  it('初始即带数据时，必须等 registerMaps 完成后才 setOption，避免未注册地图导致空白', async () => {
    const w = mount(GeoMap, {
      props: {
        scope: 'cn',
        data: {
          points: [{ name: '广东', requests: 100 }, { name: 'Reserved', requests: 50 }],
          deployPoints: [{ name: '上海' }],
          lines: [],
        },
      },
    })
    await w.vm.$nextTick()
    // 地图 GeoJSON 尚未加载完成时不得调用 setOption
    expect(setOption).not.toHaveBeenCalled()

    resolveMaps()
    await flushPromises()
    expect(setOption).toHaveBeenCalledTimes(1)
    expect(setOption.mock.calls[0][0].data.points).toEqual([{ name: '广东', countryEn: undefined, requests: 100, bytes: undefined }])
    w.unmount()
  })

  it('舞台被 v-show 隐藏（active=false）时不向 0 尺寸画布 setOption，重新可见时 resize 并补渲染', async () => {
    setOption.mockClear()
    chartObj.resize.mockClear()
    const w = mount(GeoMap, {
      props: {
        scope: 'cn',
        active: false,
        data: { points: [{ name: '广东', requests: 100 }], deployPoints: [], lines: [] },
      },
    })
    resolveMaps()
    await flushPromises()
    expect(setOption).not.toHaveBeenCalled()

    await w.setProps({ active: true })
    await flushPromises()
    expect(chartObj.resize).toHaveBeenCalled()
    expect(setOption).toHaveBeenCalledTimes(1)
    w.unmount()
  })
})