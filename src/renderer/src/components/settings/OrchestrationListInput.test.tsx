// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OrchestrationListInput } from './OrchestrationListInput'

afterEach(cleanup)

describe('OrchestrationListInput', () => {
  it('keeps separators while typing and normalizes only when editing finishes', () => {
    const onValuesChange = vi.fn()
    render(
      <OrchestrationListInput
        values={[]}
        placeholder="paths"
        ariaLabel="Path rules"
        onValuesChange={onValuesChange}
      />
    )
    const input = screen.getByRole('textbox', { name: 'Path rules' }) as HTMLInputElement

    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: 'src/main/**, src/shared/**' } })
    expect(input.value).toBe('src/main/**, src/shared/**')
    expect(onValuesChange).not.toHaveBeenCalled()

    fireEvent.blur(input)
    expect(onValuesChange).toHaveBeenCalledWith(['src/main/**', 'src/shared/**'])
    expect(input.value).toBe('src/main/**, src/shared/**')
  })
})
