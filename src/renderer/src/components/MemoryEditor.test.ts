// @vitest-environment jsdom
// Regression test: Ctrl+N (or Ctrl+1…) while typing moved the editor on before
// the 600 ms autosave fired, and the text typed since the last pause was lost.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createElement, act, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import MemoryEditor from './MemoryEditor'

const memory = (id: string) => ({
  id, title: id, content: `body of ${id}`, source: 'manual', tags: [],
  created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
})

const store = vi.hoisted(() => ({
  current: undefined as unknown,
  updateMemory: vi.fn(async () => {}),
}))

vi.mock('../store', () => ({
  useStore: () => ({
    getSelectedMemory: () => store.current, updateMemory: store.updateMemory,
    deleteMemory: vi.fn(), selectMemory: vi.fn(), selectionKey: 0, memories: [],
  }),
}))

const type = (el: HTMLTextAreaElement, value: string): void => {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('MemoryEditor autosave', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    store.current = memory('old')
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  })

  const mount = async () => {
    const host = document.createElement('div')
    const root = createRoot(host)
    const render = () => act(async () => {
      root.render(createElement(StrictMode, null, createElement(MemoryEditor)))
    })
    await render()
    return { host, root, render }
  }

  it('saves an unsaved edit when another memory is opened', async () => {
    const { host, root, render } = await mount()
    await act(async () => { type(host.querySelector('textarea')!, 'just typed') })
    store.current = memory('new')
    await render()
    expect(store.updateMemory).toHaveBeenCalledExactlyOnceWith('old', expect.objectContaining({ content: 'just typed' }))
    act(() => root.unmount())
  })

  it('saves an unsaved edit when the editor closes', async () => {
    const { host, root } = await mount()
    await act(async () => { type(host.querySelector('textarea')!, 'just typed') })
    act(() => root.unmount())
    expect(store.updateMemory).toHaveBeenCalledExactlyOnceWith('old', expect.objectContaining({ content: 'just typed' }))
  })

  it('writes nothing when there was no edit', async () => {
    const { root, render } = await mount()
    store.current = memory('new')
    await render()
    act(() => root.unmount())
    expect(store.updateMemory).not.toHaveBeenCalled()
  })
})
