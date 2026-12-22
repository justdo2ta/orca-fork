// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ material: 'off' }))

vi.mock('./window-material-runtime', () => ({ activeWindowMaterial: () => mocks.material }))

import { resolveDefaultWallpaper } from './default-wallpaper'

describe('resolveDefaultWallpaper', () => {
  beforeEach(() => {
    mocks.material = 'off'
    document.documentElement.className = 'native-shell'
  })

  it('fills a native window that has no theme background', () => {
    expect(resolveDefaultWallpaper(null)).toMatchObject({ size: 'cover', position: 'center' })
  })

  it('yields to a theme background, a window material, and the web client', () => {
    expect(
      resolveDefaultWallpaper({ url: 'theme.png', size: 'cover', position: 'center' })
    ).toBeNull()

    mocks.material = 'blur'
    expect(resolveDefaultWallpaper(null)).toBeNull()

    mocks.material = 'off'
    document.documentElement.className = ''
    expect(resolveDefaultWallpaper(null)).toBeNull()
  })
})
