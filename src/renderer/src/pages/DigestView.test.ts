// @vitest-environment jsdom
// Regression test: a state variable named `window` shadowed the global, so
// "Summarize missing" read `'day'.electron` and threw before doing anything.

import { describe, it, expect, vi } from 'vitest'
import { createElement, act } from 'react'
import { createRoot } from 'react-dom/client'
import DigestView from './DigestView'

vi.mock('../store', () => ({
  useStore: () => ({ selectMemory: vi.fn(), setView: vi.fn() }),
}))

describe('DigestView "Summarize missing"', () => {
  it('runs the summary backfill, capped at the digest size', async () => {
    const backfill = vi.fn().mockResolvedValue({ done: 3, total: 3 })
    const get = vi.fn().mockResolvedValue({
      window: 'day', since: 0, until: 1, totalMemories: 3,
      groups: [], topTags: [], untaggedCount: 0,
    })
    Object.assign(window, { electron: { digest: { get }, summaries: { backfill } } })
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

    const host = document.createElement('div')
    const root = createRoot(host)
    await act(async () => { root.render(createElement(DigestView)) })

    const button = [...host.querySelectorAll('button')]
      .find(b => b.textContent?.includes('Summarize missing'))
    expect(button).toBeDefined()
    await act(async () => { button!.click() })

    expect(backfill).toHaveBeenCalledWith(3)
    act(() => root.unmount())
  })
})
