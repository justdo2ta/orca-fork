import type {
  AgentResourceSelector,
  StageResourceBinding
} from '../../../../shared/orchestration-playbook-types'
import { Input } from '../ui/input'
import { Label } from '../ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import { translate } from '@/i18n/i18n'

type Props = {
  binding: StageResourceBinding
  onChange: (binding: StageResourceBinding) => void
}

function updateExecutionHost(
  binding: StageResourceBinding,
  kind: AgentResourceSelector['executionHost']['kind']
): StageResourceBinding {
  return {
    ...binding,
    selector: {
      ...binding.selector,
      executionHost: kind === 'fixed' ? { kind: 'fixed', environmentId: '' } : { kind: 'run-host' }
    }
  }
}

export function OrchestrationResourceExecutionFields({
  binding,
  onChange
}: Props): React.JSX.Element {
  return (
    <>
      <div className="grid gap-2 md:grid-cols-3">
        <div className="space-y-1">
          <Label>
            {translate(
              'auto.components.settings.OrchestrationResourceBindingEditor.executionHost',
              'Execution host'
            )}
          </Label>
          <Select
            value={binding.selector.executionHost.kind}
            onValueChange={(kind: AgentResourceSelector['executionHost']['kind']) =>
              onChange(updateExecutionHost(binding, kind))
            }
          >
            <SelectTrigger
              size="sm"
              aria-label={translate(
                'auto.components.settings.OrchestrationResourceBindingEditor.executionHost',
                'Execution host'
              )}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="run-host">
                {translate(
                  'auto.components.settings.OrchestrationResourceBindingEditor.runHost',
                  'Run host'
                )}
              </SelectItem>
              <SelectItem value="fixed" disabled>
                {translate(
                  'auto.components.settings.OrchestrationResourceBindingEditor.fixedHost',
                  'Fixed host'
                )}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label>
            {translate(
              'auto.components.settings.OrchestrationResourceBindingEditor.sourceHint',
              'Source hint (optional)'
            )}
          </Label>
          <Input
            value={binding.selector.sourceHint ?? ''}
            placeholder={translate(
              'auto.components.settings.OrchestrationResourceBindingEditor.sourceHintPlaceholder',
              'source-id'
            )}
            aria-label={translate(
              'auto.components.settings.OrchestrationResourceBindingEditor.sourceHint',
              'Source hint (optional)'
            )}
            onChange={(event) =>
              onChange({
                ...binding,
                selector: {
                  ...binding.selector,
                  sourceHint: event.target.value.trim() || undefined
                }
              })
            }
          />
        </div>
        <div className="space-y-1">
          <Label>
            {translate(
              'auto.components.settings.OrchestrationResourceBindingEditor.approval',
              'Approval'
            )}
          </Label>
          <Select
            value={binding.approval}
            onValueChange={(approval: StageResourceBinding['approval']) =>
              onChange({ ...binding, approval })
            }
          >
            <SelectTrigger
              size="sm"
              aria-label={translate(
                'auto.components.settings.OrchestrationResourceBindingEditor.approval',
                'Approval'
              )}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="inherit">
                {translate(
                  'auto.components.settings.OrchestrationResourceBindingEditor.inherit',
                  'Inherit policy'
                )}
              </SelectItem>
              <SelectItem value="before-use" disabled>
                {translate(
                  'auto.components.settings.OrchestrationResourceBindingEditor.beforeUse',
                  'Before use'
                )}
              </SelectItem>
            </SelectContent>
          </Select>
          <p className="text-[11px] text-muted-foreground">
            {translate(
              'auto.components.settings.OrchestrationResourceBindingEditor.approvalUnavailable',
              'Before-use approval requires a durable decision gate and is not available yet.'
            )}
          </p>
        </div>
      </div>
      {binding.selector.executionHost.kind === 'fixed' ? (
        <div className="space-y-1">
          <Label>
            {translate(
              'auto.components.settings.OrchestrationResourceBindingEditor.environmentId',
              'Fixed environment ID'
            )}
          </Label>
          <Input
            value={binding.selector.executionHost.environmentId}
            aria-label={translate(
              'auto.components.settings.OrchestrationResourceBindingEditor.environmentId',
              'Fixed environment ID'
            )}
            onChange={(event) => {
              if (binding.selector.executionHost.kind === 'fixed') {
                onChange({
                  ...binding,
                  selector: {
                    ...binding.selector,
                    executionHost: {
                      ...binding.selector.executionHost,
                      environmentId: event.target.value
                    }
                  }
                })
              }
            }}
          />
          <p className="text-[11px] text-muted-foreground">
            {translate(
              'auto.components.settings.OrchestrationResourceBindingEditor.fixedHostDescription',
              'Fixed-host resource execution is not available yet; preflight blocks the Run.'
            )}
          </p>
        </div>
      ) : null}
    </>
  )
}
