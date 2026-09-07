import { Plus, Trash2 } from 'lucide-react'
import type { StageResourceInput } from '../../../../shared/orchestration-playbook-types'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import { translate } from '@/i18n/i18n'

type Props = {
  inputs: readonly StageResourceInput[]
  onChange: (inputs: StageResourceInput[]) => void
}

function createInput(): StageResourceInput {
  return { name: '', value: { kind: 'template', value: '${run.projectId}' } }
}

function changeInputKind(
  input: StageResourceInput,
  kind: StageResourceInput['value']['kind']
): StageResourceInput {
  if (kind === 'secret-ref') {
    return { ...input, value: { kind, reference: '' } }
  }
  return { ...input, value: { kind, value: '' } }
}

function inputValue(input: StageResourceInput): string {
  return input.value.kind === 'secret-ref' ? input.value.reference : input.value.value
}

function updateInputValue(input: StageResourceInput, value: string): StageResourceInput {
  return input.value.kind === 'secret-ref'
    ? { ...input, value: { ...input.value, reference: value } }
    : { ...input, value: { ...input.value, value } }
}

export function OrchestrationResourceInputs({ inputs, onChange }: Props): React.JSX.Element {
  const update = (index: number, input: StageResourceInput): void => {
    onChange(
      inputs.map((candidate, candidateIndex) => (candidateIndex === index ? input : candidate))
    )
  }
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-medium">
            {translate('auto.components.settings.OrchestrationResourceInputs.title', 'Inputs')}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {translate(
              'auto.components.settings.OrchestrationResourceInputs.description',
              'Use a secret reference for sensitive values; the policy never stores the secret itself.'
            )}
          </p>
        </div>
        <Button
          type="button"
          size="xs"
          variant="ghost"
          disabled={inputs.length >= 30}
          onClick={() => onChange([...inputs, createInput()])}
        >
          <Plus />
          {translate('auto.components.settings.OrchestrationResourceInputs.add', 'Add input')}
        </Button>
      </div>
      {inputs.map((input, index) => (
        <div
          key={index}
          className="grid gap-2 rounded-md border border-border/60 p-2 md:grid-cols-[minmax(8rem,0.8fr)_8rem_minmax(10rem,1.4fr)_auto]"
        >
          <Input
            value={input.name}
            placeholder={translate(
              'auto.components.settings.OrchestrationResourceInputs.name',
              'Input name'
            )}
            aria-label={translate(
              'auto.components.settings.OrchestrationResourceInputs.nameNumber',
              'Input {{number}} name',
              { number: index + 1 }
            )}
            onChange={(event) => update(index, { ...input, name: event.target.value })}
          />
          <Select
            value={input.value.kind}
            onValueChange={(kind: StageResourceInput['value']['kind']) =>
              update(index, changeInputKind(input, kind))
            }
          >
            <SelectTrigger
              size="sm"
              aria-label={translate(
                'auto.components.settings.OrchestrationResourceInputs.typeNumber',
                'Input {{number}} type',
                { number: index + 1 }
              )}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="template">
                {translate(
                  'auto.components.settings.OrchestrationResourceInputs.template',
                  'Template'
                )}
              </SelectItem>
              <SelectItem value="secret-ref">
                {translate(
                  'auto.components.settings.OrchestrationResourceInputs.secretRef',
                  'Secret ref'
                )}
              </SelectItem>
              <SelectItem value="literal">
                {translate(
                  'auto.components.settings.OrchestrationResourceInputs.literal',
                  'Literal'
                )}
              </SelectItem>
            </SelectContent>
          </Select>
          <Input
            value={inputValue(input)}
            placeholder={
              input.value.kind === 'secret-ref'
                ? translate(
                    'auto.components.settings.OrchestrationResourceInputs.secretPlaceholder',
                    'vault://reference'
                  )
                : translate(
                    'auto.components.settings.OrchestrationResourceInputs.templatePlaceholder',
                    '${run.projectId}'
                  )
            }
            aria-label={translate(
              'auto.components.settings.OrchestrationResourceInputs.valueNumber',
              'Input {{number}} value',
              { number: index + 1 }
            )}
            onChange={(event) => update(index, updateInputValue(input, event.target.value))}
          />
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={translate(
              'auto.components.settings.OrchestrationResourceInputs.removeNumber',
              'Remove input {{number}}',
              { number: index + 1 }
            )}
            onClick={() => onChange(inputs.filter((_, candidateIndex) => candidateIndex !== index))}
          >
            <Trash2 />
          </Button>
        </div>
      ))}
    </div>
  )
}
