// @vitest-environment jsdom
// Ctrl+N is advertised on the "New" button and the empty dashboard, so it has
// to do what that button does.

import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { createElement, act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import App from './App'

const store = vi.hoisted(() => ({
  fetchMemories: vi.fn(), fetchRelationships: vi.fn(), fetchVaultFiles: vi.fn(), fetchMentionEdges: vi.fn(),
  currentView: 'graph', setView: vi.fn(), clearSelection: vi.fn(),
  createMemory: vi.fn(async () => ({ id: 'm1' })), selectMemory: vi.fn(),
  searchQuery: '', setSearchQuery: vi.fn(), indexProgress: null,
}))

vi.mock('./store', () => ({
  useStore: (selector?: (s: typeof store) => unknown) => (selector ? selector(store) : store),
}))
vi.mock('./pages/Dashboard', () => ({ default: () => null }))
vi.mock('./pages/GraphView', () => ({ default: () => null }))
vi.mock('./pages/Search', () => ({ default: () => null }))
vi.mock('./pages/Settings', () => ({ default: () => null }))
vi.mock('./pages/DigestView', () => ({ default: () => null }))
vi.mock('./pages/JournalView', () => ({ default: () => null }))
vi.mock('./components/Sidebar', () => ({ default: () => null }))

describe('App keyboard shortcuts', () => {
  let root: Root

  beforeAll(async () => {
    const off = (): (() => void) => () => {}
    Object.assign(window, {
      electron: {
        vault: { getConfig: async () => ({ vaultPath: 'x' }) },
        system: { getStatus: async () => null },
        events: { onMemoriesChanged: off, onVaultChanged: off, onIndexProgress: off, onEmbeddingsProgress: off },
      },
    })
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
    root = createRoot(document.createElement('div'))
    await act(async () => { root.render(createElement(App)) })
  })

  afterAll(() => act(() => root.unmount()))

  const press = async (init: KeyboardEventInit): Promise<KeyboardEvent> => {
    const event = new KeyboardEvent('keydown', { cancelable: true, ...init })
    await act(async () => { window.dispatchEvent(event) })
    return event
  }

  it.each([['Ctrl', { ctrlKey: true }], ['Cmd', { metaKey: true }]])('%s+N creates and opens a new memory', async (_, mod) => {
    vi.clearAllMocks()
    const event = await press({ key: 'n', ...mod })
    expect(store.createMemory).toHaveBeenCalledExactlyOnceWith({ title: 'New Memory', content: '', source: 'manual', tags: [] })
    expect(store.selectMemory).toHaveBeenCalledWith('m1')
    expect(store.setView).toHaveBeenCalledWith('editor')
    expect(event.defaultPrevented).toBe(true)
  })

  it('does nothing for a plain "n" or a held-down Ctrl+N repeat', async () => {
    vi.clearAllMocks()
    await press({ key: 'n' })
    await press({ key: 'n', ctrlKey: true, repeat: true })
    expect(store.createMemory).not.toHaveBeenCalled()
  })

  it('does nothing while a dialog is open', async () => {
    vi.clearAllMocks()
    const dialog = document.body.appendChild(document.createElement('div'))
    dialog.setAttribute('role', 'dialog')
    await press({ key: 'n', ctrlKey: true })
    dialog.remove()
    expect(store.createMemory).not.toHaveBeenCalled()
  })
})
