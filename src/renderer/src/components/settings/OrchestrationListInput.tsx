import { useEffect, useRef, useState } from 'react'
import { Input } from '../ui/input'
import { linesToValues } from './orchestration-playbook-draft'

type Props = {
  values: readonly string[]
  placeholder: string
  ariaLabel: string
  onValuesChange: (values: string[]) => void
}

function valuesToText(values: readonly string[]): string {
  return values.join(', ')
}

export function OrchestrationListInput({
  values,
  placeholder,
  ariaLabel,
  onValuesChange
}: Props): React.JSX.Element {
  const focusedRef = useRef(false)
  const [text, setText] = useState(() => valuesToText(values))
  const valuesKey = JSON.stringify(values)

  useEffect(() => {
    if (!focusedRef.current) {
      setText(valuesToText(values))
    }
  }, [values, valuesKey])

  const commit = (value: string): void => {
    const normalized = linesToValues(value)
    focusedRef.current = false
    setText(valuesToText(normalized))
    if (JSON.stringify(normalized) !== valuesKey) {
      onValuesChange(normalized)
    }
  }

  return (
    <Input
      value={text}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onFocus={() => {
        focusedRef.current = true
      }}
      onChange={(event) => setText(event.target.value)}
      onBlur={(event) => commit(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          event.currentTarget.blur()
        }
      }}
    />
  )
}
