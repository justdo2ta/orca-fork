// @vitest-environment happy-dom

import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { StageResourceInput } from '../../../../shared/orchestration-playbook-types'
import { OrchestrationResourceInputs } from './OrchestrationResourceInputs'

afterEach(cleanup)

function Harness(): React.JSX.Element {
  const [inputs, setInputs] = useState<StageResourceInput[]>([])
  return <OrchestrationResourceInputs inputs={inputs} onChange={setInputs} />
}

describe('OrchestrationResourceInputs', () => {
  it('creates a valid template default without dropping focus while naming it', () => {
    render(<Harness />)

    fireEvent.click(screen.getByRole('button', { name: 'Add input' }))
    expect((screen.getByRole('textbox', { name: 'Input 1 value' }) as HTMLInputElement).value).toBe(
      '${run.projectId}'
    )

    const name = screen.getByRole('textbox', { name: 'Input 1 name' })
    name.focus()
    fireEvent.change(name, { target: { value: 'workspace' } })
    expect(document.activeElement).toBe(name)
  })
})
