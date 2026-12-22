// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { getDefaultSettings } from '../../../../../shared/orca-profiles/constants'

// happy-dom에는 canvas가 없어 xterm을 열 수 없지만 pane 옵션은 실제 Terminal에 남는다.
vi.mock('@/lib/pane-manager/pane-lifecycle', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  openTerminal: () => {}
}))

const { PaneManager } = await import('@/lib/pane-manager/pane-manager')
const { applyTerminalAppearance } = await import('./terminal-appearance')

let manager: InstanceType<typeof PaneManager>

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('cancelAnimationFrame', () => {})
  manager = new PaneManager(document.body.appendChild(document.createElement('div')), {
    linkOpenHint: () => ''
  })
})

afterEach(() => {
  manager.destroy()
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

function applyOpacity(terminalBackgroundOpacity: number): string | undefined {
  applyTerminalAppearance(
    manager,
    {
      ...getDefaultSettings('/home/user'),
      theme: 'dark',
      terminalBackgroundOpacity,
      terminalColorOverrides: { background: '#102030' }
    },
    false,
    new Map(),
    'false',
    new Map(),
    new Map()
  )
  return manager.getPanes()[0]?.terminal.options.theme?.background
}

it('paints a translucent background once, on the split root instead of xterm', () => {
  const setPaneStyleOptions = vi.spyOn(manager, 'setPaneStyleOptions')
  const pane = manager.createInitialPane({ focus: false })

  expect(applyOpacity(0.5)).toBe('rgba(16, 32, 48, 0)')
  expect(pane.terminal.options.allowTransparency).toBe(true)
  expect(setPaneStyleOptions).toHaveBeenLastCalledWith(
    expect.objectContaining({ splitBackground: 'rgba(16, 32, 48, 0.5)' })
  )

  expect(applyOpacity(1)).toBe('rgba(16, 32, 48, 1)')
  expect(pane.terminal.options.allowTransparency).toBe(false)
})
