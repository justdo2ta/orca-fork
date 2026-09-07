import { Textarea } from '../ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import { SettingsSubsectionHeader, SettingsSwitchRow } from './SettingsFormControls'
import type { OrchestrationPlaybookDraft } from './orchestration-playbook-draft'
import { translate } from '@/i18n/i18n'

type Props = {
  draft: OrchestrationPlaybookDraft
  onChange: (draft: OrchestrationPlaybookDraft) => void
}

export function OrchestrationPlaybookRules({ draft, onChange }: Props): React.JSX.Element {
  const updatePolicy = (updates: Partial<OrchestrationPlaybookDraft['policy']>): void => {
    onChange({
      ...draft,
      policy: { ...draft.policy, ...updates } as OrchestrationPlaybookDraft['policy']
    })
  }

  return (
    <section className="space-y-3">
      <SettingsSubsectionHeader
        title={translate(
          'auto.components.settings.OrchestrationPlaybookRules.3e43a61af4',
          'Coordinator guidance and fallback'
        )}
        description={translate(
          'auto.components.settings.OrchestrationPlaybookRules.25235609ee',
          'These choices are frozen into new Runs as agent guidance. They do not independently enforce filesystem ownership or approval gates.'
        )}
      />
      <p className="rounded-md border border-blue-500/25 bg-blue-500/5 p-2 text-xs text-muted-foreground">
        {translate(
          'auto.components.settings.OrchestrationPlaybookRules.9883c77e68',
          'Runtime enforcement covers the Codex coordinator, allowed worker identities, immutable Run snapshots, and maximum parallel workers. The controls below instruct agents how to coordinate.'
        )}
      </p>
      <div className="divide-y divide-border/50 rounded-lg border border-border/70 px-3">
        <SettingsSwitchRow
          label={translate(
            'auto.components.settings.OrchestrationPlaybookRules.a4e34f32c7',
            'One writer per file'
          )}
          description={translate(
            'auto.components.settings.OrchestrationPlaybookRules.67e2aa2c66',
            'Tell agents to avoid overlapping write ownership.'
          )}
          checked={draft.policy.ownership.oneWriterPerFile}
          onChange={() =>
            updatePolicy({
              ownership: {
                ...draft.policy.ownership,
                oneWriterPerFile: !draft.policy.ownership.oneWriterPerFile
              }
            })
          }
        />
        <SettingsSwitchRow
          label={translate(
            'auto.components.settings.OrchestrationPlaybookRules.45387444cb',
            'Require handoff before ownership transfer'
          )}
          checked={draft.policy.ownership.transferRequiresHandoff}
          onChange={() =>
            updatePolicy({
              ownership: {
                ...draft.policy.ownership,
                transferRequiresHandoff: !draft.policy.ownership.transferRequiresHandoff
              }
            })
          }
        />
        <SettingsSwitchRow
          label={translate(
            'auto.components.settings.OrchestrationPlaybookRules.0c7f62341d',
            'Decision gate before writing'
          )}
          checked={draft.policy.gates.beforeWrite}
          onChange={() =>
            updatePolicy({
              gates: { ...draft.policy.gates, beforeWrite: !draft.policy.gates.beforeWrite }
            })
          }
        />
        <SettingsSwitchRow
          label={translate(
            'auto.components.settings.OrchestrationPlaybookRules.a821d890dd',
            'Decision gate before merge or release'
          )}
          checked={draft.policy.gates.beforeMergeOrRelease}
          onChange={() =>
            updatePolicy({
              gates: {
                ...draft.policy.gates,
                beforeMergeOrRelease: !draft.policy.gates.beforeMergeOrRelease
              }
            })
          }
        />
        <SettingsSwitchRow
          label={translate(
            'auto.components.settings.OrchestrationPlaybookRules.b55b1f45d9',
            'Enable verified fallback'
          )}
          description={translate(
            'auto.components.settings.OrchestrationPlaybookRules.9e9c36fdd0',
            'Fallback is limited to rate limits or a confirmed agent exit.'
          )}
          checked={draft.policy.fallback.enabled}
          onChange={() =>
            updatePolicy({
              fallback: { ...draft.policy.fallback, enabled: !draft.policy.fallback.enabled }
            })
          }
        />
      </div>
      {draft.policy.fallback.enabled ? (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border/70 p-3">
          <div>
            <p className="text-sm font-medium">
              {translate(
                'auto.components.settings.OrchestrationPlaybookRules.17e0291129',
                'Fallback approval'
              )}
            </p>
            <p className="text-xs text-muted-foreground">
              {translate(
                'auto.components.settings.OrchestrationPlaybookRules.f0e73d9c49',
                'Automatic fallback still requires a verified trigger.'
              )}
            </p>
          </div>
          <Select
            value={draft.policy.fallback.approval}
            onValueChange={(
              approval: OrchestrationPlaybookDraft['policy']['fallback']['approval']
            ) => updatePolicy({ fallback: { ...draft.policy.fallback, approval } })}
          >
            <SelectTrigger size="sm" className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              <SelectItem value="manual">
                {translate(
                  'auto.components.settings.OrchestrationPlaybookRules.3fba10df99',
                  'Manual approval'
                )}
              </SelectItem>
              <SelectItem value="verified-automatic">
                {translate(
                  'auto.components.settings.OrchestrationPlaybookRules.9efcde70a1',
                  'Verified automatic'
                )}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      ) : null}
      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="orchestration-prompt-guidance">
          {translate(
            'auto.components.settings.OrchestrationPlaybookRules.93d92081cb',
            'Coordinator guidance'
          )}
        </label>
        <Textarea
          id="orchestration-prompt-guidance"
          value={draft.policy.promptGuidance}
          maxLength={12_000}
          className="min-h-24 resize-y"
          onChange={(event) => updatePolicy({ promptGuidance: event.target.value })}
        />
      </div>
    </section>
  )
}
