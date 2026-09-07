import type { OrchestrationPlaybookHostOption } from '@/hooks/useOrchestrationPlaybookRuntimeTarget'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import { SettingsRow } from './SettingsFormControls'
import { translate } from '@/i18n/i18n'

type Props = {
  options: readonly OrchestrationPlaybookHostOption[]
  selectedKey: string
  resolved: boolean
  onChange: (key: string) => void
}

function hostName(option: OrchestrationPlaybookHostOption): string {
  return (
    option.name ??
    translate('auto.components.settings.OrchestrationPlaybookHostSelect.7e93401c75', 'This device')
  )
}

export function OrchestrationPlaybookHostSelect({
  options,
  selectedKey,
  resolved,
  onChange
}: Props): React.JSX.Element {
  return (
    <SettingsRow
      label={translate(
        'auto.components.settings.OrchestrationPlaybookHostSelect.d2fe064892',
        'Policy host'
      )}
      description={translate(
        'auto.components.settings.OrchestrationPlaybookHostSelect.9e4a5392e3',
        'Playbooks and assignments are stored on the selected Orca runtime.'
      )}
      control={
        <Select value={resolved ? selectedKey : ''} onValueChange={onChange}>
          <SelectTrigger
            size="sm"
            className="w-56"
            aria-label={translate(
              'auto.components.settings.OrchestrationPlaybookHostSelect.d2fe064892',
              'Policy host'
            )}
          >
            <SelectValue
              placeholder={translate(
                'auto.components.settings.OrchestrationPlaybookHostSelect.804a49baa6',
                'Resolving host…'
              )}
            />
          </SelectTrigger>
          <SelectContent align="end">
            {options.map((option) => (
              <SelectItem key={option.key} value={option.key}>
                {hostName(option)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
    />
  )
}
