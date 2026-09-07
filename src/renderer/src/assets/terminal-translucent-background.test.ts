import fs from 'node:fs'
import { describe, expect, it } from 'vitest'

const terminalCss = fs.readFileSync(new URL('./terminal.css', import.meta.url), 'utf8')

describe('terminal translucent background', () => {
  it('prevents nested xterm surfaces from compounding the configured opacity', () => {
    expect(terminalCss).toMatch(
      /\.xterm\.allow-transparency,\s*\.xterm\.allow-transparency \.xterm-scrollable-element\s*{[^}]*background-color:\s*transparent !important;/s
    )
  })
})
