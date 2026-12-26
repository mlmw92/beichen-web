import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { connectWS } from './ws'

// 模拟浏览器 WebSocket，捕获每次连接与定时器行为，验证关闭句柄后不再重连。
class FakeWebSocket {
  static instances = []

  constructor(url) {
    this.url = url
    this.closed = false
    FakeWebSocket.instances.push(this)
  }

  close() {
    this.closed = true
  }

  emitClose() {
    if (this.onclose) this.onclose({})
  }

  emitMessage(data) {
    if (this.onmessage) this.onmessage({ data: JSON.stringify(data) })
  }
}

describe('connectWS', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    FakeWebSocket.instances = []
    vi.stubGlobal('WebSocket', FakeWebSocket)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('服务端断开后按间隔重连并分发消息', () => {
    const onMessage = vi.fn()
    const handle = connectWS('alerts', null, { onMessage })
    expect(FakeWebSocket.instances).toHaveLength(1)

    FakeWebSocket.instances[0].emitClose()
    vi.advanceTimersByTime(1000)
    expect(FakeWebSocket.instances).toHaveLength(2)

    FakeWebSocket.instances[1].emitMessage({ type: 'alert' })
    expect(onMessage).toHaveBeenCalledWith({ type: 'alert' })
    handle.close()
  })

  it('已关闭句柄后，即使重连定时器已排队也不会再建立新连接', () => {
    const handle = connectWS('alerts', 'host-1')
    FakeWebSocket.instances[0].emitClose()
    // 先关闭句柄，再推进到重连触发时间：旧实现会在 close 后依然执行 setTimeout 里的 open()
    handle.close()
    vi.advanceTimersByTime(60000)

    expect(FakeWebSocket.instances).toHaveLength(1)
  })

  it('连接关闭后再 close 不会残留重连定时器', () => {
    const handle = connectWS('alerts')
    FakeWebSocket.instances[0].emitClose()
    vi.advanceTimersByTime(500)
    handle.close()
    vi.advanceTimersByTime(60000)

    expect(FakeWebSocket.instances).toHaveLength(1)
  })
})
