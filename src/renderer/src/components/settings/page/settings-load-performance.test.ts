import { expect, it } from 'vitest'
import { deriveNeededSectionIds } from './settings-load-performance'

it('keeps dirty sections mounted even when a search no longer matches them', () => {
  const needed = deriveNeededSectionIds({
    navSectionIds: ['general', 'git', 'agent-resources'],
    mountedSectionIds: new Set(['general', 'git', 'agent-resources']),
    activeSectionIds: ['general'],
    pendingSectionId: null,
    query: 'terminal',
    visibleSectionIds: new Set(),
    pinnedSectionIds: new Set(['agent-resources'])
  })

  expect([...needed]).toEqual(['agent-resources'])
})
