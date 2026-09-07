import type { OrchestrationPlaybookDraft } from './orchestration-playbook-draft'
import { Input } from '../ui/input'
import { Textarea } from '../ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import { SettingsBadge, SettingsRow } from './SettingsFormControls'
import { translate } from '@/i18n/i18n'

type Props = {
  draft: OrchestrationPlaybookDraft
  onChange: (draft: OrchestrationPlaybookDraft) => void
}

function activationDescription(
  activation: OrchestrationPlaybookDraft['policy']['activation']
): string {
  if (activation === 'manual') {
    return translate(
      'auto.components.settings.OrchestrationPlaybookBasics.e1b01cfb4c',
      'Manual applies only when explicitly selected for a new Run; Global and Project assignments ignore it.'
    )
  }
  if (activation === 'always') {
    return translate(
      'auto.components.settings.OrchestrationPlaybookBasics.72e24821f6',
      'Always applies this playbook to every new Run covered by an active assignment.'
    )
  }
  return translate(
    'auto.components.settings.OrchestrationPlaybookBasics.a35378222a',
    'Adaptive lets Codex decide when delegation materially helps.'
  )
}

export function OrchestrationPlaybookBasics({ draft, onChange }: Props): React.JSX.Element {
  return (
    <div className="space-y-1">
      <SettingsRow
        alignTop
        label={translate(
          'auto.components.settings.OrchestrationPlaybookBasics.e3c55f7e8a',
          'Name and purpose'
        )}
        description={translate(
          'auto.components.settings.OrchestrationPlaybookBasics.613951e32c',
          'Use a name your team can recognize when activating a project policy.'
        )}
        control={
          <div className="w-80 max-w-[44vw] space-y-2">
            <Input
              aria-label={translate(
                'auto.components.settings.OrchestrationPlaybookBasics.9d830f6b57',
                'Playbook name'
              )}
              value={draft.name}
              maxLength={200}
              onChange={(event) => onChange({ ...draft, name: event.target.value })}
            />
            <Textarea
              aria-label={translate(
                'auto.components.settings.OrchestrationPlaybookBasics.e8cd95093c',
                'Playbook description'
              )}
              value={draft.description}
              maxLength={2_000}
              className="min-h-20 resize-y"
              onChange={(event) => onChange({ ...draft, description: event.target.value })}
            />
          </div>
        }
      />
      <SettingsRow
        label={translate(
          'auto.components.settings.OrchestrationPlaybookBasics.25779dbd5e',
          'Coordinator'
        )}
        description={translate(
          'auto.components.settings.OrchestrationPlaybookBasics.ccd2eb18a0',
          'Codex owns planning, integration, and the final decision.'
        )}
        control={
          <SettingsBadge tone="accent">
            {translate('auto.components.settings.OrchestrationPlaybookBasics.9702329488', 'Codex')}
          </SettingsBadge>
        }
      />
      <SettingsRow
        label={translate(
          'auto.components.settings.OrchestrationPlaybookBasics.7a1451c10e',
          'Activation behavior'
        )}
        description={activationDescription(draft.policy.activation)}
        control={
          <Select
            value={draft.policy.activation}
            onValueChange={(activation: OrchestrationPlaybookDraft['policy']['activation']) =>
              onChange({ ...draft, policy: { ...draft.policy, activation } })
            }
          >
            <SelectTrigger size="sm" className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              <SelectItem value="adaptive">
                {translate(
                  'auto.components.settings.OrchestrationPlaybookBasics.98f1370821',
                  'Adaptive'
                )}
              </SelectItem>
              <SelectItem value="always">
                {translate(
                  'auto.components.settings.OrchestrationPlaybookBasics.75f9550a73',
                  'Always'
                )}
              </SelectItem>
              <SelectItem value="manual">
                {translate(
                  'auto.components.settings.OrchestrationPlaybookBasics.89c460a36a',
                  'Manual'
                )}
              </SelectItem>
            </SelectContent>
          </Select>
        }
      />
      <SettingsRow
        label={translate(
          'auto.components.settings.OrchestrationPlaybookBasics.927790721d',
          'Codex reasoning effort'
        )}
        control={
          <Select
            value={draft.policy.coordinator.effort}
            onValueChange={(
              effort: OrchestrationPlaybookDraft['policy']['coordinator']['effort']
            ) =>
              onChange({
                ...draft,
                policy: {
                  ...draft.policy,
                  coordinator: { ...draft.policy.coordinator, effort }
                }
              })
            }
          >
            <SelectTrigger size="sm" className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              <SelectItem value="default">
                {translate(
                  'auto.components.settings.OrchestrationPlaybookBasics.11b5366bfa',
                  'Account default'
                )}
              </SelectItem>
              <SelectItem value="low">
                {translate(
                  'auto.components.settings.OrchestrationPlaybookBasics.53cced8d28',
                  'Low'
                )}
              </SelectItem>
              <SelectItem value="medium">
                {translate(
                  'auto.components.settings.OrchestrationPlaybookBasics.0827416b95',
                  'Medium'
                )}
              </SelectItem>
              <SelectItem value="high">
                {translate(
                  'auto.components.settings.OrchestrationPlaybookBasics.2ab197da03',
                  'High'
                )}
              </SelectItem>
            </SelectContent>
          </Select>
        }
      />
    </div>
  )
}
