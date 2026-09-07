import fs from 'node:fs'
import { describe, expect, it } from 'vitest'

const mainCss = fs.readFileSync(new URL('./main.css', import.meta.url), 'utf8')

describe('wallpaper surface styles', () => {
  it('loads the default wallpaper only in the native Electron shell', () => {
    expect(mainCss).toMatch(
      /html\.native-shell \.app-layout\s*{[^}]*background-image:\s*url\('\.\/default-wallpaper\.jpeg'\);/s
    )

    const baseLayoutRule = mainCss.match(/\.app-layout\s*{([^}]*)}/)?.[1]
    expect(baseLayoutRule).toBeDefined()
    expect(baseLayoutRule).not.toContain('background-image')
    expect(mainCss).toMatch(
      /html\.native-shell \.app-layout \.app-wallpaper-background-surface\s*{/
    )
  })

  it('defines the contrast-safe native surface opacity at the root', () => {
    const rootRule = mainCss.match(/:root\s*{([^}]*)}/)?.[1]
    expect(rootRule).toContain('--app-wallpaper-surface-opacity: 92%;')
    expect(mainCss).toMatch(
      /html\.native-shell \.app-layout \.app-wallpaper-titlebar-surface\s*{[^}]*var\(--bg-titlebar, var\(--card\)\) var\(--app-wallpaper-surface-opacity\)/s
    )
  })

  it('uses transparent tab overlays instead of compounding the strip opacity', () => {
    expect(mainCss).toMatch(
      /html\.native-shell \.app-layout \.app-wallpaper-tab-surface\s*{[^}]*background-color:\s*transparent;/s
    )
    expect(mainCss).toMatch(
      /html\.native-shell \.app-layout \.app-wallpaper-tab-surface\[data-active='true'\]\s*{[^}]*var\(--foreground\) 6%/s
    )
    expect(mainCss).not.toMatch(
      /app-wallpaper-tab-surface\[data-active='true'\][^{]*{[^}]*var\(--card\) var\(--app-wallpaper-surface-opacity\)/s
    )
  })
})
