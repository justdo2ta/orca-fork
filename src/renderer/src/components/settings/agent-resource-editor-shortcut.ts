import { getShortcutPlatform } from '@/lib/keyboard/shortcut-platform'

type AgentResourceSaveShortcutEvent = {
  key: string
  altKey?: boolean
  ctrlKey?: boolean
  metaKey?: boolean
  shiftKey?: boolean
  repeat?: boolean
  isComposing?: boolean
  nativeEvent?: { isComposing?: boolean }
}

export function isAgentResourceSaveShortcut(
  event: AgentResourceSaveShortcutEvent,
  platform: NodeJS.Platform = getShortcutPlatform()
): boolean {
  if (
    event.repeat ||
    event.isComposing ||
    event.nativeEvent?.isComposing ||
    event.altKey ||
    event.shiftKey ||
    event.key.toLowerCase() !== 's'
  ) {
    return false
  }
  return platform === 'darwin'
    ? Boolean(event.metaKey) && !event.ctrlKey
    : Boolean(event.ctrlKey) && !event.metaKey
}

export function getAgentResourceSaveShortcutLabel(
  platform: NodeJS.Platform = getShortcutPlatform()
): string {
  return platform === 'darwin' ? '⌘S' : 'Ctrl+S'
}

export function getAgentResourceSaveAriaShortcut(
  platform: NodeJS.Platform = getShortcutPlatform()
): string {
  return platform === 'darwin' ? 'Meta+S' : 'Control+S'
}
