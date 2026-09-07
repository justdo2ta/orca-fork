import { Trash2 } from 'lucide-react'
import type { StageResourceBinding } from '../../../../shared/orchestration-playbook-types'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Label } from '../ui/label'
import { Switch } from '../ui/switch'
import { OrchestrationResourceBindingFields } from './OrchestrationResourceBindingFields'
import { OrchestrationResourceInputs } from './OrchestrationResourceInputs'
import { SettingsBadge } from './SettingsFormControls'
import { translate } from '@/i18n/i18n'

type Props = {
  binding: StageResourceBinding
  index: number
  onChange: (binding: StageResourceBinding) => void
  onRemove: () => void
}

export function OrchestrationResourceBindingEditor({
  binding,
  index,
  onChange,
  onRemove
}: Props): React.JSX.Element {
  return (
    <article className="space-y-3 rounded-lg border border-border/70 bg-background/50 p-3">
      <div className="flex items-center gap-2">
        <SettingsBadge tone="neutral">
          {binding.kind === 'skill'
            ? translate('auto.components.settings.OrchestrationStageResources.skill', 'Skill')
            : translate('auto.components.settings.OrchestrationStageResources.mcp', 'MCP')}
        </SettingsBadge>
        <Input
          value={binding.id}
          className="max-w-48"
          aria-label={translate(
            'auto.components.settings.OrchestrationResourceBindingEditor.idNumber',
            'Resource binding {{number}} ID',
            { number: index + 1 }
          )}
          onChange={(event) => onChange({ ...binding, id: event.target.value })}
        />
        <div className="flex-1" />
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          aria-label={translate(
            'auto.components.settings.OrchestrationResourceBindingEditor.removeNumber',
            'Remove resource binding {{number}}',
            { number: index + 1 }
          )}
          onClick={onRemove}
        >
          <Trash2 />
        </Button>
      </div>
      <OrchestrationResourceBindingFields binding={binding} onChange={onChange} />
      <div className="flex items-center justify-between gap-3 rounded-md border border-border/60 p-2">
        <div>
          <Label htmlFor={`resource-required-${binding.id}`}>
            {translate(
              'auto.components.settings.OrchestrationResourceBindingEditor.required',
              'Required resource'
            )}
          </Label>
          <p className="text-[11px] text-muted-foreground">
            {translate(
              'auto.components.settings.OrchestrationResourceBindingEditor.requiredDescription',
              'Missing or invalid resources block Run creation.'
            )}
          </p>
        </div>
        <Switch
          id={`resource-required-${binding.id}`}
          checked={binding.required}
          onCheckedChange={(required) => onChange({ ...binding, required })}
        />
      </div>
      <OrchestrationResourceInputs
        inputs={binding.inputs}
        onChange={(inputs) => onChange({ ...binding, inputs })}
      />
    </article>
  )
}
