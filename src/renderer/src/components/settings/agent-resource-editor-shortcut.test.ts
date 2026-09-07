import { describe, expect, it } from 'vitest'
import {
  getAgentResourceSaveAriaShortcut,
  getAgentResourceSaveShortcutLabel,
  isAgentResourceSaveShortcut
} from './agent-resource-editor-shortcut'

describe('agent resource editor shortcut', () => {
  it('uses only the platform primary modifier', () => {
    expect(isAgentResourceSaveShortcut({ key: 's', metaKey: true }, 'darwin')).toBe(true)
    expect(isAgentResourceSaveShortcut({ key: 's', ctrlKey: true }, 'darwin')).toBe(false)
    expect(isAgentResourceSaveShortcut({ key: 's', ctrlKey: true }, 'win32')).toBe(true)
    expect(isAgentResourceSaveShortcut({ key: 's', metaKey: true }, 'linux')).toBe(false)
  })

  it('rejects modified, repeated, and composing save chords', () => {
    expect(isAgentResourceSaveShortcut({ key: 's', ctrlKey: true, shiftKey: true }, 'linux')).toBe(
      false
    )
    expect(isAgentResourceSaveShortcut({ key: 's', ctrlKey: true, altKey: true }, 'linux')).toBe(
      false
    )
    expect(isAgentResourceSaveShortcut({ key: 's', ctrlKey: true, repeat: true }, 'linux')).toBe(
      false
    )
    expect(
      isAgentResourceSaveShortcut({ key: 's', metaKey: true, isComposing: true }, 'darwin')
    ).toBe(false)
  })

  it('formats visible and accessibility labels per platform', () => {
    expect(getAgentResourceSaveShortcutLabel('darwin')).toBe('⌘S')
    expect(getAgentResourceSaveShortcutLabel('win32')).toBe('Ctrl+S')
    expect(getAgentResourceSaveAriaShortcut('darwin')).toBe('Meta+S')
    expect(getAgentResourceSaveAriaShortcut('linux')).toBe('Control+S')
  })
})
